const pdfLib=require('../pdf-lib.min.js');
const PDFLib=pdfLib;
const W=1000,H=800,VERSION='0.6.0';
const MANIFEST_SCHEMA='planflow.accuracy-lab.manifest';
const FIXED_DATE=new Date(0);
const CATALOG={
 'W12X26':{lbPerFt:26},
 'W14X22':{lbPerFt:22},
 'W16X26':{lbPerFt:26},
 'W18X35':{lbPerFt:35},
 'W24X55':{lbPerFt:55},
 'HSS4X4X1/4':{lbPerFt:12.21},
 'HSS6X6X1/4':{lbPerFt:19.02},
 'L4X4X1/4':{lbPerFt:null},
 '2L4X4X1/4':{lbPerFt:null}
};
const DEFAULT_FIXTURES=[
 {id:'clean-01',tier:'clean',seed:61001},
 {id:'clean-02',tier:'clean',seed:61002},
 {id:'realistic-01',tier:'realistic',seed:62001},
 {id:'realistic-02',tier:'realistic',seed:62002},
 {id:'adversarial-01',tier:'adversarial',seed:63001},
 {id:'adversarial-02',tier:'adversarial',seed:63002}
];
const DEFAULT_SEEDS=Object.fromEntries(DEFAULT_FIXTURES.map(f=>[f.id,f.seed]));
function hashSeed(seed){let h=2166136261;for(const c of String(seed)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
function mulberry32(seed){let a=hashSeed(seed);return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function rngFor(seed){const r=mulberry32(seed);return{next:r,int:(lo,hi)=>Math.floor(r()*(hi-lo+1))+lo,pick:a=>a[Math.floor(r()*a.length)],chance:p=>r()<p}}
const round2=n=>Math.round(n*100)/100;
const round4=n=>Math.round(n*10000)/10000;
const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
function formatFeet(ft){const neg=ft<0;const a=Math.abs(ft),f=Math.floor(a+1e-9),inch=Math.round((a-f)*12);return`${neg?'-':''}${f}'-${inch}"`}
function textLocation(manifest,font,page,text,x,y,size){const w=font.widthOfTextAtSize(text,size);return{x:round2(x+w/2),y:round2(H-(y+size*.35))}}
function normalizeSection(s){return clean(s).toUpperCase().replace(/[×]/g,'X').replace(/\s*X\s*/g,'X').replace(/\b(2L|HSS|TS|WT|MT|ST|MC|HP|W|C|S|L)\s+(?=[\d.])/g,'$1')}
function reviewReasons(extra){return extra||[]}
class Builder{
 constructor(doc,font,manifest,rng,project){this.doc=doc;this.font=font;this.manifest=manifest;this.rng=rng;this.project=project;this.page=null;this.counters={callout:0,level:0,ref:0,member:0,group:0,cond:0,abstain:0,geometry:0}}
 addPage({printedId,title,scaleFt,scaleText,role='plan'}){
  const p=this.doc.addPage([W,H]);this.page={page:this.manifest.truth.sheets.length+1,p,printedId,title,scaleFt,scaleText:scaleText||`1/4" = 1'-0"`,role,views:[]};
  const idText=printedId;const font=this.font;
  const idWidth=font.widthOfTextAtSize(idText,24);const idX=850,idY=45;
  p.drawText(idText,{x:idX,y:idY,size:24,font});
  const idLoc=textLocation(this.manifest,font,this.page,idText,idX,idY,24);
  const titleWidth=font.widthOfTextAtSize(title,16);const titleX=idLoc.x-titleWidth/2,titleY=80;
  p.drawText(title,{x:titleX,y:titleY,size:16,font});
  const scaleLabel=`SCALE: ${this.page.scaleText}`;
  p.drawText(scaleLabel,{x:100,y:100,size:12,font});
  if(role==='plan')p.drawText(title,{x:100,y:720,size:20,font});
  this.manifest.visible.sheets.push({page:this.page.page,printedId,title,scaleLabel:this.page.scaleText,role});
  this.manifest.truth.sheets.push({page:this.page.page,printedId,title,scaleFt,role,duplicateGroup:null,views:this.page.views});
  return this.page;
 }
 put(text,x,y,size=12,opts={}){this.page.p.drawText(text,{x,y,size,font:this.font,...opts});return{text,x,y,size,location:textLocation(this.manifest,this.font,this.page,text,x,y,size)}}
 callout(text,x,y,{section,kind='beam',quantity=1,size=14,opts={},geometry=null}={}){
  const item=this.put(text,x,y,size,opts);const id='cal|'+this.page.page+'|'+(++this.counters.callout);
  this.manifest.visible.callouts.push({id,page:this.page.page,text,kind,section:section?normalizeSection(section):null,quantity,location:item.location,geometry:geometry||null});
  return{...item,id}
 }
 beamLine({x,lineY,lengthFt,segments=4,gap=12,thickness=2}){
  const spanPt=lengthFt*72/this.page.scaleFt,segLen=(spanPt-(segments-1)*gap)/segments;
  for(let i=0;i<segments;i++)this.page.p.drawLine({start:{x:x+i*(segLen+gap),y:lineY},end:{x:x+i*(segLen+gap)+segLen,y:lineY},thickness,color:PDFLib.rgb(0,0,0)});
  const id='geo|'+this.page.page+'|'+(++this.counters.geometry);
  const geom={id,page:this.page.page,x1:round2(x),y1:round2(H-lineY),x2:round2(x+spanPt),y2:round2(H-lineY),lengthPt:round2(spanPt),lengthFt};
  this.manifest.visible.geometry.push(geom);
  return geom;
 }
 beamCalloutOnLine(geom,text,{ratio=.5,offsetY=20,section,kind='beam',quantity=1,size=14,opts={}}={}){
  const w=this.font.widthOfTextAtSize(text,size);const cx=geom.x1+(geom.x2-geom.x1)*ratio;const x=cx-w/2;const y=(H-geom.y1)+offsetY;
  return this.callout(text,x,y,{section,kind,quantity,size,opts,geometry:{line:[geom.x1,geom.y1,geom.x2,geom.y2],geometryId:geom.id}});
 }
 column(text,{x,y,section='HSS6X6X1/4',size=14,opts={}}={}){
  const sec=section;const item=this.callout(text,x,y,{section:sec,kind:'col',quantity:1,size,opts});
  return item;
 }
 level({type='FTG',label,datum='',ft,x,y,text,size=12}){
  const lab=label||({FTG:'T/FTG',SLAB:'T/SLAB',STEEL:'T/STEEL',FIN:'FIN FLOOR',SUB:'T/SUB'}[type]||type);
  const txt=text||`${datum?`DATUM ${datum} `:''}${lab} ${formatFeet(ft)}`;
  const item=this.put(txt,x,y,size);const id='lv|'+this.page.page+'|'+(++this.counters.level);
  this.manifest.visible.levels.push({id,page:this.page.page,text:txt,type,label:lab,ft,datum,location:item.location});
  this.manifest.truth.levels.push({id,page:this.page.page,type,label:lab,ft,datum,location:item.location,text:txt});
  return{...item,id}
 }
 ref({text,x,y,size=14,rotate=null,split=null,view,targetSheet,status='resolved',bad='',targetPage=null,construction='single'}){
  const id='ref|'+this.page.page+'|'+(++this.counters.ref);let loc;
  if(split){
   const wv=this.font.widthOfTextAtSize(split.view,size),ws=this.font.widthOfTextAsSize?0:this.font.widthOfTextAtSize('/',size),wt=this.font.widthOfTextAtSize(split.targetSheet,size);
   this.page.p.drawText(split.view,{x,y,size,font:this.font});this.page.p.drawText('/',{x:x+wv+2,y,size,font:this.font});this.page.p.drawText(split.targetSheet,{x:x+wv+ws+6,y,size,font:this.font});
   const fullW=wv+ws+6+wt;loc={x:round2(x+fullW/2),y:round2(H-(y+size*.35))};
  }else{
   const item=this.put(text,x,y,size,rotate?{rotate:PDFLib.degrees(rotate)}:{});loc=item.location;
   if(rotate)loc={x:round2(x),y:round2(H-y)};
  }
  this.manifest.visible.references.push({id,page:this.page.page,text:text||`${view} / ${targetSheet}`,view,targetSheet,status,bad,targetPage,location:loc,construction});
  if(status==='resolved')this.manifest.truth.references.push({id,page:this.page.page,view,targetSheet,status:'resolved',bad:'',targetPage,text:text||`${view} / ${targetSheet}`,location:loc});
  else this.manifest.truth.references.push({id,page:this.page.page,view,targetSheet,status,bad,targetPage:null,text:text||`${view} / ${targetSheet}`,location:loc});
  return{id,location:loc}
 }
 standaloneView({n,title,x,y,r=16,size=14,titleSize=14}){
  const p=this.page.p;p.drawEllipse({x,y,xScale:r,yScale:r,borderColor:PDFLib.rgb(0,0,0),borderWidth:1});
  const nw=this.font.widthOfTextAtSize(n,size),nh=size;const nx=x-nw/2,ny=y-nh*.35;
  p.drawText(n,{x:nx,y:ny,size,font:this.font});p.drawText(title,{x:x+34,y:ny,size:titleSize,font:this.font});
  const v={n,title,location:{x:round2(x),y:round2(H-y)}};this.page.views.push(v);return v;
 }
 note(text,x,y,size=10){const item=this.put(text,x,y,size);this.manifest.visible.notes.push({text,page:this.page.page,location:item.location});return item}
 gridBubble(n,x,y,r=12){const p=this.page.p;p.drawEllipse({x,y,xScale:r,yScale:r,borderColor:PDFLib.rgb(0,0,0),borderWidth:1});const s=String(n),w=this.font.widthOfTextAtSize(s,12);p.drawText(s,{x:x-w/2,y:y-4,size:12,font:this.font});return{n,value:s}}
 member({page,kind='beam',section,quantity=1,location,geometryLine=null,measurable=false,lengthFt=null,acceptableSections=null,acceptableLengths=null,lbPerFt=null,expectedWeightLb=null,reviewRequired=false,reviewReasons=[],visibleCalloutIds=[],notes=null}){
  const id='mem|'+page+'|'+(++this.counters.member);
  const sec=normalizeSection(section);const cat=CATALOG[sec]||{lbPerFt:null};
  const lb=lbPerFt!==null?lbPerFt:cat.lbPerFt;
  const ew=expectedWeightLb!==null?expectedWeightLb:(lb!=null&&lengthFt!=null&&measurable?round4(lb*lengthFt*quantity):null);
  this.manifest.truth.members.push({id,page,kind,section:sec,acceptableSections:(acceptableSections||[sec]).map(normalizeSection),quantity,lengthFt,measurable,acceptableLengths:acceptableLengths||(lengthFt!=null?[lengthFt]:[]),lbPerFt:lb,expectedWeightLb:ew,location:{x:round2(location.x),y:round2(location.y)},geometryLine,reviewRequired,reviewReasons:reviewReasons.slice(),visibleCalloutIds:visibleCalloutIds.slice(),...(notes?{notes}:{})});
  return id;
 }
 group({page,kind='beam',section,acceptableSections=null,quantity=null,reason,location,lengthFt=null,measurable=false,lbPerFt=null,expectedWeightLb=null,reviewRequired=true,reviewReasons=[],visibleCalloutIds=[],notes=null}){
  const id='grp|'+page+'|'+(++this.counters.group);
  const sec=section?normalizeSection(section):null;const cat=sec?(CATALOG[sec]||{lbPerFt:null}):{lbPerFt:null};
  const lb=lbPerFt!==null?lbPerFt:cat.lbPerFt;
  const ew=expectedWeightLb!==null?expectedWeightLb:(lb!=null&&lengthFt!=null&&measurable&&quantity!=null?round4(lb*lengthFt*quantity):null);
  this.manifest.truth.quantityGroups.push({id,page,kind,section:sec,acceptableSections:(acceptableSections||(sec?[sec]:[])).map(normalizeSection),quantity,lengthFt,measurable,lbPerFt:lb,expectedWeightLb:ew,reason,location:{x:round2(location.x),y:round2(location.y)},reviewRequired,reviewReasons:reviewReasons.slice(),visibleCalloutIds:visibleCalloutIds.slice(),...(notes?{notes}:{})});
  return id;
 }
 review(kind,page,{anchor=null,ref=null,entityId=null,description=''}={}){
  const id='rev|'+page+'|'+(++this.counters.cond);this.manifest.truth.reviewConditions.push({id,page,kind,anchor:anchor?{x:round2(anchor.x),y:round2(anchor.y)}:null,ref,entityId,description});return id;
 }
 abstain(kind,page,{location=null,value=null,reason='',description=''}={}){
  const id='abs|'+page+'|'+(++this.counters.abstain);this.manifest.truth.abstentions.push({id,page,kind,location:location?{x:round2(location.x),y:round2(location.y)}:null,value,reason,description});return id;
 }
}
function manifestBase(spec,project){
 return{schema:MANIFEST_SCHEMA,version:VERSION,fixtureId:spec.id,tier:spec.tier,seed:spec.seed,project,page:{width:W,height:H},visible:{sheets:[],callouts:[],geometry:[],levels:[],references:[],notes:[]},truth:{sheets:[],members:[],quantityGroups:[],levels:[],references:[],reviewConditions:[],abstentions:[]},scoring:{locationTolerancePt:72,lengthToleranceFt:.02,elevationToleranceFt:.02,weightToleranceLb:1,reviewRadiusPt:120,abstentionRadiusPt:80,evidenceRadiusPt:32,geometryTolerancePt:8,locationClaimTolerancePt:2}}
}
function addBeamMember(b,{page,section,lengthFt,x,lineY,text},rng){
 const line=b.beamLine({x,lineY,lengthFt});
 const cal=b.beamCalloutOnLine(line,text||section,{section,kind:'beam'});
 const mid=b.member({page,kind:'beam',section,location:cal.location,geometryLine:{line:[line.x1,line.y1,line.x2,line.y2]},measurable:true,lengthFt,visibleCalloutIds:[cal.id]});
 return{line,cal,id:mid};
}
async function cleanFixture(spec,doc,font,project){
 const rng=rngFor(spec.seed),manifest=manifestBase(spec,project),b=new Builder(doc,font,manifest,rng,project);
 const beamSpecs=[rng.pick(['W16X26','W18X35']),rng.pick(['W18X35','W12X26']),rng.pick(['W16X26','W12X26'])];
 const lens=[rng.pick([16,18,20]),rng.pick([18,20,22]),rng.pick([14,16,18])];
 b.addPage({printedId:'S1.0',title:'FIRST FLOOR FRAMING PLAN',scaleFt:4,scaleText:'1/4" = 1\'-0"',role:'plan'});
 addBeamMember(b,{page:1,section:beamSpecs[0],lengthFt:lens[0],x:170,lineY:560},rng);
 addBeamMember(b,{page:1,section:beamSpecs[1],lengthFt:lens[1],x:180,lineY:440},rng);
 const cols=[
  {section:'HSS6X6X1/4',x:620,y:520},
  {section:'HSS4X4X1/4',x:620,y:370}
 ];
 for(const c of cols){
  const cal=b.column(`${c.section} COLUMN`,{x:c.x,y:c.y,section:c.section});
  b.member({page:1,kind:'col',section:c.section,quantity:1,location:cal.location,measurable:false,lengthFt:null,reviewRequired:true,reviewReasons:['column-height-unassigned'],visibleCalloutIds:[cal.id]});
  b.review('column-height-unassigned',1,{anchor:cal.location,description:`Column ${c.section} needs confirmed levels or height`});
 }
 b.level({type:'FTG',ft:100,x:750,y:610});
 b.level({type:'SLAB',ft:114,x:750,y:480});
 const ref1=b.ref({text:'1 / S2.0',x:650,y:700,view:'1',targetSheet:'S2.0',status:'resolved',targetPage:2});
 const note=b.note("MINIMUM FOOTING BEARING 4'-0\"",90,150,10);
 b.abstain('elevation',1,{location:note.location,reason:'general-note-dimension',description:'General-note bearing dimension must not become an elevation'});
 b.gridBubble(5,80,60);
 b.abstain('view',1,{value:'5',reason:'grid-bubble-without-title',description:'Grid bubble has no view title and must not become a view'});
 b.addPage({printedId:'S2.0',title:'ROOF FRAMING PLAN',scaleFt:4,scaleText:'1/4" = 1\'-0"',role:'plan'});
 addBeamMember(b,{page:2,section:beamSpecs[2],lengthFt:lens[2],x:180,lineY:540},rng);
 const col2=b.column('HSS6X6X1/4 COLUMN',{x:620,y:320,section:'HSS6X6X1/4'});
 b.member({page:2,kind:'col',section:'HSS6X6X1/4',quantity:1,location:col2.location,measurable:false,lengthFt:null,reviewRequired:true,reviewReasons:['column-height-unassigned'],visibleCalloutIds:[col2.id]});
 b.review('column-height-unassigned',2,{anchor:col2.location,description:'Column HSS6X6X1/4 needs confirmed levels or height'});
 b.level({type:'FTG',ft:100,x:750,y:470});
 b.level({type:'SLAB',ft:114,x:750,y:350});
 b.standaloneView({n:'1',title:'Roof Framing Detail',x:300,y:300,r:16,size:16,titleSize:14});
 b.manifest.truth.references.find(r=>r.id===ref1.id).targetPage=2;
 return manifest;
}
async function realisticFixture(spec,doc,font,project){
 const rng=rngFor(spec.seed),manifest=manifestBase(spec,project),b=new Builder(doc,font,manifest,rng,project);
 const simple=rng.pick(['W18X35','W16X26']),simpleLen=rng.pick([18,20]);
 const qtyLen=rng.pick([18,20]),typLen=rng.pick([14,16]);
 const altLen=rng.pick([18,22]),dashLen=rng.pick([16,18]),dupLen=rng.pick([12,14]);
 b.addPage({printedId:'S1.0',title:'FIRST FLOOR FRAMING PLAN',scaleFt:4,scaleText:'1/4" = 1\'-0"',role:'plan'});
 addBeamMember(b,{page:1,section:simple,lengthFt:simpleLen,x:170,lineY:570},rng);
 const lineQ=b.beamLine({x:160,lineY:450,lengthFt:qtyLen});
 const calQ=b.beamCalloutOnLine(lineQ,'(4) W16X26',{section:'W16X26',kind:'beam',quantity:4});
 b.group({page:1,kind:'beam',section:'W16X26',quantity:4,reason:'explicit-quantity',location:calQ.location,lengthFt:qtyLen,measurable:true,reviewRequired:true,reviewReasons:['explicit-quantity'],visibleCalloutIds:[calQ.id]});
 b.review('explicit-quantity',1,{anchor:calQ.location,description:'Explicit multiplied callout needs quantity review'});
 const lineT=b.beamLine({x:160,lineY:330,lengthFt:typLen});
 const calT=b.beamCalloutOnLine(lineT,'W12X26 TYP',{section:'W12X26',kind:'beam',quantity:1});
 b.group({page:1,kind:'beam',section:'W12X26',quantity:1,reason:'typ-note',location:calT.location,lengthFt:typLen,measurable:true,reviewRequired:true,reviewReasons:['typ-note'],visibleCalloutIds:[calT.id]});
 b.review('typ-note',1,{anchor:calT.location,description:'TYP note is not an explicit quantity'});
 const c1=b.column('HSS6X6X1/4 COLUMN',{x:620,y:520,section:'HSS6X6X1/4'});
 b.member({page:1,kind:'col',section:'HSS6X6X1/4',quantity:1,location:c1.location,measurable:false,lengthFt:null,reviewRequired:true,reviewReasons:['column-height-unassigned'],visibleCalloutIds:[c1.id]});
 b.review('column-height-unassigned',1,{anchor:c1.location,description:'Column HSS6X6X1/4 needs confirmed levels or height'});
 const c2=b.column('HSS4X4X1/4 COLUMN',{x:620,y:390,section:'HSS4X4X1/4'});
 b.member({page:1,kind:'col',section:'HSS4X4X1/4',quantity:1,location:c2.location,measurable:false,lengthFt:null,reviewRequired:true,reviewReasons:['column-height-unassigned'],visibleCalloutIds:[c2.id]});
 b.review('column-height-unassigned',1,{anchor:c2.location,description:'Column HSS4X4X1/4 needs confirmed levels or height'});
 b.level({type:'FTG',ft:100,datum:'A',x:750,y:620});
 b.level({type:'STEEL',ft:112.5,datum:'A',x:750,y:480});
 b.ref({split:{view:'1',targetSheet:'S3.0'},view:'1',targetSheet:'S3.0',status:'resolved',targetPage:4,x:640,y:735,size:14,construction:'split'});
 b.ref({text:'2A / S3.0',x:930,y:300,view:'2A',targetSheet:'S3.0',status:'resolved',targetPage:4,rotate:90,size:14,construction:'rotated'});
 const ambRef=b.ref({text:'1/S2.0',x:650,y:700,view:'1',targetSheet:'S2.0',status:'ambiguous-sheet',bad:'amb',targetPage:null});
 b.review('ambiguous-reference',1,{ref:{view:'1',targetSheet:'S2.0'},anchor:ambRef.location,description:'Duplicate printed sheet ID makes reference ambiguous'});
 const missRef=b.ref({text:'4/S9.9',x:650,y:670,view:'4',targetSheet:'S9.9',status:'missing-sheet',bad:'sheet',targetPage:null});
 b.review('unresolved-reference-missing-sheet',1,{ref:{view:'4',targetSheet:'S9.9'},anchor:missRef.location,description:'Reference target sheet is absent'});
 b.addPage({printedId:'S2.0',title:'SECOND FLOOR FRAMING PLAN',scaleFt:8,scaleText:'1/8" = 1\'-0"',role:'plan'});
 addBeamMember(b,{page:2,section:'W24X55',lengthFt:altLen,x:160,lineY:540},rng);
 const lineDash=b.beamLine({x:160,lineY:400,lengthFt:dashLen});
 const calDash=b.beamCalloutOnLine(lineDash,'2-W16X26',{section:'W16X26',kind:'beam',quantity:2});
 b.group({page:2,kind:'beam',section:'W16X26',quantity:2,reason:'explicit-quantity',location:calDash.location,lengthFt:dashLen,measurable:true,reviewRequired:true,reviewReasons:['explicit-quantity'],visibleCalloutIds:[calDash.id]});
 b.review('explicit-quantity',2,{anchor:calDash.location,description:'Leading-dash multiplied callout needs quantity review'});
 const c3=b.column('HSS6X6X1/4 COLUMN',{x:620,y:380,section:'HSS6X6X1/4'});
 b.member({page:2,kind:'col',section:'HSS6X6X1/4',quantity:1,location:c3.location,measurable:false,lengthFt:null,reviewRequired:true,reviewReasons:['column-height-unassigned'],visibleCalloutIds:[c3.id]});
 b.review('column-height-unassigned',2,{anchor:c3.location,description:'Column HSS6X6X1/4 needs confirmed levels or height'});
 b.addPage({printedId:'S2.0',title:'PARTIAL SECOND FLOOR PLAN',scaleFt:4,scaleText:'1/4" = 1\'-0"',role:'plan'});
 addBeamMember(b,{page:3,section:'W16X26',lengthFt:dupLen,x:180,lineY:500},rng);
 b.addPage({printedId:'S3.0',title:'FRAMING DETAILS',scaleFt:4,scaleText:'1/4" = 1\'-0"',role:'detail'});
 b.standaloneView({n:'1',title:'Framing Connection Detail',x:300,y:520,r:16,size:14,titleSize:14});
 b.standaloneView({n:'2A',title:'Wall Section Detail',x:300,y:340,r:16,size:14,titleSize:14});
 const det=b.callout('L4X4X1/4',620,300,{section:'L4X4X1/4',kind:'beam',quantity:0});
 b.group({page:4,kind:'beam',section:'L4X4X1/4',quantity:0,reason:'detail-only',location:det.location,measurable:false,lengthFt:null,reviewRequired:true,reviewReasons:['detail-only'],visibleCalloutIds:[det.id]});
 b.review('detail-only',4,{anchor:det.location,description:'Detail-only steel is not a physical plan member'});
 b.abstain('identified-member',4,{location:det.location,reason:'detail-only-not-physical',description:'Detail-only callout must stay a zero-quantity group'});
 for(const s of manifest.truth.sheets)if(s.printedId==='S2.0')s.duplicateGroup='S2.0';
 return manifest;
}
async function adversarialFixture(spec,doc,font,project){
 const rng=rngFor(spec.seed),manifest=manifestBase(spec,project),b=new Builder(doc,font,manifest,rng,project);
 const conflictLen=rng.pick([16,18]),unsupportedLen=rng.pick([12,14]),unlabeledLen=rng.pick([20,22]);
 const compA=rng.pick([16,18]),compB=rng.pick([20,22]);
 b.addPage({printedId:'S1.0',title:'ADVERSARIAL FRAMING PLAN',scaleFt:4,scaleText:'1/4" = 1\'-0"',role:'plan'});
 const conflictLine=b.beamLine({x:160,lineY:580,lengthFt:conflictLen});
 const calA=b.beamCalloutOnLine(conflictLine,'W16X26',{ratio:.3,section:'W16X26',kind:'beam'});
 const calB=b.beamCalloutOnLine(conflictLine,'W14X22',{ratio:.7,section:'W14X22',kind:'beam'});
 const conflictMem=b.member({page:1,kind:'beam',section:'W16X26',acceptableSections:['W16X26','W14X22'],quantity:1,location:calA.location,geometryLine:{line:[conflictLine.x1,conflictLine.y1,conflictLine.x2,conflictLine.y2]},measurable:true,lengthFt:conflictLen,lbPerFt:null,expectedWeightLb:null,reviewRequired:true,reviewReasons:['conflicting-section-labels'],visibleCalloutIds:[calA.id,calB.id]});
 b.review('conflicting-section-labels',1,{anchor:calA.location,entityId:conflictMem,description:'Two section labels on one beam line require review'});
 const unsupLine=b.beamLine({x:160,lineY:460,lengthFt:unsupportedLen});
 const calU=b.beamCalloutOnLine(unsupLine,'L4X4X1/4',{section:'L4X4X1/4',kind:'beam'});
 const unsupMem=b.member({page:1,kind:'beam',section:'L4X4X1/4',quantity:1,location:calU.location,geometryLine:{line:[unsupLine.x1,unsupLine.y1,unsupLine.x2,unsupLine.y2]},measurable:true,lengthFt:unsupportedLen,lbPerFt:null,expectedWeightLb:null,reviewRequired:true,reviewReasons:['missing-weight'],visibleCalloutIds:[calU.id]});
 b.review('missing-weight',1,{anchor:calU.location,entityId:unsupMem,description:'Unsupported section has no catalog weight'});
 const amb1=b.callout('(4) W16X26',250,360,{section:'W16X26',kind:'beam',quantity:4});
 const amb2=b.callout('(4) W16X26',420,360,{section:'W16X26',kind:'beam',quantity:4});
 const ambGrp=b.group({page:1,kind:'beam',section:'W16X26',quantity:null,reason:'ambiguous-quantity',location:amb1.location,measurable:false,lengthFt:null,reviewRequired:true,reviewReasons:['ambiguous-quantity'],visibleCalloutIds:[amb1.id,amb2.id]});
 b.review('ambiguous-quantity',1,{anchor:amb1.location,entityId:ambGrp,description:'Repeated explicit callouts without distinct geometry remain ambiguous'});
 b.abstain('identified-member',1,{location:amb1.location,reason:'quantity-group-not-physical',description:'Ambiguous repeated callouts must not become individual members'});
 const looseLine=b.beamLine({x:160,lineY:180,lengthFt:unlabeledLen});
 const looseLoc={x:round2(looseLine.x1+(looseLine.x2-looseLine.x1)/2),y:round2(looseLine.y1)};
 const looseGrp=b.group({page:1,kind:'beam',section:null,quantity:1,reason:'unlabeled-beam',location:looseLoc,lengthFt:unlabeledLen,measurable:true,reviewRequired:true,reviewReasons:['unlabeled-beam']});
 b.review('unlabeled-beam',1,{anchor:looseLoc,entityId:looseGrp,description:'Dashed beam line with no section callout stays unresolved'});
 b.abstain('identified-member',1,{location:looseLoc,reason:'unlabeled-not-identifiable',description:'Unlabeled line has no section and must not become a physical member'});
 const col=b.column('HSS6X6X1/4 COLUMN',{x:620,y:380,section:'HSS6X6X1/4'});
 const colMem=b.member({page:1,kind:'col',section:'HSS6X6X1/4',quantity:1,location:col.location,measurable:false,lengthFt:null,reviewRequired:true,reviewReasons:['column-height-unassigned','ambiguous-level-proposal'],visibleCalloutIds:[col.id]});
 b.review('column-height-unassigned',1,{anchor:col.location,entityId:colMem,description:'Column height requires confirmed levels'});
 b.review('ambiguous-level-proposal',1,{anchor:col.location,entityId:colMem,description:'Nearby levels use incompatible datums'});
 b.level({type:'FTG',ft:100,datum:'A',x:760,y:560});
 b.level({type:'SLAB',ft:112,datum:'B',x:760,y:430});
 const dim=b.note("MINIMUM FOOTING BEARING 4'-0\"",90,140,10);
 b.abstain('elevation',1,{location:dim.location,reason:'general-note-dimension',description:'General-note dimension must not become an elevation'});
 const unrec=b.note('M6X4.4',80,640,14);
 b.review('unrecognized-callout',1,{anchor:unrec.location,description:'Unrecognized structural token remains an audit finding'});
 b.abstain('steel-entity',1,{location:unrec.location,reason:'unrecognized-token',description:'Unrecognized text must not create a member or group'});
 const partial=b.note('HSS6X6X',760,670,14);
 b.review('partial-callout',1,{anchor:partial.location,description:'Partially parsed callout remains an audit finding'});
 b.abstain('steel-entity',1,{location:partial.location,reason:'partial-token',description:'Partial token must not create a member or group'});
 const missS=b.ref({text:'3/S9.9',x:640,y:735,view:'3',targetSheet:'S9.9',status:'missing-sheet',bad:'sheet',targetPage:null});
 b.review('unresolved-reference-missing-sheet',1,{ref:{view:'3',targetSheet:'S9.9'},anchor:missS.location,description:'Missing target sheet is queued'});
 const missV=b.ref({text:'5/S1.0',x:640,y:705,view:'5',targetSheet:'S1.0',status:'missing-view',bad:'view',targetPage:null});
 b.review('unresolved-reference-missing-view',1,{ref:{view:'5',targetSheet:'S1.0'},anchor:missV.location,description:'Missing target view is queued'});
 const ambR=b.ref({text:'1/S2.0',x:640,y:675,view:'1',targetSheet:'S2.0',status:'ambiguous-view',bad:'amb',targetPage:null});
 b.review('ambiguous-reference',1,{ref:{view:'1',targetSheet:'S2.0'},anchor:ambR.location,description:'Duplicate view numbers on target sheet are ambiguous'});
 b.gridBubble(5,80,60);
 b.abstain('view',1,{value:'5',reason:'grid-bubble-without-title',description:'Grid bubble without a view title must not become a view'});
 b.addPage({printedId:'S2.0',title:'LEVEL PLAN DETAILS',scaleFt:4,scaleText:'1/4" = 1\'-0"',role:'plan'});
 const cLineA=b.beamLine({x:160,lineY:560,lengthFt:compA});
 const cLineB=b.beamLine({x:160,lineY:520,lengthFt:compB});
 const cText='W16X26',cw=b.font.widthOfTextAtSize(cText,14),cMin=Math.min(cLineA.x2-cLineA.x1,cLineB.x2-cLineB.x1);
 const compCal=b.callout(cText,160+(cMin-cw)/2,540,{section:'W16X26',kind:'beam',quantity:1,geometry:{lines:[[cLineA.x1,cLineA.y1,cLineA.x2,cLineA.y2],[cLineB.x1,cLineB.y1,cLineB.x2,cLineB.y2]]}});
 const compMem=b.member({page:2,kind:'beam',section:'W16X26',quantity:1,location:compCal.location,geometryLine:{lines:[[cLineA.x1,cLineA.y1,cLineA.x2,cLineA.y2],[cLineB.x1,cLineB.y1,cLineB.x2,cLineB.y2]]},measurable:false,lengthFt:null,acceptableLengths:[compA,compB],lbPerFt:null,expectedWeightLb:null,reviewRequired:true,reviewReasons:['ambiguous-geometry'],visibleCalloutIds:[compCal.id]});
 b.review('ambiguous-geometry',2,{anchor:compCal.location,entityId:compMem,description:'Callout sits between competing beam lines with different lengths'});
 b.standaloneView({n:'1',title:'Wall Detail A',x:300,y:400,r:16,size:14,titleSize:14});
 b.standaloneView({n:'1',title:'Wall Detail B',x:300,y:240,r:16,size:14,titleSize:14});
 b.addPage({printedId:'S3.0',title:'MATERIAL DETAILS',scaleFt:4,scaleText:'1/4" = 1\'-0"',role:'detail'});
 const det=b.callout('2L4X4X1/4',620,320,{section:'2L4X4X1/4',kind:'beam',quantity:0});
 b.group({page:3,kind:'beam',section:'2L4X4X1/4',quantity:0,reason:'detail-only',location:det.location,measurable:false,lengthFt:null,reviewRequired:true,reviewReasons:['detail-only'],visibleCalloutIds:[det.id]});
 b.review('detail-only',3,{anchor:det.location,description:'Detail-only steel must stay a zero-quantity group'});
 b.abstain('identified-member',3,{location:det.location,reason:'detail-only-not-physical',description:'Detail-only callout must not become a physical member'});
 return manifest;
}
async function generateFixture(spec={}){
 const tier=spec.tier||'clean',seed=spec.seed??DEFAULT_SEEDS[spec.id]??61001;
 const id=spec.id||`${tier}-${seed}`;
 const normalized={id,tier,seed:Number(seed)};
 const rng=rngFor(seed),project=`LAB-${Math.abs(Number(seed))%100000}`;
 const doc=await PDFLib.PDFDocument.create();
 doc.setCreationDate(FIXED_DATE);doc.setModificationDate(FIXED_DATE);doc.setTitle(`${id} synthetic structural drawing`);doc.setAuthor('PlanFlow Accuracy Lab');doc.setSubject('Synthetic drawing for accuracy benchmarking');doc.setCreator('PlanFlow Accuracy Lab');doc.setProducer('pdf-lib');
 const font=await doc.embedFont(PDFLib.StandardFonts.Helvetica);
 let manifest;
 if(tier==='clean')manifest=await cleanFixture(normalized,doc,font,project);
 else if(tier==='realistic')manifest=await realisticFixture(normalized,doc,font,project);
 else if(tier==='adversarial')manifest=await adversarialFixture(normalized,doc,font,project);
 else throw Error('Unknown fixture tier: '+tier);
 manifest.fixtureId=id;manifest.tier=tier;manifest.seed=normalized.seed;manifest.title=`${id} synthetic structural drawing`;
 const bytes=Buffer.from(await doc.save());
 return{id,tier,seed:normalized.seed,title:manifest.title,filename:`${id}.pdf`,manifest,bytes};
}
function defaultCorpus(){return DEFAULT_FIXTURES.map(f=>({...f}))}
module.exports={VERSION,MANIFEST_SCHEMA,DEFAULT_FIXTURES,DEFAULT_SEEDS,CATALOG,defaultCorpus,generateFixture,formatFeet,normalizeSection};
