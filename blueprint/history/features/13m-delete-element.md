# Feature: Delete element

**From build-plan:** feature 13m
**Build attempt:** 1
**Status:** verified 2026-12-08 at `/complete`: rebased onto 13j (`c28b3bc`; conflicts merged by hand in the frame schema, runtime test pins, rule 08, system map, `errors.ts`; runtime size budget re-baselined to 45,699 + 4,096; `not-removable` added to 13j's vocabulary pin); `pnpm verify` green (108 files, 1418 passed, 36 skipped); dual `/audit current` plus re-reviews closed F-429..F-447 (F-435 and F-439..F-442 accepted by Bombic).
**Branch:** `feature/delete-element`

Plan: `blueprint/reference/0.5.2-quality-of-life-plan.md` § Wave 3 intro and "13m", decisions D1 and D22 (focus zones), D23 (Escape ladder), D24 (shortcut map), repo fact "Edit core (LT-1, LT-4)". Review class: **dual audit** (a second writer that now removes tags, and the frame message contract).

## Goal

In Edit mode the user removes the selected element: `Backspace` or `Delete` in the stage zone, or the inspector's Delete button. The element's own source range is cut from the frame's HTML through the shipped Edit compare-and-write, so nothing else in the file changes and the shipped undo history restores it. A toast says what went, offers Undo, and says when comments lost their target. No confirm dialog.

This changes the 0.4 own-edit rule ("never add, remove or move tags"). **New rule (13m):** the panel's Edit mode changes an element's text and inline style in place, and may **remove one whole element** (its source range, start tag through end tag, plus its own line when it stood alone on it). It never adds or moves tags (moves are 13n). `/complete` patches the Notion 0.4 version page with this rule.

## In scope

1. **Edit core** (`src/disk/artboardEdit.ts`): a third edit variant `{ field: 'delete', tagName }` that cuts the numbered element's range, with refusals for `<html>`, `<head>`, `<body>`, any element without a range of its own, a tag that differs from the pick's, and a cut that changes the tree beyond the element.
2. **Message contract**: a third strict `artboard:edit` variant `{..., field: 'delete', tagName}`; `artboard:edited` gains optional `lostComments`; a new chrome → frame `cd:pick-source {sourceNumber}` (re-select after Undo); `cd:key` gains `element-delete`.
3. **Host** (`src/host/panelEdit.ts`): the delete runs through `answerEditRequest` (same compare-and-write, same `recordEdit` undo step); before the write it reads `comments.json` once, and the answer carries how many open comments targeted the deleted element or something inside it.
4. **Keys** (13g1 key table): one new row `element-delete` (`Backspace`, `Delete`), forwarded by an Edit-mode frame and matched on a frame stop; never from the toolbar, inspector, comments panel or any other chrome control (D1). `matchShortcut` skips rows whose rule does not apply before it takes the first match, so 13l's `frame-delete` still fires on a stop with no Edit pick. A forwarded delete arrives only over the frame's key port, from a trusted keydown (a design's script cannot delete on its own; audit F-430 replaced the first build's transient-activation check).
5. **Inspector**: a Delete button (`trash`) in the header actions; tooltip and `aria-keyshortcuts` from the table.
6. **Toast**: "Deleted section.hero", plus " · 2 comments lost their target" when true, with an Undo button; 10 s, paused by hover or focus, Escape inside closes it (13l's toast rules, its own slot).
7. **Undo / redo feedback**: undoing that delete (toast, inspector Undo, Cmd/Ctrl+Z) re-selects the restored element and pans to it when it is off-screen; redoing it flashes the frame and reveals it when off-screen.
8. **Comments**: a comment on the deleted element or inside it is counted in the toast, and the shipped flags show it (`targetMissing`, or `stale` when its selector now lands on other markup). A comment whose positional selector now resolves to a byte-identical neighbour reads as current: a recorded limit (Data / contracts).

## Out of scope

- Moving or reordering elements, drag (13n); adding elements; multi-select delete.
- Deleting in Comment or Interact mode; deleting the frame from Edit (13l's frame delete stays as shipped: a stop with no Edit pick).
- Any MCP tool, tool argument, Agent-visible error code, runtime limit, sandbox or CSP change: `skills/vibeboard/SKILL.md` is unchanged.
- Rewriting comment selectors or storing a new comment field: a delete never writes `comments.json`.
- Counting comments on siblings whose positional selector shifted, or on ancestors (their fingerprint changes and the shipped `stale` flag shows them; they did not lose their target).
- Flash and pan for undo / redo of text and style edits (only the delete's own step gets them).
- Keys inside the toast other than Escape (13l's rule: the toast is `chrome` zone).
- A `deleted/` copy of the element (an element is not a frame; the undo history and the Agent restore it).
- Any `frameMessageSchema.ts` edit (13j's file). `runtime.ts` changed only after the audit (F-430 / F-443 / F-447: the key channel, additive: one `MessageChannel` whose port its `cd:ready` transfers with `url: location.href`, and one `element-delete` branch in the keydown listener). `frameMessageSchema.ts` gains the optional `cd:ready` `url` (F-447; coordinate with 13j).

## Build loop

`workflow.stepReview: feature`, `checkpointCommits: disabled`: build every step on the branch, run each step's check, present the whole feature for review once; no checkpoint commits; `/complete` makes the one commit. Iterate browser work on one spec (`vp build -c vite.webview.config.ts`, then `playwright test -c tests/browser <file> --grep "<test>"`); the full `pnpm test:browser` once at the end; `pnpm gallery` once (a new inspector button and a new toast). `pnpm verify` green before review. Svelte edits go through `svelte-file-editor` with the Svelte MCP autofixer (rule 08).

**Rebase gate (parallel 13j).** Before Step 4, and again before review: if 13j has landed on `main`, rebase this branch onto it and re-read, as merged, `src/webview/frame/runtime.ts`, `src/webview/frame/frameMessageSchema.ts`, `src/webview/frame/frameMessages.ts`, `src/webview/frame/frameMessages.test.ts`, `src/webview/Stage.svelte`, `src/webview/stageGestures.svelte.ts`, `src/webview/DesignPage.svelte`, `src/webview/shortcuts.ts`, and the system map's Runtime map and Message contract; record under Notes any name this spec uses that changed. Expected conflicts: `Stage.svelte`, `DesignPage.svelte`, `frameMessages.test.ts` (`CHROME_TO_FRAME`), and `blueprint/context/system-map.md` (Runtime map edges and Message contract rows); whichever item lands second merges those rows by hand and re-runs the architecture steps of Step 7.

## Build steps

- [x] **Step 1 - Edit core: the delete variant**
  - `src/disk/editValues.ts`: `EditChange` gains `| { field: 'delete'; tagName: string }`; `EditRefusal` gains `'not-removable'`. `src/disk/errors.ts` `EDIT_REFUSED_MESSAGES['not-removable']`: "This element cannot be deleted here. Ask the Agent to remove it."
  - `src/disk/artboardEdit.ts`: `checkedEdit` returns `| { remove: { tagName: string } }` for `field === 'delete'` with a string `tagName` (other keys ignored; a missing or non-string `tagName` is `undefined` → `invalid-value`). `editArtboardHtml` branches on `'remove' in checked` first. For a delete, the shipped number lookup refuses `not-removable` in place of `unknown-number` and `shared-number` (so the panel copy says "deleted", not "edited"); then `assertParsedFrom`; then a new `removeElement`:
    1. Refuse `not-removable` when the element's lowercased tag name differs from the lowercased `tagName` (a design's script renumbered `data-cd-src`, or a stale number: the text path's `liveText` guard, for a delete).
    2. Refuse `not-removable` for an HTML-namespace `html`, `head` or `body`.
    3. Range start = `startTag.startOffset`. Range end = `endTag.endOffset` when the element has an end tag; else `startTag.endOffset` when it is an HTML `VOID_ELEMENTS` element (`layout.ts`) or a foreign (SVG / MathML) element whose start tag ends in `/>`; else refuse `not-removable` (an implied end tag, e.g. `<li>` or `<p>` left open). `<img></img>` cuts only `<img>` and leaves the stray `</img>` (the parser ignores it; harmless, pinned by a test).
    4. Line rule, skipped when the element's parent is `pre` or `listing` (the shipped `LEADING_NEWLINE_DROPPED` set: whitespace there renders): when only spaces or tabs sit between the previous `\n` (or file start) and the range start, and only spaces, tabs and an optional `\r` between the range end and the next `\n`, the range widens to that whole line including its `\r\n` or `\n`. When no `\n` follows (end of file), it widens back over the preceding `\r\n` or `\n` instead, so no blank line and no lone `\r` remains; when the element is the whole file's only line, the result is empty. Otherwise the range is exact.
    5. Cut once: `html.slice(0, start) + html.slice(end)`.
    6. Structure check (as `keepsStructure` does for text): re-parse the result; its numbered entries must equal the old entries with those in `[start, end)` removed and every offset `≥ end` shifted by `-(end - start)`, **and** each surviving entry's parent must be the same (the parent's start offset, shifted the same way, or the same un-numbered parent such as an implied `body`); else refuse `not-removable`. Concrete case: in `<p>a<div>b</div><span>c</span></p>` the `div` closes the `p`, so `span` sits in `body`; cutting the `div` would move `span` into the `p` with the same shifted offsets, and only the parent check refuses it (verified with parse5). `ponytail:` one full re-parse per delete, as for text; same upgrade path.
  - Header comment of `artboardEdit.ts`: "changes only the element's text or its inline style properties" also says "or removes the whole element (its range)".
  - **Done when:** `src/disk/artboardEdit.test.ts` passes new cases: a `<section>` with children, a text element (`<h1>`), a `<button>`, a void `<img>`, `<img></img>`, a self-closing SVG `<path/>`, each removed with `result === original.slice(0, start) + original.slice(end)` for the expected range (line rule widened with `\n` and with `\r\n`; exact when the element shares its line with text; exact inside `<pre>`; end-of-file case with `\n` and `\r\n`; a single-line whole file → empty); `html`, `head` and `body` refused `not-removable`; an open `<li>` refused `not-removable`; a tag mismatch refused `not-removable`; a shared start offset and an unknown number refused `not-removable` for a delete (text and styles keep `shared-number` / `unknown-number`); a missing `tagName` refused `invalid-value`; the `<p>a<div>b</div><span>c</span></p>` cut of the `div` refused `not-removable`. Probe: dropping the parent comparison fails that last case.

- [x] **Step 2 - Wire contract and host answer**
  - `src/host/chromeMessageSchema.ts`: `artboardEditDeleteSchema = z.strictObject({ ...artboardEditShape, field: z.literal('delete'), tagName: tagNameString })` (`tagNameString` from `src/disk/commentFields.ts`), a third member of the outer union beside the text and styles variants. `src/host/chromeMessages.ts` `toArtboardEdit` discriminates on `message.field === 'delete'` first (→ `{ sourceNumber, field: 'delete', tagName }`), then the shipped `'styles' in message`.
  - `src/webview/hostMessageGuard.ts`: `artboard:edited` gains `lostComments: z.optional(z.int().check(z.gte(0)))`.
  - `src/disk/commentTarget.ts`: `lostTargetCount({ comments, frameId, document, element, now })` → `number | undefined`. `document` is the **pre-delete** parsed document, `element` the deleted element in it (`numberedElements(document)[sourceNumber][0]`). It filters first to comments with `status !== 'resolved'`, the same `frameId`, and `isPage` false; for each, `selectMatches(document, selector)`; a comment counts when that returns exactly one element and the element is `element` or has it as an ancestor (`parentNode` chain). Uncheckable selectors (`null`) and zero or several matches do not count. Past `CHECK_BUDGET_MS` (exported from `commentViews.ts`, measured with the injected `now`, default `performance.now`) it returns `undefined`. Ancestors and shifted siblings never count (they keep their target; the shipped `stale` flag shows them). `ponytail:` comment on the identical-neighbour limit (Data / contracts).
  - `src/host/panelEdit.ts` `answerEditRequest`: for a delete only, before `editArtboard`, `readCommentsFile(page)`; any rejection (a read failure, `UnsupportedCommentsVersionError`, a corrupt file) is logged (`panelEdit.comments`) and the count omitted; the delete still runs. After a written delete (no await from write to post, as shipped) and when the read succeeded: `lostComments = lostTargetCount(...)` with `document` = `cachedArtboardDocument` of `baseHtml` (the edit core's cached parse); `postEdited` adds it when it is a number. Text, style and history answers never carry it. `recordEdit` unchanged: the delete is one undo step.
  - **Done when:** schema tests: the delete shape parses; with `value`, `liveText` or `styles` it is malformed; without `tagName`, or with an invalid one, it is malformed; `field: 'remove'` is malformed. `chromeMessages.test.ts`: `toArtboardEdit` maps each of the three variants key by key. `src/host/panelEdit.test.ts` (real temp workspace): a delete writes exactly the cut bytes and answers `artboard:edited` with `lostComments: 2` when two open comments targeted the element or a descendant, a resolved one did too (not counted) and one targeted its parent (not counted), and `0` when none; a corrupt `comments.json` still deletes and omits `lostComments`; an `artboard:history` undo after it restores the original bytes; a stale `hash` answers `ui:error` and writes nothing. `lostTargetCount` unit tests: the element, a descendant, an ancestor (0), a sibling with a positional selector (0), a page comment (0), and a `now` past the budget (`undefined`).

- [x] **Step 3 - Key table row and frame forwarding**
  - `src/webview/frame/forwardKeys.ts`: row `{ id: 'element-delete', keys: [named Backspace, named Delete], repeat: false, forwardedIn: ['edit'] }`, after the shipped rows (`FORWARD_ROWS` order sets `hintRows` order). The runtime's shipped keydown listener then forwards it as `cd:key` and blocks the design from it in Edit: no `runtime.ts` edit. `FRAME_FORWARD_IDS`, and so the `cd:key` schema enum, grows by itself.
  - `src/webview/shortcuts.ts`: `FORWARD_META['element-delete']` = scope `'frame-stop'`, phase bubble, label "Delete the selected element (Edit)", group `Selection`, hint `⌫ delete`. `shortcutApplies('element-delete')` = `hasEditPick` (13l's `frame-delete` already applies only without one). `matchShortcut` filters candidates by `shortcutApplies` before `matchRow`, so on a stop with an Edit pick `element-delete` matches and without one `frame-delete` does.
  - `src/webview/pageKeys.svelte.ts`: action `'element-delete': (from) => from !== undefined && navigator.userActivation?.isActive === true && this.#edit.handleDelete(from)`, behind the shipped `handleFrameKey` guards (sender holds focus, mode in `forwardedIn`, no popover). The activation check fails closed (no `userActivation`: no forwarded delete; the stop and the button still work). (Superseded by audit F-430: the action is `from !== undefined && handleDelete(from)`; the bridge takes `element-delete` only over the key port.) From the bubble `anywhere` path it never matches (scope `frame-stop`).
  - **Done when:** `forwardKeys.test.ts`: Backspace and Delete forward in Edit only (not Interact, not Comment), not on repeat, not while composing, not with Ctrl / Meta / Alt. `shortcuts.test.ts`: zone `frame-stop` with `hasEditPick` → `element-delete`, without → `frame-delete`; zone `chrome` never matches either; zone `overlay` nothing; the sheet lists the row under Selection; `hintRows` for an Edit pick contains `⌫ delete`; and one table-driven test that, for every other row's keys in every zone and phase with the context flags all true and all false, the pre-filtered match equals the old rule (first `matchRow`, then `shortcutApplies`), so only the delete pair changes. The runtime size budget test still passes; if the new row pushes it over, re-baseline `RUNTIME_SIZE_BUDGET` with a note, as documented there. Probe: dropping the `shortcutApplies` pre-filter fails the `frame-delete` case.

- [x] **Step 4 - Chrome delete action and inspector button** (after the rebase gate)
  - `src/webview/elementDelete.ts` (new, pure; owner: the element-delete rules): `deleteRefusal(pick)` → `undefined` or copy (`pick.isPage`: "The whole frame cannot be deleted here. Use Delete Frame on its title."; no `pick.edit`, `pick.edit.sourceNumber === null` or `pick.edit.sharedNumber`: "This element cannot be deleted here. Ask the Agent to remove it.", the same text as the host's `not-removable`, pinned by a test); `elementLabel({ tagName, selector })` → the tag plus the last selector step's first `#id` or `.class` with CSS escapes removed (`.md\:flex` → `.md:flex`) (`section.hero`, `button#buy`), else the tag; `deleteToastText({ label, lostComments })` → `Deleted section.hero`, plus ` · 1 comment lost its target` / ` · N comments lost their target` when `lostComments` is a number above 0. No string says "artboard". The toast's Undo is its own button; the text has no "· Undo".
  - `src/webview/editRequests.ts`: `nextSend`'s send builder adds the delete branch (`commit.field === 'delete'` → `{ field: 'delete', tagName }`, before the shipped `'styles' in commit` check). `answerEdit` adopts a written delete with `previewed: false` and returns `deleteDone: { frameId, sourceNumber, baseHash, lostComments: number | undefined }` (like `stepDone`). `editDrafts.ts` never builds a delete commit (drafts stay text and style).
  - `src/webview/editState.svelte.ts` `handleDelete(frameId: string): boolean`: acts only in Edit with a pick in `frameId` whose frame is a live iframe (else `false`, nothing). A `deleteRefusal` sets the request error (the inspector's `aria-live` region, keyed to the pick), sends nothing and returns `true` (the key is handled). Else: the picked element's open drafts end silently (no save: the element is going), `enqueueEdit({ key, field: 'delete', tagName: pick.tagName })`, the label is kept for the answer (keyed by frame and source number), the pick clears through the shipped deselect call `picker.clearPick()` (the frame drops its outline, the inspector empties), focus moves to that frame's iframe, `#pump`, return `true`.
  - On `deleteDone`, `handleEditAnswer` reloads the frame **when adopted**, as for `stepDone` (the live DOM still holds the element, and every number after it is now one entry too high; when a newer post won, it already reloaded the frame), before `#pump`. A refusal (`ui:error`) takes the shipped path (request error, reload) and shows no toast.
  - Stale numbers: a delete or edit queued against the pre-delete document is dropped by the shipped `nextSend` document-version rule, never sent with a stale number (the host cannot catch it: the hash it gets is the new one).
  - `src/webview/Stage.svelte` `handleLabelKeydown`: row `element-delete` → prop `onElementDelete: (id: string) => boolean` → `edit.handleDelete(id)` (wired in `DesignPage.svelte`), prevented only when it returned `true` (a pick in another frame: `false`, nothing). `labelShortcuts` (the stop's `aria-keyshortcuts`) gains `element-delete`. `src/webview/Inspector.svelte` header actions: `IconButton icon="trash"` label "Delete element", `title` / `aria-keyshortcuts` from `element-delete`, `aria-disabled` with no pick; a click runs `handleDelete(pick.frameId)`.
  - Focus after a delete, from any of the three: the frame's iframe (in `handleDelete`). A second `Backspace` then forwards from a frame with no pick and does nothing, so a double tap on a stop never deletes the frame.
  - **Done when:** `elementDelete.test.ts` (label from `#id`, `.class`, an escaped class, `:nth-child`, a plain tag; refusal copy for a page pick, a pick with no `edit`, a null number, a shared number; the copy equals the host's). `editRequests.test.ts`: a delete commit is sent as `{field: 'delete', tagName}` with no text or style keys; a delete answer is adopted unpreviewed with `deleteDone`; an unadopted one (a newer post won) gives `deleteDone` with no reload; a commit queued with the old document version after it is dropped, not sent (probe: removing that drop for a delete commit fails it). Browser (`tests/browser/deleteElement.spec.ts`, new, a small inline frame with a `section`, an `h1` and a `button`): each is picked by click and deleted from the keyboard alone (`Backspace`, one with `Delete`) with focus in the frame; the posted request is `artboard:edit {field: 'delete', sourceNumber, tagName}`; the answer (built with the real `editArtboardHtml` and `sourceTaggedHtml`) reloads the frame without the element; the pick and inspector clear and `document.activeElement` is the iframe. The inspector button deletes too, and focus ends on the iframe. `Backspace` on a stop with the frame's Edit pick deletes the element, and a second `Backspace` right after posts no `frame:delete`. `Backspace` with focus on an inspector `select` or a toolbar button posts nothing. A page pick shows the refusal copy and posts nothing. `Backspace` on a stop with no Edit pick still posts `frame:delete` (13l unchanged). Forged path: a design script in a focused Edit frame that posts `cd:pick` then `cd:key {key: 'element-delete'}` with no user input posts no `artboard:edit` (check `navigator.userActivation.isActive` is false in the chrome before the forge; if the harness cannot reach a state without activation, say so in the review and leave it to F5). (Superseded by audit F-430 and F-443: there is no activation check; the forged-delete tests forge right after a real click, and a design that replaces its document by `document.open` or a blob: self-navigation and forges `cd:ready` gets no key port.)

- [x] **Step 5 - Toast**
  - `editState.svelte.ts` owns the element toast: `deleteToast = { frameId, hash: answer.hash, text }` set on `deleteDone` (a newer delete replaces it), `lastDelete = { frameId, sourceNumber, baseHash, hash: answer.hash }`, its own hover and focus hold flags (`holdDeleteToast(part, held)`, as `FrameActions.holdToast`), `dismissDeleteToast()`, and one `$effect` timer: `FRAME_TOAST_MS` (imported from `frameActions.ts`), restarted when it may run again, running while `deleteToast !== undefined` and neither hold is set. It does not reuse `toastTimerRuns` (that rule is the frame toast's `deletionId` / `restoring` state). Rule 08's catalog names this owner.
  - Toast lifetime: closes on Dismiss, Escape inside it, the timer, a newer delete, or, checked in `handleFramesChanged` (already called on every `canvas:updated` and render error) and after each adopted answer in `handleEditAnswer` (an own step changes the record hash before the watcher echo), as soon as the toast frame's record hash is not `deleteToast.hash`, the frame left the stage or became a tile. It is cleared, not hidden: a later redo that returns the hash does not reopen it. Its Undo enqueues `{ kind: 'step', frameId, step: 'undo' }` for the toast's frame (not the history frame), moves focus to that frame's iframe and closes the toast.
  - `src/webview/DesignPage.svelte`: a third toast slot `data-cd-element-toast` in `.toasts`, additive (the frame toast's Undo, Dismiss, Escape and hold handlers as the pattern). The `ui/Toast.svelte` status region announces the text.
  - **Done when:** `deleteToastText` cases undefined / 0 / 1 / 2 in `elementDelete.test.ts`; browser: after a delete the toast reads "Deleted …"; a `lostComments: 2` answer reads "… · 2 comments lost their target"; its Undo posts `artboard:history {frameId, step: 'undo'}`; a later edit of that frame closes it; Escape inside it closes it without leaving Edit.

- [x] **Step 6 - Undo / redo feedback and `cd:pick-source`**
  - `src/webview/frame/frameMessages.ts`: `PICK_SOURCE_MESSAGE = 'cd:pick-source'`, `{ sourceNumber }` (a non-negative safe integer) in `parseChromeFrameMessage`. `src/webview/frame/commentPicking.ts`: in Edit only, exactly one `[data-cd-src="N"]` → a new pick of it (as `pickFirst`: path reset, `postPick({ force: true, repost: false })`); none or several → nothing.
  - `editState.svelte.ts`: an **adopted** written undo step whose in-flight `baseHash` equals `lastDelete.hash` sets `pendingRepick = { frameId, sourceNumber, hash: answer.hash }` (not adopted: no re-pick; the newer post already reloaded the frame). On that frame's next `cd:ready` (after the picker's `cd:mode`) the entry is consumed either way; it sends `cd:pick-source` only when the mode is Edit, the frame is a live iframe and its record hash still equals the entry's `hash`, and only then arms `pendingPan = { frameId }`. The next `cd:pick` from that frame consumes `pendingPan`; when its `rect` is non-null with a non-zero size and `frameRectToScreen` (`stageGeometry.ts`) puts it not wholly inside the stage viewport, the stage pans to centre it at the current zoom (a `CanvasState` method beside `revealFrame`). Both latches also clear on a mode change, a page switch, the frame leaving the stage or becoming a tile, a new delete, and any new step. A written redo whose answer hash equals `lastDelete.hash` calls `flashFrame(frameId)` and, when the frame is not wholly in view, `revealFrame(frameId)`. `ponytail:` only the latest delete per page session gets this feedback; an older delete undone later reloads as any step does. Upgrade path: keep a delete mark on the history entries.
  - `src/webview/frame/frameMessages.test.ts`: `CHROME_TO_FRAME` gains `'cd:pick-source': true`.
  - System map, in this step: the **Runtime map**'s `Chrome --> Frames` edge names `cd:pick-source` beside `cd:pick-first` and `cd:pick-refresh` (`frameMessages.test.ts` pins each edge's names to the constants), and the **Message contract** table adds the `cd:pick-source` row, the delete variant on `artboard:edit`, `lostComments` on `artboard:edited` and `element-delete` in the `cd:key` list.
  - **Done when:** `parseChromeFrameMessage` tests accept `{type: 'cd:pick-source', sourceNumber: 3}` and reject a negative, fractional or missing number and an extra key; `frameMessages.test.ts` passes (edges and table). The runtime size budget test still passes (re-baseline with a note if `commentPicking.ts` pushes it over). Browser: delete, then the toast's Undo; its answer reloads the frame, the restored element is picked (the inspector shows it), and the stage pans when the element was off-screen; Cmd/Ctrl+Z from the frame does the same; leaving Edit before the undo's reload leaves no pan on the next manual pick; Redo flashes the frame.

- [x] **Step 7 - Docs, catalogs and the architecture gate**
  - `.claude/rules/05-single-job.md` owner catalog: `artboardEdit.ts` also removes an element; `lostTargetCount` in `commentTarget.ts`. `.claude/rules/08-svelte-chrome.md` chrome catalog: `elementDelete.ts`, the one element-delete rule module; `editState.svelte.ts` owns the element-delete toast and its timer.
  - `docs/edit-mode.md`: a short Delete section (keys, the button, the toast and Undo, what is refused) and "What a save writes" adds "or, for a delete, removes that element's source (and its own line when it stood alone on it)".
  - README / CHANGELOG: one line each (Edit mode deletes the selected element; Undo restores it).
  - Architecture gate (Step 6 changed two watched sections): run `node scripts/check-architecture.mjs` (inside `pnpm run check`) and follow the fix it names. When it asks for a render, run `pnpm architecture:render` (local: GitHub access and Chrome). Review the rendered diagram against the Runtime map, then record `pnpm architecture:reviewed`; never record a review not done. Re-run after any rebase that touched those sections.
  - **Done when:** `pnpm verify` green (architecture gate included); the full `pnpm test:browser` green once; `pnpm gallery` reviewed for the inspector header and the toast in both themes.

## Files / areas

- Disk: `src/disk/artboardEdit.ts`, `src/disk/editValues.ts`, `src/disk/errors.ts`, `src/disk/commentTarget.ts`, `src/disk/commentViews.ts` (export `CHECK_BUDGET_MS`) (+ their tests).
- Host: `src/host/chromeMessageSchema.ts`, `src/host/chromeMessages.ts`, `src/host/panelEdit.ts` (+ `panelEdit.test.ts`, `chromeMessages.test.ts`).
- Frame runtime: `src/webview/frame/forwardKeys.ts`, `src/webview/frame/frameMessages.ts`, `src/webview/frame/commentPicking.ts`, `src/webview/frame/runtime.ts` (audit F-430 / F-443 only, additive: the key channel and one `element-delete` branch; the interim `keyPort.ts` is gone), `src/webview/frame/frameMessages.test.ts` (`CHROME_TO_FRAME`). `frameMessageSchema.ts` only for the optional `cd:ready` `url` (F-447; 13j's file; the `cd:key` enum follows `FRAME_FORWARD_IDS`).
- Chrome: `src/webview/shortcuts.ts`, `src/webview/pageKeys.svelte.ts`, `src/webview/editState.svelte.ts`, `src/webview/editRequests.ts`, `src/webview/elementDelete.ts` (new), `src/webview/hostMessageGuard.ts`, `src/webview/hostBridge.svelte.ts` (the key port, audit F-430 / F-443), `src/webview/Frame.svelte` (arms the key port before it sets `src`, F-443), `src/webview/Inspector.svelte`, `src/webview/Stage.svelte` (one branch in `handleLabelKeydown`, its prop, `labelShortcuts`), `src/webview/DesignPage.svelte` (one toast slot, wiring), `src/webview/canvasState.svelte.ts` (pan to a box).
- Tests: `tests/browser/deleteElement.spec.ts` (new); the Vitest files above.
- Docs: `blueprint/context/system-map.md` (Runtime map edge, Message contract rows), `docs/architecture/` (render and review record through the scripts only), `docs/edit-mode.md`, rules 05 / 08 catalogs, README, CHANGELOG. Not `skills/vibeboard/SKILL.md`.

## Data / contracts

- **chrome → host `artboard:edit`, delete variant:** `{type, requestId, pageId, frameId, sourceNumber, hash, field: 'delete', tagName}`, strict; `tagName` is the pick's (`tagNameString`); an extra key (`value`, `liveText`, `styles`) is malformed (`MALFORMED_EDIT_MESSAGE`). Same one-in-flight queue, same answer (`artboard:edited` or `ui:error {requestId, message}`), same compare-and-write (`rewriteArtboard`: hash compare → conflict; same bytes → no write; else one `updateArtboard({ baseHash })` under the lock).
- **host → chrome `artboard:edited`:** adds optional `lostComments` (integer ≥ 0), only on a written delete's answer when `comments.json` was read and the count finished within the budget; absent on text, style and history answers. The chrome types it `number | undefined`.
- **chrome → frame `cd:pick-source`:** `{sourceNumber}`; sent only after an adopted undo of the latest delete, on that frame's next `cd:ready`, in Edit; the frame picks the one element with that `data-cd-src` and answers `cd:pick` (`repost: false`); no match or several: nothing, no answer. Hand-guarded in `parseChromeFrameMessage`, as every chrome → frame message.
- **frame → chrome `cd:key`:** the enum gains `element-delete` (forwarded in Edit only, blocked from the design; the chrome acts only for the frame holding focus and only on that frame's pick). Since the audit (F-430) it travels only over the frame's key port, only for a trusted keydown; a window `cd:key {element-delete}` is dropped by the bridge.
- **frame → chrome `cd:ready` transfers the key port (audit F-430, F-443, F-447):** the runtime creates a `MessageChannel`, keeps `port1` in its closure and transfers `port2` with its `cd:ready` `{type, url: location.href}`, posted before any design script runs. `Frame.svelte` calls `armKeyPort(iframe, blobUrl)` right before it sets `src` (dropping the old load's port); `hostBridge.svelte.ts` takes the transferred port only from a `cd:ready` whose `url` equals that blob URL, once per arm, and accepts only `cd:key {element-delete}` on it, parsed by `parseFrameMessage`. A window `cd:key {element-delete}` is dropped. `url` is optional in the schema (at most 2048 units) so a forged `cd:ready` without it still parses; it never takes a port.
- **Disk:** the artboard HTML loses exactly `[start, end)` (Step 1 rule); its meta is written by `updateArtboard`. `comments.json`, `canvas.json`, `manifest.json` are untouched.
- **Trust.** Trusted actor: the panel's own chrome over the webview channel (shape checked by the schema, semantics re-checked by the edit core). A design's script runs in the frame and can post any `cd:pick` (shipped: `commentPopover.ts` ponytail; `EditState.handlePick` gates only the history frame) and any window `cd:key`. A forwarded `element-delete` is therefore accepted only over the frame's key port, which the runtime transfers with its own `cd:ready` before any design script runs and sends on only for a trusted keydown (`event.isTrusted`). The chrome takes a port only from the `cd:ready` whose `url` is the blob URL it just armed the iframe with, once per arm (audit F-443, F-447). A script's `postMessage`, a synthetic `KeyboardEvent`, a forged `cd:ready` carrying the design's own port, the previous document (live until the new blob commits) spamming `cd:ready` during a reload, and a design that replaces its document (`document.open`, late or in its first parse, or a self-navigation to a blob: URL) therefore cannot delete: their `cd:ready` carries another URL or comes after the arm is taken. A design cannot learn the new blob URL (the chrome makes it; the frame's opaque origin cannot read the chrome). No port is ever sent into the frame (audit F-430 replaced the first build's transient-activation check, which let a script forge within about 5 s of any click). The edit core's tag check refuses a cut whose `data-cd-src` a script moved to another tag. `ponytail:` (in `runtime.ts`) a design that rewrites the frame's own built-ins (Event, MessagePort or KeyboardEvent prototypes) can still recast a real key; upgrade path: capture those primitives when the runtime starts. The stop key and the inspector button are the chrome's own trusted events.
- **Concurrency:** the base hash plus the workspace lock; an Agent write in between is a conflict and nothing is cut.
- **Destructive-operation safety:** the undo history holds the base snapshot (`MAX_HISTORY_STEPS` 20, host memory, cleared on panel dispose as shipped); no `deleted/` copy.
- **Refusals (panel copy, `EditRefusedError`):** `not-removable` (new; for a delete it also covers an unknown or shared number and a tag mismatch), `invalid-value`, `too-large`, conflict and busy as shipped. The chrome's own refusal (page pick, no number, shared number) sends nothing; its copy equals the host's.
- **Comment count and flags:** the toast counts open, non-page comments of that frame whose selector matched the deleted element, or an element inside it, in the pre-delete document. The shipped flags then show them on the watcher's `comments:updated`: `targetMissing: true` when the selector matches nothing, `stale: true` when it now lands on other markup. Ancestors (their fingerprint includes the children) read `stale` and are not counted. **Limit (`ponytail:` in `lostTargetCount`):** a positional selector (`:nth-of-type` / `:nth-child`) that now resolves to a byte-identical neighbour reads as current in the comments panel (counted in the toast if it targeted the deleted element, otherwise unflagged). Upgrade path: store a source-offset hint on comments, or flag same-parent positional selectors after a structural edit.
- **New 0.4 own-edit rule:** Goal. Recorded here; the Notion 0.4 version page is patched at `/complete`.

## Testing

- Vitest (`pnpm test`): Steps 1-3 and 5-6 name the cases; `elementDelete.test.ts` and `editRequests.test.ts` hold the chrome rules.
- Browser (`pnpm test:browser`): Steps 4-6; the harness has no real disk, so answers are built with the real `editArtboardHtml` and `sourceTaggedHtml`. Byte equality of the file is proven in Vitest (Step 1 and `panelEdit.test.ts`).
- Probes (at most 3): drop Step 1's parent comparison; drop the `shortcutApplies` pre-filter; drop the document-version drop for a delete commit.
- F5 (batched, Cursor): a real delete from the frame, from a stop (then a second `Backspace`: the frame stays) and from the inspector; toast Undo; Cmd+Z; `Backspace` with focus in an inspector select deletes nothing; a Backspace in the frame deletes (proves the key port reaches the chrome inside Cursor's webview: `MessageChannel` transfer to a sandboxed frame); the file on disk differs only by the removed lines.

## Notes for the AI

- **Parallel work (13j).** 13j (middle-mouse pan, frame titles, one vocabulary) is being built in parallel on `main`'s tree. It adds a `cd:pan` frame → chrome message in `src/webview/frame/runtime.ts` and `frameMessageSchema.ts`, edits `Stage.svelte`, `stageGestures.svelte.ts` and `DesignPage.svelte`, the system map's Message contract and Runtime map, and changes user-facing strings ("artboard" → "frame" / "canvas", the empty state). Keep 13m's edits in those files minimal and additive (13m needs none in `runtime.ts`, `frameMessageSchema.ts` or `stageGestures.svelte.ts`); every new user-facing string says "frame" or "canvas", never "artboard". If 13j lands first: rebase (Build loop gate) and re-read those files. Whichever lands second merges the Runtime map edges and Message contract rows by hand and re-runs Step 7's architecture gate.
- `artboard:edit` stays one message with three strict variants (beside the discriminated union, as shipped); no separate `artboard:delete`. Discriminate the delete on `field === 'delete'` everywhere (`toArtboardEdit`, `nextSend`, `checkedEdit` → `{ remove }`), before the shipped `'styles' in` checks.
- The frame must reload after a delete: the source numbers after the cut shift, so the live DOM's numbers would be wrong for any later edit. Scroll and page state reset as after an undo step (the shipped `ponytail:` in `editRequests.ts` covers it).
- `lostComments` is computed with no awaited I/O between write and post (the 9c ceiling); the comments read happens before `editArtboard`; the count uses only the pre-delete parse (a cache hit), so it adds no parse.
- D1 narrows D22's stage zone for this key: the frame (forwarded) and a frame stop only; the stage viewport and every chrome control are out. Escape still deselects first (D23).
- Rule 03: no new dependency; the edit core stays pure and parse5-only; the chrome rules sit in one pure module with one colocated test.

## Implementation notes (2026-12-08, `/implement`)

- `CHECK_BUDGET_MS` moved into `commentTarget.ts` (beside `HINT_CHECK_BUDGET`) and `commentViews.ts` imports it, instead of `commentTarget.ts` importing it from `commentViews.ts`: that would be an import cycle (`commentViews.ts` already imports `commentTarget.ts`). Same value, same owner of the budget rule.
- `answerEdit`'s `stepDone` also carries `baseHash` (the step's in-flight base), so the undo re-pick can compare it to `lastDelete.hash`.
- The forged-delete browser test uses a design script that posts `cd:key` on a timer: Playwright's `evaluate` is itself a user gesture, so the test does no evaluate between the last real click and the forge. A run with the activation check removed fails it (the guard is proven in Chromium; F5 still checks a real key inside Cursor's webview activates the chrome). Superseded by F-430 (below): the test now forges right after the click.
- The architecture diagram needed no change (the Chrome → Frames edge reads `cd:*`, the webview card says "picking"); review recorded with `pnpm architecture:reviewed`, no render.
- `labelShortcuts` (the stop's `aria-keyshortcuts`) does not add `element-delete`: its keys are `frame-delete`'s (Backspace, Delete), so adding the row listed them twice. The stop still names both keys once.
- `pnpm gallery` has no element-toast state: the toast is the shared `ui/Toast.svelte` (same look as the frame toast's gallery state); the inspector header's new trash button was reviewed in both themes.
- Rebase gate: `main` had not advanced (13j not landed) at Step 4 or before review; no rebase.

## Implementation notes (2026-12-08, `/audit current` fixes)

- **F-429 tree check.** `keepsTreeAfterCut` now compares the whole re-parsed tree, not only numbered elements: every element (untagged ones too: `script`, `style`, `title`, `textarea`) with namespace, tag, attributes and shifted start offset, comments, doctypes, under the same parents, and each run of adjacent text as its decoded value (the old text minus the whitespace the cut took, `\r\n` read as one `\n`). A cut that moves text or an untagged element into another parent, joins text into a new reference (`&am` + `p;`) or tag (`<` + `/p>`), or leaves a newline a `<pre>` drops, is refused `not-removable`. No separate boundary check was needed: the decoded-text comparison covers both joins.
- **F-430 forged delete.** The transient-activation check in `pageKeys.svelte.ts` is gone; `element-delete` travels only over the key port (Data / contracts). Browser test: a design that, from the moment the user's click focuses the frame, posts window `cd:key`, dispatches synthetic Backspace / Delete, forges `cd:ready` and sends on any port its capture listener sees, deletes nothing; a real Backspace afterwards does. `runtime.test.ts` pins two `.postMessage(` sends and three `event.source !== host` checks. The architecture diagram's Chrome → Frames edge reads `cd:*`: no render needed.
- **F-431 toast Undo.** The toast's undo step carries `expectedHash` (the toast's hash); `nextSend` drops it with "Not undone: the frame changed after the delete." when the frame's hash moved (a draft saved on blur by the same click goes first).
- **F-432 label, F-433 refused delete.** The label rides on the delete commit (`EditCommit` delete variant gains `label`) and comes back in `deleteDone`; a refused delete reloads no frame (it has no preview); waiting text and style edits still reload theirs.
- **F-434 pan latch.** `pendingPan` carries the source number; the frame's next `cd:pick` ends it and pans only when it is that number, not a re-post, with a non-empty box (`repickPanRect`); the frame's next `cd:ready` clears it.
- **F-435 (invalid).** A per-stop `hasEditPick` was tried and reverted: 13l pins the panel-wide rule (`frameActions.spec.ts` "Backspace on a stop in Edit with a pick posts nothing"). No behavior change.
- **F-436 wholly-in-view rule.** `boxWhollyOnScreen` (`stageGeometry.ts`, false without a view or a measured viewport) replaces `CanvasState.#boxInView`'s inline math; `revealBox` also returns early on an unmeasured viewport.
- **F-437..F-442 (close-out).** F-437 system map header names 13m (closed). F-438 "artboard" in the conflict and too-large copy: owned by 13j, open until it lands. F-439 (late `cd:pick` from the previous document), F-440 (the line rule and `white-space: pre`), F-441 (`lostTargetCount` up to 200 ms on the host) are recorded `ponytail:` limits; F-442 nits kept. F-439..F-442 accepted: Bombic accepted 2026-12-08 (explicit, in chat).
- **F-435 (accepted).** Bombic decided 2026-12-08: keep 13l's panel-wide rule.

## Implementation notes (2026-12-08, re-review fixes)

- **F-443 key port once per load.** First fix: the chrome armed the iframe before setting `src` and sent `cd:key-port` only on the first `cd:ready`. The re-review showed a design `<head>` script could still catch that later `cd:key-port` after replacing its document. Final fix: the port travels the other way. The runtime transfers it with its own `cd:ready` (before any design script), the bridge takes it only from the armed first `cd:ready` and counts it once the runtime answers a probe, and `cd:key-port` and `keyPort.ts` are gone. A frame with no live port (a stale `cd:ready` took the arm) reloads once on the window copy of a real delete. Browser tests: a late `document.open`, a blob: self-navigation and a first-parse `document.open` in `<head>`, each forging `cd:ready` with its own answering port, delete nothing; an Agent-write reload then deletes on a real Backspace; a stale `cd:ready` with a dead port makes the first Backspace reload the frame and the next one delete. Probe: accepting a port from an unarmed `cd:ready` fails all three route tests.
- **F-447 arm by blob URL.** The second F-443 fix took the first `cd:ready` after the arm, which the previous document (live until the new blob commits) could win by spamming `cd:ready` with its own port. Now `Frame.svelte` arms with the blob URL and the runtime's `cd:ready` carries `url: location.href`; only a match takes the port. That also makes a stale `cd:ready` harmless, so the probe, the live-port tracking, the window copy of a delete and the reload-once fallback (`reloadForKeyPort`) are deleted: no legitimate path ends without a port (the new document's runtime always posts the matching `cd:ready` first, and a second `src` before it commits re-arms with the newer URL). Browser test: "the previous document cannot take the reload key port by spamming cd:ready" (1 ms spam of forged `cd:ready` with its own port, the real pick and deletes during an Agent-write reload; nothing is deleted; a real Backspace afterwards deletes). The stale-`cd:ready` reload test is dropped with its machinery. Probe: arming without the URL check fails it (2/2 runs).
- **F-444** `isPortOnlyKey` is exported from `elementDelete.ts` and unit-tested. **F-445** `edit-mode.md` (a delete reloads the frame) and the system map's 9c sequence and prose (delete variant, `comments.json` read before the write, `lostComments`). **F-446** this spec's Status, Step 4 Done-when, Files / areas and these notes.

## Open questions

None block the build. Choices made here that Bombic may overrule (reversible, no persisted-data or interop change):

- The line rule (Step 1, item 4): a delete also removes the element's own line when it stood alone on it, so no blank indented line is left (not inside `pre` / `listing`). Alternative: cut the exact tag range only.
- Resolved comments are not counted in "comments lost their target"; ancestors and shifted siblings are not counted either (only the element and what is inside it).
- The identical-neighbour comment case is a recorded limit, not a stale flag (the plan allows either).
- The stage viewport (focus on the empty stage with an Edit pick) is not a delete zone; only the frame and its stop are.
- Forged-delete guard: since the audit (F-430, F-443), a MessagePort the runtime transfers with its `cd:ready`, taken only when that `cd:ready`'s `url` is the blob URL the chrome just loaded, sent on only for a trusted keydown, plus the tag check; the first build's transient-activation check is gone.
- Focus after every delete goes to the frame's iframe (also from a stop), so a double `Backspace` on a stop never deletes the frame.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":47045,"specSha256":"e46afc1c309437569e0f19de095b0f6ad14db5793acd61fa03f58b368ab14204","branch":"refs/heads/feature/delete-element","head":"1dd8ccc1f527cc05b7e65030332a3b77cf5367fb","baseRef":"refs/heads/main","baseCommit":"c28b3bccc767ce249078fb08a49df79943891d25","sourceTree":"4688c207af8847e0e72ade2dc4948d82477ae6c3","landing":"local-merge","absentOptional":[]} -->

## Findings

### 13m/F-429 [P2] closed - A delete could move following text or untagged elements into another parent

**File:** src/disk/artboardEdit.ts (`keepsTreeAfterCut`)
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** The structure check compared only numbered elements, so a cut that let the parser re-nest text (`<section><p>Intro<div>b</div>\n tail</section>`: the tail moves into the `p`) or an untagged element (`textarea`) passed, and text around the cut could join into a new reference (`&am` + `p;`) or a new end tag (`<` + `/p>`). The file then renders differently beyond the deleted element.
**Suggested fix:** Compare the whole tree (all nodes, parents, decoded text); refuse joins that form a reference or tag.
**Resolution:** `keepsTreeAfterCut` compares token lists of the old tree minus the element and the re-parsed result: every element (untagged too) with namespace, tag, attributes and shifted offset, comments, doctypes, depth, and each run of adjacent text as its decoded value (old text minus the cut whitespace). The decoded-text compare covers the `&` and `<` joins and a newline a `<pre>` would drop; no separate boundary rule. Tests: `artboardEdit.test.ts` "a delete that would re-nest what follows is refused" (both probe cases, both joins, the `<pre>` case, and two joins that must stay allowed). Probe: ignoring text in the compare fails it.

### 13m/F-430 [P2] closed - A design script could forge a delete within the activation window after a click

**File:** src/webview/pageKeys.svelte.ts (`element-delete` action); src/webview/frame/runtime.ts; src/webview/hostBridge.svelte.ts
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** The guard was `navigator.userActivation.isActive` in the chrome. Every Edit pick is a click, which activates the chrome for about 5 s, so a design script posting `cd:key {element-delete}` on a timer deleted the picked element.
**Suggested fix:** Authenticate forwarded keys: a MessagePort handed to the runtime after `cd:ready`, taken with `stopImmediatePropagation`, sent on only for `event.isTrusted`.
**Resolution:** New `frame/keyPort.ts`: the runtime's capture `message` listener (installed before any design script) takes the chrome's `cd:key-port` MessagePort only from the captured parent and stops the event; the keydown listener sends `element-delete` only on that port and only when `event.isTrusted`. `hostBridge.svelte.ts` opens a new channel on each `cd:ready` (closing the old port), accepts only `cd:key {element-delete}` on it, and drops a window `cd:key {element-delete}`. The activation check is gone. Recorded ceiling (`ponytail:` in `keyPort.ts`): a design that rewrites the frame's built-in prototypes. System map (Runtime map edge, Message contract `cd:key` and new `cd:key-port` rows), spec Data / contracts and `runtime.test.ts` pins updated. Test: `deleteElement.spec.ts` "a design script cannot forge a delete, even right after a real click" (window `cd:key`, synthetic keydowns, a forged `cd:ready`, a capture listener sending on any port; then a real Backspace deletes). Probe: accepting the window-path `element-delete` fails it. Re-review: the port could still be taken by a design that replaced its document and forged `cd:ready`; fixed under F-443: the runtime now transfers the port with its own `cd:ready`, and `keyPort.ts` / `cd:key-port` are gone.

### 13m/F-431 [P2] closed - The toast's Undo could undo a save made after the delete

**File:** src/webview/editState.svelte.ts (`undoDeleteToast`); src/webview/editRequests.ts (`nextSend`)
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** The toast enqueued a plain undo step. With a text draft open on another element of the same frame, the click on Undo blurs the field first, its save goes out, and the undo then undoes that save while the element stays deleted.
**Suggested fix:** The step carries the toast's hash; drop it when the frame's hash differs.
**Resolution:** Steps take an optional `expectedHash`; the toast passes its hash; `nextSend` drops a step whose frame no longer holds it with "Not undone: the frame changed after the delete." Tests: `editRequests.test.ts` "the toast Undo step goes only while the frame holds the delete hash"; browser `deleteElement.spec.ts` "the toast Undo after a draft saved on blur does not undo that save". Probe: dropping the hash check fails the unit test.

### 13m/F-432 [P3] closed - A second delete in flight took over the first one's toast label

**File:** src/webview/editState.svelte.ts (`#deleteLabel`)
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** One panel-wide label field: with delete A in flight and delete B queued, A's toast named B.
**Suggested fix:** Carry the label on the commit and back in the answer step.
**Resolution:** The delete commit carries `label`; `deleteDone` returns it; `#deleteLabel` is gone. Test: `editRequests.test.ts` "two deletes in a row each keep their own label". P3, no re-review.

### 13m/F-433 [P3] closed - A refused delete reloaded its frame for no preview

**File:** src/webview/editRequests.ts (`answerEdit`)
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** A refusal reloads frames whose previews must go; a delete has none, so the frame reloaded (scroll and state reset) for nothing.
**Suggested fix:** Leave deletes out of `reloadFrameIds`.
**Resolution:** Only non-delete edits (in flight or waiting) name frames to reload. Test: `editRequests.test.ts` "a refused delete reloads no frame; a waiting style edit still reloads its own". P3, no re-review.

### 13m/F-434 [P3] closed - A re-pick with no match left a pan armed for the user's next pick

**File:** src/webview/editState.svelte.ts (`#pendingPan`)
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** `cd:pick-source` with no match answers nothing, so `pendingPan` stayed until the user's next click pick, which then panned unexpectedly.
**Suggested fix:** Clear it on the next `cd:ready`, or match the answer.
**Resolution:** `pendingPan` carries the source number; the frame's next `cd:pick` ends it and pans only for that number, not a re-post, with a non-empty box (`repickPanRect`, `elementDelete.ts`); the frame's next `cd:ready` clears it. Test: `elementDelete.test.ts` "repickPanRect: only the restored number, not a re-post, with a non-empty box". P3, no re-review.

### 13m/F-435 [P3] accepted - Backspace on another frame's stop does nothing while this frame holds a pick

**File:** src/webview/Stage.svelte (`handleLabelKeydown`)
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** `hasEditPick` is panel-wide, so on frame B's stop with an Edit pick in A, neither `frame-delete` nor `element-delete` acts.
**Suggested fix:** Per-stop `hasEditPick` (the pick's frame is the stop's).
**Resolution:** Not a 13m defect: the panel-wide rule is 13l's shipped decision (13l spec: `applies` refuses `frame-delete` whenever there is an Edit pick; `frameActions.spec.ts` "Backspace on a stop in Edit with a pick posts nothing" pins exactly this case, pick in `b`, Backspace on `a`'s stop). A per-stop fix was tried and that shipped test failed, so it was reverted; 13m keeps 13l's rule (its spec: "frame-delete already applies only without one"). Changing it is a product decision for Bombic (it would let Backspace delete a whole frame during an Edit session), not an audit fix. Bombic decided 2026-12-08: keep current behaviour (13l rule).

### 13m/F-436 [P3] closed - The delete's in-view rule lacked the unmeasured-viewport guard and twinned stage math

**File:** src/webview/canvasState.svelte.ts (`#boxInView`, `revealBox`)
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** `revealFrame` returns early on a 0x0 viewport; `revealBox` did not (its jump was a no-op only because `commitStageView` also guards), and the wholly-in-view rule sat inline in `CanvasState` beside `framesOnScreen` in `stageGeometry.ts`.
**Suggested fix:** Same guard; move the rule into `stageGeometry.ts`.
**Resolution:** `boxWhollyOnScreen` in `stageGeometry.ts` (false without a view or a measured viewport) is the one wholly-in-view rule (rule 08 catalog); `revealBox` returns early on an unmeasured viewport. Test: `stageGeometry.test.ts` "boxWhollyOnScreen: inside or on the edges is in; past any edge, no view or no viewport is out". P3, no re-review.

### 13m/F-437 [P3] closed - System map "Last verified" header still named 13f2

**File:** blueprint/context/system-map.md:10
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The header is the map's changelog; 13m changed a message contract and a host read.
**Suggested fix:** Add a 13m clause.
**Resolution:** 13m clause added (delete variant, `comments.json` read, `lostComments`, `cd:pick-source`, `cd:key-port`, `element-delete` over the port). Read-checked. P3, no re-review.

### 13m/F-438 [P3] closed - Delete-path copy still says "artboard" (conflict, too-large)

**File:** src/host/panelRequestCopy.ts ("This artboard changed on disk..."); src/disk/errors.ts `EDIT_REFUSED_MESSAGES['too-large']`
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** A delete's conflict or size refusal shows "artboard" where the panel now says "frame". Pre-existing strings shared by every Edit save.
**Suggested fix:** Reword to "frame".
**Resolution:** Owned by 13j: its spec Step 4 table rewrites both strings (`panelRequestCopy.ts` → "This frame changed on disk...", `too-large` → "This frame is too large to edit here...") and adds a vocabulary test. Not edited here to avoid a conflicting edit; closes when 13j lands. Every string 13m added says "element", "frame" or "canvas". Closed 2026-12-08 on the 13m rebase onto 13j (`c28b3bc`): both strings now say "frame".

### 13m/F-439 [P3] accepted - A late cd:pick from the previous document gets the new document version

**File:** src/webview/hostBridge.svelte.ts (frame message route)
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** A `cd:pick` from the old document landing after `reloadFrame` bumped the version carries old numbers; a delete of it is caught by the edit core's tag check unless the neighbour has the same tag (an `li`). One undo step restores it.
**Suggested fix:** A document id on frame messages.
**Resolution:** Recorded limit (Bombic's fix-pass rule: nits with a known ceiling are recorded with `ponytail:`): the shipped `ponytail:` at the frame route now names a late `cd:pick` and the same upgrade path. Bombic accepted 2026-12-08 (explicit, in chat).

### 13m/F-440 [P3] accepted - The line rule removes a newline that CSS `white-space: pre` renders

**File:** src/disk/artboardEdit.ts (`cutRange`)
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Only `pre` / `listing` parents keep exact ranges; an element styled `white-space: pre` loses a visible line break with the deleted element.
**Suggested fix:** None cheap: the disk side cannot see computed style.
**Resolution:** Recorded limit: `ponytail:` on `cutRange` (upgrade path: the frame reports the parent's computed white-space with the pick). Bombic accepted 2026-12-08 (explicit, in chat).

### 13m/F-441 [P3] accepted - lostTargetCount can block the extension host up to 200 ms per delete

**File:** src/host/panelEdit.ts (`deletedCommentCount`)
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Synchronous selector matching over many open comments runs on the host until `CHECK_BUDGET_MS`.
**Suggested fix:** A `ponytail:` at the call site.
**Resolution:** Recorded limit: `ponytail:` at the call site (upgrade path: count in a worker). Bombic accepted 2026-12-08 (explicit, in chat).

### 13m/F-442 [P3] accepted - Close-out nits: redundant null check after deleteRefusal; Edit hint on refusable picks

**File:** src/webview/editState.svelte.ts (`handleDelete`); src/webview/shortcuts.ts (`hintRows`)
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** `sourceNumber == null` after `deleteRefusal` and `refusal ?? ''` read as redundant; the Edit hint lists "⌫ delete" for a page or un-numbered pick, where the key shows the refusal copy.
**Suggested fix:** A small type guard; hide the hint for refusable picks.
**Resolution:** Kept: the null check is the type narrowing for `sourceNumber` (one line), and the hint names a key that does answer (with the refusal copy); hiding it needs a new Stage prop that 13j's parallel `Stage.svelte` edits would conflict with. The third nit (a second in-view rule) is fixed under F-436. Bombic accepted 2026-12-08 (explicit, in chat).

### 13m/F-443 [P2] closed - A design that replaces its document could take a new key port and forge a delete

**File:** src/webview/hostBridge.svelte.ts (`openKeyPort`); src/webview/Frame.svelte
**Found:** 2026-12-08 by /audit re-review (scope: current; lenses: security) (found by: Opus re-review; confirmed by probe)
**Why it matters:** The bridge opened a new key port on every `cd:ready` from a frame's window. A design that wiped the runtime's capture listener with `document.open()`/`write`, or navigated itself to a blob: URL, then posted `cd:ready` from the same WindowProxy, received the new port and sent `element-delete` on it (F-430's guard bypassed).
**Suggested fix:** Hand a port only once per frame load the chrome itself started.
**Resolution:** First fix (arm the iframe before `src`, send `cd:key-port` only on the first `cd:ready`) left a hole the re-review found: a design `<head>` script that replaced its document right after the runtime's `cd:ready` caught the chrome's later `cd:key-port` in its own listener. Final fix: no port is sent into the frame. `runtime.ts` creates a `MessageChannel`, keeps `port1` and transfers `port2` with its own `cd:ready`, posted before any design script runs. `hostBridge.svelte.ts` takes a port only from the first `cd:ready` after `Frame.svelte` armed the iframe (`armKeyPort`, which also drops the old load's port), probes it, and counts it live once the runtime answers; it accepts `element-delete` only on a live port. `cd:key-port` and `frame/keyPort.ts` are removed. A `cd:ready` still in flight from the previous document takes the arm with a dead port that never answers. The runtime's window copy of a real delete then makes the bridge reload that frame once (Edit only, `DesignPage.reloadForKeyPort`), so Backspace no longer fails silently. `ponytail:` in `hostBridge.svelte.ts` (a design can post the window copy: it only reloads its own frame, once until a live port lands) and `runtime.ts` (rewritten built-in prototypes). System map (Runtime map edge, `cd:ready` and `cd:key` rows) updated; architecture review recorded. Tests: `deleteElement.spec.ts` "a design that replaces its document by a late document.open / a blob: self-navigation gets no key port; a reload does" and "a design that calls document.open in its first parse gets no key port" (each forges `cd:ready` with its own answering port; then an Agent-write reload deletes on a real Backspace), and "a frame whose load lost its key port to a stale cd:ready reloads once on Backspace". Probe: accepting a port from an unarmed `cd:ready` fails all three route tests. Superseded in part by F-447: the bridge now takes the port only for the armed blob URL; the probe, live-port tracking, window copy and reload-once fallback are deleted.

### 13m/F-444 [P3] closed - The window-path drop of element-delete had no unit guard

**File:** src/webview/hostBridge.svelte.ts (`isPortOnlyKey`)
**Found:** 2026-12-08 by /audit re-review (scope: current; lenses: tests)
**Why it matters:** Only a browser test covered the rule that a window `cd:key {element-delete}` is dropped; the rule sat private in a `.svelte.ts` module.
**Suggested fix:** Export a pure `isPortOnlyKey` and unit-test it.
**Resolution:** `isPortOnlyKey` moved to `elementDelete.ts` (the pure 13m rules) and is imported by the bridge. Test: `elementDelete.test.ts` "isPortOnlyKey: only cd:key element-delete; the bridge drops it from the window path". The once-per-load rule is element state (a `WeakSet` armed by `Frame.svelte`), guarded by the F-443 browser tests. P3, no re-review.

### 13m/F-445 [P3] closed - Docs missed the delete's reload and the 9c delete variant

**File:** docs/edit-mode.md ("What a save writes"); blueprint/context/system-map.md ("Panel edit message (9c)")
**Found:** 2026-12-08 by /audit re-review (scope: current; lenses: docs)
**Why it matters:** `edit-mode.md` said your own save does not reload the frame, but a delete does; the 9c sequence showed neither the delete variant, the `comments.json` read before the write nor `lostComments` on the answer.
**Suggested fix:** Say a delete reloads; add the delete variant to the 9c sequence and prose.
**Resolution:** `edit-mode.md`: "Your own text or style save does not reload the frame; a delete does." System map 9c: the request shows `field: 'delete', tagName`, an `opt delete` read of `comments.json`, `lostComments?` on the answer, and a prose bullet (read before the write, when the count is absent, the chrome reloads on a delete's answer). `check-architecture` green (the section is not watched). P3, no re-review.

### 13m/F-446 [P3] closed - Spec housekeeping after the audit

**File:** blueprint/context/current-feature.md
**Found:** 2026-12-08 by /audit re-review (scope: current; lenses: docs)
**Why it matters:** The Status line predated the audit, the Step 4 Done-when still asked for the userActivation check, Files / areas said `runtime.ts` was untouched and missed `keyPort.ts` and `hostBridge.svelte.ts`, and the audit-fix notes stopped at F-436.
**Suggested fix:** Update those lines.
**Resolution:** Status line carries the post-audit counts and next `/complete`; the userActivation sentence is marked superseded (F-430, F-443); Files / areas lists `runtime.ts` (additive), `keyPort.ts` (new), `hostBridge.svelte.ts` and `Frame.svelte`; the audit-fix notes add F-437..F-446. P3, no re-review.

### 13m/F-447 [P2] closed - The previous document could take the reload's key port by spamming cd:ready

**File:** src/webview/hostBridge.svelte.ts (`takeKeyPort`, `armKeyPort`); src/webview/Frame.svelte; src/webview/frame/runtime.ts; src/webview/frame/frameMessageSchema.ts
**Found:** 2026-12-08 by /audit re-review (scope: current; lenses: security) (found by: fresh re-review)
**Why it matters:** `armKeyPort` runs, then `iframe.src` is set, but document N stays live with the same `contentWindow` until the new blob commits. A hostile N posting `cd:ready` with its own port every 1 ms took the arm, answered the probe and sent `element-delete` on its own port before the commit. A stale real `cd:ready` from a live N could likewise make a dead port count as live, so Backspace went silently dead.
**Suggested fix:** Arm with the blob URL; the runtime's `cd:ready` carries `url: location.href`; take the arm only on a match.
**Resolution:** `Frame.svelte` calls `armKeyPort(iframe, blobUrl)`; the runtime posts `{type: 'cd:ready', url: location.href}` (schema: optional `url`, at most 2048 units); `takeKeyPort` takes the transferred port only when `url` equals the armed URL, once per arm. A design cannot learn the new blob URL (the chrome makes it; the opaque-origin frame cannot read the chrome), and N's own URL is the old blob. The probe, `liveKeyPorts`, `keyPortReloads`, the runtime's window copy of a delete and `onKeyPortMissing` / `reloadForKeyPort` are deleted: no legitimate path ends without a port. System map `cd:ready` and `cd:key` rows updated; architecture review recorded. Tests: `deleteElement.spec.ts` "the previous document cannot take the reload key port by spamming cd:ready" (then a real Backspace deletes); `frameMessageSchema.test.ts` parses `url` and rejects an over-long or non-string one; `runtime.test.ts` pins three `.postMessage(` sends. Probe: arming without the URL check fails the spam test (2/2 runs). Fresh re-review (Sonnet 5.5) 2026-12-08: PASS, no P0-P2; its two P3s (stale probe comment and probe answer in the forged test script) fixed.

## Try it now

In Cursor (F5, `fixtures/dev-workspace`), on a page with a frame:

1. Press `E` for Edit, click a section in a frame, press Backspace. The section disappears, a toast says "Deleted section.<class>" with Undo, and the file on disk differs only by the removed lines.
2. Press Backspace again right away: nothing else is deleted (the frame stays).
3. Click Undo in the toast (or Cmd+Z): the section comes back, is selected again, and the canvas pans to it if it was off-screen.
4. Select an element, focus a select in the inspector, press Backspace: nothing is deleted.
5. Select an element, Tab to its frame's title, press Backspace: the element is deleted, not the frame. With no selection, Backspace on the title deletes the frame (13l).
6. Try to delete `<body>` or a list item with no `</li>`: the panel says it cannot be deleted here.
