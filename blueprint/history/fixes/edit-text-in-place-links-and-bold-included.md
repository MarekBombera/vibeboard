# Fix: Edit text in place, links and bold included

**Type:** Fix
**Status:** verified
**Branch:** fix/rich-text-edit

## The problem

Edit mode can change only an element that holds one plain text node (found by Bombic on 2026-12-11 on the vibeboard.ai landing page's FAQ answer, which holds `<code>`, `<strong>` and a link).

- Almost every real sentence holds a link, a bold phrase, a `<code>` chip or a `<br>`. The frame reports it as `textState: 'mixed'` (`src/webview/frame/editTarget.ts` `textOf`), and the Inspector swaps Text for **Typography** with `MIXED_HINT` (`src/webview/editInspector.ts:161`, chosen at `:282`, rendered at `:542-548`).
- A `<p>` or `<li>` that holds only `<a>Docs</a>` is `'elements'`, a container with no text section at all.
- The user can edit the words inside `<strong>` or `<a>`, but not the sentence around them. A one-word fix costs a round trip to the Agent.
- Text is edited only in an Inspector box. Claude Design, Figma, Notion and every CMS edit text where it sits: double-click, type, click away.

The save side refuses the same thing: `editText` (`src/disk/artboardEdit.ts:232`) and `keepsStructure` (`:195`) accept only an element with one text node.

**Bombic, 2026-12-11:** fix it; it should work like Claude Design, plain text included (double-click any text to type in place).

## The fix

Double-click text in Edit mode and type in the frame. A sentence with inline elements is edited as a whole. The inline tags stay byte for byte; only the text between and inside them is written.

### Words used below

- **Inline tags** (`INLINE_EDIT_TAGS`, new in `src/disk/layout.ts`, shared by frame and host), HTML namespace only (an SVG `<a>` is not one): `a abbr b br cite code em i kbd mark q s small span strong sub sup time u var`.
- **Inline element**: an element with an inline tag whose children are text nodes and inline elements only (recursive), with no comment anywhere inside, and an end tag in the source unless it is `br`.
  - In the frame, an element without a `data-cd-src` number (a script made it) is not an inline element.
  - The disk has no such element, so a script-made one shows up there as a mismatch in the "same start" check.
- **Runs**: an element's content as a tree of text and numbered inline elements: `type TextRun = string | { n: number; runs: TextRun[] }`.
  - `n` is the inline element's `data-cd-src` number; `br` is `{ n, runs: [] }`.
  - Adjacent strings are merged, and an empty string is dropped.
  - Depth: the target's own children are depth 1, so a `<code>` inside an `<a>` inside the target is depth 2.
- **Inline-editable element** (new `textState: 'inline'`) meets all of these:
  - every child is a text node or an inline element;
  - at least one text node anywhere inside holds a character other than ASCII whitespace;
  - it has a number, and no number in it is shared;
  - its total text is at most `MAX_EDIT_TEXT_CHARS`;
  - its depth is at most `MAX_INLINE_DEPTH` (8; depth 9 is the first refused);
  - it holds at most `MAX_INLINE_ELEMENTS` (256) inline elements.

  It is checked before `'mixed'` and `'elements'`, so `<li><a>Docs</a></li>` becomes inline-editable too. Everything else keeps today's state and hint.
- **Gap**: inside the target or a kept inline element, the source range between two kept children. It runs from the previous kept child's `endOffset` (or the parent's start-tag end) to the next kept child's start-tag start (or the parent's end-tag start, or `endOffset` when the end tag is implied). It holds text nodes and removed elements' whole ranges. An empty gap is a zero-length range at that point.
- **Removed**: a numbered element of the source that is missing from `runs`, plus every element inside it.

### One pure rules module (`src/disk/editValues.ts`, node-free)

Frame, chrome and host share these functions (rule 05, no twins):

- **`checkTextRuns(value)`** narrows `unknown` to `TextRun[]`. It refuses a bad shape, `n` that is not a safe non-negative integer, depth over 8, more than 256 elements, more than `MAX_EDIT_TEXT_CHARS` of text in total, a lone surrogate, or a refused control character (`hasRefusedControl`: tab allowed; a newline is kept).
  - `checkedEdit` uses it on the host.
  - The zod schemas in `frameMessageSchema.ts` and `chromeMessageSchema.ts` refine through it, never by a copy of the rules.
