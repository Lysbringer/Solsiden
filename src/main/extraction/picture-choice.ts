import { safeURL } from '../../shared/safe-url';
// The picture a browser shows: the same choice a desktop browser makes among
// a page's <picture> sources and srcset candidates, on a sharp screen.
interface Candidate { url: string; width?: number; density: number }
// HTML srcset rules: URLs may contain commas (e.g. "w_800,h_600"); a URL ends
// at whitespace, and descriptors run to the next comma.
function parseSrcset(srcset: string): Candidate[] {
 const result: Candidate[] = []; let i = 0;
 while (i < srcset.length) {
  while (i < srcset.length && /[\s,]/.test(srcset[i])) i++;
  if (i >= srcset.length) break;
  let start = i; while (i < srcset.length && !/\s/.test(srcset[i])) i++;
  let url = srcset.slice(start, i); const descriptors: string[] = [];
  if (url.endsWith(',')) url = url.replace(/,+$/, '');
  else { start = i; while (i < srcset.length && srcset[i] !== ',') i++; descriptors.push(...srcset.slice(start, i).trim().split(/\s+/).filter(Boolean)); }
  const candidate: Candidate = { url, density: 1 };
  for (const d of descriptors) {
   if (/^\d+w$/.test(d)) candidate.width = Number(d.slice(0, -1));
   else if (/^\d*\.?\d+x$/.test(d)) candidate.density = Number(d.slice(0, -1));
  }
  if (url) result.push(candidate);
 }
 return result;
}
export function largestCandidate(srcset: string, base: string): string | undefined {
 const safe = parseSrcset(srcset).map(c => ({ ...c, url: safeURL(c.url, base) })).filter((c): c is Candidate => !!c.url);
 if (!safe.length) return undefined;
 const byWidth = safe.some(c => c.width !== undefined);
 const size = (c: Candidate) => byWidth ? c.width ?? -1 : c.density;
 return safe.reduce((best, c) => size(c) > size(best) ? c : best).url;
}
const DESKTOP_WIDTH = 1920;
export function desktopMediaMatches(media: string): boolean {
 return media.toLowerCase().split(/\s+and\s+/).every(part => {
  const p = part.trim();
  if (p === 'all' || p === 'screen') return true;
  const m = /^\(\s*(min|max)-width\s*:\s*(\d+(?:\.\d+)?)px\s*\)$/.exec(p);
  return !!m && (m[1] === 'min' ? Number(m[2]) <= DESKTOP_WIDTH : Number(m[2]) >= DESKTOP_WIDTH);
 });
}
const USABLE_TYPES = ['', 'image/webp', 'image/jpeg', 'image/jpg', 'image/png', 'image/gif'];
export function shownPicture(img: Element, base: string): string | undefined {
 const picture = img.parentElement?.tagName === 'PICTURE' ? img.parentElement : undefined;
 if (picture) for (const source of Array.from(picture.children).filter(e => e.tagName === 'SOURCE')) {
  const srcset = source.getAttribute('srcset'); const media = source.getAttribute('media');
  if (!srcset || !USABLE_TYPES.includes((source.getAttribute('type') ?? '').trim().toLowerCase()) || (media && !desktopMediaMatches(media))) continue;
  return largestCandidate(srcset, base);
 }
 const own = img.getAttribute('srcset'); const fromSrcset = own ? largestCandidate(own, base) : undefined;
 if (fromSrcset) return fromSrcset;
 const raw = img.getAttribute('src') || img.getAttribute('data-src');
 return raw ? safeURL(raw, base) : undefined;
}
