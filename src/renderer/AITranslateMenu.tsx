import { useEffect, useRef, useState } from 'react';
import type { AIServiceId, AIServiceInfo } from '../shared/types';

export function AITranslateMenu({ services, disabled, onPick }: { services: AIServiceInfo[]; disabled: boolean; onPick: (id: AIServiceId) => void }) {
 const [open, setOpen] = useState(false);
 const box = useRef<HTMLDivElement>(null);
 const configured = services.filter(s => s.configured);
 useEffect(() => {
  if (!open) return;
  const close = (event: Event) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
  const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
  document.addEventListener('mousedown', close);
  document.addEventListener('keydown', escape);
  return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', escape); };
 }, [open]);
 if (!configured.length) return null;
 return <div className="ai-translate-menu" ref={box}>
  <button type="button" data-help="ai-translate-menu" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>Oversett med annen AI</button>
  {open && <div role="menu" aria-label="Velg AI-tjeneste" data-help="ai-translate-menu">
   {configured.map(s => <button key={s.id} type="button" role="menuitem" onClick={() => { setOpen(false); onPick(s.id); }}>{s.label}</button>)}
  </div>}
 </div>;
}
