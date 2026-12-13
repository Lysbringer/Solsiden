import { errorText } from '../shared/error-text';
import React, { useEffect, useRef, useState } from 'react';
import type { SourceLanguage } from '../shared/source-language';

const LOADING = 'Laster DeepL …';

export function DeepLPanel({ source, language, onClose, onAccept, formatted }: {
 source: string; language: SourceLanguage; onClose: () => void; onAccept: (text: string) => void; formatted: boolean;
}) {
 const [status, setStatus] = useState(LOADING);
 const [reading, setReading] = useState(false);
 const [preview, setPreview] = useState<string>();
 const surface = useRef<HTMLDivElement>(null);
 const previewDialog = useRef<HTMLDialogElement>(null);
 const [id] = useState(() => crypto.randomUUID());

 useEffect(() => {
  const element = surface.current!;
  const workspace = element.closest('.article-editor')!;
  let active = true;
  let frame = 0;
  function bounds() {
   const area = element.getBoundingClientRect();
   const viewport = workspace.getBoundingClientRect();
   const x = Math.max(area.left, viewport.left);
   const y = Math.max(area.top, viewport.top);
   const covered = document.querySelector('dialog[open], .overlay, .extraction-loading');
   return {
    x, y,
    width: Math.max(0, Math.min(area.right, viewport.right) - x),
    height: covered ? 0 : Math.max(0, Math.min(area.bottom, viewport.bottom) - y),
   };
  }
  const initial = bounds();
  let last = JSON.stringify(initial);
  setStatus(LOADING);
  // A new language reopens DeepL with that language as the source.
  window.desktop.openDeepLPanel(id, source, initial, language).then(() => {
   if (active) setStatus('');
  }).catch(() => {
   if (active) setStatus('Kunne ikke laste DeepL. Sjekk nettforbindelsen, og lukk og åpne DeepL på nytt.');
  });
  function schedulePosition() {
   if (frame) return;
   frame = requestAnimationFrame(() => {
    frame = 0;
    const next = bounds();
    const serialized = JSON.stringify(next);
    if (last !== serialized) {
     last = serialized;
     window.desktop.positionDeepLPanel(id, next);
    }
   });
  }
  const resize = new ResizeObserver(schedulePosition);
  resize.observe(element);
  resize.observe(workspace);
  if (workspace.firstElementChild) resize.observe(workspace.firstElementChild);
  const overlays = new MutationObserver(schedulePosition);
  overlays.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
  window.addEventListener('scroll', schedulePosition, true);
  window.addEventListener('resize', schedulePosition);
  return () => {
   active = false;
   cancelAnimationFrame(frame);
   resize.disconnect();
   overlays.disconnect();
   window.removeEventListener('scroll', schedulePosition, true);
   window.removeEventListener('resize', schedulePosition);
   void window.desktop.closeDeepLPanel(id).catch(() => {});
  };
 }, [id, source, language]);

 useEffect(() => {
  const dialog = previewDialog.current;
  if (!dialog) return;
  dialog.showModal();
  return () => dialog.close();
 }, [preview]);

 async function readTranslation() {
  setReading(true);
  setStatus('');
  try { setPreview(await window.desktop.readDeepLTranslation(id)); }
  catch (error) { setStatus(errorText(error)); }
  finally { setReading(false); }
 }

 async function close(translation?: string) {
  const field = surface.current?.closest('.article-editor')?.querySelector<HTMLElement>('.deepl-active-row [data-side="translation"][contenteditable="true"]');
  try {
   await window.desktop.closeDeepLPanel(id);
   if (!surface.current?.isConnected) return;
   if (translation) onAccept(translation);
   onClose();
   requestAnimationFrame(() => field?.focus());
  } catch {
   setStatus('Kunne ikke lukke DeepL. Prøv igjen.');
  }
 }

 return <section className="deepl-row-panel" aria-label="DeepL-oversetter" aria-busy={status === LOADING}
  onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}>
  <div className="deepl-row-toolbar">
   {status && <p role="status">{status}</p>}
   <div className="deepl-row-actions">
    <button type="button" className="deepl-action-bar" data-deepl-close="" data-help="deepl-close" onClick={() => void close()}>Lukk DeepL</button>
    <button type="button" className="deepl-action-bar" data-help="deepl-use-translation" disabled={reading || status === LOADING} onClick={readTranslation}>
     {reading ? 'Henter oversettelsen …' : 'Bruk denne oversettelsen'}
    </button>
   </div>
  </div>
  <div className="deepl-row-surface" ref={surface}/>
  {preview && <dialog ref={previewDialog} className="save-as-dialog deepl-translation-preview" aria-label="Forhåndsvis oversettelsen fra DeepL"
   onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}
   onCancel={event => { event.preventDefault(); setPreview(undefined); }}>
   <h2>Forhåndsvis oversettelsen fra DeepL</h2>
   <p lang="nb" className="deepl-preview-text">{preview}</p>
   {formatted && <p>Hvis du bruker denne teksten, forsvinner formateringen og lenkene i feltet.</p>}
   <div className="actions">
    <button autoFocus type="button" data-help="deepl-preview-cancel" onClick={() => setPreview(undefined)}>Avbryt</button>
    <button type="button" className="new" data-help="deepl-preview-replace" onClick={() => void close(preview)}>Erstatt norsk tekst</button>
   </div>
  </dialog>}
 </section>;
}
