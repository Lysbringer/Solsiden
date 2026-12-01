import React, { useEffect, useMemo, useRef, useState } from 'react';
import { errorText } from '../shared/error-text';
import { finishedArticle, type FinishedFactItem, type FinishedItem, type FinishedPicture } from '../shared/finished-article';
import type { FinishedPictureUpdate, Project } from '../shared/types';
import { Text } from './ExtractionPreview';

const FINAL = ['ready', 'fallback', 'failed'];
const isFinal = (update: FinishedPictureUpdate | undefined) => !!update && FINAL.includes(update.state);
const fileSize = (bytes: number) => bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1).replace('.', ',')} MB`;

export function pictureSizeText(update: FinishedPictureUpdate | undefined): string {
 if (!update || update.state === 'fetching') return 'Henter bildet …';
 if (update.state === 'failed') {
  // Say why (spec §7), without the picture worker's «Hentingen mislyktes:» prefix.
  const reason = update.error?.replace(/^Hentingen mislyktes:\s*/, '').trim();
  return 'Bildet kunne ikke hentes og blir ikke med.' + (reason ? ' ' + reason : '');
 }
 const pixels = `${update.width} × ${update.height} px`;
 return update.state === 'fallback' ? `Nettstedets versjon kunne ikke hentes – bruker den lagrede: ${pixels}` : `${pixels} · ${fileSize(update.bytes ?? 0)}`;
}

/** Word can't take WebP: convert here, in the sandboxed window, never in the main process. */
export async function webpToPNG(dataUrl: string): Promise<Uint8Array> {
 const image = new Image();
 image.src = dataUrl;
 await image.decode();
 const canvas = document.createElement('canvas');
 canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
 canvas.getContext('2d')!.drawImage(image, 0, 0);
 const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
 if (!blob) throw new Error('Kunne ikke gjøre om WebP-bildet.');
 return new Uint8Array(await blob.arrayBuffer());
}

function Untranslated({ english }: { english: string }) {
 return <p className="untranslated-marker">Ikke oversatt – blir ikke med<span>{english.length > 80 ? english.slice(0, 80) + '…' : english}</span></p>;
}
function Picture({ item, update }: { item: FinishedPicture; update?: FinishedPictureUpdate }) {
 const data = update && (update.state === 'ready' || update.state === 'fallback') ? update.dataUrl : undefined;
 return <>
  <figure className="preview-image">{data ? <img src={data} alt={item.alt}/> : <div><p>{item.alt || 'Artikkelbilde'}</p></div>}</figure>
  <p className="picture-size">{pictureSizeText(update)}</p>
  {item.caption && <p className="photo-caption"><Text spans={item.caption.text}/></p>}
 </>;
}
function FactItem({ item }: { item: FinishedFactItem }) {
 switch (item.type) {
  case 'label': return <p className="fact-label"><Text spans={item.text}/></p>;
  case 'title': return <h2 className="fact-title"><Text spans={item.text}/></h2>;
  case 'source': return <p className="fact-source"><Text spans={item.text}/></p>;
  case 'paragraph': return <p><Text spans={item.text}/></p>;
  case 'list': return <>{item.items.map((entry, i) => <p key={entry.id} className="fact-list-item"><span aria-hidden="true">{item.style === 'ordered' ? `${item.start + i}. ` : '• '}</span><Text spans={entry.text}/></p>)}</>;
  case 'untranslated': return <Untranslated english={item.english}/>;
 }
}
function Item({ item, pictures }: { item: FinishedItem; pictures: Record<string, FinishedPictureUpdate> }) {
 switch (item.type) {
  case 'headline': return <h1><Text spans={item.text}/></h1>;
  case 'lead': return <p className="standfirst"><Text spans={item.text}/></p>;
  case 'subheading': return <h2><Text spans={item.text}/></h2>;
  case 'paragraph': return <p><Text spans={item.text}/></p>;
  case 'caption': return <p className="photo-caption"><Text spans={item.text}/></p>;
  case 'picture': return <Picture item={item} update={pictures[item.id]}/>;
  case 'factbox': return <section className="preview-factbox" aria-label="Faktaboks">{item.items.map((fact, i) => <FactItem key={fact.type === 'list' ? 'list-' + i : fact.id} item={fact}/>)}</section>;
  case 'untranslated': return <Untranslated english={item.english}/>;
 }
}

/** «Ferdig artikkel»: the Norwegian article as it leaves the app, with Kopier and Lagre som Word. Never changes the article. */
export function FinishedArticlePreview({ project, onClose }: { project: Project; onClose: () => void }) {
 const article = useMemo(() => finishedArticle(project), [project]);
 const session = useMemo(() => crypto.randomUUID(), []);
 const pictureItems = useMemo(() => article.items.filter((item): item is FinishedPicture => item.type === 'picture'), [article]);
 // A picture without any usable address can't be fetched: it is failed from the start.
 const [pictures, setPictures] = useState<Record<string, FinishedPictureUpdate>>(() => Object.fromEntries(pictureItems.filter(p => !p.candidates.length).map(p => [p.id, { session, id: p.id, state: 'failed' } as FinishedPictureUpdate])));
 const [phase, setPhase] = useState<'idle' | 'waiting' | 'saving'>('idle');
 const [status, setStatus] = useState<{ text: string; error?: boolean }>();
 const picturesRef = useRef(pictures); picturesRef.current = pictures;
 const waiters = useRef<(() => void)[]>([]);
 const closed = useRef(false);
 const closeRef = useRef(onClose); closeRef.current = onClose;
 useEffect(() => {
  closed.current = false;
  const unsubscribe = window.desktop.onFinishedPicture?.(update => { if (update.session === session) setPictures(current => ({ ...current, [update.id]: update })); });
  const wanted = pictureItems.filter(p => p.candidates.length).map(p => ({ id: p.id, candidates: p.candidates }));
  if (wanted.length) window.desktop.fetchFinishedPictures?.(session, wanted)?.catch(error => {
   if (!closed.current) setPictures(current => ({ ...current, ...Object.fromEntries(wanted.filter(p => !isFinal(current[p.id])).map(p => [p.id, { session, id: p.id, state: 'failed', error: errorText(error) } as FinishedPictureUpdate])) }));
  });
  return () => { closed.current = true; unsubscribe?.(); void window.desktop.closeFinishedPictures?.(session); };
 }, [session, pictureItems]);
 useEffect(() => {
  const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeRef.current(); };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
 }, []);
 const allFetched = (state: Record<string, FinishedPictureUpdate>) => pictureItems.every(p => isFinal(state[p.id]));
 useEffect(() => { if (allFetched(pictures)) { const ready = waiters.current; waiters.current = []; ready.forEach(resolve => resolve()); } }, [pictures]);
 const waitForPictures = () => new Promise<void>(resolve => { if (allFetched(picturesRef.current)) resolve(); else waiters.current.push(resolve); });

 async function copy() {
  try { await window.desktop.copyFinishedArticle(project, session); if (!closed.current) setStatus({ text: 'Kopiert til utklippstavlen.' }); }
  catch (error) { if (!closed.current) setStatus({ text: errorText(error), error: true }); }
 }
 async function saveWord() {
  setStatus(undefined);
  try {
   const token = await window.desktop.chooseWordFile(session, article.title);
   if (closed.current) return;
   // A cancelled dialog is reported in the footer (spec §6).
   if (!token) { setStatus({ text: 'Ingen Word-fil ble lagret.' }); return; }
   setPhase('waiting');
   await waitForPictures();
   if (closed.current) return;
   setPhase('saving');
   const converted: { id: string; data: Uint8Array }[] = [];
   for (const item of pictureItems) {
    const update = picturesRef.current[item.id];
    // A picture that can't be converted is left out; the save reports it as omitted.
    if (update?.state !== 'failed' && update?.mime === 'image/webp' && update.dataUrl) try { converted.push({ id: item.id, data: await webpToPNG(update.dataUrl) }); } catch { /* left out */ }
   }
   if (closed.current) return;
   const result = await window.desktop.saveWordFile(token, project, session, converted);
   if (closed.current) return;
   const note = result.omitted === 1 ? ' 1 bilde kom ikke med.' : result.omitted > 1 ? ` ${result.omitted} bilder kom ikke med.` : '';
   setStatus({ text: `Lagret: ${result.path}${note}` });
  } catch (error) { if (!closed.current) setStatus({ text: errorText(error), error: true }); }
  finally { if (!closed.current) setPhase('idle'); }
 }

 const busy = phase !== 'idle';
 const fetched = pictureItems.filter(p => isFinal(pictures[p.id])).length;
 const statusText = phase === 'waiting' ? `Henter bilder: ${fetched} av ${pictureItems.length} …` : phase === 'saving' ? 'Lagrer Word-filen …' : status?.text ?? '';
 return <div className="overlay"><section className="extraction-preview finished-preview" role="dialog" aria-modal="true" aria-label="Ferdig artikkel">
  <div className="preview-toolbar"><strong>Ferdig artikkel</strong></div>
  <div className="preview-scroll"><article className="newspaper">
   {article.empty ? <p className="preview-warning">Ingenting er oversatt ennå, så det er ingenting å kopiere.</p>
    : article.untranslated > 0 && <p className="preview-warning">{article.untranslated} tekstfelt er ikke oversatt og blir ikke med.</p>}
   {article.items.map(item => <Item key={item.id} item={item} pictures={pictures}/>)}
  </article></div>
  <div className="preview-toolbar finished-footer">
   <button data-help="finished-close" onClick={onClose}>Lukk</button>
   <p className={'finished-status' + (status?.error && !busy ? ' finished-error' : '')} role="status">{statusText}</p>
   <div className="actions">
    <button data-help="finished-save-word" disabled={article.empty || busy} onClick={() => void saveWord()}>Lagre som Word</button>
    <button className="new" data-help="finished-copy" disabled={article.empty || busy} onClick={() => void copy()}>Kopier</button>
   </div>
  </div>
 </section></div>;
}
