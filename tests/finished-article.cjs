const {test}=require('node:test');const assert=require('node:assert/strict');
const {finishedArticle,finishedHTML,finishedText,pictureCandidates}=require('../dist-electron/shared/finished-article.js');
const b=(id,kind,no,extra={})=>({id,kind,original:{text:[{text:'English '+id}]},translation:{text:no},...extra});
const project=blocks=>({id:'p',title:'English title',url:'',updatedAt:'',schemaVersion:4,blocks,paragraphs:[]});
const img={id:'img',kind:'image',original:{text:[],image:{src:'https://example.com/saved.jpg',alt:'English alt',shown:'https://example.com/shown.jpg'}},translation:{text:[]}};
const sample=project([
 b('h','headline',[{text:'En norsk tittel'}]),b('l','lead',[{text:'Ingress'}]),img,b('c','caption',[{text:'Foto: Arkiv'}]),
 b('p','paragraph',[{text:'Les <mer>',marks:['bold'],href:'https://example.org/?a=1&b=2'},{text:'\nNy linje'}]),
 b('u','paragraph',[]),b('s','subheading',[{text:'Mellomtittel'}]),
 b('f','factbox',[],{children:[b('fl','caption',[{text:'Fakta'}],{factRole:'label'}),b('ft','subheading',[{text:'Tittel'}],{factRole:'title'}),b('f1','paragraph',[{text:'Første punkt'}],{factRole:'list-item',listStyle:'ordered',ordinal:3}),b('f2','paragraph',[],{factRole:'list-item',listStyle:'ordered',ordinal:4}),b('fs','caption',[{text:'Kilde: NTB'}],{factRole:'source'})]}),
]);
test('the model keeps the order, joins the caption to its picture and marks untranslated text',()=>{
 const a=finishedArticle(sample);
 assert.deepEqual(a.items.map(i=>i.type),['headline','lead','picture','paragraph','untranslated','subheading','factbox']);
 assert.deepEqual(a.items[2],{type:'picture',id:'img',candidates:['https://example.com/shown.jpg','https://example.com/saved.jpg'],alt:'Foto: Arkiv',caption:{id:'c',text:[{text:'Foto: Arkiv'}]}});
 assert.deepEqual(a.items[4],{type:'untranslated',id:'u',english:'English u'});
 assert.equal(a.untranslated,2);assert.equal(a.title,'En norsk tittel');assert.equal(a.empty,false);
});
test('copied HTML: headings, bold lead, picture with caption, escaped link, fact box, nothing untranslated',()=>{
 const html=finishedHTML(finishedArticle(sample),p=>p.candidates[0]);
 assert(html.startsWith('<article lang="nb"><h1>En norsk tittel</h1><p><strong>Ingress</strong></p><figure><img src="https://example.com/shown.jpg" alt="Foto: Arkiv" width="600"><figcaption>Foto: Arkiv</figcaption></figure>'));
 assert(html.includes('<p><a href="https://example.org/?a=1&amp;b=2"><strong>Les &lt;mer&gt;</strong></a><br>Ny linje</p>'));
 assert(html.endsWith('<h2>Mellomtittel</h2><aside><p><strong>Fakta</strong></p><h2>Tittel</h2><ol start="3"><li>Første punkt</li></ol><p>Kilde: NTB</p></aside></article>'));
 assert(!html.includes('English'));
});
test('a picture that could not be fetched is left out but its caption stays',()=>{
 const html=finishedHTML(finishedArticle(sample),()=>undefined);
 assert(!html.includes('<img'));assert(html.includes('<figure><figcaption>Foto: Arkiv</figcaption></figure>'));
});
test('plain text: blank lines between blocks, numbered fact list, no pictures',()=>{
 assert.equal(finishedText(finishedArticle(sample)),'En norsk tittel\n\nIngress\n\nFoto: Arkiv\n\nLes <mer>\nNy linje\n\nMellomtittel\n\nFakta\nTittel\n3. Første punkt\nKilde: NTB');
});
test('nothing translated: empty, and the title falls back to the article title',()=>{
 const a=finishedArticle(project([b('h','headline',[]),b('p','paragraph',[{text:'  '}])]));
 assert.equal(a.empty,true);assert.equal(a.untranslated,2);assert.equal(a.title,'English title');
 const box=finishedArticle(project([b('h','headline',[{text:'Tittel'}]),b('f','factbox',[],{children:[b('f1','paragraph',[])]})]));
 assert(!finishedHTML(box,()=>undefined).includes('<aside'));assert(!finishedText(box).includes('English'));
});
test('an article saved before this change still exports (schema 3, introduction, no headline block, no browser version)',()=>{
 const old={id:'o',title:'Old title',url:'',updatedAt:'',schemaVersion:3,paragraphs:[{id:'i1',original:'Intro',translation:'Innledning'}],blocks:[{id:'i1',kind:'introduction',original:{text:[{text:'Intro'}]},translation:{text:[{text:'Innledning'}]}}]};
 const a=finishedArticle(old);
 assert.deepEqual(a.items.map(i=>i.type),['untranslated','paragraph']);
 assert.equal(finishedHTML(a,()=>undefined),'<article lang="nb"><p>Innledning</p></article>');
 assert.deepEqual(pictureCandidates({src:'https://a.example/x.jpg'}),['https://a.example/x.jpg']);
});
test('picture candidates drop duplicates and unsafe addresses',()=>{
 assert.deepEqual(pictureCandidates({src:'https://a.example/x.jpg',shown:'https://a.example/x.jpg'}),['https://a.example/x.jpg']);
 assert.deepEqual(pictureCandidates({src:'https://a.example/x.jpg',shown:'javascript:alert(1)'}),['https://a.example/x.jpg']);
});
test('blocks with nothing to translate are not counted, matching the translate buttons',()=>{
 const blank={id:'blank',kind:'paragraph',original:{text:[]},translation:{text:[]}};
 const a=finishedArticle(project([b('h','headline',[{text:'Tittel'}]),blank,b('p','paragraph',[{text:'Tekst'}])]));
 assert.equal(a.untranslated,0);assert(!a.items.some(i=>i.type==='untranslated'));
 const untitled={id:'u1',title:'Artikkel uten tittel',url:'',updatedAt:'',schemaVersion:4,paragraphs:[],blocks:[b('p','paragraph',[{text:'Tekst'}])]};
 const c=finishedArticle(untitled);assert.equal(c.untranslated,0);assert.deepEqual(c.items.map(i=>i.type),['paragraph']);
});
