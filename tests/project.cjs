const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const init=require('sql.js');
const {ProjectStore}=require('../dist-electron/main/project-store');
const {EditorSession,normalizeProject,isBlankDraft}=require('../dist-electron/shared/project');
const {editBlock:write}=require('../dist-electron/shared/rich-text');
const article=()=>({id:'article',title:'News',url:'',updatedAt:'',paragraphs:[{id:'stable',original:'Hello',translation:'Hei'}]});
// A new article as Solside opens it: the placeholder title and one empty paragraph.
const blankArticle=()=>({id:'new',title:'Artikkel uten tittel',url:'',updatedAt:'',paragraphs:[{id:'body',original:'',translation:''}]});
const text=value=>value?[{text:value}]:[];
async function fixture(fn){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bokmal-test-'));const SQL=await init();const db=new SQL.Database();try{await fn({dir,SQL,db,file:path.join(dir,'projects.sqlite')});}finally{db.close();fs.rmSync(dir,{recursive:true,force:true});}}
test('manual save, reopen and Save As preserve original and stable IDs',()=>fixture(async({db,file,SQL})=>{const store=new ProjectStore(db,file);const session=new EditorSession(article());assert.equal(store.list().length,0);session.edit({...session.project,title:'Edited'});assert.equal(store.list().length,0);await session.save(async p=>store.save(p));assert.equal(session.dirty,false);const reopened=new SQL.Database(fs.readFileSync(file));try{assert.equal(new ProjectStore(reopened,file).list()[0].blocks[0].id,'stable');}finally{reopened.close();}await session.save(async p=>store.save(p),'copy','Copy');assert.equal(session.project.id,'copy');assert.equal(store.list().length,2);assert.equal(store.list().find(p=>p.id==='article').title,'Edited');}));
test('legacy migration is non-destructive and structured content round-trips',()=>fixture(async({db,file})=>{const old=article();db.run('CREATE TABLE projects(id TEXT PRIMARY KEY,data TEXT)');db.run('INSERT INTO projects VALUES (?,?)',[old.id,JSON.stringify(old)]);const store=new ProjectStore(db,file);const loaded=store.list()[0];assert.equal(loaded.schemaVersion,4);assert.equal(JSON.parse(db.exec('SELECT data FROM projects')[0].values[0][0]).schemaVersion,undefined);loaded.blocks.push({id:'image',kind:'image',original:{text:[],image:{src:'https://example.com/a.jpg',alt:'Photo'},caption:[{text:'Caption',marks:['italic']}]},translation:{text:[]}});loaded.blocks[0].original.text=[{text:'Hello',marks:['bold'],href:'https://example.com'}];store.save(loaded);assert.deepEqual(store.list()[0].blocks,loaded.blocks);}));
test('edits during asynchronous save remain dirty and are not replaced',async()=>{const session=new EditorSession(article());session.edit(session.project);let finish;const pending=session.save(p=>new Promise(resolve=>finish=()=>resolve(p)));session.edit({...session.project,title:'Newer edit'});finish();await pending;assert.equal(session.dirty,true);assert.equal(session.project.title,'Newer edit');});
test('switch cancellation, discard and late save completion',async()=>{const session=new EditorSession(article());session.edit(session.project);assert.equal(session.open({...article(),id:'other'},()=>false),false);assert.equal(session.project.id,'article');let finish;const pending=session.save(p=>new Promise(resolve=>finish=()=>resolve(p)));assert.equal(session.open({...article(),id:'other'},()=>true),true);finish();await pending;assert.equal(session.project.id,'other');assert.equal(session.dirty,false);});
test('failed save retains dirty state and does not change identity',async()=>{const session=new EditorSession(article());session.edit(session.project);await assert.rejects(session.save(async()=>{throw Error('disk full')},'copy'));assert.equal(session.dirty,true);assert.equal(session.project.id,'article');assert.equal(session.saving,false);});
test('failed replacement restores in-memory state and previous disk data',()=>fixture(async({db,file,SQL})=>{const store=new ProjectStore(db,file);store.save(article());const before=fs.readFileSync(file);fs.mkdirSync(file+'.tmp');assert.throws(()=>store.save({...article(),title:'Failed'}));assert.equal(store.list()[0].title,'News');assert.deepEqual(fs.readFileSync(file),before);}));
test('unknown schema and duplicate IDs are rejected',()=>{assert.throws(()=>normalizeProject({...article(),schemaVersion:99}));const p=article();p.paragraphs.push(p.paragraphs[0]);assert.throws(()=>normalizeProject(p));});
test('Save As with concurrent edits preserves new edits in the copy',async()=>{const session=new EditorSession(article());let finish;const pending=session.save(p=>new Promise(resolve=>finish=()=>resolve(p)),'copy','Copy');session.edit({...session.project,url:'https://example.com'});finish();await pending;assert.equal(session.project.id,'copy');assert.equal(session.project.url,'https://example.com');assert.equal(session.dirty,true);});

test('schema 2 upgrades in memory without changing block IDs or translated content',()=>{
 const old={...article(),schemaVersion:2,blocks:[{id:'stable',kind:'introduction',original:{text:[{text:'Hello'}]},translation:{text:[{text:'Hei'}]}}]};const normalized=normalizeProject(old);assert.equal(normalized.schemaVersion,4);assert.equal(old.schemaVersion,2);assert.deepEqual(normalized.blocks,old.blocks);
});

test('saving and reopening edited rich blocks preserves marks links and alignment',()=>fixture(async({db,file,SQL})=>{const {editBlock}=require('../dist-electron/shared/rich-text');let p=normalizeProject(article());p=editBlock(p,'stable','original',[{text:'Corrected source',marks:['bold'],href:'https://example.com'}]);p=editBlock(p,'stable','translation',[{text:'Norsk tekst',marks:['italic']}]);const store=new ProjectStore(db,file);store.save(p);const reopened=new SQL.Database(fs.readFileSync(file));try{assert.deepEqual(new ProjectStore(reopened,file).list()[0].blocks,p.blocks);}finally{reopened.close();}}));

test('fact box survives manual Save, Save As and reopening with translated child marks',()=>fixture(async({db,file,SQL})=>{const {parseArticle}=require('../dist-electron/main/extraction/parser');const {editBlock}=require('../dist-electron/shared/rich-text');const extracted=parseArticle(fs.readFileSync(path.join(__dirname,'fixtures/swedish-factbox.html'),'utf8'),'https://www.epochtimes.se/news');const session=new EditorSession(article());session.acceptExtraction(extracted,'fact-article',()=>true);const box=session.project.blocks.find(b=>b.kind==='factbox');session.edit(editBlock(session.project,box.children[2].id,'translation',[{text:'Norsk tekst',marks:['bold']} ]));const store=new ProjectStore(db,file);await session.save(async p=>store.save(p));await session.save(async p=>store.save(p),'fact-copy','Copy');const reopened=new SQL.Database(fs.readFileSync(file));try{const saved=new ProjectStore(reopened,file).list();assert.equal(saved.length,2);for(const p of saved)assert.deepEqual(p.blocks,session.project.blocks);}finally{reopened.close();}}));

test('overlapping saves fail clearly without losing the current dirty snapshot',async()=>{const session=new EditorSession(article());session.edit(session.project);let complete;const first=session.save(p=>new Promise(resolve=>complete=()=>resolve(p)));await assert.rejects(session.save(async p=>p,'copy'),/pågår allerede/);assert.equal(session.dirty,true);complete();await first;assert.equal(session.project.id,'article');});

test('delete persists one article only and leaves Save As original unchanged',()=>fixture(async({db,file,SQL})=>{const store=new ProjectStore(db,file);const original=store.save(article());store.save({...original,id:'copy',title:'Copy'});store.delete('copy');assert.deepEqual(store.list(),[original]);assert.throws(()=>store.delete('copy'),/finnes ikke lenger/);assert.deepEqual(store.list(),[original]);const reopened=new SQL.Database(fs.readFileSync(file));try{assert.deepEqual(new ProjectStore(reopened,file).list(),[original]);}finally{reopened.close();}}));
test('failed delete restores exact row and does not replace disk database',()=>fixture(async({db,file})=>{const store=new ProjectStore(db,file);store.save(article());store.save({...article(),id:'other'});const before=store.list();const bytes=fs.readFileSync(file);fs.mkdirSync(file+'.tmp');assert.throws(()=>store.delete('article'));assert.deepEqual(store.list(),before);assert.deepEqual(fs.readFileSync(file),bytes);assert.throws(()=>store.delete(''),/Invalid/);}));

test('bulk delete is all-or-none on missing IDs, SQL failure and disk failure',()=>fixture(async({db,file,SQL})=>{const store=new ProjectStore(db,file);for(const id of ['a','b','c'])store.save({...article(),id});const before=store.list();const bytes=fs.readFileSync(file);assert.throws(()=>store.deleteMany(['a','missing']),/Ingen artikler ble slettet/);assert.deepEqual(store.list(),before);db.run("CREATE TEMP TRIGGER fail_delete BEFORE DELETE ON projects WHEN OLD.id = 'b' BEGIN SELECT RAISE(ABORT, 'blocked'); END");assert.throws(()=>store.deleteMany(['a','b']),/blocked/);assert.deepEqual(store.list(),before);db.run('DROP TRIGGER fail_delete');fs.mkdirSync(file+'.tmp');assert.throws(()=>store.deleteMany(['a','b']));assert.deepEqual(store.list(),before);assert.deepEqual(fs.readFileSync(file),bytes);fs.rmdirSync(file+'.tmp');store.deleteMany(['a','a','b']);assert.deepEqual(store.list(),[before.find(p=>p.id==='c')]);const reopened=new SQL.Database(fs.readFileSync(file));try{assert.deepEqual(new ProjectStore(reopened,file).list(),store.list());}finally{reopened.close();}}));

test('an article keeps its source language through save and reopen, and an unknown language is refused',()=>fixture(async({db,file,SQL})=>{
 new ProjectStore(db,file).save({...article(),sourceLanguage:'sv'});
 const reopened=new SQL.Database(fs.readFileSync(file));
 try{assert.equal(new ProjectStore(reopened,file).list()[0].sourceLanguage,'sv');}finally{reopened.close();}
 assert.throws(()=>normalizeProject({...article(),sourceLanguage:'de'}),/language/);
}));

test('a new article stays blank until it gets text or is saved; a web address, a language and the placeholder title are not text',()=>{
 const image={id:'photo',kind:'image',original:{text:[],image:{src:'https://example.com/a.jpg',alt:''}},translation:{text:[]}};
 for(const [state,project,blank] of [
  ['a new article',blankArticle(),true],
  ['a web address and a chosen language',{...blankArticle(),url:'https://www.epochtimes.se/news',sourceLanguage:'sv'},true],
  ['text written and deleted again',write(write(blankArticle(),'body','original',text('Hello')),'body','original',text('')),true],
  ['a title written and deleted again',write(write(blankArticle(),'new:headline','original',text('News')),'new:headline','original',text('')),true],
  ['a Norwegian title written and deleted again',write(write(blankArticle(),'new:headline','translation',text('Nyheter')),'new:headline','translation',text('')),true],
  ['only spaces',write(blankArticle(),'body','original',text('   ')),true],
  ['a title',write(blankArticle(),'new:headline','original',text('News')),false],
  ['a title without a title block',{...blankArticle(),title:'News'},false],
  ['source text',write(blankArticle(),'body','original',text('Hello')),false],
  ['text only in the paragraph list',{...blankArticle(),paragraphs:[{id:'body',original:'Hello',translation:''}]},false],
  ['only a Norwegian title',write(blankArticle(),'new:headline','translation',text('Nyheter')),false],
  ['only a Norwegian translation',write(blankArticle(),'body','translation',text('Hei')),false],
  ['an image',{...blankArticle(),blocks:[{id:'body',kind:'paragraph',original:{text:[]},translation:{text:[]}},image]},false],
  ['saved once',{...blankArticle(),updatedAt:'2026-12-13T09:00:00.000Z'},false],
 ])assert.equal(isBlankDraft(project),blank,state);
});

test('a blank new article is replaced or closed without a question, but text and a save in progress are protected',async()=>{
 const blank=new EditorSession(blankArticle());
 blank.edit({...blank.project,url:'https://example.com/news'});
 assert.equal(blank.needsCloseWarning(),false);
 let asked=0;
 assert.equal(blank.open(article(),()=>{asked++;return false;}),true);
 assert.equal(asked,0);
 assert.equal(blank.project.id,'article');
 const written=new EditorSession(blankArticle());
 written.edit(write(written.project,'body','original',text('Hello')));
 assert.equal(written.needsCloseWarning(),true);
 assert.equal(written.open(article(),()=>false),false);
 assert.equal(written.project.id,'new');
 const saving=new EditorSession(blankArticle());
 let finish;const pending=saving.save(p=>new Promise(resolve=>finish=()=>resolve({...p,updatedAt:'2026-12-13T09:00:00.000Z'})));
 assert.equal(saving.needsCloseWarning(),true);
 finish();await pending;
});

test('an article saved while it was being edited counts as saved, so emptying it is still an unsaved change',async()=>{
 const session=new EditorSession(blankArticle());
 session.edit(write(session.project,'body','original',text('Hello')));
 let finish;const pending=session.save(p=>new Promise(resolve=>finish=()=>resolve({...p,updatedAt:'2026-12-13T09:00:00.000Z'})));
 session.edit(write(session.project,'body','original',text('')));
 finish();await pending;
 assert.equal(session.needsCloseWarning(),true);
 assert.equal(session.open(article(),()=>false),false);
});

test('article history groups typing, tracks the saved version and stays inside one article', async () => {
 const session = new EditorSession(article());
 const original = session.project.title;
 session.edit({...session.project,title:'A'},true,'title');
 session.edit({...session.project,title:'AB'},true,'title');
 await session.save(async p=>({...p,updatedAt:'saved'}));
 session.restore('undo');
 assert.equal(session.project.title,original);
 assert.equal(session.project.updatedAt,'saved');
 assert.equal(session.dirty,true);
 session.restore('redo');
 assert.equal(session.project.title,'AB');
 assert.equal(session.dirty,false);
 session.restore('undo');
 session.edit({...session.project,title:'New'});
 assert.equal(session.canRedo,false);
 session.open(article(),()=>true);
 assert.equal(session.canUndo,false);
});
