const {test}=require('node:test');const assert=require('node:assert/strict');const {chromium}=require('playwright');
test('only https://www.deepl.com pages may be opened',()=>{
 const {isDeepLPageUrl}=require('../dist-electron/main/deepl-links.js');
 assert.equal(isDeepLPageUrl('https://www.deepl.com/pro-api'),true);assert.equal(isDeepLPageUrl('https://www.deepl.com/pro#api'),true);
 for(const bad of ['https://evil.example/','http://www.deepl.com/','https://www.deepl.com.evil.example/','https://www.deepl.com@evil.example/','file:///c:/x','not a url',''])assert.equal(isDeepLPageUrl(bad),false,bad);
});
test('DeepL guide: steps, image fallback, open site, test and save',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const port=server.httpServer.address().port;const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1200,height:900}});
 await page.goto('http://127.0.0.1:'+port+'/tests/fixtures/harness/deepl-guide.html');
 const dialog=page.getByRole('dialog',{name:'Slik kobler du til DeepL',exact:true});await dialog.waitFor();
 await dialog.getByText('Steg 1 av 7',{exact:true}).waitFor();
 assert(await dialog.getByRole('button',{name:'Forrige',exact:true}).isDisabled());
 const img=dialog.locator('img');await page.waitForFunction(()=>document.querySelector('dialog img').src.endsWith('placeholder.svg'));assert((await img.getAttribute('src')).endsWith('placeholder.svg'));
 await dialog.getByRole('button',{name:'Åpne DeepL i nettleseren',exact:true}).click();
 assert.deepEqual(await page.evaluate(()=>window.log.at(-1)),['open','https://www.deepl.com/pro#api']);
 for(let i=2;i<=7;i++){await dialog.getByRole('button',{name:'Neste',exact:true}).click();await dialog.getByText(`Steg ${i} av 7`,{exact:true}).waitFor();}
 assert.equal(await dialog.getByRole('button',{name:'Neste',exact:true}).count(),0);await dialog.getByRole('button',{name:'Ferdig',exact:true}).waitFor();
 assert((await dialog.innerText()).length>0);
 await dialog.getByRole('button',{name:'Forrige',exact:true}).click();await dialog.getByText('Steg 6 av 7',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Neste',exact:true}).click();
 const key=dialog.getByLabel('DeepL-nøkkel',{exact:true});assert.equal(await key.getAttribute('type'),'password');
 const test_=dialog.getByRole('button',{name:'Test og lagre',exact:true});assert(await test_.isDisabled());
 // rejected
 await page.evaluate(()=>{window.nextResult={ok:false,kind:'rejected',message:'x'}});
 await key.fill('  bad-key:fx \n');assert(await test_.isEnabled());await test_.click();
 await dialog.getByText('DeepL avviste nøkkelen. Sjekk at du kopierte hele nøkkelen.',{exact:true}).waitFor();
 assert.deepEqual(await page.evaluate(()=>window.log.filter(e=>e[0]==='verify').at(-1)),['verify','bad-key:fx']);
 assert.equal(await page.evaluate(()=>window.log.filter(e=>e[0]==='connected').length),0);
 assert.equal(await dialog.getByRole('button',{name:'Lagre likevel'}).count(),0);
 // network
 await page.evaluate(()=>{window.nextResult={ok:false,kind:'network',message:'Fant ikke nettverket.'}});
 await test_.click();await dialog.getByText('Fant ikke nettverket.',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Lagre likevel',exact:true}).click();
 await page.waitForFunction(()=>window.log.some(e=>e[0]==='unverified'));
 assert.deepEqual(await page.evaluate(()=>window.log.filter(e=>e[0]==='unverified')),[['unverified','bad-key:fx']]);
 // ok
 await page.evaluate(()=>{window.nextResult={ok:true,usage:{count:1200,limit:500000}}});
 await test_.click();await dialog.getByText(/^Tilkoblet! 1.?200 av 500.?000 tegn brukt$/).waitFor();
 assert.deepEqual(await page.evaluate(()=>window.log.filter(e=>e[0]==='connected')),[['connected',{count:1200,limit:500000}]]);
 await page.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'solside-deepl-guide.png')});
 // ESC closes
 await page.keyboard.press('Escape');await page.getByText('Lukket',{exact:true}).waitFor();
 }finally{await browser.close();await server.close();}
});
