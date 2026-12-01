const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {JSDOM}=require('jsdom');
const {largestCandidate,desktopMediaMatches,shownPicture}=require('../dist-electron/main/extraction/picture-choice');
const {parseArticle}=require('../dist-electron/main/extraction/parser');const {normalizeProject}=require('../dist-electron/shared/project');
const base='https://www.theepochtimes.com/us/article-1';
const img=html=>new JSDOM(html,{url:base}).window.document.querySelector('img');
const epoch='<picture><source type="image/webp" srcset="/_next/image?url=https%3A%2F%2Fimg.example.com%2Fa.jpg&amp;w=1200&amp;q=100"><source type="image/jpeg" srcset="https://img.example.com/a.jpg"><img src="/_next/image?url=https%3A%2F%2Fimg.example.com%2Fa.jpg&amp;w=1200&amp;q=75" srcset="/_next/image?url=https%3A%2F%2Fimg.example.com%2Fa.jpg&amp;w=640&amp;q=75 1x, /_next/image?url=https%3A%2F%2Fimg.example.com%2Fa.jpg&amp;w=1200&amp;q=75 2x" alt="Foto"></picture>';
const shownURL='https://www.theepochtimes.com/_next/image?url=https%3A%2F%2Fimg.example.com%2Fa.jpg&w=1200&q=100';
test('srcset: largest width, then density, commas inside URLs, relative and unsafe addresses',()=>{
 assert.equal(largestCandidate('a-400.jpg 400w, a-1600.jpg 1600w, a-800.jpg 800w',base),'https://www.theepochtimes.com/us/a-1600.jpg');
 assert.equal(largestCandidate('a.jpg 1x, a@2x.jpg 2x',base),'https://www.theepochtimes.com/us/a@2x.jpg');
 assert.equal(largestCandidate('a.jpg',base),'https://www.theepochtimes.com/us/a.jpg');
 assert.equal(largestCandidate('https://res.cloudinary.com/d/image/upload/w_800,h_600/a.jpg 800w, https://res.cloudinary.com/d/image/upload/w_1600,h_1200/a.jpg 1600w',base),'https://res.cloudinary.com/d/image/upload/w_1600,h_1200/a.jpg');
 assert.equal(largestCandidate('javascript:alert(1) 2x, b.jpg 1x',base),'https://www.theepochtimes.com/us/b.jpg');
 assert.equal(largestCandidate('',base),undefined);
});
test('media conditions count only when a 1920 px desktop window meets them',()=>{
 for(const [m,ok] of [['(min-width: 1024px)',true],['(min-width: 2400px)',false],['(max-width: 767px)',false],['(max-width: 2000px)',true],['screen and (min-width: 1200px)',true],['all',true],['(orientation: portrait)',false],['(min-width: 64em)',false]])assert.equal(desktopMediaMatches(m),ok,m);
});
test('browser choice: first usable source, never the raw file after WebP, then img srcset, then src',()=>{
 assert.equal(shownPicture(img(epoch),base),shownURL);
 assert.equal(shownPicture(img('<picture><source type="image/avif" srcset="a.avif"><source type="image/webp" srcset="a.webp"><img src="a.jpg"></picture>'),base),'https://www.theepochtimes.com/us/a.webp');
 assert.equal(shownPicture(img('<picture><source media="(max-width: 767px)" srcset="mobile.jpg"><img src="d.jpg" srcset="d-800.jpg 800w, d-1600.jpg 1600w"></picture>'),base),'https://www.theepochtimes.com/us/d-1600.jpg');
 assert.equal(shownPicture(img('<img src="only.jpg">'),base),'https://www.theepochtimes.com/us/only.jpg');
});
test('the importer stores the browser version only when it differs from the saved address',()=>{
 const fixture=fs.readFileSync(path.join(__dirname,'fixtures/article.html'),'utf8');
 const image=parseArticle(fixture.replace('<img src="/photo.jpg" alt="Coastal landscape">',epoch),base).blocks.find(b=>b.kind==='image').original.image;
 assert.equal(image.src,'https://www.theepochtimes.com/_next/image?url=https%3A%2F%2Fimg.example.com%2Fa.jpg&w=1200&q=75');
 assert.equal(image.shown,shownURL);
 assert.equal('shown' in parseArticle(fixture,base).blocks.find(b=>b.kind==='image').original.image,false);
});
test('saved projects keep the browser version and reject one that is not text',()=>{
 const project=shown=>({id:'p',title:'T',url:'',updatedAt:'',schemaVersion:4,paragraphs:[],blocks:[{id:'i',kind:'image',original:{text:[],image:{src:'https://a.example/x.jpg',alt:'',shown}},translation:{text:[]}}]});
 assert.equal(normalizeProject(project('https://a.example/y.jpg')).blocks[0].original.image.shown,'https://a.example/y.jpg');
 assert.throws(()=>normalizeProject(project(5)),/Invalid image/);
});
