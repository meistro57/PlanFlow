const fs=require('node:fs');
const path=require('node:path');
require('../steel.js');
require('../member.js');
const pdfjs=require('../pdf.min.js');
pdfjs.GlobalWorkerOptions.workerSrc=require.resolve('../pdf.worker.min.js');
const SteelReader=globalThis.SteelReader,MemberModel=globalThis.MemberModel;
const indexHtml=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const weightMatch=/<script type="application\/json" id="wts">([\s\S]*?)<\/script>/.exec(indexHtml);
const WT=weightMatch?JSON.parse(weightMatch[1]):{};
const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
const plf=k=>{const m=/^PL (\d+)\/(\d+)"X(\d+)"$/.exec(k);return m?+(m[1]/m[2]*m[3]*490/144).toFixed(2):null};
function productionWeight(size){const k=SteelReader.sectionKey(size);return WT[k]??plf(clean(size))}
async function importFixture(bytes){
 const doc=await pdfjs.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,verbosity:0}).promise;
 const labels=await doc.getPageLabels().catch(()=>null),pages=[];
 for(let n=1;n<=doc.numPages;n++){
  const page=await doc.getPage(n),r=await SteelReader.readPage(page,pdfjs.OPS);
  const printed=SteelReader.sheetId(labels?.[n-1])||r.no||'Page '+n;
  pages.push({...r,n,name:printed,printed});page.cleanup();
 }
 await doc.destroy();
 const built=SteelReader.build(pages,{weight:productionWeight});
 built.model=MemberModel.build(built);
 return built;
}
function extractPredictions(built){
 const model=built.model,resolved=MemberModel.resolve(model,{}, {weight:productionWeight,rows:built.steel.rows});
 const members=resolved.members.map(m=>({id:m.id,page:m.page,kind:m.kind,section:m.size,quantity:m.quantity,lengthFt:m.lengthFt,weight:m.weight,location:{x:m.location.x,y:m.location.y},geometry:m.geometry?.l||null,status:m.status,flags:m.flags||{},occurrenceIds:m.occurrenceIds}));
 const quantityGroups=resolved.groups.map(g=>({id:g.id,page:g.page,kind:g.kind,section:g.size,quantity:g.quantity,lengthFt:g.lengthFt,weight:g.weight,location:{x:g.location.x,y:g.location.y},geometry:g.geometry?.l||null,reason:g.reason,explicit:!!g.explicit,ambiguous:!!g.ambiguous,typ:!!g.typ,unresolved:!!g.unresolved,physicalLocations:!!g.physicalLocations,status:g.status,occurrenceIds:g.occurrenceIds}));
 const steelByPage=new Map((built.steel.sheets||[]).map(s=>[s.page,s]));
 const sheets=built.steel.nav.sheets.map(s=>{const st=steelByPage.get(s.page)||{},scale=st.scale||null;return{page:s.page,label:s.label,printed:s.printed,key:s.key,title:s.title||'',plan:!!st.plan,duplicate:!!st.rep,scale,scaleFt:scale?SteelReader.scaleOf(scale)?.ft??null:null,views:(s.views||[]).map(v=>({n:v.n,title:v.title,location:v.location||{x:v.x,y:v.y}}))}});
 const levels=built.levels.map(l=>({page:l.page,ft:l.ft,type:l.type||'',label:l.label||'',datum:l.datum||'',x:l.x,y:l.y,text:l.txt||''}));
 const references=built.steel.nav.links.map(l=>({page:l.page,view:l.n,targetSheet:l.toS,targetKey:l.k,status:l.bad?'': 'resolved',bad:l.bad||'',targetPage:l.to||null,box:l.box||null}));
 const callouts=model.occurrences.map(o=>({id:o.id,page:o.page,x:o.x,y:o.y,text:o.text||'',kind:o.kind,section:o.size}));
 const signals=[],seen=new Set();
 const rowEntities=new Map();
 for(const m of resolved.members){const e=rowEntities.get(m.rowIndex)||{entityIds:[],occurrenceIds:[]};rowEntities.set(m.rowIndex,e);if(!e.entityIds.includes(m.id))e.entityIds.push(m.id);for(const id of m.occurrenceIds||[])if(!e.occurrenceIds.includes(id))e.occurrenceIds.push(id)}
 for(const g of resolved.groups){const e=rowEntities.get(g.rowIndex)||{entityIds:[],occurrenceIds:[]};rowEntities.set(g.rowIndex,e);if(!e.entityIds.includes(g.id))e.entityIds.push(g.id);for(const id of g.occurrenceIds||[])if(!e.occurrenceIds.includes(id))e.occurrenceIds.push(id)}
 const occOwner=new Map();
 for(const m of resolved.members)for(const id of m.occurrenceIds||[])if(!occOwner.has(id))occOwner.set(id,{entityId:m.id,occurrenceIds:m.occurrenceIds});
 for(const g of resolved.groups)for(const id of g.occurrenceIds||[])if(!occOwner.has(id))occOwner.set(id,{entityId:g.id,occurrenceIds:g.occurrenceIds});
 const ownerAt=(page,anchor)=>{
  if(!anchor)return {};
  let best=null,bd=3;
  for(const o of model.occurrences||[]){if(o.page!==page)continue;const d=Math.hypot(o.x-anchor.x,o.y-anchor.y);if(d<=bd){bd=d;best=o}}
  const owner=best&&occOwner.get(best.id);return owner?{entityId:owner.entityId,occurrenceIds:owner.occurrenceIds}:{};
 };
 const add=(kind,page,anchor,extra={})=>{
  if(!kind||!page)return;
  const entityKey=extra.entityId||(extra.entityIds||[]).join(',')||'';
  const key=[kind,page,anchor?Math.round(anchor.x/8):'',anchor?Math.round(anchor.y/8):'',extra.ref?`${extra.ref.view}/${extra.ref.targetSheet}`:'',entityKey].join('|');
  if(seen.has(key))return;seen.add(key);
  signals.push({id:'sig|'+signals.length+1,kind,page,anchor:anchor?{x:Math.round(anchor.x*100)/100,y:Math.round(anchor.y*100)/100}:null,...extra});
 };
 const auditKind=r=>({unrecognized:'unrecognized-callout',partial:'partial-callout','missing-weight':'missing-weight','typ-note':'typ-note','ambiguous-quantity':'ambiguous-quantity','multiplied-callout':'explicit-quantity','unlabeled-beam':'unlabeled-beam','unknown-size':'unknown-size'}[r]||r);
 for(const a of built.steel.audit||[]){const anchor={x:a.x,y:a.y};add(auditKind(a.reason),a.page,anchor,{detail:a.reason,...ownerAt(a.page,anchor)})}
 for(const r of built.steel.rows||[]){
  const a=r.at?.[0]?{x:r.at[0].x,y:r.at[0].y}:null;
  const owner=rowEntities.get(built.steel.rows.indexOf(r))||{};
  if(r.conf)add('conflicting-section-labels',r.page,a,{detail:'row.conf',...owner});
  if(r.guess)add('guessed-geometry',r.page,a,{detail:'row.guess',...owner});
  if(r.sym)add('column-symbol-assumption',r.page,a,{detail:'row.sym',...owner});
  if(r.prop&&(r.prop.amb||r.prop.compatible===false))add('ambiguous-level-proposal',r.page,a,{detail:'row.prop.amb',...owner});
 }
 for(const m of resolved.members){
  const owner={entityId:m.id,occurrenceIds:m.occurrenceIds};
  if(m.kind==='col'&&m.lengthFt==null)add('column-height-unassigned',m.page,m.location,{detail:'member-unresolved',...owner});
  else if(m.kind!=='col'&&m.quantity>0&&m.lengthFt==null)add('missing-length',m.page,m.location,{detail:'member-unresolved',...owner});
  if(m.flags?.conflict)add('conflicting-section-labels',m.page,m.location,{detail:'member.flags.conflict',...owner});
 }
 for(const g of resolved.groups){
  const kind=g.reason==='detail-only'?'detail-only':g.reason==='typ-note'?'typ-note':g.reason==='ambiguous-quantity'?'ambiguous-quantity':g.reason==='explicit-quantity'?'explicit-quantity':g.reason==='unknown-size'?'unknown-size':g.reason==='unlabeled-beam'?'unlabeled-beam':null;
  if(kind)add(kind,g.page,g.location,{detail:g.reason,entityId:g.id,occurrenceIds:g.occurrenceIds});
 }
 for(const l of built.steel.nav.links||[])if(l.bad){
  const kind=l.bad==='sheet'?'unresolved-reference-missing-sheet':l.bad==='view'?'unresolved-reference-missing-view':l.bad==='amb'?'ambiguous-reference':'unresolved-reference';
  const b=l.box||[0,0,0,0],anchor={x:(b[0]+b[2])/2,y:(b[1]+b[3])/2};
  add(kind,l.page,anchor,{detail:l.bad,ref:{view:l.n,targetSheet:l.k}});
 }
 return{members,quantityGroups,sheets,levels,references,callouts,reviewSignals:signals,rows:built.steel.rows,audit:built.steel.audit,model};
}
module.exports={importFixture,extractPredictions,productionWeight,SteelReader,MemberModel};
