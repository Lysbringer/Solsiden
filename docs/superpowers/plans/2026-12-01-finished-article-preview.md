# Finished-article preview: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace «Kopier formatert bokmål» with a «Ferdig artikkel» popup. The popup previews the Norwegian article with the pictures as the website shows them, and offers **Kopier** and **Lagre som Word**.

**Architecture:**
- **One shared export model** (`src/shared/finished-article.ts`) is built from the editor's project. It drives the React preview, the clipboard HTML and text, and the Word file.
- **The importer** records the picture version a browser shows (`image.shown`).
- **The main process** fetches each picture's candidates through the existing image utility worker and keeps the bytes per popup session (`FinishedPictures`).
- **The Word file** is written with `docx` in the main process (`word-export.ts`). WebP pictures are first converted to PNG in the renderer.
- **The export actions** (`finished-export.ts`) take their Electron parts as injected dependencies, so they can be unit-tested. `index.ts` only registers them.

**Tech Stack:** Electron 39, React 19, TypeScript 5.9 (strict), Vite 7, jsdom + Readability, `docx` 9.15.4, `node:test` + Playwright Chromium.

**Spec:** `docs/superpowers/specs/2026-12-01-finished-article-preview-design.md`. Read it first; this plan argues from it.

## Global Constraints

- **No commits, pushes or tags during the tasks.** The owner tests in Solside Developer Edition first. Task 9 proposes commit messages, and each commit happens only after the owner explicitly approves it (`AGENTS.md`). Commit messages carry no AI attribution.
- **Quick checks per task:**
  - `npx.cmd tsc -p tsconfig.electron.json` compiles main, preload and shared code into `dist-electron/`, which is what the tests import.
  - `npx.cmd tsc --noEmit` type-checks everything.
  - `node --test tests/<file>.cjs` runs one test file.
  - **Do not run `npm.cmd test` before Task 9.** It opens visible Electron windows on the owner's PC.
- **Language and help mode:** all user-visible text is Norwegian Bokmål. Every new interactive element has a `data-help` id with an entry in `src/renderer/help/help-texts.ts`.
- **Security:**
  - The renderer never renders HTML strings.
  - Network access goes only through `download()` in a utility process.
  - Every new `ipcMain.handle` starts with `trusted(event)` and validates its arguments.
  - The main process reads picture sizes from file headers and never decodes pixels.
  - The renderer never hands the main process a file path to write to.
- **Limits stay as they are:** downloads are capped at 5 MB and 15 seconds per request, and the image worker's deadline stays 20 seconds.
- **The export never changes the article:** no `setDirty`, no save, no library write.
- **New dependencies are pinned exactly:** `docx` `9.15.4` (MIT) as a dependency, and `fflate` `0.8.3` (MIT) as a devDependency for tests.
- **Incomplete test mocks:** renderer code must work with a `window.desktop` that lacks the new methods, because the browser test mocks define only a few. Call the new methods with `?.`.
- **Code style** follows the surrounding files: one-space indentation, compact functions, CSS in `src/renderer/style.css`. New muted classes join the existing `[data-theme="dark"]` lists.

## Review Focus

1. **A picture can't be fetched:** the website's version is gone, or every address fails.
   - *Expected:* the saved address is used and the size line says so. If that fails too, the picture is left out of Kopier and the Word file, its caption stays, and saving reports «1 bilde kom ikke med.»
   - *Pinned in:* Task 3 (`a picture that could not be fetched…`), Task 4 (`falls back…`), Task 6 (`saving…counts pictures left out`) and Task 7 (the size lines).
2. **Articles saved before this change:** schema 3, `introduction` blocks, no headline block, no `shown`.
   - *Expected:* they export without errors, and the missing headline shows as untranslated.
   - *Pinned in:* Task 3.
3. **A headline with characters Windows doesn't allow** (`? : / " < > | *`), or an untranslated headline.
   - *Expected:* the default file name is still valid.
   - *Pinned in:* Task 5 (`wordFileName`), Task 3 (title fallback) and Task 6.
4. **Closing the popup while the Word file is being written.**
   - *Expected:* no file and no `.tmp` is left behind.
   - *Pinned in:* Task 5 and Task 6.
5. **Kopier pressed before the pictures have loaded.**
   - *Expected:* each picture is linked to the first address not yet known to fail.
   - *Pinned in:* Task 4.

---

### Task 1: Clear message when a download is too big

**Files:**
- Modify: `src/main/extraction/network.ts` (the `fail` helper inside `download`, line 48)
- Test: `tests/network.cjs`

**Interfaces:** none new.

- [ ] **Step 1: Add an uncompressed oversized route and its assertion** to the fixture server in the test `real HTTP downloader and production Chromium interception…`. The body is streamed, so the response is still open when the limit trips:

```js
if(req.url==='/big'){res.setHeader('content-type','image/jpeg');const chunk=Buffer.alloc(1024*1024);let sent=0;const pump=()=>{while(sent<12&&res.write(chunk))sent++;if(sent<12)res.once('drain',pump);else res.end();};return pump();}
// in the try block, after the '/huge' assertion:
await assert.rejects(download('http://fixture.example/big'),/Svaret er større enn grensen på 5 MB\./);
```

- [ ] **Step 2: Run the test and see it fail**

Run: `npx.cmd tsc -p tsconfig.electron.json; if ($?) { node --test tests/network.cjs }`
Expected: FAIL. The error reads «Nettstedet avbrøt svaret før det var ferdig.»

