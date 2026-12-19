import type { Project } from './types';
import { isSourceLanguage } from './source-language';
/** Title of a new, unnamed article. Older projects may still carry the English 'Untitled article'. */
export const UNTITLED_TITLE = 'Artikkel uten tittel';
export const isUntitled = (title: string) => title === UNTITLED_TITLE || title === 'Untitled article';
export const displayTitle = (title: string) => !title || isUntitled(title) ? UNTITLED_TITLE : title;
export type Inline = { text: string; marks?: ('bold' | 'italic' | 'underline' | 'code')[]; href?: string };
/** `image.shown` is the version the website shows (what right-click → Save image gives), when it differs from `src`. */
export type BlockContent = { text: Inline[]; image?: { src: string; alt: string; shown?: string }; caption?: Inline[] };
export interface ContentBlock { children?: ContentBlock[]; factRole?: 'label' | 'title' | 'source' | 'list-item'; listStyle?: 'ordered' | 'unordered'; ordinal?: number; id: string; kind: 'factbox' | 'headline' | 'lead' | 'introduction' | 'paragraph' | 'subheading' | 'image' | 'caption'; original: BlockContent; translation: BlockContent }
export function flattenBlocks(blocks:ContentBlock[]):ContentBlock[] { return blocks.flatMap(b=>b.kind==='factbox'?flattenBlocks(b.children??[]):[b]); }
export function allBlocks(blocks:ContentBlock[]):ContentBlock[] {return blocks.flatMap(b=>[b,...allBlocks(b.children??[])]);}
const plain = (spans: Inline[]) => spans.map(span => span.text).join('');
const blank = (text: string) => !text.trim();
// Until a title is written, the title holds the untitled placeholder.
const blankTitle = (title: string) => blank(title) || isUntitled(title.trim());
/** A new article that has never been saved and has no text yet, so nothing is lost by replacing or closing it.
 * The web address and the source language are not text. */
