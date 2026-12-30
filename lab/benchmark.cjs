const fs=require('node:fs');
const path=require('node:path');
const G=require('./generator.cjs');
const P=require('./pipeline.cjs');
const M=require('./metrics.cjs');
const REPORT_SCHEMA='planflow.accuracy-lab.report';
const DEFAULT_JSON=path.join('docs','benchmarks','v0.6.0-baseline.json');
const DEFAULT_MD=path.join('docs','benchmarks','v0.6.0-baseline.md');
const pct=v=>v==null?'n/a':`${(v*100).toFixed(1)}%`;
const num=(v,d=2)=>v==null?'n/a':Number(v).toFixed(d);
function markdown(result){
 const lines=[];
 lines.push('# PlanFlow v0.6.0 — Structural Drawing Accuracy Lab baseline','');
 lines.push(`- **Version**: v${result.version}`);
 lines.push('- **Issue**: https://github.com/meistro57/PlanFlow/issues/24');
 lines.push('- **PR**: https://github.com/meistro57/PlanFlow/pull/25');
 lines.push(`- **Corpus**: ${result.fixtures.length} deterministic synthetic fixtures across clean, realistic and adversarial tiers`);
 lines.push(`- **Fixture seeds**: ${result.fixtures.map(f=>`${f.id}=${f.seed}`).join(', ')}`);
 lines.push('- **Pipeline**: production PDF.js `readPage` → `SteelReader.build` → `MemberModel.build`/`resolve` with the embedded production weight table');
 lines.push('');
 lines.push('## Scoring rules and denominators','');
 lines.push('- Deterministic one-to-one maximum-cardinality matching by page and location/geometry evidence, then minimum total assignment error with deterministic tie-breaking; section labels are never used to pair items.');
 lines.push(`- Location tolerance: ${result.tolerances.locationTolerancePt} display points; length/elevation tolerance: ${result.tolerances.lengthToleranceFt} ft; weight tolerance: ${result.tolerances.weightToleranceLb} lb or 0.1% of expected, whichever is larger; geometry tolerance: ${result.tolerances.geometryTolerancePt ?? 8} display points; evidence attribution radius: ${result.tolerances.evidenceRadiusPt ?? 32} points; quantity-group location-claim tolerance: ${result.tolerances.locationClaimTolerancePt ?? 2} points.`);
 lines.push('- Precision = matched / predicted; recall = matched / expected; rates below show numerator / denominator where relevant. Null ratios mean the denominator is zero; maximum and mean errors are null when no item was measured.');
 lines.push('- Matched-only attribute accuracy (classification, geometry/line association, orientation, section, quantity, length, weight) is reported separately from end-to-end accuracy over all expected items, where missed items count as absent from every attribute denominator. Missing measurable members therefore lower end-to-end length coverage and weight completeness.');
 lines.push('- Geometry and line association compare predicted lines with the expected acceptable line set; a wrong parallel line is incorrect even when section, length and calculated weight agree. Orientation compares horizontal/vertical/angled line direction.');
 lines.push('- Unresolved quantity groups are scored separately from identified physical members. Group reason, physical location accuracy and physical-location claims are scored independently of quantity. Elements with no evaluable denominator (for example a null section or null quantity) are excluded only from that accuracy cell, never from recognition counts.');
 lines.push('- Length accuracy is over measurable expected matches; matched-only coverage is measured lengths / measurable matches, while end-to-end coverage uses all expected measurable members. Columns without user-confirmed levels are not treated as measurable lengths.');
 lines.push('- Maximum length/weight/location errors aggregate by MAX across fixtures; mean errors aggregate as total absolute error / total measured denominator.');
 lines.push('- Review capture matches expected review conditions to production review signals by page, finding kind, reference and affected entity/occurrence/evidence. Silent-error totals cover matched incorrect entities, false-positive predictions and missed expected entities over members and quantity groups; a signal clears a result only when it has the relevant finding kind and is attributed to the same member/group/occurrence or lies within the evidence radius of that item. Nearby unrelated signals do not clear errors.');
 lines.push('- References compare bad-status code and destination; an unresolved reference is incorrect if it exposes a confident target page or resolved status.');
 lines.push('- Abstentions are deliberate negative expectations such as general-note dimensions, grid bubbles without titles, detail-only steel and quantity-only groups.');
 lines.push('');
 lines.push('## Aggregate metrics','');
 const a=result.aggregate;
 lines.push('| Area | Numerator / denominator | Rate |');
 lines.push('| --- | --- | --- |');
 lines.push(`| Sheets identified | ${a.sheets.matched} / ${a.sheets.expected} | ${pct(a.sheets.matched/a.sheets.expected)} |`);
 lines.push(`| Sheet printed IDs correct | ${a.sheets.printedCorrect} / ${a.sheets.expected} | ${pct(a.sheets.printedCorrect/a.sheets.expected)} |`);
 lines.push(`| Sheet titles correct | ${a.sheets.titleCorrect} / ${a.sheets.expected} | ${pct(a.sheets.titleCorrect/a.sheets.expected)} |`);
 lines.push(`| Sheet scales correct | ${a.sheets.scaleCorrect} / ${a.sheets.expected} | ${pct(a.sheets.scaleCorrect/a.sheets.expected)} |`);
 lines.push(`| Views matched | ${a.views.matched} / ${a.views.expected} (${a.views.predicted} predicted) | ${pct(a.views.expected?a.views.matched/a.views.expected:null)} |`);
 lines.push(`| Callouts precision | ${a.callouts.matched} / ${a.callouts.predicted} predicted | ${pct(a.callouts.precision)} |`);
 lines.push(`| Callouts recall | ${a.callouts.matched} / ${a.callouts.expected} expected | ${pct(a.callouts.recall)} |`);
 lines.push(`| Callout misses / false positives | ${a.callouts.missed} / ${a.callouts.falsePositives} | — |`);
 lines.push(`| Members precision | ${a.members.matched} / ${a.members.predicted} predicted | ${pct(a.members.precision)} |`);
 lines.push(`| Members recall | ${a.members.matched} / ${a.members.expected} expected | ${pct(a.members.recall)} |`);
 lines.push(`| Member misses / false positives | ${a.members.missed} / ${a.members.falsePositives} | — |`);
 lines.push(`| Member classification accuracy | ${a.members.kind.correct} / ${a.members.kind.evaluable} | ${pct(a.members.kind.accuracy)} |`);
 lines.push(`| Member geometry / line association | ${a.members.geometry.correct} / ${a.members.geometry.evaluable} (${a.members.geometry.present} present) | ${pct(a.members.geometry.accuracy)} |`);
 lines.push(`| Member orientation accuracy | ${a.members.orientation.correct} / ${a.members.orientation.evaluable} | ${pct(a.members.orientation.accuracy)} |`);
 lines.push(`| Member section accuracy | ${a.members.section.correct} / ${a.members.section.evaluable} | ${pct(a.members.section.accuracy)} |`);
 lines.push(`| Member quantity accuracy | ${a.members.quantity.correct} / ${a.members.quantity.evaluable} | ${pct(a.members.quantity.accuracy)} |`);
 lines.push(`| Member length accuracy (matched) | ${a.members.length.withinTolerance} / ${a.members.length.measurable} measurable (${a.members.length.measured} measured, coverage ${pct(a.members.length.coverage)}) | ${pct(a.members.length.accuracy)} |`);
 lines.push(`| Member length end-to-end | ${a.members.endToEnd.length.withinTolerance} / ${a.members.endToEnd.length.measurable} expected measurable (${a.members.endToEnd.length.measured} measured, coverage ${pct(a.members.endToEnd.length.coverage)}) | ${pct(a.members.endToEnd.length.accuracy)} |`);
 lines.push(`| Member length mean/max error | ${num(a.members.length.meanAbsErrorFt)} / ${num(a.members.length.maxAbsErrorFt)} ft | — |`);
 lines.push(`| Member weight accuracy (matched) | ${a.members.weight.withinTolerance} / ${a.members.weight.knownExpected} known expected (${a.members.weight.predicted} predicted, ${a.members.weight.missing} missing, ${a.members.weight.unconfirmed} unconfirmed) | ${pct(a.members.weight.accuracy)} |`);
 lines.push(`| Member weight end-to-end | ${a.members.endToEnd.weight.withinTolerance} / ${a.members.endToEnd.weight.knownExpected} expected known (${a.members.endToEnd.weight.predicted} predicted, completeness ${pct(a.members.endToEnd.weight.completeness)}, ${a.members.endToEnd.weight.missing} missing) | ${pct(a.members.endToEnd.weight.accuracy)} |`);
 lines.push(`| Member end-to-end classification / geometry / orientation | ${a.members.endToEnd.kind.correct}/${a.members.endToEnd.kind.evaluable} · ${a.members.endToEnd.geometry.correct}/${a.members.endToEnd.geometry.evaluable} · ${a.members.endToEnd.orientation.correct}/${a.members.endToEnd.orientation.evaluable} | ${pct(a.members.endToEnd.kind.accuracy)} / ${pct(a.members.endToEnd.geometry.accuracy)} / ${pct(a.members.endToEnd.orientation.accuracy)} |`);
 lines.push(`| Member end-to-end section / quantity | ${a.members.endToEnd.section.correct}/${a.members.endToEnd.section.evaluable} · ${a.members.endToEnd.quantity.correct}/${a.members.endToEnd.quantity.evaluable} | ${pct(a.members.endToEnd.section.accuracy)} / ${pct(a.members.endToEnd.quantity.accuracy)} |`);
 lines.push(`| Quantity-group precision | ${a.quantityGroups.matched} / ${a.quantityGroups.predicted} predicted | ${pct(a.quantityGroups.precision)} |`);
 lines.push(`| Quantity-group recall | ${a.quantityGroups.matched} / ${a.quantityGroups.expected} expected | ${pct(a.quantityGroups.recall)} |`);
 lines.push(`| Quantity-group misses / false positives | ${a.quantityGroups.missed} / ${a.quantityGroups.falsePositives} | — |`);
 lines.push(`| Quantity-group reason accuracy | ${a.quantityGroups.reason.correct} / ${a.quantityGroups.reason.evaluable} | ${pct(a.quantityGroups.reason.accuracy)} |`);
 lines.push(`| Quantity-group location claim | ${a.quantityGroups.location.correct} / ${a.quantityGroups.location.evaluable} (mean/max ${num(a.quantityGroups.location.meanAbsErrorPt)}/${num(a.quantityGroups.location.maxAbsErrorPt)} pt) | ${pct(a.quantityGroups.location.accuracy)} |`);
 lines.push(`| Quantity-group physical-location claim | ${a.quantityGroups.physicalLocation.correct} / ${a.quantityGroups.physicalLocation.evaluable} | ${pct(a.quantityGroups.physicalLocation.accuracy)} |`);
 lines.push(`| Quantity-group section accuracy | ${a.quantityGroups.section.correct} / ${a.quantityGroups.section.evaluable} | ${pct(a.quantityGroups.section.accuracy)} |`);
 lines.push(`| Quantity-group quantity accuracy | ${a.quantityGroups.quantity.correct} / ${a.quantityGroups.quantity.evaluable} | ${pct(a.quantityGroups.quantity.accuracy)} |`);
 lines.push(`| Quantity-group length accuracy (matched) | ${a.quantityGroups.length.withinTolerance} / ${a.quantityGroups.length.measurable} measurable | ${pct(a.quantityGroups.length.accuracy)} |`);
 lines.push(`| Quantity-group length end-to-end | ${a.quantityGroups.endToEnd.length.withinTolerance} / ${a.quantityGroups.endToEnd.length.measurable} expected measurable (coverage ${pct(a.quantityGroups.endToEnd.length.coverage)}) | ${pct(a.quantityGroups.endToEnd.length.accuracy)} |`);
 lines.push(`| Quantity-group weight accuracy (matched) | ${a.quantityGroups.weight.withinTolerance} / ${a.quantityGroups.weight.knownExpected} known expected | ${pct(a.quantityGroups.weight.accuracy)} |`);
 lines.push(`| Quantity-group weight end-to-end | ${a.quantityGroups.endToEnd.weight.withinTolerance} / ${a.quantityGroups.endToEnd.weight.knownExpected} expected known (completeness ${pct(a.quantityGroups.endToEnd.weight.completeness)}) | ${pct(a.quantityGroups.endToEnd.weight.accuracy)} |`);
 lines.push(`| Quantity-group end-to-end reason / location / physical claim | ${a.quantityGroups.endToEnd.reason.correct}/${a.quantityGroups.endToEnd.reason.evaluable} · ${a.quantityGroups.endToEnd.location.correct}/${a.quantityGroups.endToEnd.location.evaluable} · ${a.quantityGroups.endToEnd.physicalLocation.correct}/${a.quantityGroups.endToEnd.physicalLocation.evaluable} | ${pct(a.quantityGroups.endToEnd.reason.accuracy)} / ${pct(a.quantityGroups.endToEnd.location.accuracy)} / ${pct(a.quantityGroups.endToEnd.physicalLocation.accuracy)} |`);
 lines.push(`| Levels correct | ${a.levels.correct} / ${a.levels.expected} expected (${a.levels.matched} matched, ${a.levels.predicted} predicted) | ${pct(a.levels.accuracy)} |`);
 lines.push(`| References precision | ${a.references.matched} / ${a.references.predicted} predicted | ${pct(a.references.precision)} |`);
 lines.push(`| References recall | ${a.references.matched} / ${a.references.expected} expected | ${pct(a.references.recall)} |`);
 lines.push(`| Reference misses / false positives | ${a.references.missed} / ${a.references.falsePositives} | — |`);
 lines.push(`| References correct | ${a.references.correct} / ${a.references.expected} expected (${a.references.matched} matched, ${a.references.predicted} predicted) | ${pct(a.references.accuracy)} |`);
 lines.push(`| Unresolved references exposing a confident target | ${a.references.targetExposed} / ${a.references.unresolvedExpected} unresolved expected | — |`);
 lines.push(`| Review conditions captured | ${a.review.captured} / ${a.review.expected} expected (${a.review.predictedSignals} predicted signals) | ${pct(a.review.captureRate)} |`);
 lines.push(`| Abstentions passed | ${a.abstentions.passed} / ${a.abstentions.expected} | ${pct(a.abstentions.passRate)} |`);
 lines.push(`| Silent extraction errors | ${a.silent.total} (${a.silent.wrongUnflagged} wrong, ${a.silent.falsePositiveUnflagged} false positive, ${a.silent.omissionsUnflagged} omissions; members ${a.silent.byArea.members.wrongUnflagged}/${a.silent.byArea.members.falsePositiveUnflagged}/${a.silent.byArea.members.omissionsUnflagged}, groups ${a.silent.byArea.quantityGroups.wrongUnflagged}/${a.silent.byArea.quantityGroups.falsePositiveUnflagged}/${a.silent.byArea.quantityGroups.omissionsUnflagged}) | — |`);
 lines.push('');
 lines.push(`- **Silent-error scope**: ${a.silent.scope}`);
 lines.push('');
 lines.push('## Per-fixture results','');
 lines.push('| Fixture | Tier | Seed | Members P/R (matched/exp/pred) | Groups P/R (matched/exp/pred) | Section / Qty accuracy | Length acc (measured/measurable) | Weight acc (known) | Levels correct/expected | References correct/expected | Review captured/expected | Silent errors | Abstentions passed/expected |');
 lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
 for(const f of result.fixtures){
  const m=f.metrics;
  lines.push(`| ${f.id} | ${f.tier} | ${f.seed} | ${pct(m.members.precision)} / ${pct(m.members.recall)} (${m.members.matched}/${m.members.expected}/${m.members.predicted}) | ${pct(m.quantityGroups.precision)} / ${pct(m.quantityGroups.recall)} (${m.quantityGroups.matched}/${m.quantityGroups.expected}/${m.quantityGroups.predicted}) | ${pct(m.members.section.accuracy)} / ${pct(m.members.quantity.accuracy)} | ${pct(m.members.length.accuracy)} (${m.members.length.measured}/${m.members.length.measurable}) | ${pct(m.members.weight.accuracy)} (${m.members.weight.knownExpected}) | ${m.levels.correct}/${m.levels.expected} | ${m.references.correct}/${m.references.expected} | ${m.review.captured}/${m.review.expected} | ${m.silent.total} | ${m.abstentions.passed}/${m.abstentions.expected} |`);
 }
 lines.push('');
 lines.push('## Diagnostics','');
 for(const f of result.fixtures){
  const d=f.diagnostics;
  lines.push(`### ${f.id} (${f.tier}, seed ${f.seed})`,'');
  const list=(title,arr,fmt)=>lines.push(`- **${title}**: ${arr.length?arr.map(fmt).join('; '):'none'}`);
  list('Missed members',d.members.missed,x=>`${x.page}:${x.kind} ${x.section||'?'} @(${Math.round(x.location?.x||0)},${Math.round(x.location?.y||0)})`);
  list('False-positive members',d.members.falsePositives,x=>`${x.page}:${x.kind} ${x.section||'?'} @(${Math.round(x.location?.x||0)},${Math.round(x.location?.y||0)})`);
  list('Wrong member results',d.members.wrong,x=>`${x.page}:${x.reasons.join('+')} ${x.flagged?'flagged':'UNFLAGGED'}`);
  list('Missed quantity groups',d.quantityGroups.missed,x=>`${x.page}:${x.reason||x.kind} ${x.section||'?'} @(${Math.round(x.location?.x||0)},${Math.round(x.location?.y||0)})`);
  list('False-positive quantity groups',d.quantityGroups.falsePositives,x=>`${x.page}:${x.reason||x.kind} ${x.section||'?'} @(${Math.round(x.location?.x||0)},${Math.round(x.location?.y||0)})`);
  list('Wrong quantity-group results',d.quantityGroups.wrong,x=>`${x.page}:${x.reasons.join('+')} ${x.flagged?'flagged':'UNFLAGGED'}`);
  list('Missed levels',d.levels.missed,x=>`${x.page}:${x.type} ${x.ft}'`);
  list('False-positive levels',d.levels.falsePositives,x=>`${x.page}:${x.type} ${x.ft}'`);
  list('Missed references',d.references.missed,x=>`${x.page}:${x.view}/${x.targetSheet} (${x.bad||'resolved'})`);
  list('False-positive references',d.references.falsePositives,x=>`${x.page}:${x.view}/${x.targetSheet} (${x.bad||'resolved'})`);
  list('Missed review conditions',d.review.missed,x=>`${x.page}:${x.kind}`);
  list('Unmatched review signals',d.review.extraSignals,x=>`${x.page}:${x.kind}`);
  list('Abstention violations',d.abstentions.violations,x=>`${x.page}:${x.kind} (${x.reason})`);
  lines.push('');
 }
 lines.push('## Reproduction','');
 lines.push('```bash');
 lines.push('node lab/benchmark.cjs');
 lines.push('node lab/benchmark.cjs --out docs/benchmarks');
 lines.push('node lab/benchmark.cjs --check');
 lines.push('node lab/generate.cjs --out /tmp/planflow-lab');
 lines.push('```');
 lines.push('');
 return lines.join('\n');
}
async function runBenchmark({fixtures=G.defaultCorpus(),includeDiagnostics=true}={}){
 const out=[];
 for(const spec of fixtures){
  const fx=await G.generateFixture(spec);
  const built=await P.importFixture(fx.bytes);
  const predictions=P.extractPredictions(built);
  const scored=M.scorePredictions(fx.manifest,predictions);
  out.push({id:fx.id,tier:fx.tier,seed:fx.seed,filename:fx.filename,metrics:scored.metrics,rawMetrics:scored.rawMetrics,diagnostics:includeDiagnostics?scored.diagnostics:undefined});
 }
 const aggregate=M.aggregateResults(out);
 const tolerances=out[0]?out[0].rawMetrics.tolerances:M.DEFAULT_TOLERANCES;
 const fixturesOut=out.map(f=>({id:f.id,tier:f.tier,seed:f.seed,filename:f.filename,metrics:f.metrics,...(includeDiagnostics?{diagnostics:f.diagnostics}:{})}));
 return{schema:REPORT_SCHEMA,version:G.VERSION,command:'node lab/benchmark.cjs --out docs/benchmarks',fixtureSeeds:Object.fromEntries(fixtures.map(f=>[f.id,f.seed])),tolerances,aggregate,fixtures:fixturesOut,rawResults:out};
}
function reportJson(result){const{rawResults,...rest}=result;return JSON.stringify(rest,null,2)+'\n'}
async function main(argv){
 const args=argv.slice(2),get=flag=>{const i=args.indexOf(flag);return i>=0?args[i+1]:null};
 if(args.includes('--out')){
  const dir=get('--out');const full=path.resolve(dir||'.');fs.mkdirSync(full,{recursive:true});
  const result=await runBenchmark();const json=reportJson(result),md=markdown(result);
  const jf=path.join(full,path.basename(DEFAULT_JSON)),mf=path.join(full,path.basename(DEFAULT_MD));
  fs.writeFileSync(jf,json);fs.writeFileSync(mf,md);console.log(`Wrote ${jf}\nWrote ${mf}`);
  if(args.includes('--check')){
   const expJson=fs.existsSync(DEFAULT_JSON)?fs.readFileSync(DEFAULT_JSON,'utf8'):null;
   const expMd=fs.existsSync(DEFAULT_MD)?fs.readFileSync(DEFAULT_MD,'utf8'):null;
   if(!expJson||expJson!==json||!expMd||expMd!==md){console.error('Baseline report differs from committed docs/benchmarks files.');process.exitCode=1}
  }
  return;
 }
 if(args.includes('--check')){
  const result=await runBenchmark();const json=reportJson(result),md=markdown(result);
  const expJson=fs.existsSync(DEFAULT_JSON)?fs.readFileSync(DEFAULT_JSON,'utf8'):null;
  const expMd=fs.existsSync(DEFAULT_MD)?fs.readFileSync(DEFAULT_MD,'utf8'):null;
  if(!expJson||expJson!==json||!expMd||expMd!==md){console.error('Baseline report differs from committed docs/benchmarks files.');process.exitCode=1;return}
  console.log('Accuracy lab baseline reports match committed JSON and Markdown.');
  return;
 }
 const result=await runBenchmark();
 if(args.includes('--json'))console.log(reportJson(result).trimEnd());else console.log(markdown(result));
}
if(require.main===module)main(process.argv).catch(e=>{console.error(e);process.exitCode=1});
module.exports={REPORT_SCHEMA,runBenchmark,reportJson,markdown};
