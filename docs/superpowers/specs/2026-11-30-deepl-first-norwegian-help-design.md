# DeepL first, AI services, help mode and a fully Norwegian Solside

Date: 2026-11-30 · Status: draft for owner approval

## Intent

Solside is a Windows desktop workspace for translating English news articles into Norwegian Bokmål. The owner considers DeepL the best translation engine and wants the app built around it. Getting a DeepL key in place should be easy enough for a non-technical user. The app should explain itself, and it should speak Norwegian throughout.

Success means:
- A new user can go from "no DeepL account" to translating, guided by the app alone.
- The user can always see how much of the DeepL allowance is left.
- Every button and field can be explained in the app.
- No English remains in the interface.

## Goals

1. **DeepL is the main translation method.** It is the default and the primary translate button.
2. **DeepL usage meter** at the top of the main window. When DeepL is not connected, a visible prompt invites the user to connect it.
3. **DeepL connection guide**: a popup opened from Settings (and from the "not connected" prompt). It explains step by step how to create a DeepL account, log in, find the API key and paste it into Solside. Each step has a screenshot.
4. **Alternative AI services** (OpenAI, Claude/Anthropic, Grok/xAI) form a separate, optional feature. The user adds them in Settings and **chooses the model for each service**.
5. **"Translate with ChatGPT" is renamed "AI Chat".** It remains a copy-a-prompt workflow that needs no key.
6. **Help mode**: a `?` button on the main screen. While help mode is on, clicking any button or field shows an explanation instead of performing the action. It is turned off by clicking `?` again or pressing ESC, and it is very visible while on.
7. **The entire interface is Norwegian Bokmål**: labels, messages, errors, dialogs, tooltips, aria labels, the native context menu and the close/update confirmation dialogs.

## Non-goals

- No change to extraction, the editor, the library, saving or the update mechanism, other than translating their text.
- No language switcher. Norwegian only; English UI strings are removed rather than kept as an option.
- No autosave, and no change to how keys are stored (Windows `safeStorage`, never sent to the renderer).
- The existing embedded DeepL web translator panel (per-paragraph) stays as is, apart from its texts.

## Anti-goals (would be a failure even if it "works")

- An API key appears anywhere it shouldn't: in screenshots committed to the repo, in logs, in IPC responses to the renderer, or in project files.
- Help mode lets a click through. Clicking Save, Delete or Translate while in help mode must never perform the action.
- Alternative AI services clutter the main screen for users who never add one.
- Mixed English and Norwegian left behind.
- Anything that costs money to run (no paid services or hosting).

## Constraints

- Project rules in `AGENTS.md`: no commits, pushes or tags without explicit owner approval; the owner tests each change in the Developer Edition first; commit messages become release notes.
- The renderer UI lives mostly in one dense file, `src/renderer/main.tsx`. Parallel work must not edit it concurrently.
- Network calls to translation providers happen only in the main process (`src/main`). The renderer reaches them through `src/preload` IPC, and every handler checks `trusted(event)`.
- Settings are stored in `%APPDATA%\Solside\settings.json` as `{ provider, keys }`. Keys are base64 `safeStorage` ciphertext. Existing users' saved OpenAI and DeepL keys must keep working after the update.
- Tests (`npm.cmd test`) assert many English UI strings. They must be updated alongside the translation.
- The embedded DeepL panel is a native `WebContentsView` layered over the window, so renderer overlays cannot cover it.

## Approaches considered

- **A. Parallel builders, each producing self-contained new modules, then integration, then a Norwegian pass. (Chosen by the owner.)** Round 1 runs four builders at once in isolated git worktrees. Each one creates new files and touches shared files only in small, additive ways. Round 2 is integration into `main.tsx` by the coordinator. Round 3 is a single builder doing the full Norwegian translation, the help texts and the test updates. This is fast and avoids file collisions. The cost is the coordinator's merge effort.
- **B. One builder, features in sequence.** Simplest, but about 3–4× slower, and it doesn't use parallel agents, which the owner wants to try.
- **Rejected: parallel builders all editing `main.tsx`.** They would overwrite each other.

The Norwegian pass comes last in either case, so it covers the new features.

## Design (decided with the owner)

### 1. DeepL as the main method

- The primary translate button reads **«Oversett med DeepL»** and always uses DeepL. It is not tied to a "provider" dropdown anymore.
- The old single "Provider" dropdown is removed from Settings. Settings gets two sections:
  - **DeepL**: key field, a "Test" button, and a «Slik kobler du til DeepL» button that opens the guide.
  - **Andre AI-tjenester** (see 3).
- If DeepL isn't connected, the DeepL button is still visible. Clicking it opens the connection guide instead of showing an error.

### 2. DeepL usage meter

- Shown at the top of the main window, in the header area.
- Connected: «DeepL: 312 000 av 500 000 tegn brukt», with a small bar.
  - *Coordinator's call:* the bar turns yellow at ≥ 80 % and red at ≥ 95 %.
