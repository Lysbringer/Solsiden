import React, { useEffect, useState } from 'react';
import type { UpdateState } from '../shared/types';

/** Live update state from the main process. Absent APIs (browser test mocks) yield undefined. */
export function useUpdateState(): UpdateState | undefined {
 const [state, setState] = useState<UpdateState>();
 useEffect(() => {
  const desktop = window.desktop;
  if (!desktop?.updateState || !desktop.onUpdateState) return;
  let live = true;
  const off = desktop.onUpdateState(next => { if (live) setState(next); });
  desktop.updateState().then(next => { if (live) setState(current => current ?? next); }).catch(() => {});
  return () => { live = false; off(); };
 }, []);
 return state;
}

const run = (action: () => Promise<unknown>) => { action().catch(() => { /* errors arrive as update state */ }); };

/** Compact notice above the article. Hidden until there is something to act on. */
export function UpdateBanner({ state }: { state?: UpdateState }) {
 const [dismissed, setDismissed] = useState<string>();
 if (!state) return null;
 const key = `${state.status}:${state.version ?? ''}`;
 if (dismissed === key) return null;
 const later = <button type="button" data-help="update-later" onClick={() => setDismissed(key)}>Senere</button>;
 if (state.status === 'available') return <div className="update-banner" role="status">
  <span>Solside {state.version} er tilgjengelig. Du har {state.currentVersion}.</span>
  <button type="button" className="new" data-help="update-download" onClick={() => run(window.desktop.downloadUpdate)}>Last ned</button>{later}
 </div>;
 if (state.status === 'downloading') return <div className="update-banner" role="status">
  <span>Laster ned Solside {state.version} … {state.percent ?? 0} %</span>
  <progress max={100} value={state.percent ?? 0} aria-label="Nedlasting av oppdateringen"/>
 </div>;
 if (state.status === 'ready') return <div className="update-banner" role="status">
  <span>Solside {state.version} er klar til å installeres. Lagre arbeidet ditt, og start på nytt.</span>
  <button type="button" className="new" data-help="update-install" onClick={() => run(window.desktop.installUpdate)}>Start på nytt for å oppdatere</button>{later}
 </div>;
 if (state.status === 'error' && state.failed !== 'check') return <div className="update-banner update-banner-error" role="alert">
  <span>{state.error}</span>
  {state.failed === 'download' && <button type="button" data-help="update-retry" onClick={() => run(window.desktop.downloadUpdate)}>Prøv nedlasting igjen</button>}
  {later}
 </div>;
 return null;
}

const describe = (s: UpdateState) => {
 switch (s.status) {
  case 'disabled': return 'Oppdateringer er slått av i Utviklerutgaven.';
  case 'idle': return 'Solside ser etter oppdateringer automatisk.';
  case 'checking': return 'Ser etter oppdateringer …';
  case 'none': return 'Solside er oppdatert.';
  case 'available': return `Versjon ${s.version} er tilgjengelig.`;
  case 'downloading': return `Laster ned versjon ${s.version} … ${s.percent ?? 0} %`;
  case 'ready': return `Versjon ${s.version} er lastet ned og klar til å installeres.`;
  case 'error': return s.error ?? 'Kunne ikke se etter oppdateringer.';
 }
};

/** Section inside the Settings dialog. */
export function UpdateSettings({ state }: { state?: UpdateState }) {
 if (!state) return null;
 const busy = state.status === 'checking' || state.status === 'downloading';
 return <div className="update-settings">
  <h3 className="settings-section-title">Oppdateringer</h3>
  <p>Installert versjon: <strong>{state.currentVersion}</strong></p>
  <p role="status">{describe(state)}{state.checkedAt && state.status !== 'checking' ? ` Sist sjekket ${new Date(state.checkedAt).toLocaleString('nb-NO')}.` : ''}</p>
  {state.status === 'downloading' && <progress max={100} value={state.percent ?? 0} aria-label="Nedlasting av oppdateringen"/>}
  {state.status !== 'disabled' && <div className="actions">
   {state.status === 'available' || (state.status === 'error' && state.failed === 'download')
    ? <button type="button" className="new" data-help="update-download" onClick={() => run(window.desktop.downloadUpdate)}>Last ned oppdatering</button>
    : state.status === 'ready'
     ? <button type="button" className="new" data-help="update-install" onClick={() => run(window.desktop.installUpdate)}>Start på nytt for å oppdatere</button>
     : <button type="button" data-help="update-check" disabled={busy} onClick={() => run(window.desktop.checkForUpdates)}>Se etter oppdateringer</button>}
  </div>}
 </div>;
}
