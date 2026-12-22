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
 const put=(p,t,x,y,s=12)=>p.drawText(t,{x,y,size:s,font});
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
