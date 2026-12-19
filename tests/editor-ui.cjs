const {test}=require('node:test');const assert=require('node:assert/strict');const {chromium}=require('playwright');const path=require('node:path');const os=require('node:os');
async function hideWelcomeGuide(page) {
 await page.addInitScript(() => localStorage.setItem('solside.welcomeGuideHidden', 'true'));
}
test('two-column editor edits, formatting, undo, manual save, reopen and aligned layout',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const port=server.httpServer.address().port;const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1366,height:900}});
 const blocks=['headline','lead','paragraph','subheading','paragraph'].map((kind,i)=>({id:'b'+i,kind,original:{text:[{text:['Coastal research: a new perspective','Scientists examine a changing coastline.','The research includes ', 'A closer look','Long-term observations inform the next steps.'][i]},...(i===2?[{text:'important evidence',marks:['bold'],href:'https://example.com/report'}]:[])]},translation:{text:[]}}));
 const project={id:'demo',title:'Coastal research',url:'https://example.com',updatedAt:new Date().toISOString(),schemaVersion:3,blocks,paragraphs:blocks.map(b=>({id:b.id,original:b.original.text.map(s=>s.text).join(''),translation:''}))};
 await page.addInitScript(project=>{window.savedProjects=[project];window.saveCount=0;window.desktop={list:async()=>structuredClone(window.savedProjects),settings:async()=>({provider:'OpenAI',hasKey:false}),setDirty:()=>{},onCloseCheck:()=>()=>{},save:async p=>{window.saveCount++;window.savedProjects=[structuredClone(p)];return structuredClone(p)}}},project);
 await hideWelcomeGuide(page);
 await page.goto('http://127.0.0.1:'+port);await page.locator('.library .article:not(.library-draft)').filter({hasText:'Coastal research'}).click();
 const scrollbarStyle=await page.addStyleTag({content:'.workspace::-webkit-scrollbar { width: 8px; }'});
 for (const width of [1000, 1366]) {
  await page.setViewportSize({width, height:900});
  await page.locator('aside').evaluate(sidebar=>Promise.all(sidebar.getAnimations().map(animation=>animation.finished)));
  await page.waitForFunction(()=>{
   const heading=document.querySelector('.language-heading + .language-heading');
   const cell=document.querySelector('.article-cell + .article-cell');
   return Math.abs(heading.getBoundingClientRect().left-cell.getBoundingClientRect().left)<1;
  });
 }
 await scrollbarStyle.evaluate(style=>style.remove());
 const original=page.getByRole('textbox',{name:'Engelsk avsnitt',exact:true}).first();const norwegian=page.getByRole('textbox',{name:'Norsk avsnitt',exact:true}).first();
 await original.click();await page.keyboard.press('End');await page.keyboard.type(' with new findings.');assert(await original.locator('strong').count());assert.equal(await original.locator('a').getAttribute('href'),'https://example.com/report');
 await norwegian.click();await page.keyboard.type('Norske forskere har undersøkt kysten.');await page.keyboard.press('Control+z');assert.equal((await norwegian.innerText()).trim(),'');await page.keyboard.press('Control+Shift+z');assert((await norwegian.innerText()).includes('Norske forskere'));
 const headline=page.getByRole('textbox',{name:'Engelsk tittel',exact:true});await headline.fill('Corrected research headline');const lead=page.getByRole('textbox',{name:'Norsk ingress',exact:true});await lead.fill('En norsk ingress.');
 await page.context().grantPermissions(['clipboard-read','clipboard-write']);
 const pasteTarget=page.getByRole('textbox',{name:'Norsk avsnitt',exact:true}).last();await pasteTarget.click();
 await page.evaluate(async()=>navigator.clipboard.write([new ClipboardItem({'text/html':new Blob(['<p><strong>Fet tekst</strong> og <em>kursiv</em> <a href="https://example.com/paste">lenke</a></p>'],{type:'text/html'}),'text/plain':new Blob(['Fet tekst og kursiv lenke'],{type:'text/plain'})})]));await page.keyboard.press('Control+v');await pasteTarget.locator('strong').waitFor();assert.equal(await pasteTarget.locator('a').getAttribute('href'),'https://example.com/paste');
 await page.screenshot({path:path.join(os.tmpdir(),'bokmal-editor-natural.png')});
 await original.click();await page.keyboard.press('End');await page.keyboard.type(' More detailed evidence.'.repeat(35));
 const aligned=await page.locator('[data-block-id="b2"]').evaluate(row=>{const c=[...row.children].map(e=>e.getBoundingClientRect());return c[0].top===c[1].top&&c[0].height===c[1].height&&row.scrollHeight>=c[0].height});assert(aligned);
 assert.equal(await page.evaluate(()=>window.saveCount),0);
 await page.getByRole('button',{name:'Ny artikkel'}).click();await page.getByRole('dialog',{name:'Forkaste ulagrede endringer?'}).getByRole('button',{name:'Avbryt'}).click();assert.equal(await headline.innerText(),'Corrected research headline');
 await page.getByRole('button',{name:'Lagre',exact:true}).click();await page.waitForFunction(()=>window.saveCount===1);await page.getByRole('button',{name:'Ny artikkel'}).click();await page.locator('.library .article:not(.library-draft)').filter({hasText:'Corrected research headline'}).click();assert((await page.getByRole('textbox',{name:'Norsk avsnitt',exact:true}).first().innerText()).includes('Norske forskere'));assert(await page.getByRole('textbox',{name:'Engelsk avsnitt',exact:true}).first().locator('strong').count());
 assert.equal(await page.locator('#url').count(),0);
 await page.screenshot({path:path.join(os.tmpdir(),'bokmal-editor.png')});
 const row=page.locator('[data-block-id="b2"]');
 const beforeDelete=await row.locator('[data-side]').evaluateAll(fields=>fields.map(field=>field.innerHTML));
 const remove=row.getByRole('button',{name:'Slett avsnitt'});
 await row.hover();await remove.click();
 const dialog=page.getByRole('dialog',{name:'Slette avsnittet?'});
 await dialog.getByRole('button',{name:'Avbryt'}).click();
 assert.equal(await row.count(),1);
 await row.hover();await remove.click();await dialog.getByRole('button',{name:'Slett avsnitt'}).click();
 assert.equal(await row.count(),0);assert.equal(await page.evaluate(()=>window.saveCount),1);
 await page.getByRole('button',{name:'Angre i artikkelen'}).click();
 assert.match(await row.innerText(),/Norske forskere/);
 assert.deepEqual(await row.locator('[data-side]').evaluateAll(fields=>fields.map(field=>field.innerHTML)),beforeDelete);
 await page.getByRole('button',{name:'Gjør om i artikkelen'}).click();
 assert.equal(await row.count(),0);
 await page.getByRole('button',{name:'Lagre',exact:true}).click();
 await page.waitForFunction(()=>window.saveCount===2);
 const saved=await page.evaluate(()=>window.savedProjects[0]);
 assert(!saved.blocks.some(block=>block.id==='b2'));assert(!saved.paragraphs.some(paragraph=>paragraph.id==='b2'));

 }finally{await browser.close();await server.close();}
});

