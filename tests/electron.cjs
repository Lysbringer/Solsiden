const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {_electron}=require('playwright');
async function closeWelcomeGuide(page, hide = false) {
 const guide = page.getByRole('dialog', { name: 'Velkomstguide', exact: true });
 await guide.waitFor();
 if (hide) await guide.getByRole('checkbox', { name: 'Ikke vis igjen', exact: true }).check();
 await guide.getByRole('button', { name: 'Lukk', exact: true }).click();
 await page.locator('dialog.welcome-guide').waitFor({ state: 'detached' });
}
async function launch(directory, guide = 'close', envOverrides = {}) {
 const env = { ...process.env, BOKMAL_TEST_USER_DATA: directory, ...envOverrides };
 delete env.ELECTRON_RUN_AS_NODE;
 const app = await _electron.launch({ args: [path.resolve('tests/support/electron-harness.cjs')], env, timeout: 20000 });
 const page = await app.firstWindow();
 if (guide !== 'absent') await closeWelcomeGuide(page, guide === 'hide');
 await page.getByRole('textbox', { name: 'Engelsk avsnitt', exact: true }).waitFor();
 if (guide === 'absent') assert.equal(await page.locator('dialog.welcome-guide').count(), 0);
 return { app, page };
}
async function type(editor,page,text,replace=false){await editor.click();if(replace)await page.keyboard.press('Control+a');await page.keyboard.type(text);assert((await editor.innerText()).includes(text));assert(await editor.evaluate(e=>e.contains(document.activeElement)));assert(await page.evaluate(()=>document.hasFocus()));}

