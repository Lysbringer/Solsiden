# DeepL first, AI services, help mode and Norwegian UI: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make DeepL the primary translator, with a usage meter and an illustrated connection guide. Add optional OpenAI/Claude/Grok translation with a model picker per service. Rename ChatGPT to AI Chat. Add a click-to-explain help mode. Translate the whole UI to Bokmål.

**Architecture:**
- Task 0 fixes the shared contracts in the main tree: the settings store, IPC channel names, `DesktopAPI` types and preload.
- Tasks 1–4 then run in parallel in isolated worktrees. Each builds self-contained new modules and makes only additive edits to shared files. None of them touches `src/renderer/main.tsx`.
- The coordinator merges the four and wires them into `main.tsx` (Task 5), adds the screenshots (Task 6), and the owner tests.
- One builder then does the Norwegian pass (Task 7), and the owner tests again.

**Tech Stack:** Electron 39, React 19, TypeScript 5.9, Vite 7, `node:test` + Playwright (Chromium) tests.

**Spec:** `docs/superpowers/specs/2026-11-30-deepl-first-norwegian-help-design.md` (read it; this plan argues from it).

## Global Constraints

- **No commits, pushes or tags by any builder.** Only the coordinator proposes commits, and only after explicit owner approval (`AGENTS.md`).
- Run checks with `npm.cmd test` (type-check, build and all tests). Builders in worktrees run `npm.cmd install` first if `node_modules` is missing.
- All new user-visible text (labels, messages, errors, aria-labels, titles) is **Norwegian Bokmål**, plain and friendly. Product names stay: Solside, DeepL, OpenAI, Claude, Grok.
- Provider network calls happen only in `src/main`. API keys never cross IPC to the renderer, never appear in logs, and never appear in project files. Every new `ipcMain.handle` starts with `trusted(event)`.
- Network functions take an injectable `request = fetch` parameter, like `src/main/deepl.ts`, so tests mock it.
- Renderer code must tolerate a `window.desktop` that lacks the new methods, because browser test mocks in `tests/editor-ui.cjs` only define a few. Guard with `window.desktop?.method` and render a neutral state.
- No autosave. Translations fill untranslated blocks only and leave the draft unsaved.
- Free to run: no paid services.
- Code style follows the surrounding files: one-space indentation, compact React function components, CSS in `src/renderer/style.css` using existing CSS variables, so light and dark themes both work.
- Renderer component tests use a **harness page**:
  - `tests/fixtures/harness/<name>.html` loads `<name>.tsx`, which mounts the component with a mocked `window.desktop`.
  - The test starts Vite exactly like `tests/editor-ui.cjs` and opens `http://127.0.0.1:<port>/tests/fixtures/harness/<name>.html`.
  - Harness files sit outside `src`, so `tsc` does not type-check them. Vite still transpiles them.

## Review Focus

1. **An existing user's `settings.json`** (`{provider:'OpenAI', keys:{OpenAI, DeepL}}`, or the legacy `{provider, key}`) keeps both keys after the update. DeepL is primary whatever `provider` says. Tested in Task 0.
2. **Keyboard activation in help mode.** Enter or Space on a focused Save/Delete button while help mode is on shows the explanation and never performs the action. Tested in Task 3.
3. **DeepL Pro without a cap** (huge `character_limit`) and `character_limit: 0` show "X tegn brukt" with no bar and no division by zero. Tested in Task 1.
4. **A pasted key with spaces or a trailing newline** is trimmed before it is verified and saved. Endpoint choice uses the trimmed key (`:fx` means free). Tested in Task 0 and Task 1.
5. **The model list fails to load, or a saved model no longer exists.** The free-text model still saves, and translating reports a Norwegian "modellen finnes ikke" error naming the service. Tested in Task 2.

---

## Round 0: before any code (coordinator)

