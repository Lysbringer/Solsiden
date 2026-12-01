import fs from 'node:fs';
import type { AIServiceId } from '../shared/types';

export interface SecretCipher { available(): boolean; encrypt(text: string): string; decrypt(base64: string): string }
export class SettingsKeyError extends Error {}

interface SettingsFile { provider?: string; key?: string; keys?: Record<string, string>; models?: Partial<Record<AIServiceId, string>>; [field: string]: unknown }

// Keys are stored encrypted (base64). Unknown fields are preserved on every write.
export function createSettingsStore(file: string, cipher: SecretCipher) {
 function read(): SettingsFile {
  const saved: SettingsFile = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  // Legacy files stored a single key next to its provider.
  const keys = { ...(saved.key && saved.provider ? { [saved.provider]: saved.key } : {}), ...saved.keys };
  delete saved.key;
  return { ...saved, keys };
 }
 function write(next: SettingsFile) {
  const temp = file + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(next));
  fs.renameSync(temp, file);
 }
 const keysOf = () => read().keys ?? {};
 return {
  hasKey: (name: string) => !!keysOf()[name],
  configuredKeys: () => Object.keys(keysOf()).filter(name => !!keysOf()[name]),
  readKey(name: string): string | undefined {
   const encrypted = keysOf()[name];
   if (!encrypted) return undefined;
   try { return cipher.decrypt(encrypted); }
   catch { throw new SettingsKeyError('Den lagrede ' + name + '-nøkkelen kunne ikke leses. Skriv inn nøkkelen på nytt i Innstillinger.'); }
  },
  writeKey(name: string, key: string) {
   key = key.trim();
   if (!key) return;
   if (!cipher.available()) throw new Error('Windows-kryptering er ikke tilgjengelig, så nøkkelen kan ikke lagres.');
   const settings = read();
   write({ ...settings, keys: { ...settings.keys, [name]: cipher.encrypt(key) } });
  },
  removeKey(name: string) {
   const settings = read();
   const keys = { ...settings.keys };
   delete keys[name];
   write({ ...settings, keys });
  },
  readModel: (id: AIServiceId) => read().models?.[id] || undefined,
  writeModel(id: AIServiceId, model: string) {
   const settings = read();
   const models = { ...settings.models };
   if (model.trim()) models[id] = model.trim(); else delete models[id];
   write({ ...settings, models });
  },
  };
}
export type SettingsStore = ReturnType<typeof createSettingsStore>;
