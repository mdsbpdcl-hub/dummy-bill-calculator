// Runs the calculator over every LT category and option combination, and checks the
// three real Nov-2026 SBPDCL bills reproduce exactly.   Usage:  node tests/check.js
const fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const js=html.match(/<script>([\s\S]*)<\/script>/)[1].split('/* wire up */')[0];
const api=new Function(js+';return {S,DEF,CATS,PRESETS,calc,finalize,validate,billHTML,summary,rules};')();
const {S,DEF,CATS,PRESETS,calc,finalize,validate,billHTML,summary,rules}=api;
let fails=0,runs=0;
const bad=(m)=>{fails++; if(fails<=25) console.log('FAIL',m)};
function run(set){
  Object.keys(S).forEach(k=>delete S[k]); Object.assign(S,DEF,{bdate:'2026-11-09'},set);
  const c=CATS.find(x=>x.id===S.cat); S.subr=set.subr??(c.sub||0); S.free=set.free??((c.dom&&!c.noFree)?'y':'n');
  if(c.unmet) S.mode='post';
  if(validate().length) return null;
  const o=finalize(calc()); runs++;
  const nums=['energy','fixed','excess','duty','gross','govt','bill','units'].concat(o.pre?['daily','settle','close']:['rebate','payable','pd1','pd2','pd3']);
  for(const k of nums) if(!Number.isFinite(o[k])) bad(`${JSON.stringify(set)} ${k}=${o[k]}`);
  if(o.bill<0) bad(`${JSON.stringify(set)} negative bill`);
  if(Math.abs(r(o.gross-(o.energy+o.fixed+o.excess+o.duty+o.fppca+o.green+o.pfAmt)))>0.011) bad(`${JSON.stringify(set)} subtotal mismatch`);
  if(o.c.unmet&&(o.energy||o.units)) bad(`${JSON.stringify(set)} unmetered has energy`);
  if(o.c.agri&&o.tod) bad(`${JSON.stringify(set)} ToD on agriculture`);
  if(!o.pre&&!(o.pd1<=o.pd2&&o.pd2<=o.pd3)) bad(`${JSON.stringify(set)} due amounts not increasing`);
  const h=billHTML(o)+summary(o)+rules(o);
  if(/NaN|undefined|Infinity/.test(h)) bad(`${JSON.stringify(set)} bad text in bill: ${h.match(/.{30}(NaN|undefined|Infinity).{10}/)?.[0]}`);
  return o;
}
const r=x=>Math.round(x*100)/100;
// 1. every combination
for(const c of CATS) for(const mode of ['pre','post']) for(const smart of ['n','y']) for(const sl of [0.25,5,30])
 for(const md of [1,13]) for(const total of [30,600]) for(const days of [28,34]) for(const exp of [0,40])
 for(const hrs of [24,18]) for(const pf of ['',0.78,0.97]) for(const green of ['0','50']) for(const free of ['y','n'])
 for(const online of [smart==='y'?'y':'n']) for(const qtr of [0,3000]) {
   if(c.maxKW&&sl>c.maxKW) continue;
   run({cat:c.id,mode,smart,sl,md,total,days,exp,hrs,pf,green,free,online,qtr,u1:Math.floor(total*0.3),u2:Math.floor(total*0.2),fppca:0.1});
 }
// 2. real bills
for(const p of PRESETS){
  const o=run(p.set); if(!o){bad('preset invalid '+p.name);continue}
  for(const [k,v] of Object.entries(p.expect)) if(Math.abs(o[k]-v)>0.005) bad(`${p.name}: ${k} = ${o[k]}, bill says ${v}`); else console.log(`ok  ${p.name}: ${k} = ${v}`);
}
// 3. tariff spot checks from the order
const chk=(name,set,k,v)=>{const o=run(set); if(!o||Math.abs(o[k]-v)>0.005) bad(`${name}: ${k}=${o&&o[k]} expected ${v}`); else console.log(`ok  ${name}`)};
chk('Kutir Jyoti fixed Rs20/conn, 30.42 days',{cat:'kj',mode:'post',sl:0.25,total:40,days:30.42,free:'n'},'fixed',20);
chk('NDS-II 0.5 kW: Rs150/conn',{cat:'nds2s',mode:'post',sl:0.5,total:100,days:30.42},'fixed',150);
chk('LTIS-I Rs278/kVA, 75% billing demand (10 kVA, MD 4 → 8 kVA)',{cat:'ltis1',mode:'post',sl:10,md:4,total:500,days:30.42},'fixed',2224);
chk('IAS-I unmetered Rs1350/HP (5 HP)',{cat:'ias1u',mode:'post',sl:5,days:30.42},'fixed',6750);
chk('Excess demand 2x on excess rounded up (DS-II 2 kW, MD 3.1 → 2 kW + 2 kW excess)',{cat:'ds2',mode:'post',sl:2,md:3.1,total:300,days:30.42},'excess',320);
chk('Supply 18 h/day → fixed 75%',{cat:'ds2',mode:'post',sl:4,md:4,total:300,days:30.42,hrs:18},'fixed',240);
chk('PF 0.86 on NDS-II 0.5 kW → 4% surcharge',{cat:'nds2s',mode:'post',sl:0.5,total:100,days:30.42,pf:0.86},'pfPct',4);
chk('PF 0.97 → rebate 0.5×5 + 1×2 = 4.5%',{cat:'hgn',mode:'post',sl:2,total:100,days:30.42,pf:0.97},'pfPct',-4.5);
chk('NDS peak 120%: 100 peak kVAh on NDS-II smart postpaid = 927.60',{cat:'nds2',mode:'post',smart:'y',sl:5,md:4,total:100,u1:0,u2:100,days:30},'energy',927.6);
chk('Rural quarterly rebate 1% of 3000',{cat:'ds1',mode:'post',sl:2,md:1,total:150,qtr:3000},'qtrReb',30);
chk('PF 0.905 → no rebate (only whole 0.01 steps)',{cat:'nds2s',mode:'post',sl:0.5,total:100,pf:0.905},'pfPct',0);
chk('PF 0.895 → no surcharge',{cat:'nds2s',mode:'post',sl:0.5,total:100,pf:0.895},'pfPct',0);
chk('PF 0.949 → 0.5% × 4 = 2% rebate',{cat:'nds2s',mode:'post',sl:0.5,total:100,pf:0.949},'pfPct',-2);
chk('Blank supply hours = full fixed charge',{cat:'ds2',mode:'post',sl:2,md:1,total:150,days:30.42,hrs:''},'fixed',160);
const inv=(name,set)=>{Object.keys(S).forEach(k=>delete S[k]);Object.assign(S,DEF,set);if(validate().length)console.log('ok  '+name);else bad(name+' was accepted')};
inv('DS-II 90 kW rejected (max 70 kW)',{cat:'ds2',sl:90,md:50});
inv('LTIS-II 10 kVA rejected (above 19 kW only)',{cat:'ltis2',sl:10,md:5});
inv('LTIS-I 30 kVA rejected (19 kW max)',{cat:'ltis1',sl:30,md:5});
inv('NDS-II 0.5–70 kW with 0.4 kVA rejected',{cat:'nds2',sl:0.4,md:0.3});
inv('Blank electricity duty rejected',{ed:''});
console.log(`\n${runs} combinations run, ${fails} problems`);
process.exit(fails?1:0);
