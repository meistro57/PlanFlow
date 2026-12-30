const assert=require('node:assert/strict');
const test=require('node:test');
require('../steel.js');
require('../cloud.js');
const pdfLib=require('../pdf-lib.min.js');
const pdfjs=require('../pdf.min.js');
pdfjs.GlobalWorkerOptions.workerSrc=require.resolve('../pdf.worker.min.js');
const S=globalThis.SteelReader;
test('explicit columns are not beam callouts',()=>{
 assert.deepEqual(S.sizes('HSS 6 × 6 × 1/4 COLUMN'),[{size:'HSS6X6X1/4',kind:'col'}]);
 assert.deepEqual(S.sizes('W 12 X 26 POST'),[{size:'W12X26',kind:'col'}]);
 assert.equal(S.sizes('W12X26 BEAM')[0].kind,'beam');
 assert.equal(S.sizes('HSS6X6X1/4')[0].kind,'beam');
});
test('architectural scales and invalid denominators',()=>{
 assert.equal(S.scaleOf('SCALE: 1/4″ = 1′-0″').ft,4);
 assert.equal(S.scaleOf('1 1/2" = 1\'-0"').ft,2/3);
 assert.equal(S.scaleOf('0" = 1\''),null);
});
test('CAD page label recognition',()=>{
 assert.equal(S.sheetId('[19] A 19-Layout1'),'A19');
 assert.equal(S.sheetId('Page 2'),null);
 assert.equal(S.sheetNumber([{t:'S2.1',x:850,y:740,h:20},{t:'S3.2',x:550,y:500,h:30}],1000,800),'S2.1');
});
async function fixture(){
 const d=await pdfLib.PDFDocument.create();
 const p=d.addPage([1000,800]); const font=await d.embedFont(pdfLib.StandardFonts.Helvetica);
 const put=(text,x,y,size=12)=>p.drawText(text,{x,y,size,font});
 put('S2.1',850,45,24);put('Project Number:',840,80);put('FRAMING PLAN',100,720,22);
 put('HSS 6 X 6 X 1/4 COLUMN',200,600);put('W12X26',300,400);
 put('SCALE: 1/4" = 1\'-0"',100,100);
 return d.save();
}
test('real PDF read: explicit column and title block, draft reference quantities',async()=>{
 const bytes=await fixture();const doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,verbosity:0}).promise;
 const page=await doc.getPage(1),r=await S.readPage(page,pdfjs.OPS);
 assert.equal(r.no,'S2.1');assert.equal(r.plan,true);assert.equal(r.main.ft,4);
 assert.ok(r.hit.some(h=>h.kind==='col'&&h.size==='HSS6X6X1/4'));
 const result=S.build([{...r,n:1,name:r.no}]);
 assert.equal(result.steel.nav.sheets[0].title,'');
 assert.ok(result.steel.rows.some(r=>r.kind==='col'&&r.q===1));
 await doc.destroy();
});
test('selective PDF markup replacement preserves highlights',async()=>{
 const bytes=await fixture(),to=(n,x,y)=>[x,800-y];
 const marks=[{page:1,kind:'beam',size:'W12X26',text:'W12X26',boxes:[[100,100,150,120]]}];
 const out=await VerifyClouds.write(pdfLib,bytes,{marks,clouds:[],links:[]},to);
 const second=await VerifyClouds.write(pdfLib,out.bytes,{clouds:[{no:1,page:1,box:[200,200,240,240],tag:'1. CHECK',subj:'Verify',text:'Check'}],marks:null,links:null},to);
 const third=await VerifyClouds.write(pdfLib,second.bytes,{clouds:[],marks:null,links:null},to);
 const d=await pdfLib.PDFDocument.load(third.bytes);const ann=d.getPages()[0].node.Annots();
 assert.equal(ann.size(),1);
 assert.equal(ann.lookup(0).lookup(pdfLib.PDFName.of('Subtype')).asString(),'/Highlight');
});
module.exports={fixture};
test('detail-only callouts have zero draft quantity',async()=>{
 const bytes=await fixture();const doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,verbosity:0}).promise;
 const page=await doc.getPage(1),r=await S.readPage(page,pdfjs.OPS);
 r.plan=false;
 const result=S.build([{...r,n:1,name:r.no}]);
 assert.ok(result.steel.rows.length);
 assert.ok(result.steel.rows.every(r=>r.ref&&r.q===0));
 await doc.destroy();
});
// ---- nav / standalone view title detection (issue #1) ----
async function navDoc(specs){const d=await pdfLib.PDFDocument.create();const font=await d.embedFont(pdfLib.StandardFonts.Helvetica);
 const put=(p,t,x,y,s=12,o={})=>p.drawText(t,{x,y,size:s,font,...o});
 for(const s of specs){const p=d.addPage([1000,800]);if(s.rotate)p.setRotation(pdfLib.degrees(s.rotate));s.draw(p,put)}
 const bytes=await d.save(),doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,verbosity:0}).promise,pages=[];
 for(let n=1;n<=doc.numPages;n++){const page=await doc.getPage(n);const r=await S.readPage(page,pdfjs.OPS);pages.push({...r,n,name:specs[n-1].name})}
 await doc.destroy();return S.build(pages)}