export function isBlankDraft(project: Project): boolean {
 if (project.updatedAt || !blankTitle(project.title)) return false;
 // The blocks as the editor shows them, with the text of the paragraph list.
 return allBlocks(normalizeProject(project).blocks!).every(block => block.kind !== 'image' && blank(plain(block.translation.text)) &&
  (block.kind === 'headline' ? blankTitle(plain(block.original.text)) : blank(plain(block.original.text))));
}
export function normalizeProject(input: Project): Project {
 if (!input || typeof input.id !== 'string' || typeof input.title !== 'string' || typeof input.url !== 'string' || !Array.isArray(input.paragraphs)) throw new Error('Invalid project');
 if (input.schemaVersion !== undefined && input.schemaVersion !== 2 && input.schemaVersion !== 3 && input.schemaVersion !== 4) throw new Error('Unsupported project version');
 if (input.sourceLanguage !== undefined && !isSourceLanguage(input.sourceLanguage)) throw new Error('Invalid source language');
 const ids = new Set<string>();
 for (const p of input.paragraphs) { if (typeof p.id !== 'string' || ids.has(p.id) || typeof p.original !== 'string' || typeof p.translation !== 'string') throw new Error('Invalid paragraph'); ids.add(p.id); }
 const result = structuredClone(input);
 result.schemaVersion = 4;
 result.blocks ??= result.paragraphs.map(p => ({ id: p.id, kind: 'paragraph', original: { text: [{text:p.original}] }, translation: { text: [{text:p.translation}] } }));
 const blockIds = new Set<string>();
 for (const b of allBlocks(result.blocks)) {
  if (!b.id || blockIds.has(b.id) || !['factbox','headline','lead','introduction','paragraph','subheading','image','caption'].includes(b.kind)) throw new Error('Invalid block');
  blockIds.add(b.id);
  if(b.kind==='factbox'&&(!Array.isArray(b.children)||!b.children.length))throw Error('Invalid fact box');
  if(b.children&&b.kind!=='factbox')throw Error('Unexpected block children');
  if(b.factRole&&!['label','title','source','list-item'].includes(b.factRole))throw Error('Invalid fact role');
  for (const c of [b.original,b.translation]) {
   if (!c || !Array.isArray(c.text)) throw new Error('Invalid block content');
   for (const span of [...c.text,...(c.caption ?? [])]) if (typeof span.text !== 'string' || (span.href !== undefined && typeof span.href !== 'string') || (span.marks && span.marks.some(m => !['bold','italic','underline','code'].includes(m)))) throw new Error('Invalid inline content');
   if (c.image && (typeof c.image.src !== 'string' || typeof c.image.alt !== 'string' || (c.image.shown !== undefined && typeof c.image.shown !== 'string'))) throw new Error('Invalid image');
  }
 }
 // The Phase 1 text editor is a compatibility projection. Preserve formatting
 // until a text field is actually changed; preserve all other structured blocks.
 for (const p of result.paragraphs) {
  let b = flattenBlocks(result.blocks).find(b => b.id === p.id);
  if (!b) { b = {id:p.id,kind:'paragraph',original:{text:[]},translation:{text:[]}}; result.blocks.push(b); }
  for (const side of ['original','translation'] as const) if (b[side].text.map(s => s.text).join('') !== p[side]) b[side].text = [{text:p[side]}];
 }
 return result;
}
export class EditorSession {
 project: Project; dirty = false; revision = 0; generation = 0; saving = false;
 constructor(project: Project) { this.project = project; }
 private past: {project: Project; version: number}[] = [];
 private future: typeof this.past = [];
 private version = 0;
 private savedVersion = 0;
 private group?: string;
 private lastEdit = 0;
 get canUndo() { return this.past.length > 0; }
 get canRedo() { return this.future.length > 0; }
 edit(project: Project, dirty = true, group?: string) {
  const now = Date.now();
  if (!group || group !== this.group || now - this.lastEdit > 500) {
   this.past.push({project: this.project, version: this.version});
   if (this.past.length > 100) this.past.shift();
  }
  this.group = group;
  this.lastEdit = now;
  this.future = [];
  this.project = project;
  this.version = ++this.revision;
  if (!dirty) this.savedVersion = this.version;
  this.dirty = dirty;
 }
 restore(direction: 'undo' | 'redo') {
  const undo = direction === 'undo';
  const entry = (undo ? this.past : this.future).pop();
  if (!entry) return false;
  (undo ? this.future : this.past).push({project: this.project, version: this.version});
  this.project = {...entry.project, updatedAt: this.project.updatedAt};
  this.version = entry.version;
  this.dirty = this.version !== this.savedVersion;
  this.group = undefined;
  this.revision++;
  return true;
 }
 private resetHistory() {
  this.past = [];
  this.future = [];
  this.group = undefined;
 }
 /** Unsaved changes worth a question before they are thrown away. A blank new article has none. */
 hasUnsavedWork() { return this.dirty && !isBlankDraft(this.project); }
 open(project: Project, discard: () => boolean): boolean {
  if (this.hasUnsavedWork() && !discard()) return false;
  this.resetHistory();
  this.version = this.savedVersion = this.revision;
  this.project = project; this.dirty = false; this.generation++; return true;
 }
 needsCloseWarning() { return this.hasUnsavedWork() || this.saving; }
 acceptExtraction(article: import('./future-services').ExtractedArticle, id: string, discard: () => boolean) {
  // A page that does not say which language it is in keeps the language chosen for the open article.
  const sourceLanguage = article.language ?? this.project.sourceLanguage;
  const next: Project = {id,title:article.title,url:article.url,schemaVersion:4,updatedAt:'',...(sourceLanguage ? {sourceLanguage} : {}),blocks:structuredClone(article.blocks),paragraphs:flattenBlocks(article.blocks).filter(b=>b.kind!=='image').map(b=>({id:b.id,original:b.original.text.map(s=>s.text).join(''),translation:''}))};
  if (!this.open(next,discard)) return false;
  this.dirty = true; this.version = ++this.revision; return true;
 }
 async save(write: (p: Project) => Promise<Project>, copyId?: string, title = this.project.title) {
  if (this.saving) throw new Error('Lagring pågår allerede.');
  this.saving = true;
  this.group = undefined;
  const version = this.version;
  const revision = this.revision, generation = this.generation;
  const snapshot = structuredClone({...this.project, id:copyId ?? this.project.id, title});
  try {
   const saved = await write(snapshot);
   if (this.generation !== generation) return saved;
   this.savedVersion = version;
   if (copyId) this.resetHistory();
   if (this.revision === revision) { this.project = saved; this.dirty = false; }
   else if (copyId) this.project = {...this.project, id:copyId, title, updatedAt:saved.updatedAt};
   // The article is saved now, even if the newest changes are not.
   else this.project = {...this.project, updatedAt:saved.updatedAt};
   this.dirty = this.version !== version;
   return saved;
  } finally { this.saving = false; }
 }
}
