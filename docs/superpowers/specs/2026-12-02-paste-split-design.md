# Pasting into an English box splits the text into rows

Date: 2026-12-02 · Status: draft for owner approval

## Intent

Solside should also work for texts that are not web articles, or that the URL import can't fetch. The owner copies text from **Word documents** or **sections of web pages** and wants it to land in the English column as separate rows, one per paragraph, the way the URL import fills the editor.

Today, pasting several paragraphs into one English box puts everything in that single box, with line breaks where the paragraphs were.

Success means the owner can do «Ny artikkel» → click the English title box → Ctrl+V on a whole Word document, and get the title in the title row and every paragraph in its own row, ready for «Oversett med DeepL».

## Decided by the owner

- Pasting text into an English box splits it automatically into several rows (approach C below, chosen over a separate paste window).
- Sources: Word documents and sections of web pages.
- Pictures don't need to come along: "I would normally not paste a picture in those situations".
- English column only. Norwegian boxes keep today's behaviour.

The rest of the behaviour below was proposed in the conversation and the owner didn't object. Calls added while writing this doc are marked *(my call)*.

## Approaches considered

- **A. Paste window with a preview.** A «Lim inn tekst» button next to «Last inn artikkel» opens a window. The pasted text is split and shown in the newspaper preview, then «Godta artikkelen» replaces the open article. Keeps formatting and lets you check the result before anything changes, but it's the most work and adds a step.
- **B. Plain text box.** Same window, but only plain text: bold, italic, links and subheadings are lost. The smallest build.
- **C. Split on paste in the editor. (Chosen by the owner.)** No button. Pasting several paragraphs into an English box splits them into rows on the spot. It's quick and also works for adding text to an article that's already open. The cost is that normal pasting changes and there's no preview, so it needs an undo (§7).

## Behaviour

1. **When it splits.** A paste (Ctrl+V, right-click → Lim inn, or Ctrl+Shift+V) into an English box splits when it results in two or more non-empty paragraphs. A paste of a single paragraph works exactly as today.
2. **How it splits, like in Word.** The result is what you'd get if the article were one document:
   - text before the cursor, plus the first pasted paragraph, stays in the box;
   - each further paragraph gets a new row directly below, in order;
   - text after the cursor ends up after the last pasted paragraph.

   Selected text is replaced, as with any paste. The row's Norwegian text stays where it is. New rows start with empty Norwegian boxes. No other row is changed, apart from the new-article case in §4.
3. **Row kinds.** The box you paste into keeps its kind (title, lead, subheading, caption or paragraph). New rows are subheading rows when the pasted text was a heading (Word's heading styles, `h1`–`h6` on web pages), otherwise paragraph rows.
4. **The title box.** Pasting into the English title box puts the first paragraph in the title, which also becomes the article's name in the library. The rest goes below. In a new article, where the only other row is completely empty on both sides, that empty row takes the first paragraph instead of being left behind at the bottom.
5. **What comes along.**
   - Bold, italic, underline, code and links (http/https only), as today.
   - Line breaks inside a paragraph (Shift+Enter in Word, `<br>` on web pages) stay inside the row.
   - Empty paragraphs are skipped.
   - Pictures, table layout and list bullets are left out. Each list item or table-cell paragraph becomes its own row. Word's bullet characters (the hidden `mso-list:Ignore` text) are removed *(my call)*.
6. **Plain text** (no formatting on the clipboard, e.g. from Notepad) *(my call)*:
   - if the text has blank lines, they separate the paragraphs and single line breaks stay inside the row;
   - otherwise every line is a paragraph.
7. **Undo.** After a split, the status line at the bottom reads «Teksten ble delt opp i N avsnitt.», where N is the number of rows the pasted text now fills. Next to it is an **«Angre»** button. It puts the whole article back exactly as it was before the paste: every row, both languages and the title. The button stays until the next change, until another article is opened, or until a new article is started.
8. **Deleting subheading rows** *(my call)*. Subheading rows get the same delete button as paragraph rows. Today only paragraph rows can be deleted, and a paste can now create subheading rows.
9. **Unchanged:**
   - Norwegian boxes and rows inside fact boxes paste as today, with no splitting *(my call for fact boxes)*.
   - Enter still makes a line break inside the box.
   - Nothing is saved automatically. The article is only marked as having unsaved changes.
10. **Help mode.** The help texts for the English paragraph and title boxes mention the splitting. The «Angre» button gets its own `data-help` id and text.

## Non-goals

- No paste button, paste window or preview step (approaches A and B).
- No splitting in the Norwegian column.
- No pictures from pasted content.
- No rejoining of lines that a PDF breaks at the end of each printed line.
- No way to change a row's kind afterwards, e.g. paragraph to subheading. No detection of the lead (ingress) in pasted text.
- No change to the URL import.

## Anti-goals (a failure even if it "works")

- Text lost, duplicated or put in the wrong order by a split paste, or by undoing one. That includes Ctrl+Z inside a box bringing back pasted text that now lives in other rows.
- Rows other than the one pasted into being changed, beyond the new-article case in §4.
- A single-paragraph paste behaving differently from today.
- Raw HTML from the clipboard being shown or stored, or links other than http/https kept.
- The article being saved without the owner pressing Lagre.
- The app freezing on a long paste.

## Constraints

- Owner workflow (`AGENTS.md`): tests pass, then the owner tries it in Solside Developer Edition. Every commit and push needs explicit approval.
- Norwegian UI. Every new control has a `data-help` id and a text in `src/renderer/help/help-texts.ts`.
- Security model (`REVIEW.md`): only typed text spans are stored and rendered. The renderer never renders raw HTML.
- Each box is its own TipTap editor with its own undo history (`src/renderer/ArticleEditor.tsx`).
- No new project fields. New rows are ordinary blocks, and `project.paragraphs` stays in step with the rows, as `addBlock` and `editBlock` keep it today.
- Schema 4 articles open unchanged.

## Left to the builder

- How to detect a multi-paragraph paste in TipTap (e.g. `handlePaste`), and how pasted headings are recognised (e.g. letting the editor parse headings, then turning them into rows).
- How to stop Ctrl+Z inside the box from half-undoing a split, e.g. by resetting that box's undo history after the split.
- Where the cursor ends up after a split. Ideally at the end of the pasted text, as in Word.
- A check that a long paste (around 150 paragraphs) stays responsive.
- Tests:
  - unit tests for the split logic;
  - a real-clipboard paste test like the existing one in `tests/editor-ui.cjs`, with Word-like and web-like HTML, plain text, the title box and «Angre».
