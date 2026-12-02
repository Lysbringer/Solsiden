import type { JSONContent } from '@tiptap/core';
import type { ContentBlock, Inline } from './project';
import { normalizeProject, flattenBlocks, isUntitled, UNTITLED_TITLE } from './project';
import type { Project } from './types';
export function toRichDocument(spans: Inline[]): JSONContent {
 return {type:'doc',content:[{type:'paragraph',content:spans.flatMap(span=>{
 const marks=[...(span.marks??[]).map(type=>({type})),...(span.href&&/^https?:\/\//i.test(span.href)?[{type:'link',attrs:{href:span.href}}]:[])];
 return span.text.split('\n').flatMap((text,i)=>[...(i?[{type:'hardBreak'}]:[]),...(text?[{type:'text',text,marks}]:[])]);
 })}]};
}
export function fromRichDocument(doc: JSONContent): Inline[] {
 const result:Inline[]=[];
 function visit(node:JSONContent){
  if(node.type==='hardBreak'){result.push({text:'\n'});return;}
  if(node.type==='text'&&node.text){
   const marks=(node.marks??[]).map(m=>m.type).filter(m=>['bold','italic','underline','code'].includes(m)) as NonNullable<Inline['marks']>;
   const href=node.marks?.find(m=>m.type==='link')?.attrs?.href;
   result.push({text:node.text,...(marks.length?{marks}:{}),...(typeof href==='string'&&/^https?:\/\//i.test(href)?{href}:{})});return;
  }
  node.content?.forEach((child,i)=>{if(node.type==='doc'&&i)result.push({text:'\n'});visit(child);});
 }
 visit(doc);return result;
}
export function editorProject(project:Project):Project {
 const next=normalizeProject(project);
 if(!next.blocks!.some(b=>b.kind==='headline'))next.blocks!.unshift({id:next.id+':headline',kind:'headline',original:{text:[{text:next.title}]},translation:{text:[]}});
 return next;
}
export function editBlock(project:Project,id:string,side:'original'|'translation',text:Inline[]):Project {
 const next=editorProject(project);const block=flattenBlocks(next.blocks!).find(b=>b.id===id);
 if(!block)throw Error('Unknown block');
 setBlockText(next,block,side,text);
 return next;
}
function setBlockText(project:Project,block:ContentBlock,side:'original'|'translation',text:Inline[]) {
 block[side]={...block[side],text:structuredClone(text)};
 const plain=text.map(s=>s.text).join('');const paragraph=project.paragraphs.find(p=>p.id===block.id);
 if(paragraph)paragraph[side]=plain;
 else if(block.kind!=='image')project.paragraphs.push({id:block.id,original:side==='original'?plain:block.original.text.map(s=>s.text).join(''),translation:side==='translation'?plain:block.translation.text.map(s=>s.text).join('')});
 if(block.kind==='headline'&&side==='original')project.title=plain||UNTITLED_TITLE;
}

export type PastedParagraph = {kind: 'paragraph' | 'subheading'; text: Inline[]};
export type SplitPaste = {before: Inline[]; paragraphs: PastedParagraph[]; after: Inline[]};
export type PasteCaret = {id: string; offset: number};

export function plainPasteParagraphs(text: string): PastedParagraph[] {
 const lines = text.split(/\r\n?|\n/);
 // A single final line ending terminates the last line without adding a blank separator.
 if (lines.at(-1) === '') lines.pop();
 const groups: string[][] = [];
 let group: string[] = [];
 let hasBlankLine = false;
 for (const line of lines) {
  if (line.trim()) group.push(line);
  else {
   hasBlankLine = true;
   if (group.length) groups.push(group);
   group = [];
  }
 }
 if (group.length) groups.push(group);
 const paragraphs = hasBlankLine ? groups.map(group => group.join('\n')) : groups.flat();
 return paragraphs.map(text => ({kind: 'paragraph', text: [{text}]}));
}

export function splitPaste(project: Project, id: string, {before, paragraphs, after}: SplitPaste):
 {project: Project; caret: PasteCaret; resetIds: string[]} | undefined {
 if (paragraphs.length < 2) return;
 const next = editorProject(project);
 const blocks = next.blocks!;
 const index = blocks.findIndex(block => block.id === id);
 const target = blocks[index];
 if (!target || target.kind === 'factbox' || target.kind === 'image') return;

 // The default title in the virtual headline is a placeholder until the headline is edited.
 const virtualTitle = target.kind === 'headline' && id === project.id + ':headline' && isUntitled(project.title) &&
  target.original.text.length === 1 && target.original.text[0].text === project.title &&
  !target.original.text[0].marks?.length && !target.original.text[0].href &&
  !project.paragraphs.some(paragraph => paragraph.id === id);
 setBlockText(next, target, 'original', [...(virtualTitle ? [] : before), ...paragraphs[0].text]);

 const starter = blocks[1];
 const reuse = target.kind === 'headline' && index === 0 && blocks.length === 2 &&
  starter.kind !== 'image' && starter.kind !== 'factbox' && starter.kind !== 'headline' &&
  [starter.original, starter.translation].every(side =>
   !side.image && !side.caption?.length && side.text.every(span => !span.text));
 const last = paragraphs.length - 1;
 const inserted = paragraphs.slice(1).map(({kind, text}, i): ContentBlock => ({
  id: reuse && i === 0 ? starter.id : crypto.randomUUID(),
  kind,
  original: {text: structuredClone(i + 1 === last && !virtualTitle ? [...text, ...after] : text)},
  translation: {text: []},
 }));
 blocks.splice(index + 1, reuse ? 1 : 0, ...inserted);

 const projection = new Map(next.paragraphs.map(paragraph => [paragraph.id, paragraph]));
 for (const block of inserted) {
  projection.set(block.id, {id: block.id, original: block.original.text.map(span => span.text).join(''), translation: ''});
 }
 next.paragraphs = flattenBlocks(blocks).flatMap(block => {
  const paragraph = projection.get(block.id);
  return paragraph ? [paragraph] : [];
 });
 return {
  project: next,
  caret: {id: inserted.at(-1)!.id, offset: paragraphs[last].text.reduce((length, span) => length + span.text.length, 0)},
  resetIds: reuse ? [id, starter.id] : [id],
 };
}
