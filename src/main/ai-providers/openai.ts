import { chatTranslate, fetchModelIds, type Request } from './shared';
import type { SourceLanguage } from '../../shared/source-language';

export const translate = (rows: string[][], key: string, model: string, request: Request = fetch, language?: SourceLanguage) =>
 chatTranslate('OpenAI', 'https://api.openai.com/v1/chat/completions', rows, key, model, request, language, { store: false });

export async function listModels(key: string, request: Request = fetch) {
 const ids = await fetchModelIds('OpenAI', 'https://api.openai.com/v1/models', { Authorization: 'Bearer ' + key }, request);
 return ids.filter(id => /^(gpt-|o\d)/.test(id) && !/(audio|realtime|tts|transcribe|image|search|embedding|moderation)/.test(id)).sort();
}