test('actual Swedish fact box renders in preview and aligned editable article',async()=>{
 const fs=require('node:fs');const {parseArticle}=require('../dist-electron/main/extraction/parser');const article=parseArticle(fs.readFileSync(path.join(__dirname,'fixtures/swedish-factbox.html'),'utf8'),'https://www.epochtimes.se/forberedde-is-dad-i-skolan-de-fortjanar-dodsstraff');
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage({viewport:{width:1366,height:900}});await page.addInitScript(article=>{window.savedProjects=[];window.desktop={list:async()=>structuredClone(window.savedProjects),settings:async()=>({provider:'OpenAI',hasKey:false}),setDirty:()=>{},onCloseCheck:()=>()=>{},extract:async()=>article,save:async p=>{window.savedProjects=[structuredClone(p)];return structuredClone(p)}}},article);await hideWelcomeGuide(page);await page.goto('http://127.0.0.1:'+server.httpServer.address().port);await page.locator('#url').fill(article.url);await page.getByRole('button',{name:'Last inn artikkel',exact:true}).click();const preview=page.locator('.preview-factbox');await preview.waitFor();assert.equal(await page.locator('.preview-factbox').count(),1);assert.equal(await preview.locator('.fact-label').textContent(),'Fakta');assert.equal(await preview.locator('.fact-title').innerText(),'Åtalet i korthet');assert((await preview.innerText()).includes('19–25 november'));await preview.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(os.tmpdir(),'bokmal-fact-preview.png')});await page.getByRole('button',{name:'Godta artikkelen',exact:true}).click();const box=page.locator('.editor-factbox');await box.waitFor();assert.equal(await box.locator('.aligned-row').count(),8);await box.getByRole('textbox',{name:'Norsk avsnitt',exact:true}).first().fill('Norske opplysninger om tiltalen.');await box.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(os.tmpdir(),'bokmal-fact-editor.png')});await page.getByRole('button',{name:'Lagre',exact:true}).click();await page.getByRole('button',{name:'Ny artikkel'}).click();await page.locator('.library .article:not(.library-draft)').filter({hasText:article.title}).click();assert.equal(await page.locator('.editor-factbox').count(),1);assert((await page.locator('.editor-factbox').innerText()).includes('Norske opplysninger'));}finally{await browser.close();await server.close();}
});

test('workspace loading overlay covers success failure cancellation and stale results without autosaving',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage({viewport:{width:1366,height:900}});await page.addInitScript(()=>{window.requests=[];window.cancelled=[];window.savedCount=0;window.desktop={list:async()=>[],settings:async()=>({provider:'OpenAI',hasKey:false}),setDirty:()=>{},onCloseCheck:()=>()=>{},extract:(url,id)=>new Promise((resolve,reject)=>window.requests.push({url,id,resolve,reject})),cancelExtraction:async id=>{window.cancelled.push(id)},save:async p=>{window.savedCount++;return p}}});await hideWelcomeGuide(page);await page.goto('http://127.0.0.1:'+server.httpServer.address().port);const article={title:'Extracted title',url:'https://example.com',blocks:[{id:'b1',kind:'headline',original:{text:[{text:'Extracted title'}]},translation:{text:[]}}],warnings:[],method:'http'};
 await page.getByRole('textbox',{name:'Engelsk avsnitt',exact:true}).fill('My current article stays visible.');await page.locator('#url').fill('https://example.com');const load=page.getByRole('button',{name:'Last inn artikkel',exact:true});await load.click();await page.getByRole('button',{name:'Hent forhåndsvisning',exact:true}).click();await page.getByRole('status').waitFor();assert((await page.getByRole('status').innerText()).includes('Henter artikkelen\u2026'));assert(await load.isDisabled());assert.equal(await page.evaluate(()=>window.requests.length),1);assert.equal(await page.locator('.editor-container').getAttribute('inert'),'');assert((await page.locator('.article-editor').innerText()).includes('My current article stays visible.'));assert.equal(await page.locator('.loading-spinner').evaluate(e=>getComputedStyle(e).animationName),'extraction-spin');await page.screenshot({path:path.join(os.tmpdir(),'bokmal-loading.png')});
 await page.getByRole('button',{name:'Avbryt henting'}).click();await page.locator('.extraction-loading').waitFor({state:'detached'});assert.equal(await page.evaluate(()=>window.cancelled.length),1);await page.evaluate(article=>window.requests[0].resolve(article),article);assert.equal(await page.getByRole('dialog',{name:'Forhåndsvisning av artikkelen'}).count(),0);
 await load.click();await page.getByRole('button',{name:'Hent forhåndsvisning',exact:true}).click();await page.waitForFunction(()=>window.requests.length===2);await page.evaluate(()=>window.requests[1].reject(Error('Website returned HTTP 403')));await page.getByRole('alert').waitFor();assert((await page.getByRole('alert').innerText()).includes('HTTP 403'));assert.equal(await page.locator('.extraction-loading').count(),0);assert(await load.isEnabled());
 await page.getByRole('button',{name:'Prøv å hente på nytt'}).click();await page.getByRole('button',{name:'Hent forhåndsvisning',exact:true}).click();await page.waitForFunction(()=>window.requests.length===3);await page.evaluate(article=>window.requests[2].resolve(article),article);await page.getByRole('dialog',{name:'Forhåndsvisning av artikkelen'}).waitFor();assert.equal(await page.locator('.extraction-loading').count(),0);await page.getByRole('button',{name:'Avbryt',exact:true}).click();assert((await page.locator('.article-editor').innerText()).includes('My current article stays visible.'));assert.equal(await page.evaluate(()=>window.savedCount),0);assert.equal(await page.locator('.add svg').count(),1);assert.equal(await page.locator('.url-toggle svg').count(),1);assert(!((await page.locator('button').allTextContents()).join(' ').includes('?')));
 }finally{await browser.close();await server.close();}
});

