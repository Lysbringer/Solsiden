const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { UpdateController, isNewerVersion } = require('../dist-electron/main/update-controller');

// Minimal stand-in for electron-updater's AppUpdater.
class FakeUpdater extends EventEmitter {
 constructor() { super(); this.checks = 0; this.downloads = 0; this.installs = []; this.next = {}; }
 checkForUpdates() {
  this.checks++;
  this.emit('checking-for-update');
  return new Promise((resolve, reject) => { this.finishCheck = { resolve, reject }; });
 }
 downloadUpdate() {
  this.downloads++;
  return new Promise((resolve, reject) => { this.finishDownload = { resolve, reject }; });
 }
 quitAndInstall(silent, run) { this.installs.push([silent, run]); }
}
function manualTimers() {
 const timers = [];
 return {
  timers,
  setTimer: (run, ms) => { const t = { run, ms }; timers.push(t); return t; },
  clearTimer: t => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); },
  fire: async () => { const t = timers.shift(); t.run(); await new Promise(r => setImmediate(r)); },
 };
}
const make = (extra = {}) => {
 const updater = new FakeUpdater(), states = [], clock = manualTimers();
 const c = new UpdateController({ updater, currentVersion: '1.0.0', enabled: true, onState: s => states.push(s), setTimer: clock.setTimer, clearTimer: clock.clearTimer, startupDelayMs: 1, intervalMs: 1000, retryDelaysMs: [10, 20], ...extra });
 return { updater, states, clock, c };
};
const tick = () => new Promise(r => setImmediate(r));

test('version comparison accepts only strictly newer stable versions', () => {
 assert.equal(isNewerVersion('1.0.1', '1.0.0'), true);
 assert.equal(isNewerVersion('1.10.0', '1.9.9'), true);
 assert.equal(isNewerVersion('1.0.0', '1.0.0'), false);
 assert.equal(isNewerVersion('0.9.9', '1.0.0'), false);
 assert.equal(isNewerVersion('1.1.0-beta.1', '1.0.0'), false);
 assert.equal(isNewerVersion(undefined, '1.0.0'), false);
});

test('disabled controller never contacts the feed', async () => {
 const { updater, c, clock } = make({ enabled: false });
 c.start();
 assert.equal(clock.timers.length, 0);
 assert.equal((await c.check()).status, 'disabled');
 assert.equal(updater.checks, 0);
});

test('check finds an update; download only when asked; install only when ready', async () => {
 const { updater, c } = make();
 const pending = c.check();
 assert.equal(c.current.status, 'checking');
 assert.equal(c.check(), pending, 'overlapping checks share one request');
 updater.emit('update-available', { version: '1.1.0' });
 updater.finishCheck.resolve({});
 assert.equal((await pending).status, 'available');
 assert.equal(updater.downloads, 0, 'no automatic download');
 assert.equal(c.install(), false, 'cannot install before download');
 const dl = c.download();
 updater.emit('download-progress', { percent: 42.4 });
 assert.deepEqual([c.current.status, c.current.percent], ['downloading', 42]);
 assert.equal((await c.check()).status, 'downloading', 'check does not disturb a download');
 assert.equal(updater.checks, 1);
 updater.emit('update-downloaded', { version: '1.1.0' });
 updater.finishDownload.resolve([]);
 assert.equal((await dl).status, 'ready');
 assert.equal(c.install(), true);
 assert.deepEqual(updater.installs, [[true, true]]);
});

test('same or older offered versions are treated as up to date', async () => {
 const { updater, c } = make();
 for (const version of ['1.0.0', '0.9.0', '1.1.0-beta.1']) {
  const p = c.check();
  updater.emit('update-available', { version });
  updater.finishCheck.resolve({});
  assert.equal((await p).status, 'none', version);
  assert.equal(c.download().constructor, Promise);
  assert.equal(updater.downloads, 0);
 }
});

test('offline check reports a readable error and automatic checks back off, then resume the interval', async () => {
 const { updater, c, clock } = make();
 c.start();
 assert.equal(clock.timers[0].ms, 1);
 await clock.fire();
 updater.finishCheck.reject(new Error('getaddrinfo ENOTFOUND github.com'));
 await tick(); await tick();
 assert.equal(c.current.status, 'error');
 assert.equal(c.current.failed, 'check');
 assert.match(c.current.error, /nettforbindelsen/);
 assert.equal(clock.timers[0].ms, 10);
 await clock.fire();
 updater.finishCheck.reject(new Error('ETIMEDOUT'));
 await tick(); await tick();
 assert.equal(clock.timers[0].ms, 20);
 await clock.fire();
 updater.emit('update-not-available', {});
 updater.finishCheck.resolve({});
 await tick(); await tick();
 assert.equal(c.current.status, 'none');
 assert.equal(clock.timers[0].ms, 1000);
});

test('failed download can be retried and keeps the offered version', async () => {
 const { updater, c } = make();
 const p = c.check(); updater.emit('update-available', { version: '2.0.0' }); updater.finishCheck.resolve({}); await p;
 const dl = c.download();
 updater.finishDownload.reject(new Error('sha512 checksum mismatch, expected abc'));
 const failed = await dl;
 assert.deepEqual([failed.status, failed.failed, failed.version], ['error', 'download', '2.0.0']);
 assert.match(failed.error, /integritetskontrollen/);
 const retry = c.download();
 assert.equal(updater.downloads, 2);
 updater.emit('update-downloaded', { version: '2.0.0' }); updater.finishDownload.resolve([]);
 assert.equal((await retry).status, 'ready');
});

test('automatic checks pause while an update is ready', async () => {
 const { updater, c, clock } = make();
 const p = c.check(); updater.emit('update-available', { version: '1.0.1' }); updater.finishCheck.resolve({}); await p;
 const dl = c.download(); updater.emit('update-downloaded', { version: '1.0.1' }); updater.finishDownload.resolve([]); await dl;
 c.start();
 await clock.fire();
 assert.equal(updater.checks, 1);
 assert.equal(c.current.status, 'ready');
 assert.equal(clock.timers[0].ms, 1000);
});