const circle=(p,x,y,r)=>p.drawEllipse({x,y,xScale:r,yScale:r,borderColor:pdfLib.rgb(0,0,0),borderWidth:1});
test('standalone numbered view title resolves a detail reference',async()=>{
 const result=await navDoc([
  {name:'S1.0B',draw:(p,put)=>{put(p,'S1.0B',850,45,24);put(p,'3/S2.0',300,400,16);}},
  {name:'S2.0',draw:(p,put)=>{put(p,'S2.0',850,45,24);circle(p,300,520,16);put(p,'3',293,512,16);put(p,'Building Section @ Living Room',340,512,14);put(p,'1/4" = 1\'-0"',300,470,12);}},
 ]);
 const link=result.steel.nav.links.find(l=>l.n==='3'&&l.k==='S2.0');
 assert.ok(link,'link 3/S2.0 exists');assert.equal(link.bad,'');assert.equal(link.to,2);assert.ok(link.at&&link.at.length===4,'has a view box');
 const s2=result.steel.nav.sheets.find(s=>s.s==='S2.0');
 assert.ok(s2.views.some(v=>v.n==='3'&&/Building Section/.test(v.title)),'standalone view 3 recorded');
});
test('paired view title convention still resolves',async()=>{
 const result=await navDoc([
  {name:'S1.0B',draw:(p,put)=>{put(p,'S1.0B',850,45,24);put(p,'4/S2.0',300,400,16);}},
  {name:'S2.0',draw:(p,put)=>{put(p,'S2.0',850,45,24);put(p,'4',600,560,16);put(p,'S2.0',600,520,16);put(p,'Details',660,540,16);}},
 ]);
 const link=result.steel.nav.links.find(l=>l.n==='4'&&l.k==='S2.0');
 assert.ok(link,'link 4/S2.0 exists');assert.equal(link.bad,'');
});
test('missing target sheet is flagged not in set',async()=>{
 const result=await navDoc([
  {name:'S1.0B',draw:(p,put)=>{put(p,'S1.0B',850,45,24);put(p,'3/S9.9',300,400,16);}},
 ]);
 assert.equal(result.steel.nav.links.find(l=>l.n==='3').bad,'sheet');
});
test('ambiguous view number is flagged unresolved',async()=>{
 const result=await navDoc([
  {name:'S1.0B',draw:(p,put)=>{put(p,'S1.0B',850,45,24);put(p,'3/S2.0',300,400,16);}},
  {name:'S2.0',draw:(p,put)=>{put(p,'S2.0',850,45,24);
   circle(p,300,520,16);put(p,'3',293,512,16);put(p,'Building Section A',340,512,14);
   circle(p,300,400,16);put(p,'3',293,392,16);put(p,'Building Section B',340,392,14);}},
 ]);
 assert.equal(result.steel.nav.links.find(l=>l.n==='3'&&l.k==='S2.0').bad,'amb');
});
test('grid bubble without title text is not a view',async()=>{
 const result=await navDoc([
  {name:'S1.0B',draw:(p,put)=>{put(p,'S1.0B',850,45,24);put(p,'5/S2.0',300,400,16);}},
  {name:'S2.0',draw:(p,put)=>{put(p,'S2.0',850,45,24);circle(p,80,60,12);put(p,'5',75,54,12);}},
 ]);
 const s2=result.steel.nav.sheets.find(s=>s.s==='S2.0');
 assert.ok(!s2.views.some(v=>v.n==='5'),'grid bubble is not a view');
 assert.equal(result.steel.nav.links.find(l=>l.n==='5').bad,'view');
});
test('duplicate sheet id is flagged ambiguous',async()=>{
 const result=await navDoc([
  {name:'S1.0B',draw:(p,put)=>{put(p,'S1.0B',850,45,24);put(p,'3/S2.0',300,400,16);}},
  {name:'S2.0',draw:(p,put)=>{put(p,'S2.0',850,45,24);circle(p,300,520,16);put(p,'3',293,512,16);put(p,'Building Section',340,512,14);}},
  {name:'S2.0',draw:(p,put)=>{put(p,'S2.0',850,45,24);}},
 ]);
 assert.equal(result.steel.nav.links.find(l=>l.n==='3'&&l.k==='S2.0').bad,'amb');
});
test('standalone view on a rotated page resolves',async()=>{
 const result=await navDoc([
  {name:'S1.0B',draw:(p,put)=>{put(p,'S1.0B',850,45,24);put(p,'3/S2.0',300,400,16);}},
  {name:'S2.0',rotate:90,draw:(p,put)=>{put(p,'S2.0',850,45,24);circle(p,300,520,16);put(p,'3',293,512,16);put(p,'Building Section @ Living Room',340,512,14);}},
 ]);
 const link=result.steel.nav.links.find(l=>l.n==='3'&&l.k==='S2.0');
 assert.ok(link,'link exists');assert.equal(link.bad,'');assert.equal(link.to,2);
});
// ---- sheet identity, titles, match-line references (issues #3 & #5) ----
test('sheet id preserves case, punctuation and suffix for display',()=>{
 assert.equal(S.sheetId('[19] S1.0b-Layout1'),'S1.0b');
 assert.equal(S.sheetId('S2.0'),'S2.0');
 assert.equal(S.sheetId('s1.0c'),'s1.0c');
 assert.equal(S.sheetId('Page 2'),null);
 assert.equal(S.skey('S1.0b'),'S1.0B');
 assert.equal(S.skey('s1.0c'),'S1.0C');
});
async function matchDoc(){const d=await pdfLib.PDFDocument.create();const font=await d.embedFont(pdfLib.StandardFonts.Helvetica);
 const put=(p,t,x,y,s=12,o={})=>p.drawText(t,{x,y,size:s,font,...o});
 const p1=d.addPage([1000,800]);put(p1,'S1.0a',850,45,24);put(p1,'1 / S1.0b',300,420,14,{rotate:pdfLib.degrees(90)});put(p1,'1 / S1.0c',360,420,14,{rotate:pdfLib.degrees(90)});
 const p2=d.addPage([1000,800]);put(p2,'S1.0b',850,45,24);circle(p2,300,520,14);put(p2,'1',294,512,14);put(p2,'Building Section',330,512,13);
 const p3=d.addPage([1000,800]);put(p3,'S1.0c',850,45,24);circle(p3,300,520,14);put(p3,'1',294,512,14);put(p3,'Wall Section',330,512,13);
 const bytes=await d.save();const doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,verbosity:0}).promise,pages=[];
 for(let n=1;n<=doc.numPages;n++){const page=await doc.getPage(n);const r=await S.readPage(page,pdfjs.OPS);pages.push({...r,n,name:['S1.0a','S1.0b','S1.0c'][n-1]})}
 await doc.destroy();return S.build(pages)}
