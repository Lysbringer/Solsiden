# Welcome Guide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A guide shows on the real screen every time Solside starts, until «Ikke vis igjen» is ticked. It has a welcome card and seven steps, each uncovering one part of the app. It can be opened again from Innstillinger.

**Architecture:**
- One new component, `src/renderer/WelcomeGuide.tsx`. It renders a full-window `<dialog>` opened with `showModal()`, so the app behind it is inert.
- Inside the dialog are a see-through cover with a hole around the step's target, made with a huge `box-shadow`, and a card placed by a pure `placeCard` function.
- An animation-frame loop keeps the hole and the card on the target.
- `src/renderer/main.tsx` shows the guide at startup unless the saved flag says otherwise, and adds the Innstillinger button.

**Tech Stack:** React 19, TypeScript, Vite 7, Electron 39. Tests use the Node test runner, Playwright with headless Chromium on a Vite server, and Playwright `_electron`.

**Spec:** `docs/superpowers/specs/2026-12-02-welcome-guide-design.md`

## Global Constraints

- **Card copy:** exactly the titles and texts in the spec's «Texts» table. Step cards show «Steg N av 7».
- **Labels:**
  - Buttons «Lukk», «Forrige», «Neste» and «Ferdig».
  - The checkbox «Ikke vis igjen».
  - The Innstillinger button «Vis velkomstguiden».
  - The dialog's accessible name is «Velkomstguide» (`aria-label`).
- **Buttons per card:**
  - Welcome card: «Lukk» and «Neste».
  - Steps 1–6: «Lukk», «Forrige» and «Neste».
  - Step 7: «Forrige» and «Ferdig».
  - Esc does the same as «Lukk».
- **Help texts:** every visible control sits inside a `data-help` element with a text in `src/renderer/help/help-texts.ts`.
  - The new ids are `welcome-close`, `welcome-back`, `welcome-next`, `welcome-done`, `welcome-hide` and `welcome-open`.
  - `welcome-open` is «Velkomstguide» – «Viser guiden som går gjennom hvordan du oversetter en artikkel, steg for steg.»
- **Storage:** «Ikke vis igjen» is stored in `localStorage` under `solside.welcomeGuideHidden`. The value is `'true'` when ticked, and the key is removed when unticked. It's saved as soon as the box changes, and every storage call is wrapped in try/catch.
- **Size:** everything fits in 1000×650, Solside's minimum window, and in 1440×940, the default.
- **Cover:** `--welcome-cover` is `rgba(255, 255, 255, 0.78)` in light mode and `rgba(20, 26, 28, 0.82)` under `[data-theme="dark"]`. The hole is the target's rectangle plus 6px on every side.
- **Read-only:** the guide never changes the article, never loads, translates or saves anything, and changes no setting except «Ikke vis igjen».
- **No new library.** Everything stays free of cost.
- **Workflow:** do not commit. Changes stay in the working tree until the owner approves a commit (`AGENTS.md`).
- **Where to run tests:** from `C:\codex\Gullsky\Solsiden`, the folder's spelling on disk. `npm.cmd test` always runs from that spelling, so direct `node --test` runs must use it too. Switching folder spelling between runs makes Vite rebuild its cache in every test file at once.
- **Electron windows:** `tests/electron.cjs` and `npm.cmd start` open windows. Ask the owner before running them while they're at the PC.

## Review Focus

1. **Esc at startup.** The dialog opens without a user action, so Chromium may close it on Esc without a cancelable `cancel` event. The app must still know the guide is closed, so that Innstillinger can open it again. Tested in Task 2, `welcome guide: Innstillinger shows it again …`.
2. **Hidden address field.** When the guide is opened from Innstillinger with an article whose address field is collapsed, step 3 must still uncover the address field. Tested in Task 2, `… step 3 uncovers the address field …`.
3. **Double-clicking «Neste».** It moves one step only. On step 6, the second click must not hit «Ferdig», which appears in the same place, and close the guide. Tested in Task 1, test 6.
4. **Resizing during a step.** The hole and the card follow, and the card stays fully visible. Tested in Task 1, test 5.
5. **A slow DeepL check.** If the check is slow or never answers, step 1 shows the connect text and the guide works normally. Tested in Task 1, test 4.

---

### Task 1: The guide at startup

