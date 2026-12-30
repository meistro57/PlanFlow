const assert=require('node:assert/strict');
const {test,before,after}=require('node:test');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const pdfLib=require('../pdf-lib.min.js');
const G=require('../lab/generator.cjs');
const P=require('../lab/pipeline.cjs');
const M=require('../lab/metrics.cjs');
const root=path.resolve(__dirname,'..');
let chromium=null,exe=null;
for(const p of ['/home/mark/.nvm/versions/node/v26.9.0/lib/node_modules/openclaw/node_modules/playwright-core','playwright-core']){try{chromium=require(p).chromium;break}catch{}}
for(const p of [process.env.CHROME_PATH,'/home/mark/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome','/home/mark/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome','/home/mark/.cache/ms-playwright/chromium-1208/chrome-linux64/chrome'])if(p&&fs.existsSync(p)){exe=p;break}
if(!exe&&chromium){try{const p=chromium.executablePath();if(p&&fs.existsSync(p))exe=p}catch{}}
const enabled=!!(chromium&&exe);
const skipReason=enabled?false:'headless Chromium or playwright-core unavailable';
let server=null,browser=null,base='';
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.md':'text/markdown','.pdf':'application/pdf'};
before(async()=>{
 if(!enabled)return;
 server=http.createServer((req,res)=>{try{const u=decodeURIComponent(new URL(req.url,'http://x').pathname),f=path.join(root,u==='/'?'index.html':u);if(!f.startsWith(root+path.sep)&&f!==path.join(root,'index.html')){res.writeHead(403);res.end();return}if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);res.end();return}res.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res)}catch{res.writeHead(500);res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,executablePath:exe});
});
after(async()=>{await browser?.close();await new Promise(r=>server?.close(r)||r())});
const line=(p,x=200,y=350,L=360)=>{const g=12,s=(L-3*g)/4;for(let i=0;i<4;i++)p.drawLine({start:{x:x+i*(s+g),y},end:{x:x+i*(s+g)+s,y},thickness:2,color:pdfLib.rgb(0,0,0)})};
async function makePdf(draw){const d=await pdfLib.PDFDocument.create();const p=d.addPage([1000,800]);const font=await d.embedFont(pdfLib.StandardFonts.Helvetica);const put=(t,x,y,s=12)=>p.drawText(t,{x,y,size:s,font});
 put('S1.0',850,45,24);put('FRAMING PLAN',100,720,22);put('SCALE: 1/4" = 1\'-0"',100,100,12);draw(p,put);return d.save()}
