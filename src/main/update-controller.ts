// Update state machine. Kept free of Electron imports so it can be tested in Node.
// The user decides when to download and when to restart; nothing installs on quit.
import type { UpdateState } from '../shared/types';

export interface UpdaterLike {
 on(event: string, listener: (...args: any[]) => void): unknown;
 checkForUpdates(): Promise<unknown>;
 downloadUpdate(): Promise<unknown>;
 quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
}

export interface UpdateControllerOptions {
 updater: UpdaterLike;
 currentVersion: string;
 /** False for unpackaged development runs. */
 enabled: boolean;
 log?: (level: 'info' | 'warn' | 'error', message: string) => void;
 onState?: (state: UpdateState) => void;
 startupDelayMs?: number;
 intervalMs?: number;
 /** Delays for automatic re-checks after a failed automatic check. */
 retryDelaysMs?: number[];
 setTimer?: (run: () => void, ms: number) => unknown;
 clearTimer?: (timer: unknown) => void;
 now?: () => Date;
}

const STABLE = /^\d+\.\d+\.\d+$/;
/** True only when `candidate` is a stable x.y.z version strictly above `current`. */
export function isNewerVersion(candidate: unknown, current: string): boolean {
 if (typeof candidate !== 'string' || !STABLE.test(candidate) || !STABLE.test(current)) return false;
 const a = candidate.split('.').map(Number), b = current.split('.').map(Number);
 for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
 return false;
}

const describe = (error: unknown) => {
 const text = error instanceof Error ? error.message : String(error);
 // Keep messages short and readable; full details go to the log.
 const first = text.split('\n')[0].trim();
 if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|net::ERR_INTERNET_DISCONNECTED|net::ERR_NAME_NOT_RESOLVED|net::ERR_NETWORK/i.test(text)) return 'Fikk ikke kontakt med oppdateringsserveren. Sjekk nettforbindelsen.';
 if (/ENOSPC/i.test(text)) return 'Det er ikke nok diskplass til å laste ned oppdateringen.';
 if (/sha512 checksum mismatch|checksum/i.test(text)) return 'Den nedlastede oppdateringen besto ikke integritetskontrollen og ble forkastet.';
 if (/EACCES|EPERM/i.test(text)) return 'Windows nektet tilgang da oppdateringen skulle klargjøres.';
 if (/\b404\b|latest\.yml/i.test(text)) return 'Informasjon om oppdateringer er ikke tilgjengelig akkurat nå.';
 return first.length > 200 ? `${first.slice(0, 200)}…` : first || 'Ukjent feil ved oppdatering.';
};

export class UpdateController {
 private state: UpdateState;
 private readonly o: Required<Omit<UpdateControllerOptions, 'log' | 'onState'>> & Pick<UpdateControllerOptions, 'log' | 'onState'>;
 private checking?: Promise<UpdateState>;
 private downloading?: Promise<UpdateState>;
 private timer: unknown;
 private failures = 0;
 private stopped = false;

 constructor(options: UpdateControllerOptions) {
  this.o = {
   startupDelayMs: 10_000,
   intervalMs: 4 * 60 * 60 * 1000,
   retryDelaysMs: [5 * 60_000, 15 * 60_000, 60 * 60_000],
   setTimer: (run, ms) => setTimeout(run, ms),
   clearTimer: timer => clearTimeout(timer as ReturnType<typeof setTimeout>),
   now: () => new Date(),
   ...options,
  };
  this.state = { status: options.enabled ? 'idle' : 'disabled', currentVersion: options.currentVersion };
  if (!options.enabled) return;
  const u = options.updater;
  u.on('checking-for-update', () => this.set({ status: 'checking', error: undefined, failed: undefined }));
  u.on('update-available', (info: { version?: string }) => {
   if (!isNewerVersion(info?.version, this.o.currentVersion)) {
    this.log('warn', `Ignoring offered version ${String(info?.version)}; installed ${this.o.currentVersion}.`);
    this.set({ status: 'none', version: undefined, checkedAt: this.o.now().toISOString() });
    return;
   }
   this.set({ status: 'available', version: info.version, checkedAt: this.o.now().toISOString() });
  });
  u.on('update-not-available', () => this.set({ status: 'none', version: undefined, checkedAt: this.o.now().toISOString() }));
  u.on('download-progress', (p: { percent?: number }) => {
   const percent = Math.max(0, Math.min(100, Math.round(Number(p?.percent) || 0)));
   this.set({ status: 'downloading', percent });
  });
  u.on('update-downloaded', (info: { version?: string }) => {
   this.set({ status: 'ready', percent: 100, version: info?.version ?? this.state.version });
   this.log('info', `Update ${String(info?.version)} downloaded and verified.`);
  });
  u.on('error', (error: unknown) => this.log('error', `Updater event error: ${error instanceof Error ? error.stack ?? error.message : String(error)}`));
 }

