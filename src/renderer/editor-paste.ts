import {getSchema, Node} from '@tiptap/core';
import {DOMParser, type Node as ProseMirrorNode} from '@tiptap/pm/model';
import type {EditorProps, EditorView} from '@tiptap/pm/view';
import StarterKit from '@tiptap/starter-kit';
import {fromRichDocument, plainPasteParagraphs, type PastedParagraph, type SplitPaste} from '../shared/rich-text';

export const alignedStarterKit = StarterKit.configure({
 heading: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false,
 blockquote: false, codeBlock: false, horizontalRule: false,
 link: {openOnClick: false, protocols: ['http', 'https'], autolink: false},
});

// These nodes are only used to read boundaries in clipboard HTML.
const ClipboardListItem = Node.create({
 name: 'clipboardListItem', group: 'block', content: 'block+',
 parseHTML: () => [{tag: 'li'}],
});
const ClipboardTableCell = Node.create({
 name: 'clipboardTableCell', group: 'block', content: 'block+',
 parseHTML: () => [{tag: 'td'}, {tag: 'th'}],
});
const clipboardSchema = getSchema([alignedStarterKit.configure({heading: {}}), ClipboardListItem, ClipboardTableCell]);
const clipboardParser = DOMParser.fromSchema(clipboardSchema);

function inlineClipboardStyles(content: DocumentFragment) {
 const styles = ['font-weight', 'font-style', 'text-decoration', 'white-space'];
 const fromSheets = new Map<HTMLElement, string>();
 content.querySelectorAll('style').forEach(element => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(element.textContent ?? '');
  for (const rule of Array.from(sheet.cssRules)) {
   if (!(rule instanceof CSSStyleRule) || !styles.some(style => rule.style.getPropertyValue(style))) continue;
   let matches: NodeListOf<Element>;
   try { matches = content.querySelectorAll(rule.selectorText); }
   catch { continue; } // A stylesheet can use selectors that are unavailable to querySelectorAll.
   matches.forEach(match => {
    if (match instanceof HTMLElement) fromSheets.set(match, (fromSheets.get(match) ?? '') + rule.style.cssText);
   });
  }
 });
 // The element's own style attribute comes last, so it wins over the stylesheet, as in a browser.
 fromSheets.forEach((css, element) => { element.style.cssText = css + element.style.cssText; });
}

function htmlPasteParagraphs(html: string): PastedParagraph[] {
 // Template content stays inert, including external images and embedded documents.
 const template = document.createElement('template');
 template.innerHTML = html;
 const content = template.content;
 content.querySelectorAll('img, picture, svg, canvas, iframe, object, audio, video, embed').forEach(element => element.remove());
 content.querySelectorAll('[style]').forEach(element => {
  if (/\bmso-list\s*:\s*ignore\b/i.test(element.getAttribute('style') ?? '')) element.remove();
 });
 inlineClipboardStyles(content);

 const paragraphs: PastedParagraph[] = [];
 function collect(node: ProseMirrorNode) {
  let listItem: PastedParagraph | undefined;
  node.forEach(child => {
   if (!child.isTextblock) {
    listItem = undefined;
    collect(child);
    return;
   }
   const text = fromRichDocument(child.toJSON());
   if (!text.some(span => span.text.trim())) return;
   if (listItem) listItem.text.push({text: '\n'}, ...text);
   else {
    const row: PastedParagraph = {kind: child.type === clipboardSchema.nodes.heading ? 'subheading' : 'paragraph', text};
    paragraphs.push(row);
    if (node.type === clipboardSchema.nodes.clipboardListItem) listItem = row;
   }
  });
 }
 collect(clipboardParser.parse(content));
 return paragraphs;
}

const pasteAsText = new WeakMap<EditorView, boolean>();
export function splitPasteProps(apply: (paste: SplitPaste) => boolean): Pick<EditorProps, 'handlePaste' | 'transformPasted'> {
 return {
  transformPasted(slice, view, plain) {
   // ProseMirror already knows whether the user chose its plain-text paste shortcut.
   pasteAsText.set(view, plain);
   return slice;
  },
  handlePaste(view, event) {
   const clipboard = event.clipboardData;
   if (!clipboard) return false;
   const html = pasteAsText.get(view) ? '' : clipboard.getData('text/html');
   const paragraphs = html ? htmlPasteParagraphs(html) : plainPasteParagraphs(clipboard.getData('text/plain'));
   if (paragraphs.length < 2) return false;

   const {doc, selection: {from, to}} = view.state;
   return apply({
    before: fromRichDocument(doc.cut(0, from).toJSON()),
    paragraphs,
    after: fromRichDocument(doc.cut(to).toJSON()),
   });
  },
 };
}