async function makePages(draws){const d=await pdfLib.PDFDocument.create();const font=await d.embedFont(pdfLib.StandardFonts.Helvetica);for(const draw of draws){const p=d.addPage([1000,800]);const put=(t,x,y,s=12,o={})=>p.drawText(t,{x,y,size:s,font,...o});draw(p,put)}return d.save()}
async function openPdf(bytes){
 const ctx=await browser.newContext({acceptDownloads:true});const page=await ctx.newPage(),errs=[];
 page.on('pageerror',e=>errs.push(e.message));
 await page.goto(base+'/');
 await page.setInputFiles('#pick',{name:'fixture.pdf',mimeType:'application/pdf',buffer:Buffer.from(bytes)});
 await page.waitForFunction(()=>document.querySelector('#file').textContent.includes('fixture.pdf')&&!document.querySelector('#figs').hidden,null,{timeout:20000});
 return{ctx,page,errs};
}
async function download(page,sel){const[dl]=await Promise.all([page.waitForEvent('download'),page.click(sel)]);const st=await dl.createReadStream();let b='';for await(const c of st)b+=Buffer.from(c).toString();return{name:dl.suggestedFilename(),text:b.replace(/^\ufeff/,'')}}
function csv(text){const rows=[];let row=[],f='',q=false;for(let i=0;i<text.length;i++){const c=text[i];if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=c}else if(c==='"')q=true;else if(c===','){row.push(f);f=''}else if(c==='\r'){}else if(c==='\n'){row.push(f);rows.push(row);row=[];f=''}else f+=c}if(f||row.length){row.push(f);rows.push(row)}return rows}
const figs=page=>page.locator('#figs').innerText();
const gotoView=async(page,hash)=>{await page.click(`a[href="#${hash}"]`);await page.waitForFunction(h=>!document.querySelector('#v-'+h).hidden,hash)};
test('browser: explicit quantity queue, edits, recalculation and exports stay in sync',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('(4) W16X26',260,370,14);line(p)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('2,080 lb'));
 assert.match(await figs(page),/2,080 lb/);
 assert.match(await page.locator('#rows').innerText(),/Qty ×4, verify/);
 assert.match(await page.locator('#nv').innerText(),/\(1\)/);
 assert.equal(await page.locator('#rows input[data-f="q"]').first().inputValue(),'4');
 await gotoView(page,'verify');
 const ck=await page.locator('#cks').innerText();
 assert.match(ck,/W16X26: explicit quantity 4/);assert.match(ck,/Confirm it applies to this member line/);
 await page.click('#cks [data-ok]');
 await page.waitForFunction(()=>/\(0\)/.test(document.querySelector('#nv').textContent));
 await gotoView(page,'list');
 await page.waitForFunction(()=>!/Qty ×4, verify/.test(document.querySelector('#rows').innerText));
 assert.match(await figs(page),/2,080 lb/);
 const inp=page.locator('#rows input[data-f="q"]').first();
 await inp.fill('5');await inp.dispatchEvent('input');
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('2,600 lb'));
 assert.equal(await page.locator('#rows input[data-f="q"]').first().inputValue(),'5');
 let dl=await download(page,'#csv');assert.equal(dl.name,'planflow-takeoff.csv');
 let rows=csv(dl.text),h=rows[0],iSize=h.indexOf('Size'),iQ=h.indexOf('Qty'),iC=h.indexOf('Components'),iW=h.indexOf('Weight (lb)');
 assert.ok(iSize>=0&&iQ>=0&&iC>=0&&iW>=0);
 let row=rows.find(r=>r[iSize]==='W16X26');assert.ok(row);assert.equal(row[iQ],'5');assert.equal(row[iC],'5');assert.equal(row[iW],'2600');
 await inp.fill('4');await inp.dispatchEvent('input');
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('2,080 lb'));
 await gotoView(page,'callouts');
 const co=await page.locator('#coList').innerText();
 assert.match(co,/callout qty from \(4\) \(leading\)/);assert.match(co,/explicit ×4/);
 await page.click('#coList [data-st="ignored"]');
 await page.waitForFunction(()=>/\b0 lb/.test(document.querySelector('#figs').textContent));
 await page.click('#coList [data-st="ignored"]');
 await page.waitForFunction(()=>/2,080 lb/.test(document.querySelector('#figs').textContent));
 const cq=page.locator('#coList input.qty');
 await cq.fill('2');await cq.dispatchEvent('input');
 await page.waitForFunction(()=>/1,040 lb/.test(document.querySelector('#figs').textContent));
 dl=await download(page,'#coExp');rows=csv(dl.text);h=rows[0];
 row=rows.find(r=>r[h.indexOf('Size')]==='W16X26');assert.ok(row);
 assert.equal(row[h.indexOf('Qty')],'2');assert.equal(row[h.indexOf('Components')],'2');
 assert.equal(row[h.indexOf('Parsed qty')],'4');assert.equal(row[h.indexOf('Qty source')],'lead-paren/leading');
 assert.equal(row[h.indexOf('Qty text')],'(4)');assert.equal(row[h.indexOf('Source text')],'(4) W16X26');
 assert.ok(+row[h.indexOf('X')]>0&&+row[h.indexOf('Y')]>0);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: TYP note is queued and stays at one piece',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('W16X26 (TYP)',260,370,14);line(p)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('520 lb'));
 assert.match(await figs(page),/520 lb/);
 assert.match(await page.locator('#rows').innerText(),/TYP qty, verify/);
 assert.equal(await page.locator('#rows input[data-f="q"]').first().inputValue(),'1');
 assert.match(await page.locator('#nv').innerText(),/\(1\)/);
 await gotoView(page,'verify');
 assert.match(await page.locator('#cks').innerText(),/W16X26: typical note, quantity 1/);
 await page.click('#cks [data-ok]');
 await page.waitForFunction(()=>/\(0\)/.test(document.querySelector('#nv').textContent));
 assert.match(await figs(page),/520 lb/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: distinct identical-length explicit callouts sum independently',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('(4) W16X26',260,370,14);put('(4) W16X26',260,320,14);line(p,200,350);line(p,200,300)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('4,160 lb'));
 assert.match(await figs(page),/4,160 lb/);
 assert.match(await page.locator('#rows').innerText(),/Qty ×8, verify/);
 assert.equal(await page.locator('#rows input[data-f="q"]').first().inputValue(),'8');
 await gotoView(page,'verify');
 const ck=await page.locator('#cks').innerText();
 assert.match(ck,/W16X26: explicit quantities 4 \+ 4 = 8/);assert.match(ck,/Confirm they apply to each member line/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: repeated callouts without geometry stay ambiguous',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('(4) W16X26',260,420,14);put('(4) W16X26',260,360,14)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#rows').textContent.includes('W16X26'));
 assert.match(await page.locator('#rows').innerText(),/Qty ambiguous, verify/);
 assert.equal(await page.locator('#rows input[data-f="q"]').first().inputValue(),'2');
 await gotoView(page,'verify');
 const ck=await page.locator('#cks').innerText();
 assert.match(ck,/W16X26: repeated explicit quantity 4 × 4/);assert.match(ck,/confirm the count of 2/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: unsupported sections keep rows and the source-linked audit stays exported',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{
  put('L4X4X1/4',260,570,14);line(p,200,550);
  put('2L4X4X1/4',260,470,14);line(p,200,450);
  put('HSS6.625X.280',200,270,14);line(p,200,250);
  put('PIPE 6 STD',260,170,14);line(p,200,150);
  put('M6X4.4',700,400,14);put('HSS6X6X',700,350,14);
 });
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#rows').textContent.includes('2L4X4X1/4'));
 const list=await page.locator('#rows').innerText();
 assert.match(list,/L4X4X1\/4/);assert.match(list,/Built-up: 2 × L4X4X1\/4/);assert.match(list,/Assemblies/);assert.match(list,/PIPE 6 STD/);assert.match(list,/HSS6\.625X\.280/);
 assert.match(list,/size TBD/);
 await gotoView(page,'verify');
 const ck=await page.locator('#cks').innerText();
 assert.match(ck,/L4X4X1\/4 has no weight in the shape table/);assert.match(ck,/2L4X4X1\/4 has no weight in the shape table/);
 assert.match(ck,/Suspected steel callout: M6X4\.4/);assert.match(ck,/Suspected steel callout: HSS6X6X/);
 const open0=+(await page.locator('#nv').innerText()).match(/\((\d+)\)/)[1];
 await page.locator('#cks .ck').filter({hasText:'L4X4X1/4 has no weight in the shape table'}).first().locator('[data-ok]').click();
 await page.waitForFunction(n=>{const m=document.querySelector('#nv').textContent.match(/\((\d+)\)/);return m&&+m[1]===n-1},open0);
 await gotoView(page,'callouts');
 const au=await page.locator('#audList').innerText();
 assert.match(au,/finding: missing-weight/);assert.match(au,/finding: unrecognized/);assert.match(au,/finding: partial/);assert.match(au,/M6X4\.4/);assert.match(au,/HSS6X6X/);
 const lrow=await page.locator('#audList .occ').filter({hasText:'L4X4X1/4'}).first().innerText();
 assert.match(lrow,/finding: missing-weight/);assert.match(lrow,/review: verified/);
 const mrow=await page.locator('#audList .occ').filter({hasText:'M6X4.4'}).first().innerText();
 assert.match(mrow,/finding: unrecognized/);assert.match(mrow,/review: open/);
 let dl=await download(page,'#audExp');assert.equal(dl.name,'planflow-audit.csv');
 let rows=csv(dl.text),h=rows[0],iR=h.indexOf('Reason'),iSize=h.indexOf('Size'),iText=h.indexOf('Text'),iX=h.indexOf('X'),iY=h.indexOf('Y'),iSt=h.indexOf('Review status');
 assert.ok(iSt>=0);
 const find=(reason,size)=>rows.find(r=>r[iR]===reason&&r[iSize]===size);
 for(const [reason,size] of [['missing-weight','L4X4X1/4'],['missing-weight','2L4X4X1/4'],['unrecognized','M6X4.4'],['partial','HSS6X6X']]){
  const r=find(reason,size);assert.ok(r,reason+' '+size);assert.equal(r[h.indexOf('Sheet')],'S1.0');assert.ok(+r[iX]>0&&+r[iY]>0);
 }
 assert.equal(find('missing-weight','L4X4X1/4')[iSt],'verified');
 assert.equal(find('missing-weight','2L4X4X1/4')[iSt],'open');
 assert.equal(find('unrecognized','M6X4.4')[iSt],'open');
 assert.equal(find('missing-weight','HSS6.625X.280'),undefined);
 assert.equal(find('missing-weight','PIPE 6 STD'),undefined);
 await gotoView(page,'list');
 dl=await download(page,'#csv');rows=csv(dl.text);h=rows[0];
 const r2=rows.find(r=>r[h.indexOf('Size')]==='2L4X4X1/4');assert.ok(r2);
 assert.equal(r2[h.indexOf('Qty')],'1');assert.equal(r2[h.indexOf('Components')],'2');assert.equal(r2[h.indexOf('Weight (lb)')],'');
 const rh=rows.find(r=>r[h.indexOf('Size')]==='HSS6.625X.280');assert.ok(rh);assert.ok(+rh[h.indexOf('Lb/ft')]>0);assert.ok(+rh[h.indexOf('Weight (lb)')]>0);
 const rp=rows.find(r=>r[h.indexOf('Size')]==='PIPE 6 STD');assert.ok(rp);assert.ok(+rp[h.indexOf('Lb/ft')]>0);assert.ok(+rp[h.indexOf('Weight (lb)')]>0);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: legacy row edit keys migrate to stable page identity',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('(4) W16X26',260,370,14);line(p)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('2,080 lb'));
 await gotoView(page,'list');
 const q=page.locator('#rows input[data-f="q"]').first();
 await q.fill('5');await q.dispatchEvent('input');
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('2,600 lb'));
 await page.evaluate(()=>{
  for(const k of Object.keys(localStorage)){if(!k.startsWith('takeoff:'))continue;const o=JSON.parse(localStorage.getItem(k));const nk=Object.keys(o).find(x=>x.startsWith('S|1|'));if(!nk)continue;const old=nk.replace(/^S\|1\|/,'S|S1.0|');o[old]=o[nk];delete o[nk];localStorage.setItem(k,JSON.stringify(o))}
 });
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#file').textContent.includes('fixture.pdf')&&!document.querySelector('#figs').hidden,null,{timeout:20000});
 await gotoView(page,'list');
 assert.equal(await page.locator('#rows input[data-f="q"]').first().inputValue(),'5');
 assert.match(await figs(page),/2,600 lb/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: unrecognized-only sheet opens verification and audit status updates',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('M6X4.4',200,400,14)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#nv').textContent.includes('(1)'));
 assert.match(await page.locator('#msg').innerText(),/Read fixture\.pdf/);
 assert.doesNotMatch(await page.locator('#msg').innerText(),/Cannot read/);
 await gotoView(page,'verify');
 assert.match(await page.locator('#cks').innerText(),/Suspected steel callout: M6X4\.4/);
 await gotoView(page,'callouts');
 let au=await page.locator('#audList').innerText();assert.match(au,/finding: unrecognized/);assert.match(au,/review: open/);
 await gotoView(page,'verify');
 await page.click('#cks [data-ok]');
 await page.waitForFunction(()=>/\(0\)/.test(document.querySelector('#nv').textContent));
 await gotoView(page,'callouts');
 au=await page.locator('#audList').innerText();assert.match(au,/finding: unrecognized/);assert.match(au,/review: verified/);
 const dl=await download(page,'#audExp'),rows=csv(dl.text),h=rows[0];
 const r=rows.find(x=>x[h.indexOf('Reason')]==='unrecognized');assert.ok(r);assert.equal(r[h.indexOf('Review status')],'verified');
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: editing a verified quantity reopens verification',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('(4) W16X26',260,370,14);line(p)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('2,080 lb'));
 await gotoView(page,'verify');
 await page.click('#cks [data-ok]');
 await page.waitForFunction(()=>/\(0\)/.test(document.querySelector('#nv').textContent));
 await gotoView(page,'list');
 const q=page.locator('#rows input[data-f="q"]').first();
 await q.fill('5');await q.dispatchEvent('input');
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('2,600 lb'));
 await page.waitForFunction(()=>/\(1\)/.test(document.querySelector('#nv').textContent));
 assert.match(await page.locator('#rows').innerText(),/Qty ×4, verify/);
 await gotoView(page,'verify');
 assert.match(await page.locator('#cks').innerText(),/W16X26: explicit quantity 4/);
 await page.click('#cks [data-ok]');
 await page.waitForFunction(()=>/\(0\)/.test(document.querySelector('#nv').textContent));
 await gotoView(page,'callouts');
 await page.click('#coList [data-st="verified"]');
 await page.waitForFunction(()=>document.querySelector('#coList [data-st="verified"]').classList.contains('on'));
 const cq=page.locator('#coList input.qty');
 await cq.fill('2');await cq.dispatchEvent('input');
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('1,040 lb'));
 await page.waitForFunction(()=>/\(1\)/.test(document.querySelector('#nv').textContent));
 assert.ok(!(await page.locator('#coList [data-st="verified"]').getAttribute('class')||'').includes('on'));
 await gotoView(page,'verify');
 assert.match(await page.locator('#cks').innerText(),/W16X26: explicit quantity/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: duplicate sheet import is ambiguous, rename resolves and preserves edits',{skip:skipReason},async()=>{
 const bytes=await makePages([
  (p,put)=>{put('S1.0',850,45,24);put('1A/S2.0',300,400,16);},
  (p,put)=>{put('S2.0',850,45,24);p.drawEllipse({x:300,y:520,xScale:16,yScale:16,borderWidth:1});put('1A',290,512,16);put('Detail A',340,512,14);put('1/4" = 1\'-0"',300,470,12);},
  (p,put)=>{put('S2.0',850,45,24);put('FOUNDATION PLAN',100,720,22);put('SCALE: 1/4" = 1\'-0"',100,100,12);put('W16X26',260,370,14);line(p)},
 ]);
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#rows').textContent.includes('W16X26'));
 assert.match(await page.locator('#nv').innerText(),/\(1\)/);
 await gotoView(page,'verify');
 const ck=await page.locator('#cks').innerText();
 assert.match(ck,/Points to 1A\/S2\.0, but more than one target matches/);assert.match(ck,/S2\.0 \(page 3\)/);
 await gotoView(page,'markup');
 const refs=await page.locator('#ref').innerText();assert.match(refs,/S2\.0 \(page 3\)/);assert.match(refs,/S2\.0/);
 assert.equal(await page.locator('#ref input.shname').evaluateAll(xs=>xs.filter(x=>x.value==='S2.0').length),2);
 await gotoView(page,'drawing');await page.waitForTimeout(400);
 assert.equal(await page.locator('#ov g[data-l]').count(),0);
 await gotoView(page,'list');
 const q=page.locator('#rows input[data-f="q"]').first();
 assert.equal(await q.inputValue(),'1');
 await q.fill('3');await q.dispatchEvent('input');
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('1,560 lb'));
 await gotoView(page,'markup');
 const sh3=page.locator('#ref input.shname[data-sh="3"]');
 assert.equal(await sh3.inputValue(),'S2.0');
 await sh3.fill('S2.1');await sh3.dispatchEvent('change');
 await page.waitForFunction(()=>{const m=document.querySelector('#nv').textContent.match(/\((\d+)\)/);return m&&+m[1]===0});
 await page.waitForFunction(()=>[...document.querySelectorAll('#all option')].some(o=>o.textContent.includes('S2.1')));
 assert.equal(await page.locator('#ref input.shname').evaluateAll(xs=>xs.filter(x=>x.value==='S2.0').length),1);
 await gotoView(page,'list');
 assert.equal(await page.locator('#rows input[data-f="q"]').first().inputValue(),'3');
 assert.match(await figs(page),/1,560 lb/);
 await gotoView(page,'markup');
 assert.match(await page.locator('#opts').textContent(),/Links\s*1/);
 await gotoView(page,'drawing');
 await page.waitForFunction(()=>document.querySelector('#ov g[data-l]'));
 const before=await page.locator('#all').inputValue();
 await page.locator('#ov g[data-l]').click();
 await page.waitForFunction(p=>document.querySelector('#all').value!==p,before);
 assert.equal(await page.locator('#all').inputValue(),'2');
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#file').textContent.includes('fixture.pdf')&&!document.querySelector('#figs').hidden,null,{timeout:20000});
 await gotoView(page,'list');
 assert.match(await page.locator('#sheets').innerText(),/S2\.1/);
 assert.equal(await page.locator('#rows input[data-f="q"]').first().inputValue(),'3');
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: detail-only sheet with recognized and unrecognized steel adds no takeoff quantity',{skip:skipReason},async()=>{
 const bytes=await makePages([(p,put)=>{put('S3.1',850,45,24);put('DETAIL A',100,720,22);put(`SCALE: 1/4" = 1'-0"`,100,100,12);put('(4) W16X26',260,370,14);put('M6X4.4',700,400,14);line(p)}]);
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>/\([1-9]/.test(document.querySelector('#nv').textContent));
 assert.match(await figs(page),/0 lb/);
 assert.doesNotMatch(await figs(page),/2,080/);
 await gotoView(page,'list');
 const lr=await page.locator('#rows').innerText();
 assert.match(lr,/W16X26/);assert.match(lr,/reference on S3\.1/);
 await gotoView(page,'verify');
 const cks=await page.locator('#cks').innerText();
 assert.match(cks,/Suspected steel callout: M6X4\.4/);assert.match(cks,/W16X26 is not on a plan/);
 await gotoView(page,'callouts');
 const au=await page.locator('#audList').innerText();assert.match(au,/finding: unrecognized/);assert.match(au,/M6X4\.4/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: ignoring and restoring an occurrence keeps quantity verification open',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('L4X4X1/4',260,370,14);put('L4X4X1/4',260,320,14);line(p,200,350);line(p,200,300)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#rows').textContent.includes('L4X4X1/4'));
 await gotoView(page,'verify');
 const ck=page.locator('#cks .ck').filter({hasText:'L4X4X1/4 has no weight in the shape table'}).first();
 await ck.locator('[data-ok]').click();
 await page.waitForFunction(()=>/\(0\)/.test(document.querySelector('#nv').textContent));
 await gotoView(page,'callouts');
 const ignore=page.locator('#coList [data-st="ignored"]');
 assert.equal(await ignore.count(),2);
 await ignore.nth(0).click();
 await page.waitForFunction(()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('takeoff:'));if(!k)return false;const o=JSON.parse(localStorage.getItem(k));return Object.values(o).some(v=>v&&v.st==='ignored')});
 await ignore.nth(0).click();
 await page.waitForFunction(()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('takeoff:'));if(!k)return false;const o=JSON.parse(localStorage.getItem(k));return Object.values(o).some(v=>v&&v.st==='draft')&&!Object.values(o).some(v=>v&&v.st==='ignored')});
 assert.match(await page.locator('#nv').innerText(),/\(1\)/);
 const stored=await page.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('takeoff:'))return JSON.parse(localStorage.getItem(k))||{};return{}});
 assert.equal(Object.keys(stored).some(k=>k.startsWith('ok|wt|')),false);
 await gotoView(page,'verify');
 assert.match(await page.locator('#cks').innerText(),/L4X4X1\/4 has no weight in the shape table/);
 assert.deepEqual(errs,[]);await ctx.close();
});
function shopBytes({rows,headers}={}){
 headers=headers||[['mark','Mark'],['qty','Qty'],['desc','Description'],['len','Length'],['grade','Grade'],['wt','Part Weight'],['tot','Total Weight']];
 rows=rows||[
  {mark:'B1',qty:1,desc:'BEAM ASSEMBLY'},
  {mark:'B1-1',qty:1,desc:'W16X26',len:'10\'-0"',grade:'A992',wt:'0',tot:'0'},
  {mark:'B1-2',qty:2,desc:'W12X26',len:'8\'-0"',grade:'A992',wt:'',tot:''},
 ];
 const X={mark:58,qty:120,desc:185,len:355,grade:475,wt:585,tot:695},B=[50,110,175,345,465,575,685,790];
 return (async()=>{
  const d=await pdfLib.PDFDocument.create(),p=d.addPage([1000,800]),font=await d.embedFont(pdfLib.StandardFonts.Helvetica),put=(t,x,y,s=10)=>p.drawText(t,{x,y,size:s,font});
  put('A-101',850,45,24);put('A',930,55,12);
  for(const x of B)p.drawLine({start:{x,y:720},end:{x,y:120},thickness:1,color:pdfLib.rgb(0,0,0)});
  for(const[k,label]of headers)put(label,X[k],670,10);
  let y=640;for(const row of rows){for(const[k]of headers){const v=row[k];if(v!=null)put(String(v),X[k],y,10)}y-=28}
  return d.save();
 })();
}
async function openShop(bytes){
 const ctx=await browser.newContext({acceptDownloads:true});const page=await ctx.newPage(),errs=[];
 page.on('pageerror',e=>errs.push(e.message));
 await page.goto(base+'/combine.html');
 await page.setInputFiles('#pick',{name:'shop.pdf',mimeType:'application/pdf',buffer:Buffer.from(bytes)});
 await page.waitForFunction(()=>!document.querySelector('#main').hidden&&document.querySelector('#list').textContent.includes('B1'),null,{timeout:20000});
 return{ctx,page,errs};
}
async function downloadBytes(page,sel){const[dl]=await Promise.all([page.waitForEvent('download'),page.click(sel)]);const st=await dl.createReadStream(),chunks=[];for await(const c of st)chunks.push(Buffer.from(c));return{name:dl.suggestedFilename(),bytes:Buffer.concat(chunks)}}
async function stampCount(bytes){const d=await pdfLib.PDFDocument.load(bytes);let n=0;for(const p of d.getPages()){const a=p.node.Annots();if(!a)continue;for(let i=0;i<a.size();i++){const q=a.lookup(i);if(q&&q.lookup(pdfLib.PDFName.of('Subtype'))?.asString?.()==='/Stamp')n++}}return n}
test('browser: shop review flags incomplete rows and zero-weight estimates stay finite',{skip:skipReason},async()=>{
 const bytes=await shopBytes();
 const {ctx,page,errs}=await openShop(bytes);
 assert.match(await figs(page),/0 lb known/);
 assert.match(await figs(page),/incomplete weight/);
 const list=await page.locator('#list').innerText();
 assert.match(list,/Zero weight on B1-1/);assert.match(list,/No weight on B1-2/);
 assert.match(await page.locator('#mat').innerText(),/weight incomplete/);
 const parts=await page.locator('#parts').innerText();
 assert.match(parts,/zero-weight/);assert.match(parts,/missing-weight/);
 const hrs=page.locator('#list input[data-h]').first();
 await hrs.fill('2');await hrs.dispatchEvent('input');
 const rate=page.locator('#r-shop');
 await rate.fill('100');await rate.dispatchEvent('input');
 await page.waitForFunction(()=>document.querySelector('#cost').textContent.includes('$200.00'));
 const cost=await page.locator('#cost').innerText();
 assert.match(cost,/Cost per lb unavailable/);assert.doesNotMatch(cost,/Infinity|NaN|∞/);
 let dl=await download(page,'#cmat'),rows=csv(dl.text),h=rows[0];
 assert.equal(dl.name,'Combined drawings material.csv');
 assert.ok(h.includes('Incomplete'));
 assert.ok(rows.some(r=>/missing weight/.test(r[h.indexOf('Incomplete')])),'material CSV surfaces incomplete weight');
 dl=await download(page,'#cpart');rows=csv(dl.text);h=rows[0];
 const iPart=h.indexOf('Part'),iFlags=h.indexOf('Flags'),iPage=h.indexOf('Page'),iWtText=h.indexOf('Part weight text');
 assert.ok(iPart>=0&&iFlags>=0&&iPage>=0&&iWtText>=0);
 const zero=rows.find(r=>r[iPart]==='B1-1'),miss=rows.find(r=>r[iPart]==='B1-2');
 assert.ok(zero&&miss);
 assert.equal(zero[iFlags],'zero-weight');assert.equal(zero[iWtText],'0');assert.equal(zero[iPage],'1');
 assert.match(miss[iFlags],/missing-weight/);assert.equal(miss[iWtText],'');
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: shop combine and separate PDFs work and stamps require explicit selection after reload',{skip:skipReason},async()=>{
 const bytes=await shopBytes();
 const ctx=await browser.newContext({acceptDownloads:true});const page=await ctx.newPage(),errs=[];
 page.on('pageerror',e=>errs.push(e.message));
 const open=async()=>{await page.goto(base+'/combine.html');await page.setInputFiles('#pick',{name:'shop.pdf',mimeType:'application/pdf',buffer:Buffer.from(bytes)});await page.waitForFunction(()=>!document.querySelector('#main').hidden&&document.querySelector('#list').textContent.includes('B1'),null,{timeout:20000})};
 await open();
 assert.equal(await page.locator('#o-st').inputValue(),'');
 await page.selectOption('#o-st','fab');
 assert.equal(await page.locator('#o-st').inputValue(),'fab');
 assert.doesNotMatch(await page.evaluate(()=>localStorage.getItem('shop-combiner2'))||'',/"stamp":"fab"/);
 let dl=await downloadBytes(page,'#make');
 assert.equal(await stampCount(dl.bytes),1,'explicit FOR FAB selection stamps the drawing page');
 await page.reload();
 await page.setInputFiles('#pick',{name:'shop.pdf',mimeType:'application/pdf',buffer:Buffer.from(bytes)});
 await page.waitForFunction(()=>!document.querySelector('#main').hidden&&document.querySelector('#list').textContent.includes('B1'),null,{timeout:20000});
 assert.equal(await page.locator('#o-st').inputValue(),'');
 dl=await downloadBytes(page,'#make');
 assert.equal(await stampCount(dl.bytes),0,'remembered FOR FAB stamp is not applied after reload');
 const z=await downloadBytes(page,'#sep');
 assert.equal(z.name,'Combined drawings.zip');assert.equal(z.bytes.slice(0,4).toString('hex'),'504b0304');
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: shop ordinary valid estimate uses confirmed weight and entered rates',{skip:skipReason},async()=>{
 const bytes=await shopBytes({rows:[
  {mark:'B1',qty:1,desc:'BEAM ASSEMBLY'},
  {mark:'B1-1',qty:1,desc:'W16X26',len:'10\'-0"',grade:'A992',wt:'260',tot:'260'},
 ]});
 const {ctx,page,errs}=await openShop(bytes);
 assert.match(await figs(page),/260 lb/);assert.match(await figs(page),/0\.13 tons/);
 assert.doesNotMatch(await page.locator('#list').innerText(),/incomplete/i);
 const hrs=page.locator('#list input[data-h]').first();
 await hrs.fill('2');await hrs.dispatchEvent('input');
 const mat=page.locator('#r-mat');await mat.fill('1');await mat.dispatchEvent('input');
 const shop=page.locator('#r-shop');await shop.fill('100');await shop.dispatchEvent('input');
 await page.waitForFunction(()=>document.querySelector('#cost').textContent.includes('$460.00'));
 const cost=await page.locator('#cost').innerText();
 assert.match(cost,/Material, 260 lb/);assert.match(cost,/Shop labor, 2\.0 hours/);
 assert.match(cost,/\$1\.77 per lb/);assert.doesNotMatch(cost,/unavailable|Infinity|NaN|∞/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: shop flags negative inch member lengths',{skip:skipReason},async()=>{
 const bytes=await shopBytes({rows:[
  {mark:'B1',qty:1,desc:'BEAM ASSEMBLY'},
  {mark:'N1',qty:1,desc:'W16X26',len:'-6"',grade:'A992',wt:'10',tot:'10'},
 ]});
 const {ctx,page,errs}=await openShop(bytes);
 assert.match(await page.locator('#list').innerText(),/Invalid length on N1/);
 const parts=await page.locator('#parts').innerText();
 assert.match(parts,/N1/);assert.match(parts,/-6"/);assert.match(parts,/invalid-length/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: shop rejects zero, conflicting and assumed-quantity weights as complete estimates',{skip:skipReason},async()=>{
 const bytes=await shopBytes({rows:[
  {mark:'B1',qty:1,desc:'BEAM ASSEMBLY'},
  {mark:'Z1',qty:1,desc:'W16X26',len:"10'-0\"",grade:'A992',wt:'0',tot:'0'},
  {mark:'C1',qty:2,desc:'W12X26',len:"8'-0\"",grade:'A992',wt:'10',tot:'25'},
  {mark:'Q1',qty:'',desc:'W10X12',len:"6'-0\"",grade:'A992',wt:'10',tot:''},
 ]});
 const {ctx,page,errs}=await openShop(bytes);
 const figsText=await figs(page);
 assert.match(figsText,/lb known/);assert.match(figsText,/incomplete weight/);
 const listText=await page.locator('#list').innerText();
 assert.match(listText,/Zero weight on Z1/);assert.match(listText,/Weight conflict on C1/);assert.match(listText,/No quantity on Q1/);
 assert.match(await page.locator('#mat').innerText(),/weight incomplete/);
 const matRate=page.locator('#r-mat');await matRate.fill('1');await matRate.dispatchEvent('input');
 const cost=await page.locator('#cost').innerText();
 assert.match(cost,/Estimate incomplete/);assert.match(cost,/Material cost unavailable/);
 assert.doesNotMatch(cost,/per lb\./);assert.doesNotMatch(cost,/Infinity|NaN|∞/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: shop adding drawings requires renewed explicit stamp selection',{skip:skipReason},async()=>{
 const one=await shopBytes();
 const two=await shopBytes({rows:[
  {mark:'B2',qty:1,desc:'COLUMN ASSEMBLY'},
  {mark:'B2-1',qty:1,desc:'HSS6X6X1/4',len:"10'-0\"",grade:'A500',wt:'304',tot:'304'},
 ]});
 const {ctx,page,errs}=await openShop(one);
 await page.selectOption('#o-st','fab');
 assert.equal(await page.locator('#o-st').inputValue(),'fab');
 await page.setInputFiles('#pick',{name:'shop-extra.pdf',mimeType:'application/pdf',buffer:Buffer.from(two)});
 await page.waitForFunction(()=>document.querySelector('#list').textContent.includes('B2'),null,{timeout:20000});
 assert.equal(await page.locator('#o-st').inputValue(),'');
 let dl=await downloadBytes(page,'#make');
 assert.equal(await stampCount(dl.bytes),0,'active FOR FAB selection must clear when drawings are added');
 await page.selectOption('#o-st','fab');
 dl=await downloadBytes(page,'#make');
 assert.equal(await stampCount(dl.bytes),2,'renewed explicit selection stamps all active drawings');
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: takeoff CSV and clipboard neutralize formulas and preserve safe values',{skip:skipReason},async()=>{
 const xml=`<?xml version="1.0"?><MarkupSummary Document="fixture.xml"><Markup><Page_Label>S1.0</Page_Label><Subject>=HYPERLINK("http://evil","click")</Subject><Comments>20</Comments><Label>W16X26</Label><Date>@SUM(A1) café</Date><Author>Estimator</Author><Count>1</Count><Unit>ft</Unit><Length>20</Length></Markup></MarkupSummary>`;
 const ctx=await browser.newContext({acceptDownloads:true});const page=await ctx.newPage(),errs=[];
 page.on('pageerror',e=>errs.push(e.message));
 await page.goto(base+'/');
 await page.setInputFiles('#pick',{name:'fixture.xml',mimeType:'text/xml',buffer:Buffer.from(xml)});
 await page.waitForFunction(()=>document.querySelector('#file').textContent.includes('fixture.xml')&&!document.querySelector('#figs').hidden,null,{timeout:20000});
 assert.equal(await page.evaluate(()=>Object.prototype.hasOwnProperty.call(window,'b')),false,'listNums must not leak a global b');
 const dl=await download(page,'#csv'),rows=csv(dl.text),h=rows[0];
 const iSub=h.indexOf('Subject'),iDate=h.indexOf('Date'),iSize=h.indexOf('Size');
 const row=rows.find(r=>r[iSize]==='W16X26');assert.ok(row);
 assert.equal(row[iSub],"'=HYPERLINK(\"http://evil\",\"click\")");
 assert.match(row[iDate],/^'@SUM\(A1\)/);
 await page.evaluate(()=>{window.__copied='';Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__copied=t}}})});
 await page.click('#copy');
 await page.waitForFunction(()=>window.__copied.includes('W16X26'));
 const copied=await page.evaluate(()=>window.__copied);
 assert.match(copied,/'=HYPERLINK\(""http:\/\/evil"",""click""\)/);
 assert.match(copied,/'@SUM\(A1\) café/);
 assert.ok(copied.split('\n')[0].split('\t').includes('Subject'));
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: column schedule CSV exports',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('HSS6X6X1/4 COLUMN',200,500,14)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#rows').textContent.includes('HSS6X6X1/4'));
 await gotoView(page,'schedule');
 const dl=await download(page,'#scExp'),rows=csv(dl.text),h=rows[0];
 assert.equal(dl.name,'planflow-column-schedule.csv');
 assert.deepEqual(h,['Mark','Size','Sheet','Qty','Components','Lower','Upper','Span (ft)','Weight (lb)','Status']);
 const row=rows.find(r=>r[h.indexOf('Size')]==='HSS6X6X1/4');assert.ok(row);
 assert.equal(row[h.indexOf('Sheet')],'S1.0');assert.equal(row[h.indexOf('Qty')],'1');
 assert.deepEqual(errs,[]);await ctx.close();
});

