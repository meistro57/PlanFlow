const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test,before}=require('node:test');
const G=require('../lab/generator.cjs');
const P=require('../lab/pipeline.cjs');
const M=require('../lab/metrics.cjs');
const B=require('../lab/benchmark.cjs');
let baseline=null;
before(async()=>{baseline=await B.runBenchmark()});
test('seeded synthetic generation reproduces identical PDF bytes and manifests across all tiers',async()=>{
 const specs=[
  {id:'clean-01',tier:'clean',seed:61001},
  {id:'realistic-01',tier:'realistic',seed:62001},
  {id:'adversarial-01',tier:'adversarial',seed:63001}
 ];
 for(const spec of specs){
  const a=await G.generateFixture(spec),b=await G.generateFixture(spec);
  assert.equal(Buffer.compare(a.bytes,b.bytes),0,spec.tier+' PDF bytes are reproducible');
  assert.deepEqual(a.manifest,b.manifest,spec.tier+' manifest is reproducible');
  assert.equal(a.bytes.subarray(0,5).toString(),'%PDF-');
  assert.equal(a.manifest.schema,G.MANIFEST_SCHEMA);
  assert.equal(a.manifest.version,G.VERSION);
  assert.equal(a.manifest.seed,spec.seed);
  assert.equal(a.manifest.tier,spec.tier);
 }
 const c1=await G.generateFixture({id:'clean-01',tier:'clean',seed:61001});
 const c2=await G.generateFixture({id:'clean-02',tier:'clean',seed:61002});
 assert.notEqual(Buffer.compare(c1.bytes,c2.bytes),0,'different seed changes the generated drawing');
 assert.notDeepEqual(c1.manifest.truth,c2.manifest.truth,'different seed changes ground truth');
});
test('fixture manifests separate visible page evidence from generator truth and cover all tiers',async()=>{
 const byTier={};
 for(const spec of G.defaultCorpus()){
  const fx=await G.generateFixture(spec);byTier[spec.tier]=fx.manifest;
  const m=fx.manifest;
  assert.ok(m.visible.sheets.length>=2);assert.ok(m.visible.callouts.length>0);assert.ok(m.visible.geometry.length>0);
  assert.ok(m.truth.sheets.length===m.visible.sheets.length);
  assert.ok(m.truth.members.length>0);
  assert.ok(m.truth.members.every(x=>x.location&&Array.isArray(x.acceptableSections)&&'expectedWeightLb' in x));
  assert.ok(m.truth.abstentions.length>0);
 }
 assert.equal(byTier.clean.truth.quantityGroups.length,0);
 assert.ok(byTier.clean.truth.levels.length>=4);
 assert.equal(byTier.clean.truth.references.filter(r=>r.status==='resolved').length,1);
 assert.equal(byTier.realistic.truth.sheets.filter(s=>s.duplicateGroup).length,2);
 const rrefs=byTier.realistic.truth.references.map(r=>r.status);
 for(const s of ['resolved','ambiguous-sheet','missing-sheet'])assert.ok(rrefs.includes(s),'realistic references include '+s);
 const rreasons=byTier.realistic.truth.quantityGroups.map(g=>g.reason);
 for(const r of ['explicit-quantity','typ-note','detail-only'])assert.ok(rreasons.includes(r),'realistic groups include '+r);
 assert.ok(byTier.realistic.truth.levels.some(l=>l.datum==='A'));
 const areasons=new Set(byTier.adversarial.truth.abstentions.map(a=>a.reason));
 for(const r of ['general-note-dimension','grid-bubble-without-title','quantity-group-not-physical','unlabeled-not-identifiable','unrecognized-token','partial-token','detail-only-not-physical'])assert.ok(areasons.has(r),'adversarial abstention '+r);
 const akinds=new Set(byTier.adversarial.truth.reviewConditions.map(r=>r.kind));
 for(const k of ['conflicting-section-labels','missing-weight','ambiguous-quantity','unlabeled-beam','ambiguous-level-proposal','ambiguous-geometry','unresolved-reference-missing-sheet','unresolved-reference-missing-view','ambiguous-reference','detail-only'])assert.ok(akinds.has(k),'adversarial review '+k);
 assert.ok(byTier.adversarial.truth.levels.some(l=>l.datum==='A')&&byTier.adversarial.truth.levels.some(l=>l.datum==='B'));
});
test('production PDF import pipeline runs on every fixture and scores every expected denominator',async()=>{
 for(const spec of G.defaultCorpus()){
  const fx=await G.generateFixture(spec);
  const built=await P.importFixture(fx.bytes);
  assert.equal(built.model.schema,'planflow.member-model');
  assert.equal(built.model.version,'0.6.0');
  assert.ok(built.steel.rows.length>0,spec.id+' produced draft rows');
  const result=baseline.fixtures.find(f=>f.id===spec.id);
  assert.ok(result,spec.id+' is in the baseline');
  const m=result.metrics,t=fx.manifest.truth;
  assert.equal(m.sheets.expected,t.sheets.length);
  assert.equal(m.views.expected,t.sheets.reduce((a,s)=>a+(s.views||[]).length,0));
  assert.equal(m.callouts.expected,fx.manifest.visible.callouts.length);
  assert.equal(m.members.expected,t.members.length);
  assert.equal(m.quantityGroups.expected,t.quantityGroups.length);
  assert.equal(m.levels.expected,t.levels.length);
  assert.equal(m.references.expected,t.references.length);
  assert.equal(m.review.expected,t.reviewConditions.length);
  assert.equal(m.abstentions.expected,t.abstentions.length);
  assert.ok(m.members.matched>0);
 }
});
test('benchmark matcher and metrics detect intentionally wrong member, group, level and reference results',async()=>{
 const fx=await G.generateFixture({id:'clean-01',tier:'clean',seed:61001});
 const actual=P.extractPredictions(await P.importFixture(fx.bytes));
 const base=M.scorePredictions(fx.manifest,actual).metrics;
 const clone=()=>JSON.parse(JSON.stringify(actual));
 const score=p=>M.scorePredictions(fx.manifest,p).metrics;
 assert.equal(base.members.section.accuracy,1);assert.equal(base.members.quantity.accuracy,1);assert.equal(base.members.length.accuracy,1);assert.equal(base.levels.accuracy,1);assert.equal(base.silent.total,0);
 const target=actual.members.find(m=>m.kind==='beam'&&m.lengthFt!=null&&m.weight!=null);assert.ok(target);
 let p=clone(),t=p.members.find(m=>m.id===target.id);t.section='W99X99';p.reviewSignals=[];
 let s=score(p);assert.ok(s.members.section.correct<base.members.section.correct);assert.ok(s.members.section.accuracy<1);assert.ok(s.silent.wrongUnflagged>=1);
 p=clone();t=p.members.find(m=>m.id===target.id);t.quantity=3;p.reviewSignals=[];
 s=score(p);assert.ok(s.members.quantity.correct<base.members.quantity.correct);assert.ok(s.silent.wrongUnflagged>=1);
 p=clone();t=p.members.find(m=>m.id===target.id);t.lengthFt+=5;p.reviewSignals=[];
 s=score(p);assert.ok(s.members.length.withinTolerance<base.members.length.withinTolerance);assert.ok(s.members.length.maxAbsErrorFt>=5);assert.ok(s.silent.wrongUnflagged>=1);
 p=clone();t=p.members.find(m=>m.id===target.id);t.weight+=123;p.reviewSignals=[];
 s=score(p);assert.ok(s.members.weight.withinTolerance<base.members.weight.withinTolerance);assert.ok(s.members.weight.maxAbsErrorLb>=123);assert.ok(s.silent.wrongUnflagged>=1);
 p=clone();p.members=p.members.filter(m=>m.id!==target.id);p.reviewSignals=[];
 s=score(p);assert.ok(s.members.missed>=1);assert.ok(s.members.recall<base.members.recall);assert.ok(s.silent.omissionsUnflagged>=1);
 p=clone();p.members.push({id:'fake|member',page:1,kind:'beam',section:'W16X26',quantity:1,lengthFt:12,weight:312,location:{x:80,y:80},geometry:null,status:'draft',flags:{},occurrenceIds:[]});p.reviewSignals=[];
 s=score(p);assert.ok(s.members.falsePositives>=1);assert.ok(s.members.precision<base.members.precision);assert.ok(s.silent.falsePositiveUnflagged>=1);
 p=clone();p.callouts.pop();s=score(p);assert.ok(s.callouts.matched<base.callouts.matched);assert.ok(s.callouts.recall<1);
 p=clone();p.levels[0].ft+=5;s=score(p);assert.ok(s.levels.correct<base.levels.correct);assert.ok(s.levels.accuracy<1);
 const ref=actual.references.find(r=>r.bad==='');assert.ok(ref);
 p=clone();const r2=p.references.find(r=>r.page===ref.page&&r.view===ref.view&&(r.targetKey||r.targetSheet)===(ref.targetKey||ref.targetSheet));r2.bad='sheet';r2.status='';r2.targetPage=null;
 s=score(p);assert.ok(s.references.correct<base.references.correct);assert.ok(s.references.accuracy<1);
 p=clone();p.reviewSignals=[];s=score(p);assert.equal(s.review.captured,0);assert.equal(s.review.captureRate,0);assert.equal(s.review.missed,base.review.expected);
 const abv=fx.manifest.truth.abstentions.find(a=>a.kind==='elevation');assert.ok(abv);
 p=clone();p.levels.push({page:abv.page,ft:4,type:'FTG',label:'T/FTG',datum:'',x:abv.location.x,y:abv.location.y,text:'MINIMUM FOOTING BEARING 4\'-0"'});p.reviewSignals=[];
 s=score(p);assert.ok(s.abstentions.violated>0);assert.ok(s.abstentions.passed<base.abstentions.expected);
 const rfx=await G.generateFixture({id:'realistic-01',tier:'realistic',seed:62001});
 const ractual=P.extractPredictions(await P.importFixture(rfx.bytes));
 const rbase=M.scorePredictions(rfx.manifest,ractual).metrics;
 assert.ok(rbase.quantityGroups.matched>0);
 const rclone=()=>JSON.parse(JSON.stringify(ractual));
 const rscore=p=>M.scorePredictions(rfx.manifest,p).metrics;
 const grp=ractual.quantityGroups.find(g=>g.reason==='explicit-quantity');assert.ok(grp);
 p=rclone();let g2=p.quantityGroups.find(g=>g.id===grp.id);g2.quantity=99;p.reviewSignals=[];
 s=rscore(p);assert.ok(s.quantityGroups.quantity.correct<rbase.quantityGroups.quantity.correct);assert.ok(s.silent.wrongUnflagged>=1);
 p=rclone();p.quantityGroups=p.quantityGroups.filter(g=>g.id!==grp.id);p.reviewSignals=[];
 s=rscore(p);assert.ok(s.quantityGroups.missed>=1);assert.ok(s.quantityGroups.recall<rbase.quantityGroups.recall);
 p=rclone();p.quantityGroups.push({id:'fake|group',page:1,kind:'beam',section:'W16X26',quantity:2,lengthFt:10,weight:520,location:{x:80,y:80},geometry:null,reason:'explicit-quantity',explicit:true,ambiguous:false,typ:false,unresolved:true,status:'draft',occurrenceIds:[]});p.reviewSignals=[];
 s=rscore(p);assert.ok(s.quantityGroups.falsePositives>=1);assert.ok(s.quantityGroups.precision<rbase.quantityGroups.precision);
});
test('missing predictions are counted explicitly and never silently excluded',async()=>{
 const fx=await G.generateFixture({id:'clean-01',tier:'clean',seed:61001});
 const empty={members:[],quantityGroups:[],sheets:[],levels:[],references:[],callouts:[],reviewSignals:[]};
 const s=M.scorePredictions(fx.manifest,empty).metrics;
 assert.equal(s.members.expected,fx.manifest.truth.members.length);assert.equal(s.members.matched,0);assert.equal(s.members.recall,0);
 assert.equal(s.levels.expected,fx.manifest.truth.levels.length);assert.equal(s.levels.matched,0);assert.equal(s.levels.accuracy,0);
 assert.equal(s.references.expected,fx.manifest.truth.references.length);assert.equal(s.references.matched,0);assert.equal(s.references.accuracy,0);
 assert.equal(s.review.expected,fx.manifest.truth.reviewConditions.length);assert.equal(s.review.captured,0);assert.equal(s.review.captureRate,0);
 assert.equal(s.abstentions.passed,s.abstentions.expected);
 assert.ok(s.silent.omissionsUnflagged>=fx.manifest.truth.members.length);
});
test('benchmark reports are deterministic, aggregate denominators add up, and committed baselines reproduce',async()=>{
 const again=await B.runBenchmark();
 assert.equal(B.reportJson(again),B.reportJson(baseline));
 assert.equal(B.markdown(again),B.markdown(baseline));
 assert.equal(baseline.aggregate.tolerances.locationTolerancePt,72);
 assert.equal(baseline.aggregate.tolerances.lengthToleranceFt,.02);
 const sum=(pick)=>baseline.fixtures.reduce((a,f)=>a+pick(f.metrics),0);
 for(const key of ['expected','predicted','matched'])assert.equal(baseline.aggregate.members[key],sum(m=>m.members[key]));
 assert.equal(baseline.aggregate.quantityGroups.expected,sum(m=>m.quantityGroups.expected));
 assert.equal(baseline.aggregate.review.expected,sum(m=>m.review.expected));
 assert.equal(baseline.aggregate.abstentions.expected,sum(m=>m.abstentions.expected));
 assert.equal(baseline.aggregate.silent.total,baseline.fixtures.reduce((a,f)=>a+f.metrics.silent.total,0));
 const jsonPath=path.join(__dirname,'..','docs','benchmarks','v0.6.0-baseline.json');
 const mdPath=path.join(__dirname,'..','docs','benchmarks','v0.6.0-baseline.md');
 assert.equal(fs.readFileSync(jsonPath,'utf8'),B.reportJson(baseline));
 assert.equal(fs.readFileSync(mdPath,'utf8'),B.markdown(baseline));
});