test('rotated match-line reference resolves full decimal suffix',async()=>{
 const result=await matchDoc();
 const b=result.steel.nav.links.find(l=>l.n==='1'&&l.k==='S1.0B');
 assert.ok(b,'1/S1.0b link exists');assert.equal(b.bad,'');assert.equal(b.to,2);
 const c=result.steel.nav.links.find(l=>l.n==='1'&&l.k==='S1.0C');
 assert.ok(c,'1/S1.0c link exists');assert.equal(c.bad,'');assert.equal(c.to,3);
 assert.ok(!result.steel.nav.links.some(l=>l.k==='S1'),'no truncated S1 reference');
});
test('missing decimal-suffix target is flagged not in set',async()=>{
 const result=await navDoc([
  {name:'S1.0a',draw:(p,put)=>{put(p,'S1.0a',850,45,24);put(p,'2 / S1.0x',300,400,16);}},
  {name:'S1.0b',draw:(p,put)=>{put(p,'S1.0b',850,45,24);}},
 ]);
 const l=result.steel.nav.links.find(x=>x.n==='2');
 assert.ok(l,'link exists');assert.equal(l.bad,'sheet');
});
test('rotated self-referencing view callout resolves to its own sheet',async()=>{
 const d=await pdfLib.PDFDocument.create();const font=await d.embedFont(pdfLib.StandardFonts.Helvetica);
 const p=d.addPage([1000,800]);const put=(t,x,y,s=12,o={})=>p.drawText(t,{x,y,size:s,font,...o});
 put('S1.0b',850,45,24);
 put('1 / S1.0b',120,300,14,{rotate:pdfLib.degrees(90)}); // rotated match-line self reference
 circle(p,200,120,14);put('1',194,112,14);put('Partial Lower Level Plan',230,112,14); // view 1 bottom-left
 const bytes=await d.save();const doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,verbosity:0}).promise;
 const page=await doc.getPage(1);const r=await S.readPage(page,pdfjs.OPS);await doc.destroy();
 const result=S.build([{...r,n:1,name:'S1.0b'}]);
 const link=result.steel.nav.links.find(l=>l.n==='1'&&l.k==='S1.0B');
 assert.ok(link,'self-reference link exists');assert.equal(link.bad,'');assert.equal(link.to,1);assert.ok(link.at,'has destination view box');
});
test('sheet title rejects address and elevation notes',async()=>{
 const result=await navDoc([
  {name:'S3.1',draw:(p,put)=>{put(p,'S3.1',850,45,24);put(p,'Mettawa, IL 60048',810,70,12);put(p,'T/FF SECOND FLR',810,90,12);put(p,'FOUNDATION PLAN',740,120,20);}},
 ]);
 assert.equal(result.steel.nav.sheets[0].title,'FOUNDATION PLAN');
});
test('drawing list on general notes corroborates sheet titles',async()=>{
 const result=await navDoc([
  {name:'G0.1',draw:(p,put)=>{put(p,'G0.1',850,45,24);put(p,'S1.0b FOUNDATION PLAN',120,600,12);put(p,'S1.0c FIRST FLOOR FRAMING PLAN',120,570,12);}},
  {name:'S1.0b',draw:(p,put)=>{put(p,'S1.0b',850,45,24);}},
  {name:'S1.0c',draw:(p,put)=>{put(p,'S1.0c',850,45,24);}},
 ]);
 const sheets=result.steel.nav.sheets;
 assert.equal(sheets.find(s=>s.s==='S1.0b').title,'FOUNDATION PLAN');
 assert.equal(sheets.find(s=>s.s==='S1.0c').title,'FIRST FLOOR FRAMING PLAN');
});
// ---- column symbols, elevations, levels (issue #2) ----
test('signed architectural lengths parse',()=>{
 assert.equal(S.parseLen('3\'-6"'),3.5);
 assert.equal(S.parseLen('3\'-6 1/2"'),3+6.5/12);
 assert.equal(S.parseLen('-3\'-6"'),-3.5);
 assert.equal(S.parseLen('104\'-0 1/2"'),104+0.5/12);
 assert.equal(S.parseLen('3\'-6'),3.5);
 assert.equal(S.parseLen('garbage'),null);
});
test('elevation labels and types parse',()=>{
 const e0=S.elevations('T/FTG 101\'-6"')[0];
 assert.equal(e0.type,'FTG');assert.equal(e0.label,'T/FTG');assert.equal(e0.ft,101.5);
 assert.equal(S.elevations('T/SLAB 104\'-0 1/2"')[0].type,'SLAB');
 assert.equal(S.elevations('FIN FLOOR 105\'-6"')[0].type,'FIN');
 assert.equal(S.elevations('T/STEEL 109\'-0"')[0].type,'STEEL');
 assert.equal(S.elevations('TOP OF FOOTING 100\'-0"')[0].type,'FTG');
 assert.equal(S.elevations('3/S2.0').length,0);
});
async function colPage(draw){const d=await pdfLib.PDFDocument.create();const font=await d.embedFont(pdfLib.StandardFonts.Helvetica);
 const p=d.addPage([1000,800]);const put=(t,x,y,s=12)=>p.drawText(t,{x,y,size:s,font});
 put('S1.0',850,45,24);put('FOUNDATION PLAN',100,720,22);put('SCALE: 1/4" = 1\'-0"',100,100,12);
 draw(p,put);
 const bytes=await d.save();const doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,verbosity:0}).promise;
 const page=await doc.getPage(1);const r=await S.readPage(page,pdfjs.OPS);await doc.destroy();
 return S.build([{...r,n:1,name:'S1.0'}])}
const rect=p=>p.drawRectangle({x:230,y:470,width:30,height:30,borderColor:pdfLib.rgb(0,0,0),borderWidth:1});
test('HSS callout beside a column symbol is classified as a column',async()=>{
 const r=await colPage((p,put)=>{put('HSS6X5X5/16',200,500,16);rect(p);});
 const row=r.steel.rows.find(x=>x.size==='HSS6X5X5/16');
 assert.ok(row,'row exists');assert.equal(row.kind,'col');assert.ok(row.sym,'marked uncertain');
});
test('HSS callout with no symbol stays a beam',async()=>{
 const r=await colPage((p,put)=>{put('HSS6X5X5/16',200,500,16);});
 assert.equal(r.steel.rows.find(x=>x.size==='HSS6X5X5/16').kind,'beam');
});
test('explicit beam wording overrides a column symbol',async()=>{
 const r=await colPage((p,put)=>{put('HSS6X5X5/16 BEAM',200,500,16);rect(p);});
 assert.equal(r.steel.rows.find(x=>x.size==='HSS6X5X5/16').kind,'beam');
});
test('explicit column wording stays a column without a symbol',async()=>{
 const r=await colPage((p,put)=>{put('HSS6X5X5/16 COLUMN',200,500,16);});
 assert.equal(r.steel.rows.find(x=>x.size==='HSS6X5X5/16').kind,'col');
});
test('elevation candidates are extracted from drawing text',async()=>{
 const r=await colPage((p,put)=>{put('T/FTG 101\'-6"',200,600,12);put('T/SLAB 104\'-0 1/2"',200,560,12);});
 const lv=r.levels.filter(l=>l.type);
 assert.ok(lv.some(l=>l.type==='FTG'&&l.ft===101.5),'footing level extracted');
 assert.ok(lv.some(l=>l.type==='SLAB'&&Math.abs(l.ft-104.041666)<1e-6),'slab level extracted');
});
test('draft rows keep occurrence positions and non-zero quantities',async()=>{
 const bytes=await fixture();const doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,verbosity:0}).promise;
 const page=await doc.getPage(1),r=await S.readPage(page,pdfjs.OPS);
 const result=S.build([{...r,n:1,name:r.no}]);
 const col=result.steel.rows.find(x=>x.kind==='col');
 assert.ok(col,'draft column row exists');assert.ok(col.q>=1,'draft quantity is not zeroed');assert.ok(col.at.length>=1,'occurrence position recorded');
 await doc.destroy();
});
// ---- cross-sheet elevation intelligence (issue #6) ----
test('signed elevations parse with explicit plus and EL prefix',()=>{
 assert.equal(S.parseLen('+9\'-10"'),9+10/12);
 assert.equal(S.parseLen('-4\'-11"'),-(4+11/12));
 const a=S.elevations('T/FF SECOND FLR EL +9\'-10"')[0];
 assert.equal(a.type,'FIN');assert.ok(Math.abs(a.ft-(9+10/12))<1e-9);
 const b=S.elevations('T/FF FOUR SEASON ROOM EL -4\'-11"')[0];
 assert.equal(b.type,'FIN');assert.ok(Math.abs(b.ft+(4+11/12))<1e-9);
});
async function elevPage(draw){const d=await pdfLib.PDFDocument.create();const font=await d.embedFont(pdfLib.StandardFonts.Helvetica);
 const p=d.addPage([1000,800]);const put=(t,x,y,s=12)=>p.drawText(t,{x,y,size:s,font});
 put('S3.2',850,45,24);draw(p,put);
 const bytes=await d.save();const doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,verbosity:0}).promise;
 const page=await doc.getPage(1);const r=await S.readPage(page,pdfjs.OPS);await doc.destroy();
 return S.build([{...r,n:1,name:'S3.2'}])}
