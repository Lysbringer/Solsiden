const {test}=require('node:test');const assert=require('node:assert/strict');
const {pictureInfo}=require('../dist-electron/main/picture-size.js');const {FinishedPictures}=require('../dist-electron/main/finished-pictures.js');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64');
const jpeg=(w,h)=>Buffer.from([0xFF,0xD8,0xFF,0xE0,0x00,0x04,0x00,0x00,0xFF,0xC0,0x00,0x0B,0x08,h>>8,h&255,w>>8,w&255,0x01,0x01,0x11,0x00,0xFF,0xD9]);
const webpX=Buffer.concat([Buffer.from('RIFF\x16\x00\x00\x00WEBPVP8X\x0a\x00\x00\x00\x00\x00\x00\x00','latin1'),Buffer.from([0xAF,0x04,0x00,0x1F,0x03,0x00])]);
const gif=Buffer.concat([Buffer.from('GIF89a','latin1'),Buffer.from([0x80,0x02,0xE0,0x01])]);
const url=data=>'data:image/jpeg;base64,'+data.toString('base64');
const tick=()=>new Promise(r=>setImmediate(r));
function fake(){const calls=[];let pending=[];return {calls,fetch:u=>new Promise((resolve,reject)=>{calls.push(u);pending.push({u,resolve,reject});}),
 settle:async(u,ok)=>{const p=pending.find(x=>x.u===u);pending=pending.filter(x=>x!==p);ok?p.resolve(ok):p.reject(Error('HTTP 404'));await tick();}};}
test('picture sizes come from file headers only',()=>{
 assert.deepEqual(pictureInfo(png),{mime:'image/png',width:1,height:1});
 assert.deepEqual(pictureInfo(jpeg(1200,800)),{mime:'image/jpeg',width:1200,height:800});
 assert.deepEqual(pictureInfo(webpX),{mime:'image/webp',width:1200,height:800});
 assert.deepEqual(pictureInfo(gif),{mime:'image/gif',width:640,height:480});
 assert.equal(pictureInfo(Buffer.from('not a picture')),undefined);
 assert.equal(pictureInfo(jpeg(1200,800).subarray(0,10)),undefined);
});
test('fetches one picture at a time, uses the first working candidate and reports the size',async()=>{
 const f=fake();const pics=new FinishedPictures(f.fetch);const updates=[];
 pics.start('s',[{id:'a',candidates:['https://x/a-shown.jpg','https://x/a.jpg']},{id:'b',candidates:['https://x/b.jpg']}],u=>updates.push(u));await tick();
 assert.deepEqual(f.calls,['https://x/a-shown.jpg']);
 await f.settle('https://x/a-shown.jpg',url(jpeg(1200,800)));
 assert.deepEqual(f.calls,['https://x/a-shown.jpg','https://x/b.jpg']);
 await f.settle('https://x/b.jpg',url(jpeg(640,480)));await pics.done('s');
 assert.deepEqual(updates.map(u=>u.id+':'+u.state),['a:fetching','a:ready','b:fetching','b:ready']);
 const a=updates[1];assert.deepEqual([a.url,a.mime,a.width,a.height,a.bytes],['https://x/a-shown.jpg','image/jpeg',1200,800,jpeg(1200,800).length]);
 assert.equal(pics.picture('s','a').width,1200);
});
test('falls back to the saved address, then to nothing; Kopier links follow what is known',async()=>{
 const p={id:'a',candidates:['https://x/shown.jpg','https://x/saved.jpg']};
 const f=fake();const pics=new FinishedPictures(f.fetch);const updates=[];pics.start('s',[p],u=>updates.push(u));await tick();
 assert.equal(pics.chosenURL('s',p),'https://x/shown.jpg');
 await f.settle('https://x/shown.jpg',false);assert.equal(pics.chosenURL('s',p),'https://x/saved.jpg');
 await f.settle('https://x/saved.jpg',url(jpeg(1200,800)));assert.equal(updates.at(-1).state,'fallback');
 const g=fake();const none=new FinishedPictures(g.fetch);const seen=[];none.start('t',[p],u=>seen.push(u));await tick();
 await g.settle('https://x/shown.jpg',false);await g.settle('https://x/saved.jpg',false);await none.done('t');
 assert.equal(seen.at(-1).state,'failed');assert.equal(none.chosenURL('t',p),undefined);assert.equal(none.picture('t','a'),undefined);
});
test('a file that is not a readable picture counts as a failed candidate',async()=>{
 const f=fake();const pics=new FinishedPictures(f.fetch);const updates=[];pics.start('s',[{id:'a',candidates:['https://x/a.jpg']}],u=>updates.push(u));await tick();
 await f.settle('https://x/a.jpg','data:image/jpeg;base64,'+Buffer.from('garbage').toString('base64'));await pics.done('s');
 assert.equal(updates.at(-1).state,'failed');
});
test('closing stops fetching, drops the bytes and ends waiting',async()=>{
 const f=fake();const pics=new FinishedPictures(f.fetch);const updates=[];
 pics.start('s',[{id:'a',candidates:['https://x/a.jpg']},{id:'b',candidates:['https://x/b.jpg']}],u=>updates.push(u));await tick();
 const waiting=pics.done('s');pics.close('s');await waiting;await f.settle('https://x/a.jpg',url(jpeg(10,10)));
 assert.deepEqual(f.calls,['https://x/a.jpg']);assert.deepEqual(updates.map(u=>u.state),['fetching']);
 assert.equal(pics.picture('s','a'),undefined);assert.equal(pics.isOpen('s'),false);
});