**Files:**
- Create: `src/renderer/WelcomeGuide.tsx`
- Modify: `src/renderer/main.tsx` (state next to `guideOpen` at line 49; render next to `DeepLGuide` at line 339)
- Modify: `src/renderer/style.css`:
  - new rules;
  - add `.welcome-card` to the dark `:is(...)` list at line 131;
  - add `.welcome-card p` to the list at line 184.
- Modify: `src/renderer/help/help-texts.ts` (five ids)
- Modify: `tests/editor-ui.cjs` (setups at lines 8, 55, 60, 77, 117)
- Modify: `tests/norwegian-ui.cjs` (setup at line 12)
- Modify: `tests/electron.cjs` (`launch` at line 2, the restart test at lines 8 and 34, the separate launch at line 72)
- Create: `tests/welcome-guide.cjs`

**Interfaces:**
- **Produces** (`src/renderer/WelcomeGuide.tsx`):
  - `export const WELCOME_GUIDE_HIDDEN_KEY = 'solside.welcomeGuideHidden'`
  - `export function welcomeGuideHidden(): boolean`
  - `export function setWelcomeGuideHidden(hidden: boolean): void`
  - `export type Rect = {left: number; top: number; width: number; height: number}`
  - `export function placeCard(hole: Rect | null, card: {width: number; height: number}, viewport: {width: number; height: number}): {left: number; top: number}`
  - `export const welcomeSteps: {title: string; text: string; connectedText?: string; target: string}[]`, with seven entries.
  - `export function WelcomeGuide({onClose}: {onClose: () => void}): React.JSX.Element`
- **DOM that the tests rely on:**
  - `dialog.welcome-guide[aria-label="Velkomstguide"]` contains `.welcome-card`.
  - The card holds:
    - `h2` with the title;
    - `p.welcome-step-count` on step cards;
    - `p.welcome-text`;
    - the buttons, which carry the `data-help` ids above;
    - `label[data-help="welcome-hide"]` with the checkbox.
  - The cover is `.welcome-cover` on the welcome card and when a target is missing. Otherwise it's `.welcome-hole`, positioned at the hole's rectangle.
- **Targets**, in step order:
  1. `.editor-status [data-help="deepl-usage"]`
  2. the same
  3. `section.url`
  4. `[data-help="deepl-translate"]`
  5. `.article-workspace-shell`
  6. `[data-help="article-save"]`
  7. `[data-help="finished-article"]`

