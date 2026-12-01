const {test}=require('node:test');const assert=require('node:assert/strict');const {chromium}=require('playwright');
const BANNER='Hjelpemodus er på – klikk på en knapp eller et felt for å få forklaring. Trykk ESC for å avslutte.';
test('help mode explains controls instead of acting, and exits with ESC',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const port=server.httpServer.address().port;const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:900,height:600}});
 await page.goto('http://127.0.0.1:'+port+'/tests/fixtures/harness/help-mode.html');
 const saves=()=>page.evaluate(()=>window.saves);const toggle=page.getByRole('button',{name:'Hjelpemodus'});const tip=page.getByRole('tooltip');
 // off: normal behaviour
 await page.getByRole('button',{name:'Lagre',exact:true}).click();assert.equal(await saves(),1);assert.equal(await page.getByText(BANNER).count(),0);assert.equal(await toggle.getAttribute('aria-pressed'),'false');
 // on via toggle
 await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),'true');await page.getByText(BANNER).waitFor();assert(await page.evaluate(()=>document.documentElement.classList.contains('help-mode')));
 await page.getByRole('button',{name:'Lagre',exact:true}).click();await tip.waitFor();assert((await tip.innerText()).includes('Lagre-knappen'));assert.equal(await saves(),1);
 // empty space closes the bubble
 await page.mouse.click(700,500);await tip.waitFor({state:'hidden'});
 // keyboard
 await page.getByRole('button',{name:'Lagre',exact:true}).focus();await page.keyboard.press('Enter');await tip.waitFor();assert.equal(await saves(),1);
 await page.mouse.click(700,500);await tip.waitFor({state:'hidden'});
 await page.keyboard.press('Space');await tip.waitFor();assert.equal(await saves(),1);
 // no entry
 await page.keyboard.press('Escape');await tip.waitFor({state:'hidden'});await page.getByRole('button',{name:'Uten tekst'}).click();assert((await tip.innerText()).includes('Ingen forklaring ennå'));
 await page.keyboard.press('Escape');await tip.waitFor({state:'hidden'});await page.getByRole('textbox',{name:'Felt'}).click();assert((await tip.innerText()).includes('Ingen forklaring ennå'));
 // bubble above dialog
 await page.keyboard.press('Escape');await tip.waitFor({state:'hidden'});await page.getByRole('button',{name:'Dialogknapp'}).click();await tip.waitFor();assert((await tip.innerText()).includes('Lagre-knappen'));
 assert(await tip.evaluate(t=>{const r=t.getBoundingClientRect();const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!e&&t.contains(e)}));
 assert(await tip.evaluate(t=>{const r=t.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight}));
 assert.equal(await saves(),1);
 // blocked keys
 await page.keyboard.press('Escape');await tip.waitFor({state:'hidden'});
 await page.getByLabel('Region').focus();await page.keyboard.press('Control+a');assert.equal(await page.evaluate(()=>window.acted),0);
 await page.getByLabel('Valg').focus();await page.keyboard.press('ArrowDown');assert.equal(await page.getByLabel('Valg').inputValue(),'A');
 // modal dialog
 await page.evaluate(()=>document.getElementById('modal').showModal());
 const pixel=async(loc,dx,dy)=>{const box=await loc.boundingBox();const buf=await page.screenshot({clip:{x:box.x+dx,y:box.y+dy,width:1,height:1}});return page.evaluate(async b64=>{const img=new Image();img.src='data:image/png;base64,'+b64;await img.decode();const c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d');x.drawImage(img,0,0);return [...x.getImageData(0,0,1,1).data]},buf.toString('base64'))};const near=(a,b)=>a.slice(0,3).every((v,i)=>Math.abs(v-b[i])<=2);
 assert(near(await pixel(page.getByText(BANNER),20,2),[217,72,15]),'banner must be above the modal, not dimmed by the backdrop');
 await page.getByRole('button',{name:'Modalknapp'}).click();await tip.waitFor();assert.equal(await saves(),1);
 assert(near(await pixel(tip,8,8),[255,255,255]),'bubble must be above the modal, not dimmed by the backdrop');
 await page.evaluate(()=>document.getElementById('modal').close());
 await page.getByRole('button',{name:'Dialogknapp'}).click();await tip.waitFor();
 // ESC: first closes bubble, second exits
 await page.keyboard.press('Escape');await tip.waitFor({state:'hidden'});assert.equal(await page.getByText(BANNER).count(),1);
 await page.keyboard.press('Escape');await page.getByText(BANNER).waitFor({state:'detached'});assert(!(await page.evaluate(()=>document.documentElement.classList.contains('help-mode'))));assert.equal(await toggle.getAttribute('aria-pressed'),'false');
 // listeners removed
 await page.getByRole('button',{name:'Lagre',exact:true}).click();assert.equal(await saves(),2);
 // toggle off again
 await toggle.click();await page.getByText(BANNER).waitFor();await toggle.click();await page.getByText(BANNER).waitFor({state:'detached'});
 // seeded texts
 const ids=['help-toggle','deepl-usage','deepl-guide-open-site','deepl-guide-key','deepl-guide-test','deepl-guide-nav','deepl-guide-close','deepl-remove-confirm','deepl-remove-cancel','ai-service-key','ai-service-model','ai-service-remove','ai-translate-menu'];
 assert.deepEqual(await page.evaluate(async ids=>{const m=await import('/src/renderer/help/help-texts.ts');return ids.filter(i=>!m.helpTexts[i]||!m.helpTexts[i].title||!m.helpTexts[i].body)},ids),[]);
 }finally{await browser.close();await server.close();}
});
