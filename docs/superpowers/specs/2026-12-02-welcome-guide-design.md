# Welcome guide at startup

Date: 2026-12-02 · Status: draft for owner approval

## Intent

Someone who opens Solside for the first time doesn't know the way through it. Who will see it was not discussed; my assumption is people new to Solside, such as colleagues who install it *(my call)*. A short guide on the real screen shows them each step:
- where to connect DeepL;
- where usage appears;
- how to load and check an article;
- how to translate, review and save;
- where to get the Word file.

Success means a new user can go through the guide once and then do all of this without help. It shows every time Solside starts until the user ticks «Ikke vis igjen».

## Decided by the owner

- A welcome guide opens every time Solside starts, until «Ikke vis igjen» is ticked.
- It begins with a welcome message that has «Lukk», «Neste» and an «Ikke vis igjen» checkbox.
- While it's open, the app can't be clicked. Only the guide's own buttons work.
- Each step covers everything except the part it talks about in see-through white.
- The steps, in this order:
  1. Connect DeepL. It's the main translator, and the key is only added once; Solside remembers it. Show only what and where, not DeepL's own connection guide.
  2. Once the key is added, usage shows at the bottom.
  3. Paste the article's address and load it. Check the preview against the original article to see that everything came along. Solside is new and not thoroughly tested, so some websites or article layouts can come out wrong.
  4. Translate with DeepL.
  5. Review or change the paragraphs. Step 5 also points to «Åpne i DeepL», where clicking a word in DeepL's translation shows alternatives. The owner added this later on 2026-12-02 and approved the wording.
  6. Save.
  7. Download the Word file.
- Approach A below.

I proposed the calls marked *(my call)* in the conversation and the owner didn't object. Calls added while writing this doc are marked the same way.

## Approaches considered

- **A. Solside's own guide layer. (Chosen by the owner.)** A new full-window layer, built the way help mode and Solside's dialogs already work:
  - it blocks input to the app;
  - it covers the window, leaving a hole around the current step's target;
  - it places a card next to the hole.

  It needs no new library and is easy to match to Solside's look, dark mode and Norwegian text. The cost is some positioning code of our own to maintain.
- **B. A free tour library (driver.js).** It already draws the cover with a hole and places the card. But the checkbox and the step 1 text that depends on DeepL would need custom cards anyway. It would also need restyling, and it would have to work alongside help mode and Solside's dialogs.
- **C. A plain dialog with pictures, like «Slik kobler du til DeepL».** The least work, but it can't highlight the real controls, which is the point of the design. Dropped.

**Pointing to «Åpne i DeepL»** (added later the same day): it goes in step 5's text, which the owner approved. A step of its own can't uncover the bar, because the bar only appears after a click into a row with English text. The guide never clicks into the app, and at first start the article is empty.

## Behaviour

1. **When it shows.**
   - It shows when Solside starts (each time the window loads), unless «Ikke vis igjen» is saved.
   - It also opens from a «Vis velkomstguiden» button in Innstillinger *(my call)*. The button closes Innstillinger and starts the guide at the welcome card.
2. **The cards.**
   - The welcome card comes first, in the middle of the window, with no hole.
   - Seven step cards follow. Each says «Steg N av 7» and sits next to its hole.
   - The texts and targets are in the table below.
3. **Buttons** *(my call)*.

   | Card | Buttons |
   |---|---|
   | Welcome card | «Lukk», «Neste» |
   | Steps 1–6 | «Lukk», «Forrige», «Neste» |
   | Step 7 | «Forrige», «Ferdig» |

   - «Forrige» on step 1 goes back to the welcome card.
   - Esc does the same as «Lukk».
   - «Lukk», «Ferdig» and Esc all just close the guide for now.
4. **«Ikke vis igjen»** *(my call)*.
   - The checkbox is on every card and stays ticked or unticked when moving between cards.
   - It's saved as soon as it changes, so it counts even if the guide is never closed properly.
   - When the guide is opened from Innstillinger, the checkbox shows the saved choice. Unticking it there brings the guide back at startup.
5. **Cover and blocking.**
   - The whole window gets a see-through white cover, or a dark one in dark mode *(my call)*.
   - The cover has a hole around the current step's target, with a little space around the target.
   - Nothing outside the guide's card can be clicked, typed into or focused, including the uncovered target itself.
   - The guide never changes the article, never loads, translates or saves anything, and changes no setting except «Ikke vis igjen».
6. **Step 1 adapts.** If a DeepL key is saved, the step says the key is already added *(my call)*. "Saved" means the usage check reports neither `missing` nor `rejected`. Otherwise the step points to where to connect.
7. **Targets are visible.**
   - Before a step is shown, its target must be on screen.
   - When the guide opens from Innstillinger:
     - it first closes the embedded DeepL web panel, as help mode does, because a page can't cover that native view;
     - it opens the collapsed address field if needed *(my call)*.
   - If a target can't be found, the card shows in the middle without a hole.
8. **Size and resizing.**
   - Everything must fit in Solside's smallest window, 1000×650, as well as in the default 1440×940.
   - The hole and the card follow the window when it's resized.
   - They also follow the target when the layout moves without a resize *(my call)*. For example, the update banner can appear at startup and push the header down.

## Texts (Norwegian draft for the owner to correct)