test('14\'-9" example: column height proposal from two nearby finished-floor levels',async()=>{
 const r=await elevPage((p,put)=>{put('HSS5X5X3/8 COLUMN',200,500,14);put('T/FF SECOND FLR EL +9\'-10"',200,560,12);put('T/FF FOUR SEASON ROOM EL -4\'-11"',200,470,12);});
 const row=r.steel.rows.find(x=>x.size==='HSS5X5X3/8');
 assert.ok(row,'column row exists');assert.equal(row.kind,'col');assert.ok(row.prop,'proposal exists');
 assert.equal(row.prop.conf,'high');assert.equal(row.prop.amb,false);
 assert.ok(Math.abs(row.prop.lower.ft+(4+11/12))<1e-9,'lower is -4\'-11"');
 assert.ok(Math.abs(row.prop.upper.ft-(9+10/12))<1e-9,'upper is +9\'-10"');
 assert.ok(Math.abs(row.prop.diff-14.75)<1e-9,'difference is 14\'-9"');
 assert.equal(row.prop.evidence.length,2,'two distinct evidence levels');
});
test('three nearby levels make an ambiguous proposal',async()=>{
 const r=await elevPage((p,put)=>{put('HSS5X5X3/8 COLUMN',200,500,14);put('T/FF A EL +9\'-10"',200,560,12);put('T/FF B EL -4\'-11"',200,470,12);put('T/FF C EL +2\'-0"',200,520,12);});
 const row=r.steel.rows.find(x=>x.size==='HSS5X5X3/8');
 assert.ok(row.prop,'proposal exists');assert.equal(row.prop.conf,'low');assert.equal(row.prop.amb,true);
});
test('different datums are flagged ambiguous',async()=>{
 const r=await elevPage((p,put)=>{put('HSS5X5X3/8 COLUMN',200,500,14);put('DATUM A T/FF EL +9\'-10"',200,560,12);put('DATUM B T/FF EL -4\'-11"',200,470,12);});
 const row=r.steel.rows.find(x=>x.size==='HSS5X5X3/8');
 assert.ok(row.prop,'proposal exists');assert.equal(row.prop.amb,true);assert.ok(row.prop.datums.includes('A')&&row.prop.datums.includes('B'),'both datums retained');
});
test('multiline elevation label inherits the value on the line below',async()=>{
 const r=await elevPage((p,put)=>{put('T/FF SECOND FLR',200,560,12);put('EL +9\'-10"',200,530,12);});
 const lv=r.levels.filter(l=>l.type);
 assert.ok(lv.some(l=>l.type==='FIN'&&Math.abs(l.ft-(9+10/12))<1e-9),'multiline level extracted');
});
test('extracted levels retain source sheet, page, datum and original text',async()=>{
 const r=await elevPage((p,put)=>{put('DATUM A T/FTG EL 100\'-0"',200,560,12);});
 const l=r.levels.find(l=>l.type==='FTG');
 assert.ok(l,'footing level extracted');assert.equal(l.sheet,'S3.2');assert.equal(l.page,1);assert.equal(l.datum,'A');assert.ok(/100'-0/.test(l.txt),'original text retained');
});
// ---- level manager (issue #7) ----
test('general-note dimensions are not elevations',()=>{
 assert.equal(S.elevations('MINIMUM FOOTING BEARING 4\'-0"').length,0);
 assert.equal(S.elevations('SLAB STRIP WIDTH 15\'-0"').length,0);
 assert.equal(S.elevations('THICKENED SLAB 1\'-0"').length,0);
 assert.equal(S.elevations('T/FTG 101\'-6"').length,1,'real elevation still extracted');
});
test('negative footing elevation keeps its sign',()=>{
 const e=S.elevations('T/FTG -4\'-0"')[0];
 assert.ok(e,'level extracted');assert.equal(e.type,'FTG');assert.equal(e.ft,-4);
 assert.equal(S.elevations('T/STEEL -3\'-6"')[0].ft,-3.5);
});
test('duplicate elevations group with every source occurrence',async()=>{
 const result=await navDoc([
  {name:'S1.0',draw:(p,put)=>{put(p,'S1.0',850,45,24);put(p,'T/FTG 101\'-6"',200,600,12);}},
  {name:'S2.0',draw:(p,put)=>{put(p,'S2.0',850,45,24);put(p,'T/FTG 101\'-6"',200,600,12);}},
 ]);
 const g=result.levelGroups.find(x=>x.type==='FTG');
 assert.ok(g,'group exists');assert.equal(g.n,2,'two occurrences retained');assert.equal(g.sheets.length,2,'two source sheets');
});
test('columns receive stable preliminary marks',async()=>{
 const r=await colPage((p,put)=>{put('HSS6X5X5/16 COLUMN',200,500,16);put('HSS4X4X1/4 COLUMN',200,300,16);});
 const cols=r.steel.rows.filter(x=>x.kind==='col');
 assert.equal(cols.length,2);assert.equal(cols[0].mark,'C1');assert.equal(cols[1].mark,'C2');
});
async function annotated(who){const d=await pdfLib.PDFDocument.load(await fixture()),c=d.context,T=t=>pdfLib.PDFString.of(t);
 const ap=c.register(c.stream('1 0 0 RG 0 0 50 20 re S',{Type:'XObject',Subtype:'Form',BBox:[0,0,50,20]}));
 d.getPage(0).node.addAnnot(c.register(c.obj({Type:'Annot',Subtype:'Square',Rect:[400,300,450,320],F:4,T:T(who),Contents:T('check this'),AP:{N:ap}})));return d.save()}
async function readFirst(bytes){const doc=await pdfjs.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,verbosity:0}).promise;
 const r=await S.readPage(await doc.getPage(1),pdfjs.OPS);await doc.destroy();return S.build([{...r,n:1,name:'S2.1'}])}
