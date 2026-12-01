const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {createFinishedExport}=require('../dist-electron/main/finished-export.js');const {FinishedPictures}=require('../dist-electron/main/finished-pictures.js');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64');const pngURL='data:image/png;base64,'+png.toString('base64');
const b=(id,kind,no)=>({id,kind,original:{text:[{text:'English '+id}]},translation:{text:no}});
const image=(id,src)=>({id,kind:'image',original:{text:[],image:{src,alt:''}},translation:{text:[]}});
const project={id:'p',title:'T',url:'',updatedAt:'',schemaVersion:4,paragraphs:[],blocks:[b('h','headline',[{text:'Norsk tittel'}]),image('img','https://x/a.png'),image('gone','https://x/gone.png'),b('p','paragraph',[{text:'Tekst'}])]};
const list=[{id:'img',candidates:['https://x/a.png']},{id:'gone',candidates:['https://x/gone.png']}];
function setup(fetch=async u=>u.endsWith('gone.png')?Promise.reject(Error('HTTP 404')):pngURL){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'solside-export-'));const clip=[];const dialogs=[];let answer=path.join(dir,'Valgt');
 const pictures=new FinishedPictures(fetch);
 const api=createFinishedExport({pictures,writeClipboard:d=>clip.push(d),showSaveDialog:async p=>{dialogs.push(p);return answer;},documentsFolder:'C:\\Users\\x\\Documents'});
 return {dir,clip,dialogs,api,pictures,answer:v=>{answer=v;}};
}
test('copy writes formatted text with the fetched picture address and refuses an empty article',async()=>{
 const s=setup();s.api.fetchPictures('s1',list,()=>{});await s.pictures.done('s1');s.api.copy(project,'s1');
 assert(s.clip[0].html.includes('<img src="https://x/a.png"'));assert(!s.clip[0].html.includes('gone.png'));assert(s.clip[0].text.includes('Tekst'));
 assert.throws(()=>s.api.copy({...project,blocks:[b('h','headline',[])]},'s1'),/Ingenting er oversatt ennå, så det er ingenting å kopiere\./);
});
test('choosing a file: default name and folder, .docx added, cancel gives null, bad input refused',async()=>{
 const s=setup();const token=await s.api.chooseWordFile('s1','Hva? Nå');
 assert.equal(s.dialogs[0],path.join('C:\\Users\\x\\Documents','Hva Nå.docx'));assert.equal(typeof token,'string');
 await s.api.chooseWordFile('s1','Neste');assert.equal(s.dialogs[1],path.join(s.dir,'Neste.docx'));
 s.answer(undefined);assert.equal(await s.api.chooseWordFile('s1','X'),null);
 await assert.rejects(s.api.chooseWordFile(42,'X'),/Ugyldig forespørsel\./);
});
test('saving writes the Word file once per choice and counts pictures left out',async()=>{
 const s=setup();s.api.fetchPictures('s1',list,()=>{});const token=await s.api.chooseWordFile('s1','Norsk tittel');
 const result=await s.api.saveWordFile(token,project,'s1',[]);
 assert.deepEqual(result,{path:path.join(s.dir,'Valgt.docx'),omitted:1});assert(fs.statSync(result.path).size>0);
 await assert.rejects(s.api.saveWordFile(token,project,'s1',[]),/Velg hvor Word-filen skal lagres på nytt\./);
});
test('closing the popup during a save leaves no file behind',async()=>{
 let release;const s=setup(()=>new Promise(r=>{release=()=>r(pngURL);}));
 s.api.fetchPictures('s1',[{id:'img',candidates:['https://x/a.png']}],()=>{});const token=await s.api.chooseWordFile('s1','A');
 const saving=s.api.saveWordFile(token,project,'s1',[]);s.api.close('s1');release?.();
 await assert.rejects(saving,/Lagringen ble avbrutt\./);assert.deepEqual(fs.readdirSync(s.dir),[]);
});
test('saving works for an article without pictures, when no fetch was ever started',async()=>{
 const s=setup();const textOnly={...project,blocks:[b('h','headline',[{text:'Norsk tittel'}]),b('p','paragraph',[{text:'Tekst'}])]};
 const token=await s.api.chooseWordFile('s2','Norsk tittel');
 const result=await s.api.saveWordFile(token,textOnly,'s2',[]);
 assert.deepEqual(result,{path:path.join(s.dir,'Valgt.docx'),omitted:0});assert(fs.statSync(result.path).size>0);
});
