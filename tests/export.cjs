const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
require('../export.js');
const E=globalThis.PlanExport;
const golden=name=>fs.readFileSync(path.join(__dirname,'golden',name),'utf8');
const TAKEOFF=[['Sheet','Type','Size','Qty','Components','Length','Length (ft)','Lb/ft','Weight (lb)','Qty note','Source'],
 ['=S1.0','Beam','W16X26',4,4,"20'-0\"",20,26,2080,'=HYPERLINK("http://x","click")','\t@SUM(A1:A2) "quoted", line\n第二行 café'],
 ['S2.0','Column','HSS6X6X1/4',1,1,"9'-6\"",9.5,19.02,180.69,'','Callout'],
 ['S3.0','Beam',"-4'-0\"",1,1,'-6"',-0.5,0,0,'','']];
const RECON=[['Sheet','Size','Type','Length','Qty','Components','Status','Reason','Source','Source text','Parsed qty','Qty source','Qty text','X','Y'],
 ['=Sheet','W16X26','beam','20.0000',4,4,'verified','=1+1','measured','\t@SUM(A1) "quoted",\nlabel café',4,'lead-paren/leading','(4)',297.5,425],
 ['S2.0','HSS6X6X1/4','col','',1,1,'open','','footer','-6"',1,'','',-3.25,12]];
const SCHED=[['Mark','Size','Sheet','Qty','Components','Lower','Upper','Span (ft)','Weight (lb)','Status'],
 ['C1','HSS6X6X1/4','=S1.0',2,2,"-4'-0\"","+9'-10\"",13.8333,314.2,'Check: =SUM(1)'],
 ['=C2','W12X26','S2.0',1,1,"101'-6\"","110'-0\"",8.5,0,'=HYPERLINK("x")']];
const AUDIT=[['Sheet','Page','X','Y','Size','Reason','Review status','Text','Detail'],
 ['=S1.0',1,297,425,'M6X4.4','unrecognized','open','=1+1','\t@cmd "q",\n詳細'],
 ['S2.0',2,-3.5,-7,'HSS6X6X','partial','verified',"-4'-0\"",'café']];
const SHOP_MAT=[['Size','Grade','Pieces','Total feet','Total length','Plate sq ft','Longest','Weight (lb)','Incomplete'],
 ['=SUM(A1)','@A992',2,'20.000',"20'-0\"",'', "20'-0\"",'1040.00',''],
 ['PL 1/2"','A36',1,'','','0.500','12"','10.20','=HYPERLINK("x")']];
const SHOP_PARTS=[['Drawing','Assembly','Rev','Page','Row','Part','Qty','Qty assumed','Description','Length','Length (ft)','Grade','Each (lb)','Total (lb)','Part weight text','Total weight text','Flags','Finish','File'],
 ['=B1','@B1','A',1,1,'=P1',2,'yes','=HYPERLINK("x","y") "q", café\nplate','-6"',-0.5,'@A992',10.2,20.4,'=10','@20','missing-weight, check, "q"','=finish','shop.pdf'],
 ['B2','B2','B',2,0,'-P2',1,'','PL 1/2" X 6" X 12"','12"',1,'A36',5,5,'5','5','','','shop.pdf']];
test('spreadsheet formulas are neutralized after leading whitespace and control evasions',()=>{
 for(const bad of ['=1+1','+SUM(A1)','-2+3','@SUM(A1)',' =1+1','\t=1+1','\r\n+1','\u0000=1+1','\u00a0@SUM(1)','\u200b=1+1','\ufeff=1+1','\u000c-CMD']){
  assert.equal(E.formulaLike(bad),true,bad);
  assert.equal(E.safeText(bad),"'"+bad,bad);
 }
 for(const ok of ['plain text','  hello','callout'])assert.equal(E.formulaLike(ok),false,ok);
 for(const ok of ['-4\'-0"','-6"','+12\'-6 1/2"','-3.5',42,-7.25])assert.equal(E.safeText(ok),String(ok),String(ok));
});
test('validated numbers and signed elevations stay numeric while suspicious text is prefixed',()=>{
 for(const v of [42,-3.5,0,1.25])assert.equal(E.safeText(v),String(v));
 for(const v of ['-4\'-0"','+9\'-10"','-6"','-3.5','120.25','3/4"']){assert.equal(E.trusted(v),true,v);assert.equal(E.safeText(v),v,v)}
 assert.equal(E.safeText('-4\'-0"+1'),"'-4'-0\"+1");
 assert.equal(E.safeText(' -4\'-0"'),"' -4'-0\"");
 assert.equal(E.safeText(NaN),'');assert.equal(E.safeText(Infinity),'');
});
test('CSV preserves commas quotes multiline Unicode and optional BOM',()=>{
 const rows=[['a,b','say "hi"','line1\nline2','café 钢材','=evil']];
 assert.equal(E.toCSV(rows,{bom:false}),'"a,b","say ""hi""","line1\nline2","café 钢材","\'=evil"');
 assert.equal(E.toCSV(rows).charCodeAt(0),0xfeff);
 assert.equal(E.toCSV(rows,{bom:false,eol:'\n'}).includes('\r'),false);
});
test('clipboard TSV quotes tab newline and quotes and protects Unicode text',()=>{
 const tsv=E.toTSV([['a\tb','say "hi"','line1\nline2','line1\r\nline2','café=','=x',-4]]);
 assert.equal(tsv,'"a\tb"\t"say ""hi"""\t"line1\nline2"\t"line1\r\nline2"\tcafé=\t\'=x\t-4');
});
test('golden takeoff export matches the deterministic fixture',()=>{
 assert.equal(E.toCSV(TAKEOFF,{bom:false}),golden('takeoff.csv'));
 assert.equal(E.toTSV(TAKEOFF),golden('clipboard.tsv'));
});
test('golden reconciliation, schedule and audit exports match deterministic fixtures',()=>{
 assert.equal(E.toCSV(RECON,{bom:false}),golden('reconciliation.csv'));
 assert.equal(E.toCSV(SCHED,{bom:false}),golden('schedule.csv'));
 assert.equal(E.toCSV(AUDIT,{bom:false}),golden('audit.csv'));
});
test('golden shop material and parts exports match deterministic fixtures',()=>{
 assert.equal(E.toCSV(SHOP_MAT,{bom:false}),golden('shop-material.csv'));
 assert.equal(E.toCSV(SHOP_PARTS,{bom:false}),golden('shop-parts.csv'));
});
