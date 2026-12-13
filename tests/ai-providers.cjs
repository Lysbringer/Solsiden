const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AI_SERVICES } = require('../dist-electron/main/ai-providers/index.js');
const openai = require('../dist-electron/main/ai-providers/openai.js');
const anthropic = require('../dist-electron/main/ai-providers/anthropic.js');
const xai = require('../dist-electron/main/ai-providers/xai.js');
const { buildRowSchema, validateRows } = require('../dist-electron/main/ai-providers/shared.js');

const source = [['A ', 'headline'], ['Next paragraph']];
const translated = [['En ', 'overskrift'], ['Neste avsnitt']];
const blocks = rows => Object.fromEntries(rows.map((row, i) => ['b' + i, Object.fromEntries(row.map((t, o) => ['s' + o, t]))]));
const completion = (rows, finish = 'stop') => Response.json({ choices: [{ finish_reason: finish, message: { content: JSON.stringify(blocks(rows)) } }] });
const toolUse = (rows, stop = 'tool_use') => Response.json({ stop_reason: stop, content: [{ type: 'text', text: 'ok' }, { type: 'tool_use', name: 'bokmal_translation', input: blocks(rows) }] });

test('registry has labels and default models', () => {
 assert.deepEqual(Object.entries(AI_SERVICES).map(([id, s]) => [id, s.label, s.defaultModel]), [
  ['OpenAI', 'OpenAI', 'gpt-5.4'], ['Anthropic', 'Claude', 'claude-opus-5-5'], ['xAI', 'Grok', 'grok-4.7'],
 ]);
});

test('buildRowSchema keys source by block and span', () => {
 const { source: s, schema } = buildRowSchema(source);
 assert.deepEqual(s, { b0: { s0: 'A ', s1: 'headline' }, b1: { s0: 'Next paragraph' } });
 assert.deepEqual(schema.properties.b0.required, ['s0', 's1']);
 assert.throws(() => buildRowSchema([]), /Ugyldig/);
});