 get current(): UpdateState { return { ...this.state }; }

 /** Begins the startup check and the periodic schedule. */
 start(): void {
  if (this.state.status === 'disabled') return;
  this.schedule(this.o.startupDelayMs);
 }

 stop(): void {
  this.stopped = true;
  if (this.timer !== undefined) this.o.clearTimer(this.timer);
  this.timer = undefined;
 }

 /** Manual or scheduled check. Never overlaps and never disturbs a download or a ready update. */
 check(): Promise<UpdateState> {
  if (this.state.status === 'disabled') return Promise.resolve(this.current);
  if (this.checking) return this.checking;
  if (this.downloading || this.state.status === 'downloading' || this.state.status === 'ready') return Promise.resolve(this.current);
  this.set({ status: 'checking', error: undefined, failed: undefined });
  this.checking = this.o.updater.checkForUpdates()
   .then(() => {
    // electron-updater resolves null when it skips the check; make sure state leaves "checking".
    if (this.state.status === 'checking') this.set({ status: 'none', checkedAt: this.o.now().toISOString() });
    return this.current;
   }, error => {
    this.fail('check', error);
    return this.current;
   })
   .finally(() => { this.checking = undefined; });
  return this.checking;
 }

 /** Downloads the offered update after the user chooses to. */
 download(): Promise<UpdateState> {
  if (this.downloading) return this.downloading;
  const retry = this.state.status === 'error' && this.state.failed === 'download' && this.state.version;
  if (this.state.status !== 'available' && !retry) return Promise.resolve(this.current);
  this.set({ status: 'downloading', percent: 0, error: undefined, failed: undefined });
  this.downloading = this.o.updater.downloadUpdate()
   .then(() => this.current, error => { this.fail('download', error); return this.current; })
   .finally(() => { this.downloading = undefined; });
  return this.downloading;
 }

 get isReady(): boolean { return this.state.status === 'ready'; }

 /** Call only after the caller has confirmed the app can close safely. */
 install(): boolean {
  if (!this.isReady) return false;
  try {
   this.log('info', `Restarting to install ${String(this.state.version)}.`);
   this.stop();
   // Silent upgrade of the existing per-user installation, then relaunch.
   this.o.updater.quitAndInstall(true, true);
   return true;
  } catch (error) {
   this.fail('install', error);
   return false;
  }
 }

 private fail(step: 'check' | 'download' | 'install', error: unknown) {
  this.log('error', `Update ${step} failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  this.set({ status: 'error', failed: step, error: describe(error), percent: undefined, checkedAt: step === 'check' ? this.o.now().toISOString() : this.state.checkedAt });
 }

 private schedule(ms: number) {
  if (this.stopped) return;
  if (this.timer !== undefined) this.o.clearTimer(this.timer);
  this.timer = this.o.setTimer(() => { this.timer = undefined; void this.automaticCheck(); }, ms);
 }

 private async automaticCheck() {
  const busy = this.checking || this.downloading || this.state.status === 'downloading' || this.state.status === 'ready';
  if (!busy) {
   const result = await this.check();
   if (result.status === 'error' && result.failed === 'check') {
    const delay = this.o.retryDelaysMs[Math.min(this.failures, this.o.retryDelaysMs.length - 1)];
    this.failures++;
    this.schedule(Math.min(delay, this.o.intervalMs));
    return;
   }
   this.failures = 0;
  }
  this.schedule(this.o.intervalMs);
 }

 private set(patch: Partial<UpdateState>) {
  this.state = { ...this.state, ...patch };
  this.o.onState?.(this.current);
 }

 private log(level: 'info' | 'warn' | 'error', message: string) { this.o.log?.(level, message); }
}
