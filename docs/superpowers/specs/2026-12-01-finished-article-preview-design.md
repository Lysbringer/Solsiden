# Finished-article preview with Copy and Word export

Date: 2026-12-01 · Status: draft for owner approval

## Intent

Solside translates English news articles into Norwegian Bokmål. When a translation is done, the finished Norwegian article has to leave the app in good shape.

Today the **Kopier formatert bokmål** button copies straight to the clipboard. There is no preview, the pictures are left out (only their captions are copied), and untranslated text is dropped without a word.

The owner wants to see the finished article in a popup before it leaves the app, with **Copy** and **Save as Word** in a footer that stays visible. The pictures must be **the ones the website shows**: the file you would get by right-clicking a picture on the website and saving it. For now the copy goes "wherever you will use it". Later, articles will be published through Payload CMS using a file the CMS imports (see *Future*). This work should make that later step easy, but not attempt it.

Success means:
- The owner opens the popup and sees the Norwegian article as it will come out, pictures included, and can tell at a glance whether anything is missing.
- **Kopier** pastes into Word, Google Docs or an e-mail with headings, bold and italic, links, lists, fact boxes and pictures.
- **Lagre som Word** produces a .docx that opens in Word with everything in it, including the pictures as the website shows them.

## Decided by the owner

- A popup that previews the finished article, with a sticky footer at the bottom offering Save as and Copy.
- Save as Word (the owner suggested Word, with a question mark; see Design §6 for why it stays Word).
- The pictures are the versions the website shows: what you get by right-clicking a picture on the website and saving it. That means not a larger source file hidden behind it. (The owner corrected my first proposal on this point.)
- For now the export is a general-purpose copy. The Payload CMS file comes later.

Calls I made are marked *(my call)* below.

## Goals

1. A popup, **«Ferdig artikkel»**, opened from the article toolbar.
2. It shows the Norwegian article, every block kind, in the same newspaper look as the existing article preview.
3. A footer that stays put while the article scrolls, with **Lukk**, **Lagre som Word** and **Kopier**.
4. The pictures in Kopier and the Word file are the versions the website shows. The preview shows each picture with its pixel size.
5. Untranslated text is shown as untranslated and is never dropped silently.
6. One export model behind the preview, Kopier and Word, so the later Payload file becomes one more output.

## Non-goals

- No Payload CMS file or integration yet, and no English original next to the translation in the export.
- No other file formats (PDF, HTML, ODT).
- No editing inside the popup. Edits happen in the editor.
- No source credit, byline or link to the original article is added automatically.
- Links inside the text are kept as they are, even when they point to English articles.
- No digging behind the website's picture for a larger source file, even when the page's code points to one.
- Body lists that the importer already turned into plain paragraphs stay paragraphs. Improving the importer's handling of lists, quotes and tables is separate work.
- Paste import and paywall/login are separate projects (see *Future*).
- No change to how articles are stored, beyond one optional field on newly imported pictures (§8). No autosave.

## Anti-goals (a failure even if it "works")

- Pictures downloaded outside Solside's guarded downloader, or untrusted picture data decoded in the main process.
- A different version of a picture than the one the website shows, bigger or smaller, used without the preview saying so.
- Untranslated text silently missing, or English text slipping into the Norwegian export.
- The preview showing something different from what Kopier or the Word file contains.
- Opening the popup, copying or saving changing the article, marking it unsaved, or writing to the library.
- The app freezing while pictures download or the Word file is written. The popup can always be closed.
- A half-written Word file left on disk after an error or a cancel.
- Anything that costs money to run or to use.

## Constraints

- **Project workflow** (`AGENTS.md`): the owner tests every change in Solside Developer Edition before any commit. Commits, pushes and tags need the owner's explicit approval. Commit messages become release notes.
- **Norwegian UI.** Every new control gets a `data-help` id and a help text, so help mode can explain it (`src/renderer/help/help-texts.ts`).
- **Security model** (see `REVIEW.md`):
  - The renderer receives typed data only and never renders raw HTML from the web.
  - Network access goes only through the restricted downloader (`src/main/extraction/network.ts`) in a utility process: public addresses only, DNS pinning, redirect re-validation, GET only.
  - Picture bytes are signature-checked (JPEG, PNG, GIF, WebP).
  - Every IPC handler calls `trusted(event)`.
