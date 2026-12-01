// «Lagre som Word»: the finished article as a .docx, built from the shared
// export model, with the fetched pictures embedded unchanged.
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, ImageRun, LevelFormat, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType, type ParagraphChild } from 'docx';
import type { FinishedArticle, FinishedFactItem, FinishedList, FinishedPicture } from '../shared/finished-article';
import type { Inline } from '../shared/project';
import { pictureInfo } from './picture-size';

export interface WordPicture { data: Uint8Array; type: 'jpg' | 'png' | 'gif'; width: number; height: number }

export function wordFileName(title: string): string {
 const clean = (value: string) => value.replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
 const name = clean(clean(title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')).slice(0, 100));
 return (name || 'Artikkel') + '.docx';
}

/** Display size within the text area of an A4 page; the embedded file keeps its own size. */
export function fitPicture(width: number, height: number): { width: number; height: number } {
 const scale = Math.min(1, 600 / width, 850 / height);
 return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

const WORD_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif' } as const;
/** Word gets JPEG, PNG or GIF. A WebP picture is used only as a PNG/JPEG conversion of the same size, made in the sandboxed window. */
export function wordPicture(fetched: { mime: string; data: Uint8Array; width: number; height: number } | undefined, converted?: Uint8Array): WordPicture | undefined {
 if (!fetched) return undefined;
 const type = WORD_TYPES[fetched.mime as keyof typeof WORD_TYPES];
 if (type) return { data: fetched.data, type, width: fetched.width, height: fetched.height };
 if (fetched.mime !== 'image/webp' || !converted) return undefined;
 const info = pictureInfo(converted);
 if (!info || (info.mime !== 'image/png' && info.mime !== 'image/jpeg') || info.width !== fetched.width || info.height !== fetched.height) return undefined;
 return { data: converted, type: info.mime === 'image/png' ? 'png' : 'jpg', width: info.width, height: info.height };
}

type RunLook = { bold?: boolean; italics?: boolean; size?: number };
const CAPTION: RunLook = { italics: true, size: 18 };
function runs(spans: Inline[], look: RunLook = {}): ParagraphChild[] {
 return spans.flatMap((span): ParagraphChild[] => {
  const marks = span.marks ?? [];
  const link = span.href && /^https?:\/\//i.test(span.href) ? span.href : undefined;
  const textRuns = span.text.split(/\r?\n/).map((text, i) => new TextRun({
   text, break: i > 0 ? 1 : undefined, size: look.size,
   bold: look.bold || marks.includes('bold') || undefined,
   italics: look.italics || marks.includes('italic') || undefined,
   underline: marks.includes('underline') ? {} : undefined,
   font: marks.includes('code') ? 'Consolas' : undefined,
   style: link ? 'Hyperlink' : undefined,
  }));
  return link ? [new ExternalHyperlink({ link, children: textRuns })] : textRuns;
 });
}

class ListNumbering {
 configs = new Map<string, { reference: string; levels: { level: number; format: (typeof LevelFormat)[keyof typeof LevelFormat]; text: string; start: number; alignment: (typeof AlignmentType)[keyof typeof AlignmentType]; style: { paragraph: { indent: { left: number; hanging: number } } } }[] }>();
 private instance = 0;
 paragraphs(list: FinishedList): Paragraph[] {
  const ordered = list.style === 'ordered';
  const reference = ordered ? 'finished-numbers-' + list.start : 'finished-bullets';
  if (!this.configs.has(reference)) this.configs.set(reference, { reference, levels: [{ level: 0, format: ordered ? LevelFormat.DECIMAL : LevelFormat.BULLET, text: ordered ? '%1.' : '•', start: ordered ? list.start : 1, alignment: AlignmentType.START, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] });
  const instance = ++this.instance;
  return list.items.map(item => new Paragraph({ numbering: { reference, level: 0, instance }, children: runs(item.text) }));
 }
}

function pictureParagraphs(item: FinishedPicture, picture: WordPicture | undefined): Paragraph[] {
 const paragraphs: Paragraph[] = [];
 if (picture) paragraphs.push(new Paragraph({ children: [new ImageRun({ type: picture.type, data: picture.data, transformation: fitPicture(picture.width, picture.height), altText: { name: item.id, description: item.alt, title: item.alt } })] }));
 if (item.caption) paragraphs.push(new Paragraph({ children: runs(item.caption.text, CAPTION) }));
 return paragraphs;
}

const BORDER = { style: BorderStyle.SINGLE, size: 8, color: '86967E' };
function factBox(items: FinishedFactItem[], lists: ListNumbering): Table | undefined {
 const children: Paragraph[] = [];
 for (const item of items) {
  if (item.type === 'untranslated') continue;
  if (item.type === 'list') children.push(...lists.paragraphs(item));
  else if (item.type === 'title') children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: runs(item.text) }));
  else children.push(new Paragraph({ children: runs(item.text, item.type === 'label' ? { bold: true } : item.type === 'source' ? { italics: true } : {}) }));
 }
 if (!children.length) return undefined;
 return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ children: [new TableCell({
  children, shading: { fill: 'F3F5EF', type: ShadingType.CLEAR, color: 'auto' },
  borders: { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER }, margins: { top: 120, bottom: 120, left: 180, right: 180 },
 })] })] });
}

