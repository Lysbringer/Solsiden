import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export const WELCOME_GUIDE_HIDDEN_KEY = 'solside.welcomeGuideHidden';

export function welcomeGuideHidden(): boolean {
 try { return localStorage.getItem(WELCOME_GUIDE_HIDDEN_KEY) === 'true'; }
 catch { return false; }
}

export function setWelcomeGuideHidden(hidden: boolean): void {
 try {
  if (hidden) localStorage.setItem(WELCOME_GUIDE_HIDDEN_KEY, 'true');
  else localStorage.removeItem(WELCOME_GUIDE_HIDDEN_KEY);
 } catch { /* The guide still works when storage is unavailable. */ }
}

type Size = { width: number; height: number };
type Position = { left: number; top: number };
export type Rect = Position & Size;

const margin = 16;
const gap = 12;
const padding = 6;
const minCardHeight = 200;

function clamp(value: number, min: number, max: number) {
 return Math.min(Math.max(value, min), Math.max(min, max));
}

export function placeCard(hole: Rect | null, card: Size, viewport: Size): Position {
 if (!hole) return {
  left: Math.max(margin, (viewport.width - card.width) / 2),
  top: Math.max(margin, (viewport.height - card.height) / 2)
 };

 const maxLeft = viewport.width - margin - card.width;
 const maxTop = viewport.height - margin - card.height;
 const right = hole.left + hole.width;
 const bottom = hole.top + hole.height;
 const alignedLeft = clamp(hole.left, margin, maxLeft);
 const alignedTop = clamp(hole.top, margin, maxTop);

 const below = bottom + gap;
 if (below <= maxTop) return { left: alignedLeft, top: below };
 const above = hole.top - gap - card.height;
 if (above >= margin) return { left: alignedLeft, top: above };
 const besideRight = right + gap;
 if (besideRight <= maxLeft) return { left: besideRight, top: alignedTop };
 const besideLeft = hole.left - gap - card.width;
 if (besideLeft >= margin) return { left: besideLeft, top: alignedTop };

 return {
  left: clamp(right - margin - card.width, margin, maxLeft),
  top: clamp(bottom - margin - card.height, margin, maxTop)
 };
}

const usageTarget = '.editor-status [data-help="deepl-usage"]';
const workspaceTarget = '.article-workspace-shell';
export const welcomeSteps: { title: string; text: string; connectedText?: string; target: string }[] = [
 {
  title: 'Koble til DeepL',
  text: 'DeepL er hovedmetoden for oversettelse i Solside. Trykk på lenken her nede for å legge inn DeepL-nøkkelen din. Du gjør det bare én gang – Solside husker nøkkelen.',
  connectedText: 'DeepL er hovedmetoden for oversettelse i Solside. Nøkkelen din er allerede lagt inn, og Solside husker den, så du trenger ikke gjøre dette igjen.',
  target: usageTarget
 },
 {
  title: 'Se forbruket',
  text: 'Når nøkkelen er lagt inn, ser du her hvor mange tegn du har brukt av DeepL-kvoten din.',
  target: usageTarget
 },
 {
  title: 'Hent artikkelen',
  text: 'Lim inn nettadressen til den engelske artikkelen og trykk «Last inn artikkel». Sammenlign forhåndsvisningen med den opprinnelige artikkelen og sjekk at alt kom med, som ingress, mellomtitler og bildetekster. Solside er ny og ikke grundig testet ennå, så noen nettsteder og artikkeltyper kan gi feil. Trykk «Godta artikkelen» når alt stemmer.',
  target: 'section.url'
 },
 {
  title: 'Oversett',
  text: 'Trykk «Oversett med DeepL» for å oversette alle tomme norske felt på én gang.',
  target: '[data-help="deepl-translate"]'
 },
 {
  title: 'Les gjennom',
  text: 'Her står originalen til venstre og oversettelsen til høyre, avsnitt for avsnitt. Les gjennom og rett det som trengs. Du kan skrive rett i feltene. Vil du ha andre ordvalg, klikker du i et avsnitt og trykker «Åpne i DeepL» under det. Der kan du klikke på et ord i DeepLs oversettelse for å se alternativer, og «Bruk denne oversettelsen» setter teksten inn i det norske feltet.',
  target: workspaceTarget
 },
 {
  title: 'Lagre',
  text: 'Solside lagrer ikke av seg selv. Trykk «Lagre» for å ta vare på artikkelen i artikkelbiblioteket på denne maskinen.',
  target: '[data-help="article-save"]'
 },
 {
  title: 'Last ned Word-filen',
  text: 'Når artikkelen er ferdig, trykker du her for å se den ferdige artikkelen. Der velger du «Lagre som Word» for å laste ned Word-filen.',
  target: '[data-help="finished-article"]'
 }
];

const welcomeText = 'Solside hjelper deg å oversette engelske artikler til norsk bokmål. Denne guiden viser deg hvordan, steg for steg. Du finner den igjen under Innstillinger.';

function readHole(selector: string, viewport: Size): Rect | null {
 const target = document.querySelector(selector);
 if (!target || getComputedStyle(target).visibility !== 'visible') return null;
 let rect = target.getBoundingClientRect();
 if (!rect.width || !rect.height) return null;

 // A long title or an update banner can push the footer beyond the window.
 const above = rect.top < 0 && scrollY > 0;
 const below = rect.bottom > viewport.height && Math.ceil(scrollY + viewport.height) < document.documentElement.scrollHeight;
 if (above || below) {
  target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  rect = target.getBoundingClientRect();
 }
 if (rect.bottom <= 0 || rect.top >= viewport.height || rect.right <= 0 || rect.left >= viewport.width) return null;
 const { left, top, width, height } = rect;
 return { left: left - padding, top: top - padding, width: width + 2 * padding, height: height + 2 * padding };
}

