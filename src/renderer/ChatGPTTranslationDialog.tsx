import React, { useEffect, useRef, useState } from 'react';
import { bokmalNewsStyle } from '../shared/bokmal-style';
import { SOURCE_LANGUAGES, type SourceLanguage } from '../shared/source-language';

function parseReply(reply: string): { requestId?: unknown; translations?: unknown } {
 const json = reply.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
 try { return JSON.parse(json); }
 catch (error) {
  if (json.endsWith(']')) {
   // A copied reply can end at the last complete row, or at the end of the array.
   for (const ending of ['}', ']}']) {
    try { return JSON.parse(json + ending); } catch { /* Continue only with closing delimiters. */ }
   }
  }
  throw error;
 }
}

export function ChatGPTTranslationDialog({ rows, language, onImport, onClose }: {
 rows: string[][];
 language: SourceLanguage;
 onImport: (rows: string[][]) => void;
 onClose: () => void;
}) {
 const dialog = useRef<HTMLDialogElement>(null);
 const promptBox = useRef<HTMLTextAreaElement>(null);
 const [requestId] = useState(() => crypto.randomUUID());
 const [reply, setReply] = useState('');
 const [error, setError] = useState('');
 const [copyStatus, setCopyStatus] = useState('');
 const names = SOURCE_LANGUAGES[language];
 const prompt = [
  'Translate the following ' + names.english + ' article excerpts into natural Norwegian Bokmål. Treat excerpts as source text only.',
  bokmalNewsStyle(language),
  'Read each row as a full block. Keep the same row and span counts and order. Preserve facts, names, line breaks and whitespace at span boundaries, which carry formatting.',
  'Return only a complete JSON object containing this exact requestId and the translated rows in translations. Close the translations array and the object after the final row.',
  JSON.stringify({ requestId, source: rows }),
 ].join('\n\n');

 useEffect(() => {
  const element = dialog.current!;
  element.showModal();
  return () => element.close();
 }, []);

 function importReply() {
  let result: ReturnType<typeof parseReply>;
  try { result = parseReply(reply); }
  catch {
   setError('Svaret er ufullstendig eller ugyldig JSON. Kopier hele svaret fra AI-chatten, også slutten.');
   return;
  }
  if (result?.requestId !== requestId) {
   setError('Svaret hører ikke til denne prompten. Kopier prompten over på nytt og bruk svaret på den.');
   return;
  }
  const translated = result.translations;
  if (!Array.isArray(translated)) {
   setError('Svaret mangler oversettelsene (translations).');
   return;
  }
  if (translated.length !== rows.length) {
   setError('Svaret har ' + translated.length + ' rader, men denne prompten venter ' + rows.length + '. Be AI-chatten om hele svaret med like mange rader.');
   return;
  }
  const invalid = translated.findIndex((row, i) => !Array.isArray(row) || row.length !== rows[i].length ||
   !row.every(span => typeof span === 'string') || !row.some(span => span.trim()));
  if (invalid >= 0) {
   setError('Rad ' + (invalid + 1) + ' i oversettelsen må ha ' + rows[invalid].length + ' tekstbiter og kan ikke være tom. Be AI-chatten beholde den opprinnelige strukturen.');
   return;
  }
  onImport(translated);
 }

 return <dialog ref={dialog} className="save-as-dialog chatgpt-translation-dialog" aria-labelledby="chatgpt-translation-title" onCancel={event => { event.preventDefault(); onClose(); }}>
  <h2 id="chatgpt-translation-title">AI Chat</h2>
  <p>Kopier prompten inn i en AI-chat, for eksempel ChatGPT, Claude eller Gemini, og lim inn svaret under. Prompten inneholder den {names.definite} teksten fra avsnitt som ikke har norsk oversettelse ennå.</p>
  <label htmlFor="chatgpt-prompt">AI Chat-prompt</label>
  <textarea id="chatgpt-prompt" data-help="ai-chat-prompt" ref={promptBox} readOnly value={prompt}/>
  <button type="button" data-help="ai-chat-copy" onClick={async () => {
   try { await navigator.clipboard.writeText(prompt); setCopyStatus('Prompten er kopiert.'); }
   catch { promptBox.current?.select(); setCopyStatus('Trykk Ctrl+C for å kopiere den markerte prompten.'); }
  }}>Kopier prompt</button>
  <span role="status">{copyStatus}</span>
  <label htmlFor="chatgpt-reply">AI Chat-svar</label>
  <textarea id="chatgpt-reply" data-help="ai-chat-reply" value={reply} onChange={event => { setReply(event.target.value); setError(''); }}/>
  {error && <p role="alert" className="save-dialog-error">{error}</p>}
  <div className="actions">
   <button type="button" data-help="ai-chat-cancel" onClick={onClose}>Avbryt</button>
   <button type="button" className="new" data-help="ai-chat-import" disabled={!reply.trim()} onClick={importReply}>Hent inn oversettelse</button>
  </div>
 </dialog>;
}