export async function buildWordDocument(article: FinishedArticle, picture: (id: string) => WordPicture | undefined): Promise<Buffer> {
 const lists = new ListNumbering();
 const children: (Paragraph | Table)[] = [];
 for (const item of article.items) {
  switch (item.type) {
   case 'headline': children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: runs(item.text) })); break;
   case 'lead': children.push(new Paragraph({ children: runs(item.text, { bold: true }) })); break;
   case 'subheading': children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: runs(item.text) })); break;
   case 'paragraph': children.push(new Paragraph({ children: runs(item.text) })); break;
   case 'caption': children.push(new Paragraph({ children: runs(item.text, CAPTION) })); break;
   case 'picture': children.push(...pictureParagraphs(item, picture(item.id))); break;
   case 'factbox': { const table = factBox(item.items, lists); if (table) children.push(table, new Paragraph({ children: [] })); break; }
   case 'untranslated': break;
  }
 }
 const document = new Document({
  title: article.title,
  // Left blank (omitted from the file) rather than the library's "Un-named"; Word fills in the person who saves it.
  creator: '', lastModifiedBy: '',
  // 6 pt before and after every paragraph (120 twentieths of a point): the owner found the text too compact without it.
  styles: { default: { document: { run: { language: { value: 'nb-NO' } }, paragraph: { spacing: { before: 120, after: 120 } } } } },
  numbering: { config: [...lists.configs.values()] },
  sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } }, children }],
 });
 return Packer.toBuffer(document);
}

const DISK_ERRORS: Record<string, string> = {
 EBUSY: 'Filen er åpen i et annet program, for eksempel Word. Lukk den og prøv igjen.',
 EPERM: 'Solside fikk ikke lov til å skrive filen. Er den åpen i Word, eller er mappen skrivebeskyttet?',
 EACCES: 'Solside fikk ikke lov til å skrive i denne mappen.',
 ENOENT: 'Mappen finnes ikke lenger.',
 ENOSPC: 'Det er ikke nok plass på disken.',
};
/** Writes through a temporary file in the same folder, so an error or a cancel never leaves a half-written file. */
export async function writeFileAtomically(target: string, data: Uint8Array, shouldContinue?: () => boolean): Promise<void> {
 const temp = `${target}.${randomUUID().slice(0, 8)}.tmp`;
 try {
  await fs.writeFile(temp, data, { flag: 'wx' });
  if (shouldContinue && !shouldContinue()) throw new Error('Lagringen ble avbrutt.');
  await fs.rename(temp, target);
 } catch (error) {
  await fs.rm(temp, { force: true }).catch(() => {});
  const code = (error as NodeJS.ErrnoException).code;
  if (code) throw new Error('Kunne ikke lagre Word-filen. ' + (DISK_ERRORS[code] ?? `(${code})`));
  throw error;
 }
}
