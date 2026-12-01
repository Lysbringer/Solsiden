const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function run(fn, query = '') {
 const { createServer } = await import('vite');
 const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
 await server.listen();
 const browser = await chromium.launch({ headless: true });
 try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/tests/fixtures/harness/ai-services.html' + query);
  await fn(page);
 } finally { await browser.close(); await server.close(); }
}

test('settings list services, save key and picked model, and remove', () => run(async page => {
 const section = page.getByRole('region', { name: 'Andre AI-tjenester' });
 for (const name of ['OpenAI', 'Claude', 'Grok']) await section.getByRole('group', { name }).waitFor();
 const openai = section.getByRole('group', { name: 'OpenAI' });
 assert.equal(await openai.getByLabel('Nøkkel').isVisible(), false, 'services start collapsed');
 await openai.locator('summary').click();
 await openai.getByLabel('Nøkkel').fill('sk-test');
 await openai.getByLabel('Modellnavn').fill('model-b');
 await openai.getByRole('button', { name: 'Lagre' }).click();
 await page.waitForFunction(() => window.calls.length === 1);
 assert.deepEqual(await page.evaluate(() => window.calls[0]), ['save', 'OpenAI', 'sk-test', 'model-b']);
 assert.equal(await page.evaluate(() => window.changed), 1);
 const claude = section.getByRole('group', { name: 'Claude' });
 await claude.locator('summary').click();
 await claude.getByRole('button', { name: 'Fjern' }).click();
 await page.waitForFunction(() => window.calls.length === 2);
 assert.deepEqual(await page.evaluate(() => window.calls[1]), ['remove', 'Anthropic']);
 assert.equal(await openai.getByRole('button', { name: 'Fjern' }).count(), 0);
}));

test('free-text model still saves when the model list fails', () => run(async page => {
 const claude = page.getByRole('group', { name: 'Claude' });
 await claude.locator('summary').click();
 await claude.getByRole('status').filter({ hasText: 'Kunne ikke hente modeller' }).waitFor();
 await claude.getByLabel('Modellnavn').fill('claude-egen');
 await claude.getByRole('button', { name: 'Lagre' }).click();
 await page.waitForFunction(() => window.calls.length === 1);
 assert.deepEqual(await page.evaluate(() => window.calls[0]), ['save', 'Anthropic', '', 'claude-egen']);
}, '?models=fail'));

test('translate menu is hidden without services and picks a configured one', () => run(async page => {
 assert.equal(await page.locator('#menu-none').getByRole('button').count(), 0);
 await page.locator('#menu-configured').getByRole('button', { name: 'Oversett med annen AI' }).click();
 assert.equal(await page.getByRole('menuitem', { name: 'OpenAI' }).count(), 0);
 await page.getByRole('menuitem', { name: 'Claude' }).click();
 assert.deepEqual(await page.evaluate(() => window.picked), ['Anthropic']);
 assert.equal(await page.getByRole('menu').count(), 0);
}));