- [ ] **Step 1: Write the failing tests in `tests/welcome-guide.cjs`.**

  Start one Vite server and one Chromium for the whole file (`before`/`after`). Add the helper `withApp({viewport = {width: 1440, height: 940}, deepL = 'missing', storage = {}, projects = []}, run)`. It opens a new page with an init script that:
  - sets the `storage` entries in `localStorage`;
  - sets `window.desktop = {list: async () => structuredClone(projects), setDirty() {}, onCloseCheck: () => () => {}, save: async p => p, deepLUsage}`. `deepLUsage` returns `{ok: false, kind: 'missing', message: ''}`, or `{ok: true, usage: {count: 1200, limit: 500000}}` for `'ok'`, or a promise that never settles for `'pending'`.

  It then goes to `/`. Read rectangles with `getBoundingClientRect().toJSON()`.

  Define three in-page checks:
  - `holeAround(target)`: every edge is within 1px of target ± 6.
  - `cardInside()`: the card lies within `innerWidth`×`innerHeight`.
  - `cardClear(target)`: the card and target rectangles don't intersect. Check this on every step except 5.

  The tests:
  1. **`welcome guide: shows at startup and walks through seven steps around the right controls`**
     - The dialog shows the title «Velkommen til Solside», an unticked «Ikke vis igjen», «Lukk» and «Neste», and no «Forrige».
     - For steps 1–7: the title is «Koble til DeepL», «Se forbruket», «Hent artikkelen», «Oversett», «Les gjennom», «Lagre», then «Last ned Word-filen».
     - Each step shows «Steg N av 7» and «Ikke vis igjen», and passes `holeAround`, `cardInside` and `cardClear`. Focus is on `[data-help="welcome-next"]`, or on `[data-help="welcome-done"]` at step 7.
     - On step 1, «Forrige» goes back to the welcome card.
     - Step 1 contains «Trykk på lenken her nede». Step 3 contains «Sammenlign forhåndsvisningen med den opprinnelige artikkelen» and «ikke grundig testet».
     - Step 7 has no «Neste». «Forrige» goes to step 6, «Neste» returns to step 7, and «Ferdig» detaches the dialog.
  2. **`welcome guide: clicks and keys never reach the app, and Esc and Lukk close it`**
     - On step 3, `page.mouse.click` at the centre of `#url`, then type `abc`: `#url` stays `''`.
     - On step 4, click the centre of «Oversett med DeepL», then wait 300 ms: no dialog named «Slik kobler du til DeepL».
     - Press Tab ten times: `document.activeElement` stays inside `dialog.welcome-guide`.
     - Esc detaches the dialog. After that, `#url` accepts `abc`.
     - On a new page, «Lukk» detaches the dialog.
  3. **`welcome guide: «Ikke vis igjen» is saved at once and keeps the guide away after a reload`**
     - Tick the box: the key is `'true'` before anything is closed.
     - Press «Neste»: the box is still ticked on step 1.
     - Untick it: the key is `null`.
     - Tick it again, press «Lukk», then `page.reload()`: once «Engelsk tittel» is visible, the dialog count is 0.
  4. **`welcome guide: step 1 tells a connected user the key is already added, and a slow check shows the connect text`**
     - With `deepL: 'ok'`, step 1 contains «Nøkkelen din er allerede lagt inn».
     - With `'pending'`, it contains «Trykk på lenken her nede».
  5. **`welcome guide: fits 1000×650, follows resizing and layout moves, and uses a dark cover in dark mode`**
     - At 1000×650, steps 1–7 pass all three checks.
     - At 1440×940 on step 3, `page.setViewportSize({width: 1000, height: 650})`, then `waitForFunction` until `holeAround` and `cardInside` hold.
     - On step 6, prepend a 120px-tall `div` to `main`, then `waitForFunction` until `holeAround` holds.
     - On step 3, set `section.url` to `display: none`. `.welcome-cover` replaces `.welcome-hole`, and the card is centred as `placeCard(null, …)` gives.
     - With `storage: {'solside.theme': 'dark'}`, the `.welcome-cover` background and the `.welcome-hole` box-shadow contain `rgba(20, 26, 28, 0.82)`. In light mode they contain `rgba(255, 255, 255, 0.78)`.
  6. **`welcome guide: double-clicking «Neste» moves one step and never closes the guide`**
     - Double-clicking on the welcome card lands on step 1.
     - On step 6, a double-click lands on step 7 with the dialog still open.
  7. **`welcome guide: cards go below, above, beside or inside the hole`**
     - Call `placeCard` through `await import('/src/renderer/WelcomeGuide.tsx')` in the page, with viewport `{width: 1000, height: 650}` and card `{width: 380, height: 200}`.

     | Hole | Expected position |
     |---|---|
     | `null` | `{left: 310, top: 225}` |
     | `{left: 100, top: 40, width: 300, height: 40}` | `{left: 100, top: 92}` |
     | `{left: 600, top: 600, width: 200, height: 30}` | `{left: 600, top: 388}` |
     | `{left: 700, top: 100, width: 280, height: 500}` | `{left: 308, top: 100}` |
     | `{left: 0, top: 0, width: 1000, height: 650}` | `{left: 604, top: 434}` |
  8. **`welcome guide: every control has a Norwegian help text`**
     - On the welcome card, step 3 and step 7, every `button, input` inside the dialog sits in a `[data-help]` whose id is in `helpTexts`. Import `helpTexts` in the page, as `tests/norwegian-ui.cjs` does.

- [ ] **Step 2: Run the tests to see them fail.**

  Run (Git Bash): `cd /c/codex/Gullsky/Solsiden && node --test tests/welcome-guide.cjs`

  Expected: all 8 fail. Test 7 fails because the module is missing. The others time out waiting for the dialog.