- [ ] **Step 3: Make the first error win.** In `fail`, settle only once: keep a flag that ignores later calls, and reject before destroying the streams. Then the `aborted` handler that `res.destroy()` triggers can no longer replace the size-limit error.

- [ ] **Step 4: Run the test again**

Run: same as Step 2. Expected: PASS for the whole file.

---

### Task 2: Record the version a browser shows when importing pictures

**Files:**
- Create: `src/shared/safe-url.ts`, `src/main/extraction/picture-choice.ts`, `tests/picture-choice.cjs`
- Modify: `src/main/extraction/parser.ts`: move `safeURL` out and re-export it, change the image type of `add()`, and change the `img` branch of `walk`.
- Modify: `src/shared/project.ts`: `BlockContent`, and the image check in `normalizeProject`.

**Interfaces:**
- Produces:
```ts
// src/shared/safe-url.ts — moved unchanged from parser.ts; parser.ts keeps `export { safeURL } from '../../shared/safe-url'`
export function safeURL(value: string, base: string): string | undefined;
// src/main/extraction/picture-choice.ts
export function largestCandidate(srcset: string, base: string): string | undefined;
export function desktopMediaMatches(media: string): boolean;
export function shownPicture(img: Element, base: string): string | undefined;
// src/shared/project.ts
export type BlockContent = { text: Inline[]; image?: { src: string; alt: string; shown?: string }; caption?: Inline[] };
```

- [ ] **Step 1: Write the tests** in `tests/picture-choice.cjs`:

```js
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
```

- [ ] **Step 2: Run the tests and see them fail**

Run: `npx.cmd tsc -p tsconfig.electron.json; if ($?) { node --test tests/picture-choice.cjs }`
Expected: FAIL with `Cannot find module '../dist-electron/main/extraction/picture-choice'`.

- [ ] **Step 3: Implement**
  - **`largestCandidate`** parses by the HTML srcset rules:
    - skip whitespace and commas;
    - the URL runs to the next whitespace;
    - trailing commas on a URL are stripped and mean "no descriptors"; otherwise the descriptors run to the next comma;
    - `Nw` is a width and `Nx` a density (none means `1x`); anything else is ignored.

    Drop candidates for which `safeURL(url, base)` is undefined. If any candidate has a width, pick the largest width; otherwise pick the largest density. Ties keep the first. Return the `safeURL` result.
  - **`desktopMediaMatches`** lower-cases the condition and splits it on ` and `. Every part must be `all`, `screen`, `(min-width: Npx)` with N ≤ 1920, or `(max-width: Npx)` with N ≥ 1920. Anything else is false.
  - **`shownPicture`:**
    - If `img.parentElement` is a `PICTURE`, take the first direct `source` child that has a `srcset`, a usable `type`, and either no `media` or a matching one, and return its `largestCandidate`. Usable types: none, `image/webp`, `image/jpeg`, `image/jpg`, `image/png`, `image/gif`.
    - Otherwise return the `largestCandidate` of the img's `srcset`.
    - Otherwise return `safeURL` of `src` or `data-src`.
  - **`parser.ts`:** `add(kind, text, image?: {src: string; alt: string; shown?: string})`. In the `img` branch, call `shownPicture(el, url)` and pass `shown` only when it is defined and differs from `src`.
  - **`project.ts`:** add `shown?: string`. A `shown` that isn't a string throws the existing `'Invalid image'` error.

- [ ] **Step 4: Run the new tests and the parser tests**

Run: `npx.cmd tsc -p tsconfig.electron.json; if ($?) { node --test tests/picture-choice.cjs tests/extraction.cjs tests/factbox.cjs tests/text-normalization.cjs }`
Expected: PASS.

---

### Task 3: The finished-article model and the copied text

**Files:**
- Create: `src/shared/finished-article.ts`, `tests/finished-article.cjs`
- Delete: `src/shared/formatted-bokmal.ts`, `tests/formatted-bokmal.cjs`
- Modify: `src/main/index.ts`: the import at line 10, and the body of the `article:copy-formatted-bokmal` handler (lines 118–121). This rewiring is temporary; Task 8 removes the handler.

**Interfaces:**
- Consumes: `safeURL` and `BlockContent.image.shown` (Task 2); `editorProject` (`src/shared/rich-text.ts`).
- Produces:
```ts
export type FinishedText = { id: string; text: Inline[] };
export type FinishedList = { type: 'list'; style: 'ordered' | 'unordered'; start: number; items: FinishedText[] };
export type FinishedUntranslated = { type: 'untranslated'; id: string; english: string };
export type FinishedPicture = { type: 'picture'; id: string; candidates: string[]; alt: string; caption?: FinishedText };
export type FinishedFactItem = { type: 'label' | 'title' | 'paragraph' | 'source'; id: string; text: Inline[] } | FinishedList | FinishedUntranslated;
export type FinishedItem = { type: 'headline' | 'lead' | 'subheading' | 'paragraph' | 'caption'; id: string; text: Inline[] } | FinishedPicture | { type: 'factbox'; id: string; items: FinishedFactItem[] } | FinishedUntranslated;
export interface FinishedArticle { items: FinishedItem[]; untranslated: number; title: string; empty: boolean }
export const PICTURE_DISPLAY_WIDTH = 600;
export function pictureCandidates(image: { src: string; shown?: string }): string[];
export function finishedArticle(project: Project): FinishedArticle;
export function finishedHTML(article: FinishedArticle, pictureURL: (picture: FinishedPicture) => string | undefined): string;
export function finishedText(article: FinishedArticle): string;
```

- [ ] **Step 1: Write the tests** in `tests/finished-article.cjs`:

