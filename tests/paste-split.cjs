const {test} = require('node:test');
const assert = require('node:assert/strict');
const {normalizeProject, UNTITLED_TITLE} = require('../dist-electron/shared/project');
const {plainPasteParagraphs, splitPaste} = require('../dist-electron/shared/rich-text');

const paragraph = (text, kind = 'paragraph') => ({kind, text: [{text}]});
const block = (id, kind, original, translation = []) => ({id, kind, original: {text: original}, translation: {text: translation}});
const plain = spans => spans.map(span => span.text).join('');
const projectWith = (...blocks) => ({
 id: 'article', title: 'Before the paste', url: 'https://example.com', updatedAt: '2026-12-01', schemaVersion: 4,
 blocks,
 paragraphs: blocks.filter(row => !['image', 'factbox'].includes(row.kind)).map(row =>
  ({id: row.id, original: plain(row.original.text), translation: plain(row.translation.text)})),
});

test('plain paste uses blank lines as paragraph separators and keeps single breaks inside', () => {
 assert.deepEqual(plainPasteParagraphs('\r\n  First\r\ncontinued\r\n\u00a0\r\nSecond\rlast\r\n'), [
  paragraph('  First\ncontinued'), paragraph('Second\nlast'),
 ]);
 assert.deepEqual(plainPasteParagraphs('First\nSecond\rThird\n'), [
  paragraph('First'), paragraph('Second'), paragraph('Third'),
 ]);
 assert.deepEqual(plainPasteParagraphs('One paragraph\n\n'), [paragraph('One paragraph')]);
 assert.deepEqual(plainPasteParagraphs('One paragraph\nstill the same paragraph\n\n'), [
  paragraph('One paragraph\nstill the same paragraph'),
 ]);
 assert.deepEqual(plainPasteParagraphs(' \r\n\t\u00a0\n'), []);
});

test('split replaces a selection and preserves marked edges, row order and paired Norwegian text', () => {
 const before = {text: 'Start ', marks: ['bold']};
 const after = {text: ' end', marks: ['italic'], href: 'https://example.com/end'};
 const norwegian = [{text: 'Behold denne teksten', marks: ['underline']}];
 const project = projectWith(
  block('h', 'headline', [{text: 'Before the paste'}]),
  block('lead', 'lead', [before, {text: 'replace me'}, after], norwegian),
  block('untouched', 'paragraph', [{text: 'Untouched'}], [{text: 'Urørt'}]),
 );
 const snapshot = structuredClone(project);
 const pasted = [paragraph('first', 'subheading'), paragraph('second', 'subheading'), paragraph('last\nline')];
 const result = splitPaste(project, 'lead', {before: [before], paragraphs: pasted, after: [after]});
 const [headline, lead, heading, last, untouched] = result.project.blocks;
 assert.deepEqual(lead, block('lead', 'lead', [before, ...pasted[0].text], norwegian));
 assert.deepEqual(heading, block(heading.id, 'subheading', pasted[1].text));
 assert.deepEqual(last, block(last.id, 'paragraph', [...pasted[2].text, after]));
 assert.deepEqual(headline, snapshot.blocks[0]);
 assert.deepEqual(untouched, snapshot.blocks[2]);
 assert.equal(result.project.title, snapshot.title);
 assert.deepEqual(result.project.paragraphs.map(row => row.id), result.project.blocks.map(row => row.id));
 assert.deepEqual(result.project.paragraphs.map(row => [row.original, row.translation]), [
  ['Before the paste', ''], ['Start first', 'Behold denne teksten'], ['second', ''], ['last\nline end', ''], ['Untouched', 'Urørt'],
 ]);
 assert.deepEqual(normalizeProject(result.project), result.project);
 assert.deepEqual(result.caret, {id: last.id, offset: 9});
 assert.deepEqual(result.resetIds, ['lead']);
 assert.deepEqual(project, snapshot);
});

test('fresh title split replaces the virtual title and reuses the empty pair with the pasted kind', () => {
 const project = {
  id: 'fresh', title: UNTITLED_TITLE, url: '', updatedAt: '',
  paragraphs: [{id: 'starter', original: '', translation: ''}],
 };
 const result = splitPaste(project, 'fresh:headline', {
  before: [{text: UNTITLED_TITLE.slice(0, 8)}], after: [{text: UNTITLED_TITLE.slice(8)}],
  paragraphs: [paragraph('Document title'), paragraph('Heading', 'subheading'), paragraph('Body')],
 });
 assert.deepEqual(result.project.blocks.map(row => [row.kind, plain(row.original.text)]), [
  ['headline', 'Document title'], ['subheading', 'Heading'], ['paragraph', 'Body'],
 ]);
 assert.equal(result.project.title, 'Document title');
 assert.deepEqual(result.resetIds, ['fresh:headline', 'starter']);
 assert.deepEqual(result.project.paragraphs.slice(0, 2), [
  {id: 'fresh:headline', original: 'Document title', translation: ''},
  {id: 'starter', original: 'Heading', translation: ''},
 ]);
 assert.equal(project.blocks, undefined);
});

test('split keeps real title text around the selection and only reuses a completely empty pair', () => {
 const title = block('h', 'headline', [{text: 'Old title'}], [{text: 'Gammel tittel'}]);
 const pair = block('pair', 'paragraph', [], [{text: 'Bare norsk'}]);
 const paste = {before: [{text: 'Old '}], after: [{text: ' title'}], paragraphs: [paragraph('new'), paragraph('body')]};
 const withTranslation = splitPaste(projectWith(title, pair), 'h', paste);
 assert.equal(withTranslation.project.title, 'Old new');
 assert.deepEqual(withTranslation.project.blocks[0].translation, title.translation);
 assert.deepEqual(withTranslation.project.blocks[1].original.text, [{text: 'body'}, {text: ' title'}]);
 assert.deepEqual(withTranslation.project.blocks[2], pair);

 const empty = block('blank', 'paragraph', []);
 const withMoreRows = splitPaste(projectWith(title, empty, pair), 'h', paste);
 assert.deepEqual(withMoreRows.project.blocks.slice(2), [empty, pair]);
 const withBlankHeading = splitPaste(projectWith(title, {...empty, kind: 'subheading'}), 'h', paste);
 assert.equal(withBlankHeading.project.blocks[1].id, 'blank');
 assert.equal(withBlankHeading.project.blocks[1].kind, 'paragraph');
 const typedUntitled = projectWith(block('h', 'headline', [{text: UNTITLED_TITLE}]), empty);
 typedUntitled.title = UNTITLED_TITLE;
 const edit = splitPaste(typedUntitled, 'h', {...paste, before: [{text: UNTITLED_TITLE + ' '}]});
 assert.equal(edit.project.title, UNTITLED_TITLE + ' new');
});

test('split declines a single paragraph, a fact box and a paste into its descendants', () => {
 const fact = {...block('facts', 'factbox', []), children: [block('fact-text', 'paragraph', [{text: 'Fact'}])]};
 const project = projectWith(block('body', 'paragraph', []), fact);
 const paste = {before: [], after: [], paragraphs: [paragraph('one'), paragraph('two')]};
 assert.equal(splitPaste(project, 'body', {...paste, paragraphs: [paragraph('only one')]}), undefined);
 assert.equal(splitPaste(project, 'facts', paste), undefined);
 assert.equal(splitPaste(project, 'fact-text', paste), undefined);
 assert.equal(splitPaste(project, 'unknown', paste), undefined);
});