- [ ] **Step 3: Implement `WelcomeGuide.tsx`, the styles, the help texts and the startup wiring.**

  **`placeCard`**, with `M = 16` and `G = 12`, and `clamp(x, lo, hi) = Math.min(Math.max(x, lo), Math.max(lo, hi))`:
  - With no hole, centre the card: `left = max(M, (vw - w) / 2)`, `top = max(M, (vh - h) / 2)`.
  - Otherwise try these in order. The first that fits wins:

    | Position | Coordinates | Fits if |
    |---|---|---|
    | below | `top = hole.top + hole.height + G` | `top + h <= vh - M` |
    | above | `top = hole.top - G - h` | `top >= M` |
    | right | `left = hole.left + hole.width + G` | `left + w <= vw - M` |
    | left | `left = hole.left - G - w` | `left >= M` |
    | inside | `left = clamp(hole.left + hole.width - M - w, M, vw - M - w)`, `top = clamp(hole.top + hole.height - M - h, M, vh - M - h)` | always |

    Below and above use `left = clamp(hole.left, M, vw - M - w)`. Right and left use `top = clamp(hole.top, M, vh - M - h)`.

  **`WelcomeGuide`:**
  - `showModal()` on mount, as `DeepLGuide` does, and `close()` on unmount.
  - The `cancel` event calls `preventDefault()` and then `onClose`. The `close` event also calls `onClose`.
  - `step` runs from 0 (welcome) to 7. The checkbox starts as `welcomeGuideHidden()`, and a change calls `setWelcomeGuideHidden`.
  - Call `window.desktop.deepLUsage?.()` once on mount. The key counts as connected when the result is `ok`, or its `kind` is neither `missing` nor `rejected`. Until it answers, use `text`; once connected, use `connectedText`.
  - A `requestAnimationFrame` loop measures the target and the card. It sets new layout state only when a number has changed.
  - «Neste» and «Ferdig» ignore clicks whose `event.detail > 1`.
  - Focus `welcome-next`, or `welcome-done`, after every step change.
  - Copy the step texts from the spec.

  **CSS:**
  - The dialog fills the window: fixed, `inset: 0`, `100vw`×`100vh`, no max size, margin, padding or border, a transparent background and a transparent `::backdrop`.
  - `.welcome-hole` uses `box-shadow: 0 0 0 3px var(--welcome-ring), 0 0 0 200vmax var(--welcome-cover)` and `border-radius: 10px`. `--welcome-ring` is `#173B34`, or `var(--dark-accent)` in dark mode.
  - `.welcome-card` matches `.save-as-dialog`: white, 12px radius and the same shadow. Its width is `min(380px, calc(100vw - 32px))`.

  **`main.tsx`:**
  - `const [welcomeOpen, setWelcomeOpen] = useState(() => !welcomeGuideHidden());`
  - `{welcomeOpen && <WelcomeGuide onClose={() => setWelcomeOpen(false)}/>}`

  **Help texts** for the five guide ids. «Lukk» and «Ikke vis igjen» say the guide comes back at the next start unless the box is ticked, and that it can be found under Innstillinger.

- [ ] **Step 4: Run the new tests to see them pass.**

  Run: `cd /c/codex/Gullsky/Solsiden && node --test tests/welcome-guide.cjs`

  Expected: `ℹ pass 8`, `ℹ fail 0`.

- [ ] **Step 5: Keep the existing tests unblocked.**
  - In `tests/editor-ui.cjs` and `tests/norwegian-ui.cjs`, add `await page.addInitScript(() => localStorage.setItem('solside.welcomeGuideHidden', 'true'))` before each full-app `page.goto`. That's five places in `editor-ui`, through a `hideWelcomeGuide(page)` helper, and one in `norwegian-ui`. The harness pages don't render the app and stay unchanged.
  - In `tests/electron.cjs`:
    - Add `closeWelcomeGuide(page, hide = false)`. It waits for `getByRole('dialog', {name: 'Velkomstguide', exact: true})`, optionally checks «Ikke vis igjen», clicks «Lukk», then waits for `detached`.
    - Change it to `launch(directory, guide = 'close')`. After `firstWindow()` it calls `closeWelcomeGuide` unless `guide === 'absent'`, with `hide` set when `guide === 'hide'`. For `'absent'`, after the existing textbox wait, assert the dialog count is 0.
    - The restart test uses `launch(directory, 'hide')` first and `launch(directory, 'absent')` after the restart.
    - The test at line 72 calls `closeWelcomeGuide(page)` right after its title assertion.

- [ ] **Step 6: Run the headless suite.**

  Run: `cd /c/codex/Gullsky/Solsiden && npm.cmd run build && node --test $(ls tests/*.cjs | grep -v '/electron\.cjs$')`

  Expected: build exit 0, `ℹ tests 142`, `ℹ fail 0`.

- [ ] **Step 7: Run the Electron tests**, once the owner says they're not using the PC.

  Run: `node --test tests/electron.cjs`

  Expected: `ℹ pass 4`, `ℹ fail 0`.

### Task 2: «Vis velkomstguiden» in Innstillinger

**Files:**
- Modify: `src/renderer/main.tsx`:
  - add `openWelcomeGuide`;
  - add the button in the Innstillinger dialog, directly below the «Utseende» label at line 340.
- Modify: `src/renderer/help/help-texts.ts` (`welcome-open`)
- Test: `tests/welcome-guide.cjs`