| Card | Target (what's left uncovered) | Title | Text |
|---|---|---|---|
| Welcome | none | Velkommen til Solside | Solside hjelper deg å oversette engelske artikler til norsk bokmål. Denne guiden viser deg hvordan, steg for steg. Du finner den igjen under Innstillinger. *(last sentence: my call)* |
| 1 | DeepL status at the bottom (`data-help="deepl-usage"`) | Koble til DeepL | Not connected: DeepL er hovedmetoden for oversettelse i Solside. Trykk på lenken her nede for å legge inn DeepL-nøkkelen din. Du gjør det bare én gang – Solside husker nøkkelen. Already connected: DeepL er hovedmetoden for oversettelse i Solside. Nøkkelen din er allerede lagt inn, og Solside husker den, så du trenger ikke gjøre dette igjen. |
| 2 | The same DeepL status | Se forbruket | Når nøkkelen er lagt inn, ser du her hvor mange tegn du har brukt av DeepL-kvoten din. |
| 3 | The address field with «Last inn artikkel» (`section.url`) | Hent artikkelen | Lim inn nettadressen til den engelske artikkelen og trykk «Last inn artikkel». Sammenlign forhåndsvisningen med den opprinnelige artikkelen og sjekk at alt kom med, som ingress, mellomtitler og bildetekster. Solside er ny og ikke grundig testet ennå, så noen nettsteder og artikkeltyper kan gi feil. Trykk «Godta artikkelen» når alt stemmer. |
| 4 | «Oversett med DeepL» (`data-help="deepl-translate"`) | Oversett | Trykk «Oversett med DeepL» for å oversette alle tomme norske felt på én gang. |
| 5 | The article rows, both columns | Les gjennom | Her står originalen til venstre og oversettelsen til høyre, avsnitt for avsnitt. Les gjennom og rett det som trengs. Du kan skrive rett i feltene. Vil du ha andre ordvalg, klikker du i et avsnitt og trykker «Åpne i DeepL» under det. Der kan du klikke på et ord i DeepLs oversettelse for å se alternativer, og «Bruk denne oversettelsen» setter teksten inn i det norske feltet. |
| 6 | «Lagre» (`data-help="article-save"`) | Lagre | Solside lagrer ikke av seg selv. Trykk «Lagre» for å ta vare på artikkelen i artikkelbiblioteket på denne maskinen. |
| 7 | «Ferdig artikkel» (`data-help="finished-article"`) | Last ned Word-filen | Når artikkelen er ferdig, trykker du her for å se den ferdige artikkelen. Der velger du «Lagre som Word» for å laste ned Word-filen. |

Help text for the new button in Innstillinger: «Velkomstguide» – «Viser guiden som går gjennom hvordan du oversetter en artikkel, steg for steg.»

## Non-goals

- Users don't carry out the steps while the guide is open. The guide shows the way, then they close it and work.
- No pictures in the guide.
- No walkthrough of getting a DeepL key; «Slik kobler du til DeepL» already does that.
- The guide doesn't cover AI Chat, other AI services, the article library, fact boxes, pasting text into the editor, or help mode.
- No record of who finished the guide, and no other languages.

## Anti-goals (a failure even if it "works")

- A click or key press reaching the app while the guide is open.
- The guide changing the article, saving, loading or translating anything, or changing any setting other than «Ikke vis igjen».
- The guide showing at startup after «Ikke vis igjen» was ticked, or not showing when it wasn't.
- A card or button cut off or hidden, or no way to close the guide.
- A hole around something other than what the step talks about.
- Existing tests, or the developer edition's normal use, being blocked by the guide.

## Constraints

- Owner workflow (`AGENTS.md`): tests pass, then the owner tries it in Solside Developer Edition. Every commit and push needs explicit approval.
- Norwegian UI. Every visible control needs a help text. The check in `tests/norwegian-ui.cjs` requires each one to sit inside a `data-help` element with a text in `src/renderer/help/help-texts.ts`, or inside `data-help-ui`, as help mode's own controls do.
- Build on the existing patterns:
  - dialogs and the top layer (`src/renderer/help/HelpMode.tsx`, the `<dialog>` elements);
  - help mode's way of blocking input and closing the DeepL web panel (`src/renderer/main.tsx`).
- No new library. Everything stays free of cost.
- Store «Ikke vis igjen» like the other screen preferences, in `localStorage` (as `solside.theme` is stored). The developer edition then keeps its own setting.
- Tests start Solside with an empty profile:
  - the Electron tests use a new data folder each time (`tests/electron.cjs`);
  - the headless UI tests open the full app page.

  Both would meet the guide, and it must not block them, for example by starting them with «Ikke vis igjen» already set. New tests cover the guide itself.

## Left to the builder

- How input is blocked (a modal dialog, capture listeners or both), and how the cover and hole are drawn.
- How cards are placed, and the hole's padding, outline, cover opacity and any transitions.
- The exact element for each target, especially the article rows in step 5.
- Where the card goes when the hole fills most of the window, as in step 5. The card may overlap the rows, but must stay fully visible.
- What step 1 shows if the DeepL check hasn't answered yet.
- The storage key's name.
- Where the «Vis velkomstguiden» button sits in Innstillinger.
- Which control has focus on each card. Ideally it's «Neste», so Enter moves on.
- Tests, at least:
  - the guide shows at startup;
  - clicks and keys don't reach the app, including on the uncovered target;
  - «Neste», «Forrige», «Lukk», «Ferdig» and Esc;
  - «Ikke vis igjen» survives a restart, and the guide then stays away;
  - Innstillinger opens the guide again;
  - both versions of step 1;
  - each hole sits around its target at 1000×650 and 1440×940;
  - dark mode;
  - the help-text check.
