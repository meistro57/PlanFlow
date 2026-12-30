const assert=require('node:assert/strict');
const test=require('node:test');
require('../steel.js');
require('../member.js');
const pdfLib=require('../pdf-lib.min.js');
const pdfjs=require('../pdf.min.js');
pdfjs.GlobalWorkerOptions.workerSrc=require.resolve('../pdf.worker.min.js');
const S=globalThis.SteelReader,M=globalThis.MemberModel;
const W={'HSS6X6X1/4':19.02,'W16X26':26,'W12X26':26};
const weight=k=>W[S.sectionKey(k)]??null;
const slot=(ed,id)=>(ed['~model'].members[id]??={});
async function make(draws){
 const d=await pdfLib.PDFDocument.create(),font=await d.embedFont(pdfLib.StandardFonts.Helvetica);
 for(const draw of draws){const p=d.addPage([1000,800]);const put=(t,x,y,s=12)=>p.drawText(t,{x,y,size:s,font});put('S1.0',850,45,24);put('FRAMING PLAN',100,720,22);put('SCALE: 1/4" = 1\'-0"',100,100,12);draw(p,put)}
 return d.save();
}
async function build(draws){
 const bytes=await make(draws),doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,verbosity:0}).promise,pages=[];
 for(let n=1;n<=doc.numPages;n++){const r=await S.readPage(await doc.getPage(n),pdfjs.OPS);pages.push({...r,n,name:r.no||'S1.0'})}
 await doc.destroy();const b=S.build(pages,{weight});b.model=M.build(b);return b;
}
async function detailBuild(draw){
 const d=await pdfLib.PDFDocument.create(),p=d.addPage([1000,800]),font=await d.embedFont(pdfLib.StandardFonts.Helvetica),put=(t,x,y,s=12)=>p.drawText(t,{x,y,size:s,font});
 put('S1.0',850,45,24);put('SCALE: 1/4" = 1\'-0"',100,100,12);draw(p,put);
 const bytes=await d.save(),doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,verbosity:0}).promise,r=await S.readPage(await doc.getPage(1),pdfjs.OPS);await doc.destroy();
 const b=S.build([{...r,n:1,name:'S1.0'}],{weight});b.model=M.build(b);return b;
}
const line=(p,x=200,y=350,L=360)=>{const g=12,s=(L-3*g)/4;for(let i=0;i<4;i++)p.drawLine({start:{x:x+i*(s+g),y},end:{x:x+i*(s+g)+s,y},thickness:2,color:pdfLib.rgb(0,0,0)})};
const threeCols=()=>make([(p,put)=>{put('HSS6X6X1/4 COLUMN',200,500,14);put('HSS6X6X1/4 COLUMN',400,500,14);put('HSS6X6X1/4 COLUMN',600,500,14)}]);
test('member model is versioned and splits identical columns into durable individual candidates',async()=>{
 const built=await build([(p,put)=>{put('HSS6X6X1/4 COLUMN',200,500,14);put('HSS6X6X1/4 COLUMN',400,500,14);put('HSS6X6X1/4 COLUMN',600,500,14)}]);
 const m=built.model;assert.equal(m.schema,'planflow.member-model');assert.equal(m.version,'0.6.0');
 assert.equal(m.members.length,3);assert.equal(m.quantityGroups.length,0);
 assert.deepEqual(m.members.map(x=>x.mark),['C1','C2','C3']);
 assert.equal(new Set(m.members.map(x=>x.id)).size,3);
 assert.deepEqual(m.members.map(x=>x.location.x).sort((a,b)=>a-b).length,3);
 assert.ok(m.members.every(x=>x.kind==='col'&&x.size==='HSS6X6X1/4'&&x.quantity===1));
 const again=M.build(built);assert.deepEqual(again.members.map(x=>x.id),m.members.map(x=>x.id));
});
test('three identical columns independently assign compatible levels and reconcile aggregate weight',async()=>{
 const built=await build([(p,put)=>{put('HSS6X6X1/4 COLUMN',200,500,14);put('HSS6X6X1/4 COLUMN',400,500,14);put('HSS6X6X1/4 COLUMN',600,500,14)}]);
 const m=built.model,ed={'~lv':[{id:'L1',ft:0,type:'FTG',label:'BASE',datum:''},{id:'L2',ft:10,type:'SLAB',label:'TOP',datum:''},{id:'L3',ft:14,type:'STEEL',label:'ROOF',datum:''}]};
 M.migrate(ed,m);const ids=m.members.map(x=>x.id);
 Object.assign(slot(ed,ids[0]),{lo:'L1',hi:'L2'});
 Object.assign(slot(ed,ids[1]),{lo:'L1',hi:'L3'});
 Object.assign(slot(ed,ids[2]),{lo:'L1',hi:'L2',ded:'6"'});
 const before=JSON.stringify(ed),reloaded=JSON.parse(before);
 const ag=M.aggregate(m,reloaded,{weight});
 const ms=ag.members.sort((a,b)=>a.mark.localeCompare(b.mark));
 assert.deepEqual(ms.map(x=>x.lengthFt),[10,14,9.5]);
 assert.deepEqual(ms.map(x=>x.weight),[190.2,19.02*14,19.02*9.5]);
 assert.ok(ms.every(x=>x.lengthBasis==='estimated-bearing-difference'&&x.lengthBasis!=='fabrication-length'));
 assert.equal(ag.totals.pieces,3);assert.equal(ag.totals.members,3);assert.equal(ag.totals.weight,190.2+19.02*14+180.69);
 assert.equal(ag.bySize[0].pieces,3);assert.equal(ag.bySize[0].members,3);
 assert.equal(JSON.stringify(reloaded),before);
});
test('independent member section, quantity and verification edits stay isolated',async()=>{
 const built=await build([(p,put)=>{put('HSS6X6X1/4 COLUMN',200,500,14);put('HSS6X6X1/4 COLUMN',400,500,14);put('HSS6X6X1/4 COLUMN',600,500,14)}]);
 const m=built.model,ed={};M.migrate(ed,m);const [a,b,c]=m.members.map(x=>x.id);
 Object.assign(slot(ed,a),{f:"12'-0\"",q:1,st:'verified'});
 Object.assign(slot(ed,b),{f:"6'-0\"",q:2});
 Object.assign(slot(ed,c),{z:'W12X26',f:"4'-0\""});
 const ag=M.aggregate(m,ed,{weight}),by=Object.fromEntries(ag.members.map(x=>[x.mark,x]));
 assert.equal(by.C1.lengthFt,12);assert.equal(by.C1.weight,19.02*12);assert.equal(by.C1.status,'verified');
 assert.equal(by.C2.quantity,2);assert.equal(by.C2.weight,19.02*6*2);
 assert.equal(by.C3.size,'W12X26');assert.equal(by.C3.weight,26*4);
 assert.equal(ag.totals.weight,19.02*12+19.02*6*2+26*4);
});
test('explicit multiplied callouts become unresolved quantity groups with no fabricated locations',async()=>{
 const built=await build([(p,put)=>{put('(4) W16X26',260,370,14);line(p)}]);
 const m=built.model;assert.equal(m.members.length,0);assert.equal(m.quantityGroups.length,1);
 const g=m.quantityGroups[0];assert.equal(g.quantity,4);assert.equal(g.reason,'explicit-quantity');assert.equal(g.physicalLocations,false);assert.equal(g.unresolved,true);
 assert.ok(g.geometry&&g.geometry.l&&Array.isArray(g.geometry.l));assert.equal(g.occurrenceIds.length,1);
 const ag=M.aggregate(m,{}, {weight});assert.equal(ag.totals.pieces,4);assert.equal(ag.totals.weight,2080);assert.equal(ag.totals.quantityGroups,1);
});
test('two measured identical-length multiplied callouts sum independently and duplicates on one line count once',async()=>{
 const two=await build([(p,put)=>{put('(4) W16X26',260,370,14);put('(4) W16X26',260,320,14);line(p,200,350);line(p,200,300)}]);
 assert.equal(two.model.quantityGroups.length,2);assert.equal(two.model.members.length,0);
 let ag=M.aggregate(two.model,{}, {weight});assert.equal(ag.totals.pieces,8);assert.equal(ag.totals.weight,4160);
 const dup=await build([(p,put)=>{put('(4) W16X26',240,370,14);put('(4) W16X26',380,370,14);line(p)}]);
 assert.equal(dup.model.quantityGroups.length,1);ag=M.aggregate(dup.model,{}, {weight});assert.equal(ag.totals.pieces,4);assert.equal(ag.totals.weight,2080);
});
test('ambiguous repeated callouts and detail-only callouts stay separate from identified members',async()=>{
 const amb=await build([(p,put)=>{put('(4) W16X26',260,430,14);put('(4) W16X26',260,360,14)}]);
 assert.equal(amb.model.members.length,0);assert.equal(amb.model.quantityGroups.length,1);
 assert.equal(amb.model.quantityGroups[0].ambiguous,true);assert.equal(amb.model.quantityGroups[0].quantity,2);
 let ag=M.aggregate(amb.model,{}, {weight});assert.equal(ag.totals.pieces,2);assert.equal(ag.totals.weight,0);assert.equal(ag.groups[0].lengthFt,null);
 const det=await detailBuild((p,put)=>{put('L4X4X1/4',260,570,14);line(p,200,550)});
 assert.equal(det.model.members.length,0);assert.equal(det.model.quantityGroups.length,1);
 assert.equal(det.model.quantityGroups[0].reason,'detail-only');assert.equal(det.model.quantityGroups[0].quantity,0);
 ag=M.aggregate(det.model,{}, {weight});assert.equal(ag.totals.pieces,0);assert.equal(ag.totals.weight,0);
});
test('ignoring and restoring a member occurrence updates quantities and weights without double counting',async()=>{
 const built=await build([(p,put)=>{put('HSS6X6X1/4 COLUMN',200,500,14);put('HSS6X6X1/4 COLUMN',400,500,14);put('HSS6X6X1/4 COLUMN',600,500,14)}]);
 const m=built.model,ed={};M.migrate(ed,m);const ids=m.members.map(x=>x.id);
 for(const id of ids)slot(ed,id).f="10'-0\"";
 const occ=m.occurrences.find(o=>o.id===m.members[0].occurrenceIds[0]);
 ed[occ.id]={st:'ignored'};
 let ag=M.aggregate(m,ed,{weight});assert.equal(ag.totals.pieces,2);assert.equal(ag.members.filter(x=>x.ignored).length,1);assert.equal(ag.totals.weight,19.02*10*2);
 delete ed[occ.id].st;ag=M.aggregate(m,ed,{weight});assert.equal(ag.totals.pieces,3);assert.equal(ag.totals.weight,19.02*10*3);
});
test('datum-aware levels do not merge equal numerical heights across datums, types or local names',async()=>{
 const built=await build([(p,put)=>{put('DATUM A T/FTG EL 100\'-0"',200,600,12);put('DATUM B T/FTG EL 100\'-0"',200,560,12);put('T/SLAB 100\'-0"',200,520,12);put('T/FTG STEP 100\'-0"',200,480,12);put('T/FTG 100\'-0"',200,440,12)}]);
 const lv=built.levels.filter(l=>l.type);
 assert.ok(lv.length>=5);
 const keys=new Set(lv.map(l=>M.levelKey(l)));assert.equal(keys.size,lv.length,'each distinct datum/type/local name has its own key');
 const groups=built.levelGroups;assert.ok(groups.length>=4);assert.equal(new Set(groups.map(g=>g.key)).size,groups.length);
 const A={ft:100,type:'FTG',datum:'A',label:'A',state:'confirmed'},B={ft:90,type:'FTG',datum:'B',label:'B',state:'confirmed'},U={ft:90,type:'FTG',datum:'',label:'U',state:'confirmed'},A2={ft:110,type:'FTG',datum:'A',label:'A2',state:'confirmed'};
 assert.equal(M.levelsCompatible(A,B),false);assert.equal(M.levelsCompatible(A,U),false);assert.equal(M.levelsCompatible(U,{...U,datum:''}),true);
 assert.equal(M.spanFor(A,B,'').f,null);assert.equal(M.spanFor(A,U,'').bad,'levels use incompatible or unknown datums');
 assert.ok(/incompatible/.test(M.spanFor(A,U,'').bad));
 assert.equal(M.spanFor({...A,state:'candidate'},A2,'').f,null);
 assert.equal(M.spanFor(A,A2,'6"').f,10-0.5);
 assert.equal(M.spanFor(A,A2,'6"').basis,'estimated-bearing-difference');assert.equal(M.spanFor(A,A2,'6"').fabrication,false);
});
test('negative, zero and local stepped bearing levels keep identity and estimated difference basis',async()=>{
 const built=await build([(p,put)=>{put('HSS6X6X1/4 COLUMN',200,500,14);put('T/FTG STEP 1 -4\'-0"',200,600,12);put('T/FTG STEP 2 0\'-0"',200,560,12);put('T/SLAB 0\'-0"',200,520,12)}]);
 const m=built.model,ed={'~lv':[{id:'N',ft:-4,type:'FTG',label:'LOWER STEP',datum:''},{id:'Z',ft:0,type:'SLAB',label:'GRADE',datum:''}]};M.migrate(ed,m);
 const id=m.members[0].id;Object.assign(slot(ed,id),{lo:'N',hi:'Z'});
 const ag=M.aggregate(m,ed,{weight});const x=ag.members[0];
 assert.equal(x.lengthFt,4);assert.equal(x.lengthBasis,'estimated-bearing-difference');assert.equal(x.lengthBasis==='fabrication-length',false);
 assert.equal(x.lower.datum,'');assert.equal(x.upper.label,'GRADE');
 assert.equal(M.spanFor({ft:0,state:'confirmed'},{ft:0,state:'confirmed'},'').f,null);
 assert.equal(M.spanFor({ft:-4,state:'confirmed'},{ft:0,state:'confirmed'},'').f,4);
});
test('conservative legacy migration retains ambiguous grouped column assignments for review',async()=>{
 const built=await build([(p,put)=>{put('HSS6X6X1/4 COLUMN',200,500,14);put('HSS6X6X1/4 COLUMN',400,500,14);put('HSS6X6X1/4 COLUMN',600,500,14);put('T/FTG 100\'-0"',200,650,12);put('T/SLAB 110\'-0"',200,600,12)}]);
 const m=built.model,rowKey=m.rows[0].rowKey;
 const ed={'~lv':[{id:'L1',ft:100,type:'FTG',label:'T/FTG'},{id:'L2',ft:110,type:'SLAB',label:'T/SLAB'}],'~lvk':{'100|FTG|':'confirmed'},[rowKey]:{lo:'L1',hi:'L2',ded:'6"',q:2},'occ:x':{st:'ignored'}};
 const original=JSON.stringify(ed[rowKey]);
 const mg=M.migrate(ed,m);
 assert.equal(mg.changed,true);assert.ok(ed['~legacyEd']);assert.equal(JSON.stringify(ed['~legacyEd'][rowKey]),original);
 assert.equal(ed[rowKey].lo,'L1');assert.ok(ed['~legacyEd']['~lvk']);
 const rev=mg.review.find(r=>r.type==='legacy-ambiguous-assignment');assert.ok(rev);assert.equal(rev.rowKey,rowKey);assert.equal(rev.targetIds.length,3);assert.deepEqual(rev.fields,{lo:'L1',hi:'L2',ded:'6"',q:2});
 for(const mem of m.members){assert.equal(ed['~model'].members[mem.id]?.lo,undefined);assert.equal(ed['~model'].members[mem.id]?.hi,undefined)}
 const res=M.resolve(m,ed,{weight});assert.ok(res.members.every(x=>x.lower===null&&x.upper===null&&x.legacyBlocked));
 assert.ok(m.levelGroups.some(g=>g.key==='100|FTG||T/FTG'));assert.equal(ed['~lvk']['100|FTG||T/FTG'],'confirmed','unambiguous legacy level key migrated');
 const before=JSON.stringify(ed);const mg2=M.migrate(ed,m);assert.equal(mg2.changed,false);assert.equal(JSON.stringify(ed),before,'migration is idempotent');
});
test('unambiguous legacy single-column assignment migrates without silent loss',async()=>{
 const built=await build([(p,put)=>{put('HSS6X6X1/4 COLUMN',200,500,14)}]);
 const m=built.model,rowKey=m.rows[0].rowKey,ed={'~lv':[{id:'L1',ft:0,type:'FTG',label:'T/FTG'},{id:'L2',ft:10,type:'SLAB',label:'T/SLAB'}],[rowKey]:{lo:'L1',hi:'L2',ded:"6\""}};
 const mg=M.migrate(ed,m);assert.equal(mg.review.filter(r=>r.type==='legacy-ambiguous-assignment').length,0);
 const id=m.members[0].id;assert.equal(ed['~model'].members[id].lo,'L1');assert.equal(ed['~model'].members[id].ded,'6"');
 const ag=M.aggregate(m,ed,{weight});assert.equal(ag.members[0].lengthFt,9.5);assert.equal(ag.members[0].weight,19.02*9.5);
 assert.equal(ed[rowKey].lo,'L1','original input retained as audit trail');
});
test('ambiguous legacy level confirmation matching multiple named groups requires review',()=>{
 const levels=[{ft:100,type:'FTG',label:'T/FTG',datum:'',sheet:'S1.0',page:1,x:1,y:1},{ft:100,type:'FTG',label:'T/FTG STEP',datum:'',sheet:'S1.0',page:1,x:2,y:2}];
 const m=M.build({steel:{rows:[],sheets:[{page:1,s:'S1.0',printed:'S1.0'}]},levels,levelGroups:[]});
 const ed={'~lvk':{'100|FTG|':'confirmed'}};const mg=M.migrate(ed,m);
 const rev=mg.review.find(r=>r.type==='legacy-ambiguous-level');assert.ok(rev);assert.equal(rev.targetIds.length,2);
 assert.equal(ed['~lvk']['100|FTG||T/FTG'],undefined);assert.equal(ed['~lvk']['100|FTG|'],'confirmed');
});
test('aggregate quantity and weight reconciliation counts each individual or group record once',async()=>{
 const built=await build([(p,put)=>{put('HSS6X6X1/4 COLUMN',200,500,14);put('HSS6X6X1/4 COLUMN',400,500,14);put('(4) W16X26',260,370,14);put('2L4X4X1/4',260,300,14);line(p,200,350)}]);
 const m=built.model,ed={};M.migrate(ed,m);
 const cols=m.members.filter(x=>x.kind==='col');slot(ed,cols[0].id).f="10'-0\"";slot(ed,cols[1].id).f="6'-0\"";
 const ag=M.aggregate(m,ed,{weight});
 const memberSum=ag.members.filter(x=>!x.ignored).reduce((a,x)=>a+(x.weight||0),0);
 const groupSum=ag.groups.filter(x=>!x.ignored).reduce((a,x)=>a+(x.weight||0),0);
 assert.ok(Math.abs(ag.totals.weight-(memberSum+groupSum))<1e-9);
 assert.equal(ag.totals.pieces,2+4+1);
 const twoL=[...m.members,...m.quantityGroups].find(g=>g.size==='2L4X4X1/4');assert.equal(twoL.parts,2);
 const e=ag.bySize.find(x=>x.size==='2L4X4X1/4');assert.equal(e.components,2);
});
const oldExtractedId=g=>'g'+(Math.round(g.ft*48)/48+'|'+(g.type||'')+'|'+(g.datum||'')).replace(/[^\w-]/g,'_');
const W2={...W,'W18X35':35};
const weight2=k=>W2[S.sectionKey(k)]??null;
test('v0.5.2 extracted level references migrate unambiguously and preserve the legacy snapshot',async()=>{
 const built=await build([(p,put)=>{put('HSS6X6X1/4 COLUMN',400,500,14);put("T/FTG 0'-0\"",100,660,12);put("T/SLAB 10'-0\"",100,630,12)}]);
 const m=built.model,rowKey=m.rows[0].rowKey,id=m.members[0].id;
 const lo=m.levelGroups.find(g=>g.type==='FTG'),hi=m.levelGroups.find(g=>g.type==='SLAB');
 assert.ok(lo&&hi);
 const oldLo=oldExtractedId(lo),oldHi=oldExtractedId(hi);
 assert.equal(oldLo,'g0_FTG_');assert.equal(oldHi,'g10_SLAB_');
 const ed={[rowKey]:{lo:oldLo,hi:oldHi,ded:'6"'},'~lvk':{'0|FTG|':'confirmed','10|SLAB|':'confirmed'}};
 const original=JSON.stringify(ed[rowKey]);
 const mg=M.migrate(ed,m);
 assert.equal(mg.changed,true);
 assert.deepEqual(ed['~legacyEd'][rowKey],JSON.parse(original),'original legacy assignment snapshot is retained');
 assert.equal(ed[rowKey].lo,oldLo,'legacy row audit trail keeps its original ids');
 assert.equal(ed['~model'].members[id].lo,lo.id);
 assert.equal(ed['~model'].members[id].hi,hi.id);
 assert.equal(ed['~model'].members[id].ded,'6"');
 assert.equal(ed['~lvk'][lo.key],'confirmed');assert.equal(ed['~lvk'][hi.key],'confirmed');
 assert.equal(ed['~model'].levelsMigrated['ref:member:'+id+':lo'],lo.id);
 const ag=M.aggregate(m,ed,{weight});
 assert.equal(ag.members[0].lower.id,lo.id);assert.equal(ag.members[0].upper.id,hi.id);
 assert.equal(ag.members[0].lengthFt,9.5);assert.equal(ag.members[0].weight,19.02*9.5);
 assert.equal(ag.members[0].lengthBasis,'estimated-bearing-difference');
 const before=JSON.stringify(ed),mg2=M.migrate(ed,m);
 assert.equal(mg2.changed,false);assert.equal(JSON.stringify(ed),before,'level reference migration is idempotent');
});
test('already-migrated saved state with old extracted level ids is repaired on load',async()=>{
 const built=await build([(p,put)=>{put('HSS6X6X1/4 COLUMN',400,500,14);put("T/FTG 0'-0\"",100,660,12);put("T/SLAB 10'-0\"",100,630,12)}]);
 const m=built.model,id=m.members[0].id;
 const lo=m.levelGroups.find(g=>g.type==='FTG'),hi=m.levelGroups.find(g=>g.type==='SLAB');
 const ed={'~model':{schema:M.SCHEMA,version:M.VERSION,migratedFrom:'0.5.2',_migrated:true,members:{[id]:{lo:oldExtractedId(lo),hi:oldExtractedId(hi)}},groups:{},review:[],migratedRows:{},levelsMigrated:{}}};
 const mg=M.migrate(ed,m);
 assert.equal(mg.changed,true);
 assert.equal(ed['~model'].members[id].lo,lo.id);assert.equal(ed['~model'].members[id].hi,hi.id);
});
test('ambiguous legacy extracted level references are queued for review instead of guessed',()=>{
 const levels=[{ft:100,type:'FTG',label:'T/FTG',datum:'',sheet:'S1.0',page:1,x:1,y:1},{ft:100,type:'FTG',label:'T/FTG STEP',datum:'',sheet:'S1.0',page:1,x:2,y:2}];
 const rows=[{s:'S1.0',page:1,size:'HSS6X6X1/4',kind:'col',f:null,q:1,at:[{x:100,y:100,b:[10,10],t:'HSS6X6X1/4 COLUMN'}]}];
 const m=M.build({steel:{rows,sheets:[{page:1,s:'S1.0',printed:'S1.0'}]},levels});
 assert.equal(m.members.length,1);assert.equal(m.levelGroups.length,2);
 const rowKey=m.rows[0].rowKey,id=m.members[0].id,oldId=oldExtractedId(m.levelGroups[0]);
 assert.equal(oldId,'g100_FTG_');
 const ed={[rowKey]:{lo:oldId,hi:oldId}};
 const original=JSON.stringify(ed[rowKey]);
 const mg=M.migrate(ed,m);
 const rev=mg.review.find(r=>r.type==='legacy-ambiguous-level-reference');
 assert.ok(rev);assert.equal(rev.field,'lo');assert.equal(rev.targetIds.length,2);assert.deepEqual(rev.fields,{value:oldId});
 assert.equal(ed['~model'].members[id].lo,oldId,'ambiguous reference is not guessed');
 assert.deepEqual(ed['~legacyEd'][rowKey],JSON.parse(original));
 const ag=M.aggregate(m,ed,{weight});
 assert.equal(ag.members[0].lower,null);assert.equal(ag.members[0].lengthFt,null);
 const before=JSON.stringify(ed),mg2=M.migrate(ed,m);
 assert.equal(mg2.changed,false);assert.equal(JSON.stringify(ed),before);
});
test('grouped non-column row edits apply quantity, section, classification and length to resolved aggregates',async()=>{
 const built=await build([(p,put)=>{put('(4) W16X26',260,370,14);put('(4) W16X26',260,320,14);line(p,200,350);line(p,200,300)}]);
 const m=built.model,rowKey=m.rows[0].rowKey,ed={};M.migrate(ed,m);
 assert.equal(m.rows[0].groupIds.length,2);
 let ag=M.aggregate(m,ed,{weight:weight2,rows:built.steel.rows});
 assert.equal(ag.totals.pieces,8);assert.equal(ag.totals.weight,4160);
 ed[rowKey]={q:'5'};
 for(const opts of [{weight:weight2,rows:built.steel.rows},{weight:weight2}]){
  ag=M.aggregate(m,ed,opts);assert.equal(ag.totals.pieces,5);assert.equal(ag.totals.weight,2600);assert.equal(ag.totals.quantityGroups,0);assert.equal(ag.rowOverrides.length,1);assert.equal(ag.rowOverrides[0].groupedOverride,true);
 }
 ed[rowKey]={q:'5',z:'W18X35'};
 ag=M.aggregate(m,ed,{weight:weight2,rows:built.steel.rows});
 assert.equal(ag.totals.weight,35*20*5);assert.equal(ag.bySize.length,1);assert.equal(ag.bySize[0].size,'W18X35');assert.equal(ag.bySize[0].pieces,5);
 ed[rowKey]={q:'5',z:'W18X35',f:"30'-0\""};
 ag=M.aggregate(m,ed,{weight:weight2,rows:built.steel.rows});
 assert.equal(ag.totals.pieces,5);assert.equal(ag.totals.weight,35*30*5);assert.equal(ag.rowOverrides[0].lengthBasis,'manual-length');
 ed[rowKey]={q:'5',z:'W18X35',f:"30'-0\"",k:'col'};
 ag=M.aggregate(m,ed,{weight:weight2,rows:built.steel.rows});
 assert.equal(ag.totals.pieces,5);assert.equal(ag.totals.weight,5250);assert.equal(ag.rowOverrides[0].kind,'col');
 ed[rowKey]={z:'W18X35'};
 ag=M.aggregate(m,ed,{weight:weight2,rows:built.steel.rows});
 assert.equal(ag.totals.pieces,8);assert.equal(ag.totals.weight,35*20*8);
 ed[rowKey]={f:"10'-0\""};
 ag=M.aggregate(m,ed,{weight:weight2,rows:built.steel.rows});
 assert.equal(ag.totals.pieces,8);assert.equal(ag.totals.weight,26*10*8);
 ed[rowKey]={k:'col'};
 ag=M.aggregate(m,ed,{weight:weight2,rows:built.steel.rows});
 assert.equal(ag.totals.weight,4160);assert.equal(ag.rowOverrides[0].kind,'col');
 ed[rowKey]={q:'5',z:'W18X35',f:''};
 ag=M.aggregate(m,ed,{weight:weight2,rows:built.steel.rows});
 assert.equal(ag.totals.pieces,5);assert.equal(ag.totals.weight,35*20*5);
});
test('explicitly cleared member assignments and deductions do not resurrect migrated legacy values',async()=>{
 const built=await build([(p,put)=>{put('HSS6X6X1/4 COLUMN',400,500,14);put("T/FTG 0'-0\"",100,660,12);put("T/SLAB 10'-0\"",100,630,12)}]);
 const m=built.model,rowKey=m.rows[0].rowKey,id=m.members[0].id;
 const lo=m.levelGroups.find(g=>g.type==='FTG'),hi=m.levelGroups.find(g=>g.type==='SLAB');
 const ed={[rowKey]:{lo:oldExtractedId(lo),hi:oldExtractedId(hi),ded:'6"',z:'W12X26',f:"12'-0\"",q:2}};
 M.migrate(ed,m);
 assert.equal(ed['~model'].members[id].lo,lo.id);
 assert.equal(ed['~model'].members[id].ded,'6"');
 Object.assign(ed['~model'].members[id],{lo:'',hi:'',ded:'',z:'',f:'',q:''});
 const reloaded=JSON.parse(JSON.stringify(ed));
 const ag=M.aggregate(m,reloaded,{weight});
 const x=ag.members[0];
 assert.equal(x.lower,null);assert.equal(x.upper,null);assert.equal(x.lengthFt,null);assert.equal(x.deduction,'');assert.equal(x.deductionFt,0);
 assert.equal(x.size,'HSS6X6X1/4');assert.equal(x.quantity,1);assert.equal(x.weight,null);
 assert.equal(ed[rowKey].lo,oldExtractedId(lo),'legacy row input remains an untouched audit trail');
 assert.equal(reloaded['~legacyEd'][rowKey].ded,'6"');
});