**Interfaces:**
- **Consumes:** `WelcomeGuide` and `welcomeGuideHidden` from Task 1. When the guide opens again, the checkbox starts from the saved choice through Task 1's initial state.
- **Produces:** `openWelcomeGuide(): void` in `App`. In order, it calls:
  1. `setDeepLNote('')`
  2. `showSettings(false)`
  3. `help.exit()`
  4. a click on `[data-deepl-close]`, as `toggleHelp` does, to close the DeepL web panel
  5. `setUrlExpanded(true)`
  6. `setWelcomeOpen(true)`

- [ ] **Step 1: Add two failing tests to `tests/welcome-guide.cjs`.**
  1. **`welcome guide: Innstillinger shows it again with the saved choice, even after Esc closed it at startup`**
     - At startup, press Esc: the dialog detaches.
     - Click `[data-help="open-settings"]`, then «Vis velkomstguiden». The Innstillinger dialog is gone, and the guide shows «Velkommen til Solside» with the box unticked.
     - Tick the box and press «Lukk». Open the guide again from Innstillinger: the box is ticked.
     - Untick it, press «Lukk», then `page.reload()`: the guide shows.
  2. **`welcome guide: from Innstillinger, step 3 uncovers the address field even when it was collapsed`**
     - Use `projects: [{id: 'p1', title: 'Saved article', url: 'https://example.com/a', paragraphs: [{id: 'r1', original: 'Hello', translation: ''}], updatedAt: '2026-12-01'}]` and `storage: {'solside.welcomeGuideHidden': 'true'}`.
     - Open «Saved article» from the library: `section.url` count is 0.
     - Open the guide from Innstillinger and press «Neste» three times. Step 3 passes `holeAround('section.url')` and `cardInside()`.

- [ ] **Step 2: Run the tests to see the two new ones fail.**

  Run: `cd /c/codex/Gullsky/Solsiden && node --test tests/welcome-guide.cjs`

  Expected: `ℹ fail 2`, both timing out on the missing «Vis velkomstguiden».

- [ ] **Step 3: Implement `openWelcomeGuide`, the button and the help text.**

  The button is `<div className="actions settings-welcome"><button type="button" data-help="welcome-open" onClick={openWelcomeGuide}>Vis velkomstguiden</button></div>`.

- [ ] **Step 4: Run the guide tests and the help-text check.**

  Run: `cd /c/codex/Gullsky/Solsiden && node --test tests/welcome-guide.cjs tests/norwegian-ui.cjs`

  Expected: `ℹ fail 0`, with 10 guide tests passing. The Innstillinger check in `norwegian-ui` covers the new button.

- [ ] **Step 5: Run all checks and hand over.**
  - Run `npm.cmd test` once the owner has agreed to Electron windows. Expected: `ℹ fail 0`, 148 tests.
  - Then run `npm.cmd run build` and `npm.cmd start` for the owner to try in Solside Developer Edition. Do not commit.

### Task 3: Step 5 points to «Åpne i DeepL»

The owner asked for this after Tasks 1 and 2 were built. Step 5 keeps its title, target and place. Only its text grows by two sentences.

**Files:**
- Modify: `src/renderer/WelcomeGuide.tsx` (the text of `welcomeSteps[4]`)
- Test: `tests/welcome-guide.cjs` (test 1)

- [ ] **Step 1: Make test 1 check the new sentences.** On step 5 (index 4), assert that `.welcome-text` contains «Åpne i DeepL» and «Bruk denne oversettelsen».

- [ ] **Step 2: Run it to see it fail.**

  Run: `cd /c/codex/Gullsky/Solsiden && node --test --test-name-pattern "shows at startup" tests/welcome-guide.cjs`

  Expected: `ℹ fail 1`, on the «Åpne i DeepL» match.

- [ ] **Step 3: Copy the new step 5 text exactly from the spec's «Texts» table into `welcomeSteps[4].text`.**

- [ ] **Step 4: Run the guide tests.**

  Run: `cd /c/codex/Gullsky/Solsiden && node --test tests/welcome-guide.cjs`

  Expected: `ℹ pass 11`, `ℹ fail 0`. Test 5 and «a long saved title …» check that the longer step 5 card still fits at 1000×650, with its buttons visible.

- [ ] **Step 5: Run all checks and hand over.** Run `npm.cmd test` (expected: 149 tests, `ℹ fail 0`), then `npm.cmd start` for the owner. Do not commit.