- **Existing articles** (schema 4) must open and export without any migration.
- **Today's download limits:**
  - `download()` allows 5 MB and 15 seconds in total per request.
  - The picture worker in `src/main/index.ts` (`article:image`) has a 20-second deadline and loads one picture at a time.
- **Dependencies** must be free and are pinned to an exact version (no `^`), at least two weeks old when added. `docx` is MIT-licensed; the current release line is 9.x.
- **The clipboard** is written in the main process with `clipboard.write`, as it is today (`article:copy-formatted-bokmal`).
- **The DeepL panel** is a native view that would cover any in-app popup. While it is open, the toolbar, and with it the new button, is hidden (`style.css`: `main:has(.article-editor.deepl-open) > … nav`), so the two never meet. Keep it that way.

## Approaches considered

- **A. One export model, several outputs. (Chosen. The owner left the how to me.)** Solside builds the finished Norwegian article once, from the editor's blocks plus the resolved picture addresses. The React preview, the clipboard HTML/text and the Word file are all generated from that model. The Word file is built with the `docx` library from the model and from picture bytes fetched through the guarded downloader.
  - *Trade-off:* the Word layout is built by hand, so this is the most code. In return, the preview always matches the outputs, the pictures are guaranteed to be embedded, and a Payload file can be added later as another output.
- **B. Clipboard HTML as the master, converted to Word by an HTML-to-docx library. (Rejected.)** It means less code up front, but:
  - those converters fetch pictures themselves, outside the guarded downloader;
  - their handling of fact boxes and lists is unpredictable;
  - previewing the HTML would mean rendering raw HTML in the window, which breaks the existing safety rule.
- **C. Save HTML/MHT with a .doc extension so that Word opens it. (Rejected.)** It needs very little code, but Word shows compatibility warnings, and Google Docs and LibreOffice handle these files poorly.

## Design

### 1. Opening the popup

- The toolbar button **«Kopier formatert bokmål»** is replaced by **«Ferdig artikkel»**, in the same place. *(my call: the old name would be wrong once the button no longer copies directly.)*
- **The button shows three symbols side by side** *(owner's decision after testing)*: a magnifying glass, a download arrow and a Word document (a generic page with a W, not Microsoft's logo), drawn for Solside in the style of the app's other icons. «Ferdig artikkel» is its tooltip and accessible name.
- The button is disabled while an article is being fetched, translated or saved, like the translate buttons.
- It opens an **in-app modal popup**, not a separate OS window *(my call)*. The popup belongs to the same visual family as the existing article preview (`ExtractionPreview`, `.extraction-preview`, `.newspaper`). Its title, «Ferdig artikkel», is at the top.
- **Esc** and **Lukk** close it. If a Word file is being written, closing cancels the save, and no file is left behind.
- The popup stays open after Kopier and after Lagre som Word.

```
+-- Ferdig artikkel -----------------------------+
| ! 2 tekstfelt er ikke oversatt – blir ikke med |
|                                                |
|   Norsk tittel                                 |
|   Ingressen ...                                |
|   [ bildet ]                                   |
|   1200 × 800 px · 501 KB                       |
|   Bildetekst                                   |
|   Brødtekst med lenker og uthevinger ...       |
|   Mellomtittel                                 |
|   ... (rulles)                                 |
+------------------------------------------------+
| Lukk                   Lagre som Word   Kopier |
+------------------------------------------------+
  the footer stays put while the article scrolls
```

- **Footer layout:** Lukk on the left, Lagre som Word and Kopier on the right. Kopier is the emphasized button *(my call)*. The footer also shows status messages and errors.

### 2. What the preview shows

- The Norwegian side (`translation`) of the article **as it is in the editor right now**, unsaved edits included, in block order.
- Block kinds:
  - headline and lead (standfirst style);
  - pictures with their captions;
  - paragraphs and subheadings;
  - fact boxes, with label, title, paragraphs, list items and source;
  - list items, with bullets or numbers.
- Inline formatting: bold, italic, underline, code, line breaks and links. Links look like links but cannot be followed, as in the article preview.
- Legacy `introduction` blocks are exported as ordinary paragraphs.
- The preview is rendered from blocks with React, the way `ExtractionPreview` does it. It is never rendered from HTML.
- The preview and both outputs come from the same export model, so what the preview shows is exactly what Kopier and the Word file contain.

