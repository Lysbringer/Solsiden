import { app, BrowserWindow, clipboard, ipcMain, dialog, Menu, safeStorage, session, shell, utilityProcess, WebContentsView } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import initSqlJs from 'sql.js';
import type { AIServiceId, AIServiceInfo, DeepLPanelBounds, DeepLResult, Project } from '../shared/types';
import { AI_SERVICES } from './ai-providers';
import { ExtractionRunner } from './extraction/runner';
import { ProjectStore } from './project-store';
import { suggestDeepLHeadline, translateWithDeepL } from './deepl';
import { createFinishedExport } from './finished-export';
import { FinishedPictures } from './finished-pictures';
import { UpdateController } from './update-controller';
import { isDeepLPageUrl } from './deepl-links';
import { createSettingsStore, SettingsKeyError, type SettingsStore } from './settings-store';
import { fetchDeepLUsage } from './deepl-usage';
import { feedbackEndpoint, sendFeedback } from './feedback';
import { SOURCE_LANGUAGES, sourceLanguage } from '../shared/source-language';
const appData = app.getPath('appData');
const testProfile = process.env.BOKMAL_TEST_USER_DATA;
const articleProfile = testProfile || path.join(appData, app.isPackaged ? 'Solside' : 'Solside Developer Edition');
const legacyProfile = path.join(appData, 'bokmal-desk');
// Stage a complete copy before switching profiles. Keep the old data for recovery.
if (!testProfile && app.isPackaged && !fs.existsSync(articleProfile) && fs.existsSync(legacyProfile)) {
 const staging = fs.mkdtempSync(path.join(appData, 'Solside-migration-'));
 fs.cpSync(legacyProfile, staging, { recursive: true });
 fs.renameSync(staging, articleProfile);
}
if (!testProfile && !app.isPackaged) fs.mkdirSync(articleProfile, { recursive: true });
app.setName('Solside');
app.setPath('userData', articleProfile);
let dirty = false;
// Local diagnostics for update checks. Contains no credentials or article content.
function updateLog(level: 'info' | 'warn' | 'error', message: string) {
 try {
  const dir = path.join(app.getPath('userData'), 'logs');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'updater.log');
  if (fs.existsSync(file) && fs.statSync(file).size > 1024 * 1024) fs.renameSync(file, `${file}.old`);
  fs.appendFileSync(file, `${new Date().toISOString()} ${level.toUpperCase()} ${message}\n`);
 } catch { /* Logging must never break the app. */ }
}
function createUpdates(onState: (state: import('../shared/types').UpdateState) => void) {
 // Packaged builds only; development and test runs never contact the release feed.
 const enabled = app.isPackaged && !testProfile;
 // Loaded lazily so development runs do not initialise the updater at all.
 const updater = enabled ? require('electron-updater').autoUpdater as import('electron-updater').AppUpdater : undefined;
 if (updater) {
  updater.autoDownload = false;          // the user chooses when to download
  updater.autoInstallOnAppQuit = false;  // never install implicitly on exit
  updater.allowPrerelease = false;
  updater.allowDowngrade = false;
  updater.logger = { info: m => updateLog('info', String(m)), warn: m => updateLog('warn', String(m)), error: m => updateLog('error', String(m)), debug: () => {} };
 }
 const unused = { on: () => undefined, checkForUpdates: async () => null, downloadUpdate: async () => null, quitAndInstall: () => {} };
 return new UpdateController({ updater: updater ?? unused, enabled, currentVersion: app.getVersion(), log: updateLog, onState });
}
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(async () => {
 Menu.setApplicationMenu(null);
 const root = app.getPath('userData');
 const dbPath = path.join(root, 'projects.sqlite');
 const settingsPath = path.join(root, 'settings.json');
 const SQL = await initSqlJs();
 const db = fs.existsSync(dbPath) ? new SQL.Database(fs.readFileSync(dbPath)) : new SQL.Database();
 const store = new ProjectStore(db, dbPath);
 const win = new BrowserWindow({ width: 1440, height: 940, minWidth: 1000, minHeight: 650, backgroundColor: '#FFF8EC',
  title: `Solside ${app.getVersion()}${app.isPackaged ? '' : ' — Utviklerutgave'}`,
  icon: path.join(__dirname, '../../dist/solside-icon.png'),
  webPreferences: {
   preload: path.join(__dirname, '../preload/index.js'),
   contextIsolation: true,
   nodeIntegration: false,
   sandbox: true,
   additionalArguments: app.isPackaged ? [] : ['--solside-developer-edition'],
  } });
 // Keep the version visible when the loaded page supplies its own title.
 win.on('page-title-updated', event => event.preventDefault());
 function addEditMenu(contents: Electron.WebContents) {
  contents.on('context-menu', (_event, { isEditable, editFlags }) => {
   if (!isEditable && !editFlags.canCopy) return;
   const copy = { label: 'Kopier', enabled: editFlags.canCopy, click: () => contents.copy() };
   const items = isEditable ? [
    { label: 'Klipp ut', enabled: editFlags.canCut, click: () => contents.cut() },
    copy,
    { label: 'Lim inn', enabled: editFlags.canPaste, click: () => contents.paste() },
   ] : [copy];
   Menu.buildFromTemplate(items).popup({ window: win });
  });
 }
 addEditMenu(win.webContents);
 win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
 win.webContents.on('will-navigate', event => event.preventDefault());
 const trusted = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => { if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) throw new Error('Untrusted sender'); };
 const updates = createUpdates(state => { if (!win.isDestroyed()) win.webContents.send('update:state', state); });
 ipcMain.handle('update:get-state', event => { trusted(event); return updates.current; });
 ipcMain.handle('update:check', event => { trusted(event); return updates.check(); });
 ipcMain.handle('update:download', event => { trusted(event); return updates.download(); });
 const extractionRunner=new ExtractionRunner(url=>utilityProcess.fork(path.join(__dirname,'extraction/worker.js'),[url],{stdio:'pipe',execArgv:[]}));
 ipcMain.handle('article:extract', async(event,url,requestId='legacy')=>{
  trusted(event);
  if(typeof url!=='string'||url.length>4096||typeof requestId!=='string'||requestId.length>128)throw Error('Ugyldig forespørsel om henting.');
  return extractionRunner.run(url,requestId);
 });
 ipcMain.handle('article:cancel', (event,requestId)=>{trusted(event);if(typeof requestId!=='string')throw Error('Ugyldig forespørsel om henting.');extractionRunner.cancel(requestId);});
 // Downloads one picture in a utility process through the restricted downloader;
 // resolves to a signature-checked data: URL.
 const runImageWorker=(url:string)=>new Promise<string>((resolve,reject)=>{
  const worker=utilityProcess.fork(path.join(__dirname,'extraction/worker.js'),[url,'image'],{stdio:'pipe',execArgv:[]});
  const timer=setTimeout(()=>{worker.kill();reject(Error('Det tok for lang tid å laste inn bildet.'));},20000);
  worker.once('message',message=>{clearTimeout(timer);worker.kill();message.error?reject(Error(message.error)):resolve(message.result);});
  worker.once('exit',()=>{clearTimeout(timer);reject(Error('Innlastingen av bildet stoppet.'));});
 });
 let imageLoading=false;
 ipcMain.handle('article:image', async(event,url)=>{
  trusted(event);if(imageLoading)throw Error('Et bilde lastes allerede inn.');
  if(typeof url!=='string'||url.length>4096)throw Error('Ugyldig bildeadresse.');
  imageLoading=true;
  try{return await runImageWorker(url);}finally{imageLoading=false;}
 });
 // «Ferdig artikkel»: preview pictures, Kopier and Lagre som Word.
 const finished=createFinishedExport({
  pictures:new FinishedPictures(runImageWorker),
  // Looked up at call time: tests/electron.cjs replaces clipboard.write.
  writeClipboard:data=>clipboard.write(data),
  showSaveDialog:async defaultPath=>{const result=await dialog.showSaveDialog(win,{title:'Lagre som Word',defaultPath,filters:[{name:'Word-dokument',extensions:['docx']}]});return result.canceled?undefined:result.filePath;},
  documentsFolder:app.getPath('documents'),
 });
 ipcMain.handle('finished:pictures',(event,session,pictures)=>{trusted(event);finished.fetchPictures(session,pictures,update=>{if(!win.isDestroyed())win.webContents.send('finished:picture',update);});});
 ipcMain.handle('finished:close',(event,session)=>{trusted(event);finished.close(session);});
 ipcMain.handle('finished:copy',(event,project,session)=>{trusted(event);finished.copy(project,session);});
 ipcMain.handle('finished:choose-word',(event,session,title)=>{trusted(event);return finished.chooseWordFile(session,title);});
 ipcMain.handle('finished:save-word',(event,token,project,session,converted)=>{trusted(event);return finished.saveWordFile(token,project,session,converted);});
 ipcMain.handle('projects:delete-many',(event,ids)=>{trusted(event);store.deleteMany(ids);});
 ipcMain.handle('projects:delete',(event,id)=>{trusted(event);store.delete(id);});
 ipcMain.handle('projects:list', event => { trusted(event); return store.list(); });
 ipcMain.handle('projects:save', (event, input: Project) => { trusted(event); return store.save(input); });
 let translating = false;
 const settingsStore: SettingsStore = createSettingsStore(settingsPath, {
  available: () => safeStorage.isEncryptionAvailable(),
  encrypt: text => safeStorage.encryptString(text).toString('base64'),
  decrypt: value => safeStorage.decryptString(Buffer.from(value, 'base64')),
 });
 async function runTranslation<T>(provider: string, rows: unknown, translate: (rows: unknown, key: string) => Promise<T>) {
  if (translating) throw new Error('En oversettelse pågår allerede.');
  const key = settingsStore.readKey(provider);
  if (!key) throw new Error('Legg inn en nøkkel for ' + provider + ' i Innstillinger for å oversette.');
  translating = true;
  try { return await translate(rows, key); }
  finally { translating = false; }
 }
 ipcMain.handle('article:translate-deepl', (event, rows: unknown, language: unknown) => {
  trusted(event);
  const checked = sourceLanguage(language);
  return runTranslation('DeepL', rows, (input, key) => translateWithDeepL(input, key, fetch, { language: checked }));
 });
 ipcMain.handle('article:suggest-deepl-headline', (event, input: unknown) => {
  trusted(event);
  return runTranslation('DeepL', input, suggestDeepLHeadline);
 });
 const deepLSession = session.fromPartition('bokmal-deepl-panel');
 const isDeepL = (destination: string) => {
  try { return ['https://www.deepl.com', 'https://deepl.com'].includes(new URL(destination).origin); }
  catch { return false; }
 };
 deepLSession.setPermissionRequestHandler((contents, permission, callback) =>
  callback(permission === 'clipboard-sanitized-write' && isDeepL(contents.getURL())));
 deepLSession.setPermissionCheckHandler((_contents, permission, origin) =>
  permission === 'clipboard-sanitized-write' && isDeepL(origin));
 deepLSession.on('will-download', event => event.preventDefault());
 let deepLPanel: { id: string; view: WebContentsView } | undefined;
 function closeDeepLPanel() {
  const panel = deepLPanel;
  if (!panel) return;
  deepLPanel = undefined;
  if (!win.isDestroyed()) win.contentView.removeChildView(panel.view);
  panel.view.webContents.close();
 }
 function positionDeepLPanel(id: string, bounds: DeepLPanelBounds) {
  if (deepLPanel?.id !== id || !bounds || ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)) return;
  const { width, height } = win.getContentBounds();
  const x = Math.max(0, Math.min(width, Math.round(bounds.x)));
  const y = Math.max(0, Math.min(height, Math.round(bounds.y)));
  deepLPanel.view.setBounds({ x, y, width: Math.max(0, Math.min(width - x, Math.round(bounds.width))),
   height: Math.max(0, Math.min(height - y, Math.round(bounds.height))) });
 }
 win.on('closed', closeDeepLPanel);
 win.webContents.on('did-start-loading', closeDeepLPanel);
 ipcMain.on('article:position-deepl-panel', (event, id: string, bounds: DeepLPanelBounds) => {
  trusted(event);
  positionDeepLPanel(id, bounds);
 });
 ipcMain.handle('article:close-deepl-panel', (event, id: string) => {
  trusted(event);
  if (deepLPanel?.id === id) {
   closeDeepLPanel();
   win.webContents.focus();
  }
 });
 ipcMain.handle('article:read-deepl-translation', async (event, id: string) => {
  trusted(event);
  const panel = deepLPanel;
  if (!panel || panel.id !== id || !isDeepL(panel.view.webContents.getURL())) {
   throw new Error('Åpne DeepL for dette avsnittet først.');
  }
  const result = await panel.view.webContents.executeJavaScript(`
   (() => {
    const host = document.querySelector('[data-testid="translator-target-input"]');
    if (!host) return '';
    const selector = 'textarea, [contenteditable], [role="textbox"]';
    const field = host.matches(selector) ? host : host.querySelector(selector) ?? host.shadowRoot?.querySelector(selector) ?? host;
    if (field instanceof HTMLTextAreaElement) return field.value;
    return field.innerText || '';
   })()
  `);
  if (deepLPanel !== panel || typeof result !== 'string' || !result.trim() || result.length > 100000) {
   throw new Error('DeepL har ingen oversettelse av avsnittet ennå.');
  }
  return result.trim();
 });
 ipcMain.handle('article:open-deepl-panel', async (event, id: string, source: string, bounds: DeepLPanelBounds, language: unknown) => {
  trusted(event);
  const checked = sourceLanguage(language);
  if (typeof id !== 'string' || id.length > 80 || typeof source !== 'string' || !source.trim() || source.length > 100000) {
   throw new Error('Velg et felt med ' + SOURCE_LANGUAGES[checked].adjective + ' tekst for å åpne det i DeepL.');
  }
  closeDeepLPanel();
  const view = new WebContentsView({
   webPreferences: { session: deepLSession, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  addEditMenu(view.webContents);
  const restrictNavigation = (navigation: Electron.Event<{ url: string }>) => {
   if (!isDeepL(navigation.url)) navigation.preventDefault();
  };
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  view.webContents.on('will-navigate', restrictNavigation);
  view.webContents.on('will-redirect', restrictNavigation);
  deepLPanel = { id, view };
  win.contentView.addChildView(view);
  positionDeepLPanel(id, bounds);
  try {
   await view.webContents.loadURL('https://www.deepl.com/en/translator#' + SOURCE_LANGUAGES[checked].deepL.toLowerCase() + '/nb/');
   if (deepLPanel?.view !== view) return;
   view.webContents.setZoomFactor(0.85);
   await view.webContents.insertCSS(`
    html { overflow-y: scroll !important; }
    body:has([data-testid="translator"] main [data-testid="translator-source-input"]) :is(header, footer):not(main *) {
     display: none !important;
    }
    [data-testid="translator"]:has(main [data-testid="translator-source-input"]) > :not(main, :has(main)) {
     display: none !important;
    }
    [data-testid="translator"] main:has([data-testid="translator-source-input"]) {
     padding-block: 0 !important;
    }
    [data-testid="translator"] main:has([data-testid="translator-source-input"]) > nav,
    [data-testid="translator"] main div:has(> div > #dictionary-header):not(:has([data-testid="translator-source-input"])),
    [data-testid="side-panel-collapsable-wrapper"],
    [data-testid="side-panel-expand-button"] {
     display: none !important;
    }
   `);
   const inputReady = await view.webContents.executeJavaScript(`
    new Promise(resolve => {
     const deadline = Date.now() + 10000;
     function selectSource() {
      const host = document.querySelector('[data-testid="translator-source-input"]');
      const selector = 'textarea:not(:disabled), [contenteditable="true"]';
      const input = host?.matches(selector) ? host : host?.querySelector(selector) ?? host?.shadowRoot?.querySelector(selector);
      if (!input) {
       if (Date.now() < deadline) setTimeout(selectSource, 100);
       else resolve(false);
       return;
      }
      input.focus({ preventScroll: true });
      if (input instanceof HTMLTextAreaElement) input.select();
      else {
       const range = document.createRange();
       range.selectNodeContents(input);
       const selection = window.getSelection();
       selection.removeAllRanges();
       selection.addRange(range);
      }
      resolve(true);
     }
     selectSource();
    })
   `);
   if (deepLPanel?.view !== view) return;
   if (!inputReady) throw new Error('Fant ikke tekstfeltet hos DeepL.');
   await view.webContents.insertText(source);
  }
  catch {
   if (deepLPanel?.view !== view) return;
   closeDeepLPanel();
   throw new Error('Kunne ikke laste DeepL. Sjekk nettforbindelsen og prøv igjen.');
  }
 });
 ipcMain.on('project:dirty', (event, value) => { trusted(event); dirty = value === true; });
 // TASK 1: DeepL usage and key verification
 const deepLKeyInput = (key: unknown) => {
  if (typeof key !== 'string' || key.length > 500) throw new Error('Ugyldig DeepL-nøkkel.');
  return key.trim();
 };
 ipcMain.handle('deepl:usage', async event => {
  trusted(event);
  let key: string | undefined;
  try { key = settingsStore.readKey('DeepL'); }
  catch (error) { return { ok: false, kind: 'rejected', message: error instanceof SettingsKeyError ? error.message : 'DeepL-nøkkelen kunne ikke leses.' } as DeepLResult; }
  if (!key) return { ok: false, kind: 'missing', message: 'DeepL er ikke koblet til.' } as DeepLResult;
  return fetchDeepLUsage(key);
 });
 ipcMain.handle('deepl:verify-and-save', async (event, key: unknown) => {
  trusted(event);
  const trimmed = deepLKeyInput(key);
  const result = await fetchDeepLUsage(trimmed);
  if (result.ok) settingsStore.writeKey('DeepL', trimmed);
  return result;
 });
 ipcMain.handle('deepl:save-unverified', (event, key: unknown) => { trusted(event); settingsStore.writeKey('DeepL', deepLKeyInput(key)); });
 ipcMain.handle('deepl:remove-key', event => { trusted(event); settingsStore.removeKey('DeepL'); });
 // END TASK 1
 // TASK 2: alternative AI services
 const aiService = (id: unknown) => {
  if (id !== 'OpenAI' && id !== 'Anthropic' && id !== 'xAI') throw new Error('Ukjent AI-tjeneste.');
  return { id: id as AIServiceId, ...AI_SERVICES[id as AIServiceId] };
 };
 const aiText = (value: unknown) => {
  if (typeof value !== 'string' || value.length > 500) throw new Error('Ugyldig verdi.');
  return value;
 };
 ipcMain.handle('ai:services', event => {
  trusted(event);
  return (Object.keys(AI_SERVICES) as AIServiceId[]).map((id): AIServiceInfo => ({
   id, label: AI_SERVICES[id].label, configured: settingsStore.hasKey(id),
   model: settingsStore.readModel(id) || AI_SERVICES[id].defaultModel, defaultModel: AI_SERVICES[id].defaultModel,
  }));
 });
 ipcMain.handle('ai:save', (event, id: unknown, key: unknown, model: unknown) => {
  trusted(event);
  const service = aiService(id), keyText = aiText(key), modelText = aiText(model);
  settingsStore.writeKey(service.id, keyText);
  settingsStore.writeModel(service.id, modelText);
 });
 ipcMain.handle('ai:remove', (event, id: unknown) => {
  trusted(event);
  const service = aiService(id);
  settingsStore.removeKey(service.id);
  settingsStore.writeModel(service.id, '');
 });
 ipcMain.handle('ai:models', (event, id: unknown) => {
  trusted(event);
  const service = aiService(id), key = settingsStore.readKey(service.id);
  if (!key) throw new Error('Lagre en nøkkel for ' + service.label + ' i Innstillinger først.');
  return service.listModels(key);
 });
 ipcMain.handle('ai:translate', (event, id: unknown, rows: unknown, language: unknown) => {
  trusted(event);
  const service = aiService(id), checked = sourceLanguage(language);
  if (!settingsStore.hasKey(service.id)) throw new Error('Lagre en nøkkel for ' + service.label + ' i Innstillinger for å oversette.');
  return runTranslation(service.id, rows, (input, key) =>
   service.translate(input as string[][], key, settingsStore.readModel(service.id) || service.defaultModel, fetch, checked));
 });
 // END TASK 2
 // TASK 4: open DeepL pages in the default browser
 ipcMain.handle('shell:open-deepl', async (event, url: unknown) => {
  trusted(event);
  if (typeof url !== 'string' || !isDeepLPageUrl(url)) throw new Error('Kan bare åpne sider hos DeepL.');
  await shell.openExternal(url);
 });
 // END TASK 4
 const feedbackRelay = (!app.isPackaged && process.env.SOLSIDE_FEEDBACK_ENDPOINT) || feedbackEndpoint;
 ipcMain.handle('feedback:send', (event, input: unknown) => {
  trusted(event);
  return sendFeedback(feedbackRelay, input);
 });
 // Ask the renderer for its current session state on every close. A stale
 // asynchronous dirty notification must never authorize closing the window.
 let allowClose = false, closeToken = 0, closeTimer: ReturnType<typeof setTimeout> | undefined;
 // Set only by an explicit "Restart to update"; cleared if the user keeps editing,
 // so an ordinary close later never installs implicitly.
 let installAfterClose = false;
 const finishClose = (isDirty: boolean) => {
  if (isDirty && dialog.showMessageBoxSync(win, { type: 'warning', message: installAfterClose ? 'Forkaste ulagrede endringer og starte på nytt for å oppdatere?' : 'Forkaste ulagrede endringer?', detail: installAfterClose ? 'Velg «Fortsett å redigere» for å lagre artikkelen først. Oppdateringen venter på deg.' : 'Gå tilbake for å lagre artikkelen.', buttons: ['Fortsett å redigere', 'Forkast endringer'], defaultId: 0, cancelId: 0 }) === 0) { installAfterClose = false; return; }
  allowClose = true; win.close();
 };
 ipcMain.handle('update:install', event => {
  trusted(event);
  if (!updates.isReady || allowClose) return;
  installAfterClose = true;
  win.close();
 });
 win.on('closed', () => {
  if (installAfterClose && updates.install()) return;
  app.quit();
 });
 ipcMain.on('close:state', (event, token, value) => { trusted(event); if (!closeTimer || token !== closeToken) return; clearTimeout(closeTimer); closeTimer = undefined; finishClose(value !== false); });
 win.on('close', event => {
  if (allowClose) return;
  event.preventDefault(); if (closeTimer) return;
  closeTimer = setTimeout(() => { closeTimer = undefined; finishClose(true); }, 2000);
  win.webContents.send('close:check', ++closeToken);
 });
 await win.loadFile(path.join(__dirname, '../../dist/index.html'));
 updates.start();
});
// Quitting is handled by the main window's 'closed' handler so a requested update can install first.
app.on('window-all-closed', () => {});