- **`typedGapText({ live, typed })`**: when `live` (the gap's text as editing began) holds no U+00A0, every U+00A0 in `typed` becomes a plain space. Otherwise `typed` is unchanged.
  - Chromium types U+00A0 for a space at a text edge.
  - Mark it `ponytail:` (a deliberately typed no-break space in such a gap is lost; upgrade: a per-character diff).
- **`runsText(runs)`**: the text of a run tree, for the length cap and for "held text" (any character other than ASCII whitespace, or a kept `br`).

**Implementation decisions (2026-12-11, `/implement`; code wins over this spec's wording):**

- The rules live in a new `src/disk/textRuns.ts`, not `editValues.ts`, which pulls in more than the frame runtime's size budget allows. `editValues.ts` imports from it.
- The run field is `src`, not `n` (lint: identifier length): `{ src: number; runs: TextRun[] }`.
- `typedGapText` became `typedRuns({ live, typed })`, applied to the whole sentence, not per gap: when the live text held no U+00A0, every typed one becomes a space. Same `ponytail:` limit, one rule in the frame DOM and on the host.
- The inline edit core is `editInline` in a new `src/disk/artboardEditInline.ts` (with `encodeText`), dispatched from `editArtboardHtml`. Its tests are `artboardEditInline.test.ts`; the rules' tests are `textRuns.test.ts`; the frame reader's are `src/webview/frame/inlineEdit.test.ts`.
- Inline content inside a `button`, `summary`, `option`, `select`, `label`, `textarea` or `input` reports `'mixed'`, not `'inline'`: it is never typed in place, so **Edit text** would do nothing.
- **Edit text** puts the caret at the end, not a select-all (F-502, Bombic 2026-12-11): typing over a selected link deleted the link.
- One rule decides `'inline'` and whether editing may start (`inPlaceRuns` in `editTarget.ts`): it adds `checkTextRuns`, the page and the design's own editable fields (F-504, F-511), so **Edit text** never shows where it would do nothing. A commit whose runs fail `checkTextRuns` (a paste past the cap) puts the text back, as Esc does.
- Chrome → frame messages and the `blur` / `focusout` commits act only on trusted events (F-501). Every click inside the element being typed is `preventDefault`ed, so no link around it navigates (F-503).
- A container of only inline elements with text (a flex row of `<span>`s) is `'inline'` by the rule above, like `<li><a>Docs</a></li>`; the Edit mode browser test now expects its Text section.

### 1. Disk core (`src/disk/artboardEdit.ts`)

There is a new edit variant, `{ field: 'inline', runs, liveRuns }`. Every in-place commit, plain or inline, uses it. The Inspector Content box keeps the shipped `field: 'text'`. `checkedEdit` checks both run trees with `checkTextRuns`, and a new `editInline` applies the change:

1. **Source runs.** Read the target's runs from the parse5 tree, with numbers from `numberedElements`.
   - The target must be inline-editable by the rules above (a plain text node counts too: runs `[text]`), in the HTML namespace, and not a raw-text element.
   - Every inline element inside it must have its end tag in the source.
   - Otherwise refuse `not-inline-text`.
2. **Same start.** `liveRuns` (what the frame showed when editing began) must equal the source runs, text compared as parse5 decodes it. Otherwise refuse `text-changed`, as `liveText` guards today.
3. **Same skeleton.** Each `n` in `runs` must be an inline element of the source, appear once, keep its source parent, and keep its source order.
   - A kept child of a removed element is refused `not-inline-text`.
   - A kept element that held text in `liveRuns` and holds none in `runs` counts as removed, so deleting all of a link's text deletes the link.
   - An element that held no text in the source (an icon `<span></span>`) stays.
4. **Write each changed gap verbatim.**
   - A gap is changed when its new text (after `typedGapText`) differs from its source text, or when it held a removed element.
   - A changed gap's whole range is replaced with the new text, run through `encodeText`. There is no trimming and no edge-whitespace rule: the DOM text already holds the source's indentation, so an unchanged part is written back as the same characters. A space added or deleted at a tag boundary is saved exactly.
   - An unchanged gap keeps every byte, entities included.
   - When the changed range held a CRLF, each `\n` is written as `\r\n`.
   - **`<pre>` / `<listing>`:** when the target's first gap starts at the start tag and its source begins with the newline HTML drops, that newline stays. The gap's range starts after it, which is the same rule `spliceText` keeps.
   - **Entities:** a changed gap is written as `encodeText` writes it: `&amp; &lt; &gt; &nbsp;` stay entities, and every other character is literal (`&rsquo;` becomes `’`). It renders the same. Note it in the `ponytail:` comment.
   - Apply the splices from the end of the file backwards.
5. **Re-parse check** (replaces the positional rule for this path):
   - Re-parse the result.
   - The new numbered entries must equal the old ones minus the removed ones, in order.
   - Each kept entry's offset must be its old offset plus the total length change of the splices that end at or before it. Entries before the target are unchanged, and entries after the target's end shift by the whole change.
   - The target's re-parsed runs must equal `runs` with the removed elements dropped and `typedGapText` applied.
   - Otherwise refuse `not-inline-text`; nothing is written.
6. **Result:** `{ ok: true, html, removed }`, where `removed` counts the dropped numbered elements, descendants included. The target's number never changes, because removed elements come after it.

**New refusal** `not-inline-text` in `EditRefusal`. Its copy in `src/disk/errors.ts`: "This text can't be edited here. Ask the Agent to change it." Neither the skill nor an Agent-visible error changes: the panel shows the copy.

Plain elements edited in the Content box keep the shipped `field: 'text'` path unchanged.

### 2. Frame runtime (`src/webview/frame/`)

- **`editTarget.ts`:** `textOf` returns `'inline'` for an inline-editable element. Both `'plain'` and `'inline'` read only through `childNodes` and `getAttribute`. `cd:pick` carries no runs.
- **New `inlineEdit.ts`**, installed from `commentPicking.ts` and active in Edit mode only. It reuses picking's one message listener for `cd:edit-text`, so the runtime guard's `event.source !== host` count stays. It owns the one element being typed in and exposes `editing(): Element | undefined`.
- **Which element.** On a double-click, start from the element hit, then walk up while the element is an inline element and its parent is inline-editable. The topmost element reached is the one edited.
  - Double-clicking "install guide" therefore edits the whole FAQ sentence, not just the `<a>`.
  - The first click of the double-click has already picked; the start re-picks the chosen element.
- **When editing may start.** The chosen element must be `'plain'` or `'inline'`, with a number that is not shared. It must not be, or sit inside, a `button`, `summary`, `option`, `select`, `label`, `textarea` or `input`. It must not already be editable (`isContentEditable`), which keeps the design's own editable fields untouched. Otherwise the double-click only picks, as today.
- **Start**, on that double-click or on `cd:edit-text { sourceNumber }` from the chrome:
  - snapshot the runs and a clone of the children;
  - set `contenteditable="plaintext-only"` on the panel's copy and focus it;
  - put the caret at the double-click point (`caretRangeFromPoint`), or the caret at the end of the text when the start came from `cd:edit-text`.
  - `plaintext-only` is the platform feature that covers two requirements: paste and drop insert plain text only, and Cmd/Ctrl+B / I / U make no markup.
- **While typing:**
  - `blockWhilePicking` lets through pointer and key events whose target is inside the editing element. It neither re-picks nor re-posts on clicks inside it.
  - `dragMove.ts` ignores presses while `editing()` is set, so a drag selects text instead of moving the element.
  - A window capture listener calls `stopImmediatePropagation` (not `preventDefault`) on key, pointer, mouse, click and input events inside the editing element, so the design's own handlers stay silent while the edit still happens. A click with Cmd/Ctrl/Shift held is also `preventDefault`ed, so a link never navigates.
  - Keys already stay in the frame (`isEditableOrigin` sees `isContentEditable`): Backspace deletes characters, not the element, and Cmd/Ctrl+Z is the field's own undo.
  - The pick's rect is re-posted as the text grows (`repostRects`).
  - Chromium's caret rule at the end of a link (typing continues inside it) is accepted.
- **Keys:**
  - Enter commits.
  - Shift+Enter does nothing, because a line break would be new markup.
  - Esc restores the snapshot clone and ends without saving.
  - While `event.isComposing` (an IME), Enter and Esc go to the IME.
- **What ends editing:**
  - **Commits:** a press outside the element (then it picks as usual), focus leaving the frame, `cd:mode`, any chrome pick message (`cd:pick-parent`, `cd:pick-child`, `cd:pick-first`, `cd:pick-source`), and `cd:edit-text` for another element.
  - **Discards:** a frame reload (an Agent write), because the document is gone. `docs/edit-mode.md` says so.
- **Commit:**
  1. Read the element's runs.
  2. Flatten every child element without a number (Chromium's own `<br>`, or a style `<span>` it makes when joining) to its text in both the runs and the DOM. A `br` flattens to a space.
  3. Apply `typedGapText` per gap against the snapshot, in the runs and in the DOM text, so the panel's copy holds exactly what the file will hold.
  4. Remove `contenteditable`.
  5. If the runs equal the snapshot, post nothing. Otherwise send `cd:text-commit { sourceNumber, runs, liveRuns }` through `sendTrusted` (the key port), never `postToChrome`.
  6. Then `refreshCurrent()` and re-post the pick, so the chrome's `pick.edit` (and a later Content box draft's `liveText`) is current.
- **Known limits, marked `ponytail:`:**
  - Esc's clone drops listeners that the design's script bound to the children.
  - Text a design script writes into the element during editing is saved as if typed.
  - Focus leaving the frame (Alt-Tab) commits, as the Content box's blur does.
- **Where the attribute lives:** `contenteditable` is set and removed only on the panel's copy, like `data-cd-src`. It never reaches disk, `read_artboard` or the export. The runtime-guard test's allowlist of writes gains it, and its `.postMessage(` and `postToChrome` counts are updated.
- **Size budget:** re-baseline `RUNTIME_SIZE_BUDGET` in `runtime.test.ts` with a dated note, as 13n2 did.

### 3. Messages

- **Frame to chrome:** `cd:text-commit { sourceNumber, runs, liveRuns }`, validated in `frameMessageSchema.ts` through `checkTextRuns`.
  - It is port-only: `isPortOnlyMessage` (`src/webview/elementDelete.ts`) gains it, so `hostBridge.svelte.ts` drops a window-posted copy.
  - The chrome takes it from the port of the frame that sent it, even if the mode or the pick has changed since.
- **Chrome to frame:** `cd:edit-text { sourceNumber }`.
- **`cd:pick`:** `textState` gains `'inline'`. No other field changes.
- **Chrome to host:** `artboard:edit` gains `field: 'inline', runs, liveRuns`:
  - `src/host/chromeMessageSchema.ts`, refining through `checkTextRuns`;
  - `toArtboardEdit` in `src/host/chromeMessages.ts` copies both trees.
- **Host to chrome:** `artboard:edited` gains optional `removed` (a non-negative integer):
  - `src/disk/artboardEditFs.ts` and `src/host/panelEdit.ts` carry it like `movedTo`;
  - `hostMessageGuard.ts` accepts it.

### 4. Chrome (`src/webview/`)

- **`editInspector.ts`:**
  - `'inline'` maps to the Text section. Its Content row is a button, **Edit text**, which sends `cd:edit-text` and moves focus into the frame. This is the keyboard path; double-click is the pointer path.
  - `'plain'` keeps its Content box.
  - `'mixed'` keeps Typography. `MIXED_HINT` becomes "To change these words, ask the Agent."
- **`editState.svelte.ts` / `editRequests.ts`:**
  - `cd:text-commit` enqueues one save through the shipped queue: one in flight, and refusal copy as today.
  - Its key is `{ frameId, sourceNumber, documentVersion }`, taken when the commit arrives. A commit waiting behind a save that reloads the frame is therefore dropped by `isSendableEdit` with the shipped "Not saved: the frame changed" copy (`ponytail:`).
  - One save is one Undo step for the whole sentence.
- **After the answer:**
  - `removed` 0 or absent: no reload, as a text save today.
  - `removed` > 0: later numbers shifted, so reload the frame and clear that frame's pick (`#clearFramePick`, as a move does).
  - If the pick was still the edited target (or there was none), set `#pendingRepick` to the target's number. `answerEdit` carries `removed` out in a new `textDone` field, beside `moveDone`, so the user's newer pick is never taken away.
- **Refused:** the shipped refusal path reloads the frame from the latest adopted HTML, which throws away the typed text. The request error shows the refusal copy.

### 5. Docs

- `docs/edit-mode.md`:
  - New "Editing text" paragraph: double-click or **Edit text**; Enter or clicking away saves; Esc cancels; links and bold stay; emptying one removes it; paste is plain text; an Agent write while you type discards the typing.
  - The Esc line at the top: while typing, Esc cancels the typing first.
  - Rewrite `:13` and "What is not editable" (`:50`): a comment, a block element, an SVG or a script-made element inside still gets the hint.
- `README.md` Edit mode section: one line.
- `blueprint/context/system-map.md`:
  - "Edit mode and selection (9d)", "Edit fields + save (9e)" and the Message contract gain `cd:edit-text`, `cd:text-commit` (port-only), `'inline'`, `field: 'inline'` and `removed`;
  - a Last-verified note;
  - then the architecture review per `docs/architecture/README.md`.
- `CHANGELOG.md` `[Unreleased]`.
- No MCP tool, skill, CSP or disk-schema change.

**Must not break:**
- the plain Content box and its saves, and style saves;
- delete, move and drag;
- Undo / Redo, and comment staleness;
- the picking keys (↑ ↓ ← → Backspace Alt+arrows) while not typing;
- Pristine: no `contenteditable` or `data-cd-src` on disk or in the export;
- a design's own `contenteditable` fields (`isEditableOrigin` unchanged; such elements never start in-place editing).

**Out of scope:** making new bold, links or line breaks; editing across two block elements; editing in Comment or Interact mode.

## Build steps

1. [x] **Rules module and disk core.**
   - **Done when** `editValues.test.ts` covers `checkTextRuns` (depth 8 passes, 9 fails; 256 elements pass, 257 fail; length cap; control characters; lone surrogate) and `typedGapText`.
   - **And** `artboardEdit.test.ts` proves, on the FAQ sentence from the issue (with `<code>`, `<strong>` and `<a href>` around):
     - a text change between inline tags writes only that gap; every tag and attribute is byte-identical;
     - a text change inside `<a>` lands in the `<a>`;
     - deleting the space before `<code>`, and adding one before `<a>`, are saved exactly;
     - emptying `<strong>` removes its whole range, with `removed: 1`; emptying `<a><code>x</code></a>` gives `removed: 2`;
     - an untouched gap with `&rsquo;` keeps the entity; a changed one writes `’`;
     - a typed U+00A0 is written as a space; a gap whose source held `&nbsp;` keeps it;
     - a CRLF file keeps CRLF in a changed gap;
     - `<pre>\nfoo <b>x</b></pre>`: editing "foo" keeps the dropped newline;
     - a plain `<p>Hi</p>` edits through `field: 'inline'`;
     - nested inline (`<a><code>x</code></a>`) edits at both levels;
     - refused `not-inline-text`: a comment child, a `<div>` child, an `<svg>` child, an inline child with an implied end tag, a reordered or re-parented number, a kept child of a removed parent;
     - refused `text-changed`: `liveRuns` that differ from the source.
2. [x] **Messages, frame reading, Inspector.**
   - **Done when:**
     - `frameMessageSchema.test.ts`, `chromeMessageSchema.test.ts` and `hostMessageGuard.test.ts` accept the new shapes, and reject an extra key, depth 9 and 257 elements;
     - a pure `editTarget.test.ts` (happy-dom) gives `'inline'` for the FAQ paragraph and `<li><a>Docs</a></li>`, and `'mixed'` with a comment, a `<div>` or an unnumbered element inside;
     - a pure test of the commit reader flattens an unnumbered `<br>` and `<span>`;
     - `isPortOnlyMessage` drops a window-posted `cd:text-commit`;
     - `editInspector` maps `'inline'` to Text with **Edit text**;
     - `tsc`, `svelte-check` and the Svelte autofixer are clean.
3. [x] **In-place editing in the frame and the chrome's save.**
   - **Done when** a first browser test passes: double-click the FAQ paragraph, replace "so for now you install it from" with "for now, install it from", press Enter, and the saved file differs only in those words.
   - **And** the runtime-size and runtime-guard tests pass.
4. [x] **Browser tests** (`tests/browser/`, rule 09).
   - **Done when** tests cover:
     - a double-click on the link's words edits the whole sentence, and typing inside the link saves into `<a>`;
     - edit, commit, then edit the same sentence again and commit: both save;
     - emptying `<strong>` saves, reloads and keeps the paragraph picked; Undo brings it back;
     - pasting HTML inserts plain text;
     - Esc restores the sentence and saves nothing;
     - Backspace while typing never deletes the element;
     - a drag inside the text selects and never moves the element;
     - **Edit text** from the Inspector starts editing with the keyboard;
     - a double-click on a `<button>`'s text only picks;
     - a paragraph with a `<div>`, a comment or a script-made element shows the hint.
   - The full `pnpm test:browser` is green once at the end.
5. [x] **Docs and map.**
   - **Done when** `pnpm verify` is green, including the architecture gate after a real diagram review.
6. [x] **Independent review fixes** (F-501 to F-511, `blueprint/context/findings.md`).
   - **Done when** each finding is repaired with its check: forged `cd:edit-text` and `blur` start and save nothing, a click in a link card never navigates, Edit text appends at the end (browser); a commit past the cap is put back, the page and a design's editable field are `'mixed'`, a flattened tag with unchanged text is removed, and the inline save path and `textDone` are unit tested; the map's `cd:pick` row and 9d bullet name `'inline'`; `pnpm verify` and `pnpm test:browser` are green.

## Verify

- `pnpm verify` and `pnpm test:browser`.
- F5 (Bombic): on the vibeboard.ai landing page:
  - double-click the FAQ answer, change a few words and click away; `git diff` shows only those words;
  - edit inside the "install guide" link;
  - empty the bold, then Undo;
  - paste from a web page;
  - try a Japanese IME if one is at hand.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":23464,"specSha256":"c9d65d8d85a6da7423778ef54497893ffa0263420b40346031943f5b2e5c5f0e","branch":"refs/heads/fix/rich-text-edit","head":"277f589d653e479fdfb6eec0b09a1e622a2842d0","baseRef":"refs/heads/main","baseCommit":"28e506bc088c4818a08f5e104e1b82e934a35b40","sourceTree":"7141a1f621449e25e5b306eb5ad968655db92d4b","landing":"local-merge"} -->

## Findings

### rich-text-edit/F-501 [P1] closed - A design script can forge `cd:edit-text` and `blur`, and the commit then writes over the trusted key port

**File:** src/webview/frame/commentPicking.ts (the `message` listener checks only `event.source !== host`); src/webview/frame/inlineEdit.ts (the `blur` and `focusout` commit listeners)
**Found:** 2026-12-11 by /audit (scope: current; lens: security) (found by: automated security-guidance review on commit 8a82bd9; breaker listed the untrusted `blur` / `focusout` early commit as an unverified risk)
**Why it matters:** A synthetic `MessageEvent` may carry any `source`, so in Edit mode a design script can dispatch `cd:edit-text {sourceNumber}`, rewrite that element's text, then dispatch an untrusted `blur`. `commit` sends `cd:text-commit` through `sendTrusted`, and the chrome saves it to the artboard file. That defeats the port-only boundary meant to keep design scripts from triggering writes. `stageZoom.ts` already requires `isTrusted` for this reason (F-471).
**Suggested fix:** Return unless `event.isTrusted` in the picking `message` listener (real chrome posts are trusted), and in the `blur` and `focusout` commit listeners. Add a test that a forged `cd:edit-text` starts nothing.
**Resolution:** 2026-12-11: fixed. The picking `message` listener and the `blur` / `focusout` commits require `isTrusted`. Browser test "a design script's forged Edit text and blur start nothing and save nothing" (fails with the message check reverted). Re-reviewed 2026-12-11 (independent, fresh subagent): closed. Start needs a trusted dblclick (`blockWhilePicking` returns on `!isTrusted`) or a trusted chrome message (`commentPicking.ts:643`); `onKey`, `pointerdown`, `focusout` and `blur` all require `isTrusted`; the commit travels the key port only. Residual, already a `ponytail:` in `inlineEdit.ts`: once a person has started typing, a design script can still rewrite that one element's text or call `.blur()` (a trusted event) and have it saved as typed; the write is limited to that element's text runs.

### rich-text-edit/F-502 [P2] closed - Edit text selects everything, so typing over it removes every link, bold or code in the sentence

**File:** src/webview/frame/inlineEdit.ts:195
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** On `cd:edit-text` the whole element is selected. In Chromium, typing over `<li><a href="/docs">Docs</a></li>` leaves plain `Guides`; the commit saves `<li>Guides</li>` with `removed: 1`, dropping the link and its `href` (checked through `editArtboardHtml`). The browser test presses ArrowRight first, so it never covers this.
**Suggested fix:** Collapse the selection to the end of the element on `cd:edit-text` instead of selecting all. Add a browser test that types right after Edit text.
**Resolution:** 2026-12-11: fixed (Bombic chose caret at end). `cd:edit-text` collapses the selection to the end; the Edit text browser test types at once and keeps the link. Re-reviewed: closed. `start` collapses to the end for Edit text (`selectAllChildren` then `collapseToEnd`); the double-click path places the caret at the point.

### rich-text-edit/F-503 [P2] closed - A click inside the text being typed follows an ancestor link

**File:** src/webview/frame/inlineEdit.ts:229
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** While typing, clicks inside the element are only `stopImmediatePropagation`ed, so the default action runs; `preventDefault` is called only for modifier clicks. For an edited `<p>` inside a link card `<a href>`, a plain click navigates (checked in Chromium). An absolute href is blocked by the chrome CSP and the frame shows an error page, losing the typing.
**Suggested fix:** `preventDefault` every click and auxclick inside the editing element (caret placement happens on mousedown).
**Resolution:** 2026-12-11: fixed. Every click and auxclick inside the element being typed is `preventDefault`ed. Browser test "a click inside text typed in a link card never follows the link" (fails with it reverted). Re-reviewed: closed. `click` and `auxclick` inside the element are `preventDefault`ed in the capture listener; Enter is handled by `onKey`.

### rich-text-edit/F-504 [P2] closed - A commit the frame schema rejects is dropped silently, and the frame shows text that was never saved

**File:** src/webview/frame/inlineEdit.ts:155; src/webview/hostBridge.svelte.ts:269
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `canEditInPlace` caps only the starting text. A long paste can push the runs past `MAX_EDIT_TEXT_CHARS`, and source text holding a refused control (`&#13;`) makes `liveRuns` itself fail `checkTextRuns`. Then `frameMessageSchema` rejects `cd:text-commit` and the port handler drops it: no save, no "Not saved" copy, no reload. The next reload loses the typing.
**Suggested fix:** Do not start when `checkTextRuns(live)` fails; in `commit`, check the runs and restore the snapshot (as Esc does) when they fail.
**Resolution:** 2026-12-11: fixed. `inPlaceRuns` requires `checkTextRuns`, so such text neither starts nor shows Edit text; a commit whose runs fail it puts the text back. Unit test "a commit past the text cap is put back, never sent". Re-reviewed: closed. `inPlaceRuns` requires `checkTextRuns`; `commit` restores the snapshot when the runs fail it; frame and host use the same `checkTextRuns`, so the port handler never drops a commit the frame sent.

### rich-text-edit/F-505 [P2] closed - The system map's `cd:pick` row and the 9d Inspector bullet miss `'inline'`

**File:** blueprint/context/system-map.md:1543 (the `cd:pick` row), :865
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The spec's Docs step says the Message contract gains `'inline'`; the normative `cd:pick` row still lists `'plain' | 'mixed' | 'elements' | 'too-long'`, and the 9d Inspector-sections bullet still describes only plain and mixed. The architecture review stamp was recorded over that stale row.
**Suggested fix:** Add `'inline'` to the row and one clause to :865, then redo the architecture review for that section.
**Resolution:** 2026-12-11: fixed. The `cd:pick` row and the 9d bullet name `'inline'`; architecture review redone. Re-reviewed: closed. The `cd:pick` row and the 9d bullet name `'inline'`; the system map's other rows for this change are present (see F-512 for one that still lags).

### rich-text-edit/F-506 [P3] closed - No test covers a removed tag whose text stays the same

**File:** src/disk/artboardEditInline.ts:297
**Found:** 2026-12-11 by /audit (scope: current; lens: tests) (found by: breaker)
**Why it matters:** Mutation probe: removing `&& !hadRemoved.has(index)` keeps all 12 `artboardEditInline.test.ts` tests green. `<p>a<b>x</b>c</p>` with runs `['axc']` would then return as a no-op while the frame shows the tag gone.
**Suggested fix:** Add that case, expecting `<p>axc</p>` and `removed: 1`.
**Resolution:** 2026-12-11: fixed. Test "a tag flattened away with its text unchanged is removed, not a no-op"; the probe mutant now fails it. Re-reviewed: closed. The test "a tag flattened away with its text unchanged is removed, not a no-op" exists and passes; separately, two boundary mutants on `checkTextRuns` (depth `>=`, count `>=`) fail `textRuns.test.ts`.

### rich-text-edit/F-507 [P3] closed - The `handleDrop` comment block now sits above `handleTextCommit`

**File:** src/webview/editState.svelte.ts:228
**Found:** 2026-12-11 by /audit (scope: current; lens: quality) (found by: both)
**Why it matters:** The 13n2 comment and its `ponytail:` ceiling note describe `handleDrop` but now precede the new handlers; `handleDrop` has none.
**Suggested fix:** Move the new handlers and their comments above the 13n2 block.
**Resolution:** 2026-12-11: fixed. The 13n2 comment sits above `handleDrop` again. Re-reviewed: closed. The 13n2 comment and its `ponytail:` sit above `handleDrop` again.

### rich-text-edit/F-508 [P3] closed - Twin constants and a twin "held text" rule across frame and host

**File:** src/disk/artboardEditInline.ts:28; src/webview/frame/inlineEdit.ts:17; src/webview/frame/editTarget.ts:20
**Found:** 2026-12-11 by /audit (scope: current; lens: quality) (found by: literalist)
**Why it matters:** `NO_BREAK_SPACE` is defined three times and `NOT_ASCII_WHITESPACE` twice; the host's `holdsText` and the frame's `NOT_ASCII_WHITESPACE.test(runsText(...))` are the same rule written twice (rule 05; the spec says `runsText` is shared for held text). They can drift, so the frame offers editing the host refuses.
**Suggested fix:** Export `NO_BREAK_SPACE` and `holdsText(runs)` from `textRuns.ts` and delete the copies.
**Resolution:** 2026-12-11: fixed. `NO_BREAK_SPACE`, `NOT_ASCII_WHITESPACE` and `holdsText` are exported once from `textRuns.ts`; the frame's start rule uses `holdsText`. Re-reviewed: closed. `grep` finds one definition each of `NO_BREAK_SPACE` and `NOT_ASCII_WHITESPACE` (`textRuns.ts`); the frame's start rule is `holdsText`.

### rich-text-edit/F-509 [P3] closed - No unit test for the chrome's inline save path

**File:** src/webview/editRequests.ts:185, :289
**Found:** 2026-12-11 by /audit (scope: current; lens: tests) (found by: literalist)
**Why it matters:** `nextSend`'s `field: 'inline'` branch and `textDoneOf` are pure and have a test file, but only the browser spec reaches them; a `removed ?? 0` slip would surface only in the slow browser job.
**Suggested fix:** In `editRequests.test.ts`, assert the inline `artboard:edit` shape and `textDone.removed` for `removed: 1` and for an absent `removed`.
**Resolution:** 2026-12-11: fixed. `editRequests.test.ts`: the inline `artboard:edit` shape and `textDone` with and without `removed`. Re-reviewed: closed. `editRequests.test.ts` passes (inline `artboard:edit` shape; `textDone` with and without `removed`).

### rich-text-edit/F-510 [P3] closed - The spec cites an uncommitted issue file; the overview is stale

**File:** blueprint/context/current-feature.md:10; blueprint/context/current-feature-overview.md
**Found:** 2026-12-11 by /audit (scope: current; lens: quality) (found by: literalist)
**Why it matters:** `docs/issues/ux-issue-rich-text-edit.md` is not in the tree, so later readers cannot open it. The overview still says "not shipped yet" and uses `typedGapText`. The `blur` commit in `inlineEdit.ts` lacks the `ponytail:` marker the spec asks for (Alt-Tab commits).
**Suggested fix:** Quote the issue's facts in the spec or drop the path; refresh the overview; add the `ponytail:` marker.
**Resolution:** 2026-12-11: fixed. The spec quotes the issue's facts instead of the uncommitted path; the overview is refreshed; the `blur` commit carries the `ponytail:` marker. Re-reviewed: closed. The spec quotes the issue's facts; the blur commit carries its `ponytail:` marker.

### rich-text-edit/F-511 [P3] closed - Edit text may show on `body` or inside a design's own `contenteditable` and do nothing

**File:** src/webview/frame/editTarget.ts (`textOf`)
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** `textOf` reports `'inline'` for any element of only inline children with text, but `canEditInPlace` refuses `body` / `html` and `isContentEditable`, so the Inspector would offer a button that does nothing. Not run.
**Suggested fix:** If confirmed, report `'mixed'` there too, as for `NO_IN_PLACE`.
**Resolution:** 2026-12-11: confirmed and fixed. `textOf` reports `'inline'` only through `inPlaceRuns`, which refuses the page and a design's own editable field. Unit tests for both. Re-reviewed: closed. `textOf` reports `'inline'` only through `inPlaceRuns`; unit tests cover the page, a design's own editable field and a button.

### rich-text-edit/F-512 [P3] closed - Three places still list only `cd:key` and `cd:drop` as accepted on the key port

**File:** blueprint/context/system-map.md:1544 (the `cd:ready` row); src/webview/frame/runtime.ts:139; src/webview/hostBridge.svelte.ts:222
**Found:** 2026-12-11 by /audit independent review (scope: current; lenses: all)
**Why it matters:** `cd:text-commit` is port-only too (`isPortOnlyMessage`, `hostBridge.svelte.ts:270`), but the normative `cd:ready` row says only a port-only `cd:key` or a `cd:drop` is accepted on the port, and the two code comments say the same. The `cd:text-commit` row is correct, so the map contradicts itself; a later reader checking what the port may carry gets the wrong answer on a trust boundary.
**Suggested fix:** Add `cd:text-commit` to the row and to both comments (then redo the architecture review stamp for the message-contract section).
**Resolution:** 2026-12-11: fixed and closed (P3, no re-review). The `cd:ready` row, `runtime.ts` and `hostBridge.svelte.ts` name `cd:text-commit`; architecture review recorded; `pnpm verify` green.

## Independent review


**Status:** passed
**Target commit:** e37e46f88e477f8cdf93cfda992f76aeb623f8df
**Base commit:** fa0435d1a081c97188ec1ce02c77d6e3cc9c91ad
**Base ref:** main
**Spec hash:** c9d65d8d85a6da7423778ef54497893ffa0263420b40346031943f5b2e5c5f0e
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-sonnet-5-5
**Requested execution:** automatic
**Requested at:** 2026-12-11T14:19:38Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-sonnet-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-11T14:26:00Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git rev-parse HEAD`, `git merge-base main HEAD`, `shasum -a 256 blueprint/context/current-feature.md`: pass (HEAD, merge base and spec hash equal the request; only `review.md` differed from the target)
- `git diff fa0435d..e37e46f` (full delta read: disk core, frame runtime, chrome, host, schemas, system map, docs, tests): pass
- `pnpm exec vp test` on the `textRuns`, `artboardEditInline`, `inlineEdit`, `editRequests`, `frameMessageSchema`, `chromeMessages` and `elementDelete` test files: pass (7 files, 100 tests)
- Behaviour probe in a scratch copy (`editArtboardHtml` with `field: 'inline'`: implied-end `<li>` targets, a plain element emptied to a space, a bold replaced by a no-break space, a NUL in typed text, a link emptied beside a second paragraph): pass (results as the rules intend; the NUL is refused `invalid-value`)
- Mutation probe 1 (scratch copy): `depth > MAX_INLINE_DEPTH` to `>=` in `checkTextRuns`: killed by `textRuns.test.ts`
- Mutation probe 2 (scratch copy): `elements > MAX_INLINE_ELEMENTS` to `>=`: killed by `textRuns.test.ts`

## Evidence

- Reviewer chosen by Bombic: one reviewer (Sonnet 5.5) in place of the dual Breaker and Literalist review the Audit skill names for a critical diff (the delta touches `src/disk/`, `chromeMessageSchema.ts`, `frameMessageSchema.ts` and the system-map message table).
- The spec's "Implementation decisions" block was read first; the code was judged against it where the two differ (`src` not `n`, `typedRuns`, `textRuns.ts`, caret at the end, trusted-only messages).
- Trust boundary: starting needs a trusted `dblclick` (`blockWhilePicking` returns on `!isTrusted`) or a trusted chrome message (`commentPicking.ts:643`); `onKey`, an outside `pointerdown`, `focusout` and `blur` need `isTrusted`; the commit goes over `sendTrusted` (the key port); the bridge drops a window-origin `cd:text-commit` (`isPortOnlyMessage`, `hostBridge.svelte.ts:288`) and a malformed port message (`parseFrameMessage`). The host re-checks both run trees (`checkedEdit`), then `liveRuns` against the source (`text-changed`), then the skeleton, and re-parses the result before it returns.
- `editInline` read end to end: gaps, removed and emptied elements, `hadRemoved`, the `pre` newline, CRLF, encoding (`&`, `<`, `>`, U+00A0), splice order, the re-parse offset check and the read-back. No input found that writes markup or moves a tag. Implied-end targets work (probe).
- Frame side: `inPlaceRuns` is one rule for `'inline'` and for starting; caps (`MAX_INLINE_DEPTH`, `MAX_INLINE_ELEMENTS`, text length) match across frame, chrome schema and host; `commit` flattens strays, applies the no-break-space rule, and restores the snapshot when `checkTextRuns` fails.
- Chrome side: the queue keys a commit to `documentVersion`, so a commit that waits behind a removing save is dropped with "Not saved" (already a `ponytail:`). No coalescing, so two commits on one element stay in order.
- Performance: `inlineRunsOf` costs up to 257 `querySelectorAll` per call but runs at pick time and on a double-click, not on hover or per keystroke; `onInput` only re-posts rects. The runtime grew by about 10.5k chars (budget re-baselined in `runtime.test.ts`, recorded there).
- Tests: no skipped or focused tests in the delta; the new unit files assert exact output; the browser spec covers forged messages, Backspace and Esc, link cards, paste, the Inspector path and the removal reload.
- Docs and map: README, CHANGELOG, `docs/edit-mode.md` and the system map match the code except the three places in F-512. No MCP tool, prompt, Agent-visible error or sandbox/CSP change, so `skills/vibeboard/SKILL.md` needs no update.
- F-501 to F-511 re-examined against the repaired code and closed; I found no defect added by any repair.

## Findings

- Added: F-512 [P3] open (the `cd:ready` row and two code comments still list only `cd:key` and `cd:drop` as accepted on the key port).
- Closed: F-501, F-502, F-503, F-504, F-505, F-506, F-507, F-508, F-509, F-510, F-511.
- No P0 or P1 is open or fixed.

## Remaining risk

- Not rerun by me: `pnpm verify` and `pnpm test:browser` (the builder's green runs on this exact commit: verify passed, browser 463 passed); no F5 check in Cursor. Chromium's real contenteditable behaviour (joining, cloning or splitting inline elements while deleting) is covered only by those browser tests. A cloned numbered element is flattened to text on commit, which would drop that link on save; not reproduced (in-process Chromium only).
- Already recorded as `ponytail:` and accepted by the spec: after a person starts typing, a design script can still rewrite that one element's text or call `.blur()` (a trusted event) and have it saved; typing that waits behind a removing save is lost; an inline element left unclosed in the source looks editable to the frame, and the host refuses the save after the user typed (copy shown, text lost).
- A side effect of my scratch probe: running `pnpm exec` inside the scratch copy made pnpm relink the worktree's `node_modules` through a symlink (same lockfile, no tracked file changed; focused Vitest still passes afterwards). A `pnpm install` before the next browser run is cheap insurance.

F-512 was closed after this receipt (comments and the `cd:ready` row name `cd:text-commit`). Bombic waived a further independent review of that comments-only change and of the later squash onto current `main`.

## Try it now

Run or do:

F5 (Extension Development Host), open the vibeboard.ai landing page artboard, switch to Edit, double-click the FAQ answer, change a few words, press Enter (or click away).

Expected:

`git diff` on that artboard file shows only those words; the `<code>`, `<strong>` and `<a>` around them are unchanged.

This proves:

In-place typing in Edit mode rewrites only the changed text between existing tags.