### 3. Untranslated text

- A text block counts as **untranslated** if its Norwegian text is empty or whitespace. This applies to every block kind except pictures, and each fact-box child counts on its own.
- **At the top of the preview:** a notice such as «2 tekstfelt er ikke oversatt og blir ikke med.» (exact wording left to the builder).
- **In place:** a muted, dashed marker «Ikke oversatt – blir ikke med». It shows the start of the English text in grey, so the owner can tell which block it is *(my call)*.
- **In the outputs:** untranslated blocks are left out of Kopier and the Word file. A fact box whose children are all untranslated is left out completely.
- **Pictures** are always included. A picture's caption follows the same rule as any other text.
- **If nothing is translated,** the popup says there is nothing to copy yet, and Kopier and Lagre som Word are disabled. This replaces today's error «Skriv norsk tekst før du kopierer artikkelen.»

### 4. Pictures as the website shows them

The owner wants the picture file you get by right-clicking a picture on the website and saving it. That is the version the site shows its readers: not a smaller thumbnail, and not a larger source file hidden behind it.

#### 4.1 Finding the website's version

Each picture gets an ordered list of candidate addresses:

1. **The version a browser shows**, recorded when the article is imported (§8). Solside follows the browser's own choice:
   - **In a `<picture>`:** the first `<source>` whose `type` a current browser supports and Solside can use (WebP, JPEG, PNG or GIF). A source with no `type` counts as usable. A source with a `media` condition counts only if a typical desktop window, about 1920 px wide, meets it. The builder handles simple width conditions and skips anything else.
   - **Within the chosen `srcset`:** the largest candidate, by width descriptor or else by density. That is what a sharp screen loads.
   - **Without a usable `<source>`:** the largest candidate in the `img`'s own `srcset`, or else its `src`.
   - *Checked on the owner's Epoch Times article:*
     - The browser loads the WebP source `/_next/image?url=…&w=1200&q=100` at every common screen setting tested: 1366 × 768 at 100 %, 1920 × 1080 at 100 % and 150 %, and 2560 × 1440 at 200 %.
     - The page also lists the raw source file in a later `<source type="image/jpeg">`. A browser never picks it, so Solside doesn't either.
     - When Solside fetches the browser's address, it gets a 1200 × 800 JPEG (501 KB), because its downloader doesn't ask for WebP. That is the same picture and pixel size as the browser's file, in a format Word handles.
2. **The saved address.** This is always the last candidate, and it is the only one for articles imported before this change.
   - For the owner's saved Epoch Times article, it is the same 1200 × 800 picture at the site's lower quality setting (`q=75`, 94 KB).
   - Importing the article again gives the exact browser version.

- Candidates that are not public `http(s)` addresses are skipped, using the same rules as today's `safeURL`.
- No guessing beyond these rules *(my call)*. Addresses are never rewritten, for example to strip resizer parameters or change the quality.

#### 4.2 Fetching

- When the popup opens, Solside fetches each picture's **first working candidate**, one picture at a time. It uses the restricted downloader in a utility process, with the signature check.
  - A candidate **works** if it downloads within the limits (§7) and is a JPEG, PNG, GIF or WebP.
  - Pictures load **automatically** in this popup *(my call)*. The import preview keeps its click-to-load behaviour.
- **Keeping the bytes:** fetched bytes are kept only while the popup is open, so Lagre som Word can reuse them. They are never written to the library. When the popup closes, fetching stops and the bytes are dropped.
- **Pixel size:** the main process reads it from the file header only. It never decodes picture data.

#### 4.3 What the preview shows for each picture

- **The picture itself** is shown from the same fetched file that will be exported.
- **A size line under the picture.** It has one of these states (wording left to the builder):
  - **while fetching:** «Henter bildet …»
  - **fetched:** «1200 × 800 px · 501 KB»
  - **the browser's version failed, so the saved address is used:** «Nettstedets versjon kunne ikke hentes – bruker den lagrede: 1200 × 800 px»
  - **nothing could be fetched:** «Bildet kunne ikke hentes og blir ikke med.» The picture is then left out of Kopier and the Word file, but its caption stays, because it is translated text.

### 5. Kopier

