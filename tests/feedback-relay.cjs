const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { createHash } = require('node:crypto');

test('feedback relay sends to the fixed inbox and acknowledges retries without sending twice', () => {
 const deliveries = [];
 const properties = new Map();
 const relay = vm.createContext({
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: value => ({ setMimeType: () => value }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  PropertiesService: { getScriptProperties: () => ({
   getProperty: key => properties.get(key) ?? null,
   setProperty: (key, value) => properties.set(key, value),
  }) },
  Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, computeDigest: (algorithm, value) => [...createHash(algorithm).update(value).digest()], base64EncodeWebSafe: bytes => Buffer.from(bytes).toString('base64url') },
  MailApp: { sendEmail: (to, subject, body, options) => {
   if (to === 'fail@example.com') throw new Error('Confirmation failed');
   deliveries.push({ to, subject, body, replyTo: options?.replyTo });
  } },
 });
 const script = fs.readFileSync(path.join(__dirname, '../scripts/feedback-relay.gs'), 'utf8');
 vm.runInContext(script, relay);
 const submit = input => JSON.parse(relay.doPost({ postData: { contents: JSON.stringify(input) } }));
 const report = { id: 'ec137e4e-e189-4919-95ce-23380a58e518', name: 'Åse', email: 'ase@example.com', subject: 'Forslag', message: '  Forslag med æ, ø og å.  ' };
 assert.deepEqual(submit({ ...report, email: 'ase@example.com,other@example.com' }), { ok: false });
 assert.deepEqual(submit({ ...report, to: 'someone@example.com' }), { ok: true, confirmationSent: true });
 assert.deepEqual(submit(report), { ok: true, confirmationSent: true });
 assert.deepEqual(deliveries[0], { to: 'lysbringergullsky@gmail.com', subject: 'Solside Feedback [#0001] Forslag', body: 'Navn: Åse\nE-post: ase@example.com\nEmne: Forslag\n\nForslag med æ, ø og å.', replyTo: 'ase@example.com' });
 assert.equal(deliveries[1].to, 'ase@example.com');
 assert.equal(deliveries[1].subject, 'Takk for tilbakemeldingen til Solside [#0001]');
 assert.match(deliveries[1].body, /tar den med i vurderingen/);
 assert.doesNotMatch(deliveries[1].body, /Forslag med æ, ø og å/);
 assert.equal(deliveries.length, 2);

 const repeat = { ...report, id: 'ec137e4e-e189-4919-95ce-23380a58e519', email: 'ASE@example.com' };
 assert.deepEqual(submit(repeat), { ok: true, confirmationSent: true });
 assert.equal(deliveries[2].subject, 'Solside Feedback [#0002] Forslag');
 for (const suffix of ['520', '521', '522']) {
  assert.deepEqual(submit({ ...repeat, id: `ec137e4e-e189-4919-95ce-23380a58e${suffix}` }), { ok: true, confirmationSent: true });
 }
 assert.deepEqual(submit({ ...repeat, id: 'ec137e4e-e189-4919-95ce-23380a58e523' }), { ok: false, rateLimited: true });
 assert.deepEqual(submit(report), { ok: true, confirmationSent: true });
 assert.equal(deliveries.length, 10);
 const failedConfirmation = { ...report, id: 'ec137e4e-e189-4919-95ce-23380a58e524', email: 'fail@example.com' };
 assert.deepEqual(submit(failedConfirmation), { ok: true, confirmationSent: false });
 assert.deepEqual(submit(failedConfirmation), { ok: true, confirmationSent: false });
 assert.equal(deliveries.length, 11);
 assert.equal(deliveries[10].subject, 'Solside Feedback [#0006] Forslag');

 // Expired daily receipts do not reset the sequence.
 properties.delete('feedback-receipts');
 assert.deepEqual(submit({...report, id: 'ec137e4e-e189-4919-95ce-23380a58e525', subject: '  Ny idé  '}), {ok: true, confirmationSent: true});
 assert.equal(deliveries[11].subject, 'Solside Feedback [#0007] Ny idé');
 properties.set('feedback-last-number', '9999');
 assert.deepEqual(submit({...report, id: 'ec137e4e-e189-4919-95ce-23380a58e526'}), {ok: true, confirmationSent: true});
 assert.equal(deliveries[13].subject, 'Solside Feedback [#10000] Forslag');
});