- [ ] Propose a commit for the existing uncommitted release-tooling changes (`.github/workflows/release.yml`, `.gitignore`, `RELEASING.md`, `package.json`, `scripts/*`, `AGENTS.md`, `CLAUDE.md`). Show the message to the owner and commit only on approval. If the owner declines, leave them uncommitted and make sure no task patch includes them.
- [ ] Remind the owner to save the screenshots in `C:\codex\gullsky\deepl-skjermbilder\` (list in the spec §5).

---

### Task 0: Shared contracts (coordinator, main tree, sequential)

**Files:**
- Create: `src/main/settings-store.ts`
- Modify: `src/main/index.ts` (replace `readSettings` and the settings:get/set handlers' storage logic with the store; behaviour unchanged)
- Modify: `src/shared/types.ts`, `src/preload/index.ts`
- Test: `tests/settings-store.cjs`

**Interfaces (produced, used by all later tasks):**

```ts
// src/shared/types.ts
export type AIServiceId = 'OpenAI' | 'Anthropic' | 'xAI';
export interface DeepLUsage { count: number; limit: number | null }   // null = no usable cap
export type DeepLResult =
 | { ok: true; usage: DeepLUsage }
 | { ok: false; kind: 'missing' | 'rejected' | 'network' | 'other'; message: string };
export interface AIServiceInfo { id: AIServiceId; label: string; configured: boolean; model: string; defaultModel: string }
// DesktopAPI additions:
deepLUsage(): Promise<DeepLResult>;                                   // 'deepl:usage'
verifyAndSaveDeepLKey(key: string): Promise<DeepLResult>;              // 'deepl:verify-and-save'
saveDeepLKeyUnverified(key: string): Promise<void>;                    // 'deepl:save-unverified'
removeDeepLKey(): Promise<void>;                                       // 'deepl:remove-key'
aiServices(): Promise<AIServiceInfo[]>;                                // 'ai:services'
saveAIService(id: AIServiceId, key: string, model: string): Promise<void>; // 'ai:save' (blank key keeps stored key)
removeAIService(id: AIServiceId): Promise<void>;                       // 'ai:remove'
aiModels(id: AIServiceId): Promise<string[]>;                          // 'ai:models'
translateWithAI(id: AIServiceId, rows: string[][]): Promise<string[][]>; // 'ai:translate'
openDeepLPage(url: string): Promise<void>;                             // 'shell:open-deepl'
```

```ts
// src/main/settings-store.ts
export interface SecretCipher { available(): boolean; encrypt(text: string): string; decrypt(base64: string): string }
export class SettingsKeyError extends Error {}
export function createSettingsStore(file: string, cipher: SecretCipher): {
 hasKey(name: string): boolean;
 readKey(name: string): string | undefined;   // decrypted; throws SettingsKeyError if unreadable
 writeKey(name: string, key: string): void;   // trims; empty after trim → no-op; throws if !cipher.available()
 removeKey(name: string): void;
 readModel(id: AIServiceId): string | undefined;
 writeModel(id: AIServiceId, model: string): void;  // trimmed; empty → delete entry
 configuredKeys(): string[];
};
```

The file format is `{ provider?, keys: Record<string,string>, models?: Partial<Record<AIServiceId,string>> }`. Reads also accept the legacy `{provider, key}`. Writes are atomic (tmp + rename) and preserve unknown fields. In `index.ts` the cipher wraps `safeStorage`, base64.

- [ ] **Step 1: Write failing tests** in `tests/settings-store.cjs`. Use a temp dir and a fake cipher (`encrypt: t => Buffer.from('x'+t).toString('base64')`):
  - `legacy and current settings files keep their keys`: write `{provider:'OpenAI',key:'E1'}`; `configuredKeys()` deepEquals `['OpenAI']`. Write `{provider:'OpenAI',keys:{OpenAI:'E1',DeepL:'E2'},extra:1}`, then `writeKey('xAI','  k\n')`. The file still has `extra:1`, `OpenAI` and `DeepL`, and `readKey('xAI') === 'k'`.
  - `blank keys never overwrite stored keys`: `writeKey('DeepL','   ')` leaves the old value.
  - `unreadable keys raise SettingsKeyError`: the cipher's decrypt throws, so `readKey` rejects with `SettingsKeyError`.
  - `models are stored per service and blank removes`.
- [ ] **Step 2:** `npm.cmd test` fails, because the module is missing.
- [ ] **Step 3:** Implement `settings-store.ts`. Switch `index.ts` to it, keeping the `settings:get`/`settings:set`/`article:translate*` behaviour identical. Add the types and the preload entries for **all** channels above. In `index.ts`, register **temporary stub handlers** for the new channels that throw `Error('Ikke implementert ennå')`, each under a comment `// TASK n` naming its owner, so every builder replaces only its own block.
- [ ] **Step 4:** `npm.cmd test` passes (all existing tests still green).
- [ ] **Step 5:** Snapshot the base for the builders: `git add -A` (staging only, no commit), then `git diff --cached > <scratchpad>/task0.patch`, then `git reset` to unstage. Builders apply this patch in their worktrees.