- Writes HTML and plain text to the clipboard from the main process. Both are built from the export model.
- **HTML** matches today's output:
  - `h1` for the headline and a bold paragraph for the lead;
  - `h2` for subheadings and `p` for paragraphs;
  - links, marks and `br`;
  - `aside` for fact boxes, and `ol`/`ul` for fact-box lists.
- **Pictures are added to the HTML:**
  - A caption that directly follows a picture belongs to it: `<figure><img src="…" alt="…" width="…"><figcaption>…</figcaption></figure>`. A caption with no picture stays `<figure><figcaption>`, as today.
  - `src` is the chosen address (§4.2). If fetching hasn't finished, it is the best candidate not yet known to fail. Kopier never waits for pictures *(my call)*.
  - The picture carries a display width so it fits a normal page when pasted. The picture file itself is unchanged. The builder picks the value.
  - `alt` is the Norwegian caption if there is one, otherwise empty *(my call: the saved alt text is English)*.
  - Untranslated blocks are left out.
- **Plain text** is as today: blocks are separated by blank lines, and list items start with «• » or «N. ». Pictures are not part of the plain text.
- **Footer status:** «Kopiert til utklippstavlen.»
- Whether a program fetches the linked pictures when you paste is up to that program. Word, Google Docs and most e-mail programs do.

### 6. Lagre som Word

Word stays the format: it can be edited, it opens almost anywhere, and it keeps the pictures inside the file.

The save happens in this order:

1. **The save dialog.** Clicking the button opens the native Windows save dialog (`dialog.showSaveDialog`).
   - The filter is «Word-dokument (*.docx)».
   - The default file name is the Norwegian headline, or the article title if the headline isn't translated. Characters Windows doesn't allow are removed and the length is kept reasonable.
   - The default folder is Documents the first time, then the last folder used, remembered while the app runs *(my call)*.
2. **Waiting for pictures.** Solside waits for any picture fetches still running. The footer shows progress («Henter bilder: 2 av 3 …»), and all buttons except Lukk are disabled. Lukk cancels the save.
3. **Writing the file.** Solside builds the .docx from the export model and the fetched picture bytes with the `docx` library. It writes to a temporary file in the same folder and then renames it, so no half-written file is left behind *(my call: the same pattern as database saving)*. Building the file must not noticeably block the main process.
4. **Done.** The footer shows «Lagret: <full path>».

**What the file contains and how it looks:**