- Not connected: a clearly visible prompt, «DeepL er ikke koblet til – koble til nå», that opens the connection guide.
- Data source: DeepL `GET /v2/usage` (`api-free.deepl.com` for keys ending `:fx`, otherwise `api.deepl.com`). The call runs in the main process using the stored key. Only the numbers (`character_count`, `character_limit`) are returned to the renderer.
- *Coordinator's call:* refresh on app start, after each DeepL translation and after saving a DeepL key, and when the meter is clicked.
- Errors: invalid key shows «DeepL-nøkkelen ble avvist – sjekk den i Innstillinger». Offline/other errors show the last known value with a «kunne ikke oppdatere» hint, or a neutral state if none is known. A failed usage check never blocks translating.
- Pro accounts without a limit report a very large `character_limit`. Above a sane threshold, show only «X tegn brukt denne perioden».

### 3. Alternative AI services (separate feature)

- Settings section **«Andre AI-tjenester»** lists OpenAI, Claude (Anthropic) and Grok (xAI). Each has:
  - a key field (stored encrypted like today; blank means keep the existing key),
  - a **model picker**: a dropdown filled from the provider's model list API (OpenAI `GET /v1/models`, Anthropic `GET /v1/models`, xAI `GET /v1/models`), fetched in the main process with the stored key,
  - a free-text field to type a model name that isn't listed,
  - a way to remove the service (deletes its key).
