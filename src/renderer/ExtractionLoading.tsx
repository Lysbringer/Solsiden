import React from 'react';
export function Icon({name,size=16}:{name:'plus'|'up'|'down'|'search'|'download'|'word';size?:number}) {
 // 'search', 'download' and 'word' (a generic document with a W) sit side by side on the «Ferdig artikkel» button.
 const shape=name==='plus'?<path d="M12 5v14M5 12h14"/>
  :name==='search'?<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.3 15.3 5.2 5.2" strokeWidth="2.4"/></>
  :name==='download'?<path d="M12 4v10M7.5 9.5 12 14l4.5-4.5M5 15.5V19h14v-3.5"/>
  :name==='word'?<><path d="M6.5 3h8l4 4v14h-12z"/><path d="M14.5 3v4h4"/><path d="M9.3 11.5l1.5 6 1.7-4.6 1.7 4.6 1.5-6"/></>
  :<path d={name==='up'?'m6 15 6-6 6 6':'m6 9 6 6 6-6'}/>;
 return <svg className="ui-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{shape}</svg>;
}
export function ExtractionLoading({onCancel,cancelling}:{onCancel:()=>void;cancelling:boolean}) {
 return <div className="extraction-loading"><div className="loading-card"><div role="status" aria-live="polite"><svg className="loading-spinner" width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true"><circle cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="4" opacity=".16"/><path d="M24 4a20 20 0 0 1 20 20" stroke="currentColor" strokeWidth="4" strokeLinecap="round"/></svg><p>{'Henter artikkelen\u2026'}</p></div><small>Artikkelen du har åpen, blir ikke endret.</small><button data-help="extraction-cancel" onClick={onCancel} disabled={cancelling}>{cancelling?'Avbryter …':'Avbryt henting'}</button></div></div>;
}
