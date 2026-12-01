import { createRoot } from 'react-dom/client';
import { HelpLayer, HelpToggle, helpTexts, useHelpMode } from '../../../src/renderer/help/HelpMode';
import '../../../src/renderer/style.css';
(window as any).saves = 0;
(window as any).acted = 0;
helpTexts.save = { title: 'Lagre-knappen', body: 'Lagrer artikkelen din.' };
function Harness() {
 const help = useHelpMode();
 return <>
  <HelpToggle active={help.active} onToggle={help.toggle} />
  <button data-help="save" onClick={() => { (window as any).saves++; }}>Lagre</button>
  <input aria-label="Felt" />
  <button>Uten tekst</button>
  <dialog open style={{ position: 'fixed', top: 120, left: 80, zIndex: 5 }}><button data-help="save">Dialogknapp</button></dialog>
  <div tabIndex={0} aria-label="Region" onKeyDown={e => { if (e.key === 'a') (window as any).acted++; }}>Region</div>
  <select aria-label="Valg" data-help="save"><option>A</option><option>B</option></select>
  <dialog id="modal"><button data-help="save">Modalknapp</button></dialog>
  <HelpLayer active={help.active} onExit={help.exit} />
 </>;
}
createRoot(document.getElementById('root')!).render(<Harness />);
