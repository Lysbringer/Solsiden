import { SOURCE_LANGUAGES, type SourceLanguage } from './source-language';

// Adapted from the editorial guidance at https://github.com/sivert-io/sprakvask.
export function bokmalNewsStyle(language: SourceLanguage = 'en') {
 const source = SOURCE_LANGUAGES[language].english;
 return [
  'Write idiomatic Bokmål in a neutral Norwegian news style.',
  'Use natural Norwegian word order and established Norwegian terms. Recast sentences when ' + source + ' syntax, idioms or noun-heavy phrasing would sound translated. Prefer concrete verbs and clear attribution.',
  'Use sentence case in headlines, with capitals only at the start and where Norwegian spelling requires them, such as proper names.' + (language === 'en' ? ' Never copy English title case.' : '') + ' Prefer clear phrases such as «samtaler om atomrisiko» over invented compounds.',
  'Use Norwegian quotation marks («…»), dashes (–), date and number conventions. Keep names, titles, figures, facts, quotations, uncertainty and attribution faithful to the ' + source + '.',
  // Swedish is close enough to Norwegian that words and spellings slip through unchanged.
  ...(language === 'sv' ? ['Swedish and Norwegian share many words that look alike but differ in meaning or use. Watch for false friends such as rolig, rar and semester, and use Norwegian words, spelling and inflection, never Swedish forms. Keep Swedish letters such as ä and ö only in proper names.'] : []),
  'Read each block as a whole before assigning text to formatting spans. Keep linked and emphasized words meaningful and preserve spacing and line breaks. Do not add information or commentary.',
 ].join(' ');
}
