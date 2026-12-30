// Reads Advance Steel shop drawings: the parts table and the title block.
(function(G){
const clean=s=>(s||'').replace(/\s+/g,' ').trim();
const blank=s=>{const t=clean(s);return !t||/^[-—–~?/#]+$/.test(t)||/^(?:n\/?a|none|tbd|tba)$/i.test(t)};
const parseInches=t=>{t=clean(t).replace(/[“”″]/g,'"').replace(/[‘’′]/g,"'").replace(/[–—]/g,'-');if(!t)return 0;let sign=1;if(t[0]==='-'||t[0]==='+'){sign=t[0]==='-'?-1:1;t=t.slice(1).trim();if(!t)return null}let m=/^(\d+(?:\.\d+)?)\s+(\d+)\s*\/\s*(\d+)$/.exec(t);if(m)return sign*(+m[1]+(+m[2]/+m[3]));m=/^(\d+)\s*\/\s*(\d+)$/.exec(t);if(m&&+m[2]>0)return sign*(+m[1]/+m[2]);m=/^(\d+(?:\.\d+)?)$/.exec(t);if(m)return sign*(+m[1]);return null};
const feet=s=>{
 let t=clean(s).replace(/[“”″]/g,'"').replace(/[‘’′]/g,"'").replace(/[–—]/g,'-');
 if(!t||blank(t))return null;
 const m=/^([+-]?)\s*(\d+(?:\.\d+)?)\s*'\s*-?\s*(.*?)\s*"?$/.exec(t);
 if(m){const i=parseInches(m[3]);if(i==null)return null;const f=+m[2]+i/12;return Number.isFinite(f)?(m[1]==='-'?-f:f):null}
 t=t.replace(/"$/,'').trim();
 const i=parseInches(t);if(i==null)return null;
 const f=i/12;return Number.isFinite(f)?f:null;
};
const inch=s=>{const f=feet(s);return f==null?null:f*12};
const num=s=>{
 const t=clean(s);if(blank(t))return null;
 const m=/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:\s*(?:lbs?\.?|pounds?|#))?$/i.exec(t.replace(/,/g,''));
 if(!m)return null;const v=+m[1];return Number.isFinite(v)?v:null;
};
const COL=[['mark',/^(?:mark|part ?mark|piece ?mark|pos\.?|part)$/i],['qty',/^(?:quantity|qty\.?|pcs\.?|no\.?|pieces)$/i],['desc',/^(?:description|profile|section|size|shape|part description)$/i],['len',/^(?:length|len\.?)(?:\s*\(.*\))?$/i],['grade',/^(?:grade|material|matl\.?)(?:\s*\(.*\))?$/i],['wt',/^(?:(?:(?:part|unit|each|single)\s+)?(?:weight|wt\.?))(?:\s*\(.*\))?$/i],['tot',/^(?:(?:total|assembly)\s+)(?:weight|wt\.?)(?:\s*\(.*\))?$/i]];
const LAB={project:/^project\s*:$/i,projectNo:/^project no\.?\s*:$/i,customer:/^customer\s*:$/i,status:/^status\s*:$/i,coating:/^(coating|finish)\s*:$/i,date:/^date\s*:$/i,weld:/^weld\s*:$/i,holes:/^holes\s*:$/i,phase:/^phase\s*:$/i};
const asmHeading=o=>{const d=clean(o.desc),m=clean(o.mark);return /(?:^|[\s-])(?:assembly|assy|assemblies)\.?(?:\s*(?:#|no\.?)?\s*\d+)?$/i.test(d)||/^(?:assembly|assy|assemblies)\.?\s*[-:]/i.test(d)||/\b(?:assembly|assy)\b/i.test(m)};
// where a 4" x 1" stamp fits: just above the revision block, or the nearest clear space
function spot(W,H,T,S,rev){const z=Math.max(.7,Math.min(3,H/792)),w=288*z,h=72*z,m=4*z;
 const free=(x,y)=>x>30*z&&y>30*z&&x+w<W-30*z&&y+h<H-30*z&&!T.some(t=>t.bb[0]<x+w+m&&t.bb[2]>x-m&&t.bb[1]<y+h+m&&t.bb[3]>y-m)&&!S.some(s=>{let a=0,b=1;const d=[s.b[0]-s.a[0],s.b[1]-s.a[1]];for(const[k,lo,hi]of[[0,x-1,x+w+1],[1,y-1,y+h+1]]){if(Math.abs(d[k])<1e-6){if(s.a[k]<lo||s.a[k]>hi)return false}else{let p=(lo-s.a[k])/d[k],q=(hi-s.a[k])/d[k];if(p>q)[p,q]=[q,p];a=Math.max(a,p);b=Math.min(b,q);if(a>b)return false}}return true});
 const px=rev?rev.x0+14*z:W-407*z,py=rev?rev.y-18*z-h:H*.55,c=[];for(let y=36*z;y<H-h-30*z;y+=14*z)for(let x=36*z;x<W-w-30*z;x+=24*z)c.push([x,y]);c.sort((a,b)=>Math.hypot(a[0]-px,a[1]-py)-Math.hypot(b[0]-px,b[1]-py));
 const g=[[px,py],...c].find(p=>free(...p));return{x:g?g[0]:px,y:g?g[1]:py,w,h,z,ok:!!g}}
const completePartWeight=p=>p&&p.tot!=null&&Number.isFinite(p.tot)&&p.tot>0&&!p.qtyAssumed&&!(p.flags||[]).some(f=>f==='zero-weight'||f==='weight-conflict'||f==='missing-quantity'||f==='ambiguous-quantity'||f==='missing-weight'||f==='unreadable-weight'||f==='invalid-weight');
function makePart(o,src,rowNo){
 const raw={mark:o.mark??'',qty:o.qty??'',desc:o.desc??'',len:o.len??'',grade:o.grade??'',wt:o.wt??'',tot:o.tot??''},flags=[],qRaw=clean(o.qty||''),qN=num(qRaw);let q=qN,assumed=false;
 if(q==null){assumed=true;if(blank(qRaw))flags.push('missing-quantity');else flags.push('ambiguous-quantity');q=1}
 else if(!(Number.isSafeInteger(q)&&q>0)){assumed=true;flags.push('ambiguous-quantity');q=q>0&&Number.isFinite(q)?q:1}
 const lenRaw=clean(o.len||''),ftRaw=feet(lenRaw);let ft=ftRaw;
 if(blank(lenRaw))flags.push('missing-length');
 else if(ftRaw==null)flags.push('unreadable-length');
 else if(!(ftRaw>0)){flags.push('invalid-length');ft=null}
 const grade=clean(o.grade||'');if(!grade)flags.push('missing-grade');
 const eachRaw=clean(o.wt||''),totRaw=clean(o.tot||'');let each=num(eachRaw),tot=num(totRaw);
 if(eachRaw&&!blank(eachRaw)&&each==null)flags.push('unreadable-weight');
 if(totRaw&&!blank(totRaw)&&tot==null)flags.push('unreadable-weight');
 if((each!=null&&each<0)||(tot!=null&&tot<0)){flags.push('invalid-weight');if(each!=null&&each<0)each=null;if(tot!=null&&tot<0)tot=null}
 if(tot==null&&each!=null)tot=each*q;
 else if(each==null&&tot!=null&&q>0)each=tot/q;
 if(tot!=null&&each!=null&&q>0&&Math.abs(each*q-tot)>Math.max(.051,Math.abs(tot)*.01))flags.push('weight-conflict');
 if(tot!=null&&tot===0)flags.push('zero-weight');
 if(tot==null&&!flags.includes('unreadable-weight')&&!flags.includes('invalid-weight'))flags.push('missing-weight');
 return{mark:clean(o.mark),qty:q,qtyRaw:qRaw,qtyAssumed:assumed,desc:clean(o.desc),len:lenRaw,ft,grade,each,tot,raw,src:{...src,row:rowNo},flags};
}
function makeAsm(o,src,rowNo){
 const raw={mark:o.mark??'',qty:o.qty??'',desc:o.desc??'',len:o.len??'',grade:o.grade??'',wt:o.wt??'',tot:o.tot??''},flags=[],qRaw=clean(o.qty||''),qN=num(qRaw);let q=qN;
 if(q==null||!(Number.isSafeInteger(q)&&q>0)){flags.push(blank(qRaw)?'missing-quantity':'ambiguous-quantity');q=qN&&qN>0&&Number.isFinite(qN)?qN:1}
 const lenRaw=clean(o.len||''),ftRaw=feet(lenRaw);let ft=ftRaw;
 if(blank(lenRaw))flags.push('missing-length');else if(ftRaw==null)flags.push('unreadable-length');else if(!(ftRaw>0)){flags.push('invalid-length');ft=null}
 const grade=clean(o.grade||'');if(!grade)flags.push('missing-grade');
 const each=num(o.wt),rawTot=num(o.tot);let total=rawTot!=null?rawTot:each!=null?each*q:null;
 if((each!=null&&each<0)||(total!=null&&total<0)){flags.push('invalid-weight');total=null}
 return{mark:clean(o.mark),qty:q,qtyRaw:qRaw,desc:clean(o.desc),finish:clean([o.len,o.grade].filter(Boolean).join(' ')),len:lenRaw,ft,grade,each:each!=null&&each>=0?each:null,total,raw,src:{...src,row:rowNo},flags,heading:true,parts:[]};
}
async function readSheet(page,OPS){
 const v=page.getViewport({scale:1}),tc=await page.getTextContent(),T=[];
 for(const i of tc.items){const t=clean(i.str);if(!t)continue;const[a,b,c,d,e,f]=i.transform,n=Math.hypot(a,b)||1,p=v.convertToViewportPoint(e,f),q=v.convertToViewportPoint(e+a/n*i.width,f+b/n*i.width),h=Math.hypot(c,d);T.push({t,x0:Math.min(p[0],q[0]),x1:Math.max(p[0],q[0]),y:p[1],h,flat:Math.abs(p[1]-q[1])<1,bb:[Math.min(p[0],q[0])-(Math.abs(p[1]-q[1])<1?0:h),Math.min(p[1],q[1])-(Math.abs(p[1]-q[1])<1?h:0),Math.max(p[0],q[0]),Math.max(p[1],q[1])]})}
 const F=T.filter(t=>t.flat),heads=[];
 for(const m of F.filter(t=>COL[0][1].test(t.t))){const row=F.filter(t=>Math.abs(t.y-m.y)<3),H={};for(const t of row)for(const[k,r]of COL)if(!H[k]&&r.test(t.t))H[k]=t;
  if(H.wt&&!H.tot&&/^(?:weight|wt\.?)$/i.test(clean(H.wt.t))){H.tot=H.wt;delete H.wt}
  if(H.mark&&H.desc&&Object.keys(H).length>=3&&!heads.some(x=>Math.abs(x.mark.y-H.mark.y)<3))heads.push(H)}
 const pageNo=page.pageNumber??null,out={W:v.width,H:v.height,asm:[],total:null,found:heads.length>0,warn:[],words:F.length,tb:{},page:pageNo};
 const S=T.length?G.SteelReader.segs(await page.getOperatorList(),OPS,v.transform):[];out.spot=spot(v.width,v.height,T,S,F.find(t=>/^rev\.?$/i.test(t.t)&&t.x0>v.width*.5));
 if(heads.length){
  for(const H of heads){const ks=COL.map(c=>c[0]).filter(k=>H[k]).sort((a,b)=>H[a].x0-H[b].x0),y0=H.mark.y,left=H[ks[0]].x0,right=H[ks[ks.length-1]].x1;
   const V=[...new Set(S.filter(s=>Math.abs(s.a[0]-s.b[0])<.6&&Math.min(s.a[1],s.b[1])<y0+1&&Math.max(s.a[1],s.b[1])>y0-4).map(s=>Math.round(s.a[0]*2)/2))].sort((a,b)=>a-b),E={};
   ks.forEach((k,i)=>{const nx=ks[i+1];const c=nx?V.filter(x=>x>=H[k].x1-2&&x<=H[nx].x0+2):V.filter(x=>x>=H[k].x1-2&&x<H[k].x1+60);E[k]=c.length?c[0]:nx?(nx==='desc'?H[nx].x0-3:(H[k].x1+H[nx].x0)/2):H[k].x1+30});
   const tl=V.filter(x=>x<=left+2&&x>left-60).pop()??left-25,tr=E[ks[ks.length-1]];
   const rows=[];for(const t of F.filter(t=>t.y>y0+3&&t.x0>=tl-2&&t.x1<=tr+4).sort((a,b)=>a.y-b.y)){const r=rows[rows.length-1];if(r&&Math.abs(r.y-t.y)<3)r.c.push(t);else rows.push({y:t.y,c:[t]})}
   let cur=null,last=y0,lastPart=null,ri=0;
   for(const r of rows){if(r.y-last>Math.max(60,H.mark.h*8))break;last=r.y;const o={};const cs=[...r.c].sort((a,b)=>a.x0-b.x0);
    for(const t of cs){const c=(t.x0+t.x1)/2,k=ks.find(k=>c<E[k]+.5)||ks[ks.length-1];o[k]=o[k]?o[k]+' '+t.t:t.t}
    const all=cs.map(t=>t.t).join(' '),W=num(o.tot)??num(o.wt),src={page:pageNo,x:Math.round(cs[0]?.x0||0),y:Math.round(r.y)};
    if(/\btotal\b/i.test(all)&&!o.mark){const z=cs.map(t=>num(t.t)).filter(x=>x!=null);if(z.length)out.total=(out.total||0)+z[z.length-1];break}
    if(o.mark&&o.desc&&asmHeading(o)){cur=makeAsm(o,src,ri);out.asm.push(cur);lastPart=null;ri++;continue}
    if(o.mark&&o.desc){if(!cur){cur={mark:'',qty:1,qtyRaw:'',desc:'',finish:'',len:'',ft:null,grade:'',each:null,total:null,raw:null,src:null,flags:[],heading:false,parts:[]};out.asm.push(cur)}const p=makePart(o,src,ri);cur.parts.push(p);lastPart=p;ri++;continue}
    if(!o.mark&&o.desc&&!o.qty&&!o.len&&W==null&&lastPart){lastPart.desc+=' '+clean(o.desc);if(lastPart.raw)lastPart.raw.desc=clean([lastPart.raw.desc,o.desc].filter(Boolean).join(' '));ri++}
   }}}
 for(const k in LAB){const l=F.find(t=>LAB[k].test(t.t));if(!l)continue;const r=F.filter(t=>t!==l&&Math.abs(t.y-l.y)<5&&t.x0>l.x1-2&&t.x0-l.x1<90&&!/:\s*$/.test(t.t)).sort((a,b)=>a.x0-b.x0)[0];out.tb[k]=r?r.t:''}
 const big=F.filter(t=>t.x0>v.width*.6&&t.y>v.height*.75&&t.h>=12&&!/:/.test(t.t)).sort((a,b)=>b.h-a.h),sn=big.find(t=>/^[A-Z0-9][A-Z0-9.\-]*\d[A-Z0-9.\-]*$/i.test(t.t)&&t.t.length>1&&t.t.length<14&&!/\//.test(t.t)),rv=sn&&big.find(t=>t!==sn&&/^[A-Z0-9]{1,2}$/i.test(t.t)&&t.x0>sn.x1-2&&Math.abs(t.y-sn.y)<25);out.sheet=sn?sn.t:'';out.rev=rv?rv.t:'';
 const parts=out.asm.flatMap(a=>a.parts),uniq=a=>[...new Set(a)],byFlag=f=>uniq(parts.filter(p=>p.flags.includes(f)).map(p=>p.mark||'?'));
 const sigs=new Map(),dups=new Map();
 for(const p of parts){const sig=[p.mark,p.desc,p.len,p.grade,p.qty,p.tot].map(x=>x??'').join('|');if(sigs.has(sig)){p.duplicate=true;p.dupOf=sigs.get(sig);if(!p.flags.includes('duplicate'))p.flags.push('duplicate');const g=dups.get(sig)||[sigs.get(sig),];g.push(p);dups.set(sig,g)}else sigs.set(sig,p)}
 const dupRows=[...dups.values()],amark=new Set(),dupAsm=new Set();for(const a of out.asm){if(a.heading&&a.mark){if(amark.has(a.mark))dupAsm.add(a.mark);amark.add(a.mark)}}
 const missingWt=parts.filter(p=>p.tot==null).length,incompleteWt=parts.filter(p=>!completePartWeight(p)).length,sum=parts.reduce((a,p)=>a+(Number.isFinite(p.tot)?p.tot:0),0);
 out.sum=sum;out.parts=parts.length;out.missingWt=missingWt;out.incompleteWt=incompleteWt;
 out.missingLen=parts.filter(p=>p.flags.some(f=>f==='missing-length'||f==='unreadable-length'||f==='invalid-length')).length;
 out.missingQty=parts.filter(p=>p.flags.some(f=>f==='missing-quantity'||f==='ambiguous-quantity')).length;
 out.weightsComplete=parts.length>0&&incompleteWt===0;
 out.missing={wt:missingWt,incompleteWt,len:out.missingLen,qty:out.missingQty};out.duplicates=dupRows.map(g=>g.map(p=>p.mark));
 if(!out.words)out.warn.push('No readable text. Probably a scan.');else if(!out.found)out.warn.push('No parts table found.');else if(!parts.length)out.warn.push('Parts table is empty or could not be read.');
 else{
  const mw=byFlag('missing-weight'),uw=byFlag('unreadable-weight'),iw=byFlag('invalid-weight'),zw=byFlag('zero-weight');
  if(mw.length)out.warn.push(`No weight on ${mw.join(', ')}.`);
  if(uw.length)out.warn.push(`Unreadable weight on ${uw.join(', ')}.`);
  if(iw.length)out.warn.push(`Invalid or negative weight on ${iw.join(', ')}.`);
  if(zw.length)out.warn.push(`Zero weight on ${zw.join(', ')}. Check the parts table.`);
  const ml=byFlag('missing-length'),ul=byFlag('unreadable-length'),il=byFlag('invalid-length');
  if(ml.length)out.warn.push(`No length on ${ml.join(', ')}.`);
  if(ul.length)out.warn.push(`Unreadable length on ${ul.join(', ')}.`);
  if(il.length)out.warn.push(`Invalid length on ${il.join(', ')}.`);
  const mq=byFlag('missing-quantity'),aq=byFlag('ambiguous-quantity');
  if(mq.length)out.warn.push(`No quantity on ${mq.join(', ')}; counted as 1 for review.`);
  if(aq.length)out.warn.push(`Ambiguous quantity on ${aq.join(', ')}; counted as 1 for review.`);
  const wc=parts.filter(p=>p.flags.includes('weight-conflict'));if(wc.length)out.warn.push(`Weight conflict on ${wc.map(p=>p.mark).join(', ')}: quantity times part weight does not match the total.`);
  const mg=byFlag('missing-grade');if(mg.length)out.warn.push(`No grade on ${mg.join(', ')}.`);
  if(dupRows.length)out.warn.push(`Duplicate part rows retained for review: ${dupRows.map(g=>(g[0].mark||'?')+' x'+g.length).join(', ')}.`);
  if(dupAsm.size)out.warn.push(`Duplicate assembly mark${dupAsm.size===1?'':'s'}: ${[...dupAsm].join(', ')}.`);
  for(const a of out.asm){
   if(a.qty>1)out.warn.push(`${a.mark||'Assembly'} is quantity ${a.qty}. Check that the weights cover all ${a.qty}.`);
   if(a.heading&&!a.parts.length)out.warn.push(`Assembly ${a.mark||''} heading has no parts.`.replace(/\s+/g,' '));
   if(a.total!=null&&a.parts.length){const miss=a.parts.filter(p=>p.tot==null).length,ps=a.parts.reduce((x,p)=>x+(Number.isFinite(p.tot)?p.tot:0),0);
    if(miss)out.warn.push(`Assembly ${a.mark||''} has incomplete part weights; its total of ${a.total.toFixed(2)} lb could not be reconciled.`.replace(/\s+/g,' '));
    else if(Math.abs(a.total-ps)>Math.max(.06,Math.max(1,a.parts.length*.06)))out.warn.push(`Assembly ${a.mark||''} parts add to ${ps.toFixed(2)} lb, but the drawing says ${a.total.toFixed(2)} lb.`)}
  }
  if(out.total!=null){if(missingWt)out.warn.push(`Parts have ${missingWt} missing weight${missingWt===1?'':'s'}; the drawing total of ${out.total.toFixed(2)} lb could not be reconciled.`);else if(Math.abs(out.total-sum)>Math.max(.06,out.asm.length*.06))out.warn.push(`Parts add to ${sum.toFixed(2)} lb, but the drawing says ${out.total.toFixed(2)} lb.`)}
 }
 return out}
// one line per size: total feet for shapes, square feet for plate
function material(parts){const g=new Map();
 for(const p of parts){const m=/^(?:PL|PLATE|FL|FB|FLAT)\s*([\d\s\/\-]+)"?\s*x\s*([\d\s\/\-']+)"?\s*x\s*([\d\s\/\-']+)"?/i.exec(p.desc),t=m&&clean(m[1]),k=(m?`PL ${t}"`:clean(p.desc).toUpperCase())+'|'+(p.grade||'');let o=g.get(k);if(!o)g.set(k,o={size:m?`PL ${t}"`:clean(p.desc),plate:!!m,grade:p.grade||'',n:0,ft:0,sf:0,lb:0,max:0,missing:0,missingLen:0,parts:0});
  const q=Number.isFinite(+p.qty)&&+p.qty>0?+p.qty:1;o.parts++;o.n+=q;
  if(completePartWeight(p))o.lb+=p.tot;else o.missing++;
  if(m){const a=inch(m[2]+(/'/.test(m[2])?'"':'')),b=inch(m[3]+(/'/.test(m[3])?'"':''));if(a&&b&&a>0&&b>0)o.sf+=a*b/144*q;else o.missingLen++}
  else if(p.ft&&Number.isFinite(p.ft)&&p.ft>0){o.ft+=p.ft*q;o.max=Math.max(o.max,p.ft)}else o.missingLen++}
 return[...g.values()].sort((a,b)=>a.plate-b.plate||b.lb-a.lb)}
const ftin=f=>{if(!Number.isFinite(f))return'';let n=Math.round(f*192),a=Math.floor(n/192);n-=a*192;let i=Math.floor(n/16),r=n%16,d=16;while(r&&r%2===0){r/=2;d/=2}return`${a}'-${i}${r?` ${r}/${d}`:''}"`};
G.ShopDrawing={readSheet,material,feet,ftin};
})(typeof window!=='undefined'?window:globalThis);
