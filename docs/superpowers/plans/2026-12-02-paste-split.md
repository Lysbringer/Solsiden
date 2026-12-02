# English clipboard paste into aligned rows: Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan in the current checkout. Steps use checkbox syntax for tracking.

**Goal:** Paste several paragraphs into an English editor box and get aligned rows that can be translated individually, with one article-level undo.

**Architecture:** The clipboard parser uses the editor's TipTap mark rules and recognizes headings and structural boundaries in HTML. The shared split function replaces the current selection and inserts blocks and their paragraph projections together. The renderer keeps a pre-paste snapshot and remounts the affected English editors to clear local undo history.

**Tech Stack:** Electron 39, Vite, React 19, TypeScript, TipTap 3.34, `node:test` and headless Playwright Chromium.

**Spec:** `docs/superpowers/specs/2026-12-02-paste-split-design.md`.

## Global Constraints

- Work in this checkout. Leave the approved spec untouched. Do not commit, push, amend or tag.
- Run `npm.cmd run build` and all top-level CJS tests except `tests/electron.cjs`. Keep Electron closed during this task.
- Store typed spans and ordinary blocks in the existing schema. Keep the paragraph projection synchronized. The renderer displays only content produced from those spans.
- Conserve selected text boundaries, untouched rows, both languages, titles and saved state. An explicit save remains the only write.
- Keep the existing paste path for single paragraphs, the Norwegian column and descendants of fact boxes.
- Use Norwegian Bokmål for the footer and attach help text to the new control.

## Review Focus

1. A selection crosses formatted text. Replace the selection, retain the prefix in the current row and put the formatted suffix after the last pasted paragraph. Covered in Tasks 1 and 2.
2. The only other row in a fresh article is an empty pair. Reuse its ID, honor the pasted heading kind and treat the virtual default title as a placeholder. Keep an occupied pair in place. Covered in Tasks 1 and 2.
3. A Word spacer or list marker carries invisible or decorative text. Skip empty rows and markers, retain hard breaks, and read HTML lists and table cells in order. Covered in Task 2.
4. Local undo and redo could reintroduce text now in another row. Check the source and destination histories, exact article restoration, and invalidation on edits or an article switch. Covered in Task 2.
5. An entire document creates roughly 300 editors for 150 paragraphs. Check when the last editor is ready and verify that typing and undo work after the paste. Covered in Task 3.

---

### Task 1: Build the split as a single project change

**Files**

- Modify `src/shared/rich-text.ts`
- Add `tests/paste-split.cjs`

**Interfaces**

```ts
type PastedParagraph = { kind: 'paragraph' | 'subheading'; text: Inline[] };
type SplitPaste = { before: Inline[]; paragraphs: PastedParagraph[]; after: Inline[] };
type PasteCaret = { id: string; offset: number };
function plainPasteParagraphs(text: string): PastedParagraph[];
function splitPaste(project: Project, id: string, paste: SplitPaste):
 { project: Project; caret: PasteCaret; resetIds: string[] } | undefined;
```

- [x] **Step 1. Add Node tests** for LF/CRLF/CR, blank lines (including NBSP), a last line ending, and unformatted lines with indentation. Test a split into a lead with marked prefix and suffix, keeping its Norwegian text, projecting the new rows in order and checking the new caret offset.
- [x] **Step 2. Add title and exclusion cases.** Check a virtual fresh title, reuse of the empty body ID even when the first new block is a heading, retention of a body row with Norwegian text, legacy projection, and declining a single paragraph or a fact box descendant.
- [x] **Step 3. Run the tests.** Run `node --test tests/paste-split.cjs`. Expect missing functions before implementation.
- [x] **Step 4. Implement the helpers.** Group plain-text lines at blank lines when present. A lone final line ending terminates the last line. Update the source with the same text and title rules as `editBlock`. Insert the remaining rows immediately below it and synchronize the corresponding projections. Return the touched existing IDs and the caret offset before the old suffix.
- [x] **Step 5. Compile and run the shared tests.** Run `npx.cmd tsc -p tsconfig.electron.json`, then `node --test tests/paste-split.cjs tests/rich-text.cjs`. Expect all tests to pass.