```js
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
```

- [ ] **Step 2: Run the tests and see them fail**

Run: `npx.cmd tsc -p tsconfig.electron.json; if ($?) { node --test tests/finished-article.cjs }`
Expected: FAIL with `Cannot find module '../dist-electron/shared/finished-article.js'`.

- [ ] **Step 3: Implement `src/shared/finished-article.ts`** with these rules:
  - **Where blocks come from:** `editorProject(project).blocks`, which adds a headline block when one is missing.
  - **Untranslated:** a block that isn't an image, whose translation joins to whitespace only, becomes `{type:'untranslated', id, english}`, with `english` set to its original plain text. `untranslated` counts these, fact-box children individually.
  - **Block kinds:** `introduction` becomes `paragraph`. A top-level caption directly after an image becomes that picture's `caption` when it is translated. Otherwise it becomes its own `caption` item, or an untranslated item.
  - **Pictures:** `candidates = pictureCandidates(image)`, which returns `[shown, src]` filtered through `safeURL` with duplicates removed. `alt` is the caption's plain text, or `''`.
  - **Fact-box children by `factRole`:** `label` → label, `title` → title, `source` → source. Consecutive `list-item`s with the same style form one list, whose `start` is the first item's `ordinal` (default 1). An untranslated item ends the current list. Anything else is a paragraph.
  - **Title:** `title` is the translated headline, trimmed, or else `project.title`.
  - **Empty:** `empty` is true when no translated text block exists anywhere.
  - **HTML**, following spec §5:
    - `h1` for the headline, a bold `p` for the lead, `h2` for subheadings, `p` for paragraphs;
    - a picture becomes `<figure><img src alt width="600"><figcaption>`, without the `img` when `pictureURL` gives nothing;
    - a standalone caption becomes `<figure><figcaption>`;
    - a fact box becomes an `aside` holding the label as `<p><strong>`, the title as `h2`, paragraphs and the source as `p`, and lists as `ol start` or `ul`;
    - untranslated items, and fact boxes with nothing translated, are left out;
    - the whole is wrapped in `<article lang="nb">`;
    - escaping, marks, links and `<br>` work as in the old `renderSpans`.
  - **Text,** as the old formatter:
    - top-level parts are joined by a blank line;
    - fact-box parts are joined by single newlines;
    - list items start with `• ` or `N. `;
    - a picture contributes only its caption.

  Then delete `src/shared/formatted-bokmal.ts` and `tests/formatted-bokmal.cjs`, and point the old handler in `src/main/index.ts` at the new code:
```ts
const article = finishedArticle(project);
if (article.empty) throw new Error('Skriv norsk tekst før du kopierer artikkelen.');
clipboard.write({ html: finishedHTML(article, picture => picture.candidates[0]), text: finishedText(article) });
```

- [ ] **Step 4: Run the tests and the type-check**

Run: `npx.cmd tsc -p tsconfig.electron.json; if ($?) { node --test tests/finished-article.cjs }; npx.cmd tsc --noEmit`
Expected: PASS, and no type errors.

---

### Task 4: Fetching the pictures for the popup

**Files:**
- Create: `src/main/picture-size.ts`, `src/main/finished-pictures.ts`, `tests/finished-pictures.cjs`
- Modify: `src/shared/types.ts` (the update types only)

**Interfaces:**
- Produces:
```ts
// src/shared/types.ts
export type FinishedPictureState = 'fetching' | 'ready' | 'fallback' | 'failed';
export interface FinishedPictureUpdate { session: string; id: string; state: FinishedPictureState; url?: string; mime?: string; width?: number; height?: number; bytes?: number; dataUrl?: string; error?: string }
// src/main/picture-size.ts
export type PictureMime = 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
export function pictureInfo(data: Uint8Array): { mime: PictureMime; width: number; height: number } | undefined;
// src/main/finished-pictures.ts
export interface FetchedPicture { url: string; mime: PictureMime; data: Buffer; width: number; height: number; fallback: boolean }
export type PictureFetcher = (url: string) => Promise<string>; // resolves to a data: URL, as previewImage() does
export class FinishedPictures {
 constructor(fetch: PictureFetcher);
 start(session: string, pictures: { id: string; candidates: string[] }[], report: (update: FinishedPictureUpdate) => void): void;
 picture(session: string, id: string): FetchedPicture | undefined;
 chosenURL(session: string, picture: { id: string; candidates: string[] }): string | undefined;
 isOpen(session: string): boolean;
 done(session: string): Promise<void>;
 close(session: string): void;
}
```

- [ ] **Step 1: Write the tests** in `tests/finished-pictures.cjs`:

```js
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
```

- [ ] **Step 2: Run the tests and see them fail**

Run: `npx.cmd tsc -p tsconfig.electron.json; if ($?) { node --test tests/finished-pictures.cjs }`
Expected: FAIL with `Cannot find module '../dist-electron/main/picture-size.js'`.