test('PDFs with visible annotations open',async()=>{
 const plain=await readFirst(await fixture());
 for(const who of ['Mark','AutoCAD SHX Text'])assert.equal((await readFirst(await annotated(who))).steel.rows.length,plain.steel.rows.length,who);
});
test('a beam and columns of the same size stay on separate rows',async()=>{
 const b=await colPage((p,put)=>{put('W12X26',300,400);put('W12X26 COLUMN',200,600);put('W12X26 COLUMN',600,600)});
 const R=b.steel.rows.filter(r=>r.size==='W12X26'),beam=R.find(r=>r.kind==='beam'),col=R.find(r=>r.kind==='col');
 assert.equal(R.length,2);assert.equal(beam.q,1);assert.equal(col.q,2);assert.ok(col.mark);
});
test('deductions read as feet and inches',()=>{
 for(const [t,f] of [['6"',.5],["0'-6\"",.5],["1'-6\"",1.5],['1 1/2"',.125],['1-1/2"',.125],['1/2"',1/24],['6',.5],["1'",1],['',0],[undefined,0]])assert.ok(Math.abs(S.deduct(t)-f)<1e-9,String(t));
 for(const t of ['abc','5/0"',"'"])assert.equal(S.deduct(t),null,t);
});
test('column span is never zero or negative',()=>{
 assert.equal(S.span(-3.5,14.75,'6"').f,17.75);
 for(const a of [[14.75,-3.5,''],[10,10,''],[0,1,"2'-0\""],[0,10,'abc']]){const s=S.span(...a);assert.equal(s.f,null);assert.ok(s.bad)}
});
test('ignored and edited callouts change the piece count',()=>{
 const row={at:[{},{},{}]};
 assert.equal(S.pieces(row,()=>undefined),3);
 assert.equal(S.pieces(row,i=>[{st:'ignored',q:'5'},{q:'2'},{st:'verified'}][i]),3);
 assert.equal(S.pieces(row,()=>({st:'ignored'})),0);
 assert.equal(S.pieces({ref:1,at:[{}]},()=>undefined),0);
 assert.equal(S.pieces({ref:1,at:[{}]},()=>({q:'4'})),4);
});
test('file fingerprint follows contents',()=>{
 const a=new Uint8Array(5000).fill(7),b=a.slice();assert.equal(S.fingerprint(a),S.fingerprint(b));
 b[2500]=8;assert.notEqual(S.fingerprint(a),S.fingerprint(b));assert.notEqual(S.fingerprint(a),S.fingerprint(a.slice(1)));
});
const fs=require('node:fs');
const WTS=JSON.parse(/<script type="application\/json" id="wts">([\s\S]*?)<\/script>/.exec(fs.readFileSync(require.resolve('../index.html'),'utf8'))[1]);
test('explicit leading and trailing quantities keep source text and provenance',()=>{
 for(const [t,size,q,qt,qf,qp] of [['(4) W16X26','W16X26',4,'(4)','lead-paren','leading'],['2-W12X26','W12X26',2,'2-','lead-dash','leading'],['W12X26 (2)','W12X26',2,'(2)','trail-paren','trailing']]){
  const z=S.sizes(t)[0];assert.equal(z.size,size);assert.equal(z.q,q);assert.equal(z.qt,qt);assert.equal(z.qf,qf);assert.equal(z.qp,qp);
 }
 for(const t of ['W12X26 (TYP)','(2 1/2) W12X26','W12X26 2"','3/W12X26','HSS6X6X1/4','2L4X4X1/4','PIPE 6 STD']){const z=S.sizes(t)[0];assert.equal(z?.q,undefined,t)}
 const typ=S.sizes('W16X26 (TYP)')[0];assert.equal(typ.typ,1);
});
test('angles, tees, pipe and legacy tube designations are recognized',()=>{
 for(const [t,size,kind] of [['L4X4X1/4','L4X4X1/4','beam'],['2L4X4X1/4','2L4X4X1/4','beam'],['WT8X20','WT8X20','beam'],['MT6X6','MT6X6','beam'],['ST12X50','ST12X50','beam'],['PIPE 6 STD','PIPE 6 STD','beam'],['PIPE 3-1/2 XS','PIPE 3-1/2 XS','beam'],['TS6X6X1/4','TS6X6X1/4','beam'],['HSS6.625X.280','HSS6.625X.280','beam'],['C10X20','C10X20','beam'],['HP10X42','HP10X42','beam'],['S12X50','S12X50','beam'],['W14X22','W14X22','beam']]){
  const z=S.sizes(t)[0];assert.ok(z,t);assert.equal(z.size,size,t);assert.equal(z.kind,kind,t);
 }
 const d=S.sizes('2L4X4X1/4')[0];assert.equal(d.parts,2);assert.equal(d.comp,'L4X4X1/4');
});
test('section key normalization matches the shape table without inventing weights',()=>{
 assert.equal(S.sectionKey('HSS6.625X.280'),'HSS6.625X0.280');
 assert.equal(S.sectionKey('HSS 6 X 6 X 1/4'),'HSS6X6X1/4');
 assert.equal(S.sectionKey('TS6X6X1/4'),'HSS6X6X1/4');
 assert.equal(S.sectionKey('PIPE 6 STD'),'PIPE 6 STD');
 assert.ok(WTS['HSS6.625X0.280']>0);assert.equal(WTS[S.sectionKey('HSS6.625X.280')],WTS['HSS6.625X0.280']);
 assert.ok(WTS[S.sectionKey('PIPE 6 STD')]>0);assert.ok(WTS[S.sectionKey('TS6X6X1/4')]>0);
 assert.equal(WTS[S.sectionKey('L4X4X1/4')],undefined);assert.equal(WTS[S.sectionKey('WT8X20')],undefined);
});
test('quantity reconciliation does not multiply repeated callouts and keeps TYP draft',()=>{
 assert.equal(S.pieces({at:[{q:4}]},()=>undefined),4);
 const amb={at:[{q:4},{q:4}]},aq=S.qflags(amb,()=>undefined);
 assert.equal(aq.q,2);assert.equal(aq.amb,true);assert.equal(aq.mult,false);assert.deepEqual(aq.parsed,[4,4]);
 const sameGeo=S.qflags({at:[{q:4,l:[0,0,10,0]},{q:4,l:[0,0,10,0]}]},()=>undefined);
 assert.equal(sameGeo.q,2);assert.equal(sameGeo.amb,true);
 const diffGeo=S.qflags({at:[{q:4,l:[0,0,10,0]},{q:4,l:[0,20,10,20]}]},()=>undefined);
 assert.equal(diffGeo.q,8);assert.equal(diffGeo.amb,false);assert.equal(diffGeo.mult,true);assert.deepEqual(diffGeo.parsed,[4,4]);
 const one=S.qflags({at:[{q:4}]},()=>undefined);assert.equal(one.q,4);assert.equal(one.mult,true);
 const ig=S.qflags({at:[{q:4},{q:4}]},i=>i===0?{st:'ignored'}:undefined);assert.equal(ig.q,4);assert.equal(ig.amb,false);assert.equal(ig.mult,true);
 const typ=S.qflags({at:[{typ:1}]},()=>undefined);assert.equal(typ.q,1);assert.equal(typ.typ,true);
 const built=S.qflags({parts:2,at:[{q:3,parts:2}]},()=>undefined);assert.equal(built.q,3);assert.equal(built.comp,6);
});
const beamLine=(p,x=200,y=350,L=360)=>{const g=12,s=(L-3*g)/4;for(let i=0;i<4;i++)p.drawLine({start:{x:x+i*(s+g),y},end:{x:x+i*(s+g)+s,y},thickness:2,color:pdfLib.rgb(0,0,0)})};
async function beamDoc(draw){const d=await pdfLib.PDFDocument.create();const font=await d.embedFont(pdfLib.StandardFonts.Helvetica);
 const p=d.addPage([1000,800]);const put=(t,x,y,s=12)=>p.drawText(t,{x,y,size:s,font});
 put('S1.0',850,45,24);put('FRAMING PLAN',100,720,22);put('SCALE: 1/4" = 1\'-0"',100,100,12);draw(p,put);
 const bytes=await d.save(),doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,verbosity:0}).promise;
 const page=await doc.getPage(1),r=await S.readPage(page,pdfjs.OPS);await doc.destroy();
 return S.build([{...r,n:1,name:'S1.0'}],{weight:k=>WTS[S.sectionKey(k)]})}