- **Styles.** Built-in Word styles keep the structure intact if the text is copied on. The headline uses Title or Heading 1 (builder's choice), subheadings use Heading 2, fact-box titles use Heading 3, and body text uses Normal.
- **Paragraph spacing:** 6 pt before and after every paragraph. *(Owner's decision after testing: without it the text was too compact.)*
- **Lead:** a bold paragraph, the same as in Kopier.
- **Inline formatting:** bold, italic, underline, code in a monospace font, line breaks, and clickable links in the Hyperlink style.
- **Lists:** real Word bulleted and numbered lists, starting at the saved number.
- **Fact box:** a shaded, bordered box (for example a one-cell table) holding the label, title, paragraphs, list items and source.
- **Pictures:**
  - The fetched file is embedded unchanged, with no recompression. It is shown scaled to fit the text area, with its proportions kept: the text width, and the page height for tall pictures.
  - The caption sits directly below, in a smaller italic style.
  - Alt text follows the same rule as in Kopier.
- **Language:** Norwegian Bokmål (nb-NO) is set on the text, so Word spell-checks it in Norwegian.
- **Document properties:** the title is the Norwegian headline. The page is A4 with normal margins.
- **WebP pictures:** Word files only get JPEG, PNG or GIF. A WebP picture is converted to PNG or high-quality JPEG (builder's choice) before it goes into the file. The conversion happens in the sandboxed app window, never in the main process.

**Errors:**

- Problems with the disk, a cancelled dialog or a picture are shown in the footer.
- A picture that couldn't be fetched is left out, with a note. The file is still written unless writing itself fails.

### 7. Downloader fix (`src/main/extraction/network.ts`)

- **Limits stay as they are:** 5 MB and 15 seconds per request *(my call)*. The versions websites show are normally far below that; the Epoch Times photo is 501 KB.
- **Wrong error message when the size limit is hit.**
  - *Observed:* fetching a 7.3 MB file (the raw Epoch Times source photo) fails with «Nettstedet avbrøt svaret før det var ferdig.» Downloading the same file with curl works, so the real cause is Solside's own 5 MB limit.
  - *Likely cause:* `fail()` destroys the response before it rejects, and that fires the `aborted` handler first, so the wrong error wins.
  - The builder confirms the cause and makes sure the size-limit message is the one shown. A picture over the limit then gets a clear reason in the popup.
- **Everything else stays the same,** including all protections and the `article:image` path used by the editor and the import preview.

### 8. Importer change (`src/main/extraction/parser.ts`)

- **Recording the browser's version.** When the importer builds a picture block, it also works out the version a browser shows (§4.1, candidate 1). If that differs from the saved address, it stores it as an optional extra address on the block's image (field name left to the builder).
  - *Checked:* Readability keeps `picture`, `source[srcset]` and `img[srcset]` in its output. It also copies lazy-loading `data-src`/`data-srcset` into `src`/`srcset`.
- **Older articles** don't have this field and use the saved address.
- **`normalizeProject`** must accept the optional field (a string) and otherwise validate as it does today. Saved projects keep the field.

### 9. Help texts and README

- **Help texts:** new entries for «Ferdig artikkel» and for the popup's Lukk, Lagre som Word and Kopier. They replace the old `copy-bokmal` entry.
- **README:** the paragraph about copying is updated to describe the popup.

### 10. Article state

- Opening the popup, Kopier and Lagre som Word never change the article, never mark it unsaved and never save it.

## Testing

- **Unit tests:**
  - **Export model:** block order, untranslated blocks left out, captions joined to pictures, fact boxes, lists, legacy introductions.
  - **Picture candidates:**
    - the browser-choice rule: the first usable `<source>` and its largest candidate, then the `img`'s `srcset`, then its `src`;
    - a raw-file `<source type="image/jpeg">` after a WebP source is never picked;
    - relative addresses are resolved;
    - the saved address is the fallback;
    - non-http(s) addresses are rejected.
  - **Clipboard output:** the HTML and the plain text.
  - **Word file:** unzip it and check `document.xml` for headings, links, lists, the fact box and nb-NO. Check that the embedded media bytes are identical to the fetched files.
  - **Downloader:** the corrected size-limit message, against a fixture server (as `tests/network.cjs` does).
- **UI test** in a Chromium harness, following the pattern in `tests/fixtures/harness/`:
  - the popup opens from the button;
  - the footer stays visible while scrolling;
  - the untranslated notices appear;
  - the buttons are disabled when nothing is translated;
  - Esc closes the popup;
  - each state of the picture size line appears.
- **Owner's manual test in Developer Edition:**
  1. Import the same Epoch Times article and translate it.
  2. Open «Ferdig artikkel».
  3. Click Kopier and paste into Word.
  4. Click Lagre som Word and open the file.
  5. Right-click the photo on the website and save it. Check that the photo in the Word file has the same pixel size.

## Left to the builder

- **Code structure.** Suggested: `src/shared/finished-article.ts` for the export model and the clipboard HTML/text (replacing `src/shared/formatted-bokmal.ts`), `src/main/word-export.ts`, and `src/renderer/FinishedArticlePreview.tsx`. All new IPC goes through `src/preload` and checks `trusted(event)`; names and payload shapes are free.
- **Fetch orchestration** (one utility process per picture or one for all), plus a total memory cap per export.
- **Word fonts and sizes**, within the style rules in §6.
- **Exact Norwegian wording** of notices and status messages, in the tone of the existing UI.
- **The display width** for pictures in the copied HTML.
- **How WebP conversion is done**, within the sandbox rule.
- **Keeping the main process responsive** while the .docx is built (a utility process or worker thread if needed).

## Future (not in this work)

- **Payload CMS file:**
  - the original and the translation side by side;
  - the pictures inside the file, so the CMS uploads them and attaches them to the article;
  - the original is only a preview, unconnected to the published article, and is deleted after a set time so the CMS database doesn't grow.
  - It becomes another output of the export model and another button in this footer, once the owner has extended the CMS.
- **Paste import:** a button next to «Last inn artikkel» that opens a box where any article text can be pasted, with its formatting, links and pictures.
- **Paywall:** an extraction test on paywalled pages, plus an in-app login.
