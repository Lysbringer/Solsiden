import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/renderer/style.css';
import { DeepLUsageMeter } from '../../../src/renderer/DeepLUsage';

const w = window as any;
let current: any = { ok: true, usage: { count: 312000, limit: 500000 } };
w.usageCalls = 0; w.connectCalls = 0;
w.desktop = { deepLUsage: async () => { w.usageCalls++; return structuredClone(current); } };
w.setUsage = (result: any) => { current = result; };
function Harness() {
 const [token, setToken] = useState(0);
 w.bump = () => setToken(t => t + 1);
 w.refresh = () => setToken(t => t + 1);
 return <DeepLUsageMeter refreshToken={token} onConnect={() => { w.connectCalls++; }} />;
}
w.removeApi = () => { delete w.desktop.deepLUsage; w.bump(); };
createRoot(document.getElementById('root')!).render(<Harness />);
w.harnessReady = true;
