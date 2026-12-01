import { translate } from './ai-providers/openai';

export function translateToBokmal(input: unknown, key: string, request = fetch, model = 'gpt-5.4'): Promise<string[][]> {
 return translate(input as string[][], key, model, request);
}