test('Windows Electron sends feedback from the app and keeps the message if delivery is unconfirmed', {
 skip: process.platform !== 'win32',
 timeout: 60000,
}, async () => {
 const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'solside-feedback-'));
 let running;
 try {
  const endpoint = 'https://script.google.com/macros/s/test-feedback/exec';
  running = await launch(directory, 'close', { SOLSIDE_FEEDBACK_ENDPOINT: endpoint });
  const { app, page } = running;
  await app.evaluate((_, endpoint) => {
   const fetch = globalThis.fetch;
   globalThis.feedbackRequests = [];
   globalThis.fetch = (url, options) => {
    if (url !== endpoint) return fetch(url, options);
    globalThis.feedbackRequests.push(JSON.parse(options.body));
    return Promise.resolve(Response.json({ ok: globalThis.feedbackRequests.length === 2, confirmationSent: true }));
   };
  }, endpoint);
  await page.getByRole('button', { name: 'Meld feil eller send forslag' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tilbakemelding' });
  const send = dialog.getByRole('button', { name: 'Send tilbakemelding' });
  assert.equal(await send.isEnabled(), false);
  await dialog.getByLabel('Navn').fill('Åse');
  await dialog.getByLabel('E-postadresse').fill('ase@example.com');
  await dialog.getByLabel('Emne').fill('Forslag');
  const message = dialog.getByLabel('Melding');
  await message.fill('  Æ, ø og å\nTestmelding.  ');
  await send.click();
  await dialog.getByRole('alert').waitFor();
  assert.equal(await message.inputValue(), '  Æ, ø og å\nTestmelding.  ');
  await send.click();
  await dialog.getByText('Tilbakemeldingen er sendt.').waitFor();
  const [first, retry] = await app.evaluate(() => globalThis.feedbackRequests);
  assert.equal(first.name, 'Åse');
  assert.equal(first.email, 'ase@example.com');
  assert.equal(first.subject, 'Forslag');
  assert.equal(first.message, 'Æ, ø og å\nTestmelding.');
  assert.match(first.id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(retry, first);
 } finally {
  await running?.app.close();
  assert.equal(path.dirname(path.resolve(directory)), path.resolve(os.tmpdir()));
  fs.rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
 }
});
async function save(page){await page.getByRole('button',{name:'Lagre',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.badge')?.textContent.includes('Alle endringer er lagret'));}
async function saveAs(page,name){await page.getByRole('button',{name:'Lagre som',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Lagre som',exact:true});await dialog.getByLabel('Artikkelnavn').fill(name);await page.screenshot({path:path.join(os.tmpdir(),'bokmal-save-as-dialog.png')});await dialog.getByRole('button',{name:'Lagre kopi',exact:true}).click();await dialog.waitFor({state:'detached'});await page.locator('.library .selected:not(.library-draft)').filter({hasText:name}).waitFor();return page.evaluate(()=>window.desktop.list());}

test('real Windows Electron Save As, restart persistence and immediate editor interaction', {skip:process.platform!=='win32',timeout:90000},async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'bokmal-electron-regression-'));let running=await launch(directory, 'hide');
 try{
 let {app,page}=running;const errors=[];page.on('pageerror',error=>errors.push(error.message));
 assert(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isFocused()));assert(await page.evaluate(()=>document.hasFocus()));
 const draft=page.locator('.library-draft');await draft.waitFor();assert.match(await draft.innerText(),/Artikkel uten tittel/);
 const original=()=>page.getByRole('textbox',{name:'Engelsk avsnitt',exact:true}).first();const norwegian=()=>page.getByRole('textbox',{name:'Norsk avsnitt',exact:true}).first();
 await type(page.getByRole('textbox',{name:'Engelsk tittel',exact:true}),page,'Original headline',true);await type(original(),page,'Startup original');await type(norwegian(),page,'Startup norsk');assert.equal((await page.evaluate(()=>window.desktop.list())).length,0);
 await page.getByLabel('Søk i biblioteket').fill('no matching article');let records=await saveAs(page,'First copy');assert.equal(records.length,1);assert.equal(await page.getByLabel('Søk i biblioteket').inputValue(),'');const firstId=records[0].id;assert.equal(await draft.count(),0);
 await type(original(),page,' first-only');await save(page);records=await page.evaluate(()=>window.desktop.list());assert.equal(records.length,1);assert.equal(records[0].id,firstId);assert(records[0].paragraphs.some(p=>p.original.includes('first-only')));
 const originalSnapshot=structuredClone(records[0]);records=await saveAs(page,'Second copy');assert.equal(records.length,2);const second=records.find(p=>p.title==='Second copy');assert.notEqual(second.id,firstId);assert.deepEqual(records.find(p=>p.id===firstId),originalSnapshot);
 await type(norwegian(),page,' second-only');await save(page);records=await page.evaluate(()=>window.desktop.list());assert.deepEqual(records.find(p=>p.id===firstId),originalSnapshot);assert(records.find(p=>p.id===second.id).paragraphs.some(p=>p.translation.includes('second-only')));
 // Exercise the real IPC/store failure path without touching any real user data.
 fs.mkdirSync(path.join(directory,'projects.sqlite.tmp'));await page.getByRole('button',{name:'Lagre som',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Lagre som',exact:true});await dialog.getByLabel('Artikkelnavn').fill('Should not persist');await dialog.getByRole('button',{name:'Lagre kopi',exact:true}).click();await dialog.getByRole('alert').waitFor();assert((await dialog.getByRole('alert').innerText()).includes('Lagring mislyktes'));assert.equal((await page.evaluate(()=>window.desktop.list())).length,2);await dialog.getByRole('button',{name:'Avbryt',exact:true}).click();fs.rmdirSync(path.join(directory,'projects.sqlite.tmp'));
 await page.locator('.library .article:not(.library-draft)').filter({hasText:'First copy'}).click();await type(original(),page,' switched-now');await save(page);
 await page.getByRole('button',{name:'Ny artikkel'}).click();await draft.waitFor();assert.equal(await page.locator('.library .library-draft').getAttribute('aria-current'),'true');await type(original(),page,'New unsaved article');await type(norwegian(),page,'New norsk');
 await page.getByRole('button',{name:'Lagre som',exact:true}).click();await page.getByRole('dialog',{name:'Lagre som',exact:true}).getByRole('button',{name:'Avbryt',exact:true}).click();assert((await original().innerText()).includes('New unsaved article'));assert.equal((await page.evaluate(()=>window.desktop.list())).length,2);
 await page.locator('.library .article:not(.library-draft)').filter({hasText:'Second copy'}).click();await page.getByRole('dialog',{name:'Forkaste ulagrede endringer?'}).getByRole('button',{name:'Avbryt'}).click();assert((await original().innerText()).includes('New unsaved article'));
 await page.locator('.library .article:not(.library-draft)').filter({hasText:'Second copy'}).click();await page.getByRole('button',{name:'Forkast og bytt'}).click();await draft.waitFor({state:'detached'});await type(original(),page,' after-discard');await save(page);
 // Keep extraction deterministic; only this test instance's extraction IPC is
 // replaced. The real BrowserWindow, preload, editor, save IPC and SQLite run.
 const extracted={title:'Accepted headline',url:'https://example.com/article',method:'http',warnings:[],blocks:[{id:'ex-head',kind:'headline',original:{text:[{text:'Accepted headline'}]},translation:{text:[]}},{id:'ex-body',kind:'paragraph',original:{text:[{text:'Accepted source paragraph'}]},translation:{text:[]}}]};
 await app.evaluate(({ipcMain},article)=>{ipcMain.removeHandler('article:extract');ipcMain.handle('article:extract',()=>article)},extracted);
 if(await page.getByRole('button',{name:'Vis nettadressen'}).count())await page.getByRole('button',{name:'Vis nettadressen'}).click();await page.locator('#url').fill(extracted.url);await page.getByRole('button',{name:'Last inn artikkel',exact:true}).click();await page.getByRole('button',{name:'Hent forhåndsvisning',exact:true}).click();await page.getByRole('dialog',{name:'Forhåndsvisning av artikkelen'}).waitFor();await page.getByRole('button',{name:'Godta artikkelen',exact:true}).click();await page.getByRole('button',{name:'Forkast og godta'}).click();await page.getByRole('dialog',{name:'Forhåndsvisning av artikkelen'}).waitFor({state:'detached'});await type(original(),page,' immediate-after-acceptance');await type(norwegian(),page,'Norsk etter aksept');
 assert.equal(await page.locator('.overlay,.extraction-loading').count(),0);assert.equal(await page.locator('.editor-container').getAttribute('inert'),null);assert.equal(await page.locator('.article-cell .tiptap').count(),4);
 await page.keyboard.press('Control+a');await page.keyboard.press('ArrowRight');await page.keyboard.press('Shift+ArrowLeft');assert((await page.evaluate(()=>window.getSelection().toString())).length>0);
 await saveAs(page,'Accepted copy');const beforeRestart=await page.evaluate(()=>window.desktop.list());assert.equal(beforeRestart.length,3);await page.screenshot({path:path.join(os.tmpdir(),'bokmal-save-as-electron.png')});await app.close();running=undefined;
 running=await launch(directory, 'absent');({app,page}=running);const afterRestart=await page.evaluate(()=>window.desktop.list());assert.deepEqual(afterRestart.sort((a,b)=>a.id.localeCompare(b.id)),beforeRestart.sort((a,b)=>a.id.localeCompare(b.id)));
 await page.locator('.library .article:not(.library-draft)').filter({hasText:'Second copy'}).click();await type(original(),page,' restart-edit');await save(page);const final=await page.evaluate(()=>window.desktop.list());assert.equal(final.length,3);assert(final.find(p=>p.id===second.id).paragraphs.some(p=>p.original.includes('restart-edit')));assert(!final.find(p=>p.id===firstId).paragraphs.some(p=>p.original.includes('restart-edit')));assert.equal(errors.length,0);
 console.log('Actual Electron Windows verification passed; no window blur/refocus was used. Temporary library:',directory);
 }finally{if(running){const appProcess=running.app.process();const exited=appProcess.exitCode===null?new Promise(resolve=>appProcess.once('exit',resolve)):Promise.resolve();await running.app.evaluate(({app})=>app.exit(0)).catch(()=>{});await exited;await running.app.close().catch(()=>{});}assert.equal(path.dirname(path.resolve(directory)),path.resolve(os.tmpdir()));fs.rmSync(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});

test('real Windows Electron deletion confirms, protects dirty work, isolates copies and survives restart',{skip:process.platform!=='win32',timeout:90000},async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'bokmal-delete-regression-'));let running=await launch(directory);
 try{let {app,page}=running;await type(page.getByRole('textbox',{name:'Engelsk avsnitt',exact:true}),page,'Retain source and shared image references');let records=await saveAs(page,'Original for deletion test');const original=structuredClone(records[0]);records=await saveAs(page,'Disposable copy');const copy=records.find(p=>p.title==='Disposable copy');await page.evaluate(p=>window.desktop.save({...p,id:'background-article',title:'Background article'}),original);await save(page);await type(page.getByRole('textbox',{name:'Norsk avsnitt',exact:true}),page,'Unsaved norsk');
 await page.getByRole('button',{name:'Slett Original for deletion test',exact:true}).click();let dialog=page.getByRole('dialog',{name:'Slette artikkelen?',exact:true});assert((await dialog.innerText()).includes(original.title));assert.equal(await dialog.locator('.delete-warning').count(),0);await dialog.getByRole('button',{name:'Avbryt',exact:true}).click();assert.equal((await page.evaluate(()=>window.desktop.list())).length,3);
 await page.getByRole('button',{name:'Slett Background article',exact:true}).click();await page.getByRole('dialog',{name:'Slette artikkelen?',exact:true}).getByRole('button',{name:'Slett artikkel',exact:true}).click();await page.getByRole('dialog',{name:'Slette artikkelen?',exact:true}).waitFor({state:'detached'});assert((await page.getByRole('textbox',{name:'Norsk avsnitt',exact:true}).innerText()).includes('Unsaved norsk'));assert((await page.locator('.badge').innerText()).includes('Ulagrede endringer'));
 await page.getByRole('button',{name:'Slett Disposable copy',exact:true}).click();dialog=page.getByRole('dialog',{name:'Slette artikkelen?',exact:true});await dialog.locator('.delete-warning').waitFor();await page.screenshot({path:path.join(os.tmpdir(),'bokmal-delete-confirmation.png')});await dialog.getByRole('button',{name:'Avbryt',exact:true}).click();assert((await page.getByRole('textbox',{name:'Norsk avsnitt',exact:true}).innerText()).includes('Unsaved norsk'));
 fs.mkdirSync(path.join(directory,'projects.sqlite.tmp'));await page.getByRole('button',{name:'Slett Disposable copy',exact:true}).click();dialog=page.getByRole('dialog',{name:'Slette artikkelen?',exact:true});await dialog.getByRole('button',{name:'Slett artikkel',exact:true}).click();await dialog.getByRole('alert').waitFor();assert((await dialog.getByRole('alert').innerText()).includes('Sletting mislyktes'));assert.equal((await page.evaluate(()=>window.desktop.list())).length,2);assert((await page.getByRole('textbox',{name:'Norsk avsnitt',exact:true}).innerText()).includes('Unsaved norsk'));fs.rmdirSync(path.join(directory,'projects.sqlite.tmp'));
 await dialog.getByRole('button',{name:'Slett artikkel',exact:true}).click();await dialog.waitFor({state:'detached'});await page.waitForFunction(()=>document.querySelectorAll('.library .article:not(.library-draft)').length===1);assert.equal((await page.getByRole('textbox',{name:'Engelsk avsnitt',exact:true}).innerText()).trim(),'');assert.equal((await page.getByRole('textbox',{name:'Norsk avsnitt',exact:true}).innerText()).trim(),'');assert((await page.locator('.badge').innerText()).includes('Alle endringer er lagret'));assert.deepEqual(await page.evaluate(()=>window.desktop.list()),[original]);assert.equal(await page.locator('.library .selected:not(.library-draft)').count(),0);await app.close();running=undefined;
 running=await launch(directory);({app,page}=running);assert.deepEqual(await page.evaluate(()=>window.desktop.list()),[original]);assert.equal(await page.getByRole('button',{name:'Slett Disposable copy',exact:true}).count(),0);await page.getByRole('button',{name:'Slett Original for deletion test',exact:true}).click();await page.getByRole('dialog',{name:'Slette artikkelen?',exact:true}).getByRole('button',{name:'Slett artikkel',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.library .article:not(.library-draft)').length===0);assert.equal((await page.evaluate(()=>window.desktop.list())).length,0);
 console.log('Real Electron delete/cancel/error/restart checks passed.');
 }finally{if(running){const child=running.app.process();const exited=child.exitCode===null?new Promise(resolve=>child.once('exit',resolve)):Promise.resolve();await running.app.evaluate(({app})=>app.exit(0)).catch(()=>{});await exited;await running.app.close().catch(()=>{});}assert.equal(path.dirname(path.resolve(directory)),path.resolve(os.tmpdir()));fs.rmSync(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});

test('real Windows Electron multi-selection, atomic bulk delete and restart',{skip:process.platform!=='win32',timeout:90000},async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'bokmal-bulk-regression-'));let running=await launch(directory);
 try{let {app,page}=running;await page.evaluate(async()=>{for(let i=1;i<=5;i++)await window.desktop.save({id:'bulk-'+i,title:'Bulk article '+i,url:'',updatedAt:'',paragraphs:[{id:'p'+i,original:'Article body '+i,translation:''}]})});await page.reload();await closeWelcomeGuide(page);await page.waitForFunction(()=>document.querySelectorAll('.library-item').length===5);const articles=page.locator('.library .article:not(.library-draft)'),selected=page.locator('.library-item [aria-pressed=true]'),library=page.getByRole('region',{name:'Artikkelbibliotek',exact:true});const titles=await articles.locator('strong').allTextContents();
 await articles.nth(0).click();await articles.nth(4).click({modifiers:['Control']});assert.equal(await selected.count(),1);assert((await page.locator('.library [aria-current=true] strong').innerText())===titles[0]);await articles.nth(1).click({modifiers:['Shift']});assert.equal(await selected.count(),4);await articles.nth(2).click({modifiers:['Control']});assert.equal(await selected.count(),3);await articles.nth(0).click({modifiers:['Control']});assert.equal(await selected.count(),4);
 await library.focus();await page.keyboard.press('Escape');assert.equal(await selected.count(),0);await page.getByRole('button',{name:'Velg flere'}).click();await articles.nth(1).click();await articles.nth(3).click({modifiers:['Shift']});assert.equal(await selected.count(),3);await library.focus();await page.keyboard.press('Escape');await page.keyboard.press('Control+a');assert.equal(await selected.count(),5);await page.getByRole('button',{name:'Slett valgte',exact:true}).click();let dialog=page.getByRole('dialog',{name:'Slette valgte artikler?',exact:true});assert((await dialog.innerText()).includes('5 valgte artikler'));await dialog.getByRole('button',{name:'Avbryt',exact:true}).click();assert.equal((await page.evaluate(()=>window.desktop.list())).length,5);assert.equal(await selected.count(),5);
 await library.focus();await page.keyboard.press('Escape');const editor=page.getByRole('textbox',{name:'Engelsk avsnitt',exact:true});await editor.click();await page.keyboard.press('Control+a');assert((await page.evaluate(()=>window.getSelection().toString())).length>0);assert.equal(await selected.count(),0);await page.keyboard.press('ArrowRight');await page.keyboard.type(' unsaved marker');await page.getByRole('button',{name:'Velg flere'}).click();await articles.nth(0).click();await articles.nth(1).click();const before=await page.evaluate(()=>window.desktop.list());
 fs.mkdirSync(path.join(directory,'projects.sqlite.tmp'));await page.getByRole('button',{name:'Slett valgte',exact:true}).click();dialog=page.getByRole('dialog',{name:'Slette valgte artikler?',exact:true});await dialog.locator('.delete-warning').waitFor();await page.screenshot({path:path.join(os.tmpdir(),'bokmal-bulk-delete.png')});await dialog.getByRole('button',{name:'Slett 2 artikler',exact:true}).click();await dialog.getByRole('alert').waitFor();assert.deepEqual(await page.evaluate(()=>window.desktop.list()),before);assert((await editor.innerText()).includes('unsaved marker'));fs.rmdirSync(path.join(directory,'projects.sqlite.tmp'));await dialog.getByRole('button',{name:'Slett 2 artikler',exact:true}).click();await dialog.waitFor({state:'detached'});await page.waitForFunction(()=>document.querySelectorAll('.library .article:not(.library-draft)').length===3);assert.equal(await selected.count(),0);assert.equal(await page.getByRole('button',{name:'Slett valgte',exact:true}).count(),0);assert.equal((await editor.innerText()).trim(),'');const kept=await page.evaluate(()=>window.desktop.list());assert.equal(kept.length,3);assert.deepEqual(kept,before.filter(p=>titles.slice(2).includes(p.title)));await app.close();running=undefined;running=await launch(directory);({app,page}=running);assert.deepEqual(await page.evaluate(()=>window.desktop.list()),kept);assert.equal(await page.locator('.library .article:not(.library-draft)').count(),3);
 }finally{if(running){const child=running.app.process();const exited=child.exitCode===null?new Promise(resolve=>child.once('exit',resolve)):Promise.resolve();await running.app.evaluate(({app})=>app.exit(0)).catch(()=>{});await exited;await running.app.close().catch(()=>{});}assert.equal(path.dirname(path.resolve(directory)),path.resolve(os.tmpdir()));fs.rmSync(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
});

test('Windows Electron translation fills the draft and preserves existing edits', {
 skip: process.platform !== 'win32',
 timeout: 60000,
}, async () => {
 const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bokmal-translation-'));
 const env = { ...process.env, BOKMAL_TEST_USER_DATA: directory };
 delete env.ELECTRON_RUN_AS_NODE;
 let app;
 try {
  app = await _electron.launch({ args: [path.resolve('tests/support/electron-harness.cjs')], env });
  const page = await app.firstWindow();
  assert.equal(await page.title(), 'Solside');
  await closeWelcomeGuide(page);
  assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), directory);
  await page.waitForFunction(() => document.querySelector('img.brand')?.naturalWidth > 0);
  const deepLButton = page.getByRole('button', { name: 'Oversett med DeepL' });
  await page.getByRole('button', { name: 'DeepL er ikke koblet til – koble til nå' }).waitFor();
  await page.getByRole('textbox', { name: 'Engelsk tittel' }).fill('News headline');
  await page.getByRole('textbox', { name: 'Engelsk avsnitt' }).fill('A paragraph');
  const existing = page.getByRole('textbox', { name: 'Norsk tittel' });
  await existing.fill('Min overskrift');
  await deepLButton.click();
  const guide = page.getByRole('dialog', { name: 'Slik kobler du til DeepL' });
  await guide.getByText('Steg 1 av 7', { exact: true }).waitFor();
  await guide.getByRole('button', { name: 'Lukk', exact: true }).click();
  await guide.waitFor({ state: 'detached' });
  await app.evaluate(({ ipcMain }) => {
   ipcMain.removeHandler('ai:models');
   ipcMain.handle('ai:models', () => ['gpt-5.4']);
   // The real handler runs; only the request to OpenAI is answered here, for a Swedish article.
   globalThis.realFetch = globalThis.fetch;
   globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    if (url !== 'https://api.openai.com/v1/chat/completions' || init.headers.Authorization !== 'Bearer test-openai-key' ||
     body.messages[1].content !== JSON.stringify({ b0: { s0: 'A paragraph' } }) || !body.messages[0].content.startsWith('Translate the Swedish article.')) {
     throw new Error('Unexpected OpenAI request');
    }
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ b0: { s0: 'Et avsnitt' } }) } }] });
   };
  });
  assert.equal(await page.getByRole('button', { name: 'Oversett med annen AI' }).count(), 0);
  await page.getByRole('button', { name: 'Innstillinger' }).click();
  const openAI = page.getByRole('dialog', { name: 'Innstillinger' }).getByRole('group', { name: 'OpenAI' });
  await openAI.locator('summary').click();
  await openAI.getByLabel('Nøkkel').fill('test-openai-key');
  await openAI.getByRole('button', { name: 'Lagre', exact: true }).click();
  await openAI.getByText('Nøkkel lagret', { exact: false }).waitFor();
  await page.getByRole('dialog', { name: 'Innstillinger' }).getByRole('button', { name: 'Lukk', exact: true }).click();
  const language = page.getByRole('combobox', { name: 'Originalspråk' });
  await language.selectOption('sv');
  await page.getByRole('button', { name: 'Oversett med annen AI' }).click();
  await page.getByRole('menuitem', { name: 'OpenAI' }).click();
  await page.getByText('Bokmålsutkastet er klart.', { exact: false }).waitFor();
  const paragraph = page.getByRole('textbox', { name: 'Norsk avsnitt' });
  assert.equal(await paragraph.innerText(), 'Et avsnitt');
  assert.equal(await existing.innerText(), 'Min overskrift');
  assert.equal((await page.evaluate(() => window.desktop.list())).length, 0);
  await page.getByRole('button', { name: 'Lagre', exact: true }).click();
  await page.getByText('Alle endringer er lagret', { exact: false }).waitFor();
  const [saved] = await page.evaluate(() => window.desktop.list());
  assert(saved.paragraphs.some(row => row.original === 'A paragraph' && row.translation === 'Et avsnitt'));

  await page.getByRole('button', { name: 'Ny artikkel' }).click();
  await page.getByRole('textbox', { name: 'Engelsk tittel' }).fill('Another headline');
  await page.getByRole('textbox', { name: 'Engelsk avsnitt' }).fill('Another paragraph');
  await existing.fill('Egen overskrift');
  await page.getByRole('button', { name: 'AI Chat', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'AI Chat' });
  const prompt = await dialog.getByLabel('AI Chat-prompt').inputValue();
  const { requestId, source } = JSON.parse(prompt.split('\n\n').at(-1));
  assert.deepEqual(source, [['Another paragraph']]);
  const reply = dialog.getByLabel('AI Chat-svar');
  const importButton = dialog.getByRole('button', { name: 'Hent inn oversettelse' });
  await reply.fill(JSON.stringify({ requestId: 'another-request', translations: [['Et annet avsnitt']] }));
  await importButton.click();
  await dialog.getByRole('alert').filter({ hasText: 'hører ikke til denne prompten' }).waitFor();
  await reply.fill(JSON.stringify({ requestId, translations: [] }).slice(0, -1));
  await importButton.click();
  await dialog.getByRole('alert').filter({ hasText: 'denne prompten venter 1' }).waitFor();
  await reply.fill('```json\n' + JSON.stringify({ requestId, translations: [['Et annet avsnitt']] }).slice(0, -2));
  await importButton.click();
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await paragraph.innerText(), 'Et annet avsnitt');
  assert.equal(await existing.innerText(), 'Egen overskrift');
  assert.equal((await page.evaluate(() => window.desktop.list())).length, 1);
  await page.evaluate(() => window.desktop.saveDeepLKeyUnverified('  test-deepl-key\n'));
  const deepL = deepLButton;
  await page.getByRole('button', { name: 'Legg til avsnitt' }).click();
  await page.getByRole('textbox', { name: 'Engelsk avsnitt' }).last().fill('A new block');
  await app.evaluate(({ ipcMain }) => {
   ipcMain.removeHandler('deepl:usage');
   ipcMain.handle('deepl:usage', () => ({ ok: true, usage: { count: 10, limit: 500000 } }));
   // The real handler runs; only the request to DeepL is answered here, for a Swedish article.
   globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    if (url !== 'https://api.deepl.com/v2/translate' || init.headers.Authorization !== 'DeepL-Auth-Key test-deepl-key' ||
     JSON.stringify(body.text) !== JSON.stringify(['<p>A new block</p>']) || body.source_lang !== 'SV') {
     throw new Error('Unexpected DeepL request');
    }
    return Response.json({ translations: [{ text: '<p><strong>Et nytt avsnitt</strong></p>' }] });
   };
  });
  await language.selectOption('sv');
  await deepL.click();
  const newTranslation = paragraph.last();
  await newTranslation.getByText('Et nytt avsnitt').waitFor();
  assert.equal(await newTranslation.locator('strong').innerText(), 'Et nytt avsnitt');
  assert.equal(await paragraph.first().innerText(), 'Et annet avsnitt');
  await app.evaluate(() => { globalThis.fetch = globalThis.realFetch; });
  await language.selectOption('en');
  await app.evaluate(({ ipcMain }) => {
   ipcMain.removeHandler('article:suggest-deepl-headline');
   ipcMain.handle('article:suggest-deepl-headline', (_event, { headline, context }) => {
    if (headline.map(span => span.text).join('') !== 'Another headline' || context !== 'Another paragraph\n\nA new block') {
     throw new Error('Unexpected contextual headline input');
    }
    return [{ text: 'En kontekstuell overskrift' }];
   });
  });
  const suggestHeadline = page.getByRole('button', { name: 'Foreslå tittel ut fra sammenhengen' });
  const suggestedHeadline = page.getByRole('region', { name: 'Foreslått tittel på bokmål' });
  await suggestHeadline.click();
  await suggestedHeadline.getByText('En kontekstuell overskrift').waitFor({ timeout: 5000 });
  assert.equal(await existing.innerText(), 'Egen overskrift');
  await suggestedHeadline.getByRole('button', { name: 'Avslå' }).click();
  assert.equal(await existing.innerText(), 'Egen overskrift');
  await suggestHeadline.click();
  await suggestedHeadline.getByRole('button', { name: 'Bruk foreslått tittel' }).click();
  assert.equal(await existing.innerText(), 'En kontekstuell overskrift');
  assert.equal((await page.evaluate(() => window.desktop.list())).length, 1);
  await app.evaluate(({ session }) => {
   session.fromPartition('bokmal-deepl-panel').protocol.handle('https', () =>
    new Response('<title>DeepL test translator</title><header>Site header</header><div data-testid="translator"><main><nav>Modes</nav><textarea data-testid="translator-source-input"></textarea><textarea data-testid="translator-target-input"></textarea><div id="dictionary"><div><h3 id="dictionary-header">Dictionary</h3></div></div><aside data-testid="side-panel-collapsable-wrapper">Right toolbar</aside><button data-testid="side-panel-expand-button">Expand</button></main><aside id="marketing">Marketing</aside></div><footer>Site footer</footer>', { headers: { 'Content-Type': 'text/html' } }));
  });
  const row = page.locator('.aligned-row').filter({ has: page.getByRole('textbox', { name: 'Norsk avsnitt' }) }).last();
  const openDeepL = row.locator('.deepl-row-trigger');
  assert.equal(await openDeepL.isVisible(), false);
  await row.getByRole('textbox', { name: 'Engelsk avsnitt' }).click();
  assert.equal(await openDeepL.isVisible(), true);
  await newTranslation.click();
  assert.equal(await openDeepL.isVisible(), true);
  const rowBounds = await row.boundingBox();
  const barBounds = await openDeepL.boundingBox();
  assert(Math.abs(rowBounds.width - barBounds.width) <= 1);
  assert(Math.abs(rowBounds.y + rowBounds.height - barBounds.y - barBounds.height) <= 1);
  await openDeepL.click({ position: { x: barBounds.width - 12, y: 12 } });
  const workspace = page.locator('.article-editor');
  const translator = workspace.getByRole('region', { name: 'DeepL-oversetter' });
  await workspace.locator('.deepl-row-panel[aria-busy="false"]').waitFor();
  assert.equal(await translator.getByRole('status').count(), 0);
  const activePane = workspace.getByRole('region', { name: 'Aktivt avsnitt' });
  assert.equal(await activePane.getByRole('textbox').count(), 2);
  assert.equal(await activePane.locator('.aligned-row:visible').count(), 1);
  assert(await page.locator('.article-header').isHidden());
  const area = await workspace.boundingBox();
  const panel = await translator.boundingBox();
  assert(panel.y >= area.y + (await activePane.boundingBox()).height);
  for (const key of ['x', 'width']) assert(Math.abs(panel[key] - area[key]) <= 2);
  const native = await app.evaluate(({ BrowserWindow, webContents }) => ({
   windows: BrowserWindow.getAllWindows().length,
   bounds: BrowserWindow.getAllWindows()[0].contentView.children.at(-1).getBounds(),
   url: webContents.getAllWebContents().find(contents => contents.getURL().startsWith('https://www.deepl.com/'))?.getURL(),
  }));
  assert.equal(native.windows, 1);
  assert.equal(native.url, 'https://www.deepl.com/en/translator#en/nb/');
  assert(native.bounds.width >= Math.floor(panel.width) - 2, JSON.stringify({ native, panel, area }));
  const layout = await app.evaluate(async ({ webContents }) => {
   const embedded = webContents.getAllWebContents().find(contents => contents.getURL().startsWith('https://www.deepl.com/'));
   embedded.focus();
   if (await embedded.executeJavaScript('document.querySelector(\'[data-testid="translator-source-input"]\').value') !== 'A new block') {
    throw new Error('Expected the matching English paragraph in DeepL');
   }
   if (Math.abs(embedded.getZoomFactor() - 0.85) > 0.01) throw new Error('Expected the DeepL popup to use 85% zoom');
   if (await embedded.executeJavaScript('getComputedStyle(document.documentElement).overflowY') !== 'scroll') {
    throw new Error('Expected an independent DeepL scrollbar');
   }
   return embedded.executeJavaScript(`['header', 'footer', '#marketing', 'main > nav', '#dictionary', '[data-testid="side-panel-collapsable-wrapper"]', '[data-testid="side-panel-expand-button"]', '[data-testid="translator-source-input"]', '[data-testid="translator-target-input"]']
    .map(selector => getComputedStyle(document.querySelector(selector)).display === 'none')`);
  });
  assert.deepEqual(layout, [true, true, true, true, true, true, true, false, false]);
  const deepLScroll = await app.evaluate(({ webContents }) => {
   const embedded = webContents.getAllWebContents().find(contents => contents.getURL().startsWith('https://www.deepl.com/'));
   return embedded.executeJavaScript(`document.querySelector('main').style.minHeight = '1000px';
    window.scrollTo(0, 80);
    ({ scroll: window.scrollY, wheelAllowed: document.querySelector('textarea').dispatchEvent(
     new WheelEvent('wheel', { deltaY: 80, bubbles: true, cancelable: true })) })`);
  });
  assert(deepLScroll.scroll > 0);
  assert.equal(deepLScroll.wheelAllowed, true);
  // A Swedish article reopens DeepL with Swedish as the source language.
  await language.selectOption('sv');
  const swedishDeepL = 'https://www.deepl.com/en/translator#sv/nb/';
  for (let tries = 0; await app.evaluate(({ webContents }) => webContents.getAllWebContents()
   .find(contents => contents.getURL().startsWith('https://www.deepl.com/'))?.getURL()) !== swedishDeepL; tries++) {
   if (tries === 100) throw new Error('Expected DeepL to reopen at ' + swedishDeepL);
   await new Promise(resolve => setTimeout(resolve, 100));
  }
  await workspace.locator('.deepl-row-panel[aria-busy="false"]').waitFor();
  const closeDeepL = translator.getByRole('button', { name: 'Lukk DeepL' });
  const useTranslation = translator.getByRole('button', { name: 'Bruk denne oversettelsen' });
  const closeBounds = await closeDeepL.boundingBox();
  const useBounds = await useTranslation.boundingBox();
  assert.equal(closeBounds.y, useBounds.y);
  assert.equal(closeBounds.x + closeBounds.width, useBounds.x);
  assert(closeBounds.width > useBounds.width);
  assert(closeBounds.width + useBounds.width >= panel.width - 2);
  await closeDeepL.click({ position: { x: 12, y: 12 } });
  await translator.waitFor({ state: 'detached' });
  assert.equal(await app.evaluate(({ webContents }) => webContents.getAllWebContents().some(contents => contents.getURL().startsWith('https://www.deepl.com/'))), false);
  assert.equal(await newTranslation.innerText(), 'Et nytt avsnitt');
  assert(await paragraph.first().isVisible());
  await type(newTranslation, page, 'Direkte redigering', true);
  await openDeepL.click();
  await workspace.locator('.deepl-row-panel[aria-busy="false"]').waitFor();
  await app.evaluate(({ webContents, clipboard }) => {
   const embedded = webContents.getAllWebContents().find(contents => contents.getURL().startsWith('https://www.deepl.com/'));
   clipboard.write = data => { globalThis.copiedBokmal = data; };
   return embedded.executeJavaScript(`document.querySelector('[data-testid="translator-target-input"]').value = 'Revidert norsk tekst.'`);
  });
  await useTranslation.click();
  const translationPreview = page.getByRole('dialog', { name: 'Forhåndsvis oversettelsen fra DeepL' });
  await translationPreview.getByText('Revidert norsk tekst.').waitFor();
  assert.equal(await workspace.locator('.deepl-active-row [data-side="translation"]').textContent(), 'Direkte redigering');
  await translationPreview.getByRole('button', { name: 'Avbryt' }).click();
  assert.equal(await workspace.locator('.deepl-active-row [data-side="translation"]').textContent(), 'Direkte redigering');
  await useTranslation.click();
  await translationPreview.getByRole('button', { name: 'Erstatt norsk tekst' }).click();
  await translator.waitFor({ state: 'detached' });
  assert.equal(await newTranslation.innerText(), 'Revidert norsk tekst.');
  await page.getByRole('button', { name: 'Ferdig artikkel' }).click();
  const finished = page.getByRole('dialog', { name: 'Ferdig artikkel' });
  await finished.getByRole('button', { name: 'Kopier', exact: true }).click();
  await finished.getByText('Kopiert til utklippstavlen.').waitFor();
  const copied = await app.evaluate(() => globalThis.copiedBokmal);
  assert(copied.html.includes('<h1>En kontekstuell overskrift</h1>'));
  assert(copied.html.includes('<p>Revidert norsk tekst.</p>'));
  assert(copied.text.includes('Revidert norsk tekst.'));
  assert(!copied.text.includes('A new block'));
  await finished.getByRole('button', { name: 'Lukk' }).click();
  const sidebar = page.getByRole('complementary', { name: 'Sidepanel' });
  const search = sidebar.getByRole('textbox', { name: 'Søk i biblioteket' });
  await search.fill('Saved search');
  const oldWidth = (await sidebar.boundingBox()).width;
  await sidebar.getByRole('button', { name: 'Skjul sidepanelet' }).click();
  const expandSidebar = sidebar.getByRole('button', { name: 'Vis sidepanelet' });
  assert.equal(await expandSidebar.getAttribute('aria-expanded'), 'false');
  assert.equal(await search.isVisible(), false);
  await page.waitForFunction(width => document.querySelector('.article-sidebar').getBoundingClientRect().width < width - 100, oldWidth);
  assert.equal(await page.evaluate(() => localStorage.getItem('bokmal.sidebarCollapsed')), 'true');
  await sidebar.getByRole('button', { name: 'Innstillinger' }).click();
  await page.getByRole('dialog', { name: 'Innstillinger' }).getByRole('button', { name: 'Lukk', exact: true }).click();
  await sidebar.getByRole('button', { name: 'Ny artikkel' }).click();
  await page.getByRole('dialog', { name: 'Forkaste ulagrede endringer?' }).getByRole('button', { name: 'Avbryt' }).click();
  await expandSidebar.click();
  assert.equal(await search.inputValue(), 'Saved search');
  assert.equal(await newTranslation.innerText(), 'Revidert norsk tekst.');
  await app.evaluate(({ Menu }) => {
   Menu.prototype.popup = function () { globalThis.editMenuLabels = this.items.map(item => item.label); };
  });
  await newTranslation.click({ button: 'right' });
  assert.deepEqual(await app.evaluate(() => globalThis.editMenuLabels), ['Klipp ut', 'Kopier', 'Lim inn']);
 } finally {
  if (app) {
   await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
   await app.close().catch(() => {});
  }
  fs.rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
 }
});
