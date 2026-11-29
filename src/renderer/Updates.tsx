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
 const later = <button type="button" onClick={() => setDismissed(key)}>Later</button>;
 if (state.status === 'available') return <div className="update-banner" role="status">
  <span>Solside {state.version} is available. You have {state.currentVersion}.</span>
  <button type="button" className="new" onClick={() => run(window.desktop.downloadUpdate)}>Download</button>{later}
 </div>;
 if (state.status === 'downloading') return <div className="update-banner" role="status">
  <span>Downloading Solside {state.version}… {state.percent ?? 0}%</span>
  <progress max={100} value={state.percent ?? 0} aria-label="Update download progress"/>
 </div>;
 if (state.status === 'ready') return <div className="update-banner" role="status">
  <span>Solside {state.version} is ready to install. Save your work, then restart.</span>
  <button type="button" className="new" onClick={() => run(window.desktop.installUpdate)}>Restart to update</button>{later}
 </div>;
 if (state.status === 'error' && state.failed !== 'check') return <div className="update-banner update-banner-error" role="alert">
  <span>{state.error}</span>
  {state.failed === 'download' && <button type="button" onClick={() => run(window.desktop.downloadUpdate)}>Retry download</button>}
  {later}
 </div>;
 return null;
}

const describe = (s: UpdateState) => {
 switch (s.status) {
  case 'disabled': return 'Update checks are off in Developer Edition.';
  case 'idle': return 'Solside checks for updates automatically.';
  case 'checking': return 'Checking for updates…';
  case 'none': return 'Solside is up to date.';
  case 'available': return `Version ${s.version} is available.`;
  case 'downloading': return `Downloading version ${s.version}… ${s.percent ?? 0}%`;
  case 'ready': return `Version ${s.version} is downloaded and ready to install.`;
  case 'error': return s.error ?? 'The update check failed.';
 }
};

/** Section inside the Settings dialog. */
export function UpdateSettings({ state }: { state?: UpdateState }) {
 if (!state) return null;
 const busy = state.status === 'checking' || state.status === 'downloading';
 return <div className="update-settings">
  <h3 className="settings-section-title">Updates</h3>
  <p>Installed version: <strong>{state.currentVersion}</strong></p>
  <p role="status">{describe(state)}{state.checkedAt && state.status !== 'checking' ? ` Last checked ${new Date(state.checkedAt).toLocaleString()}.` : ''}</p>
  {state.status === 'downloading' && <progress max={100} value={state.percent ?? 0} aria-label="Update download progress"/>}
  {state.status !== 'disabled' && <div className="actions">
   {state.status === 'available' || (state.status === 'error' && state.failed === 'download')
    ? <button type="button" className="new" onClick={() => run(window.desktop.downloadUpdate)}>Download update</button>
    : state.status === 'ready'
     ? <button type="button" className="new" onClick={() => run(window.desktop.installUpdate)}>Restart to update</button>
     : <button type="button" disabled={busy} onClick={() => run(window.desktop.checkForUpdates)}>Check for updates</button>}
  </div>}
 </div>;
}
