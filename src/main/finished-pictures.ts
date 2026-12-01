// Fetches the pictures for one «Ferdig artikkel» popup, one at a time, and keeps
// their bytes only while that popup is open.
import type { FinishedPictureUpdate } from '../shared/types';
import { pictureInfo, type PictureMime } from './picture-size';
export interface FetchedPicture { url: string; mime: PictureMime; data: Buffer; width: number; height: number; fallback: boolean }
/** Resolves to a data: URL, as previewImage() does after its signature check. */
export type PictureFetcher = (url: string) => Promise<string>;
interface Run { open: boolean; fetched: Map<string, FetchedPicture>; failed: Map<string, Set<string>>; gaveUp: Set<string>; finished: Promise<void>; finish: () => void }
export class FinishedPictures {
 private runs = new Map<string, Run>();
 constructor(private fetch: PictureFetcher) {}
 start(session: string, pictures: { id: string; candidates: string[] }[], report: (update: FinishedPictureUpdate) => void): void {
  this.close(session);
  let finish!: () => void;
  const finished = new Promise<void>(resolve => { finish = resolve; });
  const run: Run = { open: true, fetched: new Map(), failed: new Map(), gaveUp: new Set(), finished, finish };
  this.runs.set(session, run);
  void this.work(session, run, pictures, report).finally(() => run.finish());
 }
 private async work(session: string, run: Run, pictures: { id: string; candidates: string[] }[], report: (update: FinishedPictureUpdate) => void) {
  for (const picture of pictures) {
   if (!run.open) return;
   report({ session, id: picture.id, state: 'fetching' });
   const failed = new Set<string>(); run.failed.set(picture.id, failed);
   let lastError = 'Bildet kunne ikke hentes.', found = false;
   for (const [index, url] of picture.candidates.entries()) {
    try {
     const dataUrl = await this.fetch(url);
     if (!run.open) return;
     const encoded = /^data:[^;,]+;base64,([A-Za-z0-9+/=]*)$/.exec(dataUrl)?.[1];
     if (encoded === undefined) throw new Error('Svaret var ikke et bilde.');
     const data = Buffer.from(encoded, 'base64');
     const info = pictureInfo(data);
     if (!info) throw new Error('Bildeformatet støttes ikke.');
     run.fetched.set(picture.id, { url, mime: info.mime, data, width: info.width, height: info.height, fallback: index > 0 });
     report({ session, id: picture.id, state: index > 0 ? 'fallback' : 'ready', url, mime: info.mime, width: info.width, height: info.height, bytes: data.length, dataUrl });
     found = true; break;
    } catch (error) {
     if (!run.open) return;
     failed.add(url); lastError = error instanceof Error ? error.message : String(error);
    }
   }
   if (!found) { run.gaveUp.add(picture.id); report({ session, id: picture.id, state: 'failed', error: lastError }); }
  }
 }
 picture(session: string, id: string): FetchedPicture | undefined { return this.runs.get(session)?.fetched.get(id); }
 /** For Kopier: the fetched address; nothing when every address failed; otherwise the first address not yet known to fail. */
 chosenURL(session: string, picture: { id: string; candidates: string[] }): string | undefined {
  const run = this.runs.get(session);
  const fetched = run?.fetched.get(picture.id);
  if (fetched) return fetched.url;
  if (run?.gaveUp.has(picture.id)) return undefined;
  const failed = run?.failed.get(picture.id);
  return picture.candidates.find(url => !failed?.has(url));
 }
 isOpen(session: string): boolean { return this.runs.get(session)?.open ?? false; }
 done(session: string): Promise<void> { return this.runs.get(session)?.finished ?? Promise.resolve(); }
 close(session: string): void {
  const run = this.runs.get(session);
  if (!run) return;
  run.open = false; run.fetched.clear(); run.finish(); this.runs.delete(session);
 }
}
