const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSettingsStore, SettingsKeyError } = require('../dist-electron/main/settings-store.js');

const cipher = {
 available: () => true,
 encrypt: text => Buffer.from('x' + text).toString('base64'),
 decrypt: value => Buffer.from(value, 'base64').toString().slice(1),
};
function tempFile(content) {
 const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'solside-settings-')), 'settings.json');
 if (content !== undefined) fs.writeFileSync(file, JSON.stringify(content));
 return file;
}

test('legacy and current settings files keep their keys', () => {
 const legacy = createSettingsStore(tempFile({ provider: 'OpenAI', key: cipher.encrypt('old') }), cipher);
 assert.deepEqual(legacy.configuredKeys(), ['OpenAI']);
 assert.equal(legacy.readKey('OpenAI'), 'old');

 const file = tempFile({ provider: 'OpenAI', keys: { OpenAI: cipher.encrypt('o'), DeepL: cipher.encrypt('d') }, extra: 1 });
 const store = createSettingsStore(file, cipher);
 store.writeKey('xAI', '  k\n');
 const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
 assert.equal(saved.extra, 1);
 assert.equal(store.readKey('OpenAI'), 'o');
 assert.equal(store.readKey('DeepL'), 'd');
 assert.equal(store.readKey('xAI'), 'k');
 assert.deepEqual(store.configuredKeys().sort(), ['DeepL', 'OpenAI', 'xAI']);
});

test('legacy single key survives a write of another key', () => {
 const file = tempFile({ provider: 'DeepL', key: cipher.encrypt('legacy:fx') });
 const store = createSettingsStore(file, cipher);
 store.writeKey('OpenAI', 'o');
 assert.equal(createSettingsStore(file, cipher).readKey('DeepL'), 'legacy:fx');
});

test('blank keys never overwrite stored keys, and missing files read as empty', () => {
 const file = tempFile();
 const store = createSettingsStore(file, cipher);
 assert.equal(store.hasKey('DeepL'), false);
 assert.equal(store.readKey('DeepL'), undefined);
 store.writeKey('DeepL', 'abc:fx');
 store.writeKey('DeepL', '   ');
 assert.equal(store.readKey('DeepL'), 'abc:fx');
 store.removeKey('DeepL');
 assert.equal(store.hasKey('DeepL'), false);
});

test('unreadable keys raise SettingsKeyError and unavailable encryption refuses to save', () => {
 const broken = { ...cipher, decrypt: () => { throw new Error('bad'); } };
 const store = createSettingsStore(tempFile({ keys: { DeepL: 'zzz' } }), broken);
 assert.throws(() => store.readKey('DeepL'), SettingsKeyError);
 const locked = createSettingsStore(tempFile(), { ...cipher, available: () => false });
 assert.throws(() => locked.writeKey('DeepL', 'k'));
});

test('models are stored per service and blank removes', () => {
 const file = tempFile();
 const store = createSettingsStore(file, cipher);
 store.writeModel('Anthropic', ' claude-opus-5-5 ');
 assert.equal(store.readModel('Anthropic'), 'claude-opus-5-5');
 assert.equal(store.readModel('OpenAI'), undefined);
 store.writeModel('Anthropic', '');
 assert.equal(store.readModel('Anthropic'), undefined);
});