- [ ] **Step 3: Implement**
  - **`pictureInfo`** reads headers only. A header that is cut short, or any other format, gives undefined.
    - **PNG:** IHDR, with big-endian width at byte 16 and height at byte 20.
    - **GIF:** little-endian width at byte 6 and height at byte 8.
    - **WebP `VP8 `:** 14-bit little-endian values at bytes 26 and 28.
    - **WebP `VP8L`:** two 14-bit fields packed from byte 21, each +1.
    - **WebP `VP8X`:** 24-bit little-endian values at bytes 24 and 27, each +1.
    - **JPEG:** walk the markers from byte 2. The first SOF marker (C0–CF, except C4, C8 and CC) gives the height at +5 and the width at +7, both big-endian.
  - **`FinishedPictures`:**
    - **`start`** replaces any earlier run for the session. It fetches the pictures one at a time, in order. For each picture it reports `fetching`, then tries the candidates in order.
    - **A candidate fails** if the fetcher rejects, if the result isn't a base64 `data:` URL, or if `pictureInfo` can't read the decoded bytes.
    - **The first success** reports `ready` (first candidate) or `fallback` (a later one), with `url`, `mime`, `width`, `height`, `bytes` (the decoded length) and `dataUrl`.
    - **No success** reports `failed` with the last error message.
    - **`chosenURL`** gives the fetched URL, undefined if the picture failed, and otherwise the first candidate not yet known to fail.
    - **`close`:** nothing more is fetched or reported, the bytes are dropped, `isOpen` turns false, and pending `done` promises resolve. `done` also resolves immediately for a session that is closed or unknown.

- [ ] **Step 4: Run the tests again**

Run: same as Step 2. Expected: PASS.

---

### Task 5: The Word document

**Files:**
- Modify: `package.json` and `package-lock.json` (through npm)
- Create: `src/main/word-export.ts`, `tests/word-export.cjs`

**Interfaces:**
- Consumes: `FinishedArticle` and `FinishedPicture` (Task 3); `pictureInfo` (Task 4).
- Produces:
```ts
export interface WordPicture { data: Uint8Array; type: 'jpg' | 'png' | 'gif'; width: number; height: number }
export function wordFileName(title: string): string;
export function fitPicture(width: number, height: number): { width: number; height: number };
export function wordPicture(fetched: { mime: string; data: Uint8Array; width: number; height: number } | undefined, converted?: Uint8Array): WordPicture | undefined;
export function buildWordDocument(article: FinishedArticle, picture: (id: string) => WordPicture | undefined): Promise<Buffer>;
export function writeFileAtomically(target: string, data: Uint8Array, shouldContinue?: () => boolean): Promise<void>;
```

- [ ] **Step 1: Install the libraries**

Run: `npm.cmd install docx@9.15.4 --save-exact; npm.cmd install fflate@0.8.3 --save-dev --save-exact; npx.cmd tsc --noEmit; npx.cmd tsc -p tsconfig.electron.json`
Expected: both installs succeed, and both type-checks pass. `docx` brings its own `@types/node` 26. If that causes type conflicts, stop and report them instead of loosening `tsconfig`.

- [ ] **Step 2: Write the tests** in `tests/word-export.cjs`:

```js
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
```

The XML strings check that elements are there. If `docx` writes one of them slightly differently (for example extra attributes), adjust the string so it still tests the same element.

- [ ] **Step 3: Run the tests and see them fail**

Run: `npx.cmd tsc -p tsconfig.electron.json; if ($?) { node --test tests/word-export.cjs }`
Expected: FAIL with `Cannot find module '../dist-electron/main/word-export.js'`.

- [ ] **Step 4: Implement**
  - **`wordFileName`:**
    - replace `<>:"/\|?*` and control characters with spaces;
    - collapse whitespace and trim;
    - strip trailing dots and spaces;
    - cut to 100 characters and trim again;
    - fall back to «Artikkel»;
    - add `.docx`.
  - **`fitPicture`:** scale by `min(1, 600/width, 850/height)` and round.
  - **`wordPicture`:** JPEG, PNG and GIF are used as fetched. WebP is used only through `converted`, which must be a PNG or JPEG according to `pictureInfo`, with the same width and height. Anything else gives undefined.
  - **`buildWordDocument`,** with `docx`:
    - **Page and properties:** A4 page (11906 × 16838 twips) with 1440-twip margins; default run language `{ value: 'nb-NO' }`; document `title` set to `article.title`.
    - **Styles:** `HEADING_1` for the headline, `HEADING_2` for subheadings and `HEADING_3` for fact-box titles. The lead is in bold runs.
    - **Inline formatting:** marks become bold, italics and underline; code uses the font Consolas; `\n` becomes a break; links become an `ExternalHyperlink` with the style `Hyperlink`.
    - **Pictures:** an `ImageRun` sized with `fitPicture`, with `altText` set to `{name: id, description: alt, title: alt}`. Its caption, and a standalone caption, are italic at 9 pt (size 18).
    - **Fact box:** a one-cell table at full width, with 1 pt borders in colour 86967E and fill F3F5EF. It holds the label (bold), the title, paragraphs, list items and the source (italic).
    - **Lists:** one bullet config, plus one decimal config for each distinct start value. Each list restarts with its own `instance`.
    - **Left out:** untranslated items, fact boxes with nothing translated, and pictures for which `picture(id)` is undefined. A translated caption of a left-out picture stays.
    - **Responsiveness:** build in the main process. `Packer.toBuffer` is asynchronous, and the pictures websites show are well under 1 MB each, so this stays fast enough for the spec's "must not noticeably block". If the owner's test shows a freeze, move the build into a utility process.
  - **`writeFileAtomically`:**
    - write to `<target>.<random>.tmp` in the same folder;
    - if `shouldContinue?.() === false`, delete the temp file and throw `Error('Lagringen ble avbrutt.')`;
    - otherwise rename it over the target;
    - on any failure, delete the temp file and rethrow.

- [ ] **Step 5: Run the tests again**

Run: same as Step 3. Expected: PASS.

---

### Task 6: Export actions and the desktop API