### Task 2: Route real clipboard pastes and wire article-level undo

**Files**

- Add `src/renderer/editor-paste.ts`
- Modify `src/renderer/ArticleEditor.tsx`, `src/renderer/main.tsx`, `src/shared/project.ts`
- Modify `src/renderer/style.css`, `src/renderer/help/help-texts.ts`
- Declare the existing `@tiptap/pm` package as a direct dependency in `package.json` and `package-lock.json`
- Extend `tests/editor-ui.cjs`

**Interfaces**

- `splitPasteProps(apply: (paste: SplitPaste) => boolean)` supplies the ProseMirror clipboard props for eligible English boxes.
- `ArticleEditor` receives `onSplitPaste(id, paste): boolean`, the history keys for affected rows and the optional caret destination.
- `EditorSession.edit(project, dirty = true)` moves the revision forward even when undo restores a previously clean article.

- [x] **Step 1. Add real-clipboard scenarios.** In `tests/editor-ui.cjs`, grant clipboard permissions and use `ClipboardItem` and keyboard paste. Cover Word Title and h2, Word bullet spans and NBSP-only rows, browser headings and inline marks, nested list items, direct table cell text and cell paragraphs, a middle selection with a suffix, and Ctrl+Shift+V with rich clipboard data present. Cover regular paste in English, Norwegian and fact box fields.
- [x] **Step 2. Add undo and UI assertions.** Check the status count and help text, `Angre`, isolation from Ctrl+Z and Ctrl+Shift+Z, deletion of a pasted subheading, and dismissal on a subsequent edit, article switch or new article. Verify the exact saved-article snapshot by manually saving after undo in the mocked UI.
- [x] **Step 3. Run the clipboard tests.** Run `node --test --test-name-pattern='clipboard' tests/editor-ui.cjs`. Expect split assertions to fail until the feature is wired.
- [x] **Step 4. Classify the clipboard data.** Use ProseMirror's clipboard mode for plain paste. Parse rich HTML in an inert template using the existing TipTap mark rules plus clipboard-only block types. Inline stylesheet declarations that supply supported formatting. Remove pictures and Word list marker spans. Keep real hard breaks and skip empty text blocks. Return false for single or empty paragraphs so TipTap handles them as before.
- [x] **Step 5. Apply one split and reset the touched views.** Use the document selection to extract both sides of the paste in typed spans. Route top-level English pastes through `change`. Remount just the affected existing English editors and focus the last pasted row before the suffix. Close the row's DeepL panel if its source was split.
- [x] **Step 6. Restore the article from the footer.** Use the previous project and dirty state, associate undo with the session generation and revision, and reset the same editor histories when restoring. Keep undo through an ordinary save of the same article. After such a save, restoring the prior content is an unsaved change. Wire the exact footer message, `Angre`, help mode and subheading deletion. Use the existing light and dark button styles.
- [x] **Step 7. Re-run the clipboard tests.** Run `npx.cmd tsc --noEmit`, then `node --test --test-name-pattern='clipboard' tests/editor-ui.cjs`. Expect the split and unchanged paste scenarios to pass.

### Task 3: Check a full document and verify the working tree

**Files**

- Extend `tests/editor-ui.cjs`
- Review the plan and the resulting diff

- [x] **Step 1. Paste 150 paragraphs in headless Chromium.** Verify the last editor is ready and focused, check the paragraph count, and verify that the editor accepts input after the paste.
- [x] **Step 2. Build.** Run `npm.cmd run build`. Expect a successful type check, renderer build and Electron compilation.
- [x] **Step 3. Run every non-Electron test file.** Run `node --test (Get-ChildItem tests\*.cjs | Where-Object Name -ne 'electron.cjs' | ForEach-Object FullName)`. Expect zero failures.
- [x] **Step 4. Review the diff against the spec.** Check row ordering, one-edit updates, unchanged paste paths, undo history, manual saving and the recorded runtime for 150 rows. Report any implementation decisions or deviations and leave the working tree ready for the owner's manual test.

## Verification

- The production build completed successfully.
- All 134 non-Electron tests passed. The 150-paragraph headless paste populated both columns and focused the last English row in 822 ms.
- Manual testing in Solside Developer Edition belongs to the owner.