**Builder protocol for Tasks 1–4 (copy into each builder brief):**
1. Work in your own git worktree (Agent `isolation: "worktree"`).
2. Run `git apply <scratchpad>/task0.patch`, then `git add -A`. This **stages** the base. Do not commit.
3. Run `npm.cmd install`.
4. Do the task.
5. When done, run `git add -N .`. Report the absolute worktree path and the output of `npm.cmd test`. The coordinator collects your work with `git diff` (working tree vs. the staged base).
6. Never commit, and never edit `src/renderer/main.tsx`.
7. In `src/main/index.ts`, replace only your `// TASK n` stub block. Edits to `types.ts`, `preload` and `style.css` must be additive. Put CSS in a section headed `/* Task n: <name> */`.

---

### Task 1: DeepL usage and key verification (parallel)

**Files:**
- Create: `src/main/deepl-usage.ts`, `src/renderer/DeepLUsage.tsx`, `tests/deepl-usage.cjs`, `tests/fixtures/harness/deepl-usage.{html,tsx}`
- Modify: `src/main/index.ts` (TASK 1 block), `src/renderer/style.css`

**Interfaces:**
- Consumes: `createSettingsStore` (Task 0), `DeepLResult`/`DeepLUsage`.
- Produces:
  - `fetchDeepLUsage(key: string, request = fetch): Promise<DeepLResult>`, which never throws.
  - `export const UNLIMITED_THRESHOLD = 1_000_000_000_000`. A `character_limit` ≥ this, or ≤ 0, becomes `limit: null`.
  - The handlers for `deepl:usage`, `deepl:verify-and-save` (trim, then fetch, then save only if `ok`), `deepl:save-unverified` and `deepl:remove-key`.
  - `export function DeepLUsageMeter(props: { refreshToken: number; onConnect: () => void }): JSX.Element`. It calls `window.desktop.deepLUsage()` on mount and whenever `refreshToken` changes, and also when clicked.

- [ ] **Step 1: Failing node tests** (`tests/deepl-usage.cjs`, against `dist-electron/main/deepl-usage.js`):
  - A `:fx` key calls `https://api-free.deepl.com/v2/usage`, and another key calls `https://api.deepl.com/v2/usage`. Both send the header `Authorization: DeepL-Auth-Key <key>`. `{character_count:312000,character_limit:500000}` gives `{ok:true,usage:{count:312000,limit:500000}}`.
  - `character_limit: 1e15` and `0` give `limit: null`.
  - Status 403 gives `kind:'rejected'`. A fetch that throws a `TypeError` gives `kind:'network'`. Status 500 gives `kind:'other'`. Every `message` is Norwegian (assert `/DeepL/` and no `/the |check/i`).
- [ ] **Step 2: Failing harness test** (`tests/deepl-usage.cjs`, Playwright):
  - The mock returns 312000/500000. The meter text contains `312 000 av 500 000 tegn brukt` (`toLocaleString('nb-NO')`; normalise NBSP to space in the assertion).
  - 450000/500000 gives the class `is-warning` (≥ 80 %), and 480000 gives `is-danger` (≥ 95 %).
  - `{ok:false,kind:'missing'}` renders a button named `DeepL er ikke koblet til – koble til nå`, and clicking it calls `onConnect`.
  - `kind:'rejected'` shows `DeepL-nøkkelen ble avvist – sjekk den i Innstillinger`.
  - A network error after a successful load keeps the old numbers and adds `kunne ikke oppdatere`.
  - `limit:null` shows `312 000 tegn brukt denne perioden` with no bar.
  - When `window.desktop.deepLUsage` is undefined, nothing renders.
