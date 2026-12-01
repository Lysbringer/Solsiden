const {test}=require('node:test');const assert=require('node:assert/strict');const {chromium}=require('playwright');
const {fetchDeepLUsage,UNLIMITED_THRESHOLD}=require('../dist-electron/main/deepl-usage.js');
const reply=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body});
const recorder=(status,body)=>{const calls=[];const request=async(url,init)=>{calls.push({url,init});return reply(status,body)};return {calls,request}};
test('free keys use the free endpoint and Pro keys the Pro endpoint with the auth header',async()=>{
 const free=recorder(200,{character_count:312000,character_limit:500000});
 assert.deepEqual(await fetchDeepLUsage('abc:fx',free.request),{ok:true,usage:{count:312000,limit:500000}});
 assert.equal(free.calls[0].url,'https://api-free.deepl.com/v2/usage');assert.equal(free.calls[0].init.headers.Authorization,'DeepL-Auth-Key abc:fx');
 const pro=recorder(200,{character_count:5,character_limit:500000});await fetchDeepLUsage('  abc  \n',pro.request);
 assert.equal(pro.calls[0].url,'https://api.deepl.com/v2/usage');assert.equal(pro.calls[0].init.headers.Authorization,'DeepL-Auth-Key abc');
 const padded=recorder(200,{character_count:1,character_limit:500000});await fetchDeepLUsage(' abc:fx\n',padded.request);
 assert.equal(padded.calls[0].url,'https://api-free.deepl.com/v2/usage');assert.equal(padded.calls[0].init.headers.Authorization,'DeepL-Auth-Key abc:fx');
});
test('unlimited or zero character limits become null',async()=>{
 assert.equal(UNLIMITED_THRESHOLD,1_000_000_000_000);
 for(const limit of [1e15,0,-1]) assert.deepEqual(await fetchDeepLUsage('k',recorder(200,{character_count:7,character_limit:limit}).request),{ok:true,usage:{count:7,limit:null}});
});
test('failures map to kinds with Norwegian messages and never throw',async()=>{
 const cases=[[reply(403,{}),'rejected'],[reply(401,{}),'rejected'],[reply(500,{}),'other'],[reply(200,{}),'other']];
 for(const [response,kind] of cases){const result=await fetchDeepLUsage('k',async()=>response);assert.equal(result.ok,false);assert.equal(result.kind,kind);assert.match(result.message,/DeepL/);assert.doesNotMatch(result.message,/the |check/i)}
 const network=await fetchDeepLUsage('k',async()=>{throw new TypeError('fetch failed')});assert.equal(network.kind,'network');assert.match(network.message,/DeepL/);assert.doesNotMatch(network.message,/the |check/i);
 assert.equal((await fetchDeepLUsage('   ',async()=>reply(200,{}))).kind,'rejected');
});
test('usage meter shows numbers, thresholds, errors and missing states',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/tests/fixtures/harness/deepl-usage.html');await page.waitForFunction(()=>window.harnessReady);
 const text=async()=>(await page.locator('[data-help="deepl-usage"]').innerText()).replace(/\u00a0|\u202f/g,' ');
 const set=async result=>{await page.evaluate(r=>window.setUsage(r),result);await page.evaluate(()=>window.refresh());};
 await page.locator('[data-help="deepl-usage"]').waitFor();assert((await text()).includes('312 000 av 500 000 tegn brukt'));
 assert.equal(await page.locator('.deepl-usage-meter.is-warning,.deepl-usage-meter.is-danger').count(),0);
 await set({ok:true,usage:{count:450000,limit:500000}});await page.locator('.is-warning').waitFor();
 await set({ok:true,usage:{count:480000,limit:500000}});await page.locator('.is-danger').waitFor();
 await set({ok:true,usage:{count:312000,limit:null}});await page.waitForFunction(()=>document.querySelector('[data-help="deepl-usage"]').textContent.replace(/[\s\u00a0\u202f]+/g,' ').includes('312 000 tegn brukt denne perioden'));assert.equal(await page.locator('.deepl-usage-bar').count(),0);
 await set({ok:true,usage:{count:312000,limit:500000}});await page.locator('.deepl-usage-bar').waitFor();
 await set({ok:false,kind:'network',message:'x DeepL'});await page.waitForFunction(()=>document.querySelector('[data-help="deepl-usage"]').textContent.includes('kunne ikke oppdatere'));assert((await text()).includes('312 000 av 500 000 tegn brukt'));
 await set({ok:false,kind:'rejected',message:'x DeepL'});await page.waitForFunction(()=>document.querySelector('[data-help="deepl-usage"]').textContent.includes('DeepL-nøkkelen ble avvist – sjekk den i Innstillinger'));
 await set({ok:false,kind:'missing',message:'DeepL er ikke koblet til.'});
 const connect=page.getByRole('button',{name:'DeepL er ikke koblet til – koble til nå'});await connect.waitFor();await connect.click();assert.equal(await page.evaluate(()=>window.connectCalls),1);
 const before=await page.evaluate(()=>window.usageCalls);await page.evaluate(()=>window.setUsage({ok:true,usage:{count:1,limit:10}}));await page.evaluate(()=>window.bump());await page.waitForFunction(b=>window.usageCalls>b,before);
 const clickBefore=await page.evaluate(()=>window.usageCalls);await page.locator('[data-help="deepl-usage"]').click();await page.waitForFunction(b=>window.usageCalls>b,clickBefore);
 await page.evaluate(()=>window.removeApi());await page.waitForFunction(()=>!document.querySelector('[data-help="deepl-usage"]'));assert.equal(await page.locator('#root').innerText(),'');
 }finally{await browser.close();await server.close();}
});
