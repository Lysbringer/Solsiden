// Picture type and pixel size from the file header only. Picture data is never
// decoded in the main process.
export type PictureMime = 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
const has = (d: Uint8Array, at: number, text: string) => d.length >= at + text.length && [...text].every((c, i) => d[at + i] === c.charCodeAt(0));
const be16 = (d: Uint8Array, i: number) => d[i] * 0x100 + d[i + 1];
const be32 = (d: Uint8Array, i: number) => d[i] * 0x1000000 + d[i + 1] * 0x10000 + d[i + 2] * 0x100 + d[i + 3];
const le16 = (d: Uint8Array, i: number) => d[i] + d[i + 1] * 0x100;
const le24 = (d: Uint8Array, i: number) => d[i] + d[i + 1] * 0x100 + d[i + 2] * 0x10000;
const le32 = (d: Uint8Array, i: number) => le24(d, i) + d[i + 3] * 0x1000000;
const sized = (mime: PictureMime, width: number, height: number) => width > 0 && height > 0 ? { mime, width, height } : undefined;
export function pictureInfo(data: Uint8Array): { mime: PictureMime; width: number; height: number } | undefined {
 if (data.length >= 24 && data[0] === 0x89 && has(data, 1, 'PNG\r\n\x1a\n') && has(data, 12, 'IHDR')) return sized('image/png', be32(data, 16), be32(data, 20));
 if (data.length >= 10 && (has(data, 0, 'GIF87a') || has(data, 0, 'GIF89a'))) return sized('image/gif', le16(data, 6), le16(data, 8));
 if (has(data, 0, 'RIFF') && has(data, 8, 'WEBP')) {
  if (has(data, 12, 'VP8 ') && data.length >= 30) return sized('image/webp', le16(data, 26) & 0x3fff, le16(data, 28) & 0x3fff);
  if (has(data, 12, 'VP8L') && data.length >= 25) { const bits = le32(data, 21); return sized('image/webp', (bits % 0x4000) + 1, (Math.floor(bits / 0x4000) % 0x4000) + 1); }
  if (has(data, 12, 'VP8X') && data.length >= 30) return sized('image/webp', le24(data, 24) + 1, le24(data, 27) + 1);
  return undefined;
 }
 if (data.length >= 4 && data[0] === 0xFF && data[1] === 0xD8) {
  let i = 2;
  while (i + 3 < data.length) {
   if (data[i] !== 0xFF) return undefined;
   const marker = data[i + 1];
   if (marker === 0xFF) { i++; continue; }
   if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD8)) { i += 2; continue; }
   if (marker === 0xD9 || marker === 0xDA) return undefined;
   if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) return i + 9 <= data.length ? sized('image/jpeg', be16(data, i + 7), be16(data, i + 5)) : undefined;
   i += 2 + be16(data, i + 2);
  }
 }
 return undefined;
}
