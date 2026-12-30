const DEFAULT_TOLERANCES={locationTolerancePt:72,lengthToleranceFt:.02,elevationToleranceFt:.02,weightToleranceLb:1,reviewRadiusPt:120,abstentionRadiusPt:80};
const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
const normSection=s=>clean(s).toUpperCase().replace(/[×]/g,'X').replace(/\s*X\s*/g,'X').replace(/\b(2L|HSS|TS|WT|MT|ST|MC|HP|W|C|S|L)\s+(?=[\d.])/g,'$1');
const normSheet=s=>clean(s).toUpperCase().replace(/[\s-]/g,'').replace(/^([A-Z]+)0+(?=\d)/,'$1');
const normView=s=>clean(s).toUpperCase();
const pointDist=(a,b)=>{if(!a||!b)return Infinity;const dx=a.x-b.x,dy=(a.y??0)-(b.y??0);return Math.hypot(dx,dy)};
const r6=n=>Math.round(n*1e6)/1e6;
function lineMid(g){if(!g)return null;if(Array.isArray(g)&&g.length===4&&g.every(v=>typeof v==='number'))return{x:(g[0]+g[2])/2,y:(g[1]+g[3])/2};if(Array.isArray(g)&&Array.isArray(g[0])&&g[0].length===4)return g.map(lineMid);if(g.line)return lineMid(g.line);if(g.lines)return g.lines.map(lineMid);return null}
function entityDistance(expected,predicted){
 let d=pointDist(expected.location,predicted.location);
 const em=lineMid(expected.geometryLine),pm=lineMid(predicted.geometry);
 const list=arr=>Array.isArray(arr)&&arr.length&&arr[0]&&typeof arr[0]==='object'?arr:(arr?[arr]:[]);
 for(const a of list(em))for(const b of list(pm)){const q=pointDist(a,b);if(q<d)d=q}
 return d;
}
function greedyMatch(expected,predicted,{tolerance=72,key=null,distance=null}={}){
 const pairs=[];
 for(let i=0;i<expected.length;i++)for(let j=0;j<predicted.length;j++){
  const e=expected[i],p=predicted[j];
  if(key){if(key(e)!==key(p))continue;const d=distance?distance(e,p):0;pairs.push({i,j,d});continue}
  if((e.page??0)!==(p.page??0))continue;
  const d=distance?distance(e,p):entityDistance(e,p);
  if(d<=tolerance)pairs.push({i,j,d});
 }
 pairs.sort((a,b)=>(expected[a.i].page??0)-(expected[b.i].page??0)||a.d-b.d||String(expected[a.i].id||a.i).localeCompare(String(expected[b.i].id||b.i))||String(predicted[a.j].id||a.j).localeCompare(String(predicted[b.j].id||b.j)));
 const usedE=new Set(),usedP=new Set(),matches=[];
 for(const q of pairs){if(usedE.has(q.i)||usedP.has(q.j))continue;usedE.add(q.i);usedP.add(q.j);matches.push({expected:expected[q.i],predicted:predicted[q.j],distance:r6(q.d)})}
 return{matches,missed:expected.filter((_,i)=>!usedE.has(i)),falsePositives:predicted.filter((_,j)=>!usedP.has(j))};
}
function hasSignalNear(signals,page,location,radius,kinds){
 if(!location)return false;const allow=kinds&&kinds.length?new Set(kinds):null;
 return signals.some(s=>s.page===page&&s.anchor&&pointDist(s.anchor,location)<=radius&&(!allow||allow.has(s.kind)))
}
function emptyEntityCounts(){return{expected:0,predicted:0,matched:0,missed:0,falsePositives:0,sectionEvaluable:0,sectionCorrect:0,quantityEvaluable:0,quantityCorrect:0,lengthMeasurable:0,lengthMeasured:0,lengthWithinTolerance:0,lengthAbsErrorSum:0,lengthMaxErrorFt:0,weightKnownExpected:0,weightPredicted:0,weightWithinTolerance:0,weightAbsErrorSum:0,weightMaxErrorLb:0,weightMissing:0,weightUnconfirmed:0}}
function scoreEntities(expected,predicted,tolerances,signals,extra={}){
 const counts=emptyEntityCounts(),diagnostics={missed:[],falsePositives:[],wrong:[]};
 counts.expected=expected.length;counts.predicted=predicted.length;
 const m=greedyMatch(expected,predicted,{tolerance:tolerances.locationTolerancePt,distance:entityDistance});
 counts.matched=m.matches.length;counts.missed=m.missed.length;counts.falsePositives=m.falsePositives.length;
 for(const x of m.matches){
  const e=x.expected,p=x.predicted;
  const reasons=[];
  if(e.acceptableSections&&e.acceptableSections.length){counts.sectionEvaluable++;const ok=e.acceptableSections.map(normSection).includes(normSection(p.section));if(ok)counts.sectionCorrect++;else reasons.push('section')}
  if(e.quantity!=null){counts.quantityEvaluable++;const ok=p.quantity===e.quantity;if(ok)counts.quantityCorrect++;else reasons.push('quantity')}
  if(e.measurable&&(e.lengthFt!=null||(e.acceptableLengths&&e.acceptableLengths.length))){
   counts.lengthMeasurable++;
   const targets=(e.acceptableLengths&&e.acceptableLengths.length?e.acceptableLengths:[e.lengthFt]).filter(v=>typeof v==='number');
   const plen=typeof p.lengthFt==='number'?p.lengthFt:null;
   if(plen==null){reasons.push('length-missing')}
   else{counts.lengthMeasured++;const err=Math.min(...targets.map(t=>Math.abs(plen-t)));counts.lengthAbsErrorSum+=err;counts.lengthMaxErrorFt=Math.max(counts.lengthMaxErrorFt,err);if(err<=tolerances.lengthToleranceFt)counts.lengthWithinTolerance++;else reasons.push('length')}
  }
  const ew=typeof e.expectedWeightLb==='number'?e.expectedWeightLb:null;
  const pw=typeof p.weight==='number'?p.weight:null;
  if(ew!=null){
   counts.weightKnownExpected++;
   if(pw==null){counts.weightMissing++;reasons.push('weight-missing')}
   else{counts.weightPredicted++;const err=Math.abs(pw-ew),tol=Math.max(tolerances.weightToleranceLb,Math.abs(ew)*.001);counts.weightAbsErrorSum+=err;counts.weightMaxErrorLb=Math.max(counts.weightMaxErrorLb,err);if(err<=tol)counts.weightWithinTolerance++;else reasons.push('weight')}
  }else if(pw!=null){counts.weightUnconfirmed++;if(e.reviewRequired)reasons.push('unconfirmed-weight')}
  if(reasons.length){
   const loc=p.location||e.location;
   const flagged=hasSignalNear(signals,p.page||e.page,loc,tolerances.reviewRadiusPt,e.reviewReasons);
   diagnostics.wrong.push({expectedId:e.id,predictedId:p.id,page:p.page||e.page,kind:p.kind||e.kind,reasons,flagged,location:loc,expectedSection:e.section,acceptableSections:e.acceptableSections,predictedSection:p.section,expectedQuantity:e.quantity,predictedQuantity:p.quantity,expectedLengthFt:e.lengthFt,predictedLengthFt:p.lengthFt,expectedWeightLb:e.expectedWeightLb,predictedWeightLb:p.weight});
   if(!flagged)countsSilentWrong(extra,reasons,{expectedId:e.id,predictedId:p.id,page:p.page||e.page});
  }
 }
 for(const e of m.missed){
  diagnostics.missed.push({id:e.id,page:e.page,kind:e.kind,section:e.section,quantity:e.quantity,lengthFt:e.lengthFt,location:e.location});
  const flagged=hasSignalNear(signals,e.page,e.location,tolerances.reviewRadiusPt,e.reviewReasons);
  if(!flagged)extra.silent.omissionsUnflagged++;
 }
 for(const p of m.falsePositives){
  diagnostics.falsePositives.push({id:p.id,page:p.page,kind:p.kind,section:p.section,quantity:p.quantity,lengthFt:p.lengthFt,location:p.location,reason:p.reason||null});
  const flagged=hasSignalNear(signals,p.page,p.location,tolerances.reviewRadiusPt);
  if(!flagged)extra.silent.falsePositiveUnflagged++;
 }
 return{counts,diagnostics};
}
function countsSilentWrong(extra,reasons,info){
 extra.silent.wrongUnflagged++;
 extra.silentExamples.push({...info,reasons});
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
 const counts={expected:expected.length,predicted:predicted.length,matched:0,missed:0,falsePositives:0,badCorrect:0,targetCorrect:0,correct:0};
 const diagnostics={missed:[],falsePositives:[],wrong:[]};
 const key=e=>[e.page,normView(e.view),normSheet(e.targetSheet)].join('|');
 const m=greedyMatch(expected,predicted,{key});
 counts.matched=m.matches.length;counts.missed=m.missed.length;counts.falsePositives=m.falsePositives.length;
 for(const x of m.matches){
  const e=x.expected,p=x.predicted;const badOk=(p.bad||'')===(e.bad||'');const targetOk=(e.bad||'')!==''?true:p.targetPage===e.targetPage;
  if(badOk)counts.badCorrect++;if(targetOk)counts.targetCorrect++;
  if(badOk&&targetOk)counts.correct++;else diagnostics.wrong.push({expectedId:e.id,page:e.page,expected:{view:e.view,targetSheet:e.targetSheet,bad:e.bad||'',targetPage:e.targetPage},predicted:{view:p.view,targetSheet:p.targetSheet,targetKey:p.targetKey,bad:p.bad||'',targetPage:p.targetPage}});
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
function scoreReview(expected,predicted,tolerances){
 const counts={expected:expected.length,captured:0,missed:0,predictedSignals:predicted.length,unmatchedSignals:0};
 const used=new Set(),diagnostics={missed:[],extraSignals:[]};
 const matchOne=(e)=>{
  let best=null;
  for(let j=0;j<predicted.length;j++){
   if(used.has(j))continue;const p=predicted[j];if(p.page!==e.page||p.kind!==e.kind)continue;
   if(e.ref){if(!p.ref||normView(p.ref.view)!==normView(e.ref.view)||normSheet(p.ref.targetSheet)!==normSheet(e.ref.targetSheet))continue;const d=0;if(!best||d<best.d)best={j,d}}
   else if(e.anchor&&p.anchor){const d=pointDist(e.anchor,p.anchor);if(d<=tolerances.reviewRadiusPt&&(!best||d<best.d))best={j,d}}
   else if(!best)best={j,d:0};
  }
  return best;
 };
 for(const e of expected){const hit=matchOne(e);if(hit){used.add(hit.j);counts.captured++}else{counts.missed++;diagnostics.missed.push({id:e.id,page:e.page,kind:e.kind,anchor:e.anchor,ref:e.ref||null,description:e.description})}}
 for(let j=0;j<predicted.length;j++)if(!used.has(j)){counts.unmatchedSignals++;diagnostics.extraSignals.push({page:predicted[j].page,kind:predicted[j].kind,anchor:predicted[j].anchor,ref:predicted[j].ref||null})}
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
function combineCounts(a,b){
 if(typeof a==='number'&&typeof b==='number')return a+b;
 if(a&&b&&typeof a==='object'&&typeof b==='object'){
  const o={};for(const k of new Set([...Object.keys(a),...Object.keys(b)])){if(a[k]===undefined)o[k]=b[k];else if(b[k]===undefined)o[k]=a[k];else o[k]=combineCounts(a[k],b[k])}return o;
 }
 return b===undefined?a:b;
}
function finalize(raw){
 const ratio=(n,d)=>d>0?r6(n/d):null;
 const m=raw.members,g=raw.quantityGroups;
 for(const x of [m,g]){
  x.precision=ratio(x.matched,x.predicted);x.recall=ratio(x.matched,x.expected);
  x.f1=x.precision!=null&&x.recall!=null&&x.precision+x.recall>0?r6(2*x.precision*x.recall/(x.precision+x.recall)):null;
  x.section={evaluable:x.sectionEvaluable,correct:x.sectionCorrect,accuracy:ratio(x.sectionCorrect,x.sectionEvaluable)};
  x.quantity={evaluable:x.quantityEvaluable,correct:x.quantityCorrect,accuracy:ratio(x.quantityCorrect,x.quantityEvaluable)};
  x.length={measurable:x.lengthMeasurable,measured:x.lengthMeasured,coverage:ratio(x.lengthMeasured,x.lengthMeasurable),withinTolerance:x.lengthWithinTolerance,accuracy:ratio(x.lengthWithinTolerance,x.lengthMeasurable),meanAbsErrorFt:x.lengthMeasured?r6(x.lengthAbsErrorSum/x.lengthMeasured):null,maxAbsErrorFt:r6(x.lengthMaxErrorFt)};
  x.weight={knownExpected:x.weightKnownExpected,predicted:x.weightPredicted,withinTolerance:x.weightWithinTolerance,missing:x.weightMissing,unconfirmed:x.weightUnconfirmed,accuracy:ratio(x.weightWithinTolerance,x.weightKnownExpected),meanAbsErrorLb:x.weightPredicted?r6(x.weightAbsErrorSum/x.weightPredicted):null,maxAbsErrorLb:r6(x.weightMaxErrorLb)};
 }
 raw.callouts.precision=ratio(raw.callouts.matched,raw.callouts.predicted);raw.callouts.recall=ratio(raw.callouts.matched,raw.callouts.expected);
 raw.callouts.f1=raw.callouts.precision!=null&&raw.callouts.recall!=null&&raw.callouts.precision+raw.callouts.recall>0?r6(2*raw.callouts.precision*raw.callouts.recall/(raw.callouts.precision+raw.callouts.recall)):null;
 raw.levels.accuracy=ratio(raw.levels.correct,raw.levels.expected);
 raw.references.accuracy=ratio(raw.references.correct,raw.references.expected);
 raw.review.captureRate=ratio(raw.review.captured,raw.review.expected);
 raw.review.signalPrecision=ratio(raw.review.captured,raw.review.predictedSignals);
 raw.abstentions.passRate=ratio(raw.abstentions.passed,raw.abstentions.expected);
 raw.silent.total=raw.silent.wrongUnflagged+raw.silent.falsePositiveUnflagged+raw.silent.omissionsUnflagged;
 return raw;
}
function scorePredictions(manifest,predictions){
 const tolerances={...DEFAULT_TOLERANCES,...(manifest.scoring||{})};
 const extra={silent:{wrongUnflagged:0,falsePositiveUnflagged:0,omissionsUnflagged:0},silentExamples:[]};
 const expectedViews=manifest.truth.sheets.flatMap(s=>(s.views||[]).map(v=>({...v,page:s.page})));
 const predictedViews=predictions.sheets.flatMap(s=>(s.views||[]).map(v=>({...v,page:s.page})));
 const members=scoreEntities(manifest.truth.members,predictions.members,tolerances,predictions.reviewSignals,extra);
 const groups=scoreEntities(manifest.truth.quantityGroups,predictions.quantityGroups,tolerances,predictions.reviewSignals,extra);
 const levels=scoreLevels(manifest.truth.levels,predictions.levels,tolerances);
 const references=scoreReferences(manifest.truth.references,predictions.references,tolerances);
 const sheets=scoreSheets(manifest.truth.sheets,predictions.sheets);
 const views=scoreViews(expectedViews,predictedViews,tolerances);
 const callouts=scoreCallouts(manifest.visible.callouts,predictions.callouts,tolerances);
 const review=scoreReview(manifest.truth.reviewConditions,predictions.reviewSignals,tolerances);
 const abstentions=scoreAbstentions(manifest.truth.abstentions,predictions,tolerances);
 const raw={tolerances,sheets:sheets.counts,views:views.counts,callouts:callouts.counts,members:members.counts,quantityGroups:groups.counts,levels:levels.counts,references:references.counts,review:review.counts,silent:extra.silent,abstentions:abstentions.counts};
 const metrics=finalize(JSON.parse(JSON.stringify(raw)));
 return{metrics,rawMetrics:raw,diagnostics:{sheets:sheets.diagnostics,views:views.diagnostics,callouts:callouts.diagnostics,members:members.diagnostics,quantityGroups:groups.diagnostics,levels:levels.diagnostics,references:references.diagnostics,review:review.diagnostics,abstentions:abstentions.diagnostics,silentExamples:extra.silentExamples}};
}
function aggregateResults(results){
 let raw=null;for(const r of results){const tmp={...r.rawMetrics};delete tmp.tolerances;raw=raw?combineCounts(raw,tmp):JSON.parse(JSON.stringify(tmp))}
 const agg=finalize(raw);agg.tolerances=results[0]?.rawMetrics?.tolerances||DEFAULT_TOLERANCES;return agg;
}
module.exports={DEFAULT_TOLERANCES,scorePredictions,aggregateResults,greedyMatch,normSection,normSheet,normView};
