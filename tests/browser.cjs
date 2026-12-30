const assert=require('node:assert/strict');
const {test,before,after}=require('node:test');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const pdfLib=require('../pdf-lib.min.js');
const root=path.resolve(__dirname,'..');
let chromium=null,exe=null;
for(const p of ['/home/mark/.nvm/versions/node/v26.9.0/lib/node_modules/openclaw/node_modules/playwright-core','playwright-core']){try{chromium=require(p).chromium;break}catch{}}
for(const p of [process.env.CHROME_PATH,'/home/mark/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome','/home/mark/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome','/home/mark/.cache/ms-playwright/chromium-1208/chrome-linux64/chrome'])if(p&&fs.existsSync(p)){exe=p;break}
const enabled=!!(chromium&&exe);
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
test('browser: explicit quantity queue, edits, recalculation and exports stay in sync',{skip:!enabled},async()=>{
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
test('browser: TYP note is queued and stays at one piece',{skip:!enabled},async()=>{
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
test('browser: repeated explicit callouts are ambiguous and not multiplied',{skip:!enabled},async()=>{
 const bytes=await makePdf((p,put)=>{put('(4) W16X26',260,370,14);put('(4) W16X26',260,320,14);line(p,200,350);line(p,200,300)});
 const {ctx,page,errs}=await openPdf(bytes);
 await page.waitForFunction(()=>document.querySelector('#figs').textContent.includes('1,040 lb'));
 assert.match(await figs(page),/1,040 lb/);
 assert.match(await page.locator('#rows').innerText(),/Qty ambiguous, verify/);
 assert.equal(await page.locator('#rows input[data-f="q"]').first().inputValue(),'2');
 await gotoView(page,'verify');
 const ck=await page.locator('#cks').innerText();
 assert.match(ck,/W16X26: repeated explicit quantity 4 × 4/);assert.match(ck,/confirm the count of 2/);
 assert.deepEqual(errs,[]);await ctx.close();
});
test('browser: unsupported sections keep rows and the source-linked audit stays exported',{skip:!enabled},async()=>{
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
 await gotoView(page,'callouts');
 const au=await page.locator('#audList').innerText();
 assert.match(au,/missing-weight/);assert.match(au,/unrecognized/);assert.match(au,/partial/);assert.match(au,/M6X4\.4/);assert.match(au,/HSS6X6X/);
 let dl=await download(page,'#audExp');assert.equal(dl.name,'planflow-audit.csv');
 let rows=csv(dl.text),h=rows[0],iR=h.indexOf('Reason'),iSize=h.indexOf('Size'),iText=h.indexOf('Text'),iX=h.indexOf('X'),iY=h.indexOf('Y');
 const find=(reason,size)=>rows.find(r=>r[iR]===reason&&r[iSize]===size);
 for(const [reason,size] of [['missing-weight','L4X4X1/4'],['missing-weight','2L4X4X1/4'],['unrecognized','M6X4.4'],['partial','HSS6X6X']]){
  const r=find(reason,size);assert.ok(r,reason+' '+size);assert.equal(r[h.indexOf('Sheet')],'S1.0');assert.ok(+r[iX]>0&&+r[iY]>0);
 }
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