**Files:**
- Create: `src/main/finished-export.ts`, `tests/finished-export.cjs`
- Modify: `src/shared/types.ts` (`DesktopAPI`), `src/preload/index.ts`, `src/main/index.ts` (an image-worker helper and the new handlers). These changes only add; the old copy path is removed in Task 8.

**Interfaces:**
- Consumes: `finishedArticle`, `finishedHTML`, `finishedText` (Task 3); `FinishedPictures` (Task 4); `wordFileName`, `wordPicture`, `buildWordDocument`, `writeFileAtomically` (Task 5).
- Produces:
```ts
// src/main/finished-export.ts
export interface FinishedExportDeps {
 pictures: FinishedPictures;
 writeClipboard: (data: { html: string; text: string }) => void;
 showSaveDialog: (defaultPath: string) => Promise<string | undefined>; // undefined = cancelled
 documentsFolder: string;
}
export interface FinishedExport {
 fetchPictures(session: unknown, pictures: unknown, report: (update: FinishedPictureUpdate) => void): void;
 close(session: unknown): void;
 copy(project: unknown, session: unknown): void;
 chooseWordFile(session: unknown, title: unknown): Promise<string | null>;
 saveWordFile(token: unknown, project: unknown, session: unknown, converted: unknown): Promise<{ path: string; omitted: number }>;
}
export function createFinishedExport(deps: FinishedExportDeps): FinishedExport;
// src/shared/types.ts — added to DesktopAPI
fetchFinishedPictures(session: string, pictures: { id: string; candidates: string[] }[]): Promise<void>;  // 'finished:pictures'
onFinishedPicture(listener: (update: FinishedPictureUpdate) => void): () => void;                       // event 'finished:picture'
closeFinishedPictures(session: string): Promise<void>;                                                  // 'finished:close'
copyFinishedArticle(project: Project, session: string): Promise<void>;                                 // 'finished:copy'
chooseWordFile(session: string, title: string): Promise<string | null>;                                // 'finished:choose-word'
saveWordFile(token: string, project: Project, session: string, converted: { id: string; data: Uint8Array }[]): Promise<{ path: string; omitted: number }>; // 'finished:save-word'
```

- [ ] **Step 1: Write the tests** in `tests/finished-export.cjs`:

```js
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
```

- [ ] **Step 2: Run the tests and see them fail**

Run: `npx.cmd tsc -p tsconfig.electron.json; if ($?) { node --test tests/finished-export.cjs }`
Expected: FAIL with `Cannot find module '../dist-electron/main/finished-export.js'`.

- [ ] **Step 3: Implement `createFinishedExport`**
  - **Input checks.** Anything else throws `Error('Ugyldig forespørsel.')`.
    - `session`: a string of 1–128 characters.
    - `pictures`: an array of at most 200 items `{id: string ≤ 128, candidates: 1–5 strings ≤ 4096}`.
    - `title`: a string of at most 1000 characters.
    - `token`: a string.
    - `converted`: an array of at most 200 items `{id: string, data: Uint8Array ≤ 50 MB}`.
    - `project` is checked by `finishedArticle`, through `normalizeProject`.
  - **`fetchPictures`** calls `pictures.start(session, pictures, report)`.
  - **`copy`:**
    - build the article;
    - if it is `empty`, throw `Error('Ingenting er oversatt ennå, så det er ingenting å kopiere.')`;
    - otherwise write `{html: finishedHTML(article, p => pictures.chosenURL(session, p)), text: finishedText(article)}`.
  - **`chooseWordFile`:**
    - the default path is `path.join(lastFolder, wordFileName(title))`;
    - `lastFolder` starts as `documentsFolder` and becomes the folder of each chosen file;
    - a cancel returns `null`;
    - a chosen name without `.docx` gets it added;
    - it returns `crypto.randomUUID()`, remembered together with the path and the session.
  - **`saveWordFile`:**
    - look up and consume the token **before any `await`**; an unknown token throws `Error('Velg hvor Word-filen skal lagres på nytt.')`;
    - wait for `pictures.done(session)`;
    - build with `wordPicture(pictures.picture(session, id), convertedById.get(id))`;
    - `omitted` counts the article's pictures for which that gives undefined;
    - write with `writeFileAtomically(path, data, () => pictures.isOpen(session))`;
    - return `{path, omitted}`.
  - **`close`** calls `pictures.close(session)` and forgets that session's tokens.

- [ ] **Step 4: Run the tests again**

Run: same as Step 2. Expected: PASS.

- [ ] **Step 5: Wire it into the app**
  - **`src/main/index.ts`:**
    - Move the utility-process call out of `article:image` into `runImageWorker(url: string): Promise<string>`. It keeps the same worker arguments `[url,'image']`, the 20-second deadline and the same messages. `article:image` keeps its one-at-a-time lock and calls the helper.
    - Create the export with `createFinishedExport(...)`:
      - `pictures`: `new FinishedPictures(runImageWorker)`;
      - `writeClipboard`: `data => clipboard.write(data)`. Look the method up at call time, because `tests/electron.cjs` replaces it;
      - `showSaveDialog`: calls `dialog.showSaveDialog(win, { title: 'Lagre som Word', defaultPath, filters: [{ name: 'Word-dokument', extensions: ['docx'] }] })` and returns `filePath` unless the dialog was cancelled;
      - `documentsFolder`: `app.getPath('documents')`.
    - Register `finished:pictures`, `finished:close`, `finished:copy`, `finished:choose-word` and `finished:save-word`. Each starts with `trusted(event)`.
    - Picture updates go out through `win.webContents.send('finished:picture', update)`, unless the window has been destroyed.
  - **`src/preload/index.ts`:** add the six methods. `onFinishedPicture` follows the `onUpdateState` pattern.

