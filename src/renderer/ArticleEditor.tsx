import React, {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {useEditor,EditorContent} from '@tiptap/react';
import {Extension} from '@tiptap/core';
import type {ContentBlock,Inline} from '../shared/project';
import {flattenBlocks,isUntitled} from '../shared/project';
import {toRichDocument,fromRichDocument,type PasteCaret,type SplitPaste} from '../shared/rich-text';
import {alignedStarterKit,splitPasteProps} from './editor-paste';
import {Icon} from './ExtractionLoading';
import {TrashIcon} from './DeleteArticleDialog';
import {PreviewImage} from './ExtractionPreview';
import {DeepLPanel} from './DeepLPanel';
import {ContextHeadline} from './ContextHeadline';
import {SOURCE_LANGUAGES,type SourceLanguage} from '../shared/source-language';

// Screen-reader names for each block kind, e.g. «Norsk avsnitt».
const KIND_NAMES:Record<ContentBlock['kind'],string>={headline:'tittel',lead:'ingress',introduction:'innledning',paragraph:'avsnitt',subheading:'mellomtittel',caption:'bildetekst',image:'bilde',factbox:'faktaboks'};
const AlignedBlock=Extension.create({name:'alignedBlock',addKeyboardShortcuts(){return {Enter:()=>this.editor.commands.setHardBreak()};}});
type EditBlock = (id:string,side:'original'|'translation',text:Inline[])=>void;
type ApplySplitPaste = (id:string,paste:SplitPaste)=>boolean;
function BlockEditor({block,side,language,onEdit,onSplitPaste,caret,children}:{
 block:ContentBlock;side:'original'|'translation';language:SourceLanguage;onEdit:EditBlock;onSplitPaste?:ApplySplitPaste;caret?:PasteCaret;children?:React.ReactNode;
}) {
 const names=SOURCE_LANGUAGES[language];
 const latest=useRef({onEdit,onSplitPaste});latest.current={onEdit,onSplitPaste};
 const editor=useEditor({
  extensions:[alignedStarterKit,AlignedBlock],
  content:toRichDocument(block[side].text),
  editorProps:{
   // Tiptap applies changed props on every render, so the names follow the article language.
   attributes:{role:'textbox','aria-label':`${side==='original'?names.label:'Norsk'} ${KIND_NAMES[block.kind]}`,'data-side':side,'data-help':`editor-${side}-${block.kind}`,'data-placeholder':side==='translation'?'Skriv norsk tekst…':`Skriv ${names.adjective} tekst…`},
   handleClick:(_view,_pos,event)=>{if((event.target as Element).closest('a')){event.preventDefault();return true;}return false;},
   ...(onSplitPaste && splitPasteProps(paste => latest.current.onSplitPaste?.(block.id, paste) ?? false)),
  },
  onUpdate:({editor})=>latest.current.onEdit(block.id,side,fromRichDocument(editor.getJSON())),
 },[]);
 useEffect(()=>{
  if (!editor || JSON.stringify(fromRichDocument(editor.getJSON())) === JSON.stringify(block[side].text)) return;
  // ProseMirror merges adjacent spans with the same marks when it reads a document.
  const content = editor.schema.nodeFromJSON(toRichDocument(block[side].text));
  if (!editor.state.doc.eq(content)) editor.commands.setContent(content,{emitUpdate:false});
 },[editor,block,side]);
 useLayoutEffect(()=>{
  // A paragraph starts at position 1 in ProseMirror.
  if (editor && caret) editor.commands.focus(caret.offset + 1);
 },[editor,caret]);
 return <div className={`article-cell block-${block.kind} ${block.factRole ? "fact-"+block.factRole : ""}`} data-list-marker={block.factRole==='list-item' ? (block.listStyle==='ordered' ? (block.ordinal??1)+'.' : '\u2022') : undefined}>
  <EditorContent editor={editor}/>
  {children}
 </div>;
}
export function ArticleEditor({blocks,language,sessionKey,onEdit,onSplitPaste,historyKeys,caret,onAdd,onDeleteParagraph}:{
 blocks:ContentBlock[];language:SourceLanguage;sessionKey:string;onEdit:EditBlock;onSplitPaste:ApplySplitPaste;historyKeys?:ReadonlyMap<string,number>;
 caret?:PasteCaret;onAdd:()=>void;onDeleteParagraph:(id:string)=>void;
}) {
 const workspace = useRef<HTMLElement>(null);
 const rows = useRef<HTMLDivElement>(null);
 const [deepL, setDeepL] = useState<{session: string; id: string; source: string; scroll: number; historyKey?: number}>();
 const [split, setSplit] = useState(40);
 const activeBlock = deepL?.session === sessionKey && deepL.historyKey === historyKeys?.get(deepL.id) ?
  flattenBlocks(blocks).find(block => block.id === deepL.id) : undefined;
 const activeId = activeBlock?.id;
 useLayoutEffect(() => {
  const articleRows = rows.current;
  const main = workspace.current?.closest('main');
  if (!articleRows || !main) return;
  const observer = new ResizeObserver(([entry]) => {
   main.style.setProperty('--article-column-width', entry.contentRect.width / 2 + 'px');
  });
  observer.observe(articleRows);
  return () => {
   observer.disconnect();
   main.style.removeProperty('--article-column-width');
  };
 }, [sessionKey]);
 function setDivider(percent: number) { setSplit(Math.min(80, Math.max(20, percent))); }
 function closeDeepL() {
  const scroll = deepL?.scroll ?? 0;
  setDeepL(undefined);
  requestAnimationFrame(() => {
   const editor = workspace.current;
   if (editor && !editor.classList.contains('deepl-open')) editor.scrollTop = scroll;
  });
 }
 const headlineContext = blocks.filter(block => ['lead', 'introduction', 'paragraph'].includes(block.kind))
  .map(block => block.original.text.map(span => span.text).join('').trim()).filter(Boolean).slice(0, 4).join('\n\n').slice(0, 6000);
 const render=(block:ContentBlock,insideFactBox=false):React.ReactNode=>{
  if(block.kind==='factbox')return <section className="editor-factbox" aria-label="Faktaboks" data-block-id={block.id} key={block.id}>{block.children?.map(child=>render(child,true))}</section>;
  if(block.kind==='image')return <div className="aligned-row image-row" key={block.id}>{block.original.image&&<div className="shared-image"><PreviewImage {...block.original.image}/></div>}</div>;
  const source = block.original.text.map(span => span.text).join('');
  const open = activeId === block.id;
  return <div className={'aligned-row' + (open ? ' deepl-active-row' : '')} data-block-id={block.id} key={block.id}>
   <BlockEditor key={historyKeys?.get(block.id) ?? 'original'} block={block} side="original" language={language} onEdit={onEdit}
    onSplitPaste={insideFactBox ? undefined : onSplitPaste} caret={caret?.id === block.id ? caret : undefined}/>
   <BlockEditor key={'translation:'+block.kind+':'+(historyKeys?.get('translation:'+block.id) ?? 0)} block={block} side="translation" language={language} onEdit={onEdit}>
    {(block.kind === 'paragraph' || block.kind === 'subheading') && !open &&
     <button type="button" className="paragraph-delete" data-help="delete-paragraph" aria-label="Slett avsnitt" title="Slett avsnitt" onClick={() => onDeleteParagraph(block.id)}><TrashIcon/></button>}
    {block.kind === 'headline' && source.trim() && !isUntitled(source) && headlineContext &&
     <ContextHeadline headline={block.original.text} context={headlineContext} language={language} onAccept={text => onEdit(block.id, 'translation', text)}/>}
   </BlockEditor>
   {!activeId && source.trim() &&
    <button type="button" className="deepl-action-bar deepl-row-trigger" data-help="deepl-row-open" onClick={() =>
     setDeepL({session:sessionKey,id:block.id,source,scroll:workspace.current?.scrollTop ?? 0,historyKey:historyKeys?.get(block.id)})}>Åpne i DeepL</button>}
  </div>;
 };
 return <section ref={workspace} className={'workspace article-editor' + (activeId ? ' deepl-open' : '')} aria-label="Artikkelredigering"
  style={activeId ? {gridTemplateRows: `minmax(0, ${split}fr) 10px minmax(0, ${100 - split}fr)`} : undefined}>
  <div ref={rows} key={sessionKey} className="article-rows" role={activeId ? 'region' : undefined} aria-label={activeId ? 'Aktivt avsnitt' : undefined}>{blocks.map(block=>render(block))}</div>
  {activeId ? <>
   <div className="deepl-split-divider" role="separator" data-help="deepl-divider" aria-label="Endre størrelsen på artikkelen og DeepL" aria-orientation="horizontal"
    aria-valuemin={20} aria-valuemax={80} aria-valuenow={Math.round(split)} tabIndex={0}
    onPointerDown={event => { if (event.button === 0) { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); } }}
    onPointerMove={event => {
     if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
     const bounds = workspace.current!.getBoundingClientRect();
     setDivider((event.clientY - bounds.top - 5) / (bounds.height - 10) * 100);
    }}
    onKeyDown={event => {
     if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      setDivider(split + (event.key === 'ArrowDown' ? 5 : -5));
     }
    }}/>
   <DeepLPanel key={activeId} source={deepL!.source} language={language} onClose={closeDeepL}
    formatted={!!activeBlock?.translation.text.some(span => span.href || span.marks?.length)}
    onAccept={text => onEdit(activeId, 'translation', [{ text }])}/>
  </> : <button className="add" data-help="add-paragraph" onClick={onAdd}><Icon name="plus"/> Legg til avsnitt</button>}
 </section>;
}