test('delete confirmation defaults to Cancel and prevents duplicate submissions',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const browser=await chromium.launch({headless:true});try{const page=await browser.newPage();await page.addInitScript(()=>{window.deleteCalls=0;window.deleteRows=[{id:'target',title:'Delete target',url:'',updatedAt:new Date().toISOString(),paragraphs:[]}];window.desktop={list:async()=>window.deleteRows,settings:async()=>({provider:'OpenAI',hasKey:false}),setDirty:()=>{},onCloseCheck:()=>()=>{},deleteArticle:()=>{window.deleteCalls++;return new Promise(resolve=>window.finishDelete=()=>{window.deleteRows=[];resolve()})}}});await hideWelcomeGuide(page);await page.goto('http://127.0.0.1:'+server.httpServer.address().port);await page.getByRole('button',{name:'Slett Delete target',exact:true}).click();let dialog=page.getByRole('dialog',{name:'Slette artikkelen?',exact:true});assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Avbryt');await dialog.getByRole('button',{name:'Avbryt',exact:true}).click();assert.equal(await page.evaluate(()=>window.deleteCalls),0);await page.getByRole('button',{name:'Slett Delete target',exact:true}).click();dialog=page.getByRole('dialog',{name:'Slette artikkelen?',exact:true});await dialog.getByRole('button',{name:'Slett artikkel',exact:true}).click();assert(await dialog.getByRole('button',{name:'Sletter …',exact:true}).isDisabled());await dialog.getByRole('button',{name:'Sletter …',exact:true}).dispatchEvent('click');assert.equal(await page.evaluate(()=>window.deleteCalls),1);await page.evaluate(()=>window.finishDelete());await dialog.waitFor({state:'detached'});assert.equal(await page.locator('.library .article:not(.library-draft)').count(),0);}finally{await browser.close();await server.close();}
});
test('Ferdig artikkel opens the preview without changing or saving the article',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const port=server.httpServer.address().port;const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1366,height:900}});
 const blocks=[{id:'h',kind:'headline',original:{text:[{text:'Coastal research'}]},translation:{text:[{text:'Norsk tittel'}]}},{id:'p',kind:'paragraph',original:{text:[{text:'A paragraph.'}]},translation:{text:[{text:'Et avsnitt.'}]}}];
 const project={id:'demo',title:'Coastal research',url:'https://example.com',updatedAt:new Date().toISOString(),schemaVersion:4,blocks,paragraphs:blocks.map(b=>({id:b.id,original:b.original.text[0].text,translation:b.translation.text[0].text}))};
 await page.addInitScript(project=>{window.saveCount=0;window.desktop={list:async()=>[structuredClone(project)],settings:async()=>({provider:'OpenAI',hasKey:false}),setDirty:()=>{},onCloseCheck:()=>()=>{},save:async p=>{window.saveCount++;return structuredClone(p)}}},project);
 await hideWelcomeGuide(page);
 await page.goto('http://127.0.0.1:'+port);await page.locator('.library .article:not(.library-draft)').filter({hasText:'Coastal research'}).click();
 // One button with three symbols side by side (magnifying glass, download, Word document), named by its tooltip.
 const open=page.getByRole('button',{name:'Ferdig artikkel'});
 assert.equal((await open.innerText()).trim(),'');assert.equal(await open.locator('svg').count(),3);assert.equal(await open.getAttribute('title'),'Ferdig artikkel');
 await open.click();
 const dialog=page.getByRole('dialog',{name:'Ferdig artikkel'});await dialog.getByRole('heading',{name:'Norsk tittel'}).waitFor();
 await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
 assert.equal(await page.locator('[data-help="save-status"]').innerText(),'✓ Alle endringer er lagret');
 assert.equal(await page.evaluate(()=>window.saveCount),0);
 }finally{await browser.close();await server.close();}
});

const clipboardBlock = (id, kind, original, translation = []) => ({
 id, kind, original: {text: original}, translation: {text: translation},
});
const clipboardProject = (id = 'clipboard', title = 'Clipboard fixture') => {
 const blocks = [
  clipboardBlock('paste-title', 'headline', [{text: title}], [{text: 'Norsk tittel'}]),
  clipboardBlock('paste-lead', 'lead', [{text: 'Before ', marks: ['bold']}, {text: 'DROP'}, {text: ' after', marks: ['italic']}], [{text: 'Norsk ingress'}]),
  clipboardBlock('untouched', 'paragraph', [{text: 'Untouched'}], [{text: 'Urørt', marks: ['underline']}]),
 ];
 const fact = {...clipboardBlock('paste-facts', 'factbox', []), children: [
  clipboardBlock('fact-text', 'paragraph', [{text: 'Fact'}], [{text: 'Fakta'}]),
 ]};
 return {id, title, url: '', updatedAt: '2026-12-01', schemaVersion: 4, blocks: [...blocks, fact],
  paragraphs: [...blocks, ...fact.children].map(row => ({id: row.id, original: row.original.text.map(s => s.text).join(''),
   translation: row.translation.text.map(s => s.text).join('')})),
 };
};