function cardHeightLimit(hole: Rect, width: number, viewport: Size): number | undefined {
 const beside = Math.max(hole.left, viewport.width - hole.left - hole.width) - margin - gap;
 if (beside >= width) return undefined;
 const above = hole.top - margin - gap;
 const below = viewport.height - hole.top - hole.height - margin - gap;
 const room = Math.max(above, below);
 return room >= minCardHeight ? room : undefined;
}

function sameHole(a: Rect | null, b: Rect | null) {
 return a === b || (a !== null && b !== null && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height);
}

type Layout = { hole: Rect | null; card: Position & { maxHeight?: number } };

export function WelcomeGuide({ onClose }: { onClose: () => void }): React.JSX.Element {
 const dialog = useRef<HTMLDialogElement>(null);
 const card = useRef<HTMLDivElement>(null);
 const primary = useRef<HTMLButtonElement>(null);
 const [step, setStep] = useState(0);
 const [hidden, setHidden] = useState(welcomeGuideHidden);
 const [connected, setConnected] = useState(false);
 const [layout, setLayout] = useState<Layout>();
 const lastLayout = useRef<Layout>(null);
 const current = step === 0 ? undefined : welcomeSteps[step - 1];
 const last = step === welcomeSteps.length;

 useLayoutEffect(() => {
  const element = dialog.current!;
  const left = scrollX;
  const top = scrollY;
  element.showModal();
  return () => {
   element.close();
   if (scrollX !== left || scrollY !== top) window.scrollTo({ left, top, behavior: 'instant' });
  };
 }, []);

 useEffect(() => {
  let active = true;
  async function checkDeepL() {
   try {
    const result = await window.desktop?.deepLUsage?.();
    if (active && result) setConnected(result.ok || (result.kind !== 'missing' && result.kind !== 'rejected'));
   } catch { /* Keep the connection instructions if the check fails. */ }
  }
  void checkDeepL();
  return () => { active = false; };
 }, []);

 useLayoutEffect(() => {
  const cardElement = card.current!;
  let frame: number;
  function measure() {
   const viewport = { width: innerWidth, height: innerHeight };
   const hole = current ? readHole(current.target, viewport) : null;
   const { width, height } = cardElement.getBoundingClientRect();
   const maxHeight = hole && current?.target !== workspaceTarget ? cardHeightLimit(hole, width, viewport) : undefined;
   const position = placeCard(hole, { width, height: Math.min(height, maxHeight ?? height) }, viewport);
   const previous = lastLayout.current;
   if (!previous || !sameHole(hole, previous.hole) || position.left !== previous.card.left || position.top !== previous.card.top
    || maxHeight !== previous.card.maxHeight) {
    const next = { hole, card: { ...position, maxHeight } };
    lastLayout.current = next;
    setLayout(next);
   }
   frame = requestAnimationFrame(measure);
  }
  measure();
  return () => cancelAnimationFrame(frame);
 }, [current]);

 useLayoutEffect(() => { primary.current?.focus({ preventScroll: true }); }, [step]);

 function handleKeyDown(event: React.KeyboardEvent<HTMLDialogElement>) {
  event.stopPropagation();
  if (event.key !== 'Tab') return;
  event.preventDefault();
  const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('input, button'));
  const text = event.currentTarget.querySelector<HTMLElement>('.welcome-text');
  if (text && text.scrollHeight > text.clientHeight) controls.unshift(text);
  const index = controls.findIndex(control => control === document.activeElement);
  const next = event.shiftKey ? (index > 0 ? index - 1 : controls.length - 1) : (index + 1) % controls.length;
  controls[next]?.focus();
 }

 const text = current ? (connected ? current.connectedText ?? current.text : current.text) : welcomeText;
 return <dialog ref={dialog} className="welcome-guide" aria-label="Velkomstguide"
  onCancel={event => { event.preventDefault(); onClose(); }}
  onClose={event => { if (!event.currentTarget.open) onClose(); }}
  onKeyDown={handleKeyDown}>
  {layout?.hole
   ? <div className="welcome-hole" aria-hidden="true" style={layout.hole}/>
   : <div className="welcome-cover" aria-hidden="true"/>}
  <div ref={card} className="welcome-card" style={layout?.card}>
   <div className="welcome-copy" aria-live="polite" aria-atomic="true">
    {current && <p className="welcome-step-count">Steg {step} av {welcomeSteps.length}</p>}
    <h2>{current?.title ?? 'Velkommen til Solside'}</h2>
    <p key={step} className="welcome-text" tabIndex={-1}>{text}</p>
   </div>
   <label data-help="welcome-hide">
    <input type="checkbox" checked={hidden} onChange={event => {
     const checked = event.target.checked;
     setWelcomeGuideHidden(checked);
     setHidden(checked);
    }}/>
    Ikke vis igjen
   </label>
   <div className="actions welcome-nav" onClickCapture={event => {
    // The second click may land on a different button if the card moved.
    if (event.detail > 1) event.stopPropagation();
   }}>
    {!last && <button type="button" data-help="welcome-close" onClick={onClose}>Lukk</button>}
    {current && <button type="button" data-help="welcome-back" onClick={() => setStep(step - 1)}>Forrige</button>}
    <button ref={primary} type="button" className="new" data-help={last ? 'welcome-done' : 'welcome-next'}
     onClick={last ? onClose : () => setStep(step + 1)}>{last ? 'Ferdig' : 'Neste'}</button>
   </div>
  </div>
 </dialog>;
}
