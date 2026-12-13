/** The language an article is translated from. Articles saved before this choice existed are English. */
export type SourceLanguage = 'en' | 'sv';

export const SOURCE_LANGUAGES: Record<SourceLanguage, {
 /** In the dropdown and in field names, as in «Svensk avsnitt». */
 label: string;
 /** As in «Skriv svensk tekst». */
 adjective: string;
 /** As in «den svenske teksten». */
 definite: string;
 /** The language's name in the English instructions to the AI services. */
 english: string;
 /** DeepL's language code. */
 deepL: string;
}> = {
 en: { label: 'Engelsk', adjective: 'engelsk', definite: 'engelske', english: 'English', deepL: 'EN' },
 sv: { label: 'Svensk', adjective: 'svensk', definite: 'svenske', english: 'Swedish', deepL: 'SV' },
};

export const isSourceLanguage = (value: unknown): value is SourceLanguage =>
 typeof value === 'string' && Object.hasOwn(SOURCE_LANGUAGES, value);

/** Checks a language that arrives from the window. A missing language means English. */
export function sourceLanguage(value: unknown): SourceLanguage {
 if (value === undefined) return 'en';
 if (isSourceLanguage(value)) return value;
 throw new Error('Ukjent originalspråk.');
}

export const articleLanguage = (article: { sourceLanguage?: SourceLanguage }): SourceLanguage => article.sourceLanguage ?? 'en';

/** The language a web page declares, such as «sv-SE». Languages Solside cannot translate from give undefined. */
export function declaredLanguage(lang: string | null | undefined): SourceLanguage | undefined {
 const primary = lang?.trim().toLowerCase().split(/[-_]/)[0];
 return isSourceLanguage(primary) ? primary : undefined;
}
