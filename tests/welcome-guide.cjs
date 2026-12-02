const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const HIDDEN_KEY = 'solside.welcomeGuideHidden';
const TITLES = ['Koble til DeepL', 'Se forbruket', 'Hent artikkelen', 'Oversett', 'Les gjennom', 'Lagre', 'Last ned Word-filen'];
const TARGETS = [
 '.editor-status [data-help="deepl-usage"]',
 '.editor-status [data-help="deepl-usage"]',
 'section.url',
 '[data-help="deepl-translate"]',
 '.article-workspace-shell',
 '[data-help="article-save"]',
 '[data-help="finished-article"]'
];

let server, browser, baseURL;
before(async () => {
 const { createServer } = await import('vite');
 server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
 await server.listen();
 baseURL = `http://127.0.0.1:${server.httpServer.address().port}`;
 browser = await chromium.launch({ headless: true });
});
after(async () => {
 try { await browser?.close(); }
 finally { await server?.close(); }
});

async function withApp({ viewport = { width: 1440, height: 940 }, deepL = 'missing', storage = {}, projects = [], updateState }, run) {
 const page = await browser.newPage({ viewport });
 page.setDefaultTimeout(6000);
 page.setDefaultNavigationTimeout(30000);
 try {
  await page.addInitScript(({ deepL, storage, projects, updateState }) => {
   for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
   const deepLUsage = async () => {
    if (deepL === 'pending') return new Promise(() => {});
    if (deepL === 'ok') return { ok: true, usage: { count: 1200, limit: 500000 } };
    return { ok: false, kind: 'missing', message: '' };
   };
   window.desktop = { list: async () => structuredClone(projects), setDirty() {}, onCloseCheck: () => () => {}, save: async p => p, deepLUsage };
   if (updateState) {
    window.desktop.updateState = async () => updateState;
    window.desktop.onUpdateState = () => () => {};
   }
  }, { deepL, storage, projects, updateState });
  await page.goto(`${baseURL}/`);
  await run(page);
 } finally {
  await page.close();
 }
}

const dialog = page => page.getByRole('dialog', { name: 'Velkomstguide', exact: true });
const button = (page, name) => dialog(page).getByRole('button', { name, exact: true });
const checkbox = page => dialog(page).getByRole('checkbox', { name: 'Ikke vis igjen', exact: true });
const guideDetached = page => page.locator('dialog.welcome-guide').waitFor({ state: 'detached' });

function stepTitle(page, title) {
 return dialog(page).getByRole('heading', { level: 2, name: title, exact: true }).waitFor();
}

async function advance(page, steps) {
 for (let i = 0; i < steps; i++) await button(page, 'Neste').click();
}

function holeAround(target) {
 const hole = document.querySelector('.welcome-hole')?.getBoundingClientRect().toJSON();
 const rect = document.querySelector(target)?.getBoundingClientRect().toJSON();
 const near = (a, b) => Math.abs(a - b) <= 1;
 return !!hole && !!rect && near(hole.left, rect.left - 6) && near(hole.top, rect.top - 6)
  && near(hole.right, rect.right + 6) && near(hole.bottom, rect.bottom + 6);
}

function cardInside() {
 const card = document.querySelector('.welcome-card')?.getBoundingClientRect().toJSON();
 return !!card && card.left >= 0 && card.top >= 0 && card.right <= innerWidth && card.bottom <= innerHeight;
}

function cardClear(target) {
 const card = document.querySelector('.welcome-card').getBoundingClientRect().toJSON();
 const rect = document.querySelector(target).getBoundingClientRect().toJSON();
 return card.right <= rect.left || card.left >= rect.right || card.bottom <= rect.top || card.top >= rect.bottom;
}

async function checkGeometry(page, index) {
 await page.waitForFunction(holeAround, TARGETS[index]);
 assert(await page.evaluate(cardInside), `Card ${index + 1} fits in the window`);
 if (index !== 4) assert(await page.evaluate(cardClear, TARGETS[index]), `Card ${index + 1} leaves its target uncovered`);
}

async function clickCentre(page, locator) {
 const rect = await locator.evaluate(el => el.getBoundingClientRect().toJSON());
 await page.mouse.click(rect.left + rect.width / 2, rect.top + rect.height / 2);
}