async function chooseLevel(page,mark,field,re){
 const sel=page.locator(`#rows .colmem[data-mark="${mark}"] select[data-f="${field}"]`);
 await page.waitForFunction(m=>!!document.querySelector(`#rows .colmem[data-mark="${m}"]`),mark);
 const opts=await sel.locator('option').evaluateAll(os=>os.map(o=>({v:o.value,t:o.textContent})));
 const hit=opts.find(o=>re.test(o.t));
 if(!hit)throw Error('level option not found: '+re+' in '+JSON.stringify(opts));
 await sel.selectOption(hit.v);
}
async function confirmAllLevels(page){
 await gotoView(page,'levels');
 const n=await page.locator('#lvs [data-lvok]').count();
 for(let i=0;i<n;i++){const b=page.locator('#lvs [data-lvok]').first();if(await b.count())await b.click()}
 await page.waitForFunction(()=>!document.querySelector('#lvs [data-lvok]'));
}
test('browser: three identical columns independently edit levels, sizes, verification, schedule and reload',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('HSS6X6X1/4 COLUMN',180,500,14);put('HSS6X6X1/4 COLUMN',400,500,14);put('HSS6X6X1/4 COLUMN',620,500,14);put("T/FTG 0'-0\"",100,660,12);put("T/SLAB 10'-0\"",100,630,12);put("T/STEEL 14'-0\"",100,600,12)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelectorAll('#rows .colmem').length===3);
 await confirmAllLevels(page);
 await gotoView(page,'list');
 assert.equal(await page.locator('#rows .colmem').count(),3);
 await chooseLevel(page,'C1','lo',/T\/FTG 0/);await chooseLevel(page,'C1','hi',/T\/SLAB 10/);
 await chooseLevel(page,'C2','lo',/T\/FTG 0/);await chooseLevel(page,'C2','hi',/T\/STEEL 14/);
 await chooseLevel(page,'C3','lo',/T\/FTG 0/);await chooseLevel(page,'C3','hi',/T\/SLAB 10/);
 const ded=page.locator('#rows .colmem[data-mark="C3"] input[data-f="ded"]');
 await ded.fill('6"');await ded.dispatchEvent('change');
 await page.waitForFunction(()=>document.querySelector('#rows .colmem[data-mark="C3"] [data-mw]').textContent.includes('181 lb'));
 assert.match(await figs(page),/637 lb/);
 assert.match(await page.locator('#rows .colmem[data-mark="C3"] [data-msrc]').innerText(),/estimated bearing difference/);
 const c1id=await page.locator('#rows .colmem[data-mark="C1"]').getAttribute('data-member');
 await gotoView(page,'schedule');
 await page.waitForFunction(()=>document.querySelectorAll('#sch .sch-track').length===3);
 const handle=page.locator(`#sch .sch-track[data-member="${c1id}"] .hnd.hi`);
 const hb=await handle.boundingBox();
 const targetTop=await page.locator('#sch .sch-axis .lv').filter({hasText:/14'-0"/}).first().evaluate(el=>parseFloat(el.style.top));
 const sb=await page.locator('#sch .sch').boundingBox();
 await page.mouse.move(hb.x+hb.width/2,hb.y+hb.height/2);
 await page.mouse.down();
 await page.mouse.move(hb.x+hb.width/2,sb.y+targetTop,{steps:6});
 await page.mouse.up();
 await page.waitForFunction(()=>{const k=Object.keys(localStorage).find(x=>x.startsWith('takeoff:fp:'));if(!k)return false;const o=JSON.parse(localStorage.getItem(k));return Object.values(o['~model']?.members||{}).some(m=>m.hi&&m.ded==='0\'-6"')});
 await gotoView(page,'list');
 await page.waitForFunction(()=>document.querySelector('#rows .colmem[data-mark="C1"] [data-mw]').textContent.includes('266 lb'));
 assert.match(await page.locator('#rows .colmem[data-mark="C1"] [data-msrc]').innerText(),/estimated bearing difference/);
 assert.match(await figs(page),/713 lb/);
 const z=page.locator('#rows .colmem[data-mark="C1"] input[data-f="z"]');
 await z.fill('W12X26');await z.dispatchEvent('change');
 await page.waitForFunction(()=>document.querySelector('#rows .colmem[data-mark="C1"]').textContent.includes('W12X26')&&document.querySelector('#rows .colmem[data-mark="C1"] [data-mw]').textContent.includes('364 lb'));
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('811 lb'));
 const mv=page.locator('#rows .colmem[data-mark="C1"] [data-mv]');
 await mv.click();
 await page.waitForFunction(()=>document.querySelector('#rows .colmem[data-mark="C1"] [data-mv]').textContent==='Verified');
 assert.equal(await page.locator('#rows .colmem[data-mark="C2"] [data-mv]').textContent(),'Verify');
 await gotoView(page,'schedule');
 await page.waitForFunction(()=>document.querySelectorAll('#sch .sch-track').length===3);
 const sch=await page.locator('#sch').innerText();
 assert.match(sch,/C1/);assert.match(sch,/C2/);assert.match(sch,/C3/);
 let dl=await download(page,'#scExp'),rows=csv(dl.text),h=rows[0];
 assert.equal(rows.filter(r=>/^C\d$/.test(r[h.indexOf('Mark')])).length,3);
 const r1=rows.find(r=>r[h.indexOf('Mark')]==='C1'),r2=rows.find(r=>r[h.indexOf('Mark')]==='C2'),r3=rows.find(r=>r[h.indexOf('Mark')]==='C3');
 assert.equal(r1[h.indexOf('Size')],'W12X26');assert.equal(r1[h.indexOf('Span (ft)')],'14.0000');assert.equal(r1[h.indexOf('Weight (lb)')],'364.0');
 assert.equal(r2[h.indexOf('Size')],'HSS6X6X1/4');assert.equal(r2[h.indexOf('Span (ft)')],'14.0000');assert.equal(r2[h.indexOf('Weight (lb)')],'266.3');
 assert.equal(r3[h.indexOf('Span (ft)')],'9.5000');assert.equal(r3[h.indexOf('Weight (lb)')],'180.7');
 assert.match(r3[h.indexOf('Status')],/estimated bearing difference/);
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#file').textContent.includes('fixture.pdf')&&!document.querySelector('#figs').hidden,null,{timeout:20000});
 await gotoView(page,'list');
 await page.waitForFunction(()=>document.querySelectorAll('#rows .colmem').length===3);
 assert.match(await page.locator('#rows .colmem[data-mark="C1"]').innerText(),/W12X26/);
 assert.equal(await page.locator('#rows .colmem[data-mark="C1"] [data-mv]').textContent(),'Verified');
 assert.match(await page.locator('#rows .colmem[data-mark="C2"] [data-mw]').innerText(),/266 lb/);
 assert.match(await figs(page),/811 lb/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: ignoring and restoring an individual column member changes totals without touching others',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('HSS6X6X1/4 COLUMN',180,500,14);put('HSS6X6X1/4 COLUMN',400,500,14);put('HSS6X6X1/4 COLUMN',620,500,14)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelectorAll('#rows .colmem').length===3);
 await gotoView(page,'list');
 for(const mark of ['C1','C2','C3']){const inp=page.locator(`#rows .colmem[data-mark="${mark}"] input[data-f="f"]`);await inp.fill("10'-0\"");await inp.dispatchEvent('change');await page.waitForFunction(m=>document.querySelector(`#rows .colmem[data-mark="${m}"] [data-mw]`).textContent.includes('190 lb'),mark)}
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('571 lb'));
 await gotoView(page,'callouts');
 const occ=page.locator('#coList .occ[data-member]');
 assert.equal(await occ.count(),3);
 const c2=page.locator('#coList .occ[data-member]').nth(1);
 await c2.locator('[data-st="ignored"]').click();
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('380 lb'));
 assert.match(await page.locator('#figs').innerText(),/2\s*draft columns/);
 await page.waitForFunction(()=>{const x=document.querySelectorAll('#coList .occ[data-member]')[1];return x&&(x.textContent.includes('Ignored')||x.classList.contains('ignored'))});
 await page.locator('#coList .occ[data-member]').nth(1).locator('[data-st="ignored"]').click();
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('571 lb'));
 assert.match(await page.locator('#figs').innerText(),/3\s*draft columns/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: datum-aware levels never merge equal elevations and incompatible assignments stay unresolved',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('HSS6X6X1/4 COLUMN',400,500,14);put("DATUM A T/FTG EL 100'-0\"",100,660,12);put("DATUM B T/FTG EL 100'-0\"",100,630,12);put("DATUM A T/SLAB EL 110'-0\"",100,600,12);put("DATUM B T/SLAB EL 110'-0\"",100,570,12)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#rows').textContent.includes('HSS6X6X1/4'));
 await gotoView(page,'levels');
 assert.equal(await page.locator('#lvs .lv').count(),4);
 const lvt=await page.locator('#lvs').innerText();
 assert.equal((lvt.match(/datum A/g)||[]).length,2);assert.equal((lvt.match(/datum B/g)||[]).length,2);
 assert.equal((lvt.match(/100'-0"/g)||[]).length,2);
 await confirmAllLevels(page);
 await gotoView(page,'list');
 await chooseLevel(page,'C1','lo',/T\/FTG.*· A 100/);
 await chooseLevel(page,'C1','hi',/T\/SLAB.*· B 110/);
 await page.waitForFunction(()=>/incompatible or unknown datums/.test(document.querySelector('#rows .colmem [data-msrc]').textContent));
 assert.match(await page.locator('#rows .colmem [data-msrc]').innerText(),/Check: levels use incompatible or unknown datums/);
 assert.match(await page.locator('#rows .colmem [data-mw]').innerText(),/no length/);
 assert.match(await figs(page),/0 lb/);
 await chooseLevel(page,'C1','hi',/T\/SLAB.*· A 110/);
 await page.waitForFunction(()=>document.querySelector('#rows .colmem [data-mw]').textContent.includes('190 lb'));
 assert.match(await page.locator('#rows .colmem [data-msrc]').innerText(),/estimated bearing difference/);
 assert.match(await figs(page),/190 lb/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: local stepped and negative/zero manual levels keep identity and estimated basis',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('HSS6X6X1/4 COLUMN',400,500,14)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#rows').textContent.includes('HSS6X6X1/4'));
 await gotoView(page,'levels');
 const add=async(type,name,datum,val)=>{await page.selectOption('#lvType',type);await page.fill('#lvName',name);await page.fill('#lvDatum',datum);await page.fill('#lvIn',val);await page.click('#lvAdd');await page.waitForFunction(n=>document.querySelector('#lvs').textContent.includes(n),name)};
 await add('FTG','STEP A','A',"-4'-0\"");
 await add('FTG','STEP B','A',"0'-0\"");
 await add('SLAB','TOP','A',"10'-0\"");
 await add('FIN','LOCAL A','A',"20'-0\"");
 await add('FIN','LOCAL B','A',"20'-0\"");
 assert.equal(await page.locator('#lvs .lv').count(),5);
 const lvt=await page.locator('#lvs').innerText();
 assert.match(lvt,/STEP A/);assert.match(lvt,/STEP B/);assert.match(lvt,/LOCAL A/);assert.match(lvt,/LOCAL B/);
 assert.ok((lvt.match(/20'-0"/g)||[]).length>=2,'equal numeric local levels remain separate');
 await gotoView(page,'list');
 await chooseLevel(page,'C1','lo',/STEP A/);
 await chooseLevel(page,'C1','hi',/TOP/);
 await page.waitForFunction(()=>document.querySelector('#rows .colmem [data-mw]').textContent.includes('266 lb'));
 assert.match(await page.locator('#rows .colmem [data-msrc]').innerText(),/estimated bearing difference/);
 await gotoView(page,'schedule');
 const dl=await download(page,'#scExp'),rows=csv(dl.text),h=rows[0],r=rows.find(x=>x[h.indexOf('Mark')]==='C1');
 assert.ok(r);assert.equal(r[h.indexOf('Span (ft)')],'14.0000');assert.equal(r[h.indexOf('Weight (lb)')],'266.3');
 assert.match(r[h.indexOf('Status')],/estimated bearing difference/);assert.doesNotMatch(r[h.indexOf('Status')],/fabrication/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: legacy grouped column edits migrate conservatively, remain visible and are not auto-assigned',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('HSS6X6X1/4 COLUMN',180,500,14);put('HSS6X6X1/4 COLUMN',400,500,14);put('HSS6X6X1/4 COLUMN',620,500,14);put("T/FTG 0'-0\"",100,660,12);put("T/SLAB 10'-0\"",100,630,12)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelectorAll('#rows .colmem').length===3);
 const rowKey='S|1|HSS6X6X1/4||||col';
 await page.evaluate(({rowKey})=>{
  const k=Object.keys(localStorage).find(x=>x.startsWith('takeoff:fp:'));
  const old={[rowKey]:{lo:'L1',hi:'L2',ded:'6"',q:2},'~lv':[{id:'L1',ft:0,type:'FTG',label:'T/FTG'},{id:'L2',ft:10,type:'SLAB',label:'T/SLAB'}],'~lvk':{'0|FTG|':'confirmed'}};
  localStorage.setItem(k,JSON.stringify(old));
 },{rowKey});
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#file').textContent.includes('fixture.pdf')&&!document.querySelector('#figs').hidden,null,{timeout:20000});
 await gotoView(page,'list');
 await page.waitForFunction(()=>document.querySelectorAll('#rows .colmem').length===3);
 const rowsText=await page.locator('#rows').innerText();
 assert.match(rowsText,/Legacy assignment needs review/);
 assert.match(await figs(page),/0 lb/);
 for(const mark of ['C1','C2','C3']){
  const card=page.locator(`#rows .colmem[data-mark="${mark}"]`);
  assert.match(await card.locator('[data-msrc]').innerText(),/legacy assignment needs review/);
  assert.equal(await card.locator('select[data-f="lo"]').inputValue(),'');
  assert.equal(await card.locator('select[data-f="hi"]').inputValue(),'');
 }
 await gotoView(page,'verify');
 const ck=await page.locator('#cks').innerText();
 assert.match(ck,/Legacy assignment needs review/);assert.match(ck,/not copied to individual members/);
 await gotoView(page,'levels');
 const lv=await page.locator('#lvs').innerText();
 assert.match(lv,/T\/FTG/);assert.match(lv,/confirmed/);
 const stored=await page.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('takeoff:'))return JSON.parse(localStorage.getItem(k))||{};return{}});
 assert.equal(stored[rowKey].lo,'L1');assert.equal(stored[rowKey].ded,'6"');
 assert.equal(stored['~legacyEd'][rowKey].lo,'L1');
 const rev=stored['~model'].review.find(r=>r.type==='legacy-ambiguous-assignment');
 assert.ok(rev);assert.equal(rev.targetIds.length,3);assert.equal(rev.fields.lo,'L1');assert.equal(rev.fields.ded,'6"');
 assert.equal(stored['~lvk']['0|FTG||T/FTG'],'confirmed');
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#file').textContent.includes('fixture.pdf')&&!document.querySelector('#figs').hidden,null,{timeout:20000});
 await gotoView(page,'list');
 assert.match(await page.locator('#rows').innerText(),/Legacy assignment needs review/);
 assert.match(await figs(page),/0 lb/);
 const stored2=await page.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('takeoff:'))return JSON.parse(localStorage.getItem(k))||{};return{}});
 assert.equal(stored2[rowKey].lo,'L1');assert.equal(stored2['~model'].review.filter(r=>r.type==='legacy-ambiguous-assignment').length,1);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: duplicate callouts on one geometry stay one quantity group with no fabricated member locations',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('(4) W16X26',240,370,14);put('(4) W16X26',380,370,14);line(p)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('2,080 lb'));
 assert.equal(await page.locator('#rows .colmem').count(),0);
 await gotoView(page,'callouts');
 const dl=await download(page,'#coExp'),rows=csv(dl.text),h=rows[0],iSize=h.indexOf('Size'),iQ=h.indexOf('Qty'),iMid=h.indexOf('Member ID'),iG=h.indexOf('Quantity group');
 assert.ok(iMid>=0&&iG>=0);
 const r=rows.find(x=>x[iSize]==='W16X26');assert.ok(r);assert.equal(r[iQ],'4');assert.equal(r[iMid],'');assert.match(r[iG],/^qg\|/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: legacy extracted level references migrate and cleared assignments stay cleared across reload and export',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('HSS6X6X1/4 COLUMN',400,500,14);put("T/FTG 0'-0\"",100,660,12);put("T/SLAB 10'-0\"",100,630,12)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelectorAll('#rows .colmem').length===1);
 await gotoView(page,'list');
 const rowKey='S|1|HSS6X6X1/4||||col';
 await page.evaluate(({rowKey})=>{
  const k=Object.keys(localStorage).find(x=>x.startsWith('takeoff:fp:'));
  localStorage.setItem(k,JSON.stringify({[rowKey]:{lo:'g0_FTG_',hi:'g10_SLAB_',ded:'6"'},'~lvk':{'0|FTG|':'confirmed','10|SLAB|':'confirmed'}}));
 },{rowKey});
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#file').textContent.includes('fixture.pdf')&&!document.querySelector('#figs').hidden,null,{timeout:20000});
 await page.waitForFunction(()=>document.querySelectorAll('#rows .colmem').length===1);
 await gotoView(page,'list');
 const memberId=await page.locator('#rows .colmem').first().getAttribute('data-member');
 const card=()=>page.locator('#rows .colmem').first();
 assert.equal(await card().locator('select[data-f="lo"]').inputValue(),'g0_FTG__T_FTG');
 assert.equal(await card().locator('select[data-f="hi"]').inputValue(),'g10_SLAB__T_SLAB');
 assert.equal(await card().locator('input[data-f="ded"]').inputValue(),'6"');
 assert.match(await card().locator('[data-mw]').innerText(),/181 lb/);
 assert.match(await figs(page),/181 lb/);
 const stored=async()=>page.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('takeoff:'))return JSON.parse(localStorage.getItem(k))||{};return{}});
 let st=await stored();
 assert.equal(st['~model'].members[memberId].lo,'g0_FTG__T_FTG');
 assert.equal(st['~model'].members[memberId].hi,'g10_SLAB__T_SLAB');
 assert.equal(st['~model'].members[memberId].ded,'6"');
 assert.deepEqual(st['~legacyEd'][rowKey],{lo:'g0_FTG_',hi:'g10_SLAB_',ded:'6"'});
 assert.equal(st[rowKey].lo,'g0_FTG_');
 await card().locator('select[data-f="lo"]').selectOption('');
 await card().locator('select[data-f="hi"]').selectOption('');
 const ded=card().locator('input[data-f="ded"]');
 await ded.fill('');await ded.dispatchEvent('change');
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('0 lb'));
 assert.equal(await card().locator('select[data-f="lo"]').inputValue(),'');
 assert.equal(await card().locator('select[data-f="hi"]').inputValue(),'');
 assert.equal(await card().locator('input[data-f="ded"]').inputValue(),'');
 assert.match(await card().locator('[data-mw]').innerText(),/no length/);
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#file').textContent.includes('fixture.pdf')&&!document.querySelector('#figs').hidden,null,{timeout:20000});
 await page.waitForFunction(()=>document.querySelectorAll('#rows .colmem').length===1);
 await gotoView(page,'list');
 assert.equal(await card().locator('select[data-f="lo"]').inputValue(),'');
 assert.equal(await card().locator('select[data-f="hi"]').inputValue(),'');
 assert.equal(await card().locator('input[data-f="ded"]').inputValue(),'');
 assert.match(await card().locator('[data-mw]').innerText(),/no length/);
 assert.match(await figs(page),/0 lb/);
 st=await stored();
 assert.equal(st['~model'].members[memberId].lo,'');
 assert.equal(st['~model'].members[memberId].hi,'');
 assert.equal(st['~model'].members[memberId].ded,'');
 assert.deepEqual(st['~legacyEd'][rowKey],{lo:'g0_FTG_',hi:'g10_SLAB_',ded:'6"'});
 const dl=await download(page,'#csv'),rows=csv(dl.text),h=rows[0];
 const r=rows.find(x=>x[h.indexOf('Size')]==='HSS6X6X1/4');assert.ok(r);
 assert.equal(r[h.indexOf('Length (ft)')],'');assert.equal(r[h.indexOf('Weight (lb)')],'');
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: grouped non-column row edits reconcile displayed values, totals, summaries and exports across reload',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('(4) W16X26',260,370,14);put('(4) W16X26',260,320,14);line(p,200,350);line(p,200,300)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('4,160 lb'));
 await gotoView(page,'list');
 assert.equal(await page.locator('#rows input[data-r="0"][data-f="q"]').inputValue(),'8');
 const q=page.locator('#rows input[data-r="0"][data-f="q"]');
 await q.fill('5');await q.dispatchEvent('input');
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('2,600 lb'));
 assert.match(await page.locator('#rows [data-rw="0"]').innerText(),/2,600 lb/);
 let dl=await download(page,'#csv'),rows=csv(dl.text),h=rows[0];
 let r=rows.find(x=>x[h.indexOf('Size')]==='W16X26');assert.ok(r);
 assert.equal(r[h.indexOf('Qty')],'5');assert.equal(r[h.indexOf('Components')],'5');assert.equal(r[h.indexOf('Weight (lb)')],'2600');
 const f=page.locator('#rows input[data-r="0"][data-f="f"]');
 await f.fill("30'-0\"");await f.dispatchEvent('input');
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('3,900 lb'));
 assert.match(await page.locator('#rows [data-rw="0"]').innerText(),/3,900 lb/);
 await page.selectOption('#rows select[data-r="0"][data-f="k"]','col');
 await page.waitForFunction(()=>/5\s*draft columns/.test(document.querySelector('#figs').textContent));
 assert.match(await page.locator('#rows [data-rw="0"]').innerText(),/3,900 lb/);
 dl=await download(page,'#csv');rows=csv(dl.text);h=rows[0];
 r=rows.find(x=>x[h.indexOf('Size')]==='W16X26');assert.ok(r);
 assert.equal(r[h.indexOf('Type')],'Column');assert.equal(r[h.indexOf('Qty')],'5');assert.equal(r[h.indexOf('Length (ft)')],'30');assert.equal(r[h.indexOf('Weight (lb)')],'3900');
 await gotoView(page,'callouts');
 dl=await download(page,'#coExp');rows=csv(dl.text);h=rows[0];
 const co=rows.filter(x=>x[h.indexOf('Size')]==='W16X26');assert.equal(co.length,2);
 assert.ok(co.every(x=>x[h.indexOf('Type')]==='col'&&x[h.indexOf('Length')]==='30.0000'&&x[h.indexOf('Steel list qty')]==='5'));
 await gotoView(page,'schedule');
 dl=await download(page,'#scExp');rows=csv(dl.text);h=rows[0];
 r=rows.find(x=>x[h.indexOf('Size')]==='W16X26');assert.ok(r);
 assert.equal(r[h.indexOf('Qty')],'5');assert.equal(r[h.indexOf('Span (ft)')],'30.0000');assert.equal(r[h.indexOf('Weight (lb)')],'3900.0');assert.match(r[h.indexOf('Status')],/manual length/);
 await page.evaluate(()=>{
  const k=Object.keys(localStorage).find(x=>x.startsWith('takeoff:fp:')),o=JSON.parse(localStorage.getItem(k));
  const rk=Object.keys(o).find(x=>x.startsWith('S|')&&x.includes('W16X26'));o[rk].z='W18X35';localStorage.setItem(k,JSON.stringify(o));
 });
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#file').textContent.includes('fixture.pdf')&&!document.querySelector('#figs').hidden,null,{timeout:20000});
 await gotoView(page,'list');
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('5,250 lb'));
 assert.match(await page.locator('#rows').innerText(),/W18X35/);
 assert.match(await page.locator('#rows [data-rw="0"]').innerText(),/5,250 lb/);
 assert.match(await page.locator('#figs').innerText(),/5\s*draft columns/);
 dl=await download(page,'#csv');rows=csv(dl.text);h=rows[0];
 r=rows.find(x=>x[h.indexOf('Size')]==='W18X35');assert.ok(r);
 assert.equal(r[h.indexOf('Type')],'Column');assert.equal(r[h.indexOf('Qty')],'5');assert.equal(r[h.indexOf('Length (ft)')],'30');assert.equal(r[h.indexOf('Lb/ft')],'35');assert.equal(r[h.indexOf('Weight (lb)')],'5250');
 await gotoView(page,'callouts');
 dl=await download(page,'#coExp');rows=csv(dl.text);h=rows[0];
 assert.ok(rows.some(x=>x[h.indexOf('Size')]==='W18X35'&&x[h.indexOf('Type')]==='col'&&x[h.indexOf('Steel list qty')]==='5'));
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: verifying one member finding leaves unrelated member findings open and does not set member-wide verification',{skip:skipReason},async()=>{
 const bytes=await makePdf((p,put)=>{put('HSS6X6X1/4 COLUMN',400,500,14)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelectorAll('#rows .colmem').length===1);
 await gotoView(page,'list');
 const memberId=await page.locator('#rows .colmem').first().getAttribute('data-member');
 const z=page.locator('#rows .colmem input[data-f="z"]');
 await z.fill('HSS99X99X1/4');await z.dispatchEvent('change');
 await page.waitForFunction(()=>document.querySelector('#nv').textContent.includes('(2)'));
 await gotoView(page,'verify');
 const cks=await page.locator('#cks').innerText();
 assert.match(cks,/no catalog weight matches this size/);assert.match(cks,/size or height incomplete/);
 const stored=()=>page.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('takeoff:'))return JSON.parse(localStorage.getItem(k))||{};return{}});
 await page.locator('#cks .ck').filter({hasText:'no catalog weight matches this size'}).locator('[data-ok]').click();
 await page.waitForFunction(()=>document.querySelector('#nv').textContent.includes('(1)'));
 assert.match(await page.locator('#cks').innerText(),/size or height incomplete/);
 let st=await stored();
 assert.equal(st['~model'].members[memberId]?.st,undefined,'individual check verification must not mark the whole member verified');
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#file').textContent.includes('fixture.pdf')&&!document.querySelector('#figs').hidden,null,{timeout:20000});
 await page.waitForFunction(()=>document.querySelector('#nv').textContent.includes('(1)'));
 await gotoView(page,'verify');
 assert.doesNotMatch(await page.locator('#cks').innerText(),/no catalog weight matches this size/);
 assert.match(await page.locator('#cks').innerText(),/size or height incomplete/);
 await page.locator('#cks .ck').filter({hasText:'size or height incomplete'}).locator('[data-ok]').click();
 await page.waitForFunction(()=>document.querySelector('#nv').textContent.includes('(0)'));
 st=await stored();
 assert.equal(st['~model'].members[memberId]?.st,undefined);
 assert.deepEqual(errs,[]);await ctx.close();
});