test('(4) W16X26 beside a 20 ft line yields four pieces and 2,080 lb',async()=>{
 const r=await beamDoc((p,put)=>{put('(4) W16X26',260,370,14);beamLine(p)});
 const row=r.steel.rows.find(x=>x.size==='W16X26'&&x.kind==='beam');
 assert.ok(row);assert.equal(row.f,20);const qf=S.qflags(row,()=>undefined);
 assert.equal(qf.q,4);assert.equal(qf.mult,true);assert.equal(WTS['W16X26']*row.f*qf.q,2080);
 const oc=row.at[0];assert.equal(oc.q,4);assert.equal(oc.qt,'(4)');assert.equal(oc.qf,'lead-paren');assert.equal(oc.qp,'leading');assert.equal(oc.t,'(4) W16X26');assert.ok(oc.x>0&&oc.y>0);
 assert.ok(r.steel.audit.some(a=>a.reason==='multiplied-callout'&&a.size==='W16X26'&&a.s==='S1.0'&&a.x===oc.x&&a.y===oc.y));
});
test('leading dash and trailing parenthesized quantities drive measurable rows',async()=>{
 const r=await beamDoc((p,put)=>{put('2-W12X26',260,370,14);put('W16X26 (2)',660,370,14);beamLine(p,200,350);beamLine(p,600,350)});
 for(const [size,qt,qf] of [['W12X26','2-','lead-dash'],['W16X26','(2)','trail-paren']]){
  const row=r.steel.rows.find(x=>x.size===size&&x.kind==='beam');assert.ok(row,size);assert.equal(row.f,20,size);
  const qf0=S.qflags(row,()=>undefined);assert.equal(qf0.q,2,size);assert.equal(qf0.mult,true,size);
  assert.equal(row.at[0].qt,qt);assert.equal(row.at[0].qf,qf);
 }
});
test('TYP note is not a quantity and stays queued for review',async()=>{
 const r=await beamDoc((p,put)=>{put('W16X26 (TYP)',260,370,14);beamLine(p)});
 const row=r.steel.rows.find(x=>x.size==='W16X26');assert.ok(row);const qf=S.qflags(row,()=>undefined);
 assert.equal(qf.q,1);assert.equal(qf.typ,true);assert.equal(row.at[0].q,undefined);
 assert.ok(r.steel.audit.some(a=>a.reason==='typ-note'));
});
test('distinct identical-length explicit callouts sum independently',async()=>{
 const r=await beamDoc((p,put)=>{put('(4) W16X26',260,370,14);put('(4) W16X26',260,320,14);beamLine(p,200,350);beamLine(p,200,300)});
 const row=r.steel.rows.find(x=>x.size==='W16X26');assert.ok(row);assert.equal(row.at.length,2);assert.equal(row.f,20);
 const qf=S.qflags(row,()=>undefined);assert.equal(qf.amb,false);assert.equal(qf.mult,true);assert.equal(qf.q,8);assert.equal(qf.comp,8);
 assert.equal(WTS['W16X26']*row.f*qf.q,4160);
 assert.ok(r.steel.audit.some(a=>a.reason==='multiplied-callout'&&/4 \+ 4/.test(a.detail)));
});
test('repeated callouts without distinct geometry stay ambiguous and are not multiplied',async()=>{
 const r=await beamDoc((p,put)=>{put('(4) W16X26',260,430,14);put('(4) W16X26',260,360,14)});
 const row=r.steel.rows.find(x=>x.size==='W16X26');assert.ok(row);assert.equal(row.at.length,2);
 const qf=S.qflags(row,()=>undefined);assert.equal(qf.amb,true);assert.equal(qf.q,2);assert.equal(qf.comp,2);
 assert.ok(r.steel.audit.some(a=>a.reason==='ambiguous-quantity'));
});
test('duplicate callouts on one beam line are counted once',async()=>{
 const r=await beamDoc((p,put)=>{put('(4) W16X26',240,370,14);put('(4) W16X26',380,370,14);beamLine(p)});
 const row=r.steel.rows.find(x=>x.size==='W16X26');assert.ok(row);assert.equal(row.at.length,1);
 const qf=S.qflags(row,()=>undefined);assert.equal(qf.q,4);assert.equal(WTS['W16X26']*row.f*qf.q,2080);
});
test('unsupported sections keep rows and missing weights are audited',async()=>{
 const r=await beamDoc((p,put)=>{put('L4X4X1/4',200,600,14);put('WT8X20',200,520,14);put('2L4X4X1/4',200,440,14);put('PIPE 6 STD',200,360,14);put('TS6X6X1/4',200,280,14);put('HSS6.625X.280',200,200,14)});
 const by=z=>r.steel.rows.find(x=>x.size===z);
 for(const z of ['L4X4X1/4','WT8X20','2L4X4X1/4','PIPE 6 STD','TS6X6X1/4','HSS6.625X.280'])assert.ok(by(z),z);
 const two=by('2L4X4X1/4');assert.equal(two.parts,2);assert.equal(two.comp,'L4X4X1/4');
 for(const z of ['L4X4X1/4','WT8X20','2L4X4X1/4'])assert.ok(r.steel.audit.some(a=>a.reason==='missing-weight'&&a.size===z),z);
 for(const z of ['PIPE 6 STD','TS6X6X1/4','HSS6.625X.280'])assert.ok(!r.steel.audit.some(a=>a.reason==='missing-weight'&&a.size===z),z);
});
test('suspected unparsed steel text carries source locations in the audit',async()=>{
 const r=await beamDoc((p,put)=>{put('M6X4.4',200,600,14);put('HSS6X6X',200,500,14)});
 for(const [reason,text] of [['unrecognized','M6X4.4'],['partial','HSS6X6X']]){const a=r.steel.audit.find(x=>x.reason===reason&&x.text===text);assert.ok(a,reason);assert.equal(a.s,'S1.0');assert.ok(a.x>0&&a.y>0);assert.ok(a.page===1)}
});
test('audit-only sheet keeps audit visibility without becoming a structural plan',async()=>{
 const r=await beamDoc((p,put)=>{put('M6X4.4',200,400,14)});
 const sh=r.steel.sheets.find(s=>s.s==='S1.0');
 assert.ok(sh);assert.equal(sh.plan,false);assert.equal(sh.audit,true);assert.equal(sh.printed,'S1.0');assert.ok(sh.uid);
 assert.ok(r.steel.audit.some(a=>a.reason==='unrecognized'&&a.s==='S1.0'));
});
test('detail-only sheet with recognized and unrecognized steel adds no takeoff quantity',async()=>{
 const result=await navDoc([
  {name:'S3.1',draw:(p,put)=>{put(p,'S3.1',850,45,24);put(p,`SCALE: 1/4" = 1'-0"`,100,100,12);put(p,'(4) W16X26',260,370,14);put(p,'M6X4.4',700,400,14);beamLine(p)}},
 ]);
 const sh=result.steel.sheets.find(s=>s.s==='S3.1');assert.ok(sh);assert.equal(sh.plan,false);assert.equal(sh.audit,true);
 const row=result.steel.rows.find(r=>r.size==='W16X26');
 if(row)assert.ok(row.ref&&row.q===0,'recognized detail steel stays reference-only with zero quantity');
 assert.ok(result.steel.audit.some(a=>a.reason==='unrecognized'&&a.s==='S3.1'));
});
test('detail sheet recognized steel does not add to a plan sheet of the same size',async()=>{
 const result=await navDoc([
  {name:'S3.1',draw:(p,put)=>{put(p,'S3.1',850,45,24);put(p,`SCALE: 1/4" = 1'-0"`,100,100,12);put(p,'(4) W16X26',260,370,14);put(p,'M6X4.4',700,400,14);beamLine(p)}},
  {name:'S1.0',draw:(p,put)=>{put(p,'S1.0',850,45,24);put(p,'FRAMING PLAN',100,720,22);put(p,`SCALE: 1/4" = 1'-0"`,100,100,12);put(p,'(4) W16X26',260,370,14);beamLine(p)}},
 ]);
 const plans=result.steel.sheets.filter(s=>s.plan).map(s=>s.s);
 assert.deepEqual(plans,['S1.0']);
 const row=result.steel.rows.find(r=>r.size==='W16X26'&&!r.ref);assert.ok(row);
 assert.equal(row.at.length,1);assert.equal(S.qflags(row,()=>undefined).q,4);
 assert.equal(result.steel.rows.filter(r=>r.ref).length,0);
});
test('duplicate printed sheet ids keep identity and mark the target ambiguous',async()=>{
 const result=await navDoc([
  {name:'S1.0',draw:(p,put)=>{put(p,'S1.0',850,45,24);put(p,'1A/S2.0',300,400,16);}},
  {name:'S2.0',draw:(p,put)=>{put(p,'S2.0',850,45,24);circle(p,300,520,16);put(p,'1A',290,512,16);put(p,'Detail A',340,512,14);put(p,'SCALE: 1/4" = 1\'-0"',300,470,12);}},
  {name:'S2.0',draw:(p,put)=>{put(p,'S2.0',850,45,24);put(p,'FOUNDATION PLAN',100,720,22);}},
 ]);
 const ns=result.steel.nav.sheets,dups=ns.filter(s=>s.printed==='S2.0');
 assert.equal(dups.length,2);assert.equal(dups[0].key,dups[1].key);assert.notEqual(dups[0].uid,dups[1].uid);assert.notEqual(dups[0].s,dups[1].s);
 assert.match(dups[0].s,/S2\.0 \(page 2\)/);assert.match(dups[1].s,/S2\.0 \(page 3\)/);
 assert.equal(new Set(ns.map(s=>s.s)).size,ns.length);
 const l=result.steel.nav.links.find(x=>x.n==='1A'&&x.k==='S2.0');
 assert.ok(l);assert.equal(l.bad,'amb');assert.equal(l.to,0);assert.equal(l.at,null);
 assert.deepEqual(l.cands.map(c=>c.page).sort(),[2,3]);
 assert.deepEqual(l.cands.map(c=>c.printed),['S2.0','S2.0']);
});
test('alphanumeric detail references resolve paired and slash single labels',async()=>{
 const result=await navDoc([
  {name:'S1.0',draw:(p,put)=>{put(p,'S1.0',850,45,24);put(p,'1A/S2.0',300,500,16);put(p,'2B',500,430,16);put(p,'S3.1',500,395,16);}},
  {name:'S2.0',draw:(p,put)=>{put(p,'S2.0',850,45,24);circle(p,300,520,16);put(p,'1A',290,512,16);put(p,'Detail A',340,512,14);put(p,'SCALE: 1/4" = 1\'-0"',300,470,12);}},
  {name:'S3.1',draw:(p,put)=>{put(p,'S3.1',850,45,24);circle(p,300,520,16);put(p,'2B',290,512,16);put(p,'Detail B',340,512,14);put(p,'SCALE: 1/4" = 1\'-0"',300,470,12);}},
 ]);
 const a=result.steel.nav.links.find(l=>l.n==='1A'&&l.k==='S2.0');assert.ok(a);assert.equal(a.bad,'');assert.equal(a.to,2);assert.ok(a.at);
 const b=result.steel.nav.links.find(l=>l.n==='2B'&&l.k==='S3.1');assert.ok(b);assert.equal(b.bad,'');assert.equal(b.to,3);assert.ok(b.at);
});
test('split and rotated alphanumeric references resolve',async()=>{
 const result=await navDoc([
  {name:'S1.0',draw:(p,put)=>{put(p,'S1.0',850,45,24);put(p,'1A/',200,430,16);put(p,'S2.0',255,430,16);put(p,'2B',420,430,16);put(p,'/S3.1',475,430,16);put(p,'1A',310,300,16,{rotate:pdfLib.degrees(90)});put(p,'S2.0',310,340,16,{rotate:pdfLib.degrees(90)});put(p,'2B / S3.1',700,300,16,{rotate:pdfLib.degrees(90)});}},
  {name:'S2.0',draw:(p,put)=>{put(p,'S2.0',850,45,24);circle(p,300,520,16);put(p,'1A',290,512,16);put(p,'Detail A',340,512,14);put(p,'SCALE: 1/4" = 1\'-0"',300,470,12);}},
  {name:'S3.1',draw:(p,put)=>{put(p,'S3.1',850,45,24);circle(p,300,520,16);put(p,'2B',290,512,16);put(p,'Detail B',340,512,14);put(p,'SCALE: 1/4" = 1\'-0"',300,470,12);}},
 ]);
 const a=result.steel.nav.links.filter(l=>l.n==='1A'&&l.k==='S2.0');assert.ok(a.length);assert.ok(a.some(l=>l.bad===''&&l.to===2&&l.at));
 const b=result.steel.nav.links.filter(l=>l.n==='2B'&&l.k==='S3.1');assert.ok(b.length);assert.ok(b.some(l=>l.bad===''&&l.to===3));
});
test('duplicate alphanumeric view ids are ambiguous and queued',async()=>{
 const result=await navDoc([
  {name:'S1.0',draw:(p,put)=>{put(p,'S1.0',850,45,24);put(p,'1A/S2.0',300,400,16);}},
  {name:'S2.0',draw:(p,put)=>{put(p,'S2.0',850,45,24);
   circle(p,300,520,16);put(p,'1A',290,512,16);put(p,'Detail A',340,512,14);put(p,'SCALE: 1/4" = 1\'-0"',300,470,12);
   circle(p,650,520,16);put(p,'1A',640,512,16);put(p,'Detail B',690,512,14);put(p,'SCALE: 1/4" = 1\'-0"',650,470,12);}},
 ]);
 const l=result.steel.nav.links.find(x=>x.n==='1A'&&x.k==='S2.0');assert.ok(l);assert.equal(l.bad,'amb');assert.equal(l.to,0);assert.equal(l.cands.filter(c=>c.view==='1A').length,2);
});
test('grid bubbles with alphanumeric labels are not views or confident references',async()=>{
 const result=await navDoc([
  {name:'S1.0',draw:(p,put)=>{put(p,'S1.0',850,45,24);put(p,'2B/S2.0',300,400,16);}},
  {name:'S2.0',draw:(p,put)=>{put(p,'S2.0',850,45,24);circle(p,80,60,12);put(p,'2B',72,54,12);put(p,'GRID',110,54,12);put(p,'GRID LINES',110,30,12);}},
 ]);
 const s2=result.steel.nav.sheets.find(s=>s.printed==='S2.0');assert.ok(!s2.views.some(v=>v.n==='2B'));
 const l=result.steel.nav.links.find(x=>x.n==='2B'&&x.k==='S2.0');assert.ok(l);assert.equal(l.bad,'view');assert.equal(l.to,0);
});
test('missing targets outside the set prefix are still queued',async()=>{
 const result=await navDoc([
  {name:'S1.0',draw:(p,put)=>{put(p,'S1.0',850,45,24);put(p,'2B/Z9.9',300,400,16);put(p,'SEE SHEET Q7.7',300,360,16);}},
 ]);
 for(const k of ['Z9.9','Q7.7']){const l=result.steel.nav.links.find(x=>x.k===k);assert.ok(l,k);assert.equal(l.bad,'sheet');assert.equal(l.to,0)}
});
test('representative takeoff output matches the deterministic golden fixture',async()=>{
 const bytes=await fixture();const doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,verbosity:0}).promise;
 const page=await doc.getPage(1),r=await S.readPage(page,pdfjs.OPS),result=S.build([{...r,n:1,name:r.no}]);
 const summary={sheet:{no:r.no,plan:r.plan,scale:r.main&&r.main.ft,sheet:r.main&&r.main.txt},
  sheets:result.steel.sheets.map(s=>({s:s.s,label:s.label,printed:s.printed,page:s.page,plan:s.plan,audit:s.audit,rep:s.rep,scale:s.scale})),
  rows:result.steel.rows.map(x=>({s:x.s,page:x.page,size:x.size,kind:x.kind,f:x.f,q:x.q,ref:x.ref||0,unk:x.unk||0,mark:x.mark||null,at:x.at.map(a=>({x:a.x,y:a.y,t:a.t||'',q:a.q??null,qt:a.qt??null,qf:a.qf??null,qp:a.qp??null}))})),
  audit:result.steel.audit,
  levels:result.levels.filter(l=>l.type).map(l=>({type:l.type,label:l.label,ft:l.ft,txt:l.txt,datum:l.datum,sheet:l.sheet,page:l.page})),
  links:result.steel.nav.links.map(l=>({page:l.page,s:l.s,n:l.n,k:l.k,bad:l.bad,to:l.to,toS:l.toS}))};
 assert.deepEqual(summary,JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname,'golden','takeoff-summary.json'),'utf8')));
 await doc.destroy();
});
