/* Estimate only. Tax caps are shared by the tax household across both homes. */
(function(root){
const cents=n=>Math.round((Number(n)||0)*100),euros=c=>c/100;
function defaults(){return {rates:{etables:{percent:85.23,deduction:2},peyrus:{percent:85.23,deduction:2}},healthRate:2.7,healthCap:5,grossCoeff:0.7812,advance:false,globalCap:12000,gardenCap:5000,diyCap:500,externalGarden:0,externalDiy:0,externalOther:0};}
function settingsFor(saved){
 const base=defaults();if(!saved)return base;
 // V3 rates included health contribution; update old defaults without silently changing a custom calibrated rate.
 const out={...base,...saved,rates:{...base.rates,...saved.rates}};
 if(saved.healthRate===undefined){out.healthRate=0;out.healthCap=0;} // legacy rate already includes health
 return out;
}
const fiscalDate=r=>r.paidDate||r.end;
const category=r=>{
 if(['garden','diy','other','none'].includes(r.category))return r.category;
 const t=String(r.type||'').trim().toLocaleLowerCase('fr-FR');
 if(/^petit jardinage($|[\s(–—-])/.test(t))return 'garden';
 if(/^petit bricolage($|[\s(–—-])/.test(t))return 'diy';
 if(t==='entretien de la maison')return 'other';
 return 'none';
};
const klass=r=>{
 if(['garden','diy','other','none'].includes(r.taxClass))return r.taxClass;
 let k=category(r);if(k==='diy'&&r.hours>2)return 'none';return k;
};
// One estimated CESU bulletin per worker and employment month; actual charges can be supplied for each row.
function healthAlloc(rows,s){
 const groups=new Map(),alloc=new Map();
 for(const r of rows){
  const k=r.site+'|'+String(r.end||'').slice(0,7);
  if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);
 }
 for(const group of groups.values()){
  const ordered=[...group].sort((a,b)=>a.end.localeCompare(b.end)||a.id.localeCompare(b.id)),sum=ordered.reduce((n,r)=>n+cents(r.salary),0);
  const overall=Math.min(cents(s.healthCap),Math.round(Math.round(sum/s.grossCoeff)*s.healthRate/100));
  let base=0,allocated=0;
  for(const r of ordered){base+=cents(r.salary);const cum=sum?Math.round(overall*base/sum):0;alloc.set(r.site+'|'+r.id,cum-allocated);allocated=cum;}
 }
 return alloc;
}
function estimate(rows,year,s){
 s=settingsFor(s);
 const caps={global:cents(s.globalCap),garden:cents(s.gardenCap),diy:cents(s.diyCap)};
 const extGarden=Math.min(caps.garden,cents(s.externalGarden)),extDiy=Math.min(caps.diy,cents(s.externalDiy));
 let leftGarden=caps.garden-extGarden,leftDiy=caps.diy-extDiy,leftGlobal=Math.max(0,caps.global-extGarden-extDiy-cents(s.externalOther));
 const initial={garden:leftGarden,diy:leftDiy,global:leftGlobal},reached={garden:leftGarden===0?'external':null,diy:leftDiy===0?'external':null,global:leftGlobal===0?'external':null};
 const health=healthAlloc(rows,s);
 const result=rows.filter(r=>fiscalDate(r).slice(0,4)===String(year)).map(r=>{
  const rate=s.rates[r.site]||defaults().rates[r.site]||{percent:85.23,deduction:2},salary=cents(r.salary),material=cents(r.material);
  const actual=r.actualCharges!==null&&r.actualCharges!==undefined&&r.actualCharges!=='';
  const cst=health.get(r.site+'|'+r.id)||0;
  const charges=actual?cents(r.actualCharges):Math.max(0,Math.round(salary*rate.percent/100)+cst-cents(r.hours*rate.deduction));
  return {...r,date:fiscalDate(r),category:category(r),klass:klass(r),salary,material,charges,cst,actual,eligible:0,overCap:0,nonEligible:0,credit:0,gross:salary+material+charges,net:0,cesu:0};
 }).sort((a,b)=>a.date.localeCompare(b.date)||a.site.localeCompare(b.site)||a.id.localeCompare(b.id));
 let creditBase=0;
 for(const r of result){
  const expense=r.salary+r.charges;
  if(r.klass!=='none'){
   let eligible=Math.min(expense,leftGlobal);
   if(r.klass==='garden'){eligible=Math.min(eligible,leftGarden);leftGarden-=eligible;if(leftGarden===0&&!reached.garden)reached.garden=r.date;}
   if(r.klass==='diy'){eligible=Math.min(eligible,leftDiy);leftDiy-=eligible;if(leftDiy===0&&!reached.diy)reached.diy=r.date;}
   leftGlobal-=eligible;if(leftGlobal===0&&!reached.global)reached.global=r.date;
   r.eligible=eligible;r.overCap=expense-eligible;r.credit=Math.round((creditBase+eligible)/2)-Math.round(creditBase/2);creditBase+=eligible;
  }else r.nonEligible=expense;
  r.net=r.gross-r.credit;r.cesu=r.salary+r.charges-(s.advance?r.credit:0);
 }
 return {rows:result,caps,initial,reached,remaining:{garden:leftGarden,diy:leftDiy,global:leftGlobal}};
}
function total(rows){return rows.reduce((a,r)=>{a.n++;a.hours+=r.hours;for(const k of ['salary','material','charges','credit','gross','net','cesu','eligible','overCap','nonEligible'])a[k]+=r[k];if(r.cesu!=='Faite')a.cesuPending+=r.salary;if(r.materialStatus!=='Réglé')a.materialPending+=r.material;a.unpaid+= (r.cesu!=='Faite'?r.salary:0)+(r.materialStatus!=='Réglé'?r.material:0);if(r.cesu!=='Faite')a.provisional++;if(!r.actual)a.estimated++;return a;},{n:0,hours:0,salary:0,material:0,charges:0,credit:0,gross:0,net:0,cesu:0,eligible:0,overCap:0,nonEligible:0,unpaid:0,cesuPending:0,materialPending:0,provisional:0,estimated:0});}
root.GestionModel={defaults,settingsFor,estimate,total,euros,fiscalDate,category,klass,healthAlloc};
})(typeof module!=='undefined'?module.exports:window);