async function withClipboardPage(projects, run) {
 const {createServer} = await import('vite');
 const server = await createServer({server: {host: '127.0.0.1', port: 0}});
 await server.listen();
 let browser;
 try {
  browser = await chromium.launch({headless: true});
  const page = await browser.newPage({viewport: {width: 1366, height: 900}});
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(projects => {
   window.clipboardProjects = projects;
   window.clipboardSaves = [];
   window.desktop = {
    list: async () => structuredClone(window.clipboardProjects),
    setDirty: () => {}, onCloseCheck: () => () => {},
    // Like the real store, saving stamps the time.
    save: async project => {
     window.clipboardSaves.push(structuredClone(project));
     const stored = {...structuredClone(project), updatedAt: new Date().toISOString()};
     window.clipboardProjects = [stored, ...window.clipboardProjects.filter(p => p.id !== project.id)];
     return structuredClone(stored);
    },
   };
  }, projects);
  await hideWelcomeGuide(page);
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
  await run(page);
 } finally {
  await browser?.close();
  await server.close();
 }
}
async function clipboardPaste(page, text, html, key = 'Control+v') {
 await page.evaluate(async ({text, html}) => {
  const data = {'text/plain': new Blob([text], {type: 'text/plain'})};
  if (html !== undefined) data['text/html'] = new Blob([html], {type: 'text/html'});
  await navigator.clipboard.write([new ClipboardItem(data)]);
 }, {text, html});
 await page.keyboard.press(key);
}
const sourceRows = page => page.locator('.article-rows > .aligned-row [data-side="original"]');
const undoButton = page => page.getByRole('button', {name: 'Angre', exact: true});
const splitStatus = (page, n) => page.getByText(`Teksten ble delt opp i ${n} avsnitt.`, {exact: true});
const openClipboardProject = (page, title) => page.locator('.library .article:not(.library-draft)').filter({hasText: title}).click();

test('clipboard: Word title paste reuses the starter pair, reads styles and breaks, and can be undone', async () => {
 await withClipboardPage([], async page => {
  const title = page.getByRole('textbox', {name: 'Engelsk tittel'});
  const starter = page.locator('.article-rows > .aligned-row').nth(1);
  const starterId = await starter.getAttribute('data-block-id');
  await title.click();
  const html = `<style>.word-italic { font-style: italic; } .word-bold { font-weight: bold; }</style>
   <p class="MsoTitle">Document title</p><p class="MsoNormal"><o:p>&nbsp;</o:p></p>
   <h2>First section</h2><p><span style="font-weight: 700">Bold</span> <span class="word-italic">italic</span>
   <span style="text-decoration: underline">underlined</span><br><b class="word-bold" style="font-weight: normal">second line</b></p>
   <p class="MsoListParagraph" style="mso-list:l0 level1 lfo1"><![if !supportLists]>
   <span style="mso-list:Ignore">•&nbsp;</span><![endif]>List item</p>`;
  await clipboardPaste(page, 'Document title\n\nFirst section\nBold italic underlined\nsecond line\n• List item', html);
  await splitStatus(page, 4).waitFor({timeout: 4000});
  assert.equal(await title.innerText(), 'Document title');
  assert.equal(await page.locator('.article-identity h1').innerText(), 'Document title');
  assert.match(await page.locator('.library-draft').innerText(), /Document title/);
  assert.equal(await starter.getAttribute('data-block-id'), starterId);
  assert.equal(await starter.getByRole('textbox', {name: 'Engelsk mellomtittel'}).innerText(), 'First section');
  assert.equal(await starter.getByRole('button', {name: 'Slett avsnitt'}).count(), 1);
  const formatted = sourceRows(page).nth(2);
  assert.equal(await formatted.innerText(), 'Bold italic underlined\nsecond line');
  for (const [tag, text] of [['strong', 'Bold'], ['em', 'italic'], ['u', 'underlined']]) {
   assert.deepEqual(await formatted.locator(tag).allTextContents(), [text]);
  }
  assert.equal(await sourceRows(page).nth(3).innerText(), 'List item');
  assert.deepEqual(await page.locator('.article-rows [data-side="translation"]').allTextContents(), ['', '', '', '']);
  assert.match(await page.locator('[data-help="save-status"]').innerText(), /Ulagrede endringer/);
  assert.equal(await page.evaluate(() => window.clipboardSaves.length), 0);

  await page.getByRole('button', {name: 'Hjelpemodus'}).click();
  await undoButton(page).click();
  await page.getByText('Gjenoppretter artikkelen slik den var før du limte inn teksten.', {exact: false}).waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await undoButton(page).click();
  await undoButton(page).waitFor({state: 'detached'});
  assert.deepEqual(await sourceRows(page).allTextContents(), ['Artikkel uten tittel', '']);
  assert.equal(await starter.getAttribute('data-block-id'), starterId);
  assert.equal(await starter.getByRole('textbox', {name: 'Engelsk avsnitt'}).count(), 1);
  assert.match(await page.locator('[data-help="save-status"]').innerText(), /Ikke lagret ennå/);
 });
});

