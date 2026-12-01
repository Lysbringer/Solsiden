// The finished Norwegian article, built once from the editor's project. The
// «Ferdig artikkel» preview, the copied HTML/text and the Word file all come
// from this model, so what the preview shows is what leaves the app.
import type { ContentBlock, Inline } from './project';
import { flattenBlocks, isUntitled } from './project';
import { editorProject } from './rich-text';
import { safeURL } from './safe-url';
import type { Project } from './types';

export type FinishedText = { id: string; text: Inline[] };
export type FinishedList = { type: 'list'; style: 'ordered' | 'unordered'; start: number; items: FinishedText[] };
export type FinishedUntranslated = { type: 'untranslated'; id: string; english: string };
export type FinishedPicture = { type: 'picture'; id: string; candidates: string[]; alt: string; caption?: FinishedText };
export type FinishedFactItem = { type: 'label' | 'title' | 'paragraph' | 'source'; id: string; text: Inline[] } | FinishedList | FinishedUntranslated;
export type FinishedItem = { type: 'headline' | 'lead' | 'subheading' | 'paragraph' | 'caption'; id: string; text: Inline[] } | FinishedPicture | { type: 'factbox'; id: string; items: FinishedFactItem[] } | FinishedUntranslated;
export interface FinishedArticle { items: FinishedItem[]; untranslated: number; title: string; empty: boolean }
/** Display width of a copied picture, so it fits a normal page when pasted. The file itself is unchanged. */
export const PICTURE_DISPLAY_WIDTH = 600;

const plain = (spans: Inline[]) => spans.map(span => span.text).join('');
const isTranslated = (block: ContentBlock) => plain(block.translation.text).trim() !== '';

/** The website's version first, then the saved address; only public http(s) addresses, no duplicates. */
export function pictureCandidates(image: { src: string; shown?: string }): string[] {
 const candidates: string[] = [];
 for (const raw of [image.shown, image.src]) {
  const url = raw ? safeURL(raw, raw) : undefined;
  if (url && !candidates.includes(url)) candidates.push(url);
 }
 return candidates;
}

function factItems(children: ContentBlock[], untranslated: (block: ContentBlock) => FinishedUntranslated | undefined): FinishedFactItem[] {
 const items: FinishedFactItem[] = [];
 let list: FinishedList | undefined;
 for (const child of children) {
  if (child.kind === 'image') continue;
  if (!isTranslated(child)) { list = undefined; const marker = untranslated(child); if (marker) items.push(marker); continue; }
  if (child.factRole === 'list-item') {
   const style = child.listStyle ?? 'unordered';
   if (!list || list.style !== style) { list = { type: 'list', style, start: Number.isSafeInteger(child.ordinal) ? child.ordinal! : 1, items: [] }; items.push(list); }
   list.items.push({ id: child.id, text: child.translation.text });
   continue;
  }
  list = undefined;
  const type = child.factRole === 'label' || child.factRole === 'title' || child.factRole === 'source' ? child.factRole : 'paragraph';
  items.push({ type, id: child.id, text: child.translation.text });
 }
 return items;
}

export function finishedArticle(project: Project): FinishedArticle {
 const blocks = editorProject(project).blocks!;
 let untranslatedCount = 0;
 // Same rule as the translate buttons: a block with no English text, or the
 // untitled placeholder headline, has nothing to translate and is not marked.
 const untranslated = (block: ContentBlock): FinishedUntranslated | undefined => {
  if (!plain(block.original.text).trim() || (block.id === project.id + ':headline' && isUntitled(project.title))) return undefined;
  untranslatedCount++;
  return { type: 'untranslated', id: block.id, english: plain(block.original.text) };
 };
 const items: FinishedItem[] = [];
 for (let i = 0; i < blocks.length; i++) {
  const block = blocks[i];
  if (block.kind === 'image') {
   if (!block.original.image) continue;
   const picture: FinishedPicture = { type: 'picture', id: block.id, candidates: pictureCandidates(block.original.image), alt: '' };
   const next = blocks[i + 1];
   if (next?.kind === 'caption' && isTranslated(next)) {
    picture.caption = { id: next.id, text: next.translation.text };
    picture.alt = plain(next.translation.text).trim();
    i++;
   }
   items.push(picture);
  } else if (block.kind === 'factbox') items.push({ type: 'factbox', id: block.id, items: factItems(block.children ?? [], untranslated) });
  else if (!isTranslated(block)) { const marker = untranslated(block); if (marker) items.push(marker); }
  else items.push({ type: block.kind === 'introduction' ? 'paragraph' : block.kind, id: block.id, text: block.translation.text });
 }
 const headline = blocks.find(block => block.kind === 'headline');
 return {
  items,
  untranslated: untranslatedCount,
  title: headline && isTranslated(headline) ? plain(headline.translation.text).trim() : project.title,
  empty: !flattenBlocks(blocks).some(block => block.kind !== 'image' && isTranslated(block)),
 };
}

