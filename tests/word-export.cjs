const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {unzipSync,strFromU8}=require('fflate');
const {wordFileName,fitPicture,wordPicture,buildWordDocument,writeFileAtomically}=require('../dist-electron/main/word-export.js');
const {finishedArticle}=require('../dist-electron/shared/finished-article.js');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64');
test('default file names are valid on Windows',()=>{
 assert.equal(wordFileName('Hva skjer? «Nå»: 50/50'),'Hva skjer «Nå» 50 50.docx');
 assert.equal(wordFileName('  Navn. '),'Navn.docx');assert.equal(wordFileName(' ?*: '),'Artikkel.docx');
 assert.equal(wordFileName('x'.repeat(200)),'x'.repeat(100)+'.docx');
});
test('pictures fit the page and keep their proportions',()=>{
 assert.deepEqual(fitPicture(1200,800),{width:600,height:400});assert.deepEqual(fitPicture(400,300),{width:400,height:300});assert.deepEqual(fitPicture(1000,3000),{width:283,height:850});
});
test('Word gets JPEG, PNG or GIF; WebP only as a conversion of the same size',()=>{
 assert.equal(wordPicture({mime:'image/jpeg',data:Buffer.from([0xFF,0xD8]),width:1,height:1}).type,'jpg');
 assert.equal(wordPicture({mime:'image/png',data:png,width:1,height:1}).type,'png');
 assert.equal(wordPicture({mime:'image/webp',data:Buffer.from('x'),width:1,height:1}),undefined);
 assert.deepEqual(wordPicture({mime:'image/webp',data:Buffer.from('x'),width:1,height:1},png),{data:png,type:'png',width:1,height:1});
 assert.equal(wordPicture({mime:'image/webp',data:Buffer.from('x'),width:2,height:2},png),undefined);
 assert.equal(wordPicture(undefined),undefined);
});
test('the Word file holds headings, links, lists, the fact box, Norwegian language and the picture bytes',async()=>{
 const b=(id,kind,no,extra={})=>({id,kind,original:{text:[{text:'English '+id}]},translation:{text:no},...extra});
 const project={id:'p',title:'T',url:'',updatedAt:'',schemaVersion:4,paragraphs:[],blocks:[
  b('h','headline',[{text:'Norsk tittel'}]),b('l','lead',[{text:'Ingress'}]),
  {id:'img',kind:'image',original:{text:[],image:{src:'https://x/a.png',alt:''}},translation:{text:[]}},b('c','caption',[{text:'Foto: NTB'}]),
  b('p','paragraph',[{text:'Fet',marks:['bold']},{text:' lenke',href:'https://example.org/a'},{text:'\nlinje to'}]),b('u','paragraph',[]),b('s','subheading',[{text:'Mellomtittel'}]),
  b('f','factbox',[],{children:[b('ft','subheading',[{text:'Fakta'}],{factRole:'title'}),b('f1','paragraph',[{text:'Punkt'}],{factRole:'list-item',listStyle:'ordered',ordinal:3})]})]};
 const files=unzipSync(new Uint8Array(await buildWordDocument(finishedArticle(project),id=>id==='img'?{data:png,type:'png',width:1,height:1}:undefined)));
 const doc=strFromU8(files['word/document.xml']);const all=Object.entries(files).filter(([n])=>/\.(xml|rels)$/.test(n)).map(([,d])=>strFromU8(d)).join('');
 for(const s of ['Heading1','Heading2','Heading3','Norsk tittel','Mellomtittel','<w:b/>','<w:br/>','<w:hyperlink','<w:tbl>','F3F5EF','<w:numPr>'])assert(doc.includes(s),s);
 assert(all.includes('Target="https://example.org/a"'));assert(all.includes('w:val="nb-NO"'));assert(all.includes('<w:start w:val="3"/>'));
 assert(strFromU8(files['docProps/core.xml']).includes('<dc:title>Norsk tittel</dc:title>'));
 const media=Object.keys(files).filter(n=>n.startsWith('word/media/'));assert.equal(media.length,1);assert(Buffer.from(files[media[0]]).equals(png));
 assert(!all.includes('English'));
});
test('saving goes through a temporary file and never leaves one behind',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'solside-word-'));const target=path.join(dir,'Artikkel.docx');
 await writeFileAtomically(target,Buffer.from('one'));await writeFileAtomically(target,Buffer.from('two'));assert.equal(fs.readFileSync(target,'utf8'),'two');
 await assert.rejects(writeFileAtomically(path.join(dir,'Avbrutt.docx'),Buffer.from('x'),()=>false),/Lagringen ble avbrutt\./);
 await assert.rejects(writeFileAtomically(path.join(dir,'mangler','A.docx'),Buffer.from('x')));
 assert.deepEqual(fs.readdirSync(dir),['Artikkel.docx']);
});
test('paragraphs get 6 pt spacing before and after (owner request)',async()=>{
 const project={id:'p',title:'T',url:'',updatedAt:'',schemaVersion:4,paragraphs:[],blocks:[{id:'h',kind:'headline',original:{text:[{text:'E'}]},translation:{text:[{text:'Tittel'}]}},{id:'a',kind:'paragraph',original:{text:[{text:'E'}]},translation:{text:[{text:'Avsnitt'}]}}]};
 const files=unzipSync(new Uint8Array(await buildWordDocument(finishedArticle(project),()=>undefined)));
 const defaults=strFromU8(files['word/styles.xml']).match(/<w:pPrDefault>[\s\S]*?<\/w:pPrDefault>/)?.[0]??'';
 assert.match(defaults,/<w:spacing[^>]*w:before="120"/);assert.match(defaults,/<w:spacing[^>]*w:after="120"/);
});
