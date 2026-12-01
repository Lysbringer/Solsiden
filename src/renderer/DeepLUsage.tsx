import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { DeepLResult, DeepLUsage } from '../shared/types';

const format = (n: number) => n.toLocaleString('nb-NO');

export function DeepLUsageMeter({ refreshToken, onConnect }: { refreshToken: number; onConnect: () => void }) {
 const [usage, setUsage] = useState<DeepLUsage | null>(null);
 const [problem, setProblem] = useState<'missing' | 'rejected' | 'stale' | null>(null);
 const latest = useRef(0);
 const available = typeof window !== 'undefined' && typeof window.desktop?.deepLUsage === 'function';
 const load = useCallback(async () => {
  const load = window.desktop?.deepLUsage;
  if (typeof load !== 'function') return;
  const id = ++latest.current;
  let result: DeepLResult;
  try { result = await load.call(window.desktop); }
  catch { result = { ok: false, kind: 'network', message: '' }; }
  if (id !== latest.current) return;
  if (result.ok) { setUsage(result.usage); setProblem(null); }
  else if (result.kind === 'missing' || result.kind === 'rejected') { setUsage(null); setProblem(result.kind); }
  else setProblem('stale');
 }, []);
 useEffect(() => { void load(); }, [load, refreshToken]);
 useEffect(() => () => { latest.current++; }, []);
 if (!available) return <></>;
 if (problem === 'missing' || problem === 'rejected') {
  return <button type="button" className="deepl-usage-meter is-problem" data-help="deepl-usage" onClick={onConnect}>
   {problem === 'missing' ? 'DeepL er ikke koblet til – koble til nå' : 'DeepL-nøkkelen ble avvist – sjekk den i Innstillinger'}
  </button>;
 }
 if (!usage) return <button type="button" className="deepl-usage-meter" data-help="deepl-usage" onClick={() => void load()}>
  {problem === 'stale' ? 'DeepL: kunne ikke oppdatere' : 'DeepL: henter bruk …'}
 </button>;
 const ratio = usage.limit ? usage.count / usage.limit : null;
 const level = ratio === null ? '' : ratio >= 0.95 ? ' is-danger' : ratio >= 0.8 ? ' is-warning' : '';
 const label = usage.limit ? format(usage.count) + ' av ' + format(usage.limit) + ' tegn brukt' : format(usage.count) + ' tegn brukt denne perioden';
 return <button type="button" className={'deepl-usage-meter' + level} data-help="deepl-usage" onClick={() => void load()} title="Klikk for å oppdatere">
  <span className="deepl-usage-label">DeepL: {label}{problem === 'stale' ? ' (kunne ikke oppdatere)' : ''}</span>
  {ratio !== null && <span className="deepl-usage-bar" aria-hidden="true"><span style={{ width: Math.min(100, Math.round(ratio * 100)) + '%' }} /></span>}
 </button>;
}
