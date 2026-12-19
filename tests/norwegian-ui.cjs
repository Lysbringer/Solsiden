const {test}=require('node:test');const assert=require('node:assert/strict');const {chromium}=require('playwright');
// English UI words that would only appear if a control or message was left untranslated.
const ENGLISH=/\b(Save|Settings|Cancel|Delete|Load|Article|Translate|Untitled|Ready|Search|Close|Library|Unsaved|Copy|Preview|Accept)\b/;
const INTERACTIVE='button, input, select, textarea, [contenteditable="true"], [role="button"], a';
test('main screen and dialogs are Norwegian and every control has a help text',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();const port=server.httpServer.address().port;const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1366,height:900}});
 const blocks=['headline','lead','paragraph'].map((kind,i)=>({id:'b'+i,kind,original:{text:[{text:['Coastal research: a new perspective','Scientists examine a changing coastline.','Long-term observations inform the next steps.'][i]}]},translation:{text:[]}}));
 const project={id:'demo',title:'Kystforskning',url:'https://example.com/a',updatedAt:new Date().toISOString(),schemaVersion:3,blocks,paragraphs:blocks.map(b=>({id:b.id,original:b.original.text.map(s=>s.text).join(''),translation:''}))};
 const extracted={title:'Kystforskning',url:'https://example.com/b',blocks:[{id:'x1',kind:'headline',original:{text:[{text:'A headline'}]},translation:{text:[]}},{id:'x2',kind:'image',original:{text:[],image:{src:'https://example.com/a.jpg',alt:''}},translation:{text:[]}}],warnings:[],method:'http'};
 await page.addInitScript(([project,extracted])=>{localStorage.setItem('solside.welcomeGuideHidden', 'true');window.desktop={list:async()=>[structuredClone(project)],setDirty:()=>{},onCloseCheck:()=>()=>{},save:async p=>structuredClone(p),extract:async()=>structuredClone(extracted),
  deepLUsage:async()=>({ok:true,usage:{count:1200,limit:500000}}),aiServices:async()=>[{id:'OpenAI',label:'OpenAI',configured:true,model:'gpt-5.4',defaultModel:'gpt-5.4'},{id:'Anthropic',label:'Claude',configured:false,model:'claude-opus-5-5',defaultModel:'claude-opus-5-5'}],aiModels:async()=>['gpt-5.4'],
  updateState:async()=>({status:'available',version:'9.9.9',currentVersion:'1.0.0'}),onUpdateState:()=>()=>{}};},[project,extracted]);
 await page.goto('http://127.0.0.1:'+port);
 const problems=[];
 async function check(screen){
  const found=await page.evaluate(async({ENGLISH,INTERACTIVE})=>{
   const deny=new RegExp(ENGLISH);const {helpTexts}=await import('/src/renderer/help/help-texts.ts');
   const visible=e=>!e.closest('[hidden]');const texts=[];
   const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let node;
   while((node=walker.nextNode())){const el=node.parentElement;if(!el||!visible(el)||el.closest('.ProseMirror,textarea,script,style'))continue;const t=node.textContent.trim();if(t)texts.push(t);}
   for(const el of document.body.querySelectorAll('[aria-label],[title],[placeholder],[data-placeholder]'))if(visible(el))for(const a of ['aria-label','title','placeholder','data-placeholder']){const v=el.getAttribute(a);if(v)texts.push(a+'="'+v+'"');}
   const english=texts.filter(t=>deny.test(t));
   const missing=[...document.body.querySelectorAll(INTERACTIVE)].filter(e=>visible(e)&&!e.closest('[data-help-ui]')).filter(e=>{const h=e.closest('[data-help]');return !h||!helpTexts[h.getAttribute('data-help')];}).map(e=>e.outerHTML.slice(0,140));
   return {english,missing};
  },{ENGLISH:ENGLISH.source,INTERACTIVE});
  for(const t of found.english)problems.push(screen+': English text: '+t);
  for(const m of found.missing)problems.push(screen+': no help text: '+m);
 }
 // Fresh article with the URL field open.
 await page.locator('.ProseMirror').first().waitFor();await page.locator('.deepl-usage-meter').waitFor();await check('main (new article)');
 // Saved article opened from the library, with the update banner and AI menu.
 await page.locator('.library .article:not(.library-draft)').first().click();await page.locator('.context-headline button').waitFor();await page.locator('.ai-translate-menu button').click();await check('main (article)');await page.keyboard.press('Escape');
 await page.locator('.url-toggle').click();await check('main (URL open)');
 // The finished-article popup.
 await page.getByRole('button',{name:'Ferdig artikkel'}).click();await page.getByRole('dialog',{name:'Ferdig artikkel'}).waitFor();await check('ferdig artikkel');await page.locator('[data-help="finished-close"]').click();
 // Collapsed sidebar rail.
 await page.locator('.sidebar-top .sidebar-toggle').click();await check('collapsed sidebar');await page.locator('.sidebar-top .sidebar-toggle').click();
 // Settings dialog.
 await page.locator('#sidebar-content').getByRole('button',{name:'Innstillinger'}).click();await page.locator('.modal').waitFor();await check('settings');await page.locator('[data-help="settings-close"]').click();
 // Feedback dialog.
 await page.getByRole('button',{name:'Meld feil eller send forslag'}).click();
 const feedback=page.getByRole('dialog',{name:'Tilbakemelding'});
 await feedback.waitFor();await check('feedback dialog');await page.keyboard.press('Escape');await feedback.waitFor({state:'detached'});
 // Delete dialog.
 await page.locator('.delete-action').first().click();await page.locator('dialog[open]').waitFor();await check('delete dialog');await page.keyboard.press('Escape');await page.locator('dialog[open]').waitFor({state:'detached'});
 // Save As dialog.
 await page.getByRole('button',{name:'Lagre som',exact:true}).click();await page.locator('dialog[open]').waitFor();await check('save as dialog');await page.keyboard.press('Escape');await page.locator('dialog[open]').waitFor({state:'detached'});
 // AI Chat dialog.
 await page.locator('[data-help="ai-chat"]').click();await page.locator('dialog[open]').waitFor();await check('AI Chat dialog');await page.keyboard.press('Escape');await page.locator('dialog[open]').waitFor({state:'detached'});
 // Confirmation after an unsaved edit, and the extraction preview.
 await page.locator('.ProseMirror').nth(1).click();await page.keyboard.type('Norsk tekst');
 await page.locator('.sidebar-content .new').click();await page.locator('dialog[open]').waitFor();await check('confirm dialog');await page.locator('dialog[open] .new').click();
 await page.locator('.url div button').click();await page.locator('.extraction-preview').waitFor();await check('extraction preview');
 assert.deepEqual(problems,[]);
 }finally{await browser.close();await server.close();}
});