- *Coordinator's call:* the model list loads when the user opens the section or saves a key. If it can't load, the free-text field still works. Each service has a preselected default: OpenAI keeps `gpt-5.4` (today's model), Claude defaults to `claude-opus-5-5`, and Grok defaults to xAI's current flagship as found in its model list at build time. The chosen model is saved per service in `settings.json` (not secret).
- Main screen: a button **«Oversett med annen AI ▾»** next to the DeepL button. It lists only the services that have a key, and is **hidden when none are added**.
- All three services use the existing Norwegian news-style instruction (`src/shared/bokmal-style.ts`) and the same structured JSON row/span contract and validation as today's OpenAI path (`src/main/translate.ts`). They fill only untranslated blocks and leave the draft unsaved.
- Claude: Anthropic Messages API (`x-api-key`, `anthropic-version` header). Structured output via forced tool use or Anthropic's structured outputs, whichever the builder finds reliable for strict JSON.
- Grok: xAI's OpenAI-compatible chat completions endpoint (`https://api.x.ai/v1`).
- Error messages are in Norwegian and say which service failed and why (key rejected, quota, model not found, timeout).

### 4. AI Chat

- «Translate with ChatGPT» is renamed **«AI Chat»** everywhere (button, dialog title, help text). Behaviour is unchanged: copy a structured prompt into any chat AI, paste the JSON reply back. No key is needed.

### 5. DeepL connection guide (popup)

- A modal dialog opened from Settings → DeepL and from the "not connected" prompt.
- Steps, each with a screenshot and short Norwegian text:
  1. Go to DeepL's API page and choose the free plan (DeepL API Free).
  2. Create an account (email and password).
  3. Enter name and address. The free Developer plan asks for no payment card (checked against the real sign-up flow); the guide says this plainly.
  4. Confirmation / welcome after sign-up.
  5. Log in → Account → «API Keys & Limits» → copy the key.
  6. Optional: where to see usage at DeepL.
  7. Paste the key into Solside. This step uses a screenshot of Solside's own Settings, captured by the coordinator from the Developer Edition.
- Step navigation: «Forrige» / «Neste», step indicator, and «Lukk».
- A button opens DeepL's API page in the user's default browser (`shell.openExternal`, restricted to `https://www.deepl.com/...`).
- The final step has a key field and a **«Test og lagre»** button. It **verifies first, then saves**: the main process calls `/v2/usage` with the new key, and stores it only if DeepL accepts it. It then shows success («Tilkoblet! 0 av 500 000 tegn brukt») or a clear error. *Coordinator's call:* a rejected key is never saved, so a working key is never overwritten by a wrong one. If the network fails (as opposed to the key being rejected), the user is offered «Lagre likevel».
- Screenshots:
  - The owner takes them and saves them outside the repo, in `C:\codex\gullsky\deepl-skjermbilder\`.
  - The coordinator crops them and masks any API key or personal data. Callouts (arrows/circles) are drawn as overlays, either in the image or as CSS/SVG on top.
  - The results are saved to `public/help/deepl/step-N.png`.
  - Until the shots exist, the dialog uses labelled placeholders.

### 6. Help mode

- A **`?` button** in the main window header, always visible.
- When on:
  - a thick, high-contrast colored frame around the whole window,
  - a fixed banner: «Hjelpemodus er på – klikk på en knapp eller et felt for å få forklaring. Trykk ESC for å avslutte.»,
  - the cursor changes to a help cursor over explainable elements,
  - the `?` button shows a pressed/active state.
- Clicking an element shows a **bubble** next to it with a short Norwegian title and explanation. The click, focus and keyboard activation do not reach the element. The interception runs in the capture phase at the document level: `pointerdown`/`mousedown`/`click`/`keydown`, and focus is prevented.
- Clicking the `?` button or pressing ESC turns help mode off. ESC closes an open bubble first, then help mode. Clicking elsewhere closes the bubble.
- Explanations come from a single Norwegian text registry keyed by a `data-help` id on each element. Elements without an entry show a generic fallback, and a dev-only check lists elements missing help ids.
- Coverage: every button, field, dropdown and toggle in the main window, sidebar, library, settings and the main dialogs.
- *Coordinator's call:* turning help mode on closes the embedded DeepL web panel, since it can't be covered. Help mode is also available inside open dialogs (Settings, guide), with the bubble shown above the dialog.

### 7. Fully Norwegian

- All renderer strings, main-process dialog strings (close/discard, update restart), the native context menu (Klipp ut / Kopier / Lim inn), error messages thrown in `src/main` that reach the user, the window title suffix (`Utviklerutgave`), and the Developer Edition banner.
- Tone: plain, friendly Bokmål. Use «artikkel», «lagre», «oversett». Avoid anglicisms where a common Norwegian word exists.
- Product names stay as is: Solside, DeepL, OpenAI, Claude, Grok.
- The README is out of scope (developer docs stay English).

## Settings saving (coordinator's call)

- Saving happens **per section**, not through one dialog-wide button: the DeepL key (verify-then-save, as in the guide), each AI service's key and model, and the theme (already applied immediately). The old single «Save settings» button goes away.
- Shared IPC contract, fixed before round 1 so the parallel builders agree:
  - `deepl:usage() → { count, limit } | { error }`
  - `deepl:verify-and-save(key) → { count, limit } | { error, kind: 'rejected' | 'network' }`
  - `deepl:save-unverified(key)`
  - `ai:services() → [{ id, configured, model }]`
  - `ai:save(id, key?, model?)`
  - `ai:remove(id)`
  - `ai:models(id) → string[]`
  - `ai:translate(id, rows)`
  - `shell:open-deepl(url)`
- A single settings read/write helper in `src/main/settings-store.ts` is owned by the AI-services builder. The usage builder uses only its `readKey('DeepL')` / `writeKey('DeepL', …)` functions, stubbed with the agreed signatures.

## Settings migration

- Existing `settings.json` `{ provider, keys }` is read as before. Keys for `OpenAI` and `DeepL` keep working. Any saved `provider` value is ignored for the main button (DeepL is always primary).
- New fields: `models: { OpenAI?: string, Anthropic?: string, xAI?: string }`. The writer preserves unknown fields.
- The placeholder `Local provider` option is removed.

## Build plan shape (for the implementation plan)

- **Round 0:** the owner approves a separate commit for the existing uncommitted release-tooling changes. Nothing from this work mixes into it.
- **Round 1, in parallel, each in its own worktree from the same base:**
  1. *Usage:* `src/main/deepl-usage.ts` (+ IPC, preload, types), `src/renderer/DeepLUsage.tsx`, tests.
  2. *AI services:* `src/main/ai-providers/{openai,anthropic,xai}.ts` (translate + list models), settings schema extension and IPC, `src/renderer/AIServicesSettings.tsx`, tests with mocked `fetch`.
  3. *Help mode:* `src/renderer/help/{HelpMode.tsx,help-texts.ts}`, CSS, tests for click interception and ESC.
  4. *Guide:* `src/renderer/DeepLGuide.tsx` with placeholder images, `shell.openExternal` IPC (DeepL URLs only), key test-and-save flow (reusing the usage call from item 1 through an agreed IPC name), tests.

  Builders do **not commit**. Each leaves its changes uncommitted in its own worktree. The coordinator brings them into the main working tree with `git diff` / `git apply --3way` and resolves the small overlaps in the shared files. Every commit stays with the owner, as `AGENTS.md` requires.

  Shared files (`src/preload/index.ts`, `src/shared/types.ts`, `src/main/index.ts`, `style.css`) get only additive edits in round 1, to keep merges mechanical. No round-1 builder edits `main.tsx`.
- **All new UI text is written in Norwegian from round 1 on.** The new features never ship English strings.
- **Round 2 (coordinator):** merge the worktrees; wire everything into `main.tsx`; DeepL becomes the default; the AI Chat rename; the new Settings layout; drop images into the guide. Run `npm.cmd test`, then start the Developer Edition.
  - **Owner test checkpoint 1.** The four features are tested while the rest of the UI is still English.
  - On approval, four commits are proposed, one at a time: DeepL usage meter (including DeepL as the main method), AI services (including the AI Chat rename), DeepL guide, help mode (mechanism plus help texts for the new controls).
- **Round 3 (one builder):** full Norwegian translation of the existing UI, `data-help` ids and texts for every remaining control, test updates. Then `npm.cmd test`, build, start the Developer Edition.
  - **Owner test checkpoint 2.** On approval, one commit is proposed for the Norwegian pass.
- Every commit is proposed and approved separately, as `AGENTS.md` requires.

## Left to the builder

- Exact visual styling of the meter, banner, frame and bubbles, within the app's existing look and light/dark themes.
- Bubble positioning logic.
- Internal module structure and naming beyond the files listed above.
- How to structure strict-JSON output for Claude.
- The exact wording of help texts, within the tone rules above.