- [ ] **Step 6: Type-check**

Run: `npx.cmd tsc --noEmit; npx.cmd tsc -p tsconfig.electron.json`
Expected: no errors.

---

### Task 7: The «Ferdig artikkel» popup

**Files:**
- Create: `src/renderer/FinishedArticlePreview.tsx`, `tests/fixtures/harness/finished-article.html`, `tests/fixtures/harness/finished-article.tsx`, `tests/finished-article-ui.cjs`
- Modify: `src/renderer/ExtractionPreview.tsx` (export `Text`), `src/renderer/style.css`

**Interfaces:**
- Consumes: `finishedArticle` and its types (Task 3); `FinishedPictureUpdate` (Task 4); the `DesktopAPI` methods (Task 6); `errorText` (`src/shared/error-text.ts`); `Text` from `ExtractionPreview.tsx`.
- Produces:
```ts
export function FinishedArticlePreview({ project, onClose }: { project: Project; onClose: () => void }): JSX.Element;
export function pictureSizeText(update: FinishedPictureUpdate | undefined): string;
export function webpToPNG(dataUrl: string): Promise<Uint8Array>;
```

The texts below are fixed here, and the test asserts them:

- **Structure:**
  - `.overlay` holds `section.extraction-preview.finished-preview`, with `role="dialog"`, `aria-modal="true"` and `aria-label="Ferdig artikkel"`.
  - The section holds a `.preview-toolbar` header with «Ferdig artikkel», a `.preview-scroll` area containing `article.newspaper`, and the footer `.preview-toolbar.finished-footer`.
  - The footer holds `button[data-help=finished-close]` «Lukk», `p.finished-status[role=status]`, and `.actions` with `button[data-help=finished-save-word]` «Lagre som Word» and `button.new[data-help=finished-copy]` «Kopier».
- **The notice at the top of the article** uses `p.preview-warning`:
  - when n > 0: `${n} tekstfelt er ikke oversatt og blir ikke med.`
  - when `empty`: «Ingenting er oversatt ennå, så det er ingenting å kopiere.», and both action buttons are disabled.
- **Untranslated marker:** `p.untranslated-marker` reading «Ikke oversatt – blir ikke med», followed by a `span` with the English text. Text longer than 80 characters is cut to 80, plus «…».
- **Pictures:**
  - `figure.preview-image` with `<img src={dataUrl} alt={alt}>` once the picture is `ready` or `fallback`; otherwise the placeholder `div` with the alt text.
  - Then `p.picture-size` with `pictureSizeText(update)`:
    - no update, or `fetching`: «Henter bildet …»
    - `ready`: `${w} × ${h} px · ${size}`, where the size is `${Math.round(bytes/1024)} KB` below 1 MiB, and otherwise `${(bytes/1048576).toFixed(1).replace('.', ',')} MB`
    - `fallback`: `Nettstedets versjon kunne ikke hentes – bruker den lagrede: ${w} × ${h} px`
    - `failed`: «Bildet kunne ikke hentes og blir ikke med.»
  - Then the caption, in `p.photo-caption`.
- **Other blocks** look as in `ExtractionPreview`:
  - `h1` for the headline, `p.standfirst` for the lead, `h2` for subheadings, `p` for paragraphs, `p.photo-caption` for a standalone caption;
  - fact boxes in `section.preview-factbox[aria-label=Faktaboks]`, with `.fact-label`, `h2.fact-title`, `.fact-list-item` prefixed «• » or «N. », and `.fact-source`.
- **Lifecycle:**
  - When the popup opens, it creates a `crypto.randomUUID()` session and subscribes with `onFinishedPicture?.`, keeping only updates for that session.
  - It calls `fetchFinishedPictures?.(session, pictures)` with every picture's `{id, candidates}`. With no pictures, it doesn't call it.
  - When the popup closes, it unsubscribes and calls `closeFinishedPictures?.(session)`.
