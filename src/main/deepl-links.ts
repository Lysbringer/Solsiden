// Only pages on DeepL's own site may be opened from the connection guide.
export function isDeepLPageUrl(url: string): boolean {
 try { const parsed = new URL(url); return parsed.protocol === 'https:' && parsed.origin === 'https://www.deepl.com'; } catch { return false; }
}