const tags = { bold: 'strong', italic: 'em', underline: 'u', code: 'code' } as const;
const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (value: string) => value.replace(/[&<>"]/g, char => entities[char]);
function spansHTML(spans: Inline[]) {
 return spans.map(span => {
  let html = escape(span.text).replace(/\r?\n/g, '<br>');
  for (const mark of span.marks ?? []) html = '<' + tags[mark] + '>' + html + '</' + tags[mark] + '>';
  if (span.href && /^https?:\/\//i.test(span.href)) html = '<a href="' + escape(span.href) + '">' + html + '</a>';
  return html;
 }).join('');
}
const captionHTML = (spans: Inline[]) => '<figure><figcaption>' + spansHTML(spans) + '</figcaption></figure>';
function listHTML(list: FinishedList) {
 const tag = list.style === 'ordered' ? 'ol' : 'ul';
 const start = tag === 'ol' && list.start !== 1 ? ' start="' + list.start + '"' : '';
 return '<' + tag + start + '>' + list.items.map(item => '<li>' + spansHTML(item.text) + '</li>').join('') + '</' + tag + '>';
}
function factHTML(item: FinishedFactItem): string {
 switch (item.type) {
  case 'label': return '<p><strong>' + spansHTML(item.text) + '</strong></p>';
  case 'title': return '<h2>' + spansHTML(item.text) + '</h2>';
  case 'paragraph': case 'source': return '<p>' + spansHTML(item.text) + '</p>';
  case 'list': return listHTML(item);
  case 'untranslated': return '';
 }
}

export function finishedHTML(article: FinishedArticle, pictureURL: (picture: FinishedPicture) => string | undefined): string {
 const part = (item: FinishedItem): string => {
  switch (item.type) {
   case 'headline': return '<h1>' + spansHTML(item.text) + '</h1>';
   case 'lead': return '<p><strong>' + spansHTML(item.text) + '</strong></p>';
   case 'subheading': return '<h2>' + spansHTML(item.text) + '</h2>';
   case 'paragraph': return '<p>' + spansHTML(item.text) + '</p>';
   case 'caption': return captionHTML(item.text);
   case 'picture': {
    const url = pictureURL(item);
    if (!url) return item.caption ? captionHTML(item.caption.text) : '';
    const caption = item.caption ? '<figcaption>' + spansHTML(item.caption.text) + '</figcaption>' : '';
    return '<figure><img src="' + escape(url) + '" alt="' + escape(item.alt) + '" width="' + PICTURE_DISPLAY_WIDTH + '">' + caption + '</figure>';
   }
   case 'factbox': { const inner = item.items.map(factHTML).join(''); return inner ? '<aside>' + inner + '</aside>' : ''; }
   case 'untranslated': return '';
  }
 };
 return '<article lang="nb">' + article.items.map(part).join('') + '</article>';
}

export function finishedText(article: FinishedArticle): string {
 const listText = (list: FinishedList) => list.items.map((item, i) => (list.style === 'ordered' ? (list.start + i) + '. ' : '• ') + plain(item.text)).join('\n');
 const factText = (item: FinishedFactItem) => item.type === 'untranslated' ? '' : item.type === 'list' ? listText(item) : plain(item.text);
 return article.items.map(item => {
  switch (item.type) {
   case 'untranslated': return '';
   case 'picture': return item.caption ? plain(item.caption.text) : '';
   case 'factbox': return item.items.map(factText).filter(Boolean).join('\n');
   default: return plain(item.text);
  }
 }).filter(Boolean).join('\n\n');
}
