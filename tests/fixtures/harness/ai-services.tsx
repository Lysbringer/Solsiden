import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/renderer/style.css';
import { AIServicesSettings } from '../../../src/renderer/AIServicesSettings';
import { AITranslateMenu } from '../../../src/renderer/AITranslateMenu';

const w = window as any;
w.calls = [];
w.picked = [];
w.changed = 0;
w.modelsFail = new URLSearchParams(location.search).get('models') === 'fail';
const services = [
 { id: 'OpenAI', label: 'OpenAI', configured: false, model: 'gpt-5.4', defaultModel: 'gpt-5.4' },
 { id: 'Anthropic', label: 'Claude', configured: true, model: 'claude-opus-5-5', defaultModel: 'claude-opus-5-5' },
 { id: 'xAI', label: 'Grok', configured: false, model: 'grok-4.7', defaultModel: 'grok-4.7' },
];
w.desktop = {
 aiServices: async () => structuredClone(services),
 saveAIService: async (id: string, key: string, model: string) => { w.calls.push(['save', id, key, model]); },
 removeAIService: async (id: string) => { w.calls.push(['remove', id]); },
 aiModels: async (id: string) => { if (w.modelsFail) throw new Error('Ingen nøkkel'); return ['model-a', 'model-b']; },
};
function Page() {
 const [list, setList] = useState<any[]>([]);
 React.useEffect(() => { w.desktop.aiServices().then(setList); }, []);
 return <>
  <section><AIServicesSettings onChanged={() => { w.changed++; }}/></section>
  <section id="menu-configured"><AITranslateMenu services={list} disabled={false} onPick={id => w.picked.push(id)}/></section>
  <section id="menu-none"><AITranslateMenu services={list.map(s => ({ ...s, configured: false }))} disabled={false} onPick={() => {}}/></section>
 </>;
}
createRoot(document.getElementById('root')!).render(<Page/>);