test('welcome guide: shows at startup and walks through seven steps around the right controls', async () => {
 await withApp({}, async page => {
  await stepTitle(page, 'Velkommen til Solside');
  assert.equal(await checkbox(page).isChecked(), false);
  assert(await button(page, 'Lukk').isVisible());
  assert(await button(page, 'Neste').isVisible());
  assert.equal(await button(page, 'Forrige').count(), 0);
  assert.equal(await dialog(page).locator('.welcome-step-count').count(), 0);

  for (const [index, title] of TITLES.entries()) {
   await advance(page, 1);
   await stepTitle(page, title);
   assert.equal(await dialog(page).locator('.welcome-step-count').innerText(), `Steg ${index + 1} av 7`);
   assert(await checkbox(page).isVisible());
   assert(await button(page, 'Forrige').isVisible());
   assert.equal(await button(page, 'Lukk').count(), index === 6 ? 0 : 1);
   assert.equal(await button(page, 'Neste').count(), index === 6 ? 0 : 1);
   assert.equal(await button(page, 'Ferdig').count(), index === 6 ? 1 : 0);
   await checkGeometry(page, index);
   const focused = index === 6 ? 'welcome-done' : 'welcome-next';
   assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-help')), focused);
   if (index === 0) {
    assert.match(await dialog(page).locator('.welcome-text').innerText(), /Trykk på lenken her nede/);
    await button(page, 'Forrige').click();
    await stepTitle(page, 'Velkommen til Solside');
    await advance(page, 1);
   }
   if (index === 2) {
    const text = await dialog(page).locator('.welcome-text').innerText();
    assert.match(text, /Sammenlign forhåndsvisningen med den opprinnelige artikkelen/);
    assert.match(text, /ikke grundig testet/);
   }
   if (index === 4) {
    const text = await dialog(page).locator('.welcome-text').innerText();
    assert.match(text, /«Åpne i DeepL»/);
    assert.match(text, /«Bruk denne oversettelsen»/);
   }
  }

  await button(page, 'Forrige').click();
  await stepTitle(page, 'Lagre');
  await advance(page, 1);
  await stepTitle(page, 'Last ned Word-filen');
  await button(page, 'Ferdig').click();
  await guideDetached(page);
 });
});

test('welcome guide: clicks and keys never reach the app, and Esc and Lukk close it', async () => {
 await withApp({}, async page => {
  await advance(page, 3);
  await page.waitForFunction(holeAround, TARGETS[2]);
  const url = page.locator('#url');
  await clickCentre(page, url);
  await page.keyboard.type('abc');
  assert.equal(await url.inputValue(), '');

  await advance(page, 1);
  await page.waitForFunction(holeAround, TARGETS[3]);
  await clickCentre(page, page.locator(TARGETS[3]));
  await page.waitForTimeout(300);
  assert.equal(await page.getByRole('dialog', { name: 'Slik kobler du til DeepL', exact: true }).count(), 0);
  for (let i = 0; i < 10; i++) {
   await page.keyboard.press('Tab');
   assert(await page.evaluate(() => !!document.activeElement.closest('dialog.welcome-guide')), `Tab ${i + 1} stays in the guide`);
  }
  await page.keyboard.press('Escape');
  await guideDetached(page);
  await url.click();
  await page.keyboard.type('abc');
  assert.equal(await url.inputValue(), 'abc');
 });
 await withApp({}, async page => {
  await button(page, 'Lukk').click();
  await guideDetached(page);
 });
});

test('welcome guide: «Ikke vis igjen» is saved at once and keeps the guide away after a reload', async () => {
 await withApp({}, async page => {
  const stored = () => page.evaluate(key => localStorage.getItem(key), HIDDEN_KEY);
  await checkbox(page).check();
  assert.equal(await stored(), 'true');
  await advance(page, 1);
  await stepTitle(page, 'Koble til DeepL');
  assert(await checkbox(page).isChecked());
  await checkbox(page).uncheck();
  assert.equal(await stored(), null);
  await checkbox(page).check();
  await button(page, 'Lukk').click();
  await guideDetached(page);
  await page.reload();
  await page.getByRole('textbox', { name: 'Engelsk tittel', exact: true }).waitFor();
  assert.equal(await page.locator('dialog.welcome-guide').count(), 0);
 });
});

test('welcome guide: step 1 tells a connected user the key is already added, and a slow check shows the connect text', async () => {
 await withApp({ deepL: 'ok' }, async page => {
  await advance(page, 1);
  await dialog(page).locator('.welcome-text').filter({ hasText: 'Nøkkelen din er allerede lagt inn' }).waitFor();
 });
 await withApp({ deepL: 'pending' }, async page => {
  await advance(page, 1);
  await dialog(page).locator('.welcome-text').filter({ hasText: 'Trykk på lenken her nede' }).waitFor();
  await checkGeometry(page, 0);
  await advance(page, 1);
  await checkGeometry(page, 1);
 });
});

