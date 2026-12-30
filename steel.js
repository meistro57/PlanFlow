// Steel reader core. Works in the browser and in Node. Units are display points (72 per sheet inch).
(function(G){
const SHEET=/^[A-Z]{1,3}[ \-.]?\d{1,3}(?:[.\-]\d{1,3})?[A-Z]?$/i;
const clean=s=>(s||'').replace(/[\r\n\s]+/g,' ').trim();
const norm=t=>clean(String(t??'')).toUpperCase().replace(/[“”″]/g,'"').replace(/[‘’′]/g,"'").replace(/[×]/g,'X').replace(/[–—]/g,'-').replace(/(\d)\s*X\s*(?=\d)/g,'$1X').replace(/\b(HSS|TS|MC|HP|WT|MT|ST|W|C|S|L)\s+(?=\d)/g,'$1').replace(/\b2L\s+(?=\d)/g,'2L').replace(/\bPIPE\s+/g,'PIPE ');
const REFS=[
 [/\b(?:MC|WT|MT|ST|HP|W|C|S)\d{1,3}X\d{1,4}(?:\.\d+)?\b/g,'shape'],
 [/\b(?:HSS|TS)\s?\d[\d.\-\/]*X[\d.\-\/]+(?:X[\d.\-\/]+)?/g,'tube'],
 [/\b(?:2)?L\s?\d{1,2}(?:-\d+\/\d+|\/\d+)?(?:\.\d+)?X\d{1,2}(?:-\d+\/\d+|\/\d+)?(?:\.\d+)?X[\d.\-\/]+/g,'angle'],
 [/\bPIPE\s?\d+(?:-\d+\/\d+|\/\d+)?(?:\s?(?:STD|XS|XXS))?\b/g,'pipe']
];
function pipeSize(m){
 const p=/^PIPE\s*(\d+(?:-\d+\/\d+|\/\d+)?)(?:\s*(STD|XS|XXS))?$/.exec(m.replace(/\s+/g,' ').trim());
 return p?'PIPE '+p[1]+(p[2]?' '+p[2]:''):m.replace(/^PIPE\s*/,'PIPE ');
}
function qtyIn(u,r,used){
 const before=u.slice(0,r.start),post=u.slice(r.end);
 const take=(s,e,qt,qf,qp)=>{
  if(!(s>=0&&e>s)||used.some(([a,b])=>s<b&&e>a))return null;
  const q=+(String(qt).match(/\d+/)||[''])[0];if(!Number.isSafeInteger(q)||q<1||q>999)return null;
  used.push([s,e]);return{q,qt,qf,qp};
 };
 const b=before.replace(/\s+$/,'');let m;
 if((m=/\(\s*(\d{1,3})\s*\)$/.exec(b))&&(b.length-m[0].length===0||!/[A-Z0-9]/.test(b[b.length-m[0].length-1]))){const q=take(b.length-m[0].length,b.length,m[0],'lead-paren','leading');if(q)return q}
 if((m=/(\d{1,3})\s*-$/.exec(b))&&(b.length-m[0].length===0||!/[A-Z0-9]/.test(b[b.length-m[0].length-1]))){const q=take(b.length-m[0].length,b.length,m[0].replace(/\s/g,''),'lead-dash','leading');if(q)return q}
 const p=post.replace(/^\s+/,''),off=post.length-p.length;
 if((m=/^\(\s*(\d{1,3})\s*\)(?!["'\/])/.exec(p))){const q=take(r.end+off,r.end+off+m[0].length,m[0],'trail-paren','trailing');if(q)return q}
 return null;
}
function sizes(t){
 const u=norm(t),recs=[];let m;
 const col=/\b(?:COLUMN|COL\.?|POST)\b/.test(u)&&!/\b(?:BEAM|GIRDER)\b/.test(u);
 const add=(start,end,size,kind,extra)=>recs.push({start,end,size,kind:kind||(col?'col':'beam'),...extra});
 for(const [rx,type] of REFS){rx.lastIndex=0;while(m=rx.exec(u)){
  if(type==='pipe')add(m.index,m.index+m[0].length,pipeSize(m[0]));
  else if(type==='angle'){const z=m[0].replace(/\s/g,'');const dbl=/^2L/.test(z);add(m.index,m.index+m[0].length,z,undefined,dbl?{parts:2,comp:z.slice(1)}:{})}
  else add(m.index,m.index+m[0].length,m[0].replace(/\s/g,''));
 }}
 if(m=/\b(\d+)X(\d+)X(\d+\/\d+)"? STEEL BEAM/.exec(u))add(m.index,m.index+m[0].length,`HSS${Math.max(m[1],m[2])}X${Math.min(m[1],m[2])}X${m[3]}`,'beam');
 if(m=/\b(\d+)"?X(\d+)"? STEEL (?:COLUMN|POST|COL\b)/.exec(u))add(m.index,m.index+m[0].length,`${m[1]}X${m[2]} COLUMN`,'col');
 if(m=/(\d[\d\-\/]*" DIA\.?) STEEL (?:COLUMN|POST|COL\b)/.exec(u))add(m.index,m.index+m[0].length,m[1].replace(/\.?$/,'.')+' COLUMN','col');
 for(const r of u.matchAll(/(\d+\/\d+)"? ?X ?(\d+)" [A-Z ]*PLATE/g))add(r.index,r.index+r[0].length,`PL ${r[1]}"X${r[2]}"`,'plate');
 for(const r of u.matchAll(/(\d+)"X(\d+)"X(\d+\/\d+) STEEL BASE PLATE/g))add(r.index,r.index+r[0].length,`PL ${r[3]}"X${r[1]}"X${r[2]}"`,'plate');
 if(/^HEADER$/.test(u.trim()))add(0,u.length,'HEADER','beam',{unk:1});
 const used=[],typ=/\bTYP(?:ICAL)?\.?\b/.test(u);
 for(const r of recs.slice().sort((a,b)=>a.start-b.start||a.end-b.end)){
  const q=qtyIn(u,r,used);if(q)Object.assign(r,{q:q.q,qt:q.qt,qf:q.qf,qp:q.qp});if(typ)r.typ=1;
 }
 const out=recs.slice().sort((a,b)=>a.start-b.start||a.end-b.end).map(({start,end,...r})=>r);
 return out.filter((r,i)=>!out.slice(0,i).some(q=>q.size===r.size&&q.kind===r.kind));
}
function suspects(t){
 const u=norm(t),out=[];let m;
 const RX=/\b(?:HSS|TS|PIPE|WT|MT|ST|MC|HP|W|M|S|C|L|2L)\s*\d[\w.\-\/]*(?:\s+(?:STD|XS|XXS))?/g;
 while(m=RX.exec(u)){
  const tok=m[0].trim();if(!/X/i.test(tok)&&!/^PIPE\s+\d/i.test(tok))continue;
  const z=sizes(tok);
  if(!z.length){out.push({text:tok,reason:'unrecognized'});continue}
  const a=tok.replace(/[^A-Z0-9]/g,'');
  if(!z.some(q=>a===q.size.replace(/[^A-Z0-9]/g,'')))out.push({text:tok,reason:'partial'});
 }
 return out;
}
function sectionKey(t){
 let s=clean(String(t??'')).toUpperCase().replace(/[“”″]/g,'"').replace(/[‘’′]/g,"'").replace(/[×]/g,'X').replace(/\s*X\s*/g,'X').replace(/\s+/g,' ');
 s=s.replace(/\b(2L|HSS|TS|WT|MT|ST|MC|HP|W|C|S|L)\s+(?=[\d.])/g,'$1');
 if(/^PIPE\b/.test(s)){
  const m=/^PIPE\s*(\d+(?:-\d+\/\d+|\/\d+)?)(?:\s*(STD|XS|XXS))?$/.exec(s);
  return m?'PIPE '+m[1]+(m[2]?' '+m[2]:''):s.replace(/^PIPE\s*/,'PIPE ');
 }
 const m=/^((?:2L|HSS|TS|WT|MT|ST|MC|HP|W|C|S|L)\S*)(?:\s+.*)?$/.exec(s);
 if(m)s=m[1];
 if(/^TS(?=\d)/.test(s))s='HSS'+s.slice(2);
 if(/^HSS/.test(s))s=s.split('X').map((part,i)=>i>0&&part.startsWith('.')?'0'+part:part).join('X');
 return s;
}

function scaleOf(t){
 const u=t.replace(/[“”″]/g,'"').replace(/[‘’′]/g,"'").replace(/[–—]/g,'-');
 const m=/(\d+(?:[- ]\d+\/\d+|\/\d+)?)\s*"\s*=\s*(\d+)\s*'(?:\s*-?\s*(\d+)(?:\s+(\d+)\/(\d+))?\s*")?/.exec(u);
 if(!m)return null;
 const f=x=>x.split(/[- ]/).reduce((a,p)=>a+(p.includes('/')?p.split('/')[0]/p.split('/')[1]:+p),0);
 const ft=(+m[2]+((+m[3]||0)+(m[4]?+m[4]/+m[5]:0))/12)/f(m[1]);
 return Number.isFinite(ft)&&ft>0?{ft,txt:m[0]}:null;
}
// signed architectural feet/inches/fractions: "-3'-6 1/2\"" -> -3.5416... ; null if not a length
function parseLen(t){
 const m=/([+-]?)\s*(\d+)\s*'\s*-?\s*(?:(\d+)(?![\d\/]))?\s*(?:(\d+)\/(\d+))?\s*"?\s*$/.exec(clean(t));
 if(!m)return null;
 const sign=m[1]==='-'?-1:1,ft=+m[2]+((+m[3]||0)+(m[4]?+m[4]/+m[5]:0))/12;
 return Number.isFinite(ft)?sign*ft:null;
}
// a typed deduction in feet: 6", 0'-6", 1'-6 1/2", 1/2" ; a bare number is inches, '' is 0, null if unreadable
function deduct(t){
 const u=clean(String(t??'')).replace(/[“”″]/g,'"').replace(/[‘’′]/g,"'").replace(/[–—]/g,'-');if(!u)return 0;
 const m=/^([+-]?)\s*(?:(\d*\.?\d+)\s*'\s*-?\s*)?(?:(\d+\/\d+)|(\d*\.?\d+)(?:[\s-]+(\d+\/\d+))?)?\s*"?$/.exec(u);
 if(!m||(!m[2]&&!m[3]&&!m[4]))return null;
 const fr=x=>x?x.split('/')[0]/x.split('/')[1]:0,f=(+m[2]||0)+((+m[4]||0)+fr(m[3])+fr(m[5]))/12;
 return Number.isFinite(f)?(m[1]==='-'?-f:f):null;
}
// rough column height between two levels; never zero or negative, says why when it cannot be worked out
function span(lo,hi,ded){
 if(hi<=lo)return{f:null,bad:hi===lo?'upper and lower level are the same':'upper level is below lower',basis:'unresolved',fabrication:false};
 const d=deduct(ded);if(d==null)return{f:null,bad:'cannot read the deduction',basis:'unresolved',fabrication:false};
 return hi-lo-d>0?{f:hi-lo-d,bad:'',basis:'estimated-bearing-difference',fabrication:false}:{f:null,bad:'deduction is more than the height',basis:'unresolved',fabrication:false};
}
// pieces on a row from its callouts: get(i) -> {st,q}. Ignored callouts count zero, a typed quantity replaces the default
function pieces(row,get){return qflags(row,get).q}
function rowCtx(row,get){
 const g=get||(()=>undefined),act=row.at.map((a,i)=>({a,i,e:g(i)||{}})).filter(o=>o.e.st!=='ignored');
 const typ=act.some(o=>o.a.typ),ex=act.filter(o=>o.a.q!=null&&+o.a.q>0),lk=a=>Array.isArray(a.l)?a.l.join(','):'';
 const distinct=act.length>1&&act.every(o=>Array.isArray(o.a.l))&&new Set(act.map(o=>lk(o.a))).size===act.length;
 const amb=!row.ref&&(typ||(act.length>1&&ex.length>0&&!distinct)),mult=!row.ref&&!amb&&ex.some(o=>+o.a.q>1);
 return{act,typ,ex,amb,mult,distinct};
}
function validQ(v){return v!=null&&v!==''&&Number.isSafeInteger(+v)&&+v>=0}
function pieceAt(row,ai,get){
 const g=get||(()=>undefined),e=g(ai)||{};if(e.st==='ignored')return 0;
 if(validQ(e.q))return +e.q;
 const a=row.at[ai];if(!a||row.ref)return 0;
 const c=rowCtx(row,g);
 return c.amb?1:(a.q!=null&&+a.q>0?+a.q:1);
}
function qflags(row,get){
 const g=get||(()=>undefined),c=rowCtx(row,g);let q=0;
 for(const o of c.act)q+=pieceAt(row,o.i,g);
 const parts=row.parts||c.act[0]?.a.parts||1;
 return{q,amb:c.amb,typ:c.typ,mult:c.mult,explicit:c.ex.length>0,parsed:c.ex.map(o=>o.a.q),parts,comp:q*parts};
}
// id of a file from its contents, so two jobs with the same file name never share edits
// (plain arithmetic: crypto.subtle is missing when the app is served over http on a LAN)
function fingerprint(b){
 let x=0xdeadbeef,y=0x41c6ce57;for(let i=0;i<b.length;i++){x=Math.imul(x^b[i],2654435761);y=Math.imul(y^b[i],1597334677)}
 x=Math.imul(x^x>>>16,2246822507)^Math.imul(y^y>>>13,3266489909);y=Math.imul(y^y>>>16,2246822507)^Math.imul(x^x>>>13,3266489909);
 return b.length.toString(36)+'-'+(y>>>0).toString(16).padStart(8,'0')+(x>>>0).toString(16).padStart(8,'0');
}
// elevation semantics from a label prefix: FTG/SLAB/STEEL/FIN/SUB, or '' when unknown
function levelType(P){
 if(/FTG|FOOT|FOUND/.test(P))return'FTG';
 if(/SUB\s*FLOOR|SUBFLOOR|T\s*\/\s*SUB/.test(P))return'SUB';
 if(/SLAB/.test(P))return'SLAB';
 if(/STEEL/.test(P))return'STEEL';
 if(/FIN|FLOOR|F\.?\s*F|T\s*\/\s*FF|TOP\s+OF/.test(P))return'FIN';
 return'';
}
// general-note dimensions (widths, thicknesses, minimum depths) that are not elevations
const DIM=/\b(?:WIDTH|THICK\w*|DEPTH|MIN(?:IMUM)?|BEARING|STRIP|COVER|CLEAR|SETBACK|EXTENT|PROJECTION|OVERHANG|CANTILEVER|LAP|EDGE\s+DIST)\b/i;
// elevation candidates in a line of drawing text: label + signed feet/inches
function elevations(t){
 const u=clean(t).toUpperCase().replace(/[“”″]/g,'"').replace(/[‘’′]/g,"'").replace(/[–—]/g,'-');
 const out=[];let m;
 const RX=/[A-Z][A-Z0-9 \/.]*?(?:EL(?:EV)?\.?\s*)?[+-]?\d+\s*'\s*(?:-?\s*\d+\s*(?:\d+\s*\/\s*\d+)?\s*")?/g;
 while(m=RX.exec(u)){
  const txt=m[0],f=parseLen(txt);if(f==null)continue;
  const pre=clean(txt.replace(/[+-]?\d+\s*'.*$/,'')).replace(/\bEL(?:EV)?\.?\s*$/,'').trim(),P=pre.toUpperCase();
  if(DIM.test(P))continue;
  const type=levelType(P),datum=(/\bDATUM\s*([A-Z0-9]+)/.exec(P)||[])[1]||'';
  out.push({type,label:pre,ft:f,txt,datum,sub:type==='SUB'});
 }
 return out;
}
function sheetId(t){
 const u=clean(t).replace(/^\[\d+\]\s*/,'').replace(/-LAYOUT\d+$/i,'').trim();
 return SHEET.test(u)?u.replace(/^([A-Za-z]+)[ ]/,'$1'):null;
}
function sheetNumber(items,W,H){
 const candidates=items.filter(i=>sheetId(i.t)&&i.x>W*.67&&i.y>H*.65)
 .map(i=>({id:sheetId(i.t),score:(i.h||Math.min(i.hh*2-10,40))*(.65+i.x/W*.2+i.y/H*.15)}))
 .sort((a,b)=>b.score-a.score);
 return candidates[0]?.id||null;
}
const titleText=t=>/[A-Z]{4}/i.test(t)&&! /^(?:SIM(?:ILAR)?\.?|PROJECT(?:\s+(?:NUMBER|NO\.?|NAME))?\s*:?|DRAWN BY|CHECKED BY|DATE|SCALE|SHEET(?: NUMBER| NO\.?)?|REVISION|ISSUE|GRID(?:\s*LINES?)?\.?|AXIS\.?)\s*:?$/i.test(t);
const ADDR=/\b(?:STREET|AVENUE|AVE|BOULEVARD|BLVD|ROAD|DRIVE|DR|LANE|HIGHWAY|HWY|CITY|STATE|ZIP|SUITE|LLC|INC|CORP|USA|CANADA)\b\.?|,\s*[A-Z]{2}(?:\s+\d{5})?|^\s*\d+\s+/i;
const ELEV=/\bT\s*\/\s*(?:FF|FTG|SLAB|STEEL|DECK|FIN|CONC|F\.?\s*F|B\.?\s*B)|TOP\s+OF|ELEV(?:ATION)?\s*[:=]?|'\s*-?\s*\d/i;
// structural drawing list on a general-notes sheet: "S1.0b FOUNDATION PLAN" -> {id,title}
function drawingIndex(P){
 const map=new Map();
 for(const p of P)for(const i of p.items){if(i.src!=='text')continue;
  const m=/^([A-Z]{1,3}[ \-.]?\d{1,3}(?:[.\-]\d{1,3})?[A-Za-z]?)\s*[-–—:]?\s+(.{3,})$/.exec(clean(i.t));
  if(!m)continue;const id=sheetId(m[1]);if(!id)continue;const title=clean(m[2]);
  if(!titleText(title)||ADDR.test(title)||ELEV.test(title)||SHEET.test(title))continue;
  const k=skey(id);if(!map.has(k))map.set(k,{id,title});
 }
 return map;
}
// stroked line segments from the page operators
function segs(ol,OPS,vt){
 const mul=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
 let m=vt,w=1,dash=0,st=[],pend=[],out=[],ann=0;const at=(x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
 const STROKE=new Set([OPS.stroke,OPS.closeStroke,OPS.fillStroke,OPS.eoFillStroke,OPS.closeFillStroke,OPS.closeEOFillStroke]),END=new Set([OPS.fill,OPS.eoFill,OPS.endPath]);
 for(let i=0;i<ol.fnArray.length;i++){const f=ol.fnArray[i],a=ol.argsArray[i];
  if(f===OPS.beginAnnotation)ann++;else if(f===OPS.endAnnotation)ann--;
  if(ann)continue;
  if(f===OPS.save)st.push([m,w,dash]);else if(f===OPS.restore){if(st.length)[m,w,dash]=st.pop()}
  else if(f===OPS.transform)m=mul(m,a);else if(f===OPS.setLineWidth)w=a[0];else if(f===OPS.setDash)dash=a[0]&&a[0].length?1:0;
  else if(f===OPS.paintFormXObjectBegin){st.push([m,w,dash]);if(a[0])m=mul(m,a[0])}else if(f===OPS.paintFormXObjectEnd){if(st.length)[m,w,dash]=st.pop()}
  else if(f===OPS.constructPath){const[o,c]=a;let k=0,x=0,y=0,p0=null,p=null;
   for(const q of o){
    if(q===OPS.moveTo){p=p0=at(c[k++],c[k++])}
    else if(q===OPS.lineTo){const n=at(c[k++],c[k++]);if(p)pend.push([p,n]);p=n}
    else if(q===OPS.curveTo){k+=4;p=at(c[k++],c[k++])}else if(q===OPS.curveTo2||q===OPS.curveTo3){k+=2;p=at(c[k++],c[k++])}
    else if(q===OPS.rectangle){k+=4}else if(q===OPS.closePath)p=p0}}
  else if(STROKE.has(f)){const s=w*Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2]));for(const[p,n]of pend)out.push({a:p,b:n,w:s,d:dash});pend=[]}
  else if(END.has(f))pend=[];
 }
 return out;
}
// closed shapes: circles (4-bezier loops) and rectangles (closed lineTo or `re` paths),
// in viewport space. Used to recognize view bubbles and column symbols.
function shapes(ol,OPS,vt){
 const mul=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
 let m=vt;const st=[],circles=[],rects=[];let ann=0;
 const T=(x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
 const STROKE=new Set([OPS.stroke,OPS.closeStroke,OPS.fillStroke,OPS.eoFillStroke,OPS.closeFillStroke,OPS.closeEOFillStroke]),END=new Set([OPS.fill,OPS.eoFill,OPS.endPath]);
 let sub=null;
 const flush=()=>{if(!sub)return;const P=sub.pts;
  if(sub.curves===4&&P.length===5){const closed=Math.hypot(P[0][0]-P[4][0],P[0][1]-P[4][1]);
   const cx=P.slice(1).reduce((s,q)=>s+q[0],0)/4,cy=P.slice(1).reduce((s,q)=>s+q[1],0)/4,r=P.slice(1).reduce((s,q)=>s+Math.hypot(q[0]-cx,q[1]-cy),0)/4;
   if(closed<r*.5&&r>2&&P.slice(1).every(q=>Math.abs(Math.hypot(q[0]-cx,q[1]-cy)-r)<r*.35))circles.push({x:cx,y:cy,r})}
  else if(sub.curves===0&&P.length>=4){const xs=P.map(q=>q[0]),ys=P.map(q=>q[1]);
   const x0=Math.min(...xs),y0=Math.min(...ys),x1=Math.max(...xs),y1=Math.max(...ys);
   if(x1-x0>2&&y1-y0>2&&(x1-x0)/(y1-y0)<40&&(y1-y0)/(x1-x0)<40)rects.push({x0,y0,x1,y1})}
  sub=null};
 for(let i=0;i<ol.fnArray.length;i++){const f=ol.fnArray[i],a=ol.argsArray[i];
  if(f===OPS.beginAnnotation)ann++;else if(f===OPS.endAnnotation)ann--;
  if(ann)continue;
  if(f===OPS.save)st.push(m);else if(f===OPS.restore){if(st.length)m=st.pop()}
  else if(f===OPS.transform)m=mul(m,a);
  else if(f===OPS.paintFormXObjectBegin){st.push(m);if(a[0])m=mul(m,a[0])}else if(f===OPS.paintFormXObjectEnd){if(st.length)m=st.pop()}
  else if(f===OPS.constructPath){const[o,c]=a;let k=0;
   for(const q of o){
    if(q===OPS.moveTo){const p=T(c[k],c[k+1]);k+=2;sub={pts:[p],curves:0}}
    else if(q===OPS.lineTo){const p=T(c[k],c[k+1]);k+=2;if(sub)sub.pts.push(p)}
    else if(q===OPS.curveTo){k+=4;const p=T(c[k],c[k+1]);k+=2;if(sub){sub.pts.push(p);sub.curves++}}
    else if(q===OPS.curveTo2||q===OPS.curveTo3){k+=2;const p=T(c[k],c[k+1]);k+=2;if(sub){sub.pts.push(p);sub.curves++}}
    else if(q===OPS.rectangle){const p0=T(c[k],c[k+1]),p1=T(c[k]+c[k+2],c[k+1]+c[k+3]);k+=4;rects.push({x0:Math.min(p0[0],p1[0]),y0:Math.min(p0[1],p1[1]),x1:Math.max(p0[0],p1[0]),y1:Math.max(p0[1],p1[1])})}
    else if(q===OPS.closePath){flush()}}}
  else if(STROKE.has(f)||END.has(f))flush();
 }
 return{circles,rects};
}
// join collinear pieces into dashed runs. A run that has gaps is a centerline candidate.
function runs(S){
 const B=new Map();
 for(const s of S){let dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1];const L=Math.hypot(dx,dy);if(L<1)continue;
  let t=Math.atan2(dy,dx);if(t<-1e-3)t+=Math.PI;if(t>Math.PI-1e-3)t-=Math.PI;const ad=Math.round(t*180/Math.PI*4)/4,r=ad*Math.PI/180,ux=Math.cos(r),uy=Math.sin(r);
  const off=-uy*s.a[0]+ux*s.a[1],p=ux*s.a[0]+uy*s.a[1],q=ux*s.b[0]+uy*s.b[1],k=ad+'|'+Math.round(off/1.2)+'|'+s.w.toFixed(1);
  let g=B.get(k);if(!g)B.set(k,g={ad,ux,uy,off,w:s.w,l:[]});g.l.push([Math.min(p,q),Math.max(p,q),s.d])}
 const out=[];
 for(const g of B.values()){g.l.sort((a,b)=>a[0]-b[0]);let c=null;const push=()=>{if(c&&(c.gaps>=2||c.d)&&c.e-c.s>30)out.push({ad:g.ad,ux:g.ux,uy:g.uy,off:g.off,w:g.w,s:c.s,e:c.e,gaps:c.gaps,long:c.long})};
  for(const[s,e,d]of g.l){if(c&&s-c.e<14){if(s-c.e>1.5)c.gaps++;c.e=Math.max(c.e,e);c.long=Math.max(c.long,e-s)}else{push();c={s,e,gaps:0,d,long:e-s}}if(d)c.d=d}push()}
 return out;
}
// follow a leader from a note's text to its tip
function leader(h,SG){
 const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),ins=p=>Math.abs(p[0]-h.x)<h.hw+1&&Math.abs(p[0]-h.x)>h.hw-16&&Math.abs(p[1]-h.y)<h.hh,o=[];
 for(const s of SG){if(s.d||d(s.a,s.b)<6||Math.abs(s.a[1]-s.b[1])>2)continue;const A=ins(s.a);if(A===ins(s.b))continue;
  const seen=[A?s.a:s.b];let tip=A?s.b:s.a;
  for(let k=0;k<4;k++){seen.push(tip);const t=tip,n=SG.find(q=>Math.abs(q.w-s.w)<.2&&d(q.a,q.b)>6&&((d(q.a,t)<1.2&&!seen.some(p=>d(p,q.b)<1.2))||(d(q.b,t)<1.2&&!seen.some(p=>d(p,q.a)<1.2))));if(!n)break;tip=d(n.a,t)<1.2?n.b:n.a}
  if(seen.length>2&&!o.some(p=>d(p,tip)<2))o.push(tip)}
 return o}
function near(c,R){
 const o=[];for(const r of R){let da=Math.abs(r.ad-c.ad);da=Math.min(da,180-da);if(da>2)continue;
  const p=r.ux*c.x+r.uy*c.y,dist=Math.abs(-r.uy*c.x+r.ux*c.y-r.off);if(dist>40||p<r.s-6||p>r.e+6)continue;
  const P=q=>[r.ux*q-r.uy*r.off,r.uy*q+r.ux*r.off];o.push({w:r.w,dist,pt:r.e-r.s,a:P(r.s),b:P(r.e)})}
 return o.sort((a,b)=>b.w-a.w||a.dist-b.dist);
}
async function readPage(page,OPS){
 const v=page.getViewport({scale:1}),W=v.width,H=v.height,M=v.transform;
 const tc=await page.getTextContent(),an=await page.getAnnotations(),items=[],notes=[],marks=[],scales=[];
 for(const i of tc.items){const t=clean(i.str);if(!t)continue;const[a,b,c,d,e,f]=i.transform,h=Math.hypot(c,d),n=Math.hypot(a,b)||1,mid=[e+a/n*i.width/2-b/n*0+c/(h||1)*h*.35,f+b/n*i.width/2+d/(h||1)*h*.35],p=v.convertToViewportPoint(...mid),q0=v.convertToViewportPoint(0,0),q1=v.convertToViewportPoint(a/n,b/n);
  let ad=Math.atan2(q1[1]-q0[1],q1[0]-q0[0])*180/Math.PI;ad=((ad%180)+180)%180;if(ad>179.9)ad=0;items.push({t,x:p[0],y:p[1],ad,h,hw:(ad>45&&ad<135?h*.6:i.width/2)+5,hh:(ad>45&&ad<135?i.width/2:h*.6)+5,src:'text'})}
 for(const a of an){const t=clean(a.contentsObj&&a.contentsObj.str),who=clean(a.titleObj&&a.titleObj.str),r=v.convertToViewportRectangle(a.rect||[0,0,0,0]),x0=Math.min(r[0],r[2]),x1=Math.max(r[0],r[2]),y0=Math.min(r[1],r[3]),y1=Math.max(r[1],r[3]);
  if(!t||a.subtype==='Link'||a.subtype==='Popup')continue;
  const o={t,x:(x0+x1)/2,y:(y0+y1)/2,ad:y1-y0>(x1-x0)*1.3&&t.length>3?90:0,x0,x1,y0,y1,hw:(x1-x0)/2+5,hh:(y1-y0)/2+5,src:'shx'};
  if(who==='AutoCAD SHX Text')items.push(o);else if(who!=='Steel reader')marks.push({...o,who,sub:a.subtype})}
 for(const i of items){const s=/SCALE|^\d[\d\/\- ]*"\s*=\s*\d+'/i.test(i.t)&&i.t.length<40?scaleOf(i.t):null;if(s)scales.push({...s,x:i.x1||i.x,y:i.y})}
 const uniq={};scales.forEach(s=>uniq[s.ft]=(uniq[s.ft]||0)+1);
 const main=scales.length?scales.reduce((a,b)=>b.ft>a.ft?b:a):null;
 const scaleAt=(x,y)=>{let b=null;for(const s of scales){if(s.ft===main.ft)continue;const dy=s.y-y,dx=s.x-x;if(dy>-10&&dy<500&&dx>-40&&dx<480&&(!b||dx+dy*.3<b.k))b={...s,k:dx+dy*.3}}return b||main};
 const no=sheetNumber(items,W,H);
 const hit=[];for(const i of items)for(const z of sizes(i.t))hit.push({...i,...z});
 let R=[],SG=[],ink=null,shp={circles:[],rects:[]};const views=items.filter(i=>i.src==='text'&&i.h>=9&&SHEET.test(i.t)&&i.x<W*.92).length;if(hit.length||views>1||items.some(i=>i.src==='text'&&titleText(i.t))){const ol=await page.getOperatorList();SG=segs(ol,OPS,M);shp=shapes(ol,OPS,M);if(hit.length)R=runs(SG);
  // coarse map of where there is linework or text, 4 cells per inch
  const g=18,nx=Math.ceil(W/g),ny=Math.ceil(H/g);ink={g,nx,ny,d:new Uint8Array(nx*ny)};const put=(x,y)=>{const a=Math.floor(x/g),b=Math.floor(y/g);if(a>=0&&b>=0&&a<nx&&b<ny)ink.d[b*nx+a]=1};
  for(const q of SG){const L=Math.hypot(q.a[0]-q.b[0],q.a[1]-q.b[1]),n=Math.ceil(L/(g/2))||1;for(let k=0;k<=n;k++)put(q.a[0]+(q.b[0]-q.a[0])*k/n,q.a[1]+(q.b[1]-q.a[1])*k/n)}
  for(const i of items)for(let x=i.x-i.hw+5;x<=i.x+i.hw-5;x+=g/2)for(let y=i.y-i.hh+5;y<=i.y+i.hh-5;y+=g/2)put(x,y)}
 const plan=items.some(i=>i.src==='text'&&i.x<W*.8&&/\bPLAN\b/i.test(i.t))||items.some(i=>i.src==='text'&&/\bPLAN\b/i.test(i.t));
 for(const h of hit){h.main=!scales.length||scaleAt(h.x,h.y).ft===main.ft;h.exist=/EXIST/i.test(h.t);h.note=/POINT LOAD|BEYOND/i.test(h.t);
  h.bare=h.t.replace(/\bTYP(?:ICAL)?\.?\b/gi,'').replace(/^\s*\(\s*\d{1,3}\s*\)\s*/,'').replace(/^\s*\d{1,3}\s*-\s*/,'').replace(/\s*\(\s*\d{1,3}\s*\)\s*$/,'').replace(/[^A-Z0-9]/gi,'').length<=h.size.replace(/[^A-Z0-9]/gi,'').length+2;
  h.c=h.kind==='beam'&&h.bare&&h.main?near(h,R):[];if(h.kind==='beam'&&!h.bare&&h.main&&!h.exist)h.tips=leader(h,SG)}
 const line=r=>{const P=q=>[r.ux*q-r.uy*r.off,r.uy*q+r.ux*r.off];return{w:r.w,gaps:r.gaps,ad:r.ad,long:r.long,pt:r.e-r.s,a:P(r.s),b:P(r.e)}};
 const levels=[];for(const i of items)for(const e of elevations(i.t))if(e.type)levels.push({...e,x:i.x,y:i.y});
 // multiline: a bare signed elevation value inherits the label line just above it
 const elLabel=t=>{const u=clean(t).toUpperCase();return parseLen(u)==null&&!DIM.test(u)&&/\bT\s*\/\s*(?:FF|FTG|SLAB|STEEL|SUB|FIN|DECK)|TOP\s+OF|SUBFLOOR|FIN(?:ISHED)?\s+FLOOR|\bF\.?\s*F\b/.test(u)};
 for(const b of items){const v=parseLen(clean(b.t));if(v==null||elevations(b.t).some(e=>e.type))continue;
  const L=items.filter(i=>i!==b&&elLabel(i.t)&&Math.abs(i.x-b.x)<90&&b.y-i.y>2&&b.y-i.y<i.hh*6).sort((a,c)=>(b.y-a.y)-(b.y-c.y))[0];
  if(!L)continue;const P0=clean(L.t).toUpperCase(),type=levelType(P0)||'FIN';
  levels.push({type,label:clean(L.t),ft:v,txt:clean(L.t)+' '+clean(b.t),datum:(/\bDATUM\s*([A-Z0-9]+)/.exec(P0)||[])[1]||'',sub:type==='SUB',x:b.x,y:b.y});
 }
 return{W,H,no,plan,ink,scaleAt,items,marks,scales,hit,main,shapes:shp,levels,runs:R.filter(r=>r.gaps>=2&&r.e-r.s>36).map(line)};
}
const FT=/(\d+)'\s*-?\s*(?:(\d+)(?![\d\/]))?\s*(?:(\d+)\/(\d+))?\s*"?\s*$/;
// ---- sheet names, view titles, section bubbles ----
const skey=t=>t.toUpperCase().replace(/[\s\-]/g,'').replace(/^([A-Z]+)0+(?=\d)/,'$1');
const printedOf=p=>p.printed??p.name??('Page '+(p.n??p.page));
function sheetMeta(P){
 const ks=P.map(p=>skey(printedOf(p))),cnt={};ks.forEach(k=>cnt[k]=(cnt[k]||0)+1);const seen={},out=new Map();
 for(const p of P){const printed=printedOf(p),key=skey(printed),n=(seen[key]=(seen[key]||0)+1),dupe=cnt[key]>1,label=dupe?`${printed} (page ${p.n??p.page})`:printed,legacy=dupe&&n>1?label:printed;
  out.set(p.n??p.page,{printed,key,uid:'p'+(p.n??p.page),page:p.n??p.page,label,legacy,dup:dupe})}
 return out;
}
const VIDSRC='(?:\\d{1,2}[A-Z]{1,2}|[A-Z]{1,2}\\d{1,2}|\\d{1,2}|[A-Z]{1,2})';
const VIDRX=new RegExp('^'+VIDSRC+'$');
const SLASHREF=new RegExp('\\b('+VIDSRC+')\\s*\\/\\s*([A-Z]{1,3}[ \\-.]?\\d{1,3}(?:[.\\-]\\d{1,3})?[A-Z]?)\\b','g');
const isVid=t=>VIDRX.test(clean(t).toUpperCase());
const vidTok=t=>{const m=new RegExp('^('+VIDSRC+')\\s*(\\/)?$').exec(clean(t).toUpperCase());return m?{id:m[1],slash:!!m[2]}:null};
const sheetTok=t=>{const m=/^(\s*\/\s*)?([A-Z]{1,3}[ \-.]?\d{1,3}(?:[.\-]\d{1,3})?[A-Z]?)$/.exec(clean(String(t??'')).toUpperCase());return m?{id:m[2],slash:!!m[1]}:null};
function nav(P,idx){
 const meta=sheetMeta(P),metaOf=p=>meta.get(p.n??p.page),by=new Map();
 P.forEach(p=>{const m=metaOf(p);let a=by.get(m.key);if(!a)by.set(m.key,a=[]);a.push({p,meta:m})});
 const known=t=>SHEET.test(t);
 const sheets=[],links=[];
 for(const p of P){const W=p.W,H=p.H,ht=i=>i.h||Math.min(i.hh*2-10,40),views=[];p.refs=[];
  const pm=metaOf(p);
  const no=p.items.filter(i=>i.src==='text'&&skey(i.t)===pm.key&&i.x>W*.8&&i.y>H*.75).sort((a,b)=>b.h-a.h)[0];
  for(const r of p.items){if(r===no||!SHEET.test(r.t)||!known(r.t))continue;const h=ht(r);
   const num=p.items.filter(n=>n!==r&&isVid(n.t)&&Math.abs(n.x-r.x)<Math.max(h*1.1,7)&&r.y-n.y>h*.5&&r.y-n.y<h*2.6).sort((a,b)=>(r.y-a.y)-(r.y-b.y))[0];
   if(!num)continue;const own=skey(r.t)===pm.key;
   // a view title has words of about the same size just right of its bubble
   const T=own?p.items.filter(t=>t.src==='text'&&t.h>=h*.95&&titleText(t.t)&&!SHEET.test(t.t)&&t.x-t.hw>r.x&&t.x-t.hw-r.x<h*5&&Math.abs(t.y-(num.y+r.y)/2)<h*1.8).sort((a,b)=>a.y-b.y):[];
   if(T.length&&h>=9)views.push({n:num.t,title:[...new Set(T.map(t=>t.t))].join(' '),x:r.x,y:(num.y+r.y)/2,h,x1:Math.max(...T.map(t=>t.x+t.hw))});
   else p.refs.push({n:num.t,k:skey(r.t),box:[r.x-Math.max(r.hw,h*1.7),num.y-h*1.3,r.x+Math.max(r.hw,h*1.7),r.y+h*1.2]})}
  // standalone numbered view titles: a bubble number with title text beside it and
  // circle/scale support, but no repeated sheet id; inherit this sheet's id
  const hl=i=>(i.ad>45&&i.ad<135?i.hh:i.hw)-5,beside=(n,t)=>{const rad=n.ad*Math.PI/180,ux=Math.cos(rad),uy=Math.sin(rad),dx=t.x-n.x,dy=t.y-n.y,along=dx*ux+dy*uy,perp=Math.abs(-dx*uy+dy*ux);return{along,perp,edge:along-hl(t)}};
  for(const n of p.items){if(n.src!=='text'||n===no||!isVid(n.t))continue;
   if(views.some(v=>v.n===n.t&&Math.hypot(v.x-n.x,v.y-n.y)<n.h*3))continue;if(p.refs.some(r=>r.n===n.t&&Math.hypot((r.box[0]+r.box[2])/2-n.x,(r.box[1]+r.box[3])/2-n.y)<n.h*4))continue;
   const T=p.items.filter(t=>t.src==='text'&&t!==n&&t.h>=n.h*.8&&titleText(t.t)&&!SHEET.test(t.t)&&beside(n,t).perp<n.h*2&&beside(n,t).edge>-n.h*1.2&&beside(n,t).edge<n.h*6).sort((a,b)=>beside(n,a).edge-beside(n,b).edge);
   if(!T.length)continue;
   const circ=p.shapes&&p.shapes.circles.find(c=>Math.abs(c.x-n.x)<n.h*.9&&Math.abs(c.y-n.y)<n.h*.9&&c.r>=n.h*.5&&c.r<=n.h*2.4);
   const hasScale=p.scales.some(s=>s.x>n.x-n.h*2&&s.x<n.x+n.h*12&&s.y<n.y-n.h*3&&s.y>n.y-n.h*9);
   if(!circ&&!hasScale)continue;
   views.push({n:n.t,title:[...new Set(T.map(t=>t.t))].join(' '),x:n.x,y:n.y,h:n.h,x1:Math.max(...T.map(t=>t.x+t.hw)),standalone:1})}
  for(const i of p.items){for(const m of i.t.toUpperCase().matchAll(new RegExp(SLASHREF.source,'g')))if(known(m[2]))p.refs.push({n:m[1],k:skey(m[2]),box:[i.x-i.hw,i.y-i.hh,i.x+i.hw,i.y+i.hh]});
   const m=/\bSEE (?:SHEET|DWG\.?|DRAWING|PLAN|PAGE)\s+([A-Z]{1,3}[ \-.]?\d{1,3}(?:[.\-]\d{1,3})?[A-Z]?)\b/.exec(i.t.toUpperCase());if(m&&known(m[1]))p.refs.push({n:'',k:skey(m[1]),box:[i.x-i.hw,i.y-i.hh,i.x+i.hw,i.y+i.hh]})}
  // rotated match-line references: "n / SHEET" split across runs along a rotated axis
  for(const r of p.items){if(r.src!=='text'||r.ad<60||r.ad>120||r===no)continue;const rt=sheetTok(r.t);if(!rt||!known(rt.id))continue;
   if(p.refs.some(x=>x.k===skey(rt.id)&&Math.hypot((x.box[0]+x.box[2])/2-r.x,(x.box[1]+x.box[3])/2-r.y)<r.h*3))continue;
   const rad=r.ad*Math.PI/180,ux=Math.cos(rad),uy=Math.sin(rad),along=(a,b)=>(b.x-a.x)*ux+(b.y-a.y)*uy,perp=(a,b)=>Math.abs(-(b.x-a.x)*uy+(b.y-a.y)*ux);
   const num=p.items.filter(n=>n.src==='text'&&n!==r&&vidTok(n.t)&&perp(r,n)<Math.max(r.h*1.4,9)&&Math.abs(along(n,r))>r.h*.4&&Math.abs(along(n,r))<r.h*3.2).sort((a,b)=>Math.abs(along(a,r))-Math.abs(along(b,r)))[0];
   if(!num)continue;
   p.refs.push({n:vidTok(num.t).id,k:skey(rt.id),box:[Math.min(r.x,num.x)-Math.max(r.hw,num.hw),Math.min(r.y,num.y)-Math.max(r.hh,num.hh),Math.max(r.x,num.x)+Math.max(r.hw,num.hw),Math.max(r.y,num.y)+Math.max(r.hh,num.hh)]})}
  // split horizontal references: view id, optional slash run, sheet id
  for(const r of p.items){if(r.src!=='text'||r===no)continue;const rt=sheetTok(r.t);if(!rt||!known(rt.id))continue;
   for(const n of p.items){if(n===r||n.src!=='text')continue;const vt=vidTok(n.t);if(!vt||!(n.x<r.x))continue;
    if(Math.abs(n.y-r.y)>Math.max(n.h||0,r.h||0)*1.6||r.x-n.x>Math.max((r.h||12)*10,160))continue;
    const sl=p.items.find(q=>q.src==='text'&&q!==n&&q!==r&&/^\/+$/.test(clean(q.t))&&Math.abs(q.y-r.y)<Math.max(q.h||0,r.h||0)*1.6&&q.x>Math.min(n.x,r.x)&&q.x<Math.max(n.x,r.x));
    if(!(rt.slash||vt.slash||sl))continue;
    const ks=skey(rt.id),box=[Math.min(n.x-n.hw,r.x-r.hw),Math.min(n.y-n.hh,r.y-r.hh),Math.max(n.x+n.hw,r.x+r.hw),Math.max(n.y+n.hh,r.y+r.hh)].map(Math.round);
    if(p.refs.some(x=>x.k===ks&&x.n===vt.id&&Math.abs(((x.box[0]+x.box[2])/2)-((box[0]+box[2])/2))<30&&Math.abs(((x.box[1]+x.box[3])/2)-((box[1]+box[3])/2))<30))continue;
    p.refs.push({n:vt.id,k:ks,box});}}
  // each view owns the space above its title, up to the next title over, right, and the title block
  const tb=no?Math.min(no.x-100,W*.94):W*.94;
  for(const v of views){const m=v.h*1.9,right=views.filter(o=>o!==v&&Math.abs(o.y-v.y)<v.h*3&&o.x>v.x+20).map(o=>o.x-m),x1=Math.min(tb,...right),x0=Math.max(10,v.x-m);
   const up=views.filter(o=>o!==v&&o.y<v.y-v.h*3&&o.x-m<x1-20&&Math.max(o.x1,o.x+200)>x0+20).map(o=>o.y+o.h*2.2);v.box=[x0,Math.max(10,...up),x1,v.y+v.h*2]}
  // trim: climb from the title until the first blank band, then pull in the sides
  for(const v of views){const big=/PLAN\b|ELEVATION/.test(v.title)&&!/DETAIL/.test(v.title);let[x0,y0,x1,y1]=v.box;
   if(big){if(y1-y0<H*.35)y0=10;v.box=[x0,y0,x1,y1];continue}if(!p.ink)continue;
   const{g,nx,d}=p.ink,A=Math.floor(x0/g),lim=Math.floor(y0/g),low=Math.floor((v.y-v.h*1.6)/g),bg=views.filter(o=>o!==v&&/PLAN\b|ELEVATION/.test(o.title)&&!/DETAIL/.test(o.title)&&o.x>v.x1).map(o=>o.x-o.h*1.9);x1=Math.min(x1,...bg);let B=Math.floor(x1/g)-1,top=lim,gap=false;
   const climb=()=>{let blank=0,got=0;top=low;gap=false;for(let r=low;r>=lim;r--){let c=0;for(let a=A;a<=B;a++)c+=d[r*nx+a];if(c){got++;blank=0;top=r}else if(++blank>=2&&got>=5){gap=true;break}}};
   const side=()=>{let blank=0,last=B;const t=Math.floor(v.x1/g);for(let a=A;a<=B;a++){let c=0;for(let r=top;r<=low;r++)c+=d[r*nx+a];if(c){last=a;blank=0}else if(++blank>=3&&a>t+1){break}}B=Math.max(last,t)};
   climb();side();climb();side();v.gap=gap;v.box=[x0,Math.max(y0,top*g-12),Math.min(x1,Math.max(v.x1+20,(B+1)*g+14)),y1]}
  // no blank band found: use the height of the details beside it, or a sensible cap
  for(const v of views){if(v.gap===undefined)continue;const b=v.box,hh=b[3]-b[1],sib=views.filter(o=>o!==v&&o.gap&&Math.abs(o.y-v.y)<v.h*3).map(o=>o.box[3]-o.box[1]),m=sib.length?Math.max(...sib):0,n=sib.filter(q=>q*2<hh).length;
   if(m&&n===sib.length&&n>1){b[1]=b[3]-m;continue}if(b[2]-b[0]>W*.6)b[2]=Math.max(v.x1+20,b[0]+864);if(hh>H*.62)b[1]=b[3]-Math.max(504,(b[2]-b[0])*.9)}
  views.sort((a,b)=>a.n.localeCompare(b.n,'en',{numeric:true}));p.views=views;
  const tt=no&&p.items.filter(t=>t.src==='text'&&titleText(t.t)&&!ADDR.test(t.t)&&!ELEV.test(t.t)&&t.y<no.y&&no.y-t.y<130&&Math.abs(t.x-no.x)<150).sort((a,b)=>b.h-a.h||(no.y-a.y)-(no.y-b.y))[0];
  sheets.push({page:p.n??p.page,s:pm.label,label:pm.label,legacy:pm.legacy,printed:pm.printed,key:pm.key,uid:pm.uid,title:tt?tt.t:(idx?.get(pm.key)?.title||''),views:views.map(v=>({n:v.n,title:v.title,box:v.box.map(Math.round)}))})}
 for(const p of P)for(const r of p.refs){const b=r.box.map(Math.round),pg=p.n??p.page;if(links.some(l=>l.page===pg&&l.n===r.n&&l.k===r.k&&Math.abs(l.box[0]-b[0])<6&&Math.abs(l.box[1]-b[1])<6))continue;
  const src=metaOf(p),cands=by.get(r.k)||[];
  if(!cands.length){links.push({page:pg,s:src.label,printed:src.printed,n:r.n,k:r.k,box:b,to:0,toS:r.k,at:null,bad:'sheet',cands:[]});continue}
  if(cands.length>1){links.push({page:pg,s:src.label,printed:src.printed,n:r.n,k:r.k,box:b,to:0,toS:r.k,at:null,bad:'amb',cands:cands.map(c=>({page:c.p.n??c.p.page,label:c.meta.label,printed:c.meta.printed}))});continue}
  const {p:q,meta:qm}=cands[0],vs=r.n?q.views.filter(v=>v.n===r.n):[];
  if(r.n&&!vs.length){links.push({page:pg,s:src.label,printed:src.printed,n:r.n,k:r.k,box:b,to:0,toS:qm.label,at:null,bad:'view',cands:[{page:q.n??q.page,label:qm.label,printed:qm.printed}]});continue}
  if(r.n&&vs.length>1){links.push({page:pg,s:src.label,printed:src.printed,n:r.n,k:r.k,box:b,to:0,toS:qm.label,at:null,bad:'amb',cands:vs.map(v=>({page:q.n??q.page,label:qm.label,printed:qm.printed,view:v.n,title:v.title}))});continue}
  const v=vs.length?vs[0]:null;
  links.push({page:pg,s:src.label,printed:src.printed,n:r.n,k:r.k,box:b,to:q.n??q.page,toS:qm.label,at:v?v.box.map(Math.round):null,bad:''})}
 return{sheets,links};
}
// pages: [{name, ...readPage()}] in order
function build(P,opts){
 // heaviest line weight that several callouts sit beside = the beam line weight
 const tally={};P.forEach(p=>p.hit.forEach(h=>{if(h.c[0]){const w=h.c[0].w.toFixed(1);tally[w]=(tally[w]||0)+1}}));
 const ws=Object.entries(tally).map(([w,n])=>[+w,n]),top=Math.max(0,...ws.map(x=>x[1])),heavy=Math.max(0,...ws.filter(x=>x[1]>=Math.min(3,top)).map(x=>x[0]));
 const seen={};P.forEach(p=>{p.set=new Set(p.items.map(i=>i.t).filter(t=>t.length>3));p.set.forEach(t=>seen[t]=(seen[t]||0)+1)});
 P.forEach(p=>{p.set=new Set([...p.set].filter(t=>seen[t]<=Math.max(2,P.length*.4)))});
 // a bare section callout beside a closed column symbol (rectangle/circle) and no
 // beam line is a column candidate, kept reviewable (HSS alone is not proof)
 for(const p of P){if(!p.plan)continue;
  const Ss=[];for(const r of (p.shapes?.rects||[]))Ss.push({x:(r.x0+r.x1)/2,y:(r.y0+r.y1)/2,w:r.x1-r.x0,h:r.y1-r.y0});for(const c of (p.shapes?.circles||[]))Ss.push({x:c.x,y:c.y,w:c.r*2,h:c.r*2});
  for(const h of p.hit){if(h.kind!=='beam'||!h.bare||h.exist||h.note||!h.main)continue;
   if(h.c&&h.c[0])continue;
   const s=Ss.find(s=>s.w>6&&s.h>6&&s.w<300&&s.h<300&&Math.hypot(s.x-h.x,s.y-h.y)<Math.max(h.h*5,80));
   if(s){h.kind='col';h.sym=1;h.ft=null;h.a=null;h.b=null;h.c=[]}}}
 for(const p of P)for(const h of p.hit){const r=h.c.find(r=>r.w>=heavy*.85);if(r&&p.main&&p.plan&&!h.exist){h.ft=r.pt/72*p.main.ft;h.a=r.a;h.b=r.b}}
 const WOOD=/LVL|\b2X\d|TRUSS|GLULAM|PSL|LSL/i;
 for(const p of P){p.loose=[];if(!p.plan||!p.main||!heavy||!p.hit.some(h=>h.ft))continue;
  const same=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<4,used=p.hit.filter(h=>h.ft);
  const free=p.runs.filter(r=>r.w>=heavy*.85&&r.w<=heavy*1.2&&r.gaps>=3&&r.pt<p.W*.6&&!used.some(h=>same(h.a,r.a)&&same(h.b,r.b))).filter(r=>{
   const mx=(r.a[0]+r.b[0])/2,my=(r.a[1]+r.b[1])/2;if(p.scaleAt(mx,my).ft!==p.main.ft)return false;
   const ux=(r.b[0]-r.a[0])/r.pt,uy=(r.b[1]-r.a[1])/r.pt;r.side=(x,y)=>[(x-r.a[0])*ux+(y-r.a[1])*uy,Math.abs((y-r.a[1])*ux-(x-r.a[0])*uy)];
   return !p.items.some(i=>{if(!WOOD.test(i.t))return false;const[q,o]=r.side(i.x,i.y);return q>-10&&q<r.pt+10&&o<60})});
  for(const h of p.hit){if(h.ft||h.kind!=='beam'||!h.bare||!h.main||h.unk||h.exist)continue;let b=null;
   for(const r of free){if(r.taken)continue;let da=Math.abs(r.ad-h.ad);if(Math.min(da,180-da)>2)continue;const[q,o]=r.side(h.x,h.y);if(q>-20&&q<r.pt+20&&o<130&&(!b||o<b.o))b={r,o}}
   if(b){b.r.taken=1;h.ft=b.r.pt/72*p.main.ft;h.a=b.r.a;h.b=b.r.b;h.guess=1}}
  // a note whose leader lands on a beam tagged with another size
  const to=(h,t)=>{const L=Math.hypot(h.b[0]-h.a[0],h.b[1]-h.a[1]),ux=(h.b[0]-h.a[0])/L,uy=(h.b[1]-h.a[1])/L,q=(t[0]-h.a[0])*ux+(t[1]-h.a[1])*uy;return q>-6&&q<L+6?Math.abs((t[1]-h.a[1])*ux-(t[0]-h.a[0])*uy):1e9};
  for(const n of p.hit)for(const t of n.tips||[]){const c=p.hit.filter(h=>h.ft&&!h.unk&&to(h,t)<16);if(c.length&&!c.some(h=>h.size===n.size)&&!p.hit.some(h=>h.bare&&h.size===n.size&&Math.hypot(h.x-t[0],h.y-t[1])<80))c.sort((a,b)=>to(a,t)-to(b,t))[0].conf=n.size}
  // two tags on one line: same size counts once, different sizes is a conflict
  const on=p.hit.filter(h=>h.ft);on.forEach((h,i)=>{for(const g of on.slice(0,i)){if(g.dup||!(same(g.a,h.a)&&same(g.b,h.b)||same(g.a,h.b)&&same(g.b,h.a)))continue;if(g.size!==h.size&&!g.unk&&!h.unk)g.conf=h.size;h.dup=1;break}});
  p.loose=free.filter(r=>!r.taken)}
 const metas=sheetMeta(P),metaOf=p=>metas.get(p.n??p.page);
 const itemSuspects=[];
 for(const p of P){const pm=metaOf(p);for(const i of p.items)for(const s of suspects(i.t))itemSuspects.push({s:pm.label,page:p.n??p.page,x:Math.round(i.x),y:Math.round(i.y),b:[Math.round(i.hw||30),Math.round(i.hh||12)],text:i.t,size:s.text,reason:s.reason,detail:s.reason==='partial'?'Partially parsed steel callout':'Suspected steel callout not recognized'})}
 const suspectPages=new Set(itemSuspects.map(a=>a.page));
 const sheets=P.filter(p=>p.hit.length||suspectPages.has(p.n??p.page)).map(p=>{const m=metaOf(p),hitsPlan=p.hit.some(h=>!h.exist&&!h.note&&h.main&&(h.ft||h.kind==='col'||h.kind==='beam'&&h.bare&&!h.unk)),audit=suspectPages.has(p.n??p.page);
  return{p,s:m.label,label:m.label,legacy:m.legacy,printed:m.printed,key:m.key,uid:m.uid,page:p.n??p.page,plan:!!(p.plan&&hitsPlan),audit,scale:p.main&&p.main.txt}});
 for(const b of sheets)if(b.plan)for(const a of sheets){if(a===b||!a.plan||a.rep||!a.p.main||!b.p.main||a.p.main.ft>=b.p.main.ft)continue;let n=0;b.p.set.forEach(t=>a.p.set.has(t)&&n++);if(n/b.p.set.size>.5){b.rep=a.s;break}}
 const rows=[],planSizes=new Set(),pos=h=>{const o={x:Math.round(h.x),y:Math.round(h.y),b:[Math.round(h.hw||30),Math.round(h.hh||12)],...(h.a?{l:[...h.a,...h.b].map(Math.round)}:{})};if(h.q)Object.assign(o,{q:h.q,qt:h.qt,qf:h.qf,qp:h.qp});if(h.typ)o.typ=1;if(h.parts)o.parts=h.parts;if(h.t)o.t=h.t;return o};
 for(const q of sheets){if(!q.plan)continue;const g=new Map();
  for(const h of q.p.hit){if(!h.main||h.note||h.exist||h.dup||h.kind==='plate'||(h.kind==='beam'&&!h.bare)||(h.unk&&!h.ft))continue;
   const f=h.ft?Math.round(h.ft*48)/48:null,k=h.kind+'|'+h.size+'|'+f+(h.guess?'g':'')+(h.conf||'');let r=g.get(k);if(!r){g.set(k,r={s:q.s,page:q.page,size:h.size,kind:h.kind,f,q:0,at:[],...(h.unk?{unk:1}:{}),...(h.guess?{guess:1}:{}),...(h.conf?{conf:h.conf}:{}),...(h.sym?{sym:1}:{}),...(h.parts?{parts:h.parts,comp:h.comp}:{})});rows.push(r)}r.q++;r.at.push(pos(h));planSizes.add(h.size)}}
 for(const q of sheets)if(q.plan)for(const r of q.p.loose){const x=(r.a[0]+r.b[0])/2,y=(r.a[1]+r.b[1])/2;rows.push({s:q.s,page:q.page,size:'UNLABELED',kind:'beam',f:Math.round(r.pt/72*q.p.main.ft*48)/48,q:1,unk:1,loose:1,at:[{x:Math.round(x),y:Math.round(y),b:[8,8],l:[...r.a,...r.b].map(Math.round),t:'UNLABELED'}]})}
 const bp=[];for(const q of sheets)if(q.plan)for(const i of q.p.items)if(/^B\.?P\.?$/.test(i.t)&&(!q.p.main||q.p.scaleAt(i.x,i.y).ft===q.p.main.ft))bp.push({s:q.s,page:q.page,x:Math.round(i.x),y:Math.round(i.y),b:[Math.round(i.hw+4),Math.round(i.hh+3)]});
 const ref=new Map();
 for(const q of sheets)for(const h of q.p.hit){if(planSizes.has(h.size)||h.exist||h.note||h.unk)continue;let r=ref.get(h.size);if(!r){ref.set(h.size,r={s:q.s,page:q.page,size:h.size,kind:h.kind,f:null,q:0,ref:1,at:[pos(h)],...(h.parts?{parts:h.parts,comp:h.comp}:{})});rows.push(r)}}
 const W=opts&&opts.weight,audit=[],audSeen=new Set();
 const aud=o=>{const k=[o.page,o.reason,o.x,o.y,o.text,o.size].join('|');if(audSeen.has(k))return;audSeen.add(k);audit.push({id:'aud|'+k,...o})};
 for(const a of itemSuspects)aud(a);
 for(const r of rows){const a=r.at[0];if(!a)continue;
  if(r.unk)aud({s:r.s,page:r.page,x:a.x,y:a.y,b:a.b,text:a.t||(r.loose?'Beam line with no size':'HEADER'),size:r.loose?'UNLABELED':'HEADER',kind:r.kind,reason:r.loose?'unlabeled-beam':'unknown-size',detail:r.loose?'Beam line with no size callout':'Header without a size'});
  if(!r.unk&&W&&W(r.size)==null)for(const a of r.at)aud({s:r.s,page:r.page,x:a.x,y:a.y,b:a.b,text:a.t||r.size,size:r.size,kind:r.kind,reason:'missing-weight',detail:'No weight in the shape table for '+sectionKey(r.size)});
  const qf=qflags(r,()=>({}));
  if(qf.typ)aud({s:r.s,page:r.page,x:a.x,y:a.y,b:a.b,text:a.t||r.size,size:r.size,kind:r.kind,reason:'typ-note',detail:'TYP note; quantity kept at one per occurrence for review'});
  else if(qf.amb)aud({s:r.s,page:r.page,x:a.x,y:a.y,b:a.b,text:a.t||r.size,size:r.size,kind:r.kind,reason:'ambiguous-quantity',detail:'Repeated explicit quantities; not multiplied automatically'});
  else if(qf.mult)aud({s:r.s,page:r.page,x:a.x,y:a.y,b:a.b,text:a.t||r.size,size:r.size,kind:r.kind,reason:'multiplied-callout',detail:qf.parsed.length>1?'Explicit callout quantities '+qf.parsed.join(' + ')+' require review':'Explicit callout quantity '+qf.q+' requires review'});
 }
 audit.sort((a,b)=>(a.page||0)-(b.page||0)||a.y-b.y||a.x-b.x);
 const text=new Map(),mine=[],cnt=new Map();let n=0;
 for(const p of P){const pm=metaOf(p),label=pm.label;for(const i of p.items){if(i.t.length<3)continue;n++;let t=text.get(i.t);if(!t)text.set(i.t,t={});t[label]=(t[label]||0)+1}
  for(const m of p.marks){n++;const l=FT.test(m.t)?m.t.replace(FT,'').trim():'',z=sizes(m.t)[0],o={s:label,printed:pm.printed,sub:m.sub,c:m.t,l:'',d:'',by:m.who,n:null,f:null};
   if(l&&z){o.l=l;o.c=FT.exec(m.t)[0]}
   else if(/^(HSS|PIPE|W\d|\d[\d\-\/]*" DIA)/i.test(m.t)&&m.t.length<32){const k=label+'|'+m.t,e=cnt.get(k);if(e){e.n++;continue}o.l=m.t;o.sub='Count';o.n=1;cnt.set(k,o)}
   mine.push(o)}}
 const marks=[];for(const p of P){const pm=metaOf(p),k=new Set();for(const h of p.hit){if(h.unk)continue;const id=h.size+Math.round(h.x)+'|'+Math.round(h.y);if(k.has(id))continue;k.add(id);const same=p.hit.filter(o=>o.x===h.x&&o.y===h.y&&!o.unk);if(same[0]!==h)continue;
  marks.push({page:p.n??p.page,s:pm.label,printed:pm.printed,kind:h.kind,size:same.map(o=>o.size).join(', '),...pos(h),...(h.ft?{f:Math.round(h.ft*48)/48}:{})})}}
 const idx=drawingIndex(P),NAV=nav(P,idx);
 const explicit=l=>/\bEL(?:EV)?\.?|[+-]\d+\s*'|\bDATUM\b|\bT\s*\/\s*\w/.test(l.txt||'');
 const levels=[];for(const p of P){const pm=metaOf(p);for(const l of (p.levels||[]))levels.push({...l,sheet:pm.label,printed:pm.printed,uid:pm.uid,page:p.n??p.page,view:(p.views||[]).find(v=>l.x>=v.box[0]&&l.x<=v.box[2]&&l.y>=v.box[1]&&l.y<=v.box[3])?.title||'',conf:explicit(l)?'high':'low'})}
 // group duplicate elevations only when datum, semantic type and local name agree
 const lvKey=l=>Math.round(l.ft*48)/48+'|'+(l.type||'')+'|'+(l.datum||'')+'|'+clean(String(l.label||'')).toUpperCase();
 const groups=new Map();for(const l of levels){const k=lvKey(l);let g=groups.get(k);if(!g){g={key:k,ft:l.ft,type:l.type,label:l.label,datum:l.datum,occ:[]};groups.set(k,g)}g.occ.push(l);if(l.datum&&!g.datum)g.datum=l.datum;if(!g.type&&l.type)g.type=l.type}
 const levelGroups=[...groups.values()].map(g=>{const sheets=[...new Set(g.occ.map(l=>l.sheet))];return{key:g.key,ft:Math.round(g.ft*48)/48,type:g.type,label:g.occ.slice().sort((a,b)=>(b.label||'').length-(a.label||'').length)[0].label,datum:g.datum,n:g.occ.length,sheets,conf:sheets.length>1||g.occ.some(l=>l.conf==='high')?'high':'low',occ:g.occ}}).sort((a,b)=>a.ft-b.ft||String(a.label).localeCompare(String(b.label)));
 // stable preliminary column marks, top-to-bottom by sheet then position
 const cols=rows.filter(r=>r.kind==='col').sort((a,b)=>(a.page||0)-(b.page||0)||(a.at[0]?.y||0)-(b.at[0]?.y||0)||(a.at[0]?.x||0)-(b.at[0]?.x||0));cols.forEach((r,i)=>{r.mark='C'+(i+1)});
 // project level index (rounded value -> sheets where it appears) for cross-sheet corroboration
 const proj=new Map();for(const p of P){const pm=metaOf(p);for(const l of (p.levels||[]))if(l.type){const k=Math.round(l.ft*48)/48+'|'+(l.type||'')+'|'+(l.datum||'')+'|'+clean(String(l.label||'')).toUpperCase();let g=proj.get(k);if(!g)proj.set(k,g={ft:l.ft,type:l.type,label:l.label,sheets:new Set()});g.sheets.add(pm.label)}}
 // evidence-based column height proposals: nearby elevation levels on the same sheet
 const viewBox=(p,x,y)=>{const v=(p.views||[]).find(v=>x>=v.box[0]&&x<=v.box[2]&&y>=v.box[1]&&y<=v.box[3]);return v?v.box:null};
 for(const r of rows){if(r.kind!=='col')continue;const p=P[r.page-1];if(!p||!(p.levels||[]).some(l=>l.type))continue;const pm=metaOf(p);
  const lv=p.levels.filter(l=>l.type),R=r.ref?420:240,seen=new Set(),near=[];
  for(const a of r.at){const bx=viewBox(p,a.x,a.y);
   for(const l of lv){const k=lvKey(l);if(seen.has(k))continue;const inside=bx&&l.x>=bx[0]&&l.x<=bx[2]&&l.y>=bx[1]&&l.y<=bx[3];
    if(inside||Math.hypot(l.x-a.x,l.y-a.y)<=R){seen.add(k);near.push(l)}}}
  if(near.length<2)continue;const lo=near.reduce((a,b)=>b.ft<a.ft?b:a),hi=near.reduce((a,b)=>b.ft>a.ft?b:a);if(hi.ft===lo.ft)continue;
  const datums=[...new Set(near.map(l=>l.datum||''))],compat=datums.every(d=>!!d===!!datums[0])&&datums.length<=1,amb=near.length>2||datums.length>1||!compat,corr=l=>{const g=proj.get(lvKey(l));return g?g.sheets.size:1};
  r.prop={s:r.s,page:r.page,size:r.size,lower:{ft:lo.ft,type:lo.type,label:lo.label,datum:lo.datum||'',key:lvKey(lo)},upper:{ft:hi.ft,type:hi.type,label:hi.label,datum:hi.datum||'',key:lvKey(hi)},diff:Math.round((hi.ft-lo.ft)*48)/48,conf:amb?'low':near.length===2?'high':'med',amb,compatible:compat,datums,evidence:near.map(l=>({ft:l.ft,type:l.type,label:l.label,sheet:pm.label,printed:pm.printed,uid:pm.uid,page:p.n??p.page,x:l.x,y:l.y,txt:l.txt,datum:l.datum,sub:l.sub,key:lvKey(l),corr:corr(l)}))}}
 return{n,mine,text:[...text],levels,levelGroups,index:[...idx.values()],steel:{nav:NAV,marks,W:P[0]?.W,H:P[0]?.H,sheets:sheets.map(q=>({s:q.s,label:q.label,legacy:q.legacy,printed:q.printed,key:q.key,uid:q.uid,page:q.page,plan:!!q.plan,audit:!!q.audit,rep:q.rep||null,scale:q.scale})),rows,bp,audit}};
}
G.SteelReader={deduct,span,pieces,pieceAt,qflags,fingerprint,build,readPage,sizes,suspects,sectionKey,scaleOf,parseLen,elevations,clean,segs,shapes,runs,sheetId,skey,sheetNumber};
})(typeof window!=='undefined'?window:globalThis);
