const {test}=require('node:test');const assert=require('node:assert/strict');const {chromium}=require('playwright');const path=require('node:path');const os=require('node:os');
test('two-column editor edits, formatting, undo, manual save, reopen and aligned layout',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const port=server.httpServer.address().port;const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1366,height:900}});
 const blocks=['headline','lead','paragraph','subheading','paragraph'].map((kind,i)=>({id:'b'+i,kind,original:{text:[{text:['Coastal research: a new perspective','Scientists examine a changing coastline.','The research includes ', 'A closer look','Long-term observations inform the next steps.'][i]},...(i===2?[{text:'important evidence',marks:['bold'],href:'https://example.com/report'}]:[])]},translation:{text:[]}}));
 const project={id:'demo',title:'Coastal research',url:'https://example.com',updatedAt:new Date().toISOString(),schemaVersion:3,blocks,paragraphs:blocks.map(b=>({id:b.id,original:b.original.text.map(s=>s.text).join(''),translation:''}))};
 await page.addInitScript(project=>{window.savedProjects=[project];window.saveCount=0;window.desktop={list:async()=>structuredClone(window.savedProjects),settings:async()=>({provider:'OpenAI',hasKey:false}),setDirty:()=>{},onCloseCheck:()=>()=>{},save:async p=>{window.saveCount++;window.savedProjects=[structuredClone(p)];return structuredClone(p)}}},project);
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
 const remove=row.getByRole('button',{name:'Slett avsnitt'});
 await row.hover();await remove.click();
 const dialog=page.getByRole('dialog',{name:'Slette avsnittet?'});
 await dialog.getByRole('button',{name:'Avbryt'}).click();
 assert.equal(await row.count(),1);
 await row.hover();await remove.click();await dialog.getByRole('button',{name:'Slett avsnitt'}).click();
 assert.equal(await row.count(),0);assert.equal(await page.evaluate(()=>window.saveCount),1);
 await page.getByRole('button',{name:'Lagre',exact:true}).click();
 await page.waitForFunction(()=>window.saveCount===2);
 const saved=await page.evaluate(()=>window.savedProjects[0]);
 assert(!saved.blocks.some(block=>block.id==='b2'));assert(!saved.paragraphs.some(paragraph=>paragraph.id==='b2'));

 }finally{await browser.close();await server.close();}
});

test('actual Swedish fact box renders in preview and aligned editable article',async()=>{
 const fs=require('node:fs');const {parseArticle}=require('../dist-electron/main/extraction/parser');const article=parseArticle(fs.readFileSync(path.join(__dirname,'fixtures/swedish-factbox.html'),'utf8'),'https://www.epochtimes.se/forberedde-is-dad-i-skolan-de-fortjanar-dodsstraff');
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage({viewport:{width:1366,height:900}});await page.addInitScript(article=>{window.savedProjects=[];window.desktop={list:async()=>structuredClone(window.savedProjects),settings:async()=>({provider:'OpenAI',hasKey:false}),setDirty:()=>{},onCloseCheck:()=>()=>{},extract:async()=>article,save:async p=>{window.savedProjects=[structuredClone(p)];return structuredClone(p)}}},article);await page.goto('http://127.0.0.1:'+server.httpServer.address().port);await page.locator('#url').fill(article.url);await page.getByRole('button',{name:'Last inn artikkel',exact:true}).click();await page.getByRole('button',{name:'Hent forhåndsvisning',exact:true}).click();const preview=page.locator('.preview-factbox');await preview.waitFor();assert.equal(await page.locator('.preview-factbox').count(),1);assert.equal(await preview.locator('.fact-label').textContent(),'Fakta');assert.equal(await preview.locator('.fact-title').innerText(),'Åtalet i korthet');assert((await preview.innerText()).includes('19–25 november'));await preview.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(os.tmpdir(),'bokmal-fact-preview.png')});await page.getByRole('button',{name:'Godta artikkelen',exact:true}).click();await page.getByRole('button',{name:'Forkast og godta'}).click();const box=page.locator('.editor-factbox');await box.waitFor();assert.equal(await box.locator('.aligned-row').count(),8);await box.getByRole('textbox',{name:'Norsk avsnitt',exact:true}).first().fill('Norske opplysninger om tiltalen.');await box.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(os.tmpdir(),'bokmal-fact-editor.png')});await page.getByRole('button',{name:'Lagre',exact:true}).click();await page.getByRole('button',{name:'Ny artikkel'}).click();await page.locator('.library .article:not(.library-draft)').filter({hasText:article.title}).click();assert.equal(await page.locator('.editor-factbox').count(),1);assert((await page.locator('.editor-factbox').innerText()).includes('Norske opplysninger'));}finally{await browser.close();await server.close();}
});