test('OpenAI sends model, bearer key and returns aligned rows', async () => {
 const result = await openai.translate(source, 'k1', 'gpt-custom', async (url, o) => {
  assert.equal(url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(o.headers.Authorization, 'Bearer k1');
  const body = JSON.parse(o.body);
  assert.equal(body.model, 'gpt-custom');
  assert.equal(body.store, false);
  return completion(translated);
 });
 assert.deepEqual(result, translated);
});

test('xAI sends model, bearer key, no store, and returns aligned rows', async () => {
 const result = await xai.translate(source, 'k2', 'grok-x', async (url, o) => {
  assert.equal(url, 'https://api.x.ai/v1/chat/completions');
  assert.equal(o.headers.Authorization, 'Bearer k2');
  const body = JSON.parse(o.body);
  assert.equal(body.model, 'grok-x');
  assert.equal('store' in body, false);
  assert.equal(body.response_format.type, 'json_schema');
  return completion(translated);
 });
 assert.deepEqual(result, translated);
});

test('Anthropic uses forced tool use and reads the tool input', async () => {
 const result = await anthropic.translate(source, 'k3', 'claude-x', async (url, o) => {
  assert.equal(url, 'https://api.anthropic.com/v1/messages');
  assert.equal(o.headers['x-api-key'], 'k3');
  assert.equal(o.headers['anthropic-version'], '2023-06-01');
  const body = JSON.parse(o.body);
  assert.equal(body.model, 'claude-x');
  assert.equal(body.max_tokens, 32000);
  assert.equal(body.tool_choice.name, 'bokmal_translation');
  assert.equal(body.tool_choice.type, 'tool');
  assert.equal(body.tools[0].name, 'bokmal_translation');
  assert.deepEqual(body.tools[0].input_schema.properties.b0.required, ['s0', 's1']);
  return toolUse(translated);
 });
 assert.deepEqual(result, translated);
});

test('listModels filters per service', async () => {
 const list = ids => async () => Response.json({ data: ids.map(id => ({ id })) });
 assert.deepEqual(await openai.listModels('k', list(['text-embedding-3', 'gpt-5.4', 'o3', 'gpt-4o-audio-preview', 'whisper-1', 'gpt-4.1', 'gpt-image-1', 'o4-mini'])), ['gpt-4.1', 'gpt-5.4', 'o3', 'o4-mini']);
 assert.deepEqual(await xai.listModels('k', list(['grok-4', 'grok-2-image', 'other', 'grok-3'])), ['grok-3', 'grok-4']);
 assert.deepEqual(await anthropic.listModels('k', async (url, o) => {
  assert.equal(url, 'https://api.anthropic.com/v1/models');
  assert.equal(o.headers['x-api-key'], 'k');
  return Response.json({ data: [{ id: 'claude-a' }, { id: 'claude-b' }] });
 }), ['claude-a', 'claude-b']);
 await assert.rejects(openai.listModels('k', async () => new Response(null, { status: 401 })), /OpenAI avviste nøkkelen/);
});

test('error messages are Norwegian and name the service', async () => {
 const status = (s, body = null) => async () => new Response(body, { status: s });
 await assert.rejects(openai.translate(source, 'k', 'gpt-x', status(404)), /modellen «gpt-x» finnes ikke/);
 await assert.rejects(anthropic.translate(source, 'k', 'claude-q', status(400, '{"error":{"message":"model: claude-q"}}')), /Claude: modellen «claude-q» finnes ikke/);
 await assert.rejects(xai.translate(source, 'k', 'grok-4', status(403)), /Grok avviste nøkkelen\. Sjekk den i Innstillinger\./);
 await assert.rejects(xai.translate(source, 'k', 'grok-4', status(429)), /Grok.*(kvote|grense)/);
 await assert.rejects(openai.translate(source, 'k', 'm', status(500)), /HTTP 500/);
 await assert.rejects(openai.translate(source, 'k', 'm', async () => { throw new DOMException('t', 'TimeoutError'); }), /tok for lang tid/);
});

test('misaligned, empty and truncated results are rejected', async () => {
 const one = [['A ', 'headline']];
 await assert.rejects(openai.translate(one, 'k', 'm', async () => completion([['Overskrift']])), /feil rekkefølge/);
 await assert.rejects(openai.translate(one, 'k', 'm', async () => completion([['', '']])), /feil rekkefølge/);
 await assert.rejects(openai.translate(one, 'k', 'm', async () => completion([['En ', 'overskrift']], 'length')), /ufullstendig/);
 await assert.rejects(anthropic.translate(one, 'k', 'm', async () => toolUse([['Overskrift']])), /feil rekkefølge/);
 await assert.rejects(anthropic.translate(one, 'k', 'm', async () => toolUse([['En ', 'overskrift']], 'max_tokens')), /ufullstendig/);
 assert.throws(() => validateRows(one, [['x', 'y'], ['z']], 'Claude'), /Claude/);
});

test('allows an empty formatting span when the block has text', async () => {
 assert.deepEqual(await openai.translate([['The ', 'meeting']], 'k', 'm', async () => completion([['', 'Møtet']])), [['', 'Møtet']]);
});

test('each AI service is told the article language, and Swedish gets a false-friend warning', async () => {
 const prompt = async (id, language) => {
  let sent;
  await AI_SERVICES[id].translate(source, 'k', 'm', async (_url, o) => {
   const body = JSON.parse(o.body);
   sent = id === 'Anthropic' ? body.system : body.messages[0].content;
   return id === 'Anthropic' ? toolUse(translated) : completion(translated);
  }, language);
  return sent;
 };
 for (const id of ['OpenAI', 'Anthropic', 'xAI']) {
  const swedish = await prompt(id, 'sv');
  assert.match(swedish, /\bSwedish\b/, id);
  assert.doesNotMatch(swedish, /\bEnglish\b/, id);
  assert.match(swedish, /false friends/, id);
  const english = await prompt(id, undefined);
  assert.match(english, /\bEnglish\b/, id);
  assert.doesNotMatch(english, /\bSwedish\b|false friends/, id);
 }
});

test('an AI service is never called with an unknown article language', async () => {
 const request = async () => { throw new Error('The service must not be called'); };
 for (const id of ['OpenAI', 'Anthropic', 'xAI']) {
  await assert.rejects(AI_SERVICES[id].translate(source, 'k', 'm', request, 'de'), /originalspråk/, id);
 }
});
