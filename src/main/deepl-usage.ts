import type { DeepLResult } from '../shared/types';

export const UNLIMITED_THRESHOLD = 1_000_000_000_000;

const fail = (kind: 'rejected' | 'network' | 'other', message: string): DeepLResult => ({ ok: false, kind, message });

export async function fetchDeepLUsage(key: string, request: typeof fetch = fetch): Promise<DeepLResult> {
 const trimmed = String(key ?? '').trim();
 if (!trimmed) return fail('rejected', 'DeepL-nøkkelen ble avvist. Sjekk at du har limt inn hele nøkkelen.');
 const endpoint = trimmed.endsWith(':fx') ? 'https://api-free.deepl.com/v2/usage' : 'https://api.deepl.com/v2/usage';
 try {
  const response = await request(endpoint, {
   method: 'GET', headers: { Authorization: 'DeepL-Auth-Key ' + trimmed },
   signal: AbortSignal.timeout(15000), redirect: 'error'
  });
  if (response.status === 401 || response.status === 403) return fail('rejected', 'DeepL avviste nøkkelen. Sjekk at den er riktig kopiert.');
  if (!response.ok) return fail('other', 'DeepL svarte med en feil (' + response.status + '). Prøv igjen senere.');
  const data = await response.json() as { character_count?: unknown; character_limit?: unknown };
  const count = Number(data.character_count);
  if (!Number.isFinite(count) || count < 0) return fail('other', 'DeepL ga et svar Solside ikke forstod.');
  const rawLimit = Number(data.character_limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 && rawLimit < UNLIMITED_THRESHOLD ? rawLimit : null;
  return { ok: true, usage: { count, limit } };
 } catch {
  return fail('network', 'Kunne ikke nå DeepL. Sjekk internettforbindelsen og prøv igjen.');
 }
}
