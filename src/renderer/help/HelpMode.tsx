import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fallbackHelp, helpTexts } from './help-texts';
export { helpTexts } from './help-texts';
const BANNER = 'Hjelpemodus er på – klikk på en knapp eller et felt for å få forklaring. Trykk ESC for å avslutte.';
const INTERACTIVE = 'button, input, select, textarea, [contenteditable="true"], [role="button"], a';
const EVENTS = ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'submit', 'keydown', 'keyup'] as const;
interface Bubble { id: string | null; rect: DOMRect }
export function useHelpMode() {
 const [active, setActive] = useState(false);
 const toggle = useCallback(() => setActive(v => !v), []);
 const exit = useCallback(() => setActive(false), []);
 return { active, toggle, exit };
}
export function HelpToggle({ active, onToggle }: { active: boolean; onToggle: () => void }) {
 return <button type="button" className={`help-toggle${active ? ' active' : ''}`} aria-label="Hjelpemodus" aria-pressed={active} title="Hjelpemodus" data-help-ui="" onClick={onToggle}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5" /><path d="M12 17.5h.01" /></svg></button>;
}
function warnMissing() {
 const dev = (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV;
 if (!dev) return;
 const missing = [...document.querySelectorAll(INTERACTIVE)].filter(e => !e.closest('[data-help], [data-help-ui]'));
 if (missing.length) console.warn(`Hjelpemodus: ${missing.length} interaktive elementer mangler data-help`, missing);
}
export function HelpLayer({ active, onExit, onActivate }: { active: boolean; onExit: () => void; onActivate?: () => void }) {
 const [bubble, setBubble] = useState<Bubble | null>(null);
 const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
 const bubbleRef = useRef<Bubble | null>(null);
 const exitRef = useRef(onExit); exitRef.current = onExit;
 const activateRef = useRef(onActivate); activateRef.current = onActivate;
 const el = useRef<HTMLDivElement>(null);
 const topRef = useRef<HTMLDivElement>(null);
 const bannerRef = useRef<HTMLDivElement>(null);
 useLayoutEffect(() => {
  if (!active) return;
  const raise = () => { for (const n of [topRef.current, bannerRef.current, el.current]) { try { if (!n) continue; if (n.matches(':popover-open')) n.hidePopover(); n.showPopover(); } catch { /* fixed positioning fallback */ } } };
  raise();
  // a dialog opened later lands above earlier top-layer elements, so raise ours again
  const mo = new MutationObserver(ms => { if (ms.some(m => (m.target as Element).tagName === 'DIALOG')) raise(); });
  mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  return () => mo.disconnect();
 }, [active]);
 const show = (b: Bubble | null) => { bubbleRef.current = b; setBubble(b); setPos(null); };
 useEffect(() => {
  if (!active) { show(null); return; }
  document.documentElement.classList.add('help-mode');
  activateRef.current?.();
  warnMissing();
  const explain = (t: Element | null) => {
   const target = t?.closest('[data-help]') ?? t?.closest(INTERACTIVE) ?? null;
   if (!target) { show(null); return; }
   show({ id: target.getAttribute('data-help'), rect: target.getBoundingClientRect() });
  };
  const handler = (e: Event) => {
   const target = e.target instanceof Element ? e.target : null;
   if (e.type === 'keydown' && (e as KeyboardEvent).key === 'Escape') {
    e.preventDefault(); e.stopImmediatePropagation();
    if (bubbleRef.current) show(null); else exitRef.current();
    return;
   }
   if (target?.closest('[data-help-ui]')) return;
   if (e.type === 'keydown' || e.type === 'keyup') {
    const k = e as KeyboardEvent;
    const activation = k.key === 'Enter' || k.key === ' ' || k.key === 'Spacebar';
    if (k.key === 'Tab' || ['Shift', 'Control', 'Alt', 'Meta'].includes(k.key)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type === 'keydown' && activation && !k.repeat) explain(target);
    return;
   }
   e.preventDefault(); e.stopImmediatePropagation();
   if (e.type === 'click') explain(target);
  };
  for (const n of EVENTS) window.addEventListener(n, handler, true);
  return () => { for (const n of EVENTS) window.removeEventListener(n, handler, true); document.documentElement.classList.remove('help-mode'); show(null); };
 }, [active]);
 useLayoutEffect(() => {
  const node = el.current;
  if (!node || !bubble) return;
  try { if (!node.matches(':popover-open')) node.showPopover(); } catch { /* popover unsupported: fixed positioning still works */ }
  const { width, height } = node.getBoundingClientRect(), r = bubble.rect, gap = 8, m = 8;
  let top = r.bottom + gap;
  if (top + height > innerHeight - m) top = Math.max(m, r.top - gap - height);
  const left = Math.min(Math.max(m, r.left), Math.max(m, innerWidth - width - m));
  setPos({ left, top: Math.min(top, Math.max(m, innerHeight - height - m)) });
 }, [bubble]);
 if (!active) return null;
 const text = bubble ? (bubble.id && helpTexts[bubble.id]) || fallbackHelp : null;
 return <>
  <div ref={topRef} className="help-frame" aria-hidden="true" {...{ popover: 'manual' }} />
  <div ref={bannerRef} className="help-banner" role="status" data-help-ui="" {...{ popover: 'manual' }}>{BANNER}</div>
  {bubble && text && <div ref={el} className="help-bubble" role="tooltip" data-help-ui="" {...{ popover: 'manual' }} style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}><strong>{text.title}</strong><p>{text.body}</p></div>}
 </>;
}
