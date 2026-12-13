import type { AIServiceId } from '../../shared/types';
import type { SourceLanguage } from '../../shared/source-language';
import * as anthropic from './anthropic';
import * as openai from './openai';
import * as xai from './xai';

export interface AIService {
 label: string;
 defaultModel: string;
 translate(rows: string[][], key: string, model: string, request?: typeof fetch, language?: SourceLanguage): Promise<string[][]>;
 listModels(key: string, request?: typeof fetch): Promise<string[]>;
}

export const AI_SERVICES: Record<AIServiceId, AIService> = {
 OpenAI: { label: 'OpenAI', defaultModel: 'gpt-5.4', ...openai },
 Anthropic: { label: 'Claude', defaultModel: 'claude-opus-5-5', ...anthropic },
 xAI: { label: 'Grok', defaultModel: 'grok-4.7', ...xai },
};