- [ ] **Step 3:** Implement `deepl-usage.ts`, the TASK 1 handlers (the save path uses `store.writeKey('DeepL', key)`), and `DeepLUsage.tsx` plus its CSS. The meter has `data-help="deepl-usage"`.
- [ ] **Step 4:** `npm.cmd test` passes. Hand off per the builder protocol.

---

### Task 2: Alternative AI services (parallel)

**Files:**
- Create: `src/main/ai-providers/{shared.ts,openai.ts,anthropic.ts,xai.ts,index.ts}`, `src/renderer/AIServicesSettings.tsx`, `src/renderer/AITranslateMenu.tsx`, `tests/ai-providers.cjs`, `tests/fixtures/harness/ai-services.{html,tsx}`
- Modify: `src/main/translate.ts` (becomes a thin wrapper: `translateToBokmal(input, key, request = fetch, model = 'gpt-5.4')` delegates to `ai-providers/openai`; existing `tests/translation.cjs` stays green unchanged), `src/main/index.ts` (TASK 2 block), `src/renderer/style.css`

**Interfaces:**
- Consumes: `createSettingsStore`, `AIServiceId`, `AIServiceInfo`, `bokmalNewsStyle`.
- Produces:
  - `shared.ts`: `buildRowSchema(rows: string[][])` returns `{ source, schema }`, and `validateRows(input: string[][], output: unknown, service: string): string[][]`. Both are moved out of today's `translate.ts`. The validation keeps today's rules, but the errors are Norwegian.
  - Each provider module exports:
    - `translate(rows: string[][], key: string, model: string, request = fetch): Promise<string[][]>`
    - `listModels(key: string, request = fetch): Promise<string[]>`
  - `index.ts` exports `AI_SERVICES: Record<AIServiceId, { label: string; defaultModel: string; translate; listModels }>`, with:
    - `OpenAI → label 'OpenAI', defaultModel 'gpt-5.4'`
    - `Anthropic → 'Claude', 'claude-opus-5-5'`
    - `xAI → 'Grok', 'grok-4'` (check xAI's public docs for the current flagship id; if a newer one is clearly documented, use it and note it in the hand-off).
  - Handlers for `ai:services`, `ai:save`, `ai:remove`, `ai:models` and `ai:translate` (the stored model, or the default, is used; it shares the existing `translating` lock).
  - `AIServicesSettings(props: { onChanged: () => void })`: the Settings section titled `Andre AI-tjenester`.
  - `AITranslateMenu(props: { services: AIServiceInfo[]; disabled: boolean; onPick: (id: AIServiceId) => void })`: a button named `Oversett med annen AI` with a menu of the configured services. It returns `null` when none are configured.

Provider details (decided):
- **OpenAI:** today's request. The model comes from the parameter. `listModels` uses `GET https://api.openai.com/v1/models` and keeps ids matching `/^(gpt-|o\d)/` that do not match `/(audio|realtime|tts|transcribe|image|search|embedding|moderation)/`, sorted.
- **Anthropic:** `POST https://api.anthropic.com/v1/messages`, with headers `x-api-key` and `anthropic-version: 2023-06-01`, and `max_tokens: 32000`.
  - The system message is the same instruction text as OpenAI's.
  - Strict JSON comes from forced tool use: `tools:[{name:'bokmal_translation', input_schema: schema}]` and `tool_choice:{type:'tool',name:'bokmal_translation'}`. The rows are read from the `tool_use` block's `input`.
  - `listModels` uses `GET https://api.anthropic.com/v1/models` and returns all `data[].id`.
- **xAI:** OpenAI-compatible: `POST https://api.x.ai/v1/chat/completions` with the same `response_format` json_schema body as OpenAI, minus `store`. `listModels` uses `GET https://api.x.ai/v1/models` and keeps ids containing `grok` that do not contain `image`.
- **Errors (Norwegian, naming the service label):**
  - 401/403: `<label> avviste nøkkelen. Sjekk den i Innstillinger.`
  - 404, or a 400 whose body mentions the model: `<label>: modellen «<model>» finnes ikke. Velg en annen modell i Innstillinger.`
  - 429: quota or rate limit.
  - A timeout (90 s): it took too long.
  - Anything else: HTTP status.

- [ ] **Step 1: Failing node tests** (`tests/ai-providers.cjs`):
  - Each provider sends the right URL, auth header and model, and returns the aligned rows from a mocked response. Anthropic is mocked with a `tool_use` content block; the test asserts `tool_choice.name === 'bokmal_translation'`.
  - `listModels` filtering for OpenAI and xAI, using fixture lists that include `text-embedding-3` and `grok-2-image`.
  - A 404 with model `gpt-x` rejects with `/modellen «gpt-x» finnes ikke/` (Review Focus 5).
  - A misaligned result rejects (keep today's cases, with Norwegian messages).
  - `tests/translation.cjs` stays green. Its error regexes (`/misaligned/`, `/incomplete/`, `/API key/`) may change only to their Norwegian equivalents, which Task 7 would otherwise do.
- [ ] **Step 2: Failing harness test:**
  - The settings section lists `OpenAI`, `Claude` and `Grok`.
  - Typing a key and picking a model calls `saveAIService(id, key, model)`.
  - When `aiModels` rejects, the free-text field `Modellnavn` still saves (Review Focus 5).
  - `Fjern` calls `removeAIService`.
  - `AITranslateMenu` with no configured services renders nothing. With Claude configured, clicking `Oversett med annen AI` and then `Claude` calls `onPick('Anthropic')`.
- [ ] **Step 3:** Implement. Controls get `data-help` ids: `ai-service-key`, `ai-service-model`, `ai-service-remove`, `ai-translate-menu`.
- [ ] **Step 4:** `npm.cmd test` passes. Hand off.

---

### Task 3: Help mode (parallel)

**Files:**
- Create: `src/renderer/help/HelpMode.tsx`, `src/renderer/help/help-texts.ts`, `tests/help-mode.cjs`, `tests/fixtures/harness/help-mode.{html,tsx}`
- Modify: `src/renderer/style.css`

**Interfaces:**
- Produces:
  - `export const helpTexts: Record<string, { title: string; body: string }>`, seeded with entries for the new controls of Tasks 1, 2 and 4 (`deepl-usage`, `deepl-guide-*`, `ai-*`, `help-toggle`). Task 7 fills in the rest.
  - `export function useHelpMode(): { active: boolean; toggle: () => void; exit: () => void }`
  - `export function HelpToggle(props: { active: boolean; onToggle: () => void })`: a button with aria-label `Hjelpemodus`, `aria-pressed`, a `?` icon, and `data-help-ui`.
  - `export function HelpLayer(props: { active: boolean; onExit: () => void; onActivate?: () => void })`: the frame, banner and bubble. While active it adds `help-mode` to `document.documentElement`.

Behaviour (decided):
- While active, capture-phase listeners on `window` handle `pointerdown`, `mousedown`, `mouseup`, `click`, `dblclick`, `auxclick`, `contextmenu`, `submit` and `keydown`.
  - Any event whose target is inside `[data-help-ui]` passes through (the toggle and the bubble).
  - For everything else, `preventDefault()` and `stopImmediatePropagation()`. On `click`, find the closest `[data-help]` element, or failing that the closest `button, input, select, textarea, [contenteditable="true"], [role="button"], a`, and show the bubble for its `data-help` id. With no entry, show the fallback `{ title: 'Ingen forklaring ennå', body: 'Dette elementet mangler en hjelpetekst.' }`.
  - Enter or Space on a focused element shows its bubble instead of activating it.
- ESC closes an open bubble first, and on the next press calls `onExit`. A click on empty space closes the bubble.
- The banner text is exactly: `Hjelpemodus er på – klikk på en knapp eller et felt for å få forklaring. Trykk ESC for å avslutte.`
- The frame is a fixed, pointer-events-none, 6px high-contrast outline around the viewport.
- `cursor: help` applies over `[data-help]` and interactive elements.
- The bubble has role `tooltip`, sits next to the element, stays inside the viewport, and is shown above `dialog[open]`: render it in the top layer via a `popover` element, or append it into the open dialog.
- `onActivate` is called when help mode turns on. Task 5 uses it to close the embedded DeepL panel.
- In dev builds (`import.meta.env.DEV`), turning help mode on runs `console.warn` listing interactive elements without `data-help`.

- [ ] **Step 1: Failing harness test** (`tests/help-mode.cjs`). The harness page has a `Lagre` button with `data-help="save"` (its click increments `window.saves`), an input, a `<dialog open>` with a button, and an entry `save` in `helpTexts`.
  - With help mode on, clicking `Lagre` shows `role=tooltip` containing the `save` title, and `window.saves === 0`.
  - With `Lagre` focused, pressing Enter and pressing Space leave `window.saves === 0` and show the tooltip (Review Focus 2).
  - The banner text is present, and `document.documentElement` has the class `help-mode`.
  - The first ESC hides the tooltip, the second ESC exits, and the banner is gone.
  - Clicking `Hjelpemodus` toggles the mode, and `aria-pressed` reflects it.
  - Clicking the dialog's button shows a tooltip that is visible above the dialog (`elementFromPoint` at the tooltip centre is inside the tooltip).
  - An element without an entry shows `Ingen forklaring ennå`.
  - With help mode off, clicking `Lagre` increments `window.saves`.
- [ ] **Step 2:** Run it and confirm it fails.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm.cmd test` passes. Hand off.

---

### Task 4: DeepL connection guide (parallel)

**Files:**
- Create: `src/renderer/DeepLGuide.tsx`, `public/help/deepl/placeholder.svg`, `tests/deepl-guide.cjs`, `tests/fixtures/harness/deepl-guide.{html,tsx}`
- Modify: `src/main/index.ts` (TASK 4 block: `shell:open-deepl`), `src/renderer/style.css`

**Interfaces:**
- Consumes: `verifyAndSaveDeepLKey`, `saveDeepLKeyUnverified`, `openDeepLPage` and `DeepLResult` (Task 0; Task 1 implements the first two, and here they are mocked).
- Produces:
  - `export function DeepLGuide(props: { onClose: () => void; onConnected: (usage: DeepLUsage) => void })`: a modal `<dialog>` named `Slik kobler du til DeepL`.
  - `export const deepLGuideSteps: { title: string; body: string; image: string; alt: string }[]`, where `image` is `./help/deepl/step-N.png` and falls back to `placeholder.svg` on load error.
  - The `shell:open-deepl` handler. It accepts only URLs whose origin is `https://www.deepl.com`, and anything else throws. It calls `shell.openExternal`.

Content (decided; Norwegian copy, wording may be polished):
1. Gå til DeepLs API-side og velg gratisplanen «DeepL API Free». The step has a button `Åpne DeepL i nettleseren` that opens `https://www.deepl.com/pro-api`.
2. Opprett en konto med e-post og passord.
3. Fyll inn betalingsopplysninger. Include, verbatim in meaning: «DeepL ber om et betalingskort også for gratisplanen, for å bekrefte hvem du er. Kortet belastes ikke så lenge du bruker gratisplanen.»
4. Bekreftelse etter registrering.
5. Logg inn → Konto → «API Keys & Limits» → kopier nøkkelen.
6. (Valgfritt) Se forbruket ditt hos DeepL.
7. Lim inn nøkkelen i Solside: a password field named `DeepL-nøkkel` and a button `Test og lagre`.

Navigation: `Forrige`, `Neste`, a step indicator `Steg N av 7`, and `Lukk`. ESC closes the guide.

Test and save:
- `ok` shows `Tilkoblet! <count> av <limit> tegn brukt` and calls `onConnected`.
- `rejected` shows `DeepL avviste nøkkelen. Sjekk at du kopierte hele nøkkelen.` and saves nothing.
- `network` shows the error and a button `Lagre likevel`, which calls `saveDeepLKeyUnverified`.

Controls get `data-help` ids `deepl-guide-open-site`, `deepl-guide-key`, `deepl-guide-test`, `deepl-guide-nav`.

- [ ] **Step 1: Failing harness test:**
  - The dialog opens on `Steg 1 av 7`. Clicking `Neste` six times reaches step 7, where `Forrige` works.
  - A missing image falls back to the placeholder (the `img` `src` ends with `placeholder.svg` after an error).
  - `Åpne DeepL i nettleseren` calls `openDeepLPage('https://www.deepl.com/pro-api')`.
  - `ok`, `rejected` and `network` each behave as described above, and `Lagre likevel` calls the unverified save with the trimmed key.
- [ ] **Step 2: Failing node-level check** for the URL guard. Export the pure `isDeepLPageUrl(url: string): boolean` from a new `src/main/deepl-links.ts` (a separate file, so it can't clash with Task 1's `deepl-usage.ts`) and test it in `tests/deepl-guide.cjs`. `https://www.deepl.com/pro-api` returns true. `https://evil.example/`, `http://www.deepl.com/` and `https://www.deepl.com.evil.example/` return false.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm.cmd test` passes. Hand off.

---

### Task 5: Integration (coordinator, main tree)

**Files:**
- Modify: `src/renderer/main.tsx`, `src/main/index.ts`, `src/preload/index.ts`, `src/shared/types.ts`, `src/renderer/ChatGPTTranslationDialog.tsx`, `tests/electron.cjs`, `tests/editor-ui.cjs`, `README.md` (rename mentions of ChatGPT/provider)

- [ ] **Step 1:** Apply each builder's diff (`git -C <worktree> diff > tN.patch`, then `git apply --3way tN.patch`) in the order 2, 1, 4, 3. Resolve the additive overlaps in `index.ts` stub blocks, `style.css`, `types.ts` and `preload`. Run `npm.cmd test` after each.
- [ ] **Step 2: Wire `main.tsx`:**
  - The `DeepLUsageMeter` sits in `.article-header`. A `refreshToken` is bumped after each DeepL translation and after DeepL key changes.
  - The primary button reads `Oversett med DeepL` and always calls `translateDeepL`. When `deepLUsage()` reports `missing`, it opens `DeepLGuide` instead.
  - `AITranslateMenu` sits next to it and calls `translateWithAI(id, prepared.rows)` and then `applySpans`.
  - `Translate with ChatGPT` becomes `AI Chat` (button, dialog title and aria-labels: `AI Chat`, `AI Chat-prompt`, `AI Chat-svar`).
  - Settings: remove the Provider select and the single `Save settings` button. Add the sections `DeepL` (status, `Slik kobler du til DeepL` opens the guide, `Fjern nøkkel`) and `<AIServicesSettings/>`, plus `Lukk`.
  - `HelpToggle` sits in the header and `HelpLayer` at the app root, with `onActivate` closing any open DeepL row panel.
  - New controls get `data-help` ids.
- [ ] **Step 3:** Remove the now-unused `article:translate`, `settings:get` and `settings:set` channels and their `DesktopAPI` entries. Keep `article:translate-deepl` and `article:suggest-deepl-headline`.
- [ ] **Step 4: Update `tests/electron.cjs`:**
  - Configure through `window.desktop.saveDeepLKeyUnverified('test-deepl-key')` and `saveAIService('OpenAI','test-openai-key','gpt-5.4')`.
  - Use the new button names.
  - Add an assertion: with no DeepL key, clicking `Oversett med DeepL` opens the dialog `Slik kobler du til DeepL`.
  - Update the `tests/editor-ui.cjs` mocks only where the names changed.
- [ ] **Step 5:** Run `npm.cmd test` and fix any failures. Then `npm.cmd run build` and `npm.cmd start`.

### Task 6: Screenshots (coordinator, after the owner provides them)

- [ ] Read each image in `C:\codex\gullsky\deepl-skjermbilder\`. Choose one per guide step, crop it to the relevant area with PowerShell `System.Drawing`, and paint solid boxes over any API key, email address, name or card digits. Draw a red rounded rectangle around the control to click. Save the result as `public/help/deepl/step-N.png` (max width 1000 px).
- [ ] Capture step 7 from the Developer Edition's Settings → DeepL section (Electron `webContents.capturePage` via a scratchpad script, or a Playwright screenshot of the harness page). Mask any key.
- [ ] Look at every output image to confirm that no key or personal data is visible. Rerun `npm.cmd test`, then rebuild and start.

**Owner test checkpoint 1.** Tell the owner what to try:
- the meter with no key, then with a key,
- the guide with the screenshots,
- adding Claude or Grok and picking a model,
- the AI Chat rename,
- help mode on the new controls, including ESC and Enter.

Iterate until the owner approves. Then propose these commits one at a time, staging each from per-feature patch files with `git apply --cached` (interactive `git add -p` is unavailable):
1. `DeepL is now the main translator, with a usage meter at the top`: Task 0, Task 1, the DeepL primary button, the Settings DeepL section, and the spec and plan docs.
2. `Add Claude and Grok translation and choose the model for each AI service`: Task 2, the AI menu, the Settings section, and the AI Chat rename. Body: `«Translate with ChatGPT» heter nå «AI Chat».`
3. `Step-by-step guide with pictures for connecting DeepL`: Task 4 and Task 6.
4. `Help mode: click the ? button to get an explanation of any button or field`: Task 3 and its wiring.

---

### Task 7: Norwegian pass and help texts (one builder, main tree after checkpoint 1)

**Files:**
- Modify: every `src/renderer/*.tsx` with user-visible text, `src/main/index.ts` (context menu `Klipp ut`/`Kopier`/`Lim inn`, close/update dialogs, window title suffix `— Utviklerutgave`), user-facing `throw new Error(...)` messages in `src/main/**` (`deepl.ts`, `extraction/*.ts`, `update-controller.ts`), `src/renderer/help/help-texts.ts`, all `tests/*.cjs` that assert UI text, `index.html` (`lang="nb"`, title)
- Do not translate: `bokmalNewsStyle`, the AI Chat prompt sent to the model (it is model input, not UI), log messages, or code identifiers.

- [ ] **Step 1:** Add a test `tests/norwegian-ui.cjs`.
  - It loads the app on the Vite harness, using the mock from `tests/editor-ui.cjs`.
  - It collects `innerText`, `aria-label`, `title` and `placeholder` from the main screen, the Settings dialog, the delete dialog and the Save As dialog.
  - It asserts that none match a denylist of English UI words that would only appear untranslated: `/\b(Save|Settings|Cancel|Delete|Load|Article|Translate|Untitled|Ready|Search|Close|Library|Unsaved|Copy|Preview|Accept)\b/`.
  - It asserts that each interactive element on those screens has a `data-help` attribute with an entry in `helpTexts`.
- [ ] **Step 2:** Run it and confirm it fails.
- [ ] **Step 3:** Translate the strings. Use this terminology:
  - artikkel, lagre, lagre som, oversett, original (engelsk), norsk oversettelse, artikkelbibliotek, innstillinger, avbryt, slett, last inn
  - «Ulagrede endringer», «Alle endringer er lagret»
  - «Uten tittel» (keep a migration-safe check: `fresh()` titles compare against both `'Untitled article'` and the new `'Artikkel uten tittel'`)

  Add `data-help` ids and `helpTexts` entries (title, plus 1–3 sentences on what it does and when to use it) for every remaining control. Update the tests' role and name selectors to the Norwegian names.
- [ ] **Step 4:** `npm.cmd test` passes. Then `npm.cmd run build` and `npm.cmd start`.

**Owner test checkpoint 2.** On approval, propose: `Solside is now fully in Norwegian, with help texts for every button and field`.

---

## Execution notes for the coordinator

- Tasks 1–4 are dispatched in one message as four `Agent` calls with `isolation: "worktree"`, and the coordinator waits for all four before merging. Each brief contains:
  - the paths of the spec and this plan,
  - its task section,
  - the Global Constraints,
  - the builder protocol,
  - the absolute path of `task0.patch`.
- After each builder returns, review its diff against its task's tests and interfaces before merging, using a fresh reviewer per the subagent-driven-development skill.
- The plan intentionally overrides two details of the spec. The settings store is created in Task 0 by the coordinator, not by the AI-services builder, so all builders share it from the start. The IPC contract adds `deepl:remove-key`, and both `ai:save` and `ai:translate` take the service id.