test('workspace loading overlay covers success failure cancellation and stale results without autosaving',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage({viewport:{width:1366,height:900}});await page.addInitScript(()=>{window.requests=[];window.cancelled=[];window.savedCount=0;window.desktop={list:async()=>[],settings:async()=>({provider:'OpenAI',hasKey:false}),setDirty:()=>{},onCloseCheck:()=>()=>{},extract:(url,id)=>new Promise((resolve,reject)=>window.requests.push({url,id,resolve,reject})),cancelExtraction:async id=>{window.cancelled.push(id)},save:async p=>{window.savedCount++;return p}}});await page.goto('http://127.0.0.1:'+server.httpServer.address().port);const article={title:'Extracted title',url:'https://example.com',blocks:[{id:'b1',kind:'headline',original:{text:[{text:'Extracted title'}]},translation:{text:[]}}],warnings:[],method:'http'};
 await page.getByRole('textbox',{name:'Engelsk avsnitt',exact:true}).fill('My current article stays visible.');await page.locator('#url').fill('https://example.com');const load=page.getByRole('button',{name:'Last inn artikkel',exact:true});await load.click();await page.getByRole('button',{name:'Hent forhåndsvisning',exact:true}).click();await page.getByRole('status').waitFor();assert((await page.getByRole('status').innerText()).includes('Henter artikkelen\u2026'));assert(await load.isDisabled());assert.equal(await page.evaluate(()=>window.requests.length),1);assert.equal(await page.locator('.editor-container').getAttribute('inert'),'');assert((await page.locator('.article-editor').innerText()).includes('My current article stays visible.'));assert.equal(await page.locator('.loading-spinner').evaluate(e=>getComputedStyle(e).animationName),'extraction-spin');await page.screenshot({path:path.join(os.tmpdir(),'bokmal-loading.png')});
 await page.getByRole('button',{name:'Avbryt henting'}).click();await page.locator('.extraction-loading').waitFor({state:'detached'});assert.equal(await page.evaluate(()=>window.cancelled.length),1);await page.evaluate(article=>window.requests[0].resolve(article),article);assert.equal(await page.getByRole('dialog',{name:'Forhåndsvisning av artikkelen'}).count(),0);
 await load.click();await page.getByRole('button',{name:'Hent forhåndsvisning',exact:true}).click();await page.waitForFunction(()=>window.requests.length===2);await page.evaluate(()=>window.requests[1].reject(Error('Website returned HTTP 403')));await page.getByRole('alert').waitFor();assert((await page.getByRole('alert').innerText()).includes('HTTP 403'));assert.equal(await page.locator('.extraction-loading').count(),0);assert(await load.isEnabled());
 await page.getByRole('button',{name:'Prøv å hente på nytt'}).click();await page.getByRole('button',{name:'Hent forhåndsvisning',exact:true}).click();await page.waitForFunction(()=>window.requests.length===3);await page.evaluate(article=>window.requests[2].resolve(article),article);await page.getByRole('dialog',{name:'Forhåndsvisning av artikkelen'}).waitFor();assert.equal(await page.locator('.extraction-loading').count(),0);await page.getByRole('button',{name:'Avbryt',exact:true}).click();assert((await page.locator('.article-editor').innerText()).includes('My current article stays visible.'));assert.equal(await page.evaluate(()=>window.savedCount),0);assert.equal(await page.locator('.add svg').count(),1);assert.equal(await page.locator('.url-toggle svg').count(),1);assert(!((await page.locator('button').allTextContents()).join(' ').includes('?')));
 }finally{await browser.close();await server.close();}
});

test('delete confirmation defaults to Cancel and prevents duplicate submissions',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const browser=await chromium.launch({headless:true});try{const page=await browser.newPage();await page.addInitScript(()=>{window.deleteCalls=0;window.deleteRows=[{id:'target',title:'Delete target',url:'',updatedAt:new Date().toISOString(),paragraphs:[]}];window.desktop={list:async()=>window.deleteRows,settings:async()=>({provider:'OpenAI',hasKey:false}),setDirty:()=>{},onCloseCheck:()=>()=>{},deleteArticle:()=>{window.deleteCalls++;return new Promise(resolve=>window.finishDelete=()=>{window.deleteRows=[];resolve()})}}});await page.goto('http://127.0.0.1:'+server.httpServer.address().port);await page.getByRole('button',{name:'Slett Delete target',exact:true}).click();let dialog=page.getByRole('dialog',{name:'Slette artikkelen?',exact:true});assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Avbryt');await dialog.getByRole('button',{name:'Avbryt',exact:true}).click();assert.equal(await page.evaluate(()=>window.deleteCalls),0);await page.getByRole('button',{name:'Slett Delete target',exact:true}).click();dialog=page.getByRole('dialog',{name:'Slette artikkelen?',exact:true});await dialog.getByRole('button',{name:'Slett artikkel',exact:true}).click();assert(await dialog.getByRole('button',{name:'Sletter …',exact:true}).isDisabled());await dialog.getByRole('button',{name:'Sletter …',exact:true}).dispatchEvent('click');assert.equal(await page.evaluate(()=>window.deleteCalls),1);await page.evaluate(()=>window.finishDelete());await dialog.waitFor({state:'detached'});assert.equal(await page.locator('.library .article:not(.library-draft)').count(),0);}finally{await browser.close();await server.close();}
});
test('Ferdig artikkel opens the preview without changing or saving the article',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const port=server.httpServer.address().port;const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1366,height:900}});
 const blocks=[{id:'h',kind:'headline',original:{text:[{text:'Coastal research'}]},translation:{text:[{text:'Norsk tittel'}]}},{id:'p',kind:'paragraph',original:{text:[{text:'A paragraph.'}]},translation:{text:[{text:'Et avsnitt.'}]}}];
 const project={id:'demo',title:'Coastal research',url:'https://example.com',updatedAt:new Date().toISOString(),schemaVersion:4,blocks,paragraphs:blocks.map(b=>({id:b.id,original:b.original.text[0].text,translation:b.translation.text[0].text}))};
 await page.addInitScript(project=>{window.saveCount=0;window.desktop={list:async()=>[structuredClone(project)],settings:async()=>({provider:'OpenAI',hasKey:false}),setDirty:()=>{},onCloseCheck:()=>()=>{},save:async p=>{window.saveCount++;return structuredClone(p)}}},project);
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
