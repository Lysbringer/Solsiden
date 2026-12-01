import React from 'react';
import { createRoot } from 'react-dom/client';
import { DeepLGuide } from '../../../src/renderer/DeepLGuide';
import '../../../src/renderer/style.css';
const w = window as any;
w.log = [];
w.nextResult = { ok: true, usage: { count: 1200, limit: 500000 } };
w.desktop = {
 openDeepLPage: async (url: string) => { w.log.push(['open', url]); },
 verifyAndSaveDeepLKey: async (key: string) => { w.log.push(['verify', key]); return w.nextResult; },
 saveDeepLKeyUnverified: async (key: string) => { w.log.push(['unverified', key]); }
};
function Host() {
 const [open, setOpen] = React.useState(true);
 return open ? <DeepLGuide onClose={() => { w.log.push(['close']); setOpen(false); }} onConnected={usage => w.log.push(['connected', usage])} /> : <p>Lukket</p>;
}
createRoot(document.getElementById('root')!).render(<Host />);