test('browser: generated adversarial review signals match the real verification queue and exported review status',{skip:skipReason},async()=>{
 const spec={id:'adversarial-01',tier:'adversarial',seed:63001};
 const fx=await G.generateFixture(spec);
 const built=await P.importFixture(fx.bytes);
 const predictions=P.extractPredictions(built);
 const scored=M.scorePredictions(fx.manifest,predictions);
 const {ctx,page,errs}=await openPdf(fx.bytes);
 await page.waitForFunction(()=>document.querySelector('#rows').textContent.includes('HSS6X6X1/4'));
 await gotoView(page,'verify');
 const queue=await page.evaluate(()=>checks().map(c=>({k:c.k,page:c.page,title:c.title,note:c.note,id:c.id})));
 const queueText=await page.locator('#cks').innerText();
 const findCheck=(kind,re)=>{const c=queue.find(x=>x.k===kind&&re.test(x.title));assert.ok(c,'queue is missing '+kind+' matching '+re);return c};
 findCheck('qty',/repeated explicit quantity 4/);
 findCheck('wt',/L4X4X1\/4 has no weight/);
 findCheck('unknown',/Suspected steel callout: HSS6X6X/);
 findCheck('unknown',/Suspected steel callout: M6X4\.4/);
 findCheck('conf',/W16X26 or W14X22/);
 findCheck('ref',/Points to S9\.9, which is not in this set/);
 findCheck('ref',/view 5 was not recognized/);
 findCheck('ref',/more than one target matches/);
 findCheck('line',/Beam line with no size, 20'-0"/);
 findCheck('line',/Beam line with no size, 22'-0"/);
 findCheck('col',/HSS6X6X1\/4 column C1/);
 findCheck('place',/2L4X4X1\/4 is not on a plan/);
 assert.match(queueText,/W16X26 has no length/);
 const signalKinds=new Set(predictions.reviewSignals.map(s=>s.kind));
 for(const k of ['ambiguous-quantity','missing-weight','unrecognized-callout','partial-callout','unlabeled-beam','conflicting-section-labels','unresolved-reference-missing-sheet','unresolved-reference-missing-view','ambiguous-reference','column-height-unassigned','ambiguous-level-proposal','detail-only'])assert.ok(signalKinds.has(k),'benchmark review signal '+k);
 const missedKinds=scored.diagnostics.review.missed.map(x=>x.kind);
 assert.ok(missedKinds.includes('ambiguous-geometry'),'benchmark records the ambiguous-geometry review miss');
 assert.doesNotMatch(queueText,/ambiguous.geometry|competing beam lines/i,'real queue also has no ambiguous-geometry finding');
 await gotoView(page,'callouts');
 const dlCo=await download(page,'#coExp');
 const coRows=csv(dlCo.text),coH=coRows[0];
 const iStatus=coH.indexOf('Status'),iMid=coH.indexOf('Member ID'),iGid=coH.indexOf('Quantity group');
 assert.ok(iStatus>=0&&iMid>=0&&iGid>=0);
 const byEntity=new Map();
 for(const row of coRows.slice(1)){
  if(row[iMid])byEntity.set(row[iMid],row);
  if(row[iGid])byEntity.set(row[iGid],row);
 }
 const entitySignals=predictions.reviewSignals.filter(s=>s.entityId);
 assert.ok(entitySignals.length>=5);
 for(const sig of entitySignals){
  const row=byEntity.get(sig.entityId);assert.ok(row,'reconciliation export is missing '+sig.entityId);
  const st=row[iStatus];
  assert.notEqual(st,'verified');assert.notEqual(st,'ignored');
  if(['ambiguous-quantity','unlabeled-beam','column-height-unassigned','explicit-quantity'].includes(sig.kind))assert.equal(st,'unresolved',sig.kind+' exported status');
  else assert.ok(['draft','unresolved','detail-only'].includes(st),sig.kind+' exported status '+st);
 }
 const dlAudit=await download(page,'#audExp');
 const aRows=csv(dlAudit.text),aH=aRows[0];
 const iReason=aH.indexOf('Reason'),iReview=aH.indexOf('Review status'),iSheet=aH.indexOf('Sheet'),iPage=aH.indexOf('Page'),iX=aH.indexOf('X'),iY=aH.indexOf('Y');
 const auditReason={ 'unrecognized-callout':'unrecognized','partial-callout':'partial','missing-weight':'missing-weight','unlabeled-beam':'unlabeled-beam','ambiguous-quantity':'ambiguous-quantity','explicit-quantity':'multiplied-callout','typ-note':'typ-note' };
 for(const sig of predictions.reviewSignals){
  const reason=auditReason[sig.kind];if(!reason)continue;
  const row=aRows.slice(1).find(r=>r[iReason]===reason&&+r[iPage]===sig.page&&Math.abs(+r[iX]-sig.anchor.x)<=2&&Math.abs(+r[iY]-sig.anchor.y)<=2);
  assert.ok(row,'audit export is missing '+sig.kind+' on page '+sig.page+' at '+sig.anchor.x+','+sig.anchor.y);
  const expectedStatus=String(row[iSheet]).includes('S3.0')?'ignored':'open';
  assert.equal(row[iReview],expectedStatus,'audit status for '+reason+' on '+row[iSheet]);
 }
 await gotoView(page,'verify');
 const unrec=queue.find(c=>c.k==='unknown'&&/M6X4\.4/.test(c.title));assert.ok(unrec);
 const open0=+(await page.locator('#nv').innerText()).match(/\((\d+)\)/)[1];
 await page.locator('#cks .ck').filter({hasText:'M6X4.4'}).first().locator('[data-ok]').click();
 await page.waitForFunction(n=>{const m=document.querySelector('#nv').textContent.match(/\((\d+)\)/);return m&&+m[1]===n-1},open0);
 await gotoView(page,'callouts');
 const dlAudit2=await download(page,'#audExp');
 const a2=csv(dlAudit2.text),a2H=a2[0];
 const r2=a2.slice(1).find(r=>r[a2H.indexOf('Reason')]==='unrecognized'&&r[a2H.indexOf('Text')].includes('M6X4.4'));
 assert.ok(r2);assert.equal(r2[a2H.indexOf('Review status')],'verified');
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: generated realistic review signals and quantity-group statuses match queue and exports',{skip:skipReason},async()=>{
 const spec={id:'realistic-01',tier:'realistic',seed:62001};
 const fx=await G.generateFixture(spec);
 const built=await P.importFixture(fx.bytes);
 const predictions=P.extractPredictions(built);
 const {ctx,page,errs}=await openPdf(fx.bytes);
 await page.waitForFunction(()=>document.querySelector('#rows').textContent.includes('W12X26'));
 await gotoView(page,'verify');
 const queue=await page.evaluate(()=>checks().map(c=>({k:c.k,page:c.page,title:c.title,note:c.note,id:c.id})));
 const findCheck=(kind,re)=>{const c=queue.find(x=>x.k===kind&&re.test(x.title));assert.ok(c,'queue is missing '+kind+' matching '+re);return c};
 findCheck('qty',/W16X26: explicit quantity 4/);
 findCheck('qty',/W12X26: typical note, quantity 1/);
 findCheck('qty',/W16X26: explicit quantity 2/);
 findCheck('col',/HSS6X6X1\/4 column C1/);
 findCheck('col',/HSS4X4X1\/4 column C2/);
 findCheck('col',/HSS6X6X1\/4 column C3/);
 findCheck('place',/L4X4X1\/4 is not on a plan/);
 findCheck('ref',/Points to S9\.9, which is not in this set/);
 findCheck('ref',/more than one target matches/);
 await gotoView(page,'callouts');
 const dlCo=await download(page,'#coExp');
 const coRows=csv(dlCo.text),coH=coRows[0];
 const iStatus=coH.indexOf('Status'),iMid=coH.indexOf('Member ID'),iGid=coH.indexOf('Quantity group');
 const byEntity=new Map();
 for(const row of coRows.slice(1)){
  if(row[iMid])byEntity.set(row[iMid],row);
  if(row[iGid])byEntity.set(row[iGid],row);
 }
 for(const sig of predictions.reviewSignals.filter(s=>s.entityId)){
  const row=byEntity.get(sig.entityId);assert.ok(row,'reconciliation export is missing '+sig.entityId);
  const st=row[iStatus];
  assert.notEqual(st,'verified');assert.notEqual(st,'ignored');
  if(['explicit-quantity','typ-note','column-height-unassigned'].includes(sig.kind))assert.equal(st,'unresolved',sig.kind+' should be unresolved in export');
  else assert.ok(['draft','unresolved','detail-only'].includes(st),sig.kind+' exported status '+st);
 }
 const dlAudit=await download(page,'#audExp');
 const aRows=csv(dlAudit.text),aH=aRows[0];
 const rIdx=aH.indexOf('Reason'),sIdx=aH.indexOf('Review status'),pIdx=aH.indexOf('Page');
 const multiplied=aRows.slice(1).filter(r=>r[rIdx]==='multiplied-callout');
 assert.equal(multiplied.length,2);for(const r of multiplied){assert.equal(r[sIdx],'open');assert.ok([1,2].includes(+r[pIdx]))}
 const typ=aRows.slice(1).find(r=>r[rIdx]==='typ-note');assert.ok(typ);assert.equal(typ[sIdx],'open');
 const missing=aRows.slice(1).find(r=>r[rIdx]==='missing-weight');assert.ok(missing);assert.equal(missing[sIdx],'ignored');
 assert.deepEqual(errs,[]);await ctx.close();
});