test('clipboard: web HTML replaces a middle selection, keeps formatting, and local undo cannot undo half a split', async () => {
 const fixture = clipboardProject();
 await withClipboardPage([fixture], async page => {
  await openClipboardProject(page, fixture.title);
  const lead = page.getByRole('textbox', {name: 'Engelsk ingress'});
  await lead.press('End');
  await page.keyboard.type('!');
  const untouched = page.locator('[data-block-id="untouched"] [data-side="translation"]');
  await untouched.press('End');
  await page.keyboard.type(' tekst');
  await page.getByRole('button', {name: 'Lagre', exact: true}).click();
  await page.waitForFunction(() => window.clipboardSaves.length === 1);
  const before = await page.evaluate(() => window.clipboardSaves[0]);
  // Click first. Right after a keyboard focus, ProseMirror takes a caret at the very start for the browser's doing and puts the old selection back.
  await lead.click();
  await page.keyboard.press('Home');
  for (let i = 0; i < 'Before '.length; i++) await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 'DROP'.length; i++) await page.keyboard.press('Shift+ArrowRight');
  assert.equal(await page.evaluate(() => getSelection().toString()), 'DROP');

  const html = `<article><p>First <strong>bold</strong></p><h6>Web heading</h6>
   <ul><li>One</li><li><p>Two <em>marked</em></p><p>Same item</p><ul><li>Nested</li></ul></li></ul>
   <table><tr><td>Cell <code>code</code></td><td><p>Cell paragraph one</p><p>Cell paragraph two</p></td></tr></table>
   <figure><img src="https://example.com/paste.png" alt="Picture only"></figure>
   <p>Last <a href="https://example.com/safe">safe</a> <a href="ftp://example.com/unsafe">unsafe</a></p></article>`;
  await clipboardPaste(page, 'Web HTML', html);
  await splitStatus(page, 9).waitFor({timeout: 4000});
  const expected = ['Clipboard fixture', 'Before First bold', 'Web heading', 'One', 'Two marked\nSame item',
   'Nested', 'Cell code', 'Cell paragraph one', 'Cell paragraph two', 'Last safe unsafe after!', 'Untouched'];
  const rowTexts = async () => Promise.all((await sourceRows(page).all()).map(row => row.innerText()));
  assert.deepEqual(await rowTexts(), expected);
  assert.equal(await lead.locator('strong').first().innerText(), 'Before ');
  assert.equal(await page.getByRole('textbox', {name: 'Norsk ingress'}).innerText(), 'Norsk ingress');
  assert.equal(await page.getByRole('textbox', {name: 'Engelsk mellomtittel'}).innerText(), 'Web heading');
  assert.equal(await sourceRows(page).nth(6).locator('code').innerText(), 'code');
  assert.equal(await page.locator('.article-rows img, .article-rows table, .article-rows ul').count(), 0);
  const last = sourceRows(page).nth(9);
  assert.equal(await last.locator('a').getAttribute('href'), 'https://example.com/safe');
  assert.equal(await last.locator('em').innerText(), ' after!');
  await page.locator('[data-side="original"]:focus').filter({hasText: 'Last safe unsafe after!'}).waitFor();
  assert.equal(await last.evaluate(box => {
   const selection = getSelection();
   const range = document.createRange();
   range.selectNodeContents(box);
   range.setEnd(selection.focusNode, selection.focusOffset);
   return range.toString();
  }), 'Last safe unsafe');

  await lead.press('Control+z');
  await lead.press('Control+Shift+z');
  await last.press('Control+z');
  assert.deepEqual(await rowTexts(), expected);
  await undoButton(page).click();
  assert.deepEqual(await rowTexts(), ['Clipboard fixture', 'Before DROP after!', 'Untouched']);
  assert.equal(await page.locator('[data-block-id="fact-text"] [data-side="original"]').innerText(), 'Fact');
  await lead.press('Control+z');
  assert.equal(await lead.innerText(), 'Before DROP after!');
  assert.equal(await page.evaluate(() => window.clipboardSaves.length), 1);
  await page.getByRole('button', {name: 'Lagre', exact: true}).click();
  await page.waitForFunction(() => window.clipboardSaves.length === 2);
  // Saving stamps a new time; everything else is exactly what was saved before the paste.
  const withoutTime = ({updatedAt, ...project}) => project;
  assert.deepEqual(withoutTime(await page.evaluate(() => window.clipboardSaves[1])), withoutTime(before));
  await untouched.press('Control+z');
  assert.equal(await untouched.innerText(), 'Urørt');
 });
});

test('clipboard: plain-text shortcuts split at the right boundaries and Angre clears on a change or article replacement', async () => {
 const fixture = clipboardProject();
 await withClipboardPage([fixture], async page => {
  const body = page.getByRole('textbox', {name: 'Engelsk avsnitt', exact: true}).first();
  await body.click();
  await clipboardPaste(page, 'First line\ninside row\n\nNext row', '<p>Ignored heading</p><h2>Ignored body</h2>', 'Control+Shift+v');
  await splitStatus(page, 2).waitFor({timeout: 4000});
  assert.equal(await sourceRows(page).nth(1).innerText(), 'First line\ninside row');
  assert.equal(await sourceRows(page).nth(2).innerText(), 'Next row');
  assert.equal(await page.getByRole('textbox', {name: 'Engelsk mellomtittel'}).count(), 0);
  await page.getByRole('button', {name: 'Lagre', exact: true}).click();
  await page.waitForFunction(() => window.clipboardSaves.length === 1);
  await undoButton(page).click();
  assert.deepEqual(await sourceRows(page).allTextContents(), ['Artikkel uten tittel', '']);
  assert.match(await page.locator('[data-help="save-status"]').innerText(), /Ulagrede endringer/);

  await body.click();
  await clipboardPaste(page, 'One\nTwo\nThree\n');
  await splitStatus(page, 3).waitFor({timeout: 4000});
  assert.deepEqual(await sourceRows(page).allTextContents(), ['Artikkel uten tittel', 'One', 'Two', 'Three']);
  await page.locator('[data-side="original"]:focus').filter({hasText: 'Three'}).waitFor();
  await body.fill('One changed');
  await undoButton(page).waitFor({state: 'detached'});

  await body.evaluate(box => {
   box.focus();
   getSelection().collapse(box.querySelector('p').firstChild, 'One'.length);
  });
  await page.waitForFunction(() => document.activeElement?.textContent === 'One changed' &&
   document.activeElement.editor?.state.selection.from === 4);
  await clipboardPaste(page, ' four\nfive');
  await splitStatus(page, 2).waitFor({timeout: 4000});
  assert.deepEqual(await sourceRows(page).allTextContents(), ['Artikkel uten tittel', 'One four', 'five changed', 'Two', 'Three']);
  await openClipboardProject(page, fixture.title);
  await page.getByRole('dialog').getByRole('button', {name: 'Avbryt'}).click();
  assert.equal(await undoButton(page).count(), 1);
  await openClipboardProject(page, fixture.title);
  await page.getByRole('button', {name: 'Forkast og bytt'}).click();
  await undoButton(page).waitFor({state: 'detached'});

  await body.press('End');
  await clipboardPaste(page, ' new\nparagraph');
  await splitStatus(page, 2).waitFor({timeout: 4000});
  await page.getByRole('button', {name: /Ny artikkel/}).click();
  await page.getByRole('button', {name: 'Forkast og bytt'}).click();
  await undoButton(page).waitFor({state: 'detached'});
  assert.deepEqual(await sourceRows(page).allTextContents(), ['Artikkel uten tittel', '']);
 });
});

