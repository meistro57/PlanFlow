(function(G){
const SCHEMA='planflow.member-model',VERSION='0.6.0',rnd=f=>Math.round(f*48)/48;
const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
const up=s=>clean(s).toUpperCase();
const S=()=>G.SteelReader;
const rkLabel=(r,label)=>['S',label,r.size,r.f??'',r.ref?1:'',r.loose?r.at[0].x+','+r.at[0].y:'',...(r.kind==='col'?['col']:[])].join('|');
const rowKey=r=>rkLabel(r,r.page??r.s);
const normLabel=l=>up(l.label||'');
const levelKey=l=>rnd(l.ft)+'|'+(l.type||'')+'|'+(l.datum||'')+'|'+normLabel(l);
const lvlKey=g=>rnd(g.ft)+'|'+(g.type||'')+'|'+(g.datum||'')+'|'+normLabel(g);
const occKey=(r,a)=>['occ',r.page??r.s,r.kind,r.size,a.x,a.y].join('|');
const orientation=l=>{if(!Array.isArray(l)||l.length<4)return null;const dx=l[2]-l[0],dy=l[3]-l[1];if(Math.abs(dx)<1e-6&&Math.abs(dy)<1e-6)return null;if(Math.abs(dy)<=Math.abs(dx)*.1)return 'horizontal';if(Math.abs(dx)<=Math.abs(dy)*.1)return 'vertical';return 'angled'};
function parseFeet(s){const m=/([+-]?\d+)'\s*-?\s*(?:(\d+)(?![\d\/]))?\s*(?:(\d+)\/(\d+))?\s*"?\s*$/.exec(clean(s));return m?+m[1]+((+m[2]||0)+(m[3]?m[3]/m[4]:0))/12:null}
function levelsCompatible(a,b){
 if(!a||!b)return false;
 const da=up(a.datum),db=up(b.datum);
 if(da&&db&&da!==db)return false;
 if(!!da!==!!db)return false;
 return true;
}
function spanFor(lo,hi,ded){
 const okState=l=>!l.state||l.state==='confirmed'||l.state==='manual';
 if(!okState(lo)||!okState(hi))return{f:null,bad:'confirm both levels before using them',basis:'unresolved',fabrication:false};
 if(!levelsCompatible(lo,hi))return{f:null,bad:'levels use incompatible or unknown datums',basis:'unresolved',fabrication:false};
 const s=S().span(lo.ft,hi.ft,ded);
 return{...s,basis:s.f!=null?'estimated-bearing-difference':'unresolved',fabrication:false};
}
function build(input){
 const rows=input?.steel?.rows||[],sheets=input?.steel?.sheets||[],levels=input?.levels||[];
 const sheetOf=page=>sheets.find(s=>String(s.page)===String(page));
 const model={schema:SCHEMA,version:VERSION,occurrences:[],members:[],quantityGroups:[],rows:[],levels:[],levelGroups:[],review:[]};
 const levelGroups=new Map();
 for(const l of levels){
  const k=levelKey(l);let g=levelGroups.get(k);
  if(!g){g={key:k,id:'g'+k.replace(/[^\w-]/g,'_'),ft:rnd(l.ft),type:l.type||'',label:l.label||'',datum:l.datum||'',norm:normLabel(l),occ:[],n:0,sheets:[],conf:'low'};levelGroups.set(k,g)}
  g.occ.push(l);g.n=g.occ.length;if(!g.sheets.includes(l.sheet))g.sheets.push(l.sheet);
  if(l.conf==='high')g.conf='high';
 }
 for(const g of levelGroups.values()){if(g.sheets.length>1)g.conf='high';g.occ.sort((a,b)=>(a.page||0)-(b.page||0)||(a.y||0)-(b.y||0))}
 model.levelGroups=[...levelGroups.values()].sort((a,b)=>a.ft-b.ft||a.label.localeCompare(b.label));
 model.levels=levels.map((l,i)=>({...l,key:levelKey(l)}));
 const members=[],groups=[],usedIds=new Set();
 for(let ri=0;ri<rows.length;ri++){
  const r=rows[ri],page=r.page??r.s,qf=S().qflags(r,()=>undefined);
  const occs=r.at||[];
  const oks=occs.map(a=>occKey(r,a));
  const rowInfo={rowIndex:ri,rowKey:rowKey(r),kind:r.kind,size:r.size,sheet:r.s,page,memberIds:[],groupIds:[],occurrenceIds:oks,parts:r.parts||1};
  model.rows.push(rowInfo);
  const mkOcc=(a,i)=>({id:oks[i],rowIndex:ri,rowKey:rowInfo.rowKey,sheet:r.s,page,kind:r.kind,size:r.size,x:Math.round(a.x),y:Math.round(a.y),box:a.b||null,text:a.t||'',geometry:Array.isArray(a.l)?[...a.l]:null,qt:a.qt||null,qf:a.qf||null,qp:a.qp||null,explicitQty:a.q!=null?+a.q:null,typ:!!a.typ,parts:a.parts||r.parts||1,source:'drawing-callout'});
  const occRecords=occs.map(mkOcc);model.occurrences.push(...occRecords);
  const baseMember=(a,i,extra)=>{
   let id='mem|p'+page+'|'+r.kind+'|'+r.size+'|'+Math.round(a.x)+','+Math.round(a.y);if(usedIds.has(id))id+='|'+i;usedIds.add(id);
   const m={id,kind:r.kind,size:r.size,sheet:r.s,page,printed:sheetOf(page)?.printed||r.s,rowIndex:ri,rowKey:rowInfo.rowKey,atIndex:i,occurrenceIds:[oks[i]],mark:r.kind==='col'?r.mark:null,sym:!!r.sym,guess:!!r.guess,conf:r.conf||null,unk:!!r.unk,ref:!!r.ref,loose:!!r.loose,parts:r.parts||a.parts||1,comp:r.comp||null,quantity:1,explicitQuantity:a.q!=null?+a.q:null,location:{x:Math.round(a.x),y:Math.round(a.y)},geometry:Array.isArray(a.l)?{l:[...a.l],orientation:orientation(a.l),lengthFt:r.f??null,source:r.guess?'estimated':'measured'}:null,orientation:orientation(a.l),lengthFt:r.f??null,lengthBasis:r.f!=null?(r.guess?'estimated':'measured'):null,source:{sheet:r.s,printed:sheetOf(page)?.printed||r.s,page,rowIndex:ri,atIndex:i,x:Math.round(a.x),y:Math.round(a.y),box:a.b||null,text:a.t||'',qt:a.qt||null,qf:a.qf||null,qp:a.qp||null},flags:{},...extra};
   if(r.conf)m.flags.conflict=r.conf;if(r.sym)m.flags.columnSymbol=true;if(r.guess)m.flags.guessedGeometry=true;
   return m;
  };
  const addMember=(m)=>{members.push(m);rowInfo.memberIds.push(m.id)};
  const addGroup=(extra)=>{
   const first=occs[extra.atIndices[0]]||occs[0]||{x:0,y:0};
   let id='qg|p'+page+'|'+r.kind+'|'+r.size+'|'+Math.round(first.x)+','+Math.round(first.y)+'|'+extra.atIndices.join('.');if(usedIds.has(id))id+='|'+groups.length;usedIds.add(id);
   const g={id,kind:r.kind,size:r.size,sheet:r.s,page,printed:sheetOf(page)?.printed||r.s,rowIndex:ri,rowKey:rowInfo.rowKey,atIndices:extra.atIndices,occurrenceIds:extra.atIndices.map(i=>oks[i]),quantity:extra.quantity,explicit:!!extra.explicit,explicitQuantity:extra.parsedQty??null,ambiguous:!!qf.amb,typ:!!qf.typ,unresolved:true,physicalLocations:false,reason:extra.reason||'unresolved-quantity',location:{x:Math.round(first.x),y:Math.round(first.y)},geometry:extra.geometry??null,orientation:extra.geometry?orientation(extra.geometry.l):null,lengthFt:r.f??null,lengthBasis:r.f!=null?(r.guess?'estimated':'measured'):null,parts:r.parts||first.parts||1,comp:r.comp||null,qt:extra.qt??first.qt??null,qf:extra.qf??first.qf??null,qp:extra.qp??first.qp??null,parsed:qf.parsed.slice(),source:{sheet:r.s,printed:sheetOf(page)?.printed||r.s,page,rowIndex:ri,atIndices:extra.atIndices,box:first.b||null,text:first.t||''}};
   groups.push(g);rowInfo.groupIds.push(g.id);return g;
  };
  if(r.ref){
   addGroup({atIndices:occs.map((_,i)=>i),quantity:0,reason:'detail-only',explicit:false});
   continue;
  }
  if(r.unk||r.loose){
   addGroup({atIndices:occs.map((_,i)=>i),quantity:qf.q||1,reason:r.loose?'unlabeled-beam':'unknown-size',explicit:false});
   continue;
  }
  if(qf.amb||qf.typ){
   addGroup({atIndices:occs.map((_,i)=>i),quantity:qf.q,explicit:!!qf.explicit,reason:qf.typ?'typ-note':'ambiguous-quantity',parsedQty:qf.parsed[0]||null});
   continue;
  }
  for(let i=0;i<occs.length;i++){
   const a=occs[i];
   if(a.q!=null&&+a.q>1){
    const geo=Array.isArray(a.l)?{l:[...a.l],lengthFt:r.f??null,source:r.guess?'estimated':'measured'}:null;
    addGroup({atIndices:[i],quantity:+a.q,explicit:true,reason:'explicit-quantity',parsedQty:+a.q,qt:a.qt,qf:a.qf,qp:a.qp,geometry:geo});
   }else{
    addMember(baseMember(a,i));
   }
  }
 }
 const sheetIndex=p=>sheets.findIndex(s=>String(s.page)===String(p));
 const colMembers=members.filter(m=>m.kind==='col').sort((a,b)=>(sheetIndex(a.page)-sheetIndex(b.page))||(a.location.y-b.location.y)||(a.location.x-b.location.x)||a.id.localeCompare(b.id));
 const marks=new Map();colMembers.forEach((m,i)=>{m.mark='C'+(i+1);marks.set(m.id,m.mark)});
 for(const g of groups)if(g.kind==='col'){const k='Q'+groups.filter(x=>x.kind==='col').indexOf(g)+1;g.mark=k}
 const levelsByPage=new Map();for(const l of levels){if(!l.type)continue;const k=l.page;if(!levelsByPage.has(k))levelsByPage.set(k,[]);levelsByPage.get(k).push(l)}
 for(const m of colMembers){
  const lv=levelsByPage.get(m.page)||[],near=lv.filter(l=>Math.hypot((l.x||0)-m.location.x,(l.y||0)-m.location.y)<=240);
  if(near.length<2)continue;
  const keys=new Set();const uniq=[];for(const l of near){const k=levelKey(l);if(keys.has(k))continue;keys.add(k);uniq.push(l)}
  if(uniq.length<2)continue;
  const lo=uniq.reduce((a,b)=>b.ft<a.ft?b:a),hi=uniq.reduce((a,b)=>b.ft>a.ft?b:a);
  if(hi.ft===lo.ft)continue;
  const datums=[...new Set(uniq.map(l=>l.datum||''))];
  let compat=true;for(let i=0;i<uniq.length;i++)for(let j=i+1;j<uniq.length;j++)if(!levelsCompatible(uniq[i],uniq[j]))compat=false;
  const amb=uniq.length>2||datums.length>1||!compat;
  m.proposal={lower:{ft:rnd(lo.ft),type:lo.type,label:lo.label,datum:lo.datum||'',key:levelKey(lo),sheet:lo.sheet,page:lo.page},upper:{ft:rnd(hi.ft),type:hi.type,label:hi.label,datum:hi.datum||'',key:levelKey(hi),sheet:hi.sheet,page:hi.page},diff:rnd(hi.ft-lo.ft),conf:amb?'low':uniq.length===2?'high':'med',amb,datums,compatible:compat,evidence:uniq.map(l=>({ft:rnd(l.ft),type:l.type,label:l.label,datum:l.datum||'',sheet:l.sheet,page:l.page,x:l.x,y:l.y,txt:l.txt,key:levelKey(l)}))};
 }
 model.members=members;model.quantityGroups=groups;
 return model;
}
function levelModel(model,ed){
 const out=[];const state=(ed['~lvk']||{}),ovs=(ed['~lvl']||{});
 for(const l of ed['~lv']||[])out.push({id:l.id,ft:l.ft,type:l.type,label:l.label,datum:l.datum||'',src:'manual',state:'manual',conf:'high',n:0,sheets:[],occ:[],key:levelKey(l),local:normLabel(l)});
 for(const g of model?.levelGroups||[]){const k=lvlKey(g),ov=ovs[k]||{};
  out.push({id:g.id,key:k,ft:g.ft,type:ov.type||g.type||'',label:ov.label||g.label||'',datum:ov.datum!=null?ov.datum:(g.datum||''),local:normLabel({label:ov.label||g.label}),src:'extracted',state:state[k]||'candidate',conf:g.conf,n:g.n,sheets:g.sheets||[],occ:g.occ||[]})}
 out.sort((a,b)=>a.ft-b.ft||String(a.label).localeCompare(String(b.label)));
 return out;
}
const confirmedLevels=(model,ed)=>levelModel(model,ed).filter(l=>l.state==='confirmed'||l.state==='manual');
function migrate(ed,model){
 if(!ed||!model)return{changed:false,state:ed?.['~model'],review:[]};
 let changed=false;
 if(!ed['~legacyEd']){
  const snap={};let any=false;for(const k of Object.keys(ed)){if(k==='~legacyEd'||k==='~model')continue;any=true;snap[k]=JSON.parse(JSON.stringify(ed[k]))}
  if(any){ed['~legacyEd']=snap;changed=true}
 }
 let st=ed['~model'];
 if(!st||st.schema!==SCHEMA||st.version!==VERSION){
  st={schema:SCHEMA,version:VERSION,migratedFrom:st?.version||'0.5.2',members:st?.members||{},groups:st?.groups||{},review:st?.review||[],migratedRows:st?.migratedRows||{},levelsMigrated:st?.levelsMigrated||{}};
  ed['~model']=st;changed=true;
 }
 if(!st._migrated){
  for(const info of model.rows||[]){
   const e=ed[info.rowKey];if(!e||typeof e!=='object')continue;
   const fields={};for(const f of ['lo','hi','ded','f','q','z','k','st','re'])if(e[f]!=null&&e[f]!=='')fields[f]=e[f];
   if(!Object.keys(fields).length)continue;
   const targets=[...info.memberIds,...info.groupIds];if(!targets.length)continue;
   if(targets.length===1&&info.kind==='col'){
    const id=targets[0],store=info.memberIds.length?st.members:st.groups;store[id]=store[id]||{};
    for(const[k,v]of Object.entries(fields))if(store[id][k]===undefined)store[id][k]=v;
    st.migratedRows[info.rowKey]=id;changed=true;
   }else if(targets.length>1){
    const rid='rev|legacy|'+info.rowKey;
    if(!st.review.some(r=>r.id===rid)){st.review.push({id:rid,type:'legacy-ambiguous-assignment',rowKey:info.rowKey,rowIndex:info.rowIndex,targetIds:targets,fields:JSON.parse(JSON.stringify(fields)),message:'Legacy grouped assignment retained for review; it was not copied to individual members.',status:'open'});changed=true}
   }
  }
  const newKeys=new Set((model.levelGroups||[]).map(g=>lvlKey(g)));
  const migrateMap=(srcKey,prop)=>{const src=ed[srcKey];if(!src)return;for(const oldKey of Object.keys(src)){
   if(newKeys.has(oldKey))continue;
   const p=oldKey.split('|');if(p.length!==3)continue;
   const cands=(model.levelGroups||[]).filter(g=>rnd(g.ft)+'|'+(g.type||'')+'|'+(g.datum||'')===oldKey);
   if(cands.length===1){if(st.levelsMigrated[prop+':'+oldKey])continue;src[cands[0].key]??=src[oldKey];st.levelsMigrated[prop+':'+oldKey]=cands[0].key;changed=true}
   else if(cands.length>1){const rid='rev|legacy-lv|'+prop+'|'+oldKey;if(!st.review.some(r=>r.id===rid)){st.review.push({id:rid,type:'legacy-ambiguous-level',rowKey:oldKey,prop:srcKey,targetIds:cands.map(c=>c.key),fields:{value:src[oldKey]},message:'Legacy level edit matches more than one datum, type or named level group and needs review.',status:'open'});changed=true}}
  }};
  migrateMap('~lvk','state');migrateMap('~lvl','override');
  st._migrated=true;changed=true;
 }
 return{changed,state:st,review:st.review||[]};
}
function resolve(model,ed,opts){
 opts=opts||{};const w=opts.weight||(()=>null),allLv=levelModel(model,ed),byId=new Map(allLv.map(l=>[l.id,l])),byKey=new Map(allLv.map(l=>[l.key,l]));
 const st=ed?.['~model']||{},me=st.members||{},ge=st.groups||{};
 const reviewBlock=new Map();for(const r of st.review||[])if(r.status!=='resolved'&&r.type==='legacy-ambiguous-assignment')reviewBlock.set(r.rowKey,r);
 const rowInfoByIndex=new Map((model.rows||[]).map(r=>[r.rowIndex,r]));
 const members=model.members.map(m=>{
  const ro=ed?.[m.rowKey]||{},e=me[m.id]||{},occs=m.occurrenceIds.map(id=>ed?.[id]||{});
  const pendingReview=reviewBlock.has(m.rowKey),rowInfo=rowInfoByIndex.get(m.rowIndex),targetCount=(rowInfo?.memberIds?.length||0)+(rowInfo?.groupIds?.length||0);
  const blocked=pendingReview||(targetCount>1&&m.kind==='col');
  const rowAllowed=!blocked&&targetCount===1;
  const pick=f=>e[f]!=null&&e[f]!==''?e[f]:(rowAllowed&&ro[f]!=null&&ro[f]!==''?ro[f]:undefined);
  const size=up(pick('z'))||m.size,kind=pick('k')||m.kind;
  const ignored=occs.some(o=>o.st==='ignored')||e.st==='ignored'||e.status==='ignored';
  const typedQ=occs.map(o=>o.q).find(v=>v!=null&&v!==''&&Number.isSafeInteger(+v)&&+v>=0);
  const eq=pick('q');const q=ignored?0:typedQ!=null?+typedQ:eq!=null&&eq!==''&&Number.isSafeInteger(+eq)&&+eq>=0?+eq:m.quantity;
  const loId=pick('lo'),hiId=pick('hi'),ded=pick('ded');
  const lo=loId?byId.get(loId):null,hi=hiId?byId.get(hiId):null;
  let lengthFt=m.lengthFt,lengthBasis=m.lengthBasis,lengthBad='',lengthSource='';
  const ef=pick('f');
  if(ef!=null&&ef!==''){const f=parseFeet(ef);if(Number.isFinite(f)&&f>0){lengthFt=f;lengthBasis='manual-length';lengthSource='manual'}else{lengthFt=null;lengthBasis='invalid-manual-length';lengthSource='manual'}}
  else if(lo||hi){
   if(lo&&hi){const sp=spanFor(lo,hi,ded);lengthFt=sp.f;lengthBad=sp.bad||'';lengthBasis=sp.f!=null?'estimated-bearing-difference':'unresolved';lengthSource='levels'}
   else{lengthFt=null;lengthBad='both lower and upper levels are needed';lengthBasis='unresolved';lengthSource='levels'}
  }else if(m.lengthFt!=null){lengthSource=m.geometry?.source||m.lengthBasis||'measured'}
  else if(lo||hi){lengthFt=null;lengthBasis='unresolved';lengthSource='levels'}
  const lb=w(size),weight=lb==null||lengthFt==null?null:lb*lengthFt*q;
  const verified=occs.some(o=>o.st==='verified')||e.st==='verified'||e.verified;
  return{...m,size,kind,quantity:q,weight,lengthFt,lengthBasis,lengthBad,lengthSource,lower:lo||null,upper:hi||null,deduction:ded??'',deductionFt:ded?(S().deduct(ded)??null):0,ignored,verified,status:ignored?'ignored':verified?'verified':q>0&&(lengthFt==null||lb==null)?'unresolved':'draft',occurrenceStatuses:occs,legacyBlocked:pendingReview,edits:e,rowEdits:ro};
 });
 const groups=model.quantityGroups.map(g=>{
  const ro=ed?.[g.rowKey]||{},e=ge[g.id]||{};
  const rowInfo=rowInfoByIndex.get(g.rowIndex);
  const pendingReview=reviewBlock.has(g.rowKey),targetCount=(rowInfo?.memberIds?.length||0)+(rowInfo?.groupIds?.length||0);
  const blocked=pendingReview||(g.kind==='col'&&targetCount>1);
  const rowAllowed=!blocked&&targetCount===1;
  const pick=f=>e[f]!=null&&e[f]!==''?e[f]:(rowAllowed&&ro[f]!=null&&ro[f]!==''?ro[f]:undefined);
  const occStates=g.occurrenceIds.map(id=>ed?.[id]||{});
  const ignored=occStates.length&&occStates.every(o=>o.st==='ignored')||e.st==='ignored'||e.status==='ignored';
  let base=0;
  if(g.reason!=='detail-only')for(let i=0;i<g.occurrenceIds.length;i++){
   const oe=occStates[i];
   if(oe.st==='ignored')continue;
   if(oe.q!=null&&oe.q!==''&&Number.isSafeInteger(+oe.q)&&+oe.q>=0){base+=+oe.q;continue}
   if(g.ambiguous||g.typ||g.reason==='unknown-size'||g.reason==='unlabeled-beam')base+=1;
   else if(g.explicit)base+=g.quantity;
   else base+=g.quantity||1;
  }
  const eq=pick('q');const q=ignored?0:eq!=null&&eq!==''&&Number.isSafeInteger(+eq)&&+eq>=0?+eq:e.q!=null&&e.q!==''&&Number.isSafeInteger(+e.q)&&+e.q>=0?+e.q:base;
  const size=up(pick('z'))||g.size,kind=pick('k')||g.kind;
  const ef=pick('f');let lengthFt=g.lengthFt,lengthBasis=g.lengthBasis,lengthSource='';
  if(ef!=null&&ef!==''){const f=parseFeet(ef);if(Number.isFinite(f)&&f>0){lengthFt=f;lengthBasis='manual-length';lengthSource='manual'}else{lengthFt=null;lengthBasis='invalid-manual-length';lengthSource='manual'}}
  else if(g.lengthFt!=null)lengthSource=g.geometry?.source||g.lengthBasis||'measured';
  const lb=w(size),weight=lb==null||lengthFt==null?null:lb*lengthFt*q;
  const verified=occStates.some(o=>o.st==='verified')||e.st==='verified'||e.verified;
  return{...g,size,kind,quantity:q,weight,lengthFt,lengthBasis,lengthSource,ignored,verified,status:ignored?'ignored':verified?'verified':q>0&&(lengthFt==null||lb==null)?'unresolved':g.reason==='detail-only'?'detail-only':'draft',legacyBlocked:pendingReview,edits:e,rowEdits:ro};
 });
 const rowOverrides=[];
 for(const info of model.rows||[]){
  const n=(info.memberIds?.length||0)+(info.groupIds?.length||0);
  if(n<=1||info.kind==='col')continue;
  const ro=ed?.[info.rowKey]||{};
  if(ro.q==null||ro.q==='')continue;
  if(reviewBlock.has(info.rowKey))continue;
  const rv=Number(ro.q);if(!Number.isSafeInteger(rv)||rv<0)continue;
  const row=(opts.rows||[])[info.rowIndex];if(!row)continue;
  const size=up(ro.z)||row.size,H=(ro.k!==undefined?ro.k:row.kind)||row.kind;
  let len=row.f;if(ro.f!=null&&ro.f!==''){const f=parseFeet(ro.f);if(Number.isFinite(f)&&f>0)len=f}
  const lb=w(size),weight=lb==null||len==null?null:lb*len*rv;
  rowOverrides.push({rowIndex:info.rowIndex,rowKey:info.rowKey,sheet:row.s,size,kind:H,quantity:rv,lengthFt:len,weight,parts:row.parts||1,comp:row.comp||null,lengthBasis:ro.f?'manual-length':row.guess?'estimated':'measured',ignored:false,status:'draft',groupedOverride:true});
 }
 return{model,members,groups,levels:allLv,levelGroups:model.levelGroups,rowOverrides,review:st.review||[]};
}
function targetsForRow(info){
 const out=[];
 if(!info)return out;
 for(const id of info.memberIds||[])out.push(id);
 for(const id of info.groupIds||[])out.push(id);
 return out;
}
function aggregate(model,ed,opts){
 opts=opts||{};const res=resolve(model,ed,opts);
 const overrideRows=new Set(res.rowOverrides.map(r=>r.rowIndex));
 const members=res.members.filter(m=>!overrideRows.has(m.rowIndex));
 const groups=res.groups.filter(g=>!overrideRows.has(g.rowIndex));
 const all=[...members,...groups,...res.rowOverrides];
 const bySize=new Map();const totals={pieces:0,components:0,weight:0,missing:0,unresolved:0,members:0,quantityGroups:0};
 for(const m of members){if(m.ignored)continue;totals.members++;totals.pieces+=m.quantity;totals.components+=m.quantity*(m.parts||1);if(m.weight!=null)totals.weight+=m.weight;else if(m.quantity>0)totals.missing++;if(m.status==='unresolved')totals.unresolved++;
  let e=bySize.get(m.size);if(!e){e={size:m.size,pieces:0,components:0,weight:0,length:0,missing:0,members:0,groups:0};bySize.set(m.size,e)}e.pieces+=m.quantity;e.components+=m.quantity*(m.parts||1);e.members++;if(m.weight!=null){e.weight+=m.weight;e.length+=(m.lengthFt||0)*m.quantity}else if(m.quantity>0)e.missing++}
 for(const g of groups){if(g.ignored)continue;totals.quantityGroups++;totals.pieces+=g.quantity;totals.components+=g.quantity*(g.parts||1);if(g.weight!=null)totals.weight+=g.weight;else if(g.quantity>0)totals.missing++;if(g.status==='unresolved')totals.unresolved++;
  let e=bySize.get(g.size);if(!e){e={size:g.size,pieces:0,components:0,weight:0,length:0,missing:0,members:0,groups:0};bySize.set(g.size,e)}e.pieces+=g.quantity;e.components+=g.quantity*(g.parts||1);e.groups++;if(g.weight!=null){e.weight+=g.weight;e.length+=(g.lengthFt||0)*g.quantity}else if(g.quantity>0)e.missing++}
 for(const r of res.rowOverrides){totals.pieces+=r.quantity;totals.components+=r.quantity*(r.parts||1);if(r.weight!=null)totals.weight+=r.weight;else if(r.quantity>0)totals.missing++;if(r.status==='unresolved')totals.unresolved++;
  let e=bySize.get(r.size);if(!e){e={size:r.size,pieces:0,components:0,weight:0,length:0,missing:0,members:0,groups:0};bySize.set(r.size,e)}e.pieces+=r.quantity;e.components+=r.quantity*(r.parts||1);if(r.weight!=null){e.weight+=r.weight;e.length+=(r.lengthFt||0)*r.quantity}else if(r.quantity>0)e.missing++}
 return{resolved:res,members,groups,rowOverrides:res.rowOverrides,all,bySize:[...bySize.values()].sort((a,b)=>b.weight-a.weight||a.size.localeCompare(b.size,'en',{numeric:true})),totals};
}
G.MemberModel={SCHEMA,VERSION,SCHEMA_VERSION:VERSION,build,levelModel,levels:confirmedLevels,levelKey,lvlKey,levelsCompatible,spanFor,migrate,resolve,aggregate,rowKey,occKey,parseFeet,targetsForRow};
})(typeof window!=='undefined'?window:globalThis);
