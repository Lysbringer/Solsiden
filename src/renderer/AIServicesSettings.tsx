import { errorText } from '../shared/error-text';
import { useEffect, useState } from 'react';
import type { AIServiceId, AIServiceInfo } from '../shared/types';

const fallback: AIServiceInfo[] = [
 { id: 'OpenAI', label: 'OpenAI', configured: false, model: 'gpt-5.4', defaultModel: 'gpt-5.4' },
 { id: 'Anthropic', label: 'Claude', configured: false, model: 'claude-opus-5-5', defaultModel: 'claude-opus-5-5' },
 { id: 'xAI', label: 'Grok', configured: false, model: 'grok-4.7', defaultModel: 'grok-4.7' },
];

function ServiceRow({ info, onChanged }: { info: AIServiceInfo; onChanged: () => void }) {
 const [key, setKey] = useState(''), [model, setModel] = useState(info.model), [models, setModels] = useState<string[]>([]);
 const [status, setStatus] = useState(''), [problem, setProblem] = useState(false), [busy, setBusy] = useState(false);
 const listId = 'ai-models-' + info.id;
 useEffect(() => { setModel(info.model); }, [info.model]);
 useEffect(() => {
  let current = true;
  if (!info.configured || !window.desktop?.aiModels) { setModels([]); return; }
  window.desktop.aiModels(info.id).then(
   list => { if (current) { setModels(list); setStatus(''); setProblem(false); } },
   () => { if (current) { setModels([]); setProblem(true); setStatus('Kunne ikke hente modeller. Du kan skrive modellnavnet selv.'); } },
  );
  return () => { current = false; };
 }, [info.id, info.configured]);
 const run = async (action: () => Promise<void>, done: string) => {
  setBusy(true);
  try { await action(); setKey(''); setProblem(false); setStatus(done); onChanged(); }
  catch (error) { setProblem(true); setStatus(errorText(error)); }
  finally { setBusy(false); }
 };
 const desktop = window.desktop;
 return <details role="group" aria-label={info.label} className="ai-service">
  <summary data-help="ai-service-toggle"><span className="ai-service-name">{info.label}</span>
   <span className={info.configured ? "ai-service-state is-on" : "ai-service-state"}>{info.configured ? "Nøkkel lagret" : "Ikke lagt til"}</span></summary>
  <div className="ai-service-body">
  <label>Nøkkel<input type="password" autoComplete="off" data-help="ai-service-key" value={key}
   placeholder={info.configured ? 'Nøkkel lagret · la stå tom for å beholde' : 'Lim inn API-nøkkel'} onChange={e => setKey(e.target.value)}/></label>
  <label>Modellnavn<input type="text" list={listId} autoComplete="off" spellCheck={false} data-help="ai-service-model" value={model}
   placeholder={info.defaultModel} onChange={e => setModel(e.target.value)}/></label>
  <datalist id={listId}>{models.map(m => <option key={m} value={m}/>)}</datalist>
  {status && <small role="status" className={problem ? 'ai-service-problem' : undefined}>{status}</small>}
  <div className="actions">
   {info.configured && <button type="button" data-help="ai-service-remove" disabled={busy || !desktop?.removeAIService}
    onClick={() => run(() => desktop.removeAIService(info.id), 'Fjernet.')}>Fjern</button>}
   <button type="button" className="new" data-help="ai-service-save" disabled={busy || !desktop?.saveAIService || (!info.configured && !key.trim())}
    onClick={() => run(() => desktop.saveAIService(info.id as AIServiceId, key, model), 'Lagret.')}>Lagre</button>
  </div>
  </div>
 </details>;
}

/** Section inside the Settings dialog. */
export function AIServicesSettings({ onChanged }: { onChanged: () => void }) {
 const [services, setServices] = useState<AIServiceInfo[]>(fallback);
 const reload = () => { window.desktop?.aiServices?.().then(setServices, () => {}); };
 useEffect(reload, []);
 return <section role="region" aria-label="Andre AI-tjenester" className="ai-services">
  <h3 className="settings-section-title">Andre AI-tjenester</h3>
  <p>Valgfritt. Åpne en tjeneste for å legge inn nøkkel og velge modell. Nøkler lagres kryptert av Windows, utenfor prosjektene dine.</p>
  {services.map(info => <ServiceRow key={info.id} info={info} onChanged={() => { reload(); onChanged(); }}/>)}
 </section>;
}
