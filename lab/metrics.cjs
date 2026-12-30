const DEFAULT_TOLERANCES={locationTolerancePt:72,lengthToleranceFt:.02,elevationToleranceFt:.02,weightToleranceLb:1,reviewRadiusPt:120,abstentionRadiusPt:80,evidenceRadiusPt:32,geometryTolerancePt:8,locationClaimTolerancePt:2};
const MAX_KEYS=new Set(['lengthMaxErrorFt','weightMaxErrorLb','locationMaxErrorPt']);
const REWARD=1e9,BIG=1e15;
const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
const normSection=s=>clean(s).toUpperCase().replace(/[×]/g,'X').replace(/\s*X\s*/g,'X').replace(/\b(2L|HSS|TS|WT|MT|ST|MC|HP|W|C|S|L)\s+(?=[\d.])/g,'$1');
const normSheet=s=>clean(s).toUpperCase().replace(/[\s-]/g,'').replace(/^([A-Z]+)0+(?=\d)/,'$1');
const normView=s=>clean(s).toUpperCase();
const pointDist=(a,b)=>{if(!a||!b)return Infinity;const ax=Number(a.x),ay=Number(a.y??0),bx=Number(b.x),by=Number(b.y??0);if(![ax,ay,bx,by].every(Number.isFinite))return Infinity;return Math.hypot(ax-bx,ay-by)};
const r6=n=>Math.round(n*1e6)/1e6;
function geometryLines(g){
 if(!g)return [];
 if(Array.isArray(g)&&g.length===4&&g.every(v=>typeof v==='number'))return [g];
 if(Array.isArray(g)&&Array.isArray(g[0])&&g[0].length===4&&g[0].every(v=>typeof v==='number'))return g.filter(l=>Array.isArray(l)&&l.length===4&&l.every(v=>typeof v==='number'));
 if(g.line)return geometryLines(g.line);
 if(g.lines)return geometryLines(g.lines);
 if(g.l)return geometryLines(g.l);
 return [];
}
function lineMid(g){if(!g)return null;if(Array.isArray(g)&&g.length===4&&g.every(v=>typeof v==='number'))return{x:(g[0]+g[2])/2,y:(g[1]+g[3])/2};if(Array.isArray(g)&&Array.isArray(g[0])&&g[0].length===4)return g.map(lineMid);if(g.line)return lineMid(g.line);if(g.lines)return g.lines.map(lineMid);return null}
function lineEnds(l){return[{x:l[0],y:l[1]},{x:l[2],y:l[3]}]}
function lineDistance(a,b){const [a1,a2]=lineEnds(a),[b1,b2]=lineEnds(b);const d1=Math.max(pointDist(a1,b1),pointDist(a2,b2));const d2=Math.max(pointDist(a1,b2),pointDist(a2,b1));return Math.min(d1,d2)}
function lineOrientation(l){const dx=l[2]-l[0],dy=l[3]-l[1];if(Math.abs(dx)<1e-6&&Math.abs(dy)<1e-6)return null;if(Math.abs(dy)<=Math.abs(dx)*.1)return 'horizontal';if(Math.abs(dx)<=Math.abs(dy)*.1)return 'vertical';return 'angled'}
function linesOrientation(lines){if(!lines.length)return null;const os=lines.map(lineOrientation).filter(Boolean);if(!os.length)return null;return os.every(o=>o===os[0])?os[0]:'mixed'}
function geometryMatches(expectedLines,predictedLines,tol){
 if(!expectedLines.length)return true;
 if(predictedLines.length!==expectedLines.length)return false;
 const used=new Set();
 for(const el of expectedLines){
  let best=-1,bd=Infinity;
  for(let j=0;j<predictedLines.length;j++){
   if(used.has(j))continue;
   const d=lineDistance(el,predictedLines[j]);
   if(d<bd){bd=d;best=j}
  }
  if(best<0||bd>tol)return false;
  used.add(best);
 }
 return true;
}
function entityDistance(expected,predicted){
 let d=pointDist(expected.location,predicted.location);
 const em=lineMid(expected.geometryLine),pm=lineMid(predicted.geometry);
 const list=arr=>Array.isArray(arr)&&arr.length&&arr[0]&&typeof arr[0]==='object'?arr:(arr?[arr]:[]);
 for(const a of list(em))for(const b of list(pm)){const q=pointDist(a,b);if(q<d)d=q}
 return d;
}
function hungarian(cost){
 const n=cost.length;if(!n)return [];
 const u=Array(n+1).fill(0),v=Array(n+1).fill(0),p=Array(n+1).fill(0),way=Array(n+1).fill(0);
 for(let i=1;i<=n;i++){
  p[0]=i;let j0=0;const minv=Array(n+1).fill(Infinity),used=Array(n+1).fill(false);
  do{
   used[j0]=true;const i0=p[j0];let delta=Infinity,j1=0;
   for(let j=1;j<=n;j++)if(!used[j]){const cur=cost[i0-1][j-1]-u[i0]-v[j];if(cur<minv[j]){minv[j]=cur;way[j]=j0}if(minv[j]<delta){delta=minv[j];j1=j}}
   for(let j=0;j<=n;j++){if(used[j]){u[p[j]]+=delta;v[j]-=delta}else minv[j]-=delta}
   j0=j1;
  }while(p[j0]!==0);
  do{const j1=way[j0];p[j0]=p[j1];j0=j1}while(j0);
 }
 const ans=Array(n).fill(-1);for(let j=1;j<=n;j++)if(p[j]>0)ans[p[j]-1]=j-1;return ans;
}
const stableKey=(x,i)=>[x?.id??'',x?.page??x?.n??'',x?.kind??'',x?.n??x?.view??'',x?.targetSheet??x?.targetKey??'',x?.type??'',x?.reason??'',x?.text??x?.title??'',x?.key??'',x?.location?.x??x?.x??'',x?.location?.y??x?.y??'',x?.id==null?i:''].map(v=>String(v??'')).join('|');
const cmpEntity=(a,ia,b,ib)=>{const ka=stableKey(a,ia),kb=stableKey(b,ib);return ka<kb?-1:ka>kb?1:ia-ib};
function matchPairs(expected,predicted,bucketKey,edge){
 const buckets=new Map();
 expected.forEach((e,i)=>{const k=bucketKey(e,i);let b=buckets.get(k);if(!b){b={E:[],P:[]};buckets.set(k,b)}b.E.push(i)});
 predicted.forEach((p,j)=>{const k=bucketKey(p,j);const b=buckets.get(k);if(b)b.P.push(j)});
 const matches=[],usedE=new Set(),usedP=new Set();
 for(const k of [...buckets.keys()].sort()){
  const {E,P}=buckets.get(k);if(!E.length||!P.length)continue;
  const es=[...E].sort((a,b)=>cmpEntity(expected[a],a,expected[b],b));
  const ps=[...P].sort((a,b)=>cmpEntity(predicted[a],a,predicted[b],b));
  const n=Math.max(es.length,ps.length);
  const cost=Array.from({length:n},()=>Array(n).fill(0));
  const edges=Array.from({length:n},()=>Array(n).fill(null));
  for(let a=0;a<n;a++)for(let b=0;b<n;b++){
   if(a>=es.length||b>=ps.length){cost[a][b]=0;continue}
   const res=edge(expected[es[a]],predicted[ps[b]]);
   if(res&&Number.isFinite(res.cost)&&Number.isFinite(res.distance??0)){edges[a][b]=res;cost[a][b]=res.cost-REWARD+((a*(n+1)+b)*1e-9)}
   else cost[a][b]=BIG;
  }
  const asg=hungarian(cost);
  for(let a=0;a<es.length;a++){
   const b=asg[a];if(b<0||b>=ps.length)continue;
   const ed=edges[a][b];if(!ed)continue;
   const i=es[a],j=ps[b];usedE.add(i);usedP.add(j);
   matches.push({expected:expected[i],predicted:predicted[j],distance:r6(ed.distance??0),cost:r6(ed.cost??ed.distance??0),edge:ed});
  }
 }
 matches.sort((a,b)=>cmpEntity(a.expected,-1,b.expected,-1)||cmpEntity(a.predicted,-1,b.predicted,-1));
 return {matches,missed:expected.filter((_,i)=>!usedE.has(i)),falsePositives:predicted.filter((_,j)=>!usedP.has(j))};
}
function greedyMatch(expected,predicted,{tolerance=72,key=null,distance=null,valid=null,bucketKey=null}={}){
 const distFn=distance||entityDistance;
 if(valid)return matchPairs(expected,predicted,bucketKey||((x,i)=>i),valid);
 if(key)return matchPairs(expected,predicted,x=>key(x),(e,p)=>{const raw=distance?distFn(e,p):0;const d=Number.isFinite(raw)?raw:1e4;return{cost:d,distance:d}});
 return matchPairs(expected,predicted,x=>String(x.page??0),(e,p)=>{
  if((e.page??0)!==(p.page??0))return null;
  const d=distFn(e,p);
  if(!(d<=tolerance))return null;
  return {cost:d,distance:d};
 });
}
function entityAnchors(entity){
 const out=[];if(!entity)return out;
 if(entity.location)out.push(entity.location);
 else if(typeof entity.x==='number'&&typeof entity.y==='number')out.push({x:entity.x,y:entity.y});
 const addLine=l=>{if(!l)return;const [a,b]=lineEnds(l);out.push(a,b,{x:(a.x+b.x)/2,y:(a.y+b.y)/2})};
 for(const l of geometryLines(entity.geometry))addLine(l);
 for(const l of geometryLines(entity.geometryLine))addLine(l);
 return out;
}
function pointNearEntity(anchor,entity,radius){
 if(!anchor)return false;
 return entityAnchors(entity).some(a=>pointDist(anchor,a)<=radius);
}
function signalRelevantToEntity(sig,entity,page,kinds,tol,options={}){
 if(!sig||!entity)return false;
 if(String(sig.page)!==String(page))return false;
 if(kinds&&kinds.length&&!kinds.includes(sig.kind))return false;
 if(sig.ref&&!options.allowRef)return false;
 const entityIds=new Set([entity.id,...(entity.entityId?[entity.entityId]:[]),...(entity.entityIds||[])].filter(v=>v!=null));
 const occ=new Set(entity.occurrenceIds||[]);
 if(sig.entityId!=null){
  if(!entityIds.has(sig.entityId))return false;
  if(sig.occurrenceIds&&sig.occurrenceIds.length&&occ.size&&!sig.occurrenceIds.some(id=>occ.has(id))&&options.requireOccurrence)return false;
  return true;
 }
 if(Array.isArray(sig.entityIds)&&sig.entityIds.length){
  if(!sig.entityIds.some(id=>entityIds.has(id)))return false;
  return true;
 }
 if(Array.isArray(sig.occurrenceIds)&&sig.occurrenceIds.length){
  if(!sig.occurrenceIds.some(id=>occ.has(id)))return false;
  return true;
 }
 if(sig.anchor&&pointNearEntity(sig.anchor,entity,tol.evidenceRadiusPt))return true;
 return false;
}
function emptyAreaSilent(){return{wrongUnflagged:0,falsePositiveUnflagged:0,omissionsUnflagged:0}}
function emptyEntityCounts(){return{
 expected:0,predicted:0,matched:0,missed:0,falsePositives:0,
 kindEvaluable:0,kindCorrect:0,
 geometryEvaluable:0,geometryPresent:0,geometryCorrect:0,
 orientationEvaluable:0,orientationCorrect:0,
 sectionEvaluable:0,sectionCorrect:0,
 reasonEvaluable:0,reasonCorrect:0,
 quantityEvaluable:0,quantityCorrect:0,
 locationEvaluable:0,locationCorrect:0,locationErrorSumPt:0,locationMaxErrorPt:0,
 physicalLocationEvaluable:0,physicalLocationCorrect:0,
 lengthMeasurable:0,lengthMeasured:0,lengthWithinTolerance:0,lengthAbsErrorSum:0,lengthMaxErrorFt:0,
 weightKnownExpected:0,weightPredicted:0,weightWithinTolerance:0,weightAbsErrorSum:0,weightMaxErrorLb:0,weightMissing:0,weightUnconfirmed:0,
 e2eExpected:0,e2eMatched:0,
 e2eKindEvaluable:0,e2eKindCorrect:0,
 e2eGeometryEvaluable:0,e2eGeometryCorrect:0,
 e2eOrientationEvaluable:0,e2eOrientationCorrect:0,
 e2eSectionEvaluable:0,e2eSectionCorrect:0,
 e2eReasonEvaluable:0,e2eReasonCorrect:0,
 e2eQuantityEvaluable:0,e2eQuantityCorrect:0,
 e2eLocationEvaluable:0,e2eLocationCorrect:0,
 e2ePhysicalLocationEvaluable:0,e2ePhysicalLocationCorrect:0,
 e2eLengthMeasurable:0,e2eLengthMeasured:0,e2eLengthWithinTolerance:0,
 e2eWeightKnownExpected:0,e2eWeightPredicted:0,e2eWeightWithinTolerance:0,e2eWeightMissing:0,e2eWeightUnconfirmed:0
}}
function bump(extra,area,key){extra.silent[key]++;if(!extra.silent.byArea[area])extra.silent.byArea[area]=emptyAreaSilent();extra.silent.byArea[area][key]++}
function scoreEntities(expected,predicted,tolerances,signals,extra,{area='members',group=false}={}){
 const counts=emptyEntityCounts(),diagnostics={missed:[],falsePositives:[],wrong:[]};
 counts.expected=expected.length;counts.predicted=predicted.length;
 const measurable=e=>e.measurable&&(e.lengthFt!=null||(e.acceptableLengths&&e.acceptableLengths.length));
 for(const e of expected){
  counts.e2eExpected++;
  if(e.kind!=null)counts.e2eKindEvaluable++;
  if(e.acceptableSections&&e.acceptableSections.length)counts.e2eSectionEvaluable++;
  if(e.quantity!=null)counts.e2eQuantityEvaluable++;
  if(e.reason!=null)counts.e2eReasonEvaluable++;
  if(group&&e.location)counts.e2eLocationEvaluable++;
  if(group)counts.e2ePhysicalLocationEvaluable++;
  const el=geometryLines(e.geometryLine);if(el.length)counts.e2eGeometryEvaluable++;
  if(linesOrientation(el)!=null)counts.e2eOrientationEvaluable++;
  if(measurable(e))counts.e2eLengthMeasurable++;
  if(typeof e.expectedWeightLb==='number'){counts.e2eWeightKnownExpected++;counts.e2eWeightMissing++}
 }
 const m=greedyMatch(expected,predicted,{tolerance:tolerances.locationTolerancePt,distance:entityDistance});
 counts.matched=m.matches.length;counts.missed=m.missed.length;counts.falsePositives=m.falsePositives.length;
 counts.e2eMatched=m.matches.length;
 for(const x of m.matches){
  const e=x.expected,p=x.predicted,reasons=[];
  const kindEval=e.kind!=null;
  const kindOk=String(p.kind||'').toLowerCase()===String(e.kind||'').toLowerCase();
  if(kindEval){counts.kindEvaluable++;if(kindOk){counts.kindCorrect++;counts.e2eKindCorrect++}else reasons.push('kind')}
  const el=geometryLines(e.geometryLine),pl=geometryLines(p.geometry);
  if(el.length){
   counts.geometryEvaluable++;
   if(pl.length)counts.geometryPresent++;
   const geomOk=geometryMatches(el,pl,tolerances.geometryTolerancePt);
   if(geomOk){counts.geometryCorrect++;counts.e2eGeometryCorrect++}else reasons.push(pl.length?'geometry':'geometry-missing');
   const eo=linesOrientation(el),po=linesOrientation(pl);
   if(eo!=null){
    counts.orientationEvaluable++;
    const oriOk=po!=null&&po===eo;
    if(oriOk){counts.orientationCorrect++;counts.e2eOrientationCorrect++}else if(pl.length)reasons.push('orientation');
   }
  }
  if(e.acceptableSections&&e.acceptableSections.length){
   counts.sectionEvaluable++;const ok=e.acceptableSections.map(normSection).includes(normSection(p.section));
   if(ok){counts.sectionCorrect++;counts.e2eSectionCorrect++}else reasons.push('section');
  }
  if(e.reason!=null){
   counts.reasonEvaluable++;const ok=clean(p.reason)===clean(e.reason);
   if(ok){counts.reasonCorrect++;counts.e2eReasonCorrect++}else reasons.push('reason');
  }
  if(e.quantity!=null){
   counts.quantityEvaluable++;const ok=p.quantity===e.quantity;
   if(ok){counts.quantityCorrect++;counts.e2eQuantityCorrect++}else reasons.push('quantity');
  }
  if(group&&e.location){
   counts.locationEvaluable++;const d=pointDist(e.location,p.location);
   counts.locationErrorSumPt+=d;counts.locationMaxErrorPt=Math.max(counts.locationMaxErrorPt,d);
   const ok=d<=(tolerances.locationClaimTolerancePt??2);
   if(ok){counts.locationCorrect++;counts.e2eLocationCorrect++}else reasons.push('location');
   counts.physicalLocationEvaluable++;
   const expClaim=e.physicalLocations===true,predClaim=p.physicalLocations===true;
   if(expClaim===predClaim){counts.physicalLocationCorrect++;counts.e2ePhysicalLocationCorrect++}else reasons.push('physical-location-claim');
  }
  if(measurable(e)){
   counts.lengthMeasurable++;
   const targets=(e.acceptableLengths&&e.acceptableLengths.length?e.acceptableLengths:[e.lengthFt]).filter(v=>typeof v==='number');
   const plen=typeof p.lengthFt==='number'?p.lengthFt:null;
   if(plen==null){reasons.push('length-missing')}
   else{
    counts.lengthMeasured++;counts.e2eLengthMeasured++;
    const err=Math.min(...targets.map(t=>Math.abs(plen-t)));
    counts.lengthAbsErrorSum+=err;counts.lengthMaxErrorFt=Math.max(counts.lengthMaxErrorFt,err);
    if(err<=tolerances.lengthToleranceFt){counts.lengthWithinTolerance++;counts.e2eLengthWithinTolerance++}else reasons.push('length');
   }
  }
  const ew=typeof e.expectedWeightLb==='number'?e.expectedWeightLb:null;
  const pw=typeof p.weight==='number'?p.weight:null;
  if(ew!=null){
   counts.weightKnownExpected++;
   if(pw==null){counts.weightMissing++;reasons.push('weight-missing')}
   else{
    counts.weightPredicted++;counts.e2eWeightPredicted++;counts.e2eWeightMissing--;
    const err=Math.abs(pw-ew),tol=Math.max(tolerances.weightToleranceLb,Math.abs(ew)*.001);
    counts.weightAbsErrorSum+=err;counts.weightMaxErrorLb=Math.max(counts.weightMaxErrorLb,err);
    if(err<=tol){counts.weightWithinTolerance++;counts.e2eWeightWithinTolerance++}else reasons.push('weight');
   }
  }else if(pw!=null){counts.weightUnconfirmed++;counts.e2eWeightUnconfirmed++;if(e.reviewRequired)reasons.push('unconfirmed-weight')}
  if(reasons.length){
   const loc=p.location||e.location;
   const kinds=e.reviewReasons&&e.reviewReasons.length?e.reviewReasons:null;
   const flagged=signals.some(s=>signalRelevantToEntity(s,p,p.page||e.page,kinds,tolerances));
   diagnostics.wrong.push({expectedId:e.id,predictedId:p.id,page:p.page||e.page,kind:p.kind||e.kind,reasons,flagged,location:loc,expectedSection:e.section,acceptableSections:e.acceptableSections,predictedSection:p.section,expectedQuantity:e.quantity,predictedQuantity:p.quantity,expectedLengthFt:e.lengthFt,predictedLengthFt:p.lengthFt,expectedWeightLb:e.expectedWeightLb,predictedWeightLb:p.weight});
   if(!flagged){bump(extra,area,'wrongUnflagged');extra.silentExamples.push({area,expectedId:e.id,predictedId:p.id,page:p.page||e.page,reasons})}
  }
 }
 for(const e of m.missed){
  diagnostics.missed.push({id:e.id,page:e.page,kind:e.kind,section:e.section,quantity:e.quantity,lengthFt:e.lengthFt,location:e.location});
  const kinds=e.reviewReasons&&e.reviewReasons.length?e.reviewReasons:null;
  const flagged=signals.some(s=>signalRelevantToEntity(s,e,e.page,kinds,tolerances));
  if(!flagged)bump(extra,area,'omissionsUnflagged');
 }
 for(const p of m.falsePositives){
  diagnostics.falsePositives.push({id:p.id,page:p.page,kind:p.kind,section:p.section,quantity:p.quantity,lengthFt:p.lengthFt,location:p.location,reason:p.reason||null});
  const flagged=signals.some(s=>signalRelevantToEntity(s,p,p.page,null,tolerances));
  if(!flagged)bump(extra,area,'falsePositiveUnflagged');
 }
 return{counts,diagnostics,matches:m.matches};
}
function scoreLevels(expected,predicted,tolerances){
 const counts={expected:expected.length,predicted:predicted.length,matched:0,missed:0,falsePositives:0,typeCorrect:0,valueCorrect:0,datumCorrect:0,correct:0};
 const diagnostics={missed:[],falsePositives:[],wrong:[]};
 const m=greedyMatch(expected,predicted,{tolerance:tolerances.locationTolerancePt,distance:(e,p)=>pointDist(e.location,p)});
 counts.matched=m.matches.length;counts.missed=m.missed.length;counts.falsePositives=m.falsePositives.length;
 for(const x of m.matches){
  const e=x.expected,p=x.predicted;const typeOk=String(p.type||'').toUpperCase()===String(e.type||'').toUpperCase();
  const valueOk=Math.abs(Number(p.ft)-Number(e.ft))<=tolerances.elevationToleranceFt;
  const datumOk=clean(p.datum||'').toUpperCase()===clean(e.datum||'').toUpperCase();
  if(typeOk)counts.typeCorrect++;if(valueOk)counts.valueCorrect++;if(datumOk)counts.datumCorrect++;
  if(typeOk&&valueOk&&datumOk)counts.correct++;else diagnostics.wrong.push({expectedId:e.id,page:e.page,expected:{type:e.type,ft:e.ft,datum:e.datum||''},predicted:{type:p.type,ft:p.ft,datum:p.datum||''},location:e.location});
 }
 for(const e of m.missed)diagnostics.missed.push({id:e.id,page:e.page,type:e.type,ft:e.ft,datum:e.datum||'',location:e.location});
 for(const p of m.falsePositives)diagnostics.falsePositives.push({page:p.page,type:p.type,ft:p.ft,datum:p.datum||'',location:{x:p.x,y:p.y}});
 return{counts,diagnostics};
}
function scoreReferences(expected,predicted,tolerances){
 const counts={expected:expected.length,predicted:predicted.length,matched:0,missed:0,falsePositives:0,unresolvedExpected:expected.filter(e=>(e.bad||'')!=='').length,badCorrect:0,targetCorrect:0,correct:0,targetExposed:0};
 const diagnostics={missed:[],falsePositives:[],wrong:[]};
 const key=e=>[e.page,normView(e.view),normSheet(e.targetKey||e.targetSheet)].join('|');
 const m=greedyMatch(expected,predicted,{key});
 counts.matched=m.matches.length;counts.missed=m.missed.length;counts.falsePositives=m.falsePositives.length;
 for(const x of m.matches){
  const e=x.expected,p=x.predicted;
  const expBad=(e.bad||'')===(p.bad||'');
  const expBadEmpty=(e.bad||'')===''&&(p.bad||'')==='';
  const badOk=expBad;
  let targetOk;
  if((e.bad||'')!==''){
   const exposed=p.targetPage!=null||(p.status||'')==='resolved';
   if(exposed)counts.targetExposed++;
   targetOk=!exposed;
  }else{
   targetOk=expBadEmpty&&p.targetPage===e.targetPage;
  }
  if(badOk)counts.badCorrect++;if(targetOk)counts.targetCorrect++;
  if(badOk&&targetOk)counts.correct++;else diagnostics.wrong.push({expectedId:e.id,page:e.page,expected:{view:e.view,targetSheet:e.targetSheet,bad:e.bad||'',targetPage:e.targetPage},predicted:{view:p.view,targetSheet:p.targetSheet,targetKey:p.targetKey,bad:p.bad||'',targetPage:p.targetPage,status:p.status||''},reasons:[...(badOk?[]:['bad']),...(targetOk?[]:['target'])]});
 }
 for(const e of m.missed)diagnostics.missed.push({id:e.id,page:e.page,view:e.view,targetSheet:e.targetSheet,status:e.status,bad:e.bad||''});
 for(const p of m.falsePositives)diagnostics.falsePositives.push({page:p.page,view:p.view,targetSheet:p.targetKey||p.targetSheet,bad:p.bad||'',targetPage:p.targetPage});
 return{counts,diagnostics};
}
function scoreSheets(expected,predicted){
 const counts={expected:expected.length,predicted:predicted.length,matched:0,printedCorrect:0,titleCorrect:0,scaleCorrect:0,planCorrect:0,duplicateCorrect:0};
 const diagnostics={mismatches:[]};
 const predByPage=new Map(predicted.map(s=>[s.page,s]));
 const printedCounts=new Map();for(const p of predicted)printedCounts.set(p.printed,(printedCounts.get(p.printed)||0)+1);
 for(const e of expected){
  const p=predByPage.get(e.page);if(!p)continue;counts.matched++;
  const printedOk=p.printed===e.printedId;if(printedOk)counts.printedCorrect++;
  const titleOk=clean(p.title).toUpperCase()===clean(e.title).toUpperCase();if(titleOk)counts.titleCorrect++;
  const scaleOk=p.scaleFt!=null&&Math.abs(p.scaleFt-e.scaleFt)<1e-6;if(scaleOk)counts.scaleCorrect++;
  const planOk=!!p.plan===(e.role==='plan');if(planOk)counts.planCorrect++;
  const expDup=!!e.duplicateGroup,predDup=(printedCounts.get(p.printed)||0)>1;const dupOk=expDup===predDup;if(dupOk)counts.duplicateCorrect++;
  if(!(printedOk&&titleOk&&scaleOk&&planOk&&dupOk))diagnostics.mismatches.push({page:e.page,expected:{printedId:e.printedId,title:e.title,scaleFt:e.scaleFt,plan:e.role==='plan',duplicate:expDup},predicted:{printedId:p.printed,title:p.title,scaleFt:p.scaleFt,plan:!!p.plan,duplicate:predDup}});
 }
 return{counts,diagnostics};
}
function scoreViews(expected,predicted,tolerances){
 const counts={expected:expected.length,predicted:predicted.length,matched:0,missed:0,falsePositives:0,titleCorrect:0};
 const diagnostics={missed:[],falsePositives:[]};
 const key=v=>[v.page,normView(v.n)].join('|');
 const m=greedyMatch(expected,predicted,{key,distance:(e,p)=>pointDist(e.location,p.location)});
 counts.matched=m.matches.length;counts.missed=m.missed.length;counts.falsePositives=m.falsePositives.length;
 for(const x of m.matches){const ok=clean(x.expected.title).toUpperCase()===clean(x.predicted.title).toUpperCase();if(ok)counts.titleCorrect++}
 for(const e of m.missed)diagnostics.missed.push({page:e.page,n:e.n,title:e.title});
 for(const p of m.falsePositives)diagnostics.falsePositives.push({page:p.page,n:p.n,title:p.title});
 return{counts,diagnostics};
}
function scoreCallouts(expected,predicted,tolerances){
 const counts={expected:expected.length,predicted:predicted.length,matched:0,missed:0,falsePositives:0};
 const diagnostics={missed:[],falsePositives:[]};
 const m=greedyMatch(expected,predicted,{tolerance:tolerances.locationTolerancePt,distance:(e,p)=>pointDist(e.location,p)});
 counts.matched=m.matches.length;counts.missed=m.missed.length;counts.falsePositives=m.falsePositives.length;
 for(const e of m.missed)diagnostics.missed.push({id:e.id,page:e.page,text:e.text,kind:e.kind,location:e.location});
 for(const p of m.falsePositives)diagnostics.falsePositives.push({page:p.page,text:p.text,section:p.section,location:{x:p.x,y:p.y}});
 return{counts,diagnostics};
}
function scoreReview(expected,predicted,tolerances,entityMap){
 const counts={expected:expected.length,captured:0,missed:0,predictedSignals:predicted.length,unmatchedSignals:0};
 const diagnostics={missed:[],extraSignals:[]};
 const m=matchPairs(expected,predicted,x=>[x.page,x.kind].join('|'),(e,p)=>{
  if(String(p.page)!==String(e.page)||p.kind!==e.kind)return null;
  let d=0;
  if(e.ref){
   if(!p.ref||normView(p.ref.view)!==normView(e.ref.view)||normSheet(p.ref.targetSheet)!==normSheet(e.ref.targetSheet))return null;
  }else if(e.entityId){
   const target=entityMap&&entityMap.get(e.entityId);
   if(target){
    if(!signalRelevantToEntity(p,target,e.page,[e.kind],tolerances,{allowRef:true}))return null;
    if(p.anchor&&target.location)d=pointDist(p.anchor,target.location);
   }else{
    if(!e.anchor||!p.anchor)return null;
    d=pointDist(e.anchor,p.anchor);if(d>tolerances.reviewRadiusPt)return null;
   }
  }else if(e.anchor){
   if(!p.anchor)return null;
   d=pointDist(e.anchor,p.anchor);if(d>tolerances.reviewRadiusPt)return null;
  }else return null;
  return {cost:d,distance:d};
 });
 counts.captured=m.matches.length;counts.missed=m.missed.length;
 for(const e of m.missed)diagnostics.missed.push({id:e.id,page:e.page,kind:e.kind,anchor:e.anchor,ref:e.ref||null,description:e.description});
 for(const p of m.falsePositives){counts.unmatchedSignals++;diagnostics.extraSignals.push({page:p.page,kind:p.kind,anchor:p.anchor,ref:p.ref||null})}
 return{counts,diagnostics};
}
function scoreAbstentions(expected,predicted,tolerances){
 const counts={expected:expected.length,passed:0,violated:0};
 const diagnostics={violations:[]};
 const radius=tolerances.abstentionRadiusPt;
 for(const a of expected){
  let violated=false,detail=null;
  if(a.kind==='elevation'){
   const hit=predicted.levels.find(l=>l.page===a.page&&a.location&&pointDist({x:l.x,y:l.y},a.location)<=radius);if(hit){violated=true;detail=hit}
  }else if(a.kind==='view'){
   const sh=predicted.sheets.find(s=>s.page===a.page);const hit=sh&&sh.views.find(v=>normView(v.n)===normView(a.value));if(hit){violated=true;detail=hit}
  }else if(a.kind==='steel-entity'){
   const hit=[...predicted.members,...predicted.quantityGroups].find(m=>m.page===a.page&&a.location&&pointDist(m.location,a.location)<=radius);if(hit){violated=true;detail=hit}
  }else if(a.kind==='identified-member'){
   const hit=predicted.members.find(m=>m.page===a.page&&a.location&&pointDist(m.location,a.location)<=radius);if(hit){violated=true;detail=hit}
  }
  if(violated){counts.violated++;diagnostics.violations.push({id:a.id,page:a.page,kind:a.kind,reason:a.reason,description:a.description,observed:detail})}
  else counts.passed++;
 }
 return{counts,diagnostics};
}
function combineValue(key,a,b){
 if(a===undefined)return b;if(b===undefined)return a;
 if(typeof a==='number'&&typeof b==='number')return MAX_KEYS.has(key)?Math.max(a,b):a+b;
 if(a&&b&&typeof a==='object'&&typeof b==='object'){
  const o={};for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
   if(a[k]===undefined)o[k]=b[k];else if(b[k]===undefined)o[k]=a[k];else o[k]=combineValue(k,a[k],b[k]);
  }
  return o;
 }
 return b;
}
function finalize(raw){
 const ratio=(n,d)=>d>0?r6(n/d):null;
 const maxOrNull=(v,d)=>d>0?r6(v):null;
 for(const [key,x] of [['members',raw.members],['quantityGroups',raw.quantityGroups]]){
  const group=key==='quantityGroups';
  x.precision=ratio(x.matched,x.predicted);x.recall=ratio(x.matched,x.expected);
  x.f1=x.precision!=null&&x.recall!=null&&x.precision+x.recall>0?r6(2*x.precision*x.recall/(x.precision+x.recall)):null;
  x.kind={evaluable:x.kindEvaluable,correct:x.kindCorrect,accuracy:ratio(x.kindCorrect,x.kindEvaluable)};
  x.geometry={evaluable:x.geometryEvaluable,present:x.geometryPresent,correct:x.geometryCorrect,accuracy:ratio(x.geometryCorrect,x.geometryEvaluable),lineAssociation:{evaluable:x.geometryEvaluable,correct:x.geometryCorrect,accuracy:ratio(x.geometryCorrect,x.geometryEvaluable)}};
  x.orientation={evaluable:x.orientationEvaluable,correct:x.orientationCorrect,accuracy:ratio(x.orientationCorrect,x.orientationEvaluable)};
  x.section={evaluable:x.sectionEvaluable,correct:x.sectionCorrect,accuracy:ratio(x.sectionCorrect,x.sectionEvaluable)};
  if(group){
   x.reason={evaluable:x.reasonEvaluable,correct:x.reasonCorrect,accuracy:ratio(x.reasonCorrect,x.reasonEvaluable)};
   x.location={evaluable:x.locationEvaluable,correct:x.locationCorrect,accuracy:ratio(x.locationCorrect,x.locationEvaluable),meanAbsErrorPt:x.locationEvaluable?r6(x.locationErrorSumPt/x.locationEvaluable):null,maxAbsErrorPt:maxOrNull(x.locationMaxErrorPt,x.locationEvaluable)};
   x.physicalLocation={evaluable:x.physicalLocationEvaluable,correct:x.physicalLocationCorrect,accuracy:ratio(x.physicalLocationCorrect,x.physicalLocationEvaluable)};
  }
  x.quantity={evaluable:x.quantityEvaluable,correct:x.quantityCorrect,accuracy:ratio(x.quantityCorrect,x.quantityEvaluable)};
  x.length={measurable:x.lengthMeasurable,measured:x.lengthMeasured,coverage:ratio(x.lengthMeasured,x.lengthMeasurable),withinTolerance:x.lengthWithinTolerance,accuracy:ratio(x.lengthWithinTolerance,x.lengthMeasurable),meanAbsErrorFt:x.lengthMeasured?r6(x.lengthAbsErrorSum/x.lengthMeasured):null,maxAbsErrorFt:x.lengthMeasured?r6(x.lengthMaxErrorFt):null};
  x.weight={knownExpected:x.weightKnownExpected,predicted:x.weightPredicted,withinTolerance:x.weightWithinTolerance,missing:x.weightMissing,unconfirmed:x.weightUnconfirmed,accuracy:ratio(x.weightWithinTolerance,x.weightKnownExpected),completeness:ratio(x.weightPredicted,x.weightKnownExpected),meanAbsErrorLb:x.weightPredicted?r6(x.weightAbsErrorSum/x.weightPredicted):null,maxAbsErrorLb:x.weightPredicted?r6(x.weightMaxErrorLb):null};
  const e2e={expected:x.e2eExpected,matched:x.e2eMatched,
   kind:{evaluable:x.e2eKindEvaluable,correct:x.e2eKindCorrect,accuracy:ratio(x.e2eKindCorrect,x.e2eKindEvaluable)},
   geometry:{evaluable:x.e2eGeometryEvaluable,correct:x.e2eGeometryCorrect,accuracy:ratio(x.e2eGeometryCorrect,x.e2eGeometryEvaluable),lineAssociation:{evaluable:x.e2eGeometryEvaluable,correct:x.e2eGeometryCorrect,accuracy:ratio(x.e2eGeometryCorrect,x.e2eGeometryEvaluable)}},
   orientation:{evaluable:x.e2eOrientationEvaluable,correct:x.e2eOrientationCorrect,accuracy:ratio(x.e2eOrientationCorrect,x.e2eOrientationEvaluable)},
   section:{evaluable:x.e2eSectionEvaluable,correct:x.e2eSectionCorrect,accuracy:ratio(x.e2eSectionCorrect,x.e2eSectionEvaluable)},
   quantity:{evaluable:x.e2eQuantityEvaluable,correct:x.e2eQuantityCorrect,accuracy:ratio(x.e2eQuantityCorrect,x.e2eQuantityEvaluable)},
   length:{measurable:x.e2eLengthMeasurable,measured:x.e2eLengthMeasured,coverage:ratio(x.e2eLengthMeasured,x.e2eLengthMeasurable),withinTolerance:x.e2eLengthWithinTolerance,accuracy:ratio(x.e2eLengthWithinTolerance,x.e2eLengthMeasurable)},
   weight:{knownExpected:x.e2eWeightKnownExpected,predicted:x.e2eWeightPredicted,withinTolerance:x.e2eWeightWithinTolerance,missing:x.e2eWeightMissing,unconfirmed:x.e2eWeightUnconfirmed,completeness:ratio(x.e2eWeightPredicted,x.e2eWeightKnownExpected),accuracy:ratio(x.e2eWeightWithinTolerance,x.e2eWeightKnownExpected)}};
  if(group){
   e2e.reason={evaluable:x.e2eReasonEvaluable,correct:x.e2eReasonCorrect,accuracy:ratio(x.e2eReasonCorrect,x.e2eReasonEvaluable)};
   e2e.location={evaluable:x.e2eLocationEvaluable,correct:x.e2eLocationCorrect,accuracy:ratio(x.e2eLocationCorrect,x.e2eLocationEvaluable)};
   e2e.physicalLocation={evaluable:x.e2ePhysicalLocationEvaluable,correct:x.e2ePhysicalLocationCorrect,accuracy:ratio(x.e2ePhysicalLocationCorrect,x.e2ePhysicalLocationEvaluable)};
  }
  x.endToEnd=e2e;
 }
 raw.callouts.precision=ratio(raw.callouts.matched,raw.callouts.predicted);raw.callouts.recall=ratio(raw.callouts.matched,raw.callouts.expected);
 raw.callouts.f1=raw.callouts.precision!=null&&raw.callouts.recall!=null&&raw.callouts.precision+raw.callouts.recall>0?r6(2*raw.callouts.precision*raw.callouts.recall/(raw.callouts.precision+raw.callouts.recall)):null;
 raw.levels.accuracy=ratio(raw.levels.correct,raw.levels.expected);
 raw.references.accuracy=ratio(raw.references.correct,raw.references.expected);
 raw.references.precision=ratio(raw.references.matched,raw.references.predicted);
 raw.references.recall=ratio(raw.references.matched,raw.references.expected);
 raw.review.captureRate=ratio(raw.review.captured,raw.review.expected);
 raw.review.signalPrecision=ratio(raw.review.captured,raw.review.predictedSignals);
 raw.abstentions.passRate=ratio(raw.abstentions.passed,raw.abstentions.expected);
 raw.silent.total=raw.silent.wrongUnflagged+raw.silent.falsePositiveUnflagged+raw.silent.omissionsUnflagged;
 raw.silent.scope='matched incorrect entities, false-positive predictions and missed expected entities over members and quantity groups; a result is cleared only by a review signal of the relevant finding kind attributed to the same member/group/occurrence or within evidenceRadiusPt of its evidence';
 return raw;
}
function scorePredictions(manifest,predictions){
 const tolerances={...DEFAULT_TOLERANCES,...(manifest.scoring||{})};
 const extra={silent:{wrongUnflagged:0,falsePositiveUnflagged:0,omissionsUnflagged:0,byArea:{members:emptyAreaSilent(),quantityGroups:emptyAreaSilent()}},silentExamples:[]};
 const expectedViews=manifest.truth.sheets.flatMap(s=>(s.views||[]).map(v=>({...v,page:s.page})));
 const predictedViews=predictions.sheets.flatMap(s=>(s.views||[]).map(v=>({...v,page:s.page})));
 const memberScore=scoreEntities(manifest.truth.members,predictions.members,tolerances,predictions.reviewSignals,extra,{area:'members',group:false});
 const groupScore=scoreEntities(manifest.truth.quantityGroups,predictions.quantityGroups,tolerances,predictions.reviewSignals,extra,{area:'quantityGroups',group:true});
 const levels=scoreLevels(manifest.truth.levels,predictions.levels,tolerances);
 const references=scoreReferences(manifest.truth.references,predictions.references,tolerances);
 const sheets=scoreSheets(manifest.truth.sheets,predictions.sheets);
 const views=scoreViews(expectedViews,predictedViews,tolerances);
 const callouts=scoreCallouts(manifest.visible.callouts,predictions.callouts,tolerances);
 const entityMap=new Map();
 for(const x of memberScore.matches)entityMap.set(x.expected.id,x.predicted);
 for(const x of groupScore.matches)entityMap.set(x.expected.id,x.predicted);
 const review=scoreReview(manifest.truth.reviewConditions,predictions.reviewSignals,tolerances,entityMap);
 const abstentions=scoreAbstentions(manifest.truth.abstentions,predictions,tolerances);
 const raw={tolerances,sheets:sheets.counts,views:views.counts,callouts:callouts.counts,members:memberScore.counts,quantityGroups:groupScore.counts,levels:levels.counts,references:references.counts,review:review.counts,silent:extra.silent,abstentions:abstentions.counts};
 const metrics=finalize(JSON.parse(JSON.stringify(raw)));
 return{metrics,rawMetrics:raw,diagnostics:{sheets:sheets.diagnostics,views:views.diagnostics,callouts:callouts.diagnostics,members:memberScore.diagnostics,quantityGroups:groupScore.diagnostics,levels:levels.diagnostics,references:references.diagnostics,review:review.diagnostics,abstentions:abstentions.diagnostics,silentExamples:extra.silentExamples}};
}
function aggregateResults(results){
 let raw=null;for(const r of results){const tmp={...r.rawMetrics};delete tmp.tolerances;raw=raw?combineValue('',raw,tmp):JSON.parse(JSON.stringify(tmp))}
 const agg=finalize(raw);agg.tolerances=results[0]?.rawMetrics?.tolerances||DEFAULT_TOLERANCES;return agg;
}
module.exports={DEFAULT_TOLERANCES,scorePredictions,aggregateResults,greedyMatch,normSection,normSheet,normView};
