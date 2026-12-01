// The «Ferdig artikkel» actions behind IPC: fetch pictures, copy, choose a Word
// file and save it. Electron's parts are injected so this is unit-testable.
// The renderer never hands over a file path: it gets a one-time token for the
// file the user chose in the native save dialog.
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { finishedArticle, finishedHTML, finishedText } from '../shared/finished-article';
import type { FinishedPictureUpdate, Project } from '../shared/types';
import type { FinishedPictures } from './finished-pictures';
import { buildWordDocument, wordFileName, wordPicture, writeFileAtomically } from './word-export';

export interface FinishedExportDeps {
 pictures: FinishedPictures;
 writeClipboard: (data: { html: string; text: string }) => void;
 /** Resolves to the chosen path, or undefined when the dialog was cancelled. */
 showSaveDialog: (defaultPath: string) => Promise<string | undefined>;
 documentsFolder: string;
}
export interface FinishedExport {
 fetchPictures(session: unknown, pictures: unknown, report: (update: FinishedPictureUpdate) => void): void;
 close(session: unknown): void;
 copy(project: unknown, session: unknown): void;
 chooseWordFile(session: unknown, title: unknown): Promise<string | null>;
 saveWordFile(token: unknown, project: unknown, session: unknown, converted: unknown): Promise<{ path: string; omitted: number }>;
}

const invalid = () => new Error('Ugyldig forespørsel.');
function sessionId(value: unknown): string {
 if (typeof value !== 'string' || value.length < 1 || value.length > 128) throw invalid();
 return value;
}
function pictureList(value: unknown): { id: string; candidates: string[] }[] {
 if (!Array.isArray(value) || value.length > 200) throw invalid();
 return value.map((item: unknown) => {
  const { id, candidates } = (item ?? {}) as { id?: unknown; candidates?: unknown };
  if (typeof id !== 'string' || id.length > 128 || !Array.isArray(candidates) || candidates.length < 1 || candidates.length > 5 || candidates.some(c => typeof c !== 'string' || c.length > 4096)) throw invalid();
  return { id, candidates: [...candidates] as string[] };
 });
}
function convertedPictures(value: unknown): Map<string, Uint8Array> {
 if (!Array.isArray(value) || value.length > 200) throw invalid();
 const byId = new Map<string, Uint8Array>();
 for (const item of value) {
  const { id, data } = (item ?? {}) as { id?: unknown; data?: unknown };
  if (typeof id !== 'string' || !(data instanceof Uint8Array) || data.byteLength > 50 * 1024 * 1024) throw invalid();
  byId.set(id, data);
 }
 return byId;
}

export function createFinishedExport(deps: FinishedExportDeps): FinishedExport {
 const targets = new Map<string, { path: string; session: string }>();
 // Popups that were closed. A save stops only for these: an article without
 // pictures never starts a picture run, and must still save.
 const closed = new Set<string>();
 let lastFolder = deps.documentsFolder;
 return {
  fetchPictures(session, pictures, report) { deps.pictures.start(sessionId(session), pictureList(pictures), report); },
  close(session) {
   const id = sessionId(session);
   closed.add(id);
   deps.pictures.close(id);
   for (const [token, target] of targets) if (target.session === id) targets.delete(token);
  },
  copy(project, session) {
   const id = sessionId(session);
   const article = finishedArticle(project as Project);
   if (article.empty) throw new Error('Ingenting er oversatt ennå, så det er ingenting å kopiere.');
   deps.writeClipboard({ html: finishedHTML(article, picture => deps.pictures.chosenURL(id, picture)), text: finishedText(article) });
  },
  async chooseWordFile(session, title) {
   const id = sessionId(session);
   if (typeof title !== 'string' || title.length > 1000) throw invalid();
   const chosen = await deps.showSaveDialog(path.join(lastFolder, wordFileName(title)));
   if (!chosen) return null;
   const file = path.extname(chosen).toLowerCase() === '.docx' ? chosen : chosen + '.docx';
   lastFolder = path.dirname(file);
   const token = randomUUID();
   targets.set(token, { path: file, session: id });
   return token;
  },
  async saveWordFile(token, project, session, converted) {
   // Consume the token before anything can wait, so closing the popup can't race it.
   const target = typeof token === 'string' ? targets.get(token) : undefined;
   if (typeof token === 'string') targets.delete(token);
   if (!target) throw new Error('Velg hvor Word-filen skal lagres på nytt.');
   const id = sessionId(session);
   if (target.session !== id) throw invalid();
   const convertedById = convertedPictures(converted);
   const article = finishedArticle(project as Project);
   await deps.pictures.done(id);
   let omitted = 0;
   const data = await buildWordDocument(article, pictureId => {
    const picture = wordPicture(deps.pictures.picture(id, pictureId), convertedById.get(pictureId));
    if (!picture) omitted++;
    return picture;
   });
   await writeFileAtomically(target.path, data, () => !closed.has(id));
   return { path: target.path, omitted };
  },
 };
}