test('clipboard: single paragraphs, Norwegian boxes, and fact box children keep their ordinary paste and undo', async () => {
 const fixture = clipboardProject();
 await withClipboardPage([fixture], async page => {
  await openClipboardProject(page, fixture.title);
  const row = page.locator('[data-block-id="untouched"]');
  const english = row.getByRole('textbox', {name: 'Engelsk avsnitt'});
  await english.press('Control+a');
  await clipboardPaste(page, 'Single\nline', '<p><strong>Single</strong><br>line</p>');
  assert.equal(await english.innerText(), 'Single\nline');
  assert.equal(await english.locator('strong').innerText(), 'Single');
  assert.equal(await undoButton(page).count(), 0);
  await english.press('Control+z');
  assert.equal(await english.innerText(), 'Untouched');
  await english.press('End');
  // ProseMirror sees the caret move a moment after the key press. Without this wait, Enter can replace the selection Ctrl+Z restored.
  await page.waitForFunction(() => {
   const state = document.activeElement?.editor?.state;
   return state?.selection.empty && state.selection.from === state.doc.content.size - 1;
  });
  await english.press('Enter');
  await page.keyboard.type('same row');
  assert.equal(await english.innerText(), 'Untouched\nsame row');

  const norwegian = row.getByRole('textbox', {name: 'Norsk avsnitt'});
  const fact = page.locator('[data-block-id="fact-text"] [data-side="original"]');
  for (const box of [norwegian, fact]) {
   await box.press('Control+a');
   await clipboardPaste(page, 'One\nTwo', '<p><em>One</em></p><p>Two</p>');
   assert.deepEqual((await box.innerText()).trim().split(/\s+/), ['One', 'Two']);
   assert.equal(await box.locator('em').innerText(), 'One');
   assert.equal(await sourceRows(page).count(), 3);
   assert.equal(await undoButton(page).count(), 0);
  }
  assert.equal(await page.locator('.editor-factbox .aligned-row').count(), 1);
 });
});

