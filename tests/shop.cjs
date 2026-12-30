const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
require('../steel.js');
const SD=(require('../shop.js'),globalThis.ShopDrawing);
const pdfLib=require('../pdf-lib.min.js');
const pdfjs=require('../pdf.min.js');
pdfjs.GlobalWorkerOptions.workerSrc=require.resolve('../pdf.worker.min.js');
const X={mark:58,qty:120,desc:185,len:355,grade:475,wt:585,tot:695};
const B=[50,110,175,345,465,575,685,790];
const HDR=[['mark','Mark'],['qty','Qty'],['desc','Description'],['len','Length'],['grade','Grade'],['wt','Part Weight'],['tot','Total Weight']];
async function shopPdf({sheet='A-101',rev='A',headers=HDR,rows=[],total=null,extra=null,drawLines=true}={}){
 const d=await pdfLib.PDFDocument.create(),p=d.addPage([1000,800]),font=await d.embedFont(pdfLib.StandardFonts.Helvetica);
 const put=(t,x,y,s=10)=>p.drawText(t,{x,y,size:s,font});
 put(sheet,850,45,24);if(rev)put(rev,930,55,12);
 if(drawLines)for(const x of B)p.drawLine({start:{x,y:720},end:{x,y:120},thickness:1,color:pdfLib.rgb(0,0,0)});
 for(const[k,label]of headers)put(label,X[k],670,10);
 let y=640;
 for(const row of rows){for(const[k]of headers){const v=row[k];if(v!=null)put(String(v),X[k],y,10)}y-=28}
 if(total!=null){put('TOTAL',X.desc,Math.max(y,130),10);put(String(total),X.tot,Math.max(y,130),10)}
 if(extra)extra(p,put);
 const bytes=await d.save(),doc=await pdfjs.getDocument({data:bytes,isEvalSupported:false,verbosity:0}).promise,page=await doc.getPage(1),r=await SD.readSheet(page,pdfjs.OPS);await doc.destroy();return r;
}
test('shop length and weight formats parse without inventing values',()=>{
 for(const [t,f] of [['12\'-3 1/2"',12+3.5/12],["12'-0\"",12],['144"',12],['3/4"',.0625],["12.5'",12.5],['12.5"',12.5/12]])assert.ok(Math.abs(SD.feet(t)-f)<1e-9,String(t));
 for(const t of ['','TBD','n/a','—','12f'])assert.equal(SD.feet(t),null,String(t));
});
test('complete synthetic shop drawing parses multiple assemblies and reconciles totals',async()=>{
 const r=await shopPdf({
  sheet:'A-101',rev:'A',
  rows:[
   {mark:'B1',qty:1,desc:'BEAM ASSEMBLY',tot:540.4},
   {mark:'B1-1',qty:2,desc:'PL 1/2" X 6" X 12"',len:'12"',grade:'A992',wt:'10.2',tot:'20.4'},
   {mark:'B1-2',qty:1,desc:'W16X26',len:'20\'-0"',grade:'A992',wt:'520',tot:'520'},
   {mark:'B2',qty:1,desc:'COLUMN ASSEMBLY',tot:324.4},
   {mark:'B2-1',qty:1,desc:'HSS6X6X1/4',len:'10\'-0"',grade:'A500',wt:'304',tot:'304'},
   {mark:'B2-2',qty:1,desc:'PL 3/4" X 8" X 8"',len:'8"',grade:'A36',wt:'20.4',tot:'20.4'},
  ],
  total:864.8,
 });
 assert.equal(r.found,true);assert.equal(r.sheet,'A-101');assert.equal(r.rev,'A');
 assert.equal(r.asm.length,2);assert.deepEqual(r.asm.map(a=>a.mark),['B1','B2']);
 assert.ok(r.asm.every(a=>a.heading));
 assert.equal(r.parts,4);assert.equal(r.missingWt,0);assert.equal(r.weightsComplete,true);
 assert.ok(Math.abs(r.sum-864.8)<1e-9);assert.ok(Math.abs(r.total-864.8)<1e-9);
 assert.equal(r.asm[0].parts.length,2);assert.equal(r.asm[1].parts.length,2);
 assert.deepEqual(r.warn,[]);
 const p=r.asm[0].parts[0];
 assert.equal(p.mark,'B1-1');assert.equal(p.qty,2);assert.equal(p.ft,1);assert.equal(p.each,10.2);assert.equal(p.tot,20.4);
 assert.deepEqual(p.raw,{mark:'B1-1',qty:'2',desc:'PL 1/2" X 6" X 12"',len:'12"',grade:'A992',wt:'10.2',tot:'20.4'});
 assert.equal(p.src.page,1);assert.equal(p.src.row,1);assert.ok(p.src.x>0&&p.src.y>0);
 const M=SD.material(r.asm.flatMap(a=>a.parts));
 const w=M.find(m=>m.size==='W16X26'&&m.grade==='A992');assert.ok(w);assert.equal(w.n,1);assert.equal(w.ft,20);assert.equal(w.lb,520);assert.equal(w.max,20);assert.equal(w.missing,0);
 const pl=M.find(m=>m.plate&&m.size==='PL 1/2"'&&m.grade==='A992');assert.ok(pl);assert.equal(pl.n,2);assert.ok(Math.abs(pl.sf-1)<1e-9);assert.equal(pl.lb,20.4);
 const h=M.find(m=>m.size==='HSS6X6X1/4'&&m.grade==='A500');assert.ok(h);assert.equal(h.ft,10);assert.equal(h.lb,304);
});
test('plain Weight heading is treated as total weight, not multiplied by quantity',async()=>{
 const r=await shopPdf({headers:[['mark','Mark'],['qty','Qty'],['desc','Description'],['len','Length'],['grade','Grade'],['tot','Weight']],rows:[
  {mark:'P1',qty:2,desc:'W8X15',len:'6\'-0"',grade:'A992',tot:'90'},
  {mark:'P2',qty:2,desc:'W10X12',len:'9\'-6"',grade:'A992',tot:'228 lb'},
 ]});
 assert.equal(r.found,true);const ps=r.asm.flatMap(a=>a.parts);assert.equal(ps.length,2);
 assert.equal(ps[0].tot,90);assert.equal(ps[0].each,45);assert.equal(ps[0].ft,6);
 assert.equal(ps[1].tot,228);assert.equal(ps[1].each,114);assert.equal(ps[1].ft,9.5);
 assert.equal(r.weightsComplete,true);
});
test('incomplete parts stay parts, preserve source values and surface review findings',async()=>{
 const r=await shopPdf({sheet:'S-200',rev:'B',rows:[
  {mark:'X0',qty:1,desc:'PL 1/4" X 2" X 4"',grade:'A36'},
  {mark:'A1',qty:1,desc:'BEAM ASSEMBLY',tot:300},
  {mark:'A1-1',qty:1,desc:'W16X26',len:'10\'-0"',grade:'A992',wt:'260',tot:'260'},
  {mark:'A1-2',qty:2,desc:'PL 3/8" X 4" X 8"',grade:'A36',wt:'',tot:''},
  {mark:'A2',qty:1,desc:'COLUMN ASSEMBLY',tot:500},
  {mark:'A2-1',qty:1,desc:'HSS6X6X1/4',len:'10\'-0"',grade:'A500',wt:'304',tot:'304'},
  {mark:'A2-2',qty:1,desc:'ASSEMBLY PLATE',len:'6"',grade:'A36',wt:'4.5',tot:'4.5'},
  {mark:'A2-3',qty:2,desc:'L4X4X1/4',len:'12\'-3 1/2"',grade:'A36',wt:'1,234.50 lb',tot:''},
  {mark:'A2-4',qty:'',desc:'PL 1/4" X 3" X 6"',len:'6"',grade:'A36',wt:'5',tot:'5'},
  {mark:'A2-5',qty:1,desc:'W12X26',len:'12f',grade:'A992',wt:'about 5',tot:'about 5'},
  {mark:'A2-6',qty:2,desc:'W14X22',len:'8\'-0"',grade:'A992',wt:'10',tot:'25'},
  {mark:'A2-7',qty:1,desc:'W10X12',len:'8\'-0"',grade:'A992',wt:'-5',tot:'-5'},
  {mark:'A2-8',qty:1,desc:'W8X10',len:'8\'-0"',grade:'A992',wt:'0',tot:'0'},
  {mark:'A2-9',qty:1,desc:'W6X12',len:'6\'-0"',grade:'A992',wt:'12',tot:'12'},
  {mark:'A2-9',qty:1,desc:'W6X12',len:'6\'-0"',grade:'A992',wt:'12',tot:'12'},
  {mark:'A3',qty:1,desc:'MISC ASSEMBLY',tot:100},
  {mark:'A3-1',qty:1,desc:'W6X9',len:'5\'-0"',grade:'A992',wt:'20',tot:'20'},
 ],total:5000});
 assert.equal(r.found,true);assert.equal(r.sheet,'S-200');assert.equal(r.rev,'B');
 assert.equal(r.weightsComplete,false);assert.ok(r.missingWt>0);assert.ok(r.missingLen>0);assert.ok(r.missingQty>0);
 assert.ok(r.duplicates.some(g=>g.length===2&&g.every(m=>m==='A2-9')));
 assert.deepEqual(r.asm.map(a=>a.mark),['','A1','A2','A3']);
 assert.equal(r.asm[0].heading,false);assert.equal(r.asm[0].parts[0].mark,'X0');
 const A1=r.asm.find(a=>a.mark==='A1'),A2=r.asm.find(a=>a.mark==='A2');
 assert.ok(A1.heading&&A2.heading);
 assert.ok(A1.parts.some(p=>p.mark==='A1-2'),'incomplete row remains a part under its assembly');
 const p12=A1.parts.find(p=>p.mark==='A1-2');
 assert.equal(p12.tot,null);assert.ok(p12.flags.includes('missing-weight'));assert.ok(p12.flags.includes('missing-length'));assert.equal(p12.raw.wt,'');
 assert.ok(A2.parts.some(p=>p.mark==='A2-2'&&p.desc==='ASSEMBLY PLATE'),'assembly plate is a part, not a heading');
 const p23=A2.parts.find(p=>p.mark==='A2-3');
 assert.ok(Math.abs(p23.ft-(12+3.5/12))<1e-9);assert.equal(p23.each,1234.5);assert.equal(p23.tot,2469);assert.equal(p23.raw.wt,'1,234.50 lb');
 assert.equal(p23.src.page,1);assert.ok(p23.src.row>=0&&p23.src.x>0&&p23.src.y>0);
 const p24=A2.parts.find(p=>p.mark==='A2-4');assert.equal(p24.qty,1);assert.equal(p24.qtyAssumed,true);assert.ok(p24.flags.includes('missing-quantity'));
 const p25=A2.parts.find(p=>p.mark==='A2-5');assert.equal(p25.tot,null);assert.ok(p25.flags.includes('unreadable-length'));assert.ok(p25.flags.includes('unreadable-weight'));
 const p26=A2.parts.find(p=>p.mark==='A2-6');assert.equal(p26.tot,25);assert.equal(p26.each,10);assert.ok(p26.flags.includes('weight-conflict'));
 const p27=A2.parts.find(p=>p.mark==='A2-7');assert.equal(p27.tot,null);assert.ok(p27.flags.includes('invalid-weight'));
 const p28=A2.parts.find(p=>p.mark==='A2-8');assert.equal(p28.tot,0);assert.ok(p28.flags.includes('zero-weight'));
 const dups=A2.parts.filter(p=>p.mark==='A2-9');assert.equal(dups.length,2);assert.equal(dups[1].duplicate,true);assert.equal(dups[1].dupOf,dups[0]);
 const W=r.warn.join(' | ');
 for(const rx of [/No weight on/,/Unreadable weight on/,/Invalid or negative weight on/,/Zero weight on/,/No length on/,/Unreadable length on/,/No quantity on/,/Weight conflict on/,/Duplicate part rows retained/,/Assembly A3 parts add to 20\.00 lb, but the drawing says 100\.00 lb/,/missing weight.*could not be reconciled/])assert.match(W,rx);
 assert.equal(r.warn.some(w=>/Parts add to/.test(w)),false,'incomplete totals are not reported as confirmed subtraction');
});
test('signed inch lengths stay negative and negative member lengths are flagged',async()=>{
 assert.equal(SD.feet('-6"'),-0.5);
 assert.ok(Math.abs(SD.feet('-6 1/2"')+6.5/12)<1e-9);
 assert.ok(Math.abs(SD.feet('-3/4"')+0.75/12)<1e-9);
 assert.equal(SD.feet("-12'-6\""),-12.5);
 const r=await shopPdf({rows:[
  {mark:'N1',qty:1,desc:'W16X26',len:'-6"',grade:'A992',wt:'10',tot:'10'},
  {mark:'N2',qty:1,desc:'W12X26',len:"-12'-6\"",grade:'A992',wt:'10',tot:'10'},
 ]});
 const ps=r.asm.flatMap(a=>a.parts);assert.equal(ps.length,2);
 for(const p of ps){assert.equal(p.ft,null);assert.ok(p.flags.includes('invalid-length'),p.mark)}
 assert.match(r.warn.join(' | '),/Invalid length on N1, N2\./);
 assert.equal(SD.material(ps).every(m=>m.missingLen>0),true);
});
test('zero, conflicting and assumed-quantity weights are not complete estimates',async()=>{
 const cases=[
  {flag:'zero-weight',name:'zero weight',row:{mark:'Z1',qty:1,desc:'W16X26',len:"10'-0\"",grade:'A992',wt:'0',tot:'0'}},
  {flag:'weight-conflict',name:'conflicting weight',row:{mark:'C1',qty:2,desc:'W16X26',len:"10'-0\"",grade:'A992',wt:'10',tot:'25'}},
  {flag:'missing-quantity',name:'assumed quantity',row:{mark:'Q1',qty:'',desc:'W16X26',len:"10'-0\"",grade:'A992',wt:'10',tot:''}},
 ];
 for(const c of cases){
  const r=await shopPdf({rows:[c.row]}),p=r.asm[0].parts[0];
  assert.ok(p.flags.includes(c.flag),c.name);
  assert.equal(r.weightsComplete,false,c.name);
  assert.ok(r.incompleteWt>=1,c.name);
  const m=SD.material([p]);assert.equal(m[0].missing,1,c.name);assert.equal(m[0].lb,0,c.name);
 }
 const conflict=await shopPdf({rows:[cases[1].row]});
 assert.equal(conflict.sum,25);assert.equal(conflict.weightsComplete,false);
 const derived=await shopPdf({rows:[{mark:'K1',qty:2,desc:'W16X26',len:"10'-0\"",grade:'A992',wt:'10',tot:''}]});
 assert.equal(derived.asm[0].parts[0].tot,20);assert.equal(derived.weightsComplete,true);
});
test('material summary exposes incomplete weight and length groups',()=>{
 const M=SD.material([
  {desc:'W16X26',grade:'A992',qty:2,ft:20,tot:1040},
  {desc:'W16X26',grade:'A992',qty:1,ft:20,tot:null},
  {desc:'PL 1/2" X 6" X 12"',grade:'A36',qty:2,ft:null,sf:null,tot:10},
  {desc:'PL 1/2" X 6" X 12"',grade:'A992',qty:1,ft:null,tot:5},
 ]);
 const a=M.find(m=>m.size==='W16X26'&&m.grade==='A992');assert.ok(a);assert.equal(a.n,3);assert.equal(a.ft,60);assert.equal(a.lb,1040);assert.equal(a.max,20);assert.equal(a.missing,1);assert.equal(a.parts,2);
 const b=M.find(m=>m.plate&&m.grade==='A36');assert.ok(b);assert.equal(b.n,2);assert.ok(b.sf>0);assert.equal(b.lb,10);assert.equal(b.missing,0);
 const c=M.find(m=>m.plate&&m.grade==='A992');assert.ok(c);assert.equal(c.n,1);
});
test('a layout without a recognized parts table reports the limitation',async()=>{
 const r=await shopPdf({headers:[],rows:[],drawLines:false,extra:(p,put)=>{put('SHOP DRAWING',100,500,20);put('SOME NOTES',100,460,12)}});
 assert.equal(r.found,false);assert.equal(r.parts,0);assert.ok(r.warn.some(w=>/No parts table found/.test(w)));
});
test('representative shop drawing output matches the deterministic golden fixture',async()=>{
 const r=await shopPdf({sheet:'A-101',rev:'A',rows:[
  {mark:'B1',qty:1,desc:'BEAM ASSEMBLY',tot:540.4},
  {mark:'B1-1',qty:2,desc:'PL 1/2" X 6" X 12"',len:'12"',grade:'A992',wt:'10.2',tot:'20.4'},
  {mark:'B1-2',qty:1,desc:'W16X26',len:"20'-0\"",grade:'A992',wt:'520',tot:'520'},
  {mark:'B2',qty:1,desc:'COLUMN ASSEMBLY',tot:324.4},
  {mark:'B2-1',qty:1,desc:'HSS6X6X1/4',len:"10'-0\"",grade:'A500',wt:'304',tot:'304'},
  {mark:'B2-2',qty:1,desc:'PL 3/4" X 8" X 8"',len:'8"',grade:'A36',wt:'20.4',tot:'20.4'},
 ],total:864.8});
 const summary={sheet:r.sheet,rev:r.rev,parts:r.parts,sum:r.sum,total:r.total,weightsComplete:r.weightsComplete,incompleteWt:r.incompleteWt,warn:r.warn,
  assemblies:r.asm.map(a=>({mark:a.mark,qty:a.qty,desc:a.desc,total:a.total,flags:a.flags,parts:a.parts.map(p=>({mark:p.mark,qty:p.qty,desc:p.desc,len:p.len,ft:p.ft,grade:p.grade,each:p.each,tot:p.tot,flags:p.flags}))})),
  material:SD.material(r.asm.flatMap(a=>a.parts)).map(m=>({size:m.size,plate:m.plate,grade:m.grade,n:m.n,ft:m.ft,sf:m.sf,lb:m.lb,max:m.max,missing:m.missing,missingLen:m.missingLen}))};
 assert.deepEqual(summary,JSON.parse(fs.readFileSync(path.join(__dirname,'golden','shop-summary.json'),'utf8')));
});
