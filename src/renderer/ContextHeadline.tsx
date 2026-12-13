import { errorText } from '../shared/error-text';
import React, { useRef, useState } from 'react';
import type { Inline } from '../shared/project';
import type { SourceLanguage } from '../shared/source-language';

export function ContextHeadline({ headline, context, language, onAccept }: {
 headline: Inline[];
 context: string;
 language: SourceLanguage;
 onAccept: (headline: Inline[]) => void;
}) {
 const input = JSON.stringify([headline, context, language]);
 const latestInput = useRef(input);
 latestInput.current = input;
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 const [suggestion, setSuggestion] = useState<{ input: string; headline: Inline[] }>();
 const candidate = suggestion?.input === input ? suggestion.headline : undefined;

 async function suggest() {
  if (busy) return;
  setBusy(true);
  setSuggestion(undefined);
  setError('');
  try {
   const translated = await window.desktop.suggestDeepLHeadline(headline, context, language);
   if (latestInput.current === input) setSuggestion({ input, headline: translated });
  } catch (error) {
   if (latestInput.current === input) setError(errorText(error));
  } finally {
   setBusy(false);
  }
 }

 return <div className="context-headline">
  {!candidate && <button type="button" data-help="headline-suggest" disabled={busy} onClick={() => void suggest()}>
   {busy ? 'Foreslår tittel …' : 'Foreslå tittel ut fra sammenhengen'}
  </button>}
  {error && <p role="alert">{error}</p>}
  {candidate && <section aria-label="Foreslått tittel på bokmål">
   <strong>Foreslått tittel på bokmål</strong>
   <p lang="nb">{candidate.map(span => span.text).join('')}</p>
   <div className="context-headline-actions">
    <button type="button" data-help="headline-use" aria-label="Bruk foreslått tittel" onClick={() => { onAccept(candidate); setSuggestion(undefined); }}>
     <span aria-hidden="true">✓</span> Bruk tittel
    </button>
    <button type="button" data-help="headline-decline" onClick={() => setSuggestion(undefined)}>Avslå</button>
   </div>
  </section>}
 </div>;
}
