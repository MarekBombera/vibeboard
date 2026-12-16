# Feature: Copy text out of a frame

**From build-plan:** feature 15d
**Build attempt:** 1
**Status:** verified
**Branch:** feature/copy-text-out-of-a-frame

## Goal

Marek selects text in a frame, presses Cmd/Ctrl+C, and pastes the exact text elsewhere. Today the
copy key puts nothing on the clipboard (lead: the selection appears in Interact). Click to pick an
element in Edit keeps working.

Notion acceptance check (QoL 6), word for word: "Marek can select text in a frame, copy it with
Cmd/Ctrl+C and paste it elsewhere; click-to-select elements in edit mode still works. Tech picks
which modes allow text selection and explains it."

Mode decision (D5, Tech's call, from `blueprint/reference/0.5.4/build-plan.md`):

- **Interact:** text selection works as on any web page. This is where people copy.
- **Edit:** a click picks and a drag reorders, so no free selection. Text typed in place
  (double-click, or Edit text) can be selected and copied.
- **Comment:** a click targets a comment, so no free selection.

This matches how a browser behaves and adds no new mode. The copy key works in every mode whenever
the frame holds a non-empty selection. Intended: a selection made in Interact stays in the frame
after a switch to Edit or Comment (Edit's blocked presses never clear it), so Cmd/Ctrl+C there copies
that text, as a browser would.

Paste (Step 6, Bombic's call after Step 5, F-583): Cmd/Ctrl+V into a frame's editable field (text
typed in place in Edit, or a design's own input, textarea or contenteditable in any mode) pastes the
clipboard's plain text. The editor's paste never reaches a nested frame and a page cannot read the
clipboard, so the extension reads it and the frame inserts it.

## In scope

- An F5 gate that proves the mechanism before any fix (Step 1).
- The frame runtime copies a non-empty selection on a trusted Cmd/Ctrl+C keydown, in any mode,
  inside the user's key press, with `document.execCommand('copy')`.
- A selection inside a focused `<input>` or `<textarea>` of the design counts as a selection
  (definition in Step 2).
- Paste (Step 6): a trusted Cmd/Ctrl+V in a frame's editable field asks the host for the clipboard
  over the key port; the frame inserts the answer as typed text.
- One line in the user docs (`docs/site/guides/canvas.md`).
- Tests: Vitest on the copy decision, Playwright on the real copy, with a spy as the fails-first
  check.

## Out of scope

- Text selection in Edit outside typing in place, or in Comment.
- Cut. Paste of anything but plain text (images, rich text).
- Right-click Copy. Step 1 records whether it works; making it work is not part of 15d.
- Fields inside a design's shadow root (`document.activeElement` is then the host element). Marked
  with a `ponytail:` in `frameClipboard.ts`.
- A Keyboard Shortcuts sheet row: Cmd/Ctrl+C is the platform copy key, not a panel shortcut, so
  `shortcuts.ts` and `ShortcutSheet.svelte` do not list it.
- The async Clipboard API, a new `allow` attribute or sandbox flag on the frame iframe, a CSP change,
  and any change to saved HTML, MCP, disk or the Agent skill. (Step 6 adds the paste messages and
  the host clipboard read; copy still needs neither.)
- The handoff viewer: it embeds the same runtime, so copy is expected to work there too (a plain
  browser may copy twice, harmlessly). Not tested.

## Build loop

Use the branch above in the worktree `vibeboard-15d`. No checkpoint commits (`checkpointCommits`
disabled); step review is per feature. Iterate with `vp build -c vite.webview.config.ts` plus the one
Playwright spec or test (AGENTS.md "Agent test runs"). Run the full `pnpm test:browser` once at the
end, then `pnpm verify`. Only Bombic runs Cursor F5. Diagnostics for Step 1 are temporary and never
committed.

## Build steps

### Step 1. Gate: where the copy key goes, and whether the frame can copy (F5, Bombic)

Add temporary diagnostics, uncommitted:

- In `src/webview/frame/runtime.ts`, at the top of the listener section, before
  `installStageZoom(host);` (so the `inlineEdit.ts` `SILENCED` listeners, registered later inside
  `installCommentPicking`, cannot hide them):
  - a capture `keydown` listener on `window` that logs `key`, `metaKey`, `ctrlKey`, `isTrusted`,
    `getSelection().toString().length`, `document.hasFocus()` and `performance.now()`. On a trusted
    Cmd/Ctrl+C with a non-empty selection it also calls `document.execCommand('copy')` and logs the
    boolean it returns;
  - a capture `copy` listener on `window` that logs when it fires, with `performance.now()`.
- In the chrome (`src/webview/main.ts`): a capture `copy` listener on `document` that logs when it
  fires, its selection length and `performance.now()`.

Build (`pnpm compile`), then Bombic runs F5 on `fixtures/dev-workspace`. Record the OS and Cursor
version, then:

1. In Interact, drag across a sentence in a frame. Does a selection highlight appear?
2. Press Cmd/Ctrl+C, then paste into an editor tab. Record what pastes (nothing, old clipboard, the
   text), the `execCommand` result, and which `keydown` and `copy` logs fired, in which document and
   in what order.
3. Select some text in the chrome first (a frame title or Inspector text), then select text in a
   frame and press Cmd/Ctrl+C. Record what pastes and whether the chrome's `copy` log fired after the
   frame's.
4. Right-click the frame selection: is there a Copy item, and does it work?
5. In Edit, double-click a paragraph to type in place, select a word in it with Shift+←, press
   Cmd/Ctrl+C, paste. Record the result and the logs.

Record the answers in this spec under a new `Gate results` section (after Notes for the AI). Then
pick:

- **Lead holds:** the selection appears, the frame's `keydown` fires trusted with a non-empty
  selection, `execCommand('copy')` returns `true`, the frame's text pastes in questions 2, 3 and 5,
  and no chrome `copy` overwrites it. Go to Step 2.
- **No selection appears in Interact:** find what blocks it (CSS `user-select` or a listener in the
  chrome or the runtime) and remove it at its owner, then rerun the gate.
- **Copy already works in Interact and in Edit typing without the diagnostic's `execCommand`:** stop
  and report; 15d becomes docs and tests only, with Bombic's yes.
- **Anything else** (the frame's `keydown` never fires for Cmd/Ctrl+C, `execCommand` returns
  `false`, nothing pastes even though it returned `true`, or the editor's copy on the chrome runs
  after the frame's and overwrites it): stop and report for a spec revision. Do not pick a fallback
  here.

**Done when:** the OS and the five answers are in `## Gate results`, the branch picked is named, and
the diagnostics are removed (`git diff` shows none of them).

### Step 2. Copy on the key, in the frame runtime

(Step 6 renamed `copySelection.ts`, `installCopySelection` and `copySelection.test.ts` to
`frameClipboard.ts`, `installFrameClipboard` and `frameClipboard.test.ts`; the names below are
the Step 2 originals.)

In `src/webview/frame/forwardKeys.ts`, export the existing `matchesKey` (no behavior change). It is
the key test the frame already uses, so the copy key reuses it rather than adding a second one.

New module `src/webview/frame/copySelection.ts`, the same install pattern as `middlePan.ts` and
`pinAnchors.ts`:

- `isCopyKey(input: KeyInput & { isTrusted: boolean }): boolean` returns
  `input.isTrusted && !input.isComposing && matchesKey({ kind: 'letter', letter: 'c', shift: false, mod: true }, input)`.
  So Ctrl or Meta down, Shift and Alt up, `key` lowercased is `c`. Repeats count: holding the key
  copies the same text again, which is harmless. The mod = Ctrl or Meta ceiling is already the
  `ponytail:` in `forwardKeys.ts`; no second comment.
- `hasSelection(doc: Document): boolean` is true when either:
  - `doc.getSelection()?.toString()` is non-empty, or
  - `doc.activeElement` is an `HTMLInputElement` or `HTMLTextAreaElement` whose `selectionStart` is
    not `null` and differs from `selectionEnd`. Input types without a selection API (`email`,
    `number`, ...) give `null` and count as no selection. A password field passes this check, and
    Chromium's copy then copies nothing from it.
  - A `ponytail:` comment: a field inside a design's shadow root is not seen (`activeElement` is the
    host). Upgrade path: walk `shadowRoot.activeElement`.
- `installCopySelection(): void` adds one capture `keydown` listener on `window`. When
  `isCopyKey(event)` and `hasSelection(document)` are both true, it calls
  `document.execCommand('copy')`, looked up on `document` at call time. Nothing is captured at
  install, so the Step 3 spy sees the call. It never calls `preventDefault` or `stopPropagation`, so
  the design and any native copy path still see the key.
- No `</` anywhere in comments or strings (`runtime.test.ts` rejects it in the runtime bundle).

In `runtime.ts`, call `installCopySelection();` on the line right after `installStageZoom(host);`,
with a comment naming the reason. Typing in place (`inlineEdit.ts` `SILENCED`, installed inside
`installCommentPicking`) calls `stopImmediatePropagation` on every keydown inside the element being
typed in, so a listener added after it never sees Cmd/Ctrl+C there. `blockWhilePicking` is not the
reason: it passes every key outside `BLOCKED_KEYS`.

In `runtime.test.ts`, add the marker `'installCopySelection()'` to the call-order array between
`'window.addEventListener("wheel"'` and `'installMiddlePan(host'`, and update the "Call order:"
comment to match.

New `src/webview/frame/copySelection.test.ts`, with `// @vitest-environment happy-dom` on line 1 as
in `inlineEdit.test.ts`:

- `isCopyKey`: plain objects shaped `KeyInput & { isTrusted }`. True for trusted `metaKey` + `key: 'c'`,
  trusted `ctrlKey` + `key: 'c'`, and trusted `metaKey` + `key: 'C'` with `shiftKey: false` (Caps
  Lock). False for `isTrusted: false`, `isComposing: true`, `shiftKey: true`, `altKey: true`, no mod,
  and `key: 'v'`.
- `hasSelection`: false with nothing selected; false for a focused `<input type="text">` with a
  collapsed caret (`focus()` then `setSelectionRange(2, 2)`); true for body text selected with a
  `Range` over a text node and `getSelection().addRange(range)`; true for a focused `<textarea>` after
  `setSelectionRange(0, 3)`; false for a focused `<input type="email">` holding text.

**Done when:** `copySelection.test.ts` passes, `forwardKeys.test.ts` passes unchanged, and the
runtime size test stays green, re-baselined only if needed, with the reason in its comment.

### Step 3. Playwright

New spec `tests/browser/copyText.spec.ts`, on the existing harness. Grant `clipboard-read` and
`clipboard-write` and read and seed the clipboard with `navigator.clipboard` on the test page, as
`editMode.spec.ts` does (`writeClipboard` / `readClipboard`). Seed a sentinel before each press. Use a
frame whose paragraph holds a known sentence.

- **Interact:** drag with the mouse across part of the paragraph in the frame, then read the frame's
  `getSelection().toString()`. It is non-empty and is a substring of the known sentence. Press
  `ControlOrMeta+c` with focus in the frame; the clipboard equals that selection string.
- **Spy (the fails-first check):** before the press, wrap the frame's `document.execCommand` with a
  recorder that calls the original. The spy check sits inside the Interact and Edit tests: after a
  trusted `ControlOrMeta+c` with text selected, it was called once with `'copy'`.
- **Untrusted:** with text selected, a script in the frame dispatches
  `new KeyboardEvent('keydown', { key: 'c', metaKey: true, ctrlKey: true, bubbles: true })` on
  `window`. The spy is not called and the clipboard still holds the sentinel.
- **No selection:** collapse the selection, press `ControlOrMeta+c` in the frame. The spy is not
  called.
- **Edit, typing in place:** enter Edit, double-click the paragraph to type in place, set a selection
  over one known word inside the edited element with a `Range` (from `frame.evaluate`), press
  `ControlOrMeta+c`. The clipboard holds that word, the element is still `contenteditable`, and
  `requestsOf(page, 'artboard:edit')` is empty.

Edit click-to-pick, drag to reorder and Comment targeting stay covered by `picking.spec.ts`,
`editMode.spec.ts` and `dragMove.spec.ts`, which run unchanged; this spec adds no copy of them.

**Done when:** the spec passes, and with the `installCopySelection();` call removed (run once, then
restore) the Interact and Edit tests fail on their spy check. Their clipboard checks alone would
pass, because Playwright's Chromium copies natively on `ControlOrMeta+c`. The untrusted and
no-selection tests pass with or without the install; they guard against copying too much.

### Step 4. User docs

In `docs/site/guides/canvas.md`, under "Work with frames", add after the **Copy Frame Reference**
bullet: "**Copy text.** In Interact mode, select text in a frame and press Cmd/Ctrl+C. In Edit mode,
text you type in place copies the same way." (Step 6 made it "**Copy and paste text.**" and added
the paste sentence.) Starlight-ready, no raw HTML (`siteDocs.test.ts`).
`edit-mode.md` is not changed.

**Done when:** `pnpm verify` is green, including `siteDocs.test.ts`.

### Step 5. Final runs and F5 acceptance

- Full `pnpm test:browser` green (both projects), then `pnpm verify` green; record date and counts
  under Testing.
- Bombic, F5, recording the OS (the other desktop OSes stay unverified unless Bombic checks them):
  - In Interact, select a sentence, press Cmd/Ctrl+C, paste into an editor tab: the exact text.
  - Select text in the chrome first, then in a frame, press Cmd/Ctrl+C: the frame's text pastes.
  - Links in the frame still open on click.
  - In Edit, a click still picks, a drag still reorders, text still types in place, and Cmd/Ctrl+C
    copies the selected text while typing in place.
  - In Comment, a click still targets.
  - Right-click Copy: record the result (bonus only).

**Done when:** both runs are green and recorded, and Bombic's F5 pass, with its OS, is recorded here.

### Step 6. Paste into a frame (F-583)

Added after Step 5 at Bombic's request ("why am I not able to paste into the frame? Fix it").

- Frame: `copySelection.ts` becomes `frameClipboard.ts` (`installFrameClipboard(port, sendTrusted)`,
  installed right after `installMiddlePan`, still before comment picking). On a trusted, non-repeat,
  non-composing Cmd/Ctrl+V (`isPasteKey`) whose target takes text (`acceptsText`: typing in place,
  a contenteditable, or a writable textarea or text input), it queues the focused element and sends
  `cd:paste-request` over the key port; each answer belongs to the oldest waiting paste. A trusted `paste` event with
  text marks the paste native (a plain browser, the handoff canvas, Playwright), so the text never
  lands twice. On `cd:paste-text {text}` from the port it inserts the text with
  `execCommand('insertText')` only for the pending paste, while focus is unchanged and the text is
  not empty.
- Chrome: `hostBridge.svelte.ts` answers a port `cd:paste-request` with `clipboard:read {requestId}`
  to the host (5 s timeout), then posts `cd:paste-text` on that port only while it is still the
  frame's. A window `cd:paste-request` is dropped (`isPortOnlyMessage`). Every `clipboard:text` is
  consumed by the bridge.
- Host: `openArtboardPanel.ts` routes `clipboard:read` to `onClipboardRead`; `panelClipboard.ts`
  answers once with `clipboard:text {requestId, text | null}` from `vscode.env.clipboard.readText`
  (null without reading in an untrusted workspace or while the panel is not the focused editor
  (`isArtboardPanelFocused`); null on a failed read, logged as `panel.clipboard`, or past
  `MAX_PASTE_CHARS`). The runtime binds the key-port send at start (F-595).
- Docs: the canvas bullet names paste. System map: four message rows and the Runtime map edges;
  the Runtime map and the architecture diagram gain the clipboard → panel read edge.

**Done when:** `frameClipboard.test.ts`, `panelClipboard.test.ts`, `openArtboardPanel.test.ts` and
`frameMessages.test.ts` pass; `copyText.spec.ts` paste tests pass (typing in place pastes and saves,
a design field pastes, a native paste is not doubled, a design script cannot ask); `pnpm verify` and
the full `pnpm test:browser` are green; Bombic's F5 paste check is recorded.

## Files / areas

- `src/webview/frame/forwardKeys.ts`: export `matchesKey`.
- `src/webview/frame/frameClipboard.ts` (new) and `frameClipboard.test.ts` (new).
- Step 6: `frameMessages.ts` (`FRAME_PASTE_REQUEST_MESSAGE`, `PASTE_TEXT_MESSAGE`,
  `MAX_PASTE_CHARS`, the parse case), `frameMessageSchema.ts`, `elementDelete.ts`
  (`isPortOnlyMessage`), `hostBridge.svelte.ts` (`BridgedHostMessage`), `App.svelte`,
  `DesignPage.svelte`, `hostMessageGuard.ts`, `hostMessages.ts`, `src/host/chromeMessageSchema.ts`,
  `src/host/panelOutbox.ts`, `src/host/panelClipboard.ts` (new) and its test,
  `src/panel/openArtboardPanel.ts` and its test, `src/extension.ts`, `tests/browser/harness.ts`
  (stub `clipboard:read` answer), `blueprint/context/system-map.md`, `docs/architecture/stamp.json`
  (review recorded).
- `src/webview/frame/runtime.ts`: one import, one install call right after `installMiddlePan(...)`.
- `src/webview/frame/runtime.test.ts`: the call-order marker and comment; the size budget only if
  exceeded.
- `tests/browser/copyText.spec.ts` (new).
- `src/disk/__snapshots__/handoffCanvasHtml.test.ts.snap`: re-snapshotted for the embedded runtime.
- `docs/site/guides/canvas.md`: one bullet.
- Step 1 only, temporary and uncommitted: diagnostics in `runtime.ts` and `src/webview/main.ts`.
- Only if Step 1 finds a selection blocker: the file that owns it.
- Not touched: `Frame.svelte` (sandbox stays `allow-scripts`), the forward rows (Cmd/Ctrl+C is not
  forwarded to the chrome), `shortcuts.ts`, `ShortcutSheet.svelte`, CSPs, MCP, disk,
  `skills/vibeboard/SKILL.md`.

## Data / contracts

- Copy: no message. Paste (Step 6), all new, none persisted:
  - frame → chrome `cd:paste-request` (no fields; key port only).
  - chrome → host `clipboard:read {requestId}` (not page-bound; read only in a trusted workspace
    while the panel is the focused editor, else `null` without reading).
  - host → chrome `clipboard:text {requestId, text: string | null}` (text at most
    `MAX_PASTE_CHARS` = 1,000,000, with a `ponytail:`).
  - chrome → frame `cd:paste-text {text}` (key port only, exactly two keys).
- No disk, export or Pristine change. A pasted text typed in place saves through the shipped
  `artboard:edit` `field: 'inline'` path and its gates.
- Trust (paste): only a trusted keydown asks, over the key port. A design that tampers with the
  frame's built-ins could still capture that port (the runtime's `ponytail:`), so the host reads
  only in a trusted workspace (a cloned repo's designs get nothing) and only while the panel is the
  focused editor, and the runtime binds its key-port send before any design script (F-595).
  Accepted, with a `ponytail:` in `panelClipboard.ts`: in a trusted workspace a hostile design can
  still read the clipboard while the panel has focus; that workspace's agent writes the designs and
  can read the clipboard itself. The text is inserted only into the field the person had focused
  when they pressed the key. Accepted, as on any web page: that field's own design script sees the
  pasted text (its input events).
- In-frame flow: trusted `keydown` (Cmd/Ctrl+C) → `window` capture listener in the runtime →
  `document.execCommand('copy')` in the frame's own document, inside the key press's user
  activation → the browser's `copy` event in the frame → system clipboard. Step 1 proves this
  works in Cursor's sandboxed nested frame before any code is written, and Step 5 proves it again
  after the code is written.
- Order with the editor: the editor's own copy, if it runs on the chrome document, must not
  overwrite the frame's copy. Step 1 question 3 and the Step 5 case check this. If it does
  overwrite, the gate stops for a spec revision.
- Trust: only a trusted keydown triggers the copy. A design script cannot trigger it with a
  synthetic event, and outside a user activation its own `execCommand('copy')` already fails.
- The runtime's listener is on `window` in capture and is registered before any design script runs,
  so a design's own keydown listener cannot cancel the copy first.
- Accepted risk, recorded: a design's own `copy` listener can rewrite what is copied, as on any web
  page. Because the copy also runs in Edit and Comment on a selection left over from Interact, a
  design can do this there too. The user still pressed the copy key on that frame, so this is the
  same risk as on any page. While typing in place, `inlineEdit.ts` silences `copy` events inside the
  edited element, so the design cannot see that copy at all.

## Testing

- Vitest: `src/webview/frame/frameClipboard.test.ts` (Steps 2 and 6), `src/host/panelClipboard.test.ts`
  (Step 6); `runtime.test.ts` order marker and size
  budget; `forwardKeys.test.ts` unchanged.
- Playwright: `tests/browser/copyText.spec.ts` (Step 3); `dragMove.spec.ts`, `editMode.spec.ts`,
  `inlineEdit.spec.ts` and `picking.spec.ts` run unchanged.
- Baseline before the spec (2026-12-16, branch at `e5a052b`): `pnpm verify` green, 1662 tests
  passed, 37 skipped, 129 files passed, 2 skipped.
- Final runs (2026-12-16, after Steps 2-4, branch rebased on `6c70ccd`): `pnpm verify` green, 1685
  passed, 37 skipped (130 files passed, 2 skipped; the handoff canvas snapshot updated for the
  embedded runtime); full `pnpm test:browser` green, 499 passed, 288 skipped, both projects ran.
- Fails-first (Step 3): with `installCopySelection();` removed, the Interact and Edit spy tests fail
  and the untrusted and no-selection tests pass.
- Step 6 fails-first: with the `cd:paste-request` send removed, both paste-inserting tests fail;
  with the native check removed, the not-pasted-twice test fails.
- Mutation probes (2), both killed:
  - make `isCopyKey` ignore `isTrusted`; the Vitest untrusted case fails;
  - drop the `hasSelection` check in `installCopySelection`; the Playwright no-selection test fails.

## Verify

- 2026-12-16, after Step 6, the audit fixes (F-589 to F-593) and the clipboard gate (F-595):
  `pnpm verify` green, 1691 passed, 37 skipped (handoff snapshot updated for the embedded runtime);
  full `pnpm test:browser` green, 505 passed, 288 skipped, `parallel` and `serial` both ran.

- 2026-12-16: `pnpm verify` green, 1685 passed, 37 skipped.
- 2026-12-16: full `pnpm test:browser` green, 499 passed, 288 skipped; `parallel` and `serial` both
  ran. No tracked file outside `*.md` and `blueprint/` changed since.

## Notes for the AI

- The plan's lead is not proven. Do not write Step 2 before Step 1's answers are in this spec and its
  branch is "Lead holds".
- The plan says "paste into a field in the test host". This spec reads the clipboard with
  `navigator.clipboard.readText()` instead, which is what the existing specs do and checks the same
  bytes.
- Playwright's Chromium copies natively on `ControlOrMeta+c` (`editMode.spec.ts`, the inherited-value
  copy test). That is why the spy, not the clipboard bytes, is the fails-first check.
- `execCommand('copy')` is deprecated but supported in Chromium. Do not swap in
  `navigator.clipboard.writeText`: the frame is an opaque-origin sandbox and the plan forbids a new
  `allow` on the iframe.
- `getSelection().toString()` does not include text selected inside a form field in Chromium; that
  is why `hasSelection` checks the focused field.
- Keep `frameClipboard.ts` DOM-light and zod-free: the runtime is embedded in every exported
  `canvas.html` (`handoffCanvasHtml.ts`).
- System map: the paste message rows and Runtime map edges are in (the message tests require
  them). At `/complete`, add a dated "Last verified" line for 15d.

## Gate results

**First pass (2026-12-16, Bombic, macOS): the shipped baseline, not the diagnostic build.** The
`dev-workspace` window ran an F5 development host from the main `vibeboard` checkout (Cursor log:
"Loading development extension at /Users/marekbombera/projects/personal/vibeboard"), which overrides
any installed build, so no diagnostics loaded. Answers: (1) a selection highlight appears in
Interact; (2) Cmd+C then paste: nothing is copied; (3) chrome text copies and pastes into an editor
tab; (4) right-click on a frame selection shows no menu at all; (5) typing in place in Edit, Shift+←
selects, Cmd+C does not copy.

**Diagnostic pass (2026-12-16, Bombic, macOS, installed build `0.5.315` from this branch).**
Webview DevTools showed no nested-frame console output, so the diagnostics were moved to an
on-screen badge in each frame (top-left) and in the chrome (red, on a chrome `copy` event).

- Every key pressed with focus in a frame reaches the frame's runtime as a trusted `keydown`
  (`keydown Cmd+c trusted=true`), in Edit and in Interact. Cursor does not take Cmd+C first.
- With 12 characters selected (typing in place, Edit): `keydown Cmd+c trusted=true sel=12
  execCommand=true`, and the frame's `copy` event fired. Pasting into the Inspector's Content field
  then gave `Empty frame.`, the 12 selected characters: the frame's copy reached the system
  clipboard.
- No red chrome badge: the editor's copy did not run on the chrome document and did not overwrite
  the frame's copy.
- In Edit with an element picked and no typing in place, `sel=0`: no copy, as designed.
- Pressing `V` to leave Edit dropped a 24-character selection to 0.

- Only macOS was checked. Windows and Linux (Ctrl+C) stay unverified.

**Branch picked: Lead holds.** Without the runtime's own `execCommand('copy')`, nothing copies; with
it, the selection copies. Go to Step 2.

**Separate finding (out of scope, paste):** Cmd+V while typing in place in a frame inserts nothing
(the trusted `keydown Cmd+v` arrives with the field focused). Logged as F-583 for its own
`/fix`.

## Step 5 F5 acceptance

2026-12-16, Bombic, macOS, F5 development host from `vibeboard-15d` (Cursor log 15:42: "Loading
development extension at .../vibeboard-15d"; `dist/webview/chrome.js` built 15:41 with
`installCopySelection`, no diagnostics):

1. Interact: a selected sentence copied with Cmd+C pastes into an untitled editor tab as the exact
   text. Pass.
2. Panel text first, then frame text: not run as written (the wording was unclear). Covered by the
   gate: no panel `copy` event fired on a frame Cmd+C, and the frame's text pasted. Copying a frame
   title in the panel still works.
3. Links: the test design has no link, so not checked. 15d does not touch clicks.
4. Edit: drag to reorder works, and Cmd+C copies from the frame while typing in place. Pass.
5. Comment: a click still targets. Pass.

Paste into a frame (Cmd+V while typing in place) still inserted nothing: F-583. Bombic asked for it
to be fixed in 15d: Step 6.

Step 6 F5 check, 2026-12-16, Bombic, macOS, F5 development host from `vibeboard-15d`: paste into
a frame works. Pass. Windows and Linux stay unverified.
Windows and Linux stay unverified.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":27148,"specSha256":"67063885d9d539e688f13d1f21c318c9b7f162d19e648a430270d0371434ab79","branch":"refs/heads/feature/copy-text-out-of-a-frame","head":"f6a4677d058e0e2b8cc303a523361d9b601afcc7","baseRef":"refs/heads/main","baseCommit":"6c70ccdc1e24266e6ca9a820c6b3ddbb9f1a5ae0","sourceTree":"d1d8d67c7ec7840256de81bb197b71d31240681d","landing":"local-merge","absentOptional":[]} -->

## Findings

### 15d/F-583 [P3] closed - Cmd/Ctrl+V while typing in place in a frame pastes nothing in Cursor

**File:** src/webview/frame/inlineEdit.ts:31
**Found:** 2026-12-16 by the 15d F5 gate (Bombic, macOS, Cursor, installed build 0.5.315)
**Why it matters:** While typing in place in Edit, a trusted `keydown` Cmd+V reaches the frame with the field focused, but nothing is inserted. The editor's paste never reaches a nested frame, the same routing that left Cmd/Ctrl+C dead before 15d. Pasting into the Inspector's Content field works, so a user can still paste there. Paste into a frame was out of scope for 15d.
**Suggested fix:** A `/fix` of its own. Gate first: does `execCommand('paste')` work in the frame in Cursor? It usually does not in Chromium. If it fails, the chrome or host reads the clipboard (`vscode.env.clipboard.readText`) and sends the text to the frame over a trusted message, inserted as plain text at the caret.
**Resolution:** Fixed 2026-12-16 in 15d Step 6, at Bombic's request: a trusted Cmd/Ctrl+V in a frame's editable field sends `cd:paste-request` over the key port; the chrome asks the host (`clipboard:read`), which answers `clipboard:text` from `vscode.env.clipboard.readText`; the frame inserts it with `execCommand('insertText')` unless a native paste with text already happened. `copyText.spec.ts` paste tests fail without it. Audit 2026-12-16 (Breaker and Literalist, claude-sonnet-5-5, high): no P0-P2 against the paste code; its P3s are F-590 to F-593. Bombic's F5 check passed 2026-12-16 (macOS). Fixed, not yet closed: a P3 closes on the fixer's check; closed with this F5 pass and the copyText.spec.ts paste tests. P3, no re-review.

### 15d/F-584 [P1] closed - The 15d spec lost Steps 2-5, Files, Data, Testing and Notes when the gate results were written

**File:** blueprint/context/current-feature.md:93
**Found:** 2026-12-16 by /audit (scope: current; lenses: all; found by: single reviewer)
**Why it matters:** The script that recorded the gate results cut the spec at the first `## Gate results`, which was Step 1's own sentence ("under a new `## Gate results` section"), not a heading. Everything after it was dropped, including Step 5's F5 checklist and the Verify record `/complete` needs, and the review fixes could no longer be checked against it.
**Suggested fix:** Restore the sections from the approved `/feature-review-fix` spec, make `## Gate results` a real heading, and add a Verify section.
**Resolution:** Fixed 2026-12-16: the sections were restored word for word from the approved spec, Step 1's sentence now names "a new `Gate results` section", `## Gate results` is its own heading, and Testing and Verify record the final runs. Closed 2026-12-16 by a fresh re-review (claude-opus-5-5): every section present and well formed, every accepted review fix present, spec matches the built code; it raised F-587 and F-588.

### 15d/F-585 [P3] closed - The 15d gate records macOS only, with no line naming Windows and Linux as unverified

**File:** blueprint/context/current-feature.md:301
**Found:** 2026-12-16 by /audit (scope: current; lenses: all; found by: single reviewer)
**Why it matters:** The Breaker's accepted P2 fix asked for the other OSes to be listed as unverified; Ctrl+C may reach a nested frame by another path there.
**Suggested fix:** One line under Gate results.
**Resolution:** P3, no re-review. Added "Only macOS was checked. Windows and Linux (Ctrl+C) stay unverified." under Gate results; read back by the fixer.

### 15d/F-586 [P3] closed - The 15d spec did not record the stale-selection copy rewrite as an accepted risk

**File:** blueprint/context/current-feature.md:238
**Found:** 2026-12-16 by /audit (scope: current; lenses: all; found by: single reviewer)
**Why it matters:** A selection left over from Interact copies in Edit and Comment, where a design's own `copy` listener can rewrite the clipboard text; the Breaker's P3 asked for it to be recorded as accepted.
**Suggested fix:** One sentence in the spec.
**Resolution:** P3, no re-review. The sentence was in the approved spec's Data / contracts ("Accepted risk, recorded") and was lost with F-584; it is restored there; read back by the fixer.

### 15d/F-587 [P3] closed - The 15d spec's Step 3 contradicted itself about which tests fail without the fix

**File:** blueprint/context/current-feature.md:177
**Found:** 2026-12-16 by /audit re-review of F-584 (found by: single reviewer)
**Why it matters:** Step 3 described a separate spy test and said the Interact and Edit tests may pass without the install, but the spy check sits inside those two tests, so they fail; the Testing section already said so.
**Suggested fix:** Reword the Spy bullet and Step 3's Done when.
**Resolution:** P3, no re-review. Both reworded to say the spy check sits inside the Interact and Edit tests, which fail with the install removed; read back by the fixer.

### 15d/F-588 [P3] closed - The 15d spec's Files / areas did not name the re-snapshotted handoff canvas snapshot

**File:** blueprint/context/current-feature.md:223
**Found:** 2026-12-16 by /audit re-review of F-584 (found by: single reviewer)
**Why it matters:** A changed file was missing from the files list.
**Suggested fix:** Add one bullet.
**Resolution:** P3, no re-review. Bullet added for `src/disk/__snapshots__/handoffCanvasHtml.test.ts.snap`; read back by the fixer.

### 15d/F-589 [P2] closed - The Runtime map and diagram had no edge for the host's clipboard read

**File:** blueprint/context/system-map.md:139
**Found:** 2026-12-16 by /audit (scope: current; lenses: all; found by: literalist; claude-sonnet-5-5, high)
**Why it matters:** Step 6 makes the host call `vscode.env.clipboard.readText`, a new flow from the clipboard into the panel, but the map only drew the prompt write, and the map's prose still said chrome → frame messages go only through `postToFrame` and the runtime writes the design DOM only for the Edit preview and typing in place.
**Suggested fix:** Add the edge to the map and `diagram.json`, correct the prose, render and record the review.
**Resolution:** Fixed 2026-12-16: `Clip --> Panel` (`readText`, 15d) in the map, `clipboard-to-panel` in `diagram.json`, the webview card names the key-port sends, the map prose names `cd:pan-move`, `cd:paste-text` and the paste write; rendered, review recorded, gate green. Closed 2026-12-16 by the independent review of f6a4677: the map edge, `clipboard-to-panel` in `diagram.json` and the prose match the code (`readText` in `extension.ts`, key-port sends in `hostBridge.svelte.ts` and `runtime.ts`), and `pnpm run check` (lint, agent rules, architecture) passes.

### 15d/F-590 [P3] closed - Two quick Cmd/Ctrl+V presses pasted once

**File:** src/webview/frame/frameClipboard.ts
**Found:** 2026-12-16 by /audit (scope: current; lenses: all; found by: breaker; claude-sonnet-5-5, high)
**Why it matters:** One pending slot: a second press before the first answer replaced it, so one answer was dropped. A failed read also posted no answer.
**Suggested fix:** Queue the pastes and match each answer to the oldest.
**Resolution:** Fixed 2026-12-16: a FIFO queue in the frame; the bridge now always answers (empty text on a failed read or timeout). `copyText.spec.ts` "two quick Cmd/Ctrl+V presses paste twice" (stub answer delayed 300 ms) fails with the single slot and passes now. P3, no re-review.

### 15d/F-591 [P3] closed - Cmd/Ctrl+V on a checkbox, select or read-only field still read the clipboard

**File:** src/webview/frame/frameClipboard.ts
**Found:** 2026-12-16 by /audit (scope: current; lenses: all; found by: breaker; claude-sonnet-5-5, high)
**Why it matters:** `isEditableOrigin` matches every input, select and read-only field, so the host read the clipboard where nothing could be pasted.
**Suggested fix:** Ask only for a target that takes typed text.
**Resolution:** Fixed 2026-12-16: `acceptsText` (contenteditable, writable textarea or text-like input); Vitest cases and a Playwright checkbox case pass. P3, no re-review.

### 15d/F-592 [P3] closed - The paste ignored a design's own paste handling, and the port start relied on middlePan

**File:** src/webview/frame/frameClipboard.ts
**Found:** 2026-12-16 by /audit (scope: current; lenses: all; found by: breaker; claude-sonnet-5-5, high)
**Why it matters:** Where the editor drops the paste, a design sees no `paste` event and a design that cancels Cmd+V still gets the text. The answer listener only worked because `middlePan.ts` set `onmessage`, which starts the port.
**Suggested fix:** A `ponytail:` naming the limit; start the port explicitly.
**Resolution:** Fixed 2026-12-16: `ponytail:` above `installFrameClipboard` with the upgrade path; `port.start()` after the listener. Read of the changed lines; copyText.spec.ts green. P3, no re-review.

### 15d/F-593 [P3] closed - Stale key-port comments, spec names and a missing isPortOnlyMessage case

**File:** src/webview/frame/runtime.ts:139
**Found:** 2026-12-16 by /audit (scope: current; lenses: all; found by: literalist; claude-sonnet-5-5, high)
**Why it matters:** The runtime and bridge comments listing key-port messages omitted the paste messages; the spec still named `copySelection`, the old docs bullet and "host" as untouched; `elementDelete.test.ts` lacked a `cd:paste-request` case.
**Suggested fix:** Update the comments and spec; add the test case.
**Resolution:** Fixed 2026-12-16: both comments name `cd:paste-request`, the spec notes the Step 6 rename and the new bullet and drops "host" from Not touched, and `elementDelete.test.ts` asserts `cd:paste-request` is port-only. P3, no re-review.

### 15d/F-594 [P3] closed - Rules 02, 05 and 08 do not describe the paste path

**File:** .claude/rules/08-svelte-chrome.md:57
**Found:** 2026-12-16 by /audit (scope: current; lenses: all; found by: literalist; claude-sonnet-5-5, high)
**Why it matters:** Rule 08 says the frame runtime writes the design DOM only through `cd:edit-apply`; rule 05 lists the host modules with no `vscode` import and says every chrome request handler starts with `panelRequest` (`panelClipboard.ts` is not listed and deliberately does not); rule 02 documents `asset:read` but not `clipboard:read`, which is dropped when malformed instead of always answered.
**Suggested fix:** One line in each rule. Left for Bombic: these are agent rule files.
**Resolution:** Fixed 2026-12-16 at Bombic's yes: rule 02 gains a `clipboard:read` bullet, rule 05 names `panelClipboard` and the `panelRequest` exception, rule 08 names the paste write and `acceptsText`. Read of the changed lines; `check-agent-rules.mjs` green. P3, no re-review.

### 15d/F-595 [P2] closed - A design that captured the key port could read the clipboard with no key press

**File:** src/host/panelClipboard.ts
**Found:** 2026-12-16 by the commit security review (security-guidance plugin) on the review checkpoint fe21291; confirmed by the builder against the code
**Why it matters:** The host read the clipboard for any `clipboard:read`, and the chrome sent one for any `cd:paste-request` on a frame's key port. A design that replaces `MessagePort.prototype.postMessage` (or a `MessageEvent` getter) before a send or answer gets port1, so it could poll the clipboard silently and write it back into the artboard over the same port. Artboards also render in an untrusted workspace, such as a cloned repo.
**Suggested fix:** Read only in a trusted workspace and while the panel is the focused editor; bind the key-port send at start; name the remaining ceiling.
**Resolution:** Fixed 2026-12-16: `answerClipboardRead` answers `null` without reading unless `isTrusted()` and `isArtboardPanelFocused()` (the panel is active and its window focused); `runtime.ts` binds `MessagePort.prototype.postMessage` to port1 before any design script; `ponytail:` notes in `panelClipboard.ts` and `runtime.ts` name the trusted-workspace ceiling and the token upgrade path. `panelClipboard.test.ts` gate case and `runtime.test.ts` bound-send count pass. Closed 2026-12-16 by the independent review of f6a4677: `answerClipboardRead` reads nothing unless trusted and focused (`panelClipboard.test.ts` covers both gates), the send is bound before any design script (`runtime.ts`, `runtime.test.ts`), and a window or untrusted-workspace route to the clipboard is gone. The trusted-workspace ceiling (a design that captures port1 through an incoming message's getters can still poll while the panel is focused) is the recorded `ponytail:` simplification, not a new defect.

## Independent review

**Status:** passed
**Target commit:** f6a4677d058e0e2b8cc303a523361d9b601afcc7
**Base commit:** 6c70ccdc1e24266e6ca9a820c6b3ddbb9f1a5ae0
**Base ref:** main
**Spec hash:** 67063885d9d539e688f13d1f21c318c9b7f162d19e648a430270d0371434ab79
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-sonnet-5-5
**Requested execution:** automatic
**Requested at:** 2026-12-16T16:21:43Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-sonnet-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-16T16:45:00Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Handoff

Review the active spec and the complete `6c70ccdc1e24266e6ca9a820c6b3ddbb9f1a5ae0..f6a4677d058e0e2b8cc303a523361d9b601afcc7` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

## Commands

- `git rev-parse HEAD`, `git merge-base main HEAD`, `shasum -a 256 blueprint/context/current-feature.md`, `git status --porcelain`: pass (HEAD, base and spec hash equal the request; only `blueprint/context/review.md` differs)
- `pnpm exec vp test src/webview/frame src/host/panelClipboard.test.ts src/host/chromeMessageSchema.test.ts src/webview/elementDelete.test.ts src/webview/hostMessageGuard.test.ts src/panel/openArtboardPanel.test.ts src/disk/handoffCanvasHtml.test.ts`: pass (22 files, 185 tests)
- `pnpm exec vp test src/mcp/siteDocs.test.ts src/mcp/agentSkill.test.ts`: pass (2 files, 31 tests)
- `pnpm run check` (lint, types, agent rules, architecture): pass
- `pnpm test:browser`: not run (reviewer rule); relies on the spec's Verify entry

## Evidence

- Base..Target delta (37 files) read in full for the product code: `frameClipboard.ts`, `panelClipboard.ts`, `hostBridge.svelte.ts`, `runtime.ts`, `openArtboardPanel.ts`, `extension.ts`, the message schemas, `elementDelete.ts`, `DesignPage.svelte`, `App.svelte`, and the tests (`frameClipboard.test.ts`, `panelClipboard.test.ts`, `copyText.spec.ts`, harness).
- A window-level `cd:paste-request` is dropped by `isPortOnlyMessage`; `clipboard:read` is strict-schema validated and only the chrome can post it; the host reads only when trusted and the panel is active and focused; every request is answered once (5 s chrome timeout) so the frame's paste queue stays in step.
- Copy and paste listeners register before comment picking, so typing in place (`inlineEdit.ts` SILENCED) cannot hide the keys; a native paste with text marks the pending paste so text never lands twice.
- Browser tests cover the fails-first copy spy, forged key and forged window message, double paste, quick double press, checkbox, and typing-in-place save.
- F-589 and F-595 re-examined against the repaired code (map, `diagram.json`, `panelClipboard.ts`, `runtime.ts`) and closed.

## Findings

- F-589 closed, F-595 closed
- F-596 [P3] unverified (focus gate untested in a panel moved to a new window)

## Remaining risk

- `pnpm test:browser` was not run here; the browser result is the spec's Verify entry (505 passed, `parallel` and `serial` both ran).
- Windows and Linux (Ctrl+C, Ctrl+V) and a panel moved to a new window are unverified (spec records macOS only; F-596).
- Trusted-workspace ceiling: a design that captures the frame's key port through an incoming message's getters can still poll the clipboard while the panel is focused (recorded `ponytail:` in `panelClipboard.ts` and `runtime.ts`).
- The diff is critical (message contracts); the task assigned one independent reviewer, so the Breaker and Literalist pair was not spawned. This single pass covered both biases.
- The handoff viewer sends `cd:paste-request` with no reader on the port; the frame's pending list grows by one entry per paste there (negligible, native paste still works). Not tested, as the spec states.

## Try it now

1. In Cursor, open the workspace and press F5 (or install the build), then open the Vibeboard panel on a page with a frame.
2. In Interact mode, drag across a sentence in a frame and press Cmd/Ctrl+C. Paste into an untitled editor tab: the exact sentence.
3. Copy text from an editor tab. In Edit mode, double-click a paragraph in a frame, press Cmd/Ctrl+V: the text appears at the caret. Press Enter: it stays after the frame reloads.
4. In a frame with a text input, click it in Interact mode and press Cmd/Ctrl+V: the text appears once.
5. Wrong results: nothing copies or pastes, the text lands twice, or paste works in an untrusted (Restricted Mode) workspace.