- **Closing:** Esc (a `keydown` listener on `window` in the bubbling phase, so help mode's capture handler wins) and «Lukk» call `onClose`. Results that arrive after closing are ignored.
- **Kopier:** calls `copyFinishedArticle(project, session)`. The status then reads «Kopiert til utklippstavlen.» On an error, the status shows `errorText(error)` with the class `finished-error`.
- **Lagre som Word:**
  1. Call `chooseWordFile(session, article.title)`. A `null` ends quietly.
  2. Disable both action buttons. Show `Henter bilder: ${done} av ${total} …` until every picture is `ready`, `fallback` or `failed`.
  3. Convert each WebP picture with `webpToPNG(dataUrl)`, and show «Lagrer Word-filen …».
  4. Call `saveWordFile(token, project, session, converted)`. The status then reads `Lagret: ${path}`, followed by ` 1 bilde kom ikke med.` or ` ${n} bilder kom ikke med.` when `omitted > 0`.
- **`webpToPNG`:** load the data URL into a `new Image()` and wait for `decode()`; draw it on a canvas of the natural size; use `toBlob('image/png')`; return the bytes.
- **CSS:**
  - `.finished-footer` gets `border-top` and no `border-bottom`; the rest of its look comes from `.preview-toolbar`.
  - `.finished-status{flex:1;margin:0;min-width:0}`.
  - `.untranslated-marker` gets a dashed border and muted text, and `.picture-size` small, muted, centred text.
  - Add both classes to the dark theme's muted list.

- [ ] **Step 1: Write the harness and the test**
  - **`finished-article.html`:** copy `deepl-guide.html`, loading `./finished-article.tsx`.
  - **`finished-article.tsx`:**
    - Import `src/renderer/style.css`. Mount `FinishedArticlePreview` in a host that logs `['close']` and then renders «Lukket».
    - **Project fixture:**
      - headline «Norsk tittel» and a lead;
      - picture `p1` (`src` `https://example.com/saved.jpg`, `shown` `https://example.com/shown.jpg`) with the translated caption «Foto: NTB»;
      - pictures `p2`, `p3` (a `.webp` address) and `p4`;
      - a paragraph with a link;
      - the untranslated paragraph `An untranslated paragraph about the coast`;
      - 20 translated filler paragraphs;
      - a fact box with label «Fakta», title «Tall», and ordered list items with ordinal 3 (translated) and 4 (untranslated).
    - With `?empty=1`, it loads a headline and a paragraph, neither translated.
    - **`window.desktop` mock:** every call is logged to `window.log`, and the picture listener is kept as `window.emit`.
      - `fetchFinishedPictures` → `['fetch', session, pictures]`
      - the listener's unsubscribe → `['unsubscribe']`
      - `closeFinishedPictures` → `['close-pictures', session]`
      - `copyFinishedArticle` → `['copy', project.id, session]`
      - `chooseWordFile` → logs `['choose', session, title]` and returns `'token-1'`
      - `saveWordFile` → logs `['save', token, project.id, session, converted.map(c=>[c.id, Array.from(c.data.slice(0,8))])]` and returns `{path:'C:\\Users\\x\\Documents\\Norsk tittel.docx', omitted:1}`
  - **`tests/finished-article-ui.cjs`:** start Vite and headless Chromium the same way as `tests/deepl-guide.cjs`, open the harness page at 1200 × 800, and assert, in this order:

```js
const dialog=page.getByRole('dialog',{name:'Ferdig artikkel'});
await dialog.getByText('2 tekstfelt er ikke oversatt og blir ikke med.').waitFor();
await dialog.getByText('Ikke oversatt – blir ikke med').first().waitFor();
const fetchCall=await page.evaluate(()=>window.log.find(l=>l[0]==='fetch'));const session=fetchCall[1];
assert.deepEqual(fetchCall[2].map(p=>p.id),['p1','p2','p3','p4']);
assert.deepEqual(fetchCall[2][0].candidates,['https://example.com/shown.jpg','https://example.com/saved.jpg']);
assert.equal(await dialog.locator('.picture-size').first().innerText(),'Henter bildet …');
// window.emit: p1 ready (1200×800, bytes 513024), p2 fallback (1200×800), p4 failed; dataUrl = a 1×1 PNG data URL
// the size lines read, in order: '1200 × 800 px · 501 KB', 'Nettstedets versjon kunne ikke hentes – bruker den lagrede: 1200 × 800 px', 'Henter bildet …', 'Bildet kunne ikke hentes og blir ikke med.'
// scroll .preview-scroll to the bottom; the «Kopier» button lies inside the viewport, and document.elementFromPoint at its centre is the button
// click «Kopier»: the log has ['copy','<project id>',session], and the status reads 'Kopiert til utklippstavlen.'
// click «Lagre som Word»: the log has ['choose',session,'Norsk tittel'], and the status reads 'Henter bilder: 3 av 4 …'
// window.emit: p3 ready with mime 'image/webp', 1×1, dataUrl 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA'
// the status reads 'Lagret: C:\\Users\\x\\Documents\\Norsk tittel.docx 1 bilde kom ikke med.'; the save entry is ['save','token-1','<project id>',session,[['p3',[137,80,78,71,13,10,26,10]]]]; the dialog is still open
// press Escape: the log has ['close-pictures',session] and ['close']
// open ?empty=1: 'Ingenting er oversatt ennå, så det er ingenting å kopiere.' appears, and «Kopier» and «Lagre som Word» are disabled
```

- [ ] **Step 2: Run the test and see it fail**

Run: `node --test tests/finished-article-ui.cjs`
Expected: FAIL. Vite can't resolve `../../../src/renderer/FinishedArticlePreview`.

- [ ] **Step 3: Implement `FinishedArticlePreview.tsx`,** export `Text` from `ExtractionPreview.tsx`, and add the CSS.

- [ ] **Step 4: Run the test and the type-check**

Run: `node --test tests/finished-article-ui.cjs; npx.cmd tsc --noEmit`
Expected: PASS, and no type errors.

---

### Task 8: Put the popup in the app and remove the old copy

**Files:**
- Modify:
  - `src/renderer/main.tsx`: the `<nav>` button (line 254), `copyBokmal` (lines 85–90), a new state, and rendering the popup.
  - `src/renderer/help/help-texts.ts`.
  - `src/shared/types.ts` and `src/preload/index.ts`: remove `copyFormattedBokmal`.
  - `src/main/index.ts`: remove the `article:copy-formatted-bokmal` handler.
  - `README.md`.
- Test: `tests/editor-ui.cjs`, `tests/norwegian-ui.cjs`, `tests/electron.cjs` (lines 264–268)

**Interfaces:**
- Consumes: `FinishedArticlePreview` (Task 7).

- [ ] **Step 1: Write and update the tests**
  - **`tests/editor-ui.cjs`:** add a test with the same Vite and Chromium setup as the first test there. The saved project has a translated headline «Norsk tittel» and paragraph, the mock counts `save` calls in `window.saveCount`, and the article is opened from the library:

```js
await page.getByRole('button',{name:'Ferdig artikkel'}).click();
const dialog=page.getByRole('dialog',{name:'Ferdig artikkel'});await dialog.getByRole('heading',{name:'Norsk tittel'}).waitFor();
await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
assert.equal(await page.locator('[data-help="save-status"]').innerText(),'✓ Alle endringer er lagret');
assert.equal(await page.evaluate(()=>window.saveCount),0);
```

  - **`tests/norwegian-ui.cjs`:** after the `main (URL open)` check, open the popup, check it, and close it:

```js
await page.getByRole('button',{name:'Ferdig artikkel'}).click();await page.getByRole('dialog',{name:'Ferdig artikkel'}).waitFor();await check('ferdig artikkel');await page.locator('[data-help="finished-close"]').click();
```

  - **`tests/electron.cjs`:** replace the click on «Kopier formatert bokmål» and the wait for its message (lines 264–265) with the steps below. Keep the existing assertions on the copied text, then close the popup with `await finished.getByRole('button', { name: 'Lukk' }).click();` before the sidebar steps.

```js
await page.getByRole('button', { name: 'Ferdig artikkel' }).click();
const finished = page.getByRole('dialog', { name: 'Ferdig artikkel' });
await finished.getByRole('button', { name: 'Kopier', exact: true }).click();
await finished.getByText('Kopiert til utklippstavlen.').waitFor();
```

- [ ] **Step 2: Run the browser tests and see them fail**

Run: `node --test tests/editor-ui.cjs tests/norwegian-ui.cjs`
Expected: FAIL. There is no «Ferdig artikkel» button.

- [ ] **Step 3: Implement**
  - **`main.tsx`:**
    - add `const [finishedOpen, setFinishedOpen] = useState(false)`;
    - replace the copy button with `<button data-help="finished-article" disabled={translating||loading||saving} onClick={()=>setFinishedOpen(true)}>Ferdig artikkel</button>`, keeping it inside `<nav>`, which the DeepL panel hides;
    - render `{finishedOpen && <FinishedArticlePreview project={session.current.project} onClose={()=>setFinishedOpen(false)}/>}` next to the other dialogs;
    - delete `copyBokmal`.
  - **Remove the old path:** `copyFormattedBokmal` from `DesktopAPI` and the preload, and the `article:copy-formatted-bokmal` handler with its now-unused imports from `index.ts`.
  - **`help-texts.ts`:** replace `'copy-bokmal'` with these entries:
```ts
'finished-article': { title: 'Ferdig artikkel', body: 'Viser den norske artikkelen slik den blir når du kopierer den eller lagrer den som Word-fil, med bildene fra nettsiden. Artikkelen din blir ikke endret.' },
'finished-close': { title: 'Lukk', body: 'Lukker forhåndsvisningen. Holder en Word-fil på å lagres, avbrytes lagringen.' },
'finished-save-word': { title: 'Lagre som Word', body: 'Lagrer den ferdige artikkelen som et Word-dokument (.docx) med bildene inni. Du velger selv hvor filen skal ligge.' },
'finished-copy': { title: 'Kopier', body: 'Kopierer den ferdige artikkelen med titler, fet skrift, lenker og bilder til utklippstavlen, klar til å limes inn der du vil.' },
```
  - **`README.md`:** after the AI Chat paragraph, add: "**Ferdig artikkel** opens a preview of the finished Norwegian article with the pictures as the website shows them. **Kopier** puts it on the clipboard with formatting and picture links; **Lagre som Word** saves a .docx with the pictures inside. Untranslated text is marked and left out. Nothing is saved to the library."

- [ ] **Step 4: Run the tests and both type-checks**

Run: `npx.cmd tsc --noEmit; npx.cmd tsc -p tsconfig.electron.json; node --test tests/editor-ui.cjs tests/norwegian-ui.cjs tests/help-mode.cjs`
Expected: PASS. `tests/electron.cjs` runs in Task 9.

---

### Task 9: Full check, the owner's test and the commits

- [ ] **Step 1: Ask the owner before running the full suite:** «Kan jeg kjøre hele testpakken nå? Den åpner Solside-vinduer i noen minutter.» Wait for a yes.
- [ ] **Step 2: Run** `npm.cmd test`. Expected: the type-check, build and every `tests/*.cjs` pass, with 0 failures.
- [ ] **Step 3: Start the dev app:** run `npm.cmd run build`, then `npm.cmd start` in the background. Expected: Solside Developer Edition opens.
- [ ] **Step 4: Tell the owner what changed and what to try** (the spec's manual test):
  1. Import the Epoch Times article again and translate it.
  2. Open «Ferdig artikkel».
  3. Click «Kopier» and paste into Word.
  4. Click «Lagre som Word» and open the file.
  5. Right-click the photo on the website and save it. Check that the photo in the Word file has the same pixel size.
- [ ] **Step 5: Wait** for the owner's approval or adjustments. Adjustments go back through the task they belong to.
- [ ] **Step 6: Propose the commits one at a time,** and commit each only after the owner explicitly approves it. Don't push without separate approval.
  1. `docs: Design and plan for the finished-article preview`: the spec and this plan.
  2. `Clear error message when a download is too large`: `network.ts` and `tests/network.cjs`.
  3. `Preview the finished article, then copy it or save it as Word`, with the body: "«Ferdig artikkel» replaces «Kopier formatert bokmål». It shows the Norwegian article with the pictures as the website shows them, marks untranslated text, and offers Kopier and Lagre som Word (a .docx with the pictures inside)." This commit holds everything else, including `package.json` and `package-lock.json`.
