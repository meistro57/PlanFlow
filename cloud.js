// Writes the steel reader's work into a PDF: clouds, highlights, links, bookmarks, page labels.
(function(G){
// scalloped outline in display points: [start, c1, c2, end]
function arcs(x0,y0,x1,y1){const P=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]],o=[];
 for(let i=0;i<4;i++){const a=P[i],b=P[(i+1)%4],L=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.round(L/16)),ux=(b[0]-a[0])/L,uy=(b[1]-a[1])/L,h=L/n*.62;
  for(let k=0;k<n;k++){const p=[a[0]+ux*L*k/n,a[1]+uy*L*k/n],q=[a[0]+ux*L*(k+1)/n,a[1]+uy*L*(k+1)/n];o.push([p,[p[0]+uy*h,p[1]-ux*h],[q[0]+uy*h,q[1]-ux*h],q])}}
 return o}
const TINT={beam:[1,.9,.25],col:[.45,.9,.55],plate:[1,.7,.35]};
/* job: { clouds:[{no,page,box,tag,subj,text}], marks:[{page,boxes:[[x0,y0,x1,y1]],kind,size,text}],
          links:[{page,box,to,at}], outline:[{t,page,at,kids,open}], labels:[name] }   toPdf(page,x,y) -> PDF space */
async function write(L,bytes,job,toPdf){
 const {PDFDocument,PDFName:N,PDFString:S,PDFHexString:X,PDFDict,PDFArray,PDFRef,StandardFonts}=L,d=await PDFDocument.load(bytes,{updateMetadata:false}),c=d.context,pages=d.getPages(),f=v=>+v.toFixed(2),MINE=N.of('SteelReader');
 const bb=pts=>{const a=pts.map(p=>p[0]),b=pts.map(p=>p[1]);return[f(Math.min(...a)),f(Math.min(...b)),f(Math.max(...a)),f(Math.max(...b))]};
 const rect=(n,b)=>bb([toPdf(n,b[0],b[1]),toPdf(n,b[2],b[3])]);
 // clear anything an earlier run left, so running twice never doubles up
 const old=new Map();
 pages.forEach((p,n)=>{const a=p.node.Annots(),keep=[];if(!a)return;for(let i=a.size()-1;i>=0;i--){const q=a.lookup(i);if(!(q instanceof PDFDict))continue;const t=q.lookup(N.of('T')),s=q.lookup(N.of('Subtype'));
  if(q.has(MINE)||(t&&t.decodeText&&t.decodeText()==='Steel reader')){
   const subtype=s?.asString?.();const selected=subtype==='/Link'?job.links!=null:subtype==='/Highlight'?job.marks!=null:job.clouds!=null;
   if(selected){a.remove(i);continue}
  }
  if(s===N.of('Link')){const r=q.lookup(N.of('Rect'));if(r instanceof PDFArray&&r.size()===4){const v=r.asArray().map(z=>c.lookup(z).asNumber());keep.push([Math.min(v[0],v[2]),Math.min(v[1],v[3]),Math.max(v[0],v[2]),Math.max(v[1],v[3])])}}}old.set(n+1,keep)});
 const now=S.fromDate(new Date()),red=[.84,.12,.08],R=red.join(' ');
 const form=(box,body,res)=>c.register(c.stream(body,{Type:'XObject',Subtype:'Form',FormType:1,BBox:box,Resources:res||{}}));
 const base=(subj,text)=>({Type:'Annot',T:X.fromText('Steel reader'),Subj:X.fromText(subj),Contents:X.fromText(text),M:now,CreationDate:now,F:4,SteelReader:true});
 const out={marks:0,links:0,kept:0,clouds:0};
 // highlights
 let gs;for(const k of job.marks||[]){const q=k.boxes.map(b=>rect(k.page,b)),r=bb(q.flatMap(v=>[[v[0],v[1]],[v[2],v[3]]])),col=TINT[k.kind]||TINT.beam;gs=gs||c.register(c.obj({Type:'ExtGState',BM:'Multiply',ca:1,CA:1}));
  const ap=form(r,`/G gs ${col.join(' ')} rg\n`+q.map(v=>`${v[0]} ${v[1]} ${f(v[2]-v[0])} ${f(v[3]-v[1])} re`).join('\n')+'\nf',{ExtGState:{G:gs}});
  pages[k.page-1].node.addAnnot(c.register(c.obj({...base({beam:'STEEL - Beam',col:'STEEL - Column',plate:'STEEL - Plate'}[k.kind],k.text),Label:X.fromText(k.size),Subtype:'Highlight',Rect:r,NM:S.of(`steel-h-${k.page}-${out.marks}`),QuadPoints:q.flatMap(v=>[v[0],v[3],v[2],v[3],v[0],v[1],v[2],v[1]]),C:col,CA:1,AP:{N:ap}})));out.marks++}
 // clouds
 const font=(job.clouds||[]).length?await d.embedFont(StandardFonts.HelveticaBold):null;
 for(const k of job.clouds||[]){const pg=pages[k.page-1],T=(x,y)=>toPdf(k.page,x,y).map(f),[x0,y0,x1,y1]=k.box,A=arcs(x0,y0,x1,y1),m=12,r1=bb([T(x0-m,y0-m),T(x1+m,y1+m)]);let s=`${R} RG 1.5 w 1 j\n`;
  A.forEach((q,i)=>{const z=q.map(p=>T(...p).join(' '));s+=(i?'':z[0]+' m\n')+`${z[1]} ${z[2]} ${z[3]} c\n`});s+='s';
  const nm=`steel-${k.no}-${k.page}-${Math.round(x0)}-${Math.round(y0)}`;
  const cloud=c.register(c.obj({...base(k.subj,k.text),Subtype:'Polygon',IT:'PolygonCloud',Rect:r1,NM:S.of(nm),Vertices:[[x0,y0],[x1,y0],[x1,y1],[x0,y1]].flatMap(p=>T(...p)),C:red,BS:{Type:'Border',W:1.5,S:'S'},BE:{S:'C',I:1},AP:{N:form(r1,s)}}));
  const sz=10,tw=font.widthOfTextAtSize(k.tag,sz),ty=y0-11<sz+4?y1+11+sz:y0-11,o=T(x0,ty),e=T(x0+1,ty),u=T(x0,ty-1),r2=bb([T(x0-3,ty-sz-2),T(x0+tw+4,ty+4)]);
  const txt=`BT /Helv ${sz} Tf ${R} rg ${f(e[0]-o[0])} ${f(e[1]-o[1])} ${f(u[0]-o[0])} ${f(u[1]-o[1])} ${o[0]} ${o[1]} Tm (${k.tag.replace(/([()\\])/g,'\\$1')}) Tj ET`;
  const note=c.register(c.obj({...base(k.subj,k.tag),Subtype:'FreeText',Rect:r2,NM:S.of(nm+'-t'),DA:S.of(`${R} rg /Helv ${sz} Tf`),Rotate:pg.getRotation().angle,C:[],BS:{Type:'Border',W:0,S:'S'},IRT:cloud,RT:'Group',AP:{N:form(r2,txt,{Font:{Helv:font.ref}})}}));
  pg.node.addAnnot(cloud);pg.node.addAnnot(note);out.clouds++}
 // links go on last so they sit on top and take the click
 const dest=(to,at)=>{const r=pages[to-1].ref;return at?[r,N.of('FitR'),...rect(to,at)]:[r,N.of('Fit')]};
 for(const k of job.links||[]){const r=rect(k.page,k.box),cx=(r[0]+r[2])/2,cy=(r[1]+r[3])/2;
  if((old.get(k.page)||[]).some(o=>{const w=Math.min(o[2],r[2])-Math.max(o[0],r[0]),h=Math.min(o[3],r[3])-Math.max(o[1],r[1]);return w>0&&h>0&&w*h>.45*Math.min((r[2]-r[0])*(r[3]-r[1]),(o[2]-o[0])*(o[3]-o[1]))})){out.kept++;continue}
  pages[k.page-1].node.addAnnot(c.register(c.obj({Type:'Annot',Subtype:'Link',Rect:r,Border:[0,0,1],C:[.1,.4,.85],H:'I',F:4,SteelReader:true,Dest:dest(k.to,k.at)})));out.links++}
 // bookmarks: keep any that were already there, ours follow
 if(job.outline?.length){const cat=d.catalog,O=N.of('Outlines');let root=cat.lookup(O),rootRef=cat.get(O);const keep=[];
  if(root instanceof PDFDict){let r=root.get(N.of('First')),g=0;while(r&&g++<5000){const q=c.lookup(r);if(!(q instanceof PDFDict))break;if(!q.has(MINE))keep.push(r);r=q.get(N.of('Next'))}}
  rootRef=c.nextRef();
  const build=(list,parent)=>{const refs=list.map(()=>c.nextRef());list.forEach((k,i)=>{const o={Title:X.fromText(k.t),Parent:parent,SteelReader:true};if(k.page)o.Dest=dest(k.page,k.at);if(i)o.Prev=refs[i-1];if(i<refs.length-1)o.Next=refs[i+1];if(k.bold)o.F=2;
    if(k.kids?.length){const z=build(k.kids,refs[i]);o.First=z[0];o.Last=z[z.length-1];o.Count=k.open?z.length:-z.length}c.assign(refs[i],c.obj(o))});return refs};
  const all=[...keep,...build(job.outline,rootRef)];
  all.forEach((r,i)=>{const q=c.lookup(r);q.set(N.of('Parent'),rootRef);if(i)q.set(N.of('Prev'),all[i-1]);else q.delete(N.of('Prev'));if(i<all.length-1)q.set(N.of('Next'),all[i+1]);else q.delete(N.of('Next'))});
  c.assign(rootRef,c.obj({Type:'Outlines',First:all[0],Last:all[all.length-1],Count:all.length}));cat.set(O,rootRef);cat.set(N.of('PageMode'),N.of('UseOutlines'))}
 if(job.labels?.length)d.catalog.set(N.of('PageLabels'),c.obj({Nums:job.labels.flatMap((t,i)=>[i,{P:X.fromText(t)}])}));
 return{bytes:await d.save({useObjectStreams:true}),...out};
}
G.VerifyClouds={arcs,write,TINT};
})(typeof window!=='undefined'?window:globalThis);