test('welcome guide: fits 1000×650, follows resizing and layout moves, and uses a dark cover in dark mode', async () => {
 const minimum = { width: 1000, height: 650 };
 const light = 'rgba(255, 255, 255, 0.78)';
 const dark = 'rgba(20, 26, 28, 0.82)';
 const coverColor = page => page.locator('.welcome-cover').evaluate(el => getComputedStyle(el).backgroundColor);
 const holeShadow = page => page.locator('.welcome-hole').evaluate(el => getComputedStyle(el).boxShadow);

 await withApp({ viewport: minimum }, async page => {
  assert.equal(await coverColor(page), light);
  for (const index of TARGETS.keys()) {
   await advance(page, 1);
   await checkGeometry(page, index);
  }
  assert((await holeShadow(page)).includes(light));
 });

 await withApp({}, async page => {
  await advance(page, 3);
  await checkGeometry(page, 2);
  await page.setViewportSize(minimum);
  await page.waitForFunction(holeAround, TARGETS[2]);
  await page.waitForFunction(cardInside);
  assert(await page.evaluate(cardClear, TARGETS[2]));

  await page.locator(TARGETS[2]).evaluate(el => { el.style.display = 'none'; });
  await page.locator('.welcome-cover').waitFor();
  assert.equal(await page.locator('.welcome-hole').count(), 0);
  await page.waitForFunction(() => {
   const card = document.querySelector('.welcome-card').getBoundingClientRect().toJSON();
   return Math.abs(card.left - (innerWidth - card.width) / 2) <= 1
    && Math.abs(card.top - (innerHeight - card.height) / 2) <= 1;
  });
  await page.locator(TARGETS[2]).evaluate(el => { el.style.display = ''; });
  await checkGeometry(page, 2);

  await advance(page, 3);
  await checkGeometry(page, 5);
  await page.locator('main').evaluate(main => {
   const banner = document.createElement('div');
   banner.style.flex = '0 0 120px';
   main.prepend(banner);
  });
  await page.waitForFunction(holeAround, TARGETS[5]);
  assert(await page.evaluate(cardInside));
 });

 await withApp({ storage: { 'solside.theme': 'dark' } }, async page => {
  assert.equal(await coverColor(page), dark);
  await advance(page, 1);
  await page.waitForFunction(holeAround, TARGETS[0]);
  assert((await holeShadow(page)).includes(dark));
 });
});

test('welcome guide: double-clicking «Neste» moves one step and never closes the guide', async () => {
 await withApp({}, async page => {
  await button(page, 'Neste').dblclick();
  await stepTitle(page, 'Koble til DeepL');
  await button(page, 'Neste').dispatchEvent('click', { detail: 2 });
  await stepTitle(page, 'Koble til DeepL');
  await advance(page, 5);
  await stepTitle(page, 'Lagre');
  await button(page, 'Neste').dblclick();
  await stepTitle(page, 'Last ned Word-filen');
  await button(page, 'Ferdig').dispatchEvent('click', { detail: 2 });
  await stepTitle(page, 'Last ned Word-filen');
 });
});

test('welcome guide: cards go below, above, beside or inside the hole', async () => {
 await withApp({}, async page => {
  const positions = await page.evaluate(async () => {
   const { placeCard } = await import('/src/renderer/WelcomeGuide.tsx');
   const viewport = { width: 1000, height: 650 };
   const card = { width: 380, height: 200 };
   return [
    null,
    { left: 100, top: 40, width: 300, height: 40 },
    { left: 600, top: 600, width: 200, height: 30 },
    { left: 700, top: 100, width: 280, height: 500 },
    { left: 0, top: 0, width: 1000, height: 650 }
   ].map(hole => placeCard(hole, card, viewport));
  });
  assert.deepEqual(positions, [
   { left: 310, top: 225 }, { left: 100, top: 92 }, { left: 600, top: 388 },
   { left: 308, top: 100 }, { left: 604, top: 434 }
  ]);
 });
});

