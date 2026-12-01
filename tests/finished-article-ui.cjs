const {test}=require('node:test');const assert=require('node:assert/strict');const {chromium}=require('playwright');
const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const WEBP='data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
test('Ferdig artikkel: notices, picture sizes, sticky footer, Kopier, Lagre som Word with WebP conversion, Esc, empty article',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const port=server.httpServer.address().port;const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1200,height:800}});
  await page.goto('http://127.0.0.1:'+port+'/tests/fixtures/harness/finished-article.html');
  const dialog=page.getByRole('dialog',{name:'Ferdig artikkel'});const status=dialog.locator('.finished-status');
  await dialog.getByText('2 tekstfelt er ikke oversatt og blir ikke med.').waitFor();
  await dialog.getByText('Ikke oversatt – blir ikke med').first().waitFor();
  const fetchCall=await page.evaluate(()=>window.log.find(l=>l[0]==='fetch'));const session=fetchCall[1];
  assert.deepEqual(fetchCall[2].map(p=>p.id),['p1','p2','p3','p4']);
  assert.deepEqual(fetchCall[2][0].candidates,['https://example.com/shown.jpg','https://example.com/saved.jpg']);
  const sizes=dialog.locator('.picture-size');
  assert.equal(await sizes.first().innerText(),'Henter bildet …');
  // Updates for another popup session are ignored.
  await page.evaluate(([s,png])=>{
   window.emit({session:s,id:'p1',state:'ready',url:'https://example.com/shown.jpg',mime:'image/jpeg',width:1200,height:800,bytes:513024,dataUrl:png});
   window.emit({session:s,id:'p2',state:'fallback',url:'https://example.com/two.jpg',mime:'image/jpeg',width:1200,height:800,bytes:90000,dataUrl:png});
   window.emit({session:s,id:'p4',state:'failed',error:'Hentingen mislyktes: Svaret er større enn grensen på 5 MB.'});
   window.emit({session:'another',id:'p3',state:'failed'});
  },[session,PNG]);
  await page.waitForFunction(()=>document.querySelectorAll('.picture-size')[3]?.textContent.startsWith('Bildet kunne ikke hentes'));
  // A failed picture says why (spec §7), without the worker's «Hentingen mislyktes:» prefix.
  assert.deepEqual(await sizes.allInnerTexts(),['1200 × 800 px · 501 KB','Nettstedets versjon kunne ikke hentes – bruker den lagrede: 1200 × 800 px','Henter bildet …','Bildet kunne ikke hentes og blir ikke med. Svaret er større enn grensen på 5 MB.']);
  // The footer stays put while the article scrolls.
  await dialog.locator('.preview-scroll').evaluate(e=>{e.scrollTop=e.scrollHeight;});
  const copy=dialog.getByRole('button',{name:'Kopier',exact:true});
  const box=await copy.boundingBox();assert(box&&box.y>=0&&box.y+box.height<=800,'Kopier is inside the viewport');
  assert(await copy.evaluate(b=>{const r=b.getBoundingClientRect();return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===b;}),'Kopier is not covered');
  await copy.click();
  await status.filter({hasText:'Kopiert til utklippstavlen.'}).waitFor();
  assert(await page.evaluate(s=>window.log.some(l=>l[0]==='copy'&&l[1]==='demo'&&l[2]===s),session));
  // A cancelled save dialog is reported in the footer (spec §6).
  await page.evaluate(()=>{window.chooseAnswer=null;});
  await dialog.getByRole('button',{name:'Lagre som Word'}).click();
  await status.filter({hasText:'Ingen Word-fil ble lagret.'}).waitFor();
  await page.evaluate(()=>{delete window.chooseAnswer;});
  await dialog.getByRole('button',{name:'Lagre som Word'}).click();
  await status.filter({hasText:'Henter bilder: 3 av 4 …'}).waitFor();
  assert(await page.evaluate(s=>window.log.some(l=>l[0]==='choose'&&l[1]===s&&l[2]==='Norsk tittel'),session));
  await page.evaluate(([s,webp])=>window.emit({session:s,id:'p3',state:'ready',url:'https://example.com/three.webp',mime:'image/webp',width:1,height:1,bytes:42,dataUrl:webp}),[session,WEBP]);
  await status.filter({hasText:'Lagret: C:\\Users\\x\\Documents\\Norsk tittel.docx 1 bilde kom ikke med.'}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.log.find(l=>l[0]==='save')),['save','token-1','demo',session,[['p3',[137,80,78,71,13,10,26,10]]]]);
  assert(await dialog.isVisible(),'the popup stays open after saving');
  await page.keyboard.press('Escape');await page.getByText('Lukket').waitFor();
  const log=await page.evaluate(()=>window.log);
  assert(log.some(l=>l[0]==='close-pictures'&&l[1]===session));assert(log.some(l=>l[0]==='close'));
  await page.goto('http://127.0.0.1:'+port+'/tests/fixtures/harness/finished-article.html?empty=1');
  await dialog.getByText('Ingenting er oversatt ennå, så det er ingenting å kopiere.').waitFor();
  assert(await dialog.getByRole('button',{name:'Kopier',exact:true}).isDisabled());
  assert(await dialog.getByRole('button',{name:'Lagre som Word'}).isDisabled());
  assert.equal(await page.evaluate(()=>window.log.some(l=>l[0]==='fetch')),false,'no pictures, no fetch');
 }finally{await browser.close();await server.close();}
});
