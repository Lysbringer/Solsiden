import React from 'react';
import { createRoot } from 'react-dom/client';
import { FinishedArticlePreview } from '../../../src/renderer/FinishedArticlePreview';
import '../../../src/renderer/style.css';
const w = window as any;
w.log = [];
const t = (text: string) => [{ text }];
const block = (id: string, kind: string, original: string, translation: string, extra: object = {}) => ({ id, kind, original: { text: t(original) }, translation: { text: translation ? t(translation) : [] }, ...extra });
const image = (id: string, src: string, shown?: string) => ({ id, kind: 'image', original: { text: [], image: { src, alt: '', ...(shown ? { shown } : {}) } }, translation: { text: [] } });
const blocks = location.search.includes('empty') ? [block('h', 'headline', 'English headline', ''), block('x', 'paragraph', 'English paragraph', '')] : [
 block('h', 'headline', 'English headline', 'Norsk tittel'),
 block('l', 'lead', 'English lead', 'Ingressen'),
 image('p1', 'https://example.com/saved.jpg', 'https://example.com/shown.jpg'),
 block('c1', 'caption', 'Photo: NTB', 'Foto: NTB'),
 image('p2', 'https://example.com/two.jpg'),
 image('p3', 'https://example.com/three.webp'),
 image('p4', 'https://example.com/four.jpg'),
 { id: 'link', kind: 'paragraph', original: { text: t('A link') }, translation: { text: [{ text: 'En ' }, { text: 'lenke', href: 'https://example.com/a' }] } },
 block('u', 'paragraph', 'An untranslated paragraph about the coast', ''),
 ...Array.from({ length: 20 }, (_, i) => block('f' + i, 'paragraph', 'Filler ' + i, `Avsnitt ${i + 1} med norsk tekst som fyller opp siden.`)),
 { id: 'box', kind: 'factbox', original: { text: [] }, translation: { text: [] }, children: [
  block('bl', 'caption', 'Facts', 'Fakta', { factRole: 'label' }),
  block('bt', 'subheading', 'Numbers', 'Tall', { factRole: 'title' }),
  block('b3', 'paragraph', 'Third', 'Tredje', { factRole: 'list-item', listStyle: 'ordered', ordinal: 3 }),
  block('b4', 'paragraph', 'Fourth', '', { factRole: 'list-item', listStyle: 'ordered', ordinal: 4 }),
 ] },
];
const project = { id: 'demo', title: 'English headline', url: 'https://example.com/a', updatedAt: '', schemaVersion: 4, blocks, paragraphs: [] };
w.desktop = {
 fetchFinishedPictures: async (session: string, pictures: unknown) => { w.log.push(['fetch', session, pictures]); },
 onFinishedPicture: (listener: unknown) => { w.emit = listener; return () => w.log.push(['unsubscribe']); },
 closeFinishedPictures: async (session: string) => { w.log.push(['close-pictures', session]); },
 copyFinishedArticle: async (p: { id: string }, session: string) => { w.log.push(['copy', p.id, session]); },
 chooseWordFile: async (session: string, title: string) => { w.log.push(['choose', session, title]); return w.chooseAnswer === undefined ? 'token-1' : w.chooseAnswer; },
 saveWordFile: async (token: string, p: { id: string }, session: string, converted: { id: string; data: Uint8Array }[]) => {
  w.log.push(['save', token, p.id, session, converted.map(c => [c.id, Array.from(c.data.slice(0, 8))])]);
  return { path: 'C:\\Users\\x\\Documents\\Norsk tittel.docx', omitted: 1 };
 },
};
function Host() {
 const [open, setOpen] = React.useState(true);
 return open ? <FinishedArticlePreview project={project as any} onClose={() => { w.log.push(['close']); setOpen(false); }} /> : <p>Lukket</p>;
}
createRoot(document.getElementById('root')!).render(<Host />);
