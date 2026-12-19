import React, { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { errorText } from '../shared/error-text';
import type { ExtractedArticle } from '../shared/future-services';
import type { Project } from '../shared/types';
import './style.css';
import {ArticleLibrary} from './ArticleLibrary';
import {DeleteArticleDialog} from './DeleteArticleDialog';
import { SaveAsDialog } from './SaveAsDialog';
import { FeedbackDialog } from './FeedbackDialog';
import { Icon, ExtractionLoading } from './ExtractionLoading';
import { ExtractionPreview } from './ExtractionPreview';
import { FinishedArticlePreview } from './FinishedArticlePreview';
import { ArticleEditor } from './ArticleEditor';
import { ChatGPTTranslationDialog } from './ChatGPTTranslationDialog';
import { ConfirmArticleDialog } from './ConfirmArticleDialog';
import { UpdateBanner, UpdateSettings, useUpdateState } from './Updates';
import { DeepLUsageMeter } from './DeepLUsage';
import { DeepLGuide } from './DeepLGuide';
import { WelcomeGuide, welcomeGuideHidden } from './WelcomeGuide';
import { AITranslateMenu } from './AITranslateMenu';
import { AIServicesSettings } from './AIServicesSettings';
import { HelpLayer, HelpToggle, useHelpMode } from './help/HelpMode';
import type { AIServiceId, AIServiceInfo } from '../shared/types';
import { SOURCE_LANGUAGES, articleLanguage, sourceLanguage, type SourceLanguage } from '../shared/source-language';
import { editBlock, editorProject, splitPaste, type PasteCaret, type SplitPaste } from '../shared/rich-text';
import { flattenBlocks, normalizeProject, type Inline, type ContentBlock, EditorSession, UNTITLED_TITLE, isUntitled, displayTitle, isBlankDraft } from '../shared/project';
type Theme = 'light' | 'dark';
const fresh = (): Project => ({ id: crypto.randomUUID(), title: UNTITLED_TITLE, url: '', paragraphs: [{ id: crypto.randomUUID(), original: '', translation: '' }], updatedAt: '' });
function App() {
 const [project, setProject] = useState(fresh);
 const session = useRef(new EditorSession(project));
 const [dirty, setDirty] = useState(false);
 const [confirmation, setConfirmation] = useState<{ title: string; detail: string; action: string; run: () => void; helpId?: string; cancelHelpId?: string }>();
 const [library, setLibrary] = useState<Project[]>([]);
 const [deleteTarget,setDeleteTarget]=useState<Project[]>();
 const [deleting,setDeleting]=useState(false);
 const deletingRef=useRef(false);
 const [deleteError,setDeleteError]=useState('');
 const [saveAsOpen,setSaveAsOpen]=useState(false);
 const [saving,setSaving]=useState(false);
 const [saveError,setSaveError]=useState('');
 const [settings, showSettings] = useState(false);
 const [feedbackOpen, setFeedbackOpen] = useState(false);
 const update = useUpdateState();
 const [theme, setTheme] = useState<Theme>(() => localStorage.getItem('solside.theme') === 'dark' ? 'dark' : 'light');
 useEffect(() => {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('solside.theme', theme);
 }, [theme]);
 const [usageToken, setUsageToken] = useState(0);
 const refreshUsage = () => setUsageToken(token => token + 1);
 const [guideOpen, setGuideOpen] = useState(false);
 const [welcomeOpen, setWelcomeOpen] = useState(() => !welcomeGuideHidden());
 const [aiServices, setAIServices] = useState<AIServiceInfo[]>([]);
 const loadAIServices = () => { window.desktop.aiServices?.().then(setAIServices).catch(() => setAIServices([])); };
 const [removingDeepL, setRemovingDeepL] = useState(false);
 const help = useHelpMode();
 // The embedded DeepL web panel is a native view that help mode cannot cover, so close it first.
 const toggleHelp = () => { if (!help.active) document.querySelector<HTMLButtonElement>('[data-deepl-close]')?.click(); help.toggle(); };
 const translationPending = useRef(false);
 const [translating, setTranslating] = useState(false);
 const [translationError, setTranslationError] = useState('');
 const [chatTranslation, setChatTranslation] = useState<{ rows: string[][]; language: SourceLanguage; apply: (rows: string[][]) => void }>();
 const [message, setMessage] = useState('Klar · Artiklene lagres på denne maskinen');
 const [pasteUndo, setPasteUndo] = useState<{
  articleId: string; generation: number; revision: number; count: number;
 }>();
 const [pasteEditors, setPasteEditors] = useState<{generation: number; keys: Map<string, number>; caret?: PasteCaret}>();
 const [preview, setPreview] = useState<ExtractedArticle>();
 const [finishedOpen, setFinishedOpen] = useState(false);
 const [urlExpanded, setUrlExpanded] = useState(true);
 const pendingExtraction=useRef<{id:string;cancelled:boolean} | undefined>(undefined);
 const [extractionError,setExtractionError]=useState('');
 const [cancelling,setCancelling]=useState(false);
 const [loading, setLoading] = useState(false);
 useEffect(() => window.desktop.onCloseCheck(() => session.current.needsCloseWarning()), []);
 const [query, setQuery] = useState('');
 const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('bokmal.sidebarCollapsed') === 'true');
 useEffect(() => { localStorage.setItem('bokmal.sidebarCollapsed', String(sidebarCollapsed)); }, [sidebarCollapsed]);
 const refresh = () => window.desktop.list().then(setLibrary).catch(error => setMessage(errorText(error)));
 useEffect(() => { refresh(); loadAIServices(); }, []);
 function sync() {
  const {project: current, dirty, generation, revision} = session.current;
  setPasteUndo(undo => undo?.generation === generation && undo.revision === revision && undo.articleId === current.id ? undo : undefined);
  setPasteEditors(editors => editors?.generation === generation ? editors : undefined);
  setProject(current); setDirty(dirty); window.desktop.setDirty(dirty);
 }
 function change(next: Project, group?: string) { session.current.edit(next, true, group); sync(); }
 function open(next: Project) {
  const proceed = () => {
   session.current.open(next, () => true);
   sync(); setUrlExpanded(!next.url); setTranslationError('');
  };
  if (session.current.hasUnsavedWork()) setConfirmation({
   title: 'Forkaste ulagrede endringer?', detail: 'Hvis du bytter artikkel, forsvinner de ulagrede endringene i artikkelen som er åpen.',
   action: 'Forkast og bytt', run: proceed,
  });
  else proceed();
 }
 function prepareTranslation() {
  setTranslationError('');
  const snapshot = session.current.project;
  const generation = session.current.generation;
  const language = articleLanguage(snapshot);
  const targets = flattenBlocks(editorProject(snapshot).blocks!).filter(block =>
   block.kind !== 'image' && block.original.text.some(span => span.text.trim()) &&
   !block.translation.text.some(span => span.text.trim()) &&
   !(block.id === snapshot.id + ':headline' && isUntitled(snapshot.title))
  );
  if (!targets.length) { setTranslationError('Det finnes ingen uoversatt ' + SOURCE_LANGUAGES[language].adjective + ' tekst i denne artikkelen.'); return; }
  const source = targets.map(block => block.original.text);
  function apply(rows: Inline[][]) {
   if (generation !== session.current.generation || snapshot !== session.current.project) {
    setMessage('Artikkelen ble endret underveis. Oversett på nytt for å bruke teksten slik den er nå.');
    return;
   }
   const next = editorProject(snapshot);
   const blocks = new Map(flattenBlocks(next.blocks!).map(block => [block.id, block]));
   const paragraphs = new Map(next.paragraphs.map(paragraph => [paragraph.id, paragraph]));
   targets.forEach((target, index) => {
    const text = rows[index];
    blocks.get(target.id)!.translation.text = text;
    const translation = text.map(span => span.text).join('');
    const paragraph = paragraphs.get(target.id);
    if (paragraph) paragraph.translation = translation;
    else next.paragraphs.push({ id: target.id, original: target.original.text.map(span => span.text).join(''), translation });
   });
   change(next);
   setMessage('Bokmålsutkastet er klart. Les gjennom og lagre selv.');
  }
  return {
   source,
   language,
   rows: source.map(row => row.map(span => span.text)),
   apply,
   applySpans: (rows: string[][]) => apply(source.map((row, index) =>
    row.map((span, offset) => ({ ...span, text: rows[index][offset] })))),
  };
 }
 /** DeepL is the main translator. Without a key, the connection guide opens instead. */
 async function translate(service?: AIServiceId) {
  if (translationPending.current) return;
  // Claim the slot before any await, so a second click cannot start another translation.
  translationPending.current = true;
  setTranslating(true);
  try {
   if (!service && window.desktop.deepLUsage) {
    const usage = await window.desktop.deepLUsage().catch(() => undefined);
    if (usage && !usage.ok && usage.kind === 'missing') { setGuideOpen(true); return; }
   }
   const prepared = prepareTranslation();
   if (!prepared) return;
   const generation = session.current.generation;
   try {
    if (service) prepared.applySpans(await window.desktop.translateWithAI(service, prepared.rows, prepared.language));
    else prepared.apply(await window.desktop.translateDeepL(prepared.source, prepared.language));
   } catch (error) {
    if (generation === session.current.generation) setTranslationError(errorText(error));
   }
   if (!service) refreshUsage();
  } finally {
   translationPending.current = false;
   setTranslating(false);
  }
 }
 const [deepLNote, setDeepLNote] = useState('');
 function askRemoveDeepLKey() {
  setConfirmation({ title: 'Fjerne DeepL-nøkkelen?', detail: 'Nøkkelen fjernes fra denne maskinen. Du må legge den inn på nytt for å oversette med DeepL.', action: 'Fjern nøkkel', helpId: 'deepl-remove-confirm', cancelHelpId: 'deepl-remove-cancel', run: () => void removeDeepLKey() });
 }
 async function removeDeepLKey() {
  setRemovingDeepL(true); setDeepLNote('');
  try { await window.desktop.removeDeepLKey(); refreshUsage(); setDeepLNote('DeepL-nøkkelen er fjernet.'); }
  catch (error) { setDeepLNote(errorText(error)); }
  finally { setRemovingDeepL(false); }
 }
 function loadArticle() {
  if (pendingExtraction.current) return;
  if (session.current.hasUnsavedWork()) setConfirmation({
   title: 'Hente forhåndsvisning av artikkelen?', detail: 'Den ulagrede artikkelen din blir værende åpen til du godtar den nye.',
   action: 'Hent forhåndsvisning', run: () => void startExtraction(),
  });
  else void startExtraction();
 }
 async function startExtraction() {
  if(pendingExtraction.current)return;
  const request={id:crypto.randomUUID(),cancelled:false};pendingExtraction.current=request;
  setLoading(true);setCancelling(false);setExtractionError('');setPreview(undefined);
  try { const result=await window.desktop.extract(session.current.project.url,request.id);if(pendingExtraction.current===request&&!request.cancelled)setPreview(result); }
  catch(error) { if(pendingExtraction.current===request&&!request.cancelled){setExtractionError(errorText(error));setMessage('Hentingen mislyktes. Se feilmeldingen over artikkelen.');} }
  finally { if(pendingExtraction.current===request&&!request.cancelled){pendingExtraction.current=undefined;setLoading(false);} }
 }
 async function cancelExtraction() {
  const request=pendingExtraction.current;if(!request||request.cancelled)return;
  request.cancelled=true;setCancelling(true);
  try { await window.desktop.cancelExtraction(request.id);setMessage('Hentingen er avbrutt. Artikkelen din er uendret.'); }
  catch(error){setExtractionError('Kunne ikke bekrefte at hentingen ble avbrutt: '+errorText(error));}
  finally {if(pendingExtraction.current===request){pendingExtraction.current=undefined;setLoading(false);setCancelling(false);}}
 }
 function acceptArticle() {
  if (!preview) return;
  const proceed = () => {
   session.current.acceptExtraction(preview, crypto.randomUUID(), () => true);
   sync(); setUrlExpanded(false); setPreview(undefined); setMessage('Artikkelen er tatt inn. Lagre den selv for å beholde den.');
  };
  if (session.current.hasUnsavedWork()) setConfirmation({
   title: 'Forkaste ulagrede endringer?', detail: 'Hvis du godtar forhåndsvisningen, erstattes artikkelen som er åpen, og de ulagrede endringene forsvinner.',
   action: 'Forkast og godta', run: proceed,
  });
  else proceed();
 }
 async function save(asNew = false, copyTitle?:string):Promise<boolean> {
  if(session.current.saving){setSaveError('Lagring pågår allerede.');return false;}
  const title=asNew?copyTitle?.trim():session.current.project.title;
  if(!title?.trim()){setSaveError('Skriv inn et artikkelnavn før du lagrer.');return false;}
  setSaving(true);setSaveError('');
  try {
   const saved=await session.current.save(window.desktop.save,asNew?crypto.randomUUID():undefined,title);
   sync();
   setLibrary(current=>[saved,...current.filter(item=>item.id!==saved.id)]);
   if(asNew){setQuery('');setSaveAsOpen(false);}
   setMessage(session.current.dirty?'Lagret, men de nyeste endringene er ikke lagret':'Artikkelen er lagret på denne maskinen');
   try{setLibrary(await window.desktop.list());}catch(error){setSaveError('Artikkelen er lagret, men biblioteket kunne ikke oppdateres: '+errorText(error));}
   return true;
  }catch(error){sync();setSaveError('Lagring mislyktes: '+errorText(error));setMessage('Lagring mislyktes. Artikkelen er fortsatt åpen.');return false;}
  finally{setSaving(false);}
 }
 async function deleteArticle() {
  if(!deleteTarget||deletingRef.current||session.current.saving)return;
  deletingRef.current=true;setDeleting(true);setDeleteError('');
  const target=deleteTarget;
  try {
   const ids=target.map(p=>p.id);
   if(ids.length===1)await window.desktop.deleteArticle(ids[0]);else await window.desktop.deleteArticles(ids);
   setLibrary(current=>current.filter(item=>!target.some(p=>p.id===item.id)));
   if(target.some(p=>p.id===session.current.project.id)){session.current.open(fresh(),()=>true);sync();setUrlExpanded(true);}
   setDeleteTarget(undefined);setMessage(target.length===1?'Artikkelen er slettet fra artikkelbiblioteket.':target.length+' artikler er slettet fra artikkelbiblioteket.');
   try{setLibrary(await window.desktop.list());}catch(error){setDeleteError('Artikkelen er slettet, men biblioteket kunne ikke oppdateres: '+errorText(error));}
  }catch(error){setDeleteError('Sletting mislyktes: '+errorText(error));}
  finally{deletingRef.current=false;setDeleting(false);}
 }
 const blocks=editorProject(project).blocks!;
 const language=articleLanguage(project);
 // A blank new article has never been saved, but it has nothing to lose either.
 const [saveClass, saveText] = isBlankDraft(project) ? ['badge not-saved', 'Ikke lagret ennå'] : dirty ? ['badge dirty', '● Ulagrede endringer'] : ['badge', '✓ Alle endringer er lagret'];
 function changeBlock(id:string,side:'original'|'translation',text:Inline[]) {
  const previous = session.current.project;
  const before = previous.paragraphs.find(p => p.id === id)?.[side] ?? '';
  const delta = text.map(span => span.text).join('').length - before.length;
  // Keep large deletions and pastes separate from nearby typing.
  change(editBlock(previous,id,side,text), Math.abs(delta) === 1 ? id + ':' + side + ':' + delta : undefined);
  }
 function resetPasteEditors(ids: string[], caret?: PasteCaret) {
  const {generation, revision} = session.current;
  setPasteEditors(editors => {
   const keys = new Map(editors?.generation === generation ? editors.keys : undefined);
   for (const id of ids) keys.set(id, revision);
   return {generation, keys, caret};
  });
 }
 function applySplitPaste(id: string, paste: SplitPaste) {
  const {project: previous, generation} = session.current;
  const result = splitPaste(previous, id, paste);
  if (!result) return false;
  change(result.project);
  setPasteUndo({articleId: previous.id, generation, revision: session.current.revision, count: paste.paragraphs.length});
  resetPasteEditors(result.resetIds, result.caret);
  return true;
 }
 const historyTarget = useRef<{selector: string; edge?: 'top' | 'bottom'} | undefined>(undefined);
 useEffect(() => {
  const target = historyTarget.current;
  historyTarget.current = undefined;
  if (!target) return;
  // Wait for the restored text editors to lay out before measuring the row.
  let highlight: Animation | undefined;
  const frame = requestAnimationFrame(() => {
   const element = document.querySelector<HTMLElement>(target.selector);
   if (!element) return;
   const viewport = element.closest('.workspace')?.getBoundingClientRect();
   const rect = element.getBoundingClientRect();
   if (viewport && (rect.top < viewport.top || rect.bottom > viewport.bottom)) {
    const block = rect.height <= viewport.height ? 'center' : target.edge === 'bottom' ? 'end' : 'start';
    element.scrollIntoView({block, inline: 'nearest'});
   }
   const inset = target.edge ? '0 ' + (target.edge === 'top' ? '4px' : '-4px') + ' 0 0' : '0 0 0 3px';
   const mark = {boxShadow: 'inset ' + inset + ' #299c88'};
   highlight = element.animate([mark, {...mark, offset: 0.65}, {boxShadow: 'none'}], 1800);
  });
  return () => { cancelAnimationFrame(frame); highlight?.cancel(); };
 }, [project]);
 function restore(direction: 'undo' | 'redo') {
  const current = session.current;
  const previous = current.project;
  const oldRows = flattenBlocks(blocks);
  const before = new Map(oldRows.map(block => [block.id, block]));
  if (!current.restore(direction)) return;
  // Discard stale local undo stacks only in fields changed by this step.
  const ids: string[] = [];
  const restored = flattenBlocks(editorProject(current.project).blocks!);
  const row = (id: string) => '.article-rows [data-block-id="' + CSS.escape(id) + '"]';
  for (const block of restored) {
   const old = before.get(block.id);
   if (!old) historyTarget.current ??= {selector: row(block.id)};
   for (const side of ['original', 'translation'] as const) {
    if (old && JSON.stringify(old[side].text) !== JSON.stringify(block[side].text)) {
     ids.push(side === 'original' ? block.id : 'translation:' + block.id);
     historyTarget.current ??= {selector: row(block.id) + ' > .article-cell:has([data-side="' + side + '"])'};
    }
   }
  }
  if (!historyTarget.current) {
   // A removed row has no element left. Mark the gap beside its surviving neighbour.
   const index = oldRows.findIndex((block, i) => restored[i]?.id !== block.id);
   if (index >= 0 && restored.length) {
    const neighbour = restored[index] ?? restored[restored.length - 1];
    historyTarget.current = {selector: row(neighbour.id), edge: restored[index] ? 'top' : 'bottom'};
   } else if (previous.url !== current.project.url) {
    setUrlExpanded(true);
    historyTarget.current = {selector: '#url'};
   } else if (previous.sourceLanguage !== current.project.sourceLanguage) {
    historyTarget.current = {selector: '[data-help="source-language"]'};
   }
  }
  resetPasteEditors(ids);
  sync();
  setMessage(direction === 'undo' ? 'Endringen er angret.' : 'Endringen er gjort om.');
 }
 function askDeleteParagraph(id: string) {
  setConfirmation({
   title: 'Slette avsnittet?',
   detail: 'Både den ' + SOURCE_LANGUAGES[articleLanguage(session.current.project)].definite + ' teksten og den norske oversettelsen fjernes.',
   action: 'Slett avsnitt',
   run: () => {
    const next = normalizeProject(session.current.project);
    function removeFrom(blocks: ContentBlock[]): ContentBlock[] {
     return blocks.filter(block => {
      if (block.kind === 'factbox') {
       block.children = removeFrom(block.children ?? []);
       return block.children.length > 0;
      }
      return block.id !== id;
     });
    }
    next.blocks = removeFrom(next.blocks!);
    next.paragraphs = next.paragraphs.filter(paragraph => paragraph.id !== id);
    change(next);
   },
  });
 }
 function addBlock() { const next=normalizeProject(session.current.project);const id=crypto.randomUUID();next.blocks!.push({id,kind:'paragraph',original:{text:[]},translation:{text:[]}});next.paragraphs.push({id,original:'',translation:''});change(next); }
 const newArticle = () => open(fresh());
 const openSettings = () => showSettings(true);
 const openWelcomeGuide = () => {
  setDeepLNote('');
  showSettings(false);
  help.exit();
  document.querySelector<HTMLButtonElement>('[data-deepl-close]')?.click();
  setUrlExpanded(true);
  setWelcomeOpen(true);
 };
 return <div className="app"><aside className={sidebarCollapsed ? "article-sidebar is-collapsed" : "article-sidebar"} aria-label="Sidepanel">
  <div className="sidebar-top">
   <div className="sidebar-brand">
    <img className="brand" src="./solside-icon.png" width="40" height="40" alt=""/>
    <h2 className="solside-wordmark" hidden={sidebarCollapsed}>Solside <span>oversettelse</span></h2>
   </div>
   <button type="button" className="sidebar-toggle" data-help="sidebar-toggle" aria-expanded={!sidebarCollapsed} aria-controls="sidebar-content"
    aria-label={sidebarCollapsed ? "Vis sidepanelet" : "Skjul sidepanelet"}
    title={sidebarCollapsed ? "Vis sidepanelet" : "Skjul sidepanelet"} onClick={() => setSidebarCollapsed(value => !value)}>
    <span className="sidebar-toggle-icon" aria-hidden="true"/>
   </button>
  </div>
  {sidebarCollapsed && <div className="sidebar-rail-actions">
   <button type="button" className="new sidebar-rail-action" data-help="new-article" aria-label="Ny artikkel" title="Ny artikkel" onClick={newArticle}><Icon name="plus"/></button>
   <button type="button" className="sidebar-toggle sidebar-rail-action sidebar-rail-settings" data-help="open-settings" aria-label="Innstillinger" title="Innstillinger" onClick={openSettings}><span aria-hidden="true">⚙</span></button>
  </div>}
  <div id="sidebar-content" className="sidebar-content" hidden={sidebarCollapsed}><p className="muted">Din lokale arbeidsplass for oversettelse</p><button className="new" data-help="new-article" onClick={newArticle}>＋ Ny artikkel</button><h4>ARTIKKELBIBLIOTEK <span>{library.length}</span></h4><input data-help="library-search" aria-label="Søk i biblioteket" placeholder="Søk i lagrede artikler…" value={query} onChange={e => setQuery(e.target.value)}/><ArticleLibrary articles={library} activeId={project.id} draft={library.some(item=>item.id===project.id) ? undefined : project} query={query} busy={saving||deleting} onOpen={open} onDelete={targets=>{if(session.current.saving||deletingRef.current)return;setDeleteError('');setDeleteTarget(targets);}}/>
   <button data-help="open-settings" onClick={openSettings}>⚙ Innstillinger</button>
   <button type="button" className="sidebar-feedback" data-help="open-feedback" onClick={() => setFeedbackOpen(true)}>Meld feil eller send forslag</button>
   <small className="local">● Lagres lokalt</small>
  </div></aside><main>
  {window.desktop.isDeveloperEdition && <div className="developer-edition-banner">Utviklerutgave</div>}
  <UpdateBanner state={update}/>
  <header className="article-header">
   <div className="article-identity"><h1>{displayTitle(project.title)}</h1>
    <button className="url-toggle" aria-label={urlExpanded ? "Skjul nettadressen" : "Vis nettadressen"} data-help="url-toggle" onClick={()=>setUrlExpanded(!urlExpanded)} aria-expanded={urlExpanded}><Icon name={urlExpanded ? "up" : "down"}/><span>{urlExpanded ? "Skjul nettadressen" : (project.url || "Vis nettadressen")}</span></button>
   </div>
   <span className={saveClass} data-help="save-status">{saveText}</span>
   <nav aria-label="Artikkelhandlinger">
    <button className="icon-button history-button" data-help="article-undo" aria-label="Angre i artikkelen" title="Angre siste endring i artikkelen" disabled={!session.current.canUndo || saving} onClick={() => restore('undo')}>↶</button>
    <button className="icon-button history-button" data-help="article-redo" aria-label="Gjør om i artikkelen" title="Gjør om siste angrede endring" disabled={!session.current.canRedo || saving} onClick={() => restore('redo')}>↷</button>
    <button data-help="article-save" disabled={saving} onClick={() => save()}>Lagre</button><button data-help="article-save-as" disabled={saving} onClick={() => {setSaveError('');setSaveAsOpen(true);}}>Lagre som</button>
    <button className="icon-button" data-help="finished-article" aria-label="Ferdig artikkel" title="Ferdig artikkel" disabled={translating||loading||saving} onClick={()=>setFinishedOpen(true)}><Icon name="search" size={18}/><Icon name="download" size={18}/><Icon name="word" size={18}/></button>
   </nav>
   <HelpToggle active={help.active} onToggle={toggleHelp}/>
  </header>
  {urlExpanded && <section className="url"><label htmlFor="url">ARTIKKELENS NETTADRESSE</label><div><input id="url" data-help="article-url" placeholder="https://example.com/english-article" value={project.url} onChange={e => change({...project, url: e.target.value}, "url")}/><button data-help="load-article" disabled={loading} onClick={loadArticle}>Last inn artikkel</button></div><small>Lim inn nettadressen til en åpen artikkel, se gjennom forhåndsvisningen og godta den. Ingenting lagres automatisk.</small></section>}
  {translationError&&<div className="extraction-error" role="alert"><strong>Oversettelse</strong><p>{translationError}</p></div>}{deleteError&&!deleteTarget&&<div className="extraction-error" role="alert"><strong>Sletting</strong><p>{deleteError}</p></div>}{saveError&&!saveAsOpen&&<div className="extraction-error" role="alert"><strong>Lagring</strong><p>{saveError}</p></div>}{extractionError&&<div className="extraction-error" role="alert"><strong>Kunne ikke hente artikkelen</strong><p>{extractionError}</p><small>Sjekk nettadressen og nettforbindelsen. Solside omgår ikke tilgangssperrer.</small><button data-help="retry-extraction" disabled={loading} onClick={loadArticle}>Prøv å hente på nytt</button></div>}<div className="columns">
   <div className="language-heading"><h3>Original</h3><select aria-label="Originalspråk" data-help="source-language" value={language} disabled={translating||loading||saving}
    onChange={event=>change({...session.current.project, sourceLanguage: sourceLanguage(event.target.value)})}>
    {(Object.keys(SOURCE_LANGUAGES) as SourceLanguage[]).map(code=><option key={code} value={code}>{SOURCE_LANGUAGES[code].label}</option>)}
   </select></div>
   <div className="language-heading"><h3>Norsk oversettelse</h3><div className="translation-tools"><button disabled={translating||loading||saving} onClick={()=>{const draft=prepareTranslation();setChatTranslation(draft&&{rows:draft.rows,language:draft.language,apply:draft.applySpans});}} data-help="ai-chat">AI Chat</button><button className="deepl-primary" data-help="deepl-translate" disabled={translating||loading||saving} title="Oversetter alle tomme norske felt med DeepL" onClick={()=>void translate()}>{translating ? "Oversetter …" : "Oversett med DeepL"}</button><AITranslateMenu services={aiServices} disabled={translating||loading||saving} onPick={id=>void translate(id)}/></div></div>
  </div>
  <div className="article-workspace-shell" aria-busy={loading}>
   <div className="editor-container" inert={loading}>
    <ArticleEditor blocks={blocks} language={language} sessionKey={String(session.current.generation)} onEdit={changeBlock}
     onSplitPaste={applySplitPaste} historyKeys={pasteEditors?.keys} caret={pasteEditors?.caret}
     onAdd={addBlock} onDeleteParagraph={askDeleteParagraph}/>
   </div>
   {loading&&<ExtractionLoading cancelling={cancelling} onCancel={cancelExtraction}/>}
  </div>
  <footer className="editor-status">
   <span className="editor-message">
    <span aria-live="polite">{pasteUndo ? `Teksten ble delt opp i ${pasteUndo.count} avsnitt.` : message}</span>
    {pasteUndo && <button type="button" className="paste-undo" data-help="undo-paste-split" onClick={() => restore('undo')}>Angre</button>}
   </span>
   <DeepLUsageMeter refreshToken={usageToken} onConnect={() => setGuideOpen(true)}/>
   <span>{project.paragraphs.length} avsnitt</span>
  </footer></main>{deleteTarget&&<DeleteArticleDialog title={displayTitle(deleteTarget[0].title)} count={deleteTarget.length} unsaved={deleteTarget.some(p=>p.id===project.id)&&dirty} busy={deleting} error={deleteError} onDelete={deleteArticle} onCancel={()=>{if(!deletingRef.current){setDeleteTarget(undefined);setDeleteError('');}}}/>} {saveAsOpen&&<SaveAsDialog initialTitle={displayTitle(session.current.project.title)+' (kopi)'} busy={saving} error={saveError} onSave={title=>save(true,title)} onCancel={()=>{setSaveAsOpen(false);setSaveError('');}}/>}{chatTranslation&&<ChatGPTTranslationDialog rows={chatTranslation.rows} language={chatTranslation.language} onImport={rows=>{chatTranslation.apply(rows);setChatTranslation(undefined);}} onClose={()=>setChatTranslation(undefined)}/>} {confirmation&&<ConfirmArticleDialog title={confirmation.title} detail={confirmation.detail} action={confirmation.action} actionHelp={confirmation.helpId} cancelHelp={confirmation.cancelHelpId} onCancel={()=>setConfirmation(undefined)} onConfirm={()=>{setConfirmation(undefined);confirmation.run();}}/>}<HelpLayer active={help.active} onExit={help.exit}/>{guideOpen && <DeepLGuide onClose={() => { setGuideOpen(false); refreshUsage(); }} onConnected={() => refreshUsage()}/>}
  {welcomeOpen && <WelcomeGuide onClose={() => setWelcomeOpen(false)}/>}
  {feedbackOpen && <FeedbackDialog onClose={() => setFeedbackOpen(false)}/>}
  {preview && <ExtractionPreview article={preview} onAccept={acceptArticle} onCancel={()=>setPreview(undefined)}/>}{finishedOpen && <FinishedArticlePreview project={session.current.project} onClose={()=>setFinishedOpen(false)}/>}{settings && <div className="overlay"><section role="dialog" aria-modal="true" aria-label="Innstillinger" className="modal"><div className="modal-title"><h2>Innstillinger</h2><HelpToggle active={help.active} onToggle={toggleHelp}/></div>
   <label>Utseende
    <select data-help="theme-select" value={theme} onChange={event => setTheme(event.target.value === "dark" ? "dark" : "light")}>
     <option value="light">Lys</option>
     <option value="dark">Mørk</option>
    </select>
   </label>
   <div className="actions settings-welcome"><button type="button" data-help="welcome-open" onClick={openWelcomeGuide}>Vis velkomstguiden</button></div>
   <UpdateSettings state={update}/>
   <h3 className="settings-section-title">DeepL</h3><p>DeepL er hovedmetoden for oversettelse. Nøkkelen lagres kryptert av Windows, utenfor prosjektene dine.</p><DeepLUsageMeter refreshToken={usageToken} onConnect={() => setGuideOpen(true)}/><div className="actions settings-deepl"><button type="button" className="new" data-help="deepl-guide-open" onClick={() => setGuideOpen(true)}>Slik kobler du til DeepL</button><button type="button" data-help="deepl-remove-key" disabled={removingDeepL} onClick={askRemoveDeepLKey}>Fjern nøkkel</button></div>{deepLNote && <small role="status">{deepLNote}</small>}
   <AIServicesSettings onChanged={loadAIServices}/>
   <div className="actions modal-footer"><button type="button" className="new" data-help="settings-close" onClick={() => { setDeepLNote(''); showSettings(false); }}>Lukk</button></div></section></div>}</div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