test('welcome guide: every control has a Norwegian help text', async () => {
 await withApp({}, async page => {
  const missingHelp = () => dialog(page).evaluate(async el => {
   const { helpTexts } = await import('/src/renderer/help/help-texts.ts');
   return [...el.querySelectorAll('button, input')].filter(control => {
    const id = control.closest('[data-help]')?.getAttribute('data-help');
    return !id || !helpTexts[id];
   }).map(control => control.outerHTML);
  });
  await stepTitle(page, 'Velkommen til Solside');
  assert.deepEqual(await missingHelp(), []);
  await advance(page, 3);
  assert.deepEqual(await missingHelp(), []);
  await advance(page, 4);
  assert.deepEqual(await missingHelp(), []);
 });
});

async function openFromSettings(page) {
 await page.locator('[data-help="open-settings"]').click();
 const settings = page.getByRole('dialog', { name: 'Innstillinger', exact: true });
 await settings.getByRole('button', { name: 'Vis velkomstguiden', exact: true }).click();
 await page.locator('.modal[aria-label="Innstillinger"]').waitFor({ state: 'detached' });
 await stepTitle(page, 'Velkommen til Solside');
}

test('welcome guide: Innstillinger shows it again with the saved choice, even after Esc closed it at startup', async () => {
 await withApp({}, async page => {
  await stepTitle(page, 'Velkommen til Solside');
  await page.keyboard.press('Escape');
  await guideDetached(page);

  await openFromSettings(page);
  assert.equal(await checkbox(page).isChecked(), false);
  await checkbox(page).check();
  await button(page, 'Lukk').click();
  await guideDetached(page);

  await openFromSettings(page);
  assert(await checkbox(page).isChecked());
  await checkbox(page).uncheck();
  await button(page, 'Lukk').click();
  await guideDetached(page);

  await page.reload();
  await stepTitle(page, 'Velkommen til Solside');
 });
});

test('welcome guide: from Innstillinger, step 3 uncovers the address field even when it was collapsed', async () => {
 const project = {
  id: 'p1', title: 'Saved article', url: 'https://example.com/a',
  paragraphs: [{ id: 'r1', original: 'Hello', translation: '' }], updatedAt: '2026-12-01'
 };
 await withApp({ projects: [project], storage: { [HIDDEN_KEY]: 'true' } }, async page => {
  await page.locator('.library .article:not(.library-draft)').filter({ hasText: project.title }).click();
  assert.equal(await page.locator('section.url').count(), 0);
  await openFromSettings(page);
  await advance(page, 3);
  await stepTitle(page, 'Hent artikkelen');
  await checkGeometry(page, 2);
  assert.equal(await page.locator('#url').inputValue(), project.url);
 });
});

test('welcome guide: a long saved title and update banner leave every target visible at 1000×650', async () => {
 const project = {
  id: 'p1',
  title: 'Scientists examine the changing coastline and river transport of sediments after record rainfall and a season of strong storms',
  url: 'https://example.com/a',
  paragraphs: [{ id: 'r1', original: 'Hello', translation: '' }], updatedAt: '2026-12-01'
 };
 await withApp({
  viewport: { width: 1000, height: 650 },
  storage: { [HIDDEN_KEY]: 'true' }, projects: [project],
  updateState: { status: 'available', version: '9.0.0', currentVersion: '1.0.0' }
 }, async page => {
  await page.locator('.library .article:not(.library-draft)').filter({ hasText: project.title }).click();
  await page.locator('.update-banner').waitFor();
  await openFromSettings(page);
  const problems = [];
  for (const index of TARGETS.keys()) {
   await advance(page, 1);
   const target = TARGETS[index];
   await page.waitForFunction(holeAround, target);
   const targetInside = await page.locator(target).evaluate(el => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    return left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight;
   });
   if (!targetInside) problems.push(`Step ${index + 1}: target is off screen`);
   if (index !== 4 && !await page.evaluate(cardClear, target)) problems.push(`Step ${index + 1}: card covers the target`);
   if (!await page.evaluate(cardInside)) problems.push(`Step ${index + 1}: card is off screen`);
   const controlsInside = await dialog(page).locator('.welcome-card').evaluate(card => {
    const bounds = card.getBoundingClientRect();
    return [...card.querySelectorAll('input, button')].every(control => {
     const rect = control.getBoundingClientRect();
     return rect.left >= bounds.left && rect.top >= bounds.top && rect.right <= bounds.right && rect.bottom <= bounds.bottom;
    });
   });
   if (!controlsInside) problems.push(`Step ${index + 1}: a control is clipped`);
  }
  assert.deepEqual(problems, []);
  await button(page, 'Ferdig').click();
  await guideDetached(page);
  assert.equal(await page.evaluate(() => scrollY), 0);
 });
});
