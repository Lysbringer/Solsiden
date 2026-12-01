import { chatTranslate, fetchModelIds, type Request } from './shared';

export const translate = (rows: string[][], key: string, model: string, request: Request = fetch) =>
 chatTranslate('Grok', 'https://api.x.ai/v1/chat/completions', rows, key, model, request);

export async function listModels(key: string, request: Request = fetch) {
 const ids = await fetchModelIds('Grok', 'https://api.x.ai/v1/models', { Authorization: 'Bearer ' + key }, request);
 return ids.filter(id => id.includes('grok') && !id.includes('image')).sort();
}
