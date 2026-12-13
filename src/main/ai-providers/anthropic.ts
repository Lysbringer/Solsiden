import { buildRowSchema, fetchModelIds, instruction, rowsFromKeyed, send, type Request } from './shared';
import type { SourceLanguage } from '../../shared/source-language';

const headers = (key: string) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' });

export async function translate(rows: string[][], key: string, model: string, request: Request = fetch, language?: SourceLanguage): Promise<string[][]> {
 const { source, schema } = buildRowSchema(rows);
 const system = instruction(language);
 const response = await send('Claude', model, request, 'https://api.anthropic.com/v1/messages', {
  method: 'POST',
  headers: headers(key),
  body: JSON.stringify({
   model,
   max_tokens: 32000,
   system,
   tools: [{ name: 'bokmal_translation', description: 'Return the Bokmål translation.', input_schema: schema }],
   tool_choice: { type: 'tool', name: 'bokmal_translation' },
   messages: [{ role: 'user', content: JSON.stringify(source) }],
  }),
 });
 const result = await response.json();
 const block = result.stop_reason === 'max_tokens' ? undefined
  : result.content?.find((part: { type?: string; name?: string }) => part?.type === 'tool_use' && part.name === 'bokmal_translation');
 return rowsFromKeyed(rows, block?.input, 'Claude');
}

export const listModels = (key: string, request: Request = fetch) =>
 fetchModelIds('Claude', 'https://api.anthropic.com/v1/models', headers(key), request);
