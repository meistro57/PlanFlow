// Reads Advance Steel shop drawings: the parts table and the title block.
(function(G){
const clean=s=>(s||'').replace(/\s+/g,' ').trim();
const feet=s=>{const m=/^(?:(\d+)'\s*-?\s*)?(?:(\d+)(?![\d\/]))?\s*(?:(\d+)\/(\d+))?\s*"?$/.exec(clean(s));return m&&(m[1]||m[2]||m[3])?+(m[1]||0)+((+m[2]||0)+(m[3]?m[3]/m[4]:0))/12:null};
const inch=s=>{const f=feet(s);return f==null?null:f*12};
const num=s=>{const v=parseFloat(clean(s).replace(/,/g,''));return isFinite(v)?v:null};
const COL=[['mark',/^(mark|part ?mark|piece ?mark|pos\.?)$/i],['qty',/^(quantity|qty\.?|pcs\.?|no\.?)$/i],['desc',/^(description|profile|section|size|shape)$/i],['len',/^length$/i],['grade',/^(grade|material|matl\.?)$/i],['wt',/^(part|unit|each|single) ?(weight|wt\.?)$/i],['tot',/^total ?(weight|wt\.?)$/i]];
const LAB={project:/^project\s*:$/i,projectNo:/^project no\.?\s*:$/i,customer:/^customer\s*:$/i,status:/^status\s*:$/i,coating:/^(coating|finish)\s*:$/i,date:/^date\s*:$/i,weld:/^weld\s*:$/i,holes:/^holes\s*:$/i,phase:/^phase\s*:$/i};
// where a 4" x 1" stamp fits: just above the revision block, or the nearest clear space
function spot(W,H,T,S,rev){const z=Math.max(.7,Math.min(3,H/792)),w=288*z,h=72*z,m=4*z;
 const free=(x,y)=>x>30*z&&y>30*z&&x+w<W-30*z&&y+h<H-30*z&&!T.some(t=>t.bb[0]<x+w+m&&t.bb[2]>x-m&&t.bb[1]<y+h+m&&t.bb[3]>y-m)&&!S.some(s=>{let a=0,b=1;const d=[s.b[0]-s.a[0],s.b[1]-s.a[1]];for(const[k,lo,hi]of[[0,x-1,x+w+1],[1,y-1,y+h+1]]){if(Math.abs(d[k])<1e-6){if(s.a[k]<lo||s.a[k]>hi)return false}else{let p=(lo-s.a[k])/d[k],q=(hi-s.a[k])/d[k];if(p>q)[p,q]=[q,p];a=Math.max(a,p);b=Math.min(b,q);if(a>b)return false}}return true});
 const px=rev?rev.x0+14*z:W-407*z,py=rev?rev.y-18*z-h:H*.55,c=[];for(let y=36*z;y<H-h-30*z;y+=14*z)for(let x=36*z;x<W-w-30*z;x+=24*z)c.push([x,y]);c.sort((a,b)=>Math.hypot(a[0]-px,a[1]-py)-Math.hypot(b[0]-px,b[1]-py));
 const g=[[px,py],...c].find(p=>free(...p));return{x:g?g[0]:px,y:g?g[1]:py,w,h,z,ok:!!g}}
async function readSheet(page,OPS){
 const v=page.getViewport({scale:1}),tc=await page.getTextContent(),T=[];
 for(const i of tc.items){const t=clean(i.str);if(!t)continue;const[a,b,c,d,e,f]=i.transform,n=Math.hypot(a,b)||1,p=v.convertToViewportPoint(e,f),q=v.convertToViewportPoint(e+a/n*i.width,f+b/n*i.width),h=Math.hypot(c,d);T.push({t,x0:Math.min(p[0],q[0]),x1:Math.max(p[0],q[0]),y:p[1],h,flat:Math.abs(p[1]-q[1])<1,bb:[Math.min(p[0],q[0])-(Math.abs(p[1]-q[1])<1?0:h),Math.min(p[1],q[1])-(Math.abs(p[1]-q[1])<1?h:0),Math.max(p[0],q[0]),Math.max(p[1],q[1])]})}
 const F=T.filter(t=>t.flat),heads=[];
 // a header row has at least mark, description and a weight or length on one line
 for(const m of F.filter(t=>COL[0][1].test(t.t))){const row=F.filter(t=>Math.abs(t.y-m.y)<3),H={};for(const t of row)for(const[k,r]of COL)if(!H[k]&&r.test(t.t))H[k]=t;if(H.desc&&H.qty&&(H.tot||H.wt||H.len))heads.push(H)}
 const out={W:v.width,H:v.height,asm:[],total:null,found:heads.length>0,warn:[],words:F.length,tb:{}};
 const S=T.length?G.SteelReader.segs(await page.getOperatorList(),OPS,v.transform):[];out.spot=spot(v.width,v.height,T,S,F.find(t=>/^rev\.?$/i.test(t.t)&&t.x0>v.width*.5));
 if(heads.length){
  for(const H of heads){const ks=COL.map(c=>c[0]).filter(k=>H[k]).sort((a,b)=>H[a].x0-H[b].x0),y0=H.mark.y,left=H[ks[0]].x0,right=H[ks[ks.length-1]].x1;
   // column edges from the ruled lines, or halfway between headings when there are none
   const V=[...new Set(S.filter(s=>Math.abs(s.a[0]-s.b[0])<.6&&Math.min(s.a[1],s.b[1])<y0+1&&Math.max(s.a[1],s.b[1])>y0-4).map(s=>Math.round(s.a[0]*2)/2))].sort((a,b)=>a-b),E={};
   ks.forEach((k,i)=>{const nx=ks[i+1];const c=nx?V.filter(x=>x>=H[k].x1-2&&x<=H[nx].x0+2):V.filter(x=>x>=H[k].x1-2&&x<H[k].x1+60);E[k]=c.length?c[0]:nx?(nx==='desc'?H[nx].x0-3:(H[k].x1+H[nx].x0)/2):H[k].x1+30});
   const tl=V.filter(x=>x<=left+2&&x>left-60).pop()??left-25,tr=E[ks[ks.length-1]];
   const rows=[];for(const t of F.filter(t=>t.y>y0+3&&t.x0>=tl-2&&t.x1<=tr+4).sort((a,b)=>a.y-b.y)){const r=rows[rows.length-1];if(r&&Math.abs(r.y-t.y)<3)r.c.push(t);else rows.push({y:t.y,c:[t]})}
   let cur=null,last=y0,lastPart=null,step=0;
   for(const r of rows){if(r.y-last>Math.max(60,H.mark.h*8))break;last=r.y;const o={};for(const t of r.c.sort((a,b)=>a.x0-b.x0)){const c=(t.x0+t.x1)/2,k=ks.find(k=>c<E[k]+.5)||ks[ks.length-1];o[k]=o[k]?o[k]+' '+t.t:t.t}
    const all=r.c.map(t=>t.t).join(' '),W=num(o.tot)??num(o.wt);
    if(/\btotal\b/i.test(all)&&!o.mark){const z=r.c.map(t=>num(/^[\d.,]+$/.test(t.t)?t.t:'')).filter(x=>x!=null);if(z.length)out.total=(out.total||0)+z[z.length-1];break}
    if(o.mark&&o.desc&&W==null&&(feet(o.len||'')==null)){cur={mark:o.mark,qty:num(o.qty)||1,desc:o.desc,finish:clean([o.len,o.grade].filter(Boolean).join(' ')),parts:[]};out.asm.push(cur);lastPart=null;continue}
    if(o.mark&&o.desc){if(!cur){cur={mark:'',qty:1,desc:'',finish:'',parts:[]};out.asm.push(cur)}const q=num(o.qty)||1,each=num(o.wt),tot=num(o.tot);lastPart={mark:o.mark,qty:q,desc:o.desc,len:o.len||'',ft:feet(o.len||''),grade:o.grade||'',each:each??(tot!=null?tot/q:null),tot:tot??(each!=null?each*q:null)};cur.parts.push(lastPart);continue}
    if(!o.mark&&o.desc&&!W&&!o.qty&&lastPart){lastPart.desc+=' '+o.desc}}}}
 // title block
 for(const k in LAB){const l=F.find(t=>LAB[k].test(t.t));if(!l)continue;const r=F.filter(t=>t!==l&&Math.abs(t.y-l.y)<5&&t.x0>l.x1-2&&t.x0-l.x1<90&&!/:\s*$/.test(t.t)).sort((a,b)=>a.x0-b.x0)[0];out.tb[k]=r?r.t:''}
 const big=F.filter(t=>t.x0>v.width*.6&&t.y>v.height*.75&&t.h>=12&&!/:/.test(t.t)).sort((a,b)=>b.h-a.h),sn=big.find(t=>/^[A-Z0-9][A-Z0-9.\-]*\d[A-Z0-9.\-]*$/i.test(t.t)&&t.t.length>1&&t.t.length<14&&!/\//.test(t.t)),rv=sn&&big.find(t=>t!==sn&&/^[A-Z0-9]{1,2}$/i.test(t.t)&&t.x0>sn.x1-2&&Math.abs(t.y-sn.y)<25);
 out.sheet=sn?sn.t:'';out.rev=rv?rv.t:'';
 const sum=out.asm.flatMap(a=>a.parts).reduce((a,p)=>a+(p.tot||0),0);out.sum=sum;
 if(!out.words)out.warn.push('No readable text. Probably a scan.');else if(!out.found)out.warn.push('No parts table found.');else if(!out.asm.some(a=>a.parts.length))out.warn.push('Parts table is empty or could not be read.');
 else{if(out.total!=null&&Math.abs(out.total-sum)>Math.max(.06,out.asm.length*.06))out.warn.push(`Parts add to ${sum.toFixed(2)} lb, but the drawing says ${out.total.toFixed(2)} lb.`);
  for(const a of out.asm)if(a.qty>1)out.warn.push(`${a.mark||'Assembly'} is quantity ${a.qty}. Check that the weights cover all ${a.qty}.`);
  const nw=out.asm.flatMap(a=>a.parts).filter(p=>p.tot==null);if(nw.length)out.warn.push(`No weight on ${nw.map(p=>p.mark).join(', ')}.`)}
 return out}
// one line per size: total feet for shapes, square feet for plate
function material(parts){const g=new Map();
 for(const p of parts){const m=/^(?:PL|PLATE|FL|FB|FLAT)\s*([\d\s\/\-]+)"?\s*x\s*([\d\s\/\-']+)"?\s*x\s*([\d\s\/\-']+)"?/i.exec(p.desc),t=m&&clean(m[1]),k=(m?`PL ${t}"`:clean(p.desc).toUpperCase())+'|'+p.grade;let o=g.get(k);if(!o)g.set(k,o={size:m?`PL ${t}"`:clean(p.desc),plate:!!m,grade:p.grade,n:0,ft:0,sf:0,lb:0,max:0});
  o.n+=p.qty;o.lb+=p.tot||0;if(m){const a=inch(m[2]+(/'/.test(m[2])?'"':'')),b=inch(m[3]+(/'/.test(m[3])?'"':''));if(a&&b)o.sf+=a*b/144*p.qty}else if(p.ft){o.ft+=p.ft*p.qty;o.max=Math.max(o.max,p.ft)}}
 return[...g.values()].sort((a,b)=>a.plate-b.plate||b.lb-a.lb)}
const ftin=f=>{let n=Math.round(f*192),a=Math.floor(n/192);n-=a*192;let i=Math.floor(n/16),r=n%16,d=16;while(r&&r%2===0){r/=2;d/=2}return`${a}'-${i}${r?` ${r}/${d}`:''}"`};
G.ShopDrawing={readSheet,material,feet,ftin};
})(typeof window!=='undefined'?window:globalThis);