test('clipboard: a pasted subheading can be deleted through the row confirmation', async () => {
 await withClipboardPage([], async page => {
  await page.getByRole('textbox', {name: 'Engelsk tittel'}).click();
  await clipboardPaste(page, 'Title\nSubheading\nBody', '<p>Title</p><h3>Subheading</h3><p>Body</p>');
  await splitStatus(page, 3).waitFor({timeout: 4000});
  const heading = page.locator('.aligned-row').filter({has: page.getByRole('textbox', {name: 'Engelsk mellomtittel'})});
  await heading.getByRole('textbox', {name: 'Norsk mellomtittel'}).click();
  await heading.getByRole('button', {name: 'Slett avsnitt'}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Slett avsnitt'}).click();
  await heading.waitFor({state: 'detached'});
  assert.deepEqual(await sourceRows(page).allTextContents(), ['Title', 'Body']);
  assert.equal(await undoButton(page).count(), 0);
  assert.equal(await page.evaluate(() => window.clipboardSaves.length), 0);
 });
});

test('clipboard: 150 paragraphs populate both columns and the final editor accepts input', async t => {
 await withClipboardPage([], async page => {
  await page.getByRole('textbox', {name: 'Engelsk tittel'}).click();
  await page.evaluate(() => {
   document.addEventListener('paste', () => { window.clipboardPasteStarted = performance.now(); }, {capture: true, once: true});
  });
  const paragraphs = Array.from({length: 150}, (_, i) => 'Paragraph ' + (i + 1));
  await clipboardPaste(page, paragraphs.join('\n\n'), paragraphs.map(text => `<p class="MsoNormal">${text}</p>`).join(''));
  await splitStatus(page, 150).waitFor({timeout: 8000});
  await page.locator('[data-side="original"]:focus').filter({hasText: 'Paragraph 150'}).waitFor({timeout: 8000});
  const elapsed = await page.evaluate(() => performance.now() - window.clipboardPasteStarted);
  t.diagnostic(`150 paragraphs ready and focused in ${Math.round(elapsed)} ms`);
  assert.equal(await sourceRows(page).count(), 150);
  assert.equal(await page.locator('.article-rows [data-side="translation"]').count(), 150);
  await page.keyboard.type('!');
  assert.equal(await sourceRows(page).last().innerText(), 'Paragraph 150!');
  for (const [button, expected] of [['Angre i artikkelen', 'Paragraph 150'], ['Gjør om i artikkelen', 'Paragraph 150!']]) {
   await page.locator('.workspace').evaluate(editor => editor.scrollTop = 0);
   await page.getByRole('button', {name: button}).click();
   await page.waitForFunction(() => {
    const editor = document.querySelector('.workspace').getBoundingClientRect();
    const field = [...document.querySelectorAll('.article-rows [data-side="original"]')].at(-1);
    const box = field.getBoundingClientRect();
    return box.top >= editor.top && box.bottom <= editor.bottom && field.closest('.article-cell').getAnimations().length;
   }, undefined, {timeout: 5000});
   assert.equal(await sourceRows(page).last().innerText(), expected);
  }
  await undoButton(page).waitFor({state: 'detached'});
 });
});

// Source language: a Swedish article in the library, with every translation tool recording the language it was asked for.
const swedishTexts = ['Rättegång inleds mot 18-åring', 'Den 18-årige Halmstadsbon greps av polis.', 'Han nekar till brott.', 'Rättegången hålls i november.'];
function swedishProject() {
 const blocks = ['headline', 'lead', 'paragraph', 'paragraph'].map((kind, i) => ({id: 'sv' + i, kind, original: {text: [{text: swedishTexts[i]}]}, translation: {text: []}}));
 return {id: 'swedish', title: swedishTexts[0], url: 'https://www.epochtimes.se/news', updatedAt: '2026-12-13', schemaVersion: 4, sourceLanguage: 'sv', blocks,
  paragraphs: blocks.map(b => ({id: b.id, original: b.original.text[0].text, translation: ''}))};
}
async function withLanguagePage(projects, run) {
 const {createServer} = await import('vite');
 const server = await createServer({server: {host: '127.0.0.1', port: 0}});
 await server.listen();
 let browser;
 try {
  browser = await chromium.launch({headless: true});
  const page = await browser.newPage({viewport: {width: 1366, height: 900}});
  await page.addInitScript(projects => {
   window.languageProjects = projects;
   window.languageSaves = [];
   window.calls = [];
   const record = (tool, language) => window.calls.push([tool, language]);
   window.desktop = {
    list: async () => structuredClone(window.languageProjects),
    setDirty: () => {}, onCloseCheck: () => () => {},
    save: async project => {
     window.languageSaves.push(structuredClone(project));
     window.languageProjects = [project, ...window.languageProjects.filter(p => p.id !== project.id)];
     return structuredClone(project);
    },
    deepLUsage: async () => ({ok: true, usage: {count: 0, limit: 500000}}),
    aiServices: async () => [{id: 'OpenAI', label: 'OpenAI', configured: true, model: 'gpt-5.4', defaultModel: 'gpt-5.4'}],
    translateDeepL: async (rows, language) => { record('DeepL', language); return rows.map(() => [{text: 'Oversatt med DeepL'}]); },
    translateWithAI: async (id, rows, language) => { record(id, language); return rows.map(row => row.map(() => 'Oversatt med AI')); },
    suggestDeepLHeadline: async (headline, context, language) => { record('Tittelforslag', language); return [{text: 'Rettssak mot 18-åring'}]; },
    openDeepLPanel: async (id, source, bounds, language) => { record('Åpne i DeepL', language); },
    positionDeepLPanel: () => {}, closeDeepLPanel: async () => {},
   };
  }, projects);
  await hideWelcomeGuide(page);
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
  await run(page);
 } finally {
  await browser?.close();
  await server.close();
 }
}
// Visible text and labels that call the article text English. The language choices themselves are allowed.
const englishMentions = page => page.evaluate(() => {
 const found = [];
 const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
 let node;
 while ((node = walker.nextNode())) {
  const element = node.parentElement;
  if (element && !element.closest('[hidden], .ProseMirror, option') && /engelsk/i.test(node.textContent)) found.push(node.textContent.trim());
 }
 for (const element of document.querySelectorAll('[aria-label], [title], [placeholder], [data-placeholder]'))
  for (const attribute of ['aria-label', 'title', 'placeholder', 'data-placeholder'])
   if (/engelsk/i.test(element.getAttribute(attribute) ?? '')) found.push(attribute + '=' + element.getAttribute(attribute));
 return found;
});

test('a Swedish article is translated from Swedish by every translation tool', async () => {
 await withLanguagePage([swedishProject()], async page => {
  await page.locator('.library .article:not(.library-draft)').filter({hasText: swedishTexts[0]}).click();
  const language = page.getByRole('combobox', {name: 'Originalspråk'});
  assert.equal(await language.inputValue(), 'sv');
  await page.getByRole('textbox', {name: 'Svensk tittel', exact: true}).waitFor();
  assert.deepEqual(await englishMentions(page), []);

  await page.getByRole('button', {name: 'AI Chat', exact: true}).click();
  const chat = page.getByRole('dialog', {name: 'AI Chat'});
  const prompt = await chat.getByLabel('AI Chat-prompt').inputValue();
  assert.match(prompt, /\bSwedish\b/);
  assert.doesNotMatch(prompt, /\bEnglish\b/);
  assert.deepEqual(await englishMentions(page), []);
  await chat.getByRole('button', {name: 'Avbryt'}).click();

  await page.locator('.aligned-row').filter({hasText: swedishTexts[2]}).getByRole('button', {name: 'Slett avsnitt'}).click();
  const confirm = page.getByRole('dialog', {name: 'Slette avsnittet?'});
  await confirm.waitFor();
  assert.deepEqual(await englishMentions(page), []);
  await confirm.getByRole('button', {name: 'Avbryt'}).click();

  await page.getByRole('button', {name: 'Foreslå tittel ut fra sammenhengen'}).click();
  await page.getByRole('region', {name: 'Foreslått tittel på bokmål'}).getByRole('button', {name: 'Avslå'}).click();

  const row = page.locator('.aligned-row').filter({hasText: swedishTexts[2]});
  await row.getByRole('textbox', {name: 'Svensk avsnitt'}).click();
  await row.locator('.deepl-row-trigger').click();
  await page.getByRole('region', {name: 'DeepL-oversetter'}).waitFor();
  // Changing the language while DeepL is open reopens DeepL in the new language.
  await language.selectOption('en');
  await page.waitForFunction(() => window.calls.length === 3);
  await language.selectOption('sv');
  await page.waitForFunction(() => window.calls.length === 4);
  await page.getByRole('button', {name: 'Lukk DeepL'}).click();
  await page.getByRole('region', {name: 'DeepL-oversetter'}).waitFor({state: 'detached'});

  await page.getByRole('button', {name: 'Oversett med annen AI'}).click();
  await page.getByRole('menuitem', {name: 'OpenAI'}).click();
  await page.getByText('Bokmålsutkastet er klart.', {exact: false}).waitFor();
  await page.getByRole('button', {name: 'Legg til avsnitt'}).click();
  await page.getByRole('textbox', {name: 'Svensk avsnitt'}).last().fill('Ett nytt stycke.');
  await page.getByRole('button', {name: 'Oversett med DeepL'}).click();
  await page.waitForFunction(() => window.calls.length === 6);
  assert.deepEqual(await page.evaluate(() => window.calls), [
   ['Tittelforslag', 'sv'], ['Åpne i DeepL', 'sv'], ['Åpne i DeepL', 'en'], ['Åpne i DeepL', 'sv'], ['OpenAI', 'sv'], ['DeepL', 'sv'],
  ]);
 });
});

test('the source language belongs to each article: an unsaved change, relabelled fields, and saved with the article', async () => {
 await withLanguagePage([], async page => {
  const language = page.getByRole('combobox', {name: 'Originalspråk'});
  await page.getByRole('textbox', {name: 'Engelsk avsnitt', exact: true}).waitFor();
  assert.equal(await language.inputValue(), 'en');
  await language.selectOption('sv');
  const paragraph = page.getByRole('textbox', {name: 'Svensk avsnitt', exact: true});
  assert.equal(await paragraph.getAttribute('data-placeholder'), 'Skriv svensk tekst…');
  assert.equal(await page.getByRole('textbox', {name: 'Engelsk avsnitt', exact: true}).count(), 0);
  await page.getByRole('textbox', {name: 'Svensk tittel', exact: true}).fill('En svensk artikel');
  await page.getByRole('button', {name: 'Lagre', exact: true}).click();
  await page.getByText('Alle endringer er lagret', {exact: false}).waitFor();
  assert.equal(await page.evaluate(() => window.languageSaves.at(-1).sourceLanguage), 'sv');
  // On a saved article, changing the language alone is an unsaved change.
  await language.selectOption('en');
  await page.getByText('Ulagrede endringer', {exact: false}).waitFor();
  await language.selectOption('sv');
  await page.getByRole('button', {name: 'Lagre', exact: true}).click();
  await page.getByText('Alle endringer er lagret', {exact: false}).waitFor();
  await page.getByRole('button', {name: 'Ny artikkel'}).click();
  await page.getByRole('textbox', {name: 'Engelsk avsnitt', exact: true}).waitFor();
  assert.equal(await language.inputValue(), 'en');
  await page.locator('.library .article:not(.library-draft)').filter({hasText: 'En svensk artikel'}).click();
  await page.getByRole('textbox', {name: 'Svensk avsnitt', exact: true}).waitFor();
  assert.equal(await language.inputValue(), 'sv');
 });
});

// New articles: a saved article in the library, extraction that returns a loaded article, and the close check the main process asks.
const savedArticle = {id: 'saved', title: 'Saved article', url: 'https://example.com/saved', updatedAt: '2026-12-12T09:00:00.000Z', schemaVersion: 4,
 blocks: [{id: 'saved-text', kind: 'paragraph', original: {text: [{text: 'Saved text.'}]}, translation: {text: []}}],
 paragraphs: [{id: 'saved-text', original: 'Saved text.', translation: ''}]};
const loadedArticle = {title: 'Loaded article', url: 'https://example.com/loaded', method: 'http', warnings: [], blocks: [
 {id: 'loaded-title', kind: 'headline', original: {text: [{text: 'Loaded article'}]}, translation: {text: []}},
 {id: 'loaded-text', kind: 'paragraph', original: {text: [{text: 'Loaded text.'}]}, translation: {text: []}},
]};
async function withNewArticlePage(run) {
 const {createServer} = await import('vite');
 const server = await createServer({server: {host: '127.0.0.1', port: 0}});
 await server.listen();
 let browser;
 try {
  browser = await chromium.launch({headless: true});
  const page = await browser.newPage({viewport: {width: 1366, height: 900}});
  await page.addInitScript(({saved, loaded}) => {
   window.articles = [saved];
   window.desktop = {
    list: async () => structuredClone(window.articles),
    setDirty: () => {},
    onCloseCheck: check => { window.closeCheck = check; return () => {}; },
    extract: async () => structuredClone(loaded),
    // Like the real store, saving stamps the time.
    save: async project => {
     const stored = {...structuredClone(project), updatedAt: new Date().toISOString()};
     window.articles = [stored, ...window.articles.filter(p => p.id !== stored.id)];
     return structuredClone(stored);
    },
   };
  }, {saved: savedArticle, loaded: loadedArticle});
  await hideWelcomeGuide(page);
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
  await page.getByRole('textbox', {name: 'Engelsk avsnitt', exact: true}).waitFor();
  await run(page);
 } finally {
  await browser?.close();
  await server.close();
 }
}
async function expectSaveStatus(page, expected) {
 const status = page.locator('[data-help="save-status"]');
 await status.filter({hasText: expected}).waitFor({timeout: 5000}).catch(() => {});
 assert.equal(await status.innerText(), expected);
}

test('a new article says it is not saved yet until it is saved', async () => {
 await withNewArticlePage(async page => {
  await expectSaveStatus(page, 'Ikke lagret ennå');
  await page.locator('#url').fill('https://example.com/typed');
  await expectSaveStatus(page, 'Ikke lagret ennå');
  await page.getByRole('textbox', {name: 'Engelsk avsnitt', exact: true}).fill('Worth keeping.');
  await expectSaveStatus(page, '● Ulagrede endringer');
  await page.getByRole('button', {name: 'Lagre', exact: true}).click();
  await expectSaveStatus(page, '✓ Alle endringer er lagret');
 });
});

test('loading an article into a new article without text asks no questions', async () => {
 await withNewArticlePage(async page => {
  await page.locator('#url').fill(loadedArticle.url);
  await page.getByRole('button', {name: 'Last inn artikkel', exact: true}).click();
  const preview = page.getByRole('dialog', {name: 'Forhåndsvisning av artikkelen', exact: true});
  await preview.waitFor({timeout: 5000});
  await preview.getByRole('button', {name: 'Godta artikkelen', exact: true}).click();
  await page.locator('.article-identity h1').filter({hasText: loadedArticle.title}).waitFor({timeout: 5000});
  await expectSaveStatus(page, '● Ulagrede endringer');
 });
});

test('a new article without text is left without a question, but written text is protected', async () => {
 await withNewArticlePage(async page => {
  const url = page.locator('#url');
  await url.fill('https://example.com/typed');
  assert.equal(await page.evaluate(() => window.closeCheck()), false);
  await page.getByRole('button', {name: 'Ny artikkel'}).click();
  await page.waitForFunction(() => document.querySelector('#url')?.value === '', null, {timeout: 5000});
  await url.fill('https://example.com/typed');
  await page.locator('.library .article:not(.library-draft)').filter({hasText: savedArticle.title}).click();
  await page.locator('.article-identity h1').filter({hasText: savedArticle.title}).waitFor({timeout: 5000});

  await page.getByRole('button', {name: 'Ny artikkel'}).click();
  await page.getByRole('textbox', {name: 'Engelsk avsnitt', exact: true}).fill('Worth keeping.');
  await expectSaveStatus(page, '● Ulagrede endringer');
  assert.equal(await page.evaluate(() => window.closeCheck()), true);
  await page.getByRole('button', {name: 'Ny artikkel'}).click();
  await page.getByRole('dialog', {name: 'Forkaste ulagrede endringer?'}).waitFor({timeout: 5000});
 });
});
