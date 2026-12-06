# Feature: Keyboard model in the panel (13g1)

**From build-plan:** feature 13g1 (13g split on 2026-12-06; 13g2 deferred, see the last section)
**Build attempt:** 1
**Status:** verified (steps 1-8 implemented, verified and audited, F-241 to F-263; step 9 F5 pending — batched F5 on main)
**Branch:** feature/keyboard-model

## Goal

The Vibeboard panel gets one keyboard model (LT-7, part 1). One key table drives the chrome's key handler, the frame runtime's forward list, every tooltip and `aria-keyshortcuts`, and a `?` shortcut sheet. Keys act by focus zone, Escape steps back one level per press, the stage is one tab stop with roving focus between frames, and Enter on a frame enters it or picks its first element, so Edit works with no mouse. A native `Vibeboard: Go to...` QuickPick and palette commands (pages, frames, toolbar) follow in 13g2. Later items (13j-13o) add rows to this table; they never pick keys alone.

Source: `blueprint/build-plan.md` 13g and `blueprint/reference/0.5.2-quality-of-life-plan.md` (13g, D7, D22-D25; all proposals). Bombic approved every decision as recommended on 2026-12-06 16:31 (Decisions, below). Revised once by `/feature-review-fix` after the Breaker (Opus 5.5) and Literalist (Sonnet 5.5) reviews.

### Split (S1, approved 2026-12-06 16:31)

- **13g1. Keyboard model in the panel** (this spec, steps 1-9): key table, zones, Escape ladder, mode / zoom / navigation / panel / sheet keys, undo from the stage, roving stage focus, Enter to pick, sibling keys, contextual Edit hint, tooltips, and the F5 checks for those keys. Webview only (chrome + frame runtime); no host, `package.json` or disk change.
- **13g2. Go to and palette commands** (steps 10-14, kept verbatim under "Deferred to 13g2" at the end for its `/feature`): `vibeboard.goTo` QuickPick, the `G` key, `Cmd/Ctrl+Shift+O`, palette commands for the toolbar, `vibeboard.openPage` in the palette. Host plus three host ↔ chrome messages; builds on 13g1's table and frame-reveal path. The `go-to` and `copy-open-comments` rows are added to the table in 13g2, not before. The build plan lists 13g2 after 13h; 13j / 13k / 13m / 13o need only 13g1.

## In scope

**13g1 (panel, webview only)**

- **One key table**: `src/webview/frame/forwardKeys.ts` (tiny, DOM-free, zod-free: row ids, key matchers, forwarded modes; the only part the frame runtime imports) and `src/webview/shortcuts.ts` (builds on it: scopes, applies-when rules, labels, sheet groups, hints, the chrome matcher, the Escape ladder). Together the single source for the chrome handler, the runtime forward list, tooltips (`Edit (E)`), `aria-keyshortcuts`, the `?` sheet and the Edit hint. Rows and types in Data / contracts.
- **Focus zones** (D22, refined):
  - (a) **Text entry and open overlays**: `input`, `textarea`, `select`, contenteditable, and focus inside an open Pages menu, comment thread, add-comment popover or the shortcut sheet. No table row fires; the field or overlay owns its keys. In an inspector text field, Esc reverts that field's draft and puts focus in the picked element's frame, pick kept.
  - (b) **Stage zone**: chrome focus outside (a), or focus inside a frame in Edit or Comment. Rows fire by scope: `anywhere` rows from any such focus, `frame-stop` rows only on a frame's stop (its stage label, handled by Stage), `in-frame` rows only inside the frame (handled by the runtime).
  - (c) **Interact frame**: the design owns the keyboard; only `C` and `Esc` reach the chrome.
- **Escape ladder** (D23), one rung per press: (1) an open menu, popover, thread or the sheet closes (owners shipped; the sheet new); an open add-comment popover is also cancelled by a chrome Esc after focus left it (shipped rule, now `escapeStep`'s `cancel-draft`); (2) a text field: an inspector field reverts (new), a composer or rename field cancels (shipped); (3) a running pointer or keyboard frame gesture cancels; (4) a selected element in Edit is deselected, mode kept; (5) Edit or Comment returns to Interact; (6) focus inside an Interact frame goes back to that frame's stop.
- **Shortcut keys** (D24): `V` / `E` / `C` modes, `Shift+C` comments panel, `Shift+1` fit all, `Shift+2` zoom to selection, `Shift+0` 100%, `+` (and `=`) / `-` zoom step, `N` / `Shift+N` next / previous frame, `?` sheet, Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z from the stage in any mode when the last change was an own edit, arrows and Shift+arrows nudge (shipped, now on the one frame stop), `Alt+←/→` frame width, `Enter` on a frame stop, in-frame `↑` / `↓` parent / child (shipped; `↓` now also descends when there is no trail) and, in Edit, `←` / `→` previous / next sibling (new).
- **Roving stage focus**: live iframes leave the sequential Tab order (entered by Enter or a click); the stage's frames are one tab stop (the roving frame's label); resize handles leave the tab order and the accessibility tree (width by `Alt+←/→`); `N` / `Shift+N` move the stop in reading order (tiles included) and the view follows; the stage's focus fallback lands on the stop. Tab order on the stage: the stop, then the pins (shipped tab stops), then out.
- **Enter on a frame stop**: Interact: focus enters the design. Edit or Comment: focus enters the frame and its first element is picked (new chrome → frame `cd:pick-first`), so a keyboard-only user can select, step and edit.
- **`?` shortcut sheet**: a native modal `<dialog>` listing every keyed table row, grouped; Esc or Close closes it and focus returns where it was.
- **Tooltips and `aria-keyshortcuts` from the table** on Interact, Edit, Comment, Fit all, the zoom select, the comments toggle and the inspector's Undo / Redo (control map in step 4).
- **Contextual Edit hint**: with an Edit pick the stage hint reads "↑↓ parent / child · ←→ sibling · Esc deselect", built from the table's hint rows (13m and 13n add theirs). It also shows while focus is in the inspector, where the arrows do not step (accepted).

## Out of scope

- **Reload from disk** (palette command and stale-message action): 13h owns it (D4, D30). 13g2's command pattern leaves room; it does not add it.
- Delete (`Backspace` / `Delete`, 13m), Move earlier / later (`Alt+↑/↓`, 13n), rename (`F2`, 13l), panel resize keys (13k), middle-mouse pan (13j): their rows arrive with those items. `Alt+↑/↓` does nothing in 13g.
- Sibling steps from the add-comment popover (`←` / `→` move the caret there); keyboard picking in Comment uses Enter and the popover's shipped `↑` / `↓`. 13o may add it.
- The keyboard-only audit of every surface (13o) and the plan's later keyboard rows (Space-drag pan, arrow-key pan, `J` / `K`, scrubbing, multi-select, Follow agent).
- Any restyle of the toolbar or frame labels (13j); the toolbar's existing `C` `<kbd>` stays.
- Rebindable single keys: only Cmd/Ctrl chords go through `contributes.keybindings`; Cmd/Ctrl+Z stays the 9f in-webview handler.
- Any MCP tool, disk format, Agent-visible error code, frame sandbox, CSP or `SKILL.md` change.
- `ui/Field.svelte` (13i owns it): the inspector-field Escape is handled by the container, not the primitive.

## Build loop

Per `blueprint/config.json`: `workflow.stepReview: feature` (one review of the whole feature at the end), `checkpointCommits: disabled` (no commit before `/complete`).

Per step: read the files it names, write the code, run the step's narrow check. A rule module: `pnpm exec vp test <file>`. A Svelte change: Svelte MCP docs first, autofixer on every touched `.svelte` / `.svelte.ts` until clean, delegated to `svelte-file-editor` (rule 08). Browser behavior: `vp build -c vite.webview.config.ts`, then `playwright test -c tests/browser keyboard.spec.ts --grep "<test>"`. A step that adds or renames a cross-process message updates `blueprint/context/system-map.md` (Message contract table, Runtime map edge) and the type-pinned records in `src/webview/frame/frameMessages.test.ts` in that same step, because those tests and `scripts/check-architecture.mjs` fail otherwise; it then records the architecture review (`pnpm architecture:reviewed`, only after actually reviewing the map change) and runs `pnpm architecture:render` (needs GitHub access and a local Chrome: the implementing agent runs it on Bombic's machine; if it cannot, stop and ask Bombic to run it). Browser specs are expected green again from step 3 on (step 2 changes the `cd:key` wire values the chrome reads in step 3). After each part's last code step: `pnpm verify`, one full `pnpm test:browser`, and `pnpm gallery` once in Part 1 (the sheet is a new look). Mutation probes target the pure rule modules (`forwardKeys.ts`, `shortcuts.ts`, `pickPath.ts`, `undoRedo.ts`, `canvasLayout.ts`, `zoomChoices.ts`).

## Build steps

### Part 1 (13g1): keyboard model in the panel

1. **Key table and rules.** Add `src/webview/frame/forwardKeys.ts` (`FORWARD_ROWS`: id, key matcher, forwarded modes; `FRAME_FORWARD_IDS`; `frameForwardId(input)`) and `src/webview/shortcuts.ts` (`SHORTCUTS`, built on `FORWARD_ROWS` plus the chrome-only rows; `matchShortcut`, `escapeStep`, `shortcutTitle`, `ariaKeyshortcuts`, `sheetGroups`, `hintRows`; types in Data / contracts). Add `stepZoom({ zoom, direction })` to `zoomChoices.ts` (owner of the zoom presets) and `readingOrder(frames)` plus `nextFrameId({ frames, fromId, direction })` to `src/disk/canvasLayout.ts` (pure, already imported by both host and chrome; 13g2's host list reuses it).
   Done when: `forwardKeys.test.ts`, `shortcuts.test.ts`, `zoomChoices.test.ts` and `canvasLayout.test.ts` cover every row's keys and its non-matches (each extra modifier, repeat where the row forbids it, `isComposing`); `Shift+1` by `event.code` `Digit1` with `key` `!` (US) and `1` (AZERTY); precedence on overlapping layouts: de-DE Shift+Digit0 (`key` `=`) is `zoom-100`, de-CH Shift+Digit1 (`key` `+`) is `fit-all`; `?`, `+`, `=`, `-` by character with Shift ignored; a Caps Lock letter (`key` `N`, `shiftKey` false) matching `N`, not `Shift+N`; zone `'overlay'` matching nothing; an Interact frame forwarding only `C` and `Esc`; the popover-open rules; each ladder result in order; the `stepZoom` rule at, between and outside the presets and at both clamps; reading order with equal `y`, wrap at both ends and an unknown `fromId`. `pnpm exec vp test` green.

2. **Frame runtime forward list and the `cd:key` contract.** `frame/runtime.ts` replaces `frameKey` with `frameForwardId` and the frame's current mode (the last `cd:mode`, read through a getter `installCommentPicking` returns). `frameMessageSchema` `cd:key.key` becomes `z.enum(FRAME_FORWARD_IDS)`; `FRAME_KEYS` and `FrameKey` go. In Edit and Comment a forwarded key other than undo / redo is also blocked from the design (`preventDefault` + `stopImmediatePropagation`, in the same capture listener), as clicks already are; in Interact nothing is prevented (shipped). Editable origins inside the frame still forward nothing. Add chrome → frame `cd:pick-first` (no payload; `parseChromeFrameMessage` accepts it) and its handler in `commentPicking.ts`: in Edit or Comment, pick `firstRenderedChild(document.body)`, else the body as a page pick; `anchorOffset` = the centre of the picked element's box; descriptions reset as a click does; post `cd:pick` with `repost: false`; ignored in Interact. `firstRenderedChild` and `isRenderedElement` (not `script`, `style`, `template`, `noscript`; box width and height not both 0) live once in `commentPicking.ts` and serve step 8 too. Update `system-map.md` (`cd:key` row, the `cd:pick-first` row, the Runtime map `Chrome --> Frames` edge), `frameMessages.test.ts`'s `CHROME_TO_FRAME` record, `tests/browser/commentPopover.spec.ts` (asserts `{ key: 'c' }`, now `'mode-comment'`) and the architecture review / render (Build loop). Keep `runtime.test.ts` green: measure the runtime size; if `RUNTIME_SIZE_BUDGET` (39,925) is exceeded, re-baseline it to the measured size plus the same headroom with a `ponytail:` comment naming the delta; the `postToChrome(host, {` count stays 7 (the pick-first post reuses the existing pick post) or the count is updated with a comment.
   Done when: `frameMessageSchema.test.ts` accepts every `FRAME_FORWARD_IDS` value and rejects `'c'`, `'Escape'` and any other string; `frameMessages.test.ts` (guard and map names) and `runtime.test.ts` green; `pnpm run check` green.

3. **One chrome dispatcher.** `DesignPage.svelte` keeps one `onkeydowncapture` (rows with `phase: 'capture'`: undo / redo) and one `onkeydown` (every other `anywhere` row). Both first call `canvas.endSinkGesture()` (shipped: a keydown ends the scroll-sink gesture), then `matchShortcut` with the zone the container computes: `isTextEntry(target)` or focus inside `[data-cd-pages-menu]`, `[data-cd-comment-thread]`, `[data-cd-comment-popover]` or the sheet → `'overlay'`; otherwise `'chrome'` (a frame-stop label still yields `'chrome'` here: its own rows are matched by Stage first, step 7). The matched id goes to one dispatch map in `DesignPage` (id → state method). The dispatcher owns `preventDefault` for every handled id, and `stopPropagation` for capture ids (shipped undo behaviour). `handleFrameMessage` routes every `cd:key` id through the same map, accepted only when the sender holds focus (`document.activeElement === canvas.iframes.get(frameId)` and `document.hasFocus()`) and the current mode is in the row's forwarded modes. While the add-comment popover is open: every forwarded id is ignored, chrome mode rows (`mode-*`) do nothing, a chrome `escape` gives `cancel-draft` (`picker.handleCancel`, which already refuses while a create is pending), and the other rows act. Deleted: `CommentPicker.handleKeydown`, `handleFrameKey`, `commentPick.ts` `modeKeyAction` and its tests. `EditState.handleHistoryKeydown` is replaced by `EditState.handleHistoryKey(step)`, called by the dispatch map after the row matched and `historyKeyStep` allowed it. Stage's window Escape (pointer gesture cancel) moves to the capture phase and calls `preventDefault` only when a pointer gesture was captured and is now cancelled; otherwise the key passes on.
   Done when: the existing browser specs (`picking`, `commentPopover`, `editMode`, `stage`, `pins`, `pagesMenu`) stay green with `C`, `Esc` and Cmd/Ctrl+Z behaving as shipped, except Esc with an Edit pick, which now deselects first (specs updated in step 6); `keyboard.spec.ts` covers the popover-open rules (focus on the stop with an open popover: Esc cancels the draft, `V` does nothing).

4. **Mode, zoom, panel and sheet keys; tooltips.** Wire `mode-interact`, `mode-edit`, `mode-comment` (each through `picker.handleChooseMode`, so `E` and `C` toggle back as the buttons do), `comments-panel` (`comments.handleToggleCommentsPanel`), `fit-all` (`canvas.handleFit`), `zoom-100` (`canvas.handlePreset(1)`), `zoom-in` / `zoom-out` (`canvas.handlePreset(stepZoom(...))`, about the viewport centre), `zoom-selection` (`canvas.zoomToBox(box)`: target zoom `t` = `fitZoom(box)` clamped to `[MIN_STAGE_ZOOM, 2]`; view = `jumpStageView({ view: { ...view, zoom: t }, center: box centre, fitZoom: undefined, ... })`, so it can zoom in; the box is the Edit or Comment pick's frame-local `rect` plus its frame's origin, else (no pick, `rect: null`, or `fitZoom` undefined for a zero box) the stop's frame; nothing when there is no stop), `shortcuts` (opens the sheet; idempotent when already open). Add `ShortcutSheet.svelte` (view: native `<dialog>` opened with `showModal`, a heading, `sheetGroups` rows as `<kbd>` + text, a Close `Button`; Esc through the dialog's `cancel`; static copy, no `{@html}`). Control map (`title` from `shortcutTitle`, `aria-keyshortcuts` from `ariaKeyshortcuts`): Interact → `mode-interact`; Edit → `mode-edit`; Comment → `mode-comment`; Fit all → `fit-all`; zoom select → `zoom-in`, `zoom-out`, `zoom-100` (title "Zoom (+ / − / ⇧0)", `aria-keyshortcuts="Plus Minus Shift+0"`); comments toggle → `comments-panel` (`title` override; `label` keeps its count); inspector Undo / Redo → `undo` / `redo`. `platform` is read once in `DesignPage` (`/Mac/.test(navigator.userAgent)` → `'mac'`, else `'other'`) and passed down.
   Done when: each of these keys works from chrome focus in `keyboard.spec.ts`, Shift+2 zooms in from 50% on a small pick; the sheet lists exactly the keyed `SHORTCUTS` rows (the test compares rendered rows to the export) and returns focus to the element that had it; every mapped control's `title` and `aria-keyshortcuts` equal the table's (test over the control map).

5. **Undo / redo from the stage in any mode.** `undoRedo.ts`: `historyKeyStep({ step, mode, canStep })` (the chord itself is matched by the table now): Edit → the step, always (shipped: even with nothing to step); Interact and Comment → the step only when `canStep`, else `undefined` and the key is not prevented, so it goes on to the editor. `forwardedHistoryStep` accepts Edit and Comment (an Interact frame forwards no undo). History target and queue unchanged. Update `.claude/rules/02-mcp-webview.md` ("`cd:key` undo / redo counts only in Edit mode") to the new rule.
   Done when: `undoRedo.test.ts` covers three modes × can / cannot step × chrome / forwarded; `keyboard.spec.ts` undoes an own edit after switching to Interact, and a Cmd/Ctrl+Z in Interact with nothing to undo is not prevented.

6. **Escape ladder.** Rungs 4-6 through `escapeStep`: (4) an Edit pick → `picker.clearPick()` (new public method over the existing `clearPick` step), mode kept; when focus was inside the inspector it moves to that frame's stop. (5) mode → Interact (shipped `#setMode`). (6) a forwarded `escape` from an Interact frame that holds focus → that frame's stop. Rung 2 for inspector text fields: the bubble dispatcher sees Esc from `[data-cd-inspector] [data-cd-field]` (zone `'overlay'`, special-cased before the no-op), calls `edit.revertField(field)` (new: drop that field's draft with its preview reverted, before focus moves, so the blur commit finds no draft), then focuses the picked frame's iframe; the pick stays. A field with no draft only moves focus. Update the `editMode.spec.ts` / `picking.spec.ts` cases that expected Esc with a pick to leave Edit.
   Done when: `keyboard.spec.ts` walks the ladder from an Edit pick with focus in the frame (deselect, Interact, back to the stop), from the stop with no gesture (Esc leaves Edit), from a running keyboard nudge (Esc cancels only the nudge), and from a drafted inspector field (value reverted in the frame and the field, no `artboard:edit` posted, pick kept, focus in the frame).

7. **Roving stage focus, Enter and width keys.** `Frame.svelte`: live iframes get `tabindex="-1"` (out of sequential Tab order; `focus()` still works). `Stage.svelte`: only the stop frame's label has `tabindex="0"`, the rest `-1`. `CanvasState` owns `stopId`: the last frame whose label was focused, that was picked in, or revealed; else the active artboard's frame; else the first in reading order; re-chosen the same way when its frame leaves. Resize handles: no `tabindex`, no `role`, `aria-hidden="true"` (pointer only). The label's accessible name gives its width ("Frame Pricing, 1280 px wide", replacing "Move frame Pricing"; specs that query the old name are updated) and its `aria-keyshortcuts` lists Enter, the arrows and `Alt+ArrowLeft Alt+ArrowRight`. The label's `onkeydown` calls `matchShortcut` with zone `'frame-stop'` first: `frame-nudge` and `frame-width` go to `StageGestures` (which records the held-key gesture's `kind`, `'move'` or `'resize'`, at its first keydown and uses that kind for every keyup, blur and Escape of that hold; releasing Alt mid-hold does not switch kinds), `frame-enter` calls Stage's `onFrameEnter(id)` callback (DesignPage: a tile → nothing; Interact → `iframe.focus()`; Edit or Comment → `iframe.focus()` then `cd:pick-first`); an unmatched key bubbles to the window dispatcher. The label's Escape calls `preventDefault` only when a held keyboard gesture was running and is now cancelled. `next-frame` / `prev-frame`: `nextFrameId` in reading order (wrapping), then `canvas.revealFrame(id)` (new; the one frame-reveal path: centre the frame with `jumpStageView`, zoom lowered only when the frame would not fit), then move the stop and focus its label through Stage's `focusStop(id)`, which skips the shipped `revealFocused` pan for that focus (the view is already placed). `Stage.focusViewport` focuses the stop when one exists, else the viewport (pins and the thread already call it).
   Done when: `keyboard.spec.ts` proves the Tab order (into the stop, then each pin, then out; no stop inside an iframe's design); `N` / `Shift+N` visit every frame, tiles included, in reading order with the view following and one pan per press; Enter enters an Interact frame (a keydown reaches the design's listener) and picks the first element in Edit (the inspector shows it) and Comment (the popover opens); `Alt+→` widens by 8 and posts one `frame:place` with the new width; the `stage.spec.ts` keyboard-resize cases move from the handle to the label.

8. **Sibling and descend keys; contextual hint.** `pickPath.ts`: `stepToSibling<T>({ path, siblingOf, forward })` with `siblingOf: (element: T, forward: boolean) => T | null` (the caller's callback already skips non-rendered elements via `isRenderedElement`); result `[sibling]`, or `path` unchanged at either end (no wrap) or at the root. `stepToChild<T>({ path, firstChildOf })` with `firstChildOf: (element: T) => T | null`: with a trail (`length > 1`) it pops as today; without one it returns `[child]` from `firstChildOf`, or `path` unchanged. `commentPicking.ts` adds `ArrowLeft` / `ArrowRight` to `BLOCKED_KEYS`, steps siblings on plain presses in Edit only, and after a sibling or descend step resets `anchorOffset` to the new element's box centre. `Stage.svelte` takes `hasPick` and builds the Edit hint from `hintRows`: with a pick "↑↓ parent / child · ←→ sibling · Esc deselect"; without, the shipped "Click an element to edit · Esc to leave".
   Done when: `pickPath.test.ts` covers sibling steps (first, last, skipped by the callback, root) and descend (with and without a trail, `↓` after descend not popping back up); `keyboard.spec.ts` steps siblings in a three-child hero and sees the hint change. Then `pnpm verify`, full `pnpm test:browser` and `pnpm gallery` green.

9. **13g1 F5 checks (Cursor and VS Code, recorded in Notes for the AI before `/complete`).** Single keys (`V`, `E`, `C`, `N`, `?`, `Shift+1`, `+`) reach the chrome and no editor binding swallows them; `Alt+←/→` on a stop widens the frame and does **not** also run the editor's Navigate Back / Forward (VS Code binds Alt+Left/Right on Windows and Linux); `iframe.focus()` from the chrome puts keyboard focus in Cursor's out-of-process blob frame (Enter, the inspector Escape, Esc rung 6), and `document.hasFocus()` is true in the chrome while that frame holds focus.
   Done when: each check is recorded pass or fail with the editor version. A swallowed or double-acting `Alt+←/→` stops the build for Bombic's choice of the fallback chord (D31); any other fail becomes a spec change or a `/fix` finding before `/complete`.

## Files / areas

**13g1**: `src/webview/frame/forwardKeys.ts` + test (new), `src/webview/shortcuts.ts` + test (new), `src/webview/ShortcutSheet.svelte` (new), `src/webview/DesignPage.svelte`, `src/webview/Stage.svelte`, `src/webview/Frame.svelte` (iframe `tabindex`), `src/webview/stageGestures.svelte.ts`, `src/webview/Toolbar.svelte`, `src/webview/Inspector.svelte` (Undo / Redo `title` and `aria-keyshortcuts` only), `src/webview/canvasState.svelte.ts` (`stopId`, `revealFrame`, `zoomToBox`), `src/disk/canvasLayout.ts` + test (`readingOrder`, `nextFrameId`), `src/webview/commentPicker.svelte.ts`, `src/webview/commentPick.ts` + test (`modeKeyAction` removed), `src/webview/editState.svelte.ts` (`revertField`, `handleHistoryKey`), `src/webview/undoRedo.ts` + test, `src/webview/zoomChoices.ts` + test, `src/webview/frame/runtime.ts` + `runtime.test.ts`, `src/webview/frame/commentPicking.ts`, `src/webview/frame/pickPath.ts` + test, `src/webview/frame/frameMessages.ts` + test, `src/webview/frame/frameMessageSchema.ts` + test, `tests/browser/keyboard.spec.ts` (new), `tests/browser/stage.spec.ts`, `editMode.spec.ts`, `picking.spec.ts`, `commentPopover.spec.ts`, `tests/browser/gallery.spec.ts` (sheet state), `blueprint/context/system-map.md` (`cd:key`, `cd:pick-first`, Runtime map edge), `docs/architecture/` (rendered, never hand-edited), `.claude/rules/02-mcp-webview.md` (undo rule), `.claude/rules/08-svelte-chrome.md` owner catalog (`forwardKeys.ts`, `shortcuts.ts`, `ShortcutSheet`, `stopId`, `revealFrame`, `zoomToBox`, `revertField`, `firstRenderedChild`).

**At `/complete`**: the remaining `blueprint/context/system-map.md` prose sections (Comment-mode picking, Edit mode and selection, Undo / redo, Comment mode and popover, Frame drag / resize; Panel open and handshake for 13g2) and its "Last verified" line.

**Overlap with other lanes** (for the coordinator's merge order):

- **13i** (`ui/Field.svelte`): 13g never touches `Field.svelte`. Shared files: `editState.svelte.ts` (13g adds `revertField`, replaces `handleHistoryKeydown`; 13i may change field focus or commit there) and `Inspector.svelte` (13g adds two attributes to Undo / Redo). Textual conflicts at worst.
- **13h** (stale refresh, `addComment` hash, Reload from disk): shared `commentPicker.svelte.ts` (13g deletes `handleKeydown` / `handleFrameKey`; 13h changes `handleCommentAnswer` for `PICK_OUTDATED`), and in 13g2 `package.json` `contributes`, `commandIds.ts`, `extension.ts`, `hostMessages.ts`, `hostMessageGuard.ts`, `chromeMessageSchema.ts`, `openArtboardPanel.ts`, `panelOutbox.ts`, `frameMessages.test.ts`'s message records, the system-map message table and Runtime map, `docs/architecture/` and README. Recommend 13h lands before 13g2; 13g1 shares only `commentPicker.svelte.ts` and (if 13h adds a message) the system map, `frameMessages.test.ts` and `docs/architecture/` with 13h.
- **13a** (MCP instructions, tool descriptions): no overlap.

## Data / contracts

### Types (sketch; `forwardKeys.ts` and `shortcuts.ts`)

```ts
type Platform = 'mac' | 'other';
type KeyInput = { key: string; code: string; shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean; repeat: boolean; isComposing: boolean };
type KeyMatcher =
  | { kind: 'letter'; letter: string; shift: boolean }          // event.key.toLowerCase() + exact Shift
  | { kind: 'code'; code: string; shift: boolean }              // event.code + exact Shift
  | { kind: 'char'; chars: readonly string[] }                  // event.key, Shift ignored
  | { kind: 'named'; key: string; shift?: boolean; alt?: boolean; mod?: boolean }; // event.key; mod = Ctrl or Meta
// forwardKeys.ts (runtime-safe)
type ForwardRow = { id: FrameForwardId; keys: readonly KeyMatcher[]; repeat: boolean; forwardedIn: readonly FrameMode[] };
declare const FRAME_FORWARD_IDS: readonly FrameForwardId[];
declare function frameForwardId(input: KeyInput & { mode: FrameMode }): FrameForwardId | undefined;
// shortcuts.ts (chrome)
type Scope = 'anywhere' | 'frame-stop' | 'in-frame' | 'palette';
type Shortcut = { id: ShortcutId; keys: readonly KeyMatcher[]; scope: Scope; phase: 'capture' | 'bubble'; repeat: boolean; forwardedIn: readonly FrameMode[]; label: string; group: 'General' | 'View' | 'Frames' | 'Selection' | undefined; hint?: string };
type Zone = 'overlay' | 'chrome' | 'frame-stop';
type MatchInput = KeyInput & { zone: Zone; phase: 'capture' | 'bubble'; mode: FrameMode; hasFrames: boolean; hasLiveFrames: boolean; hasStop: boolean; popoverOpen: boolean };
declare function matchShortcut(input: MatchInput): ShortcutId | undefined;
type EscapeResult = 'cancel-draft' | 'deselect' | 'leave-mode' | 'to-stop' | undefined;
declare function escapeStep(state: { mode: FrameMode; hasEditPick: boolean; popoverOpen: boolean; forwarded: boolean; senderInteract: boolean }): EscapeResult;
declare function shortcutTitle(name: string, id: ShortcutId, platform: Platform): string;   // "Edit (E)", "Fit all (⇧1)"
declare function ariaKeyshortcuts(ids: readonly ShortcutId[], platform: Platform): string;   // "Shift+1", "Meta+Z"
declare function sheetGroups(platform: Platform): { group: string; rows: { keys: string; label: string }[] }[];
declare function hintRows(context: { mode: FrameMode; hasPick: boolean }): string;
```

`matchShortcut` and `frameForwardId` check rows in this order: `code` matchers first, then the rest in table order; the first match wins. `isComposing` never matches. Applies-when rules (frames, stop, popover) are evaluated by `matchShortcut` from `MatchInput`; `undo` / `redo` "can step" is evaluated by the dispatcher through `historyKeyStep` (step 5). In-frame rows (`pick-*`) are matched by the runtime's picking blocker, not by `matchShortcut`; they are in `SHORTCUTS` for the sheet and the hint.

### Key table (normative; each line is one row)

| id | keys | scope | applies when | repeat | forwarded from a frame in | does |
|---|---|---|---|---|---|---|
| `mode-interact` | `V` | anywhere | live frame exists, popover closed | no | Edit, Comment | Interact |
| `mode-edit` | `E` | anywhere | live frame exists, popover closed | no | Edit, Comment | press Edit (toggles back) |
| `mode-comment` | `C` | anywhere | live frame exists, popover closed | no | Interact, Edit, Comment | press Comment (toggles back) |
| `comments-panel` | `Shift+C` | anywhere | always | no | Edit, Comment | toggle the comments panel |
| `fit-all` | `Shift+1` (code) | anywhere | a frame exists | no | Edit, Comment | fit all |
| `zoom-selection` | `Shift+2` (code) | anywhere | a stop exists | no | Edit, Comment | zoom to the pick, else the stop's frame |
| `zoom-100` | `Shift+0` (code) | anywhere | a frame exists | no | Edit, Comment | 100% |
| `zoom-in` | `+`, `=` | anywhere | a frame exists | yes | Edit, Comment | `stepZoom` up |
| `zoom-out` | `-` | anywhere | a frame exists | yes | Edit, Comment | `stepZoom` down |
| `next-frame` | `N` | anywhere | a frame exists | yes | Edit, Comment | next frame in reading order (tiles included), view follows |
| `prev-frame` | `Shift+N` | anywhere | a frame exists | yes | Edit, Comment | previous frame |
| `shortcuts` | `?` | anywhere | always | no | Edit, Comment | open the sheet (idempotent) |
| `undo` | Cmd/Ctrl+Z | anywhere (capture) | Edit always; Interact, Comment when the history frame can undo | no | Edit, Comment | undo (9f queue) |
| `redo` | Shift+Cmd/Ctrl+Z | anywhere (capture) | as `undo`, for redo | no | Edit, Comment | redo |
| `escape` | `Esc` | anywhere | always | no | Interact, Edit, Comment | `escapeStep` |
| `frame-enter` | `Enter` | frame-stop | an iframe frame | no | none | Interact: focus into the design; Edit, Comment: focus in, then `cd:pick-first` |
| `frame-nudge` | arrows, Shift+arrows | frame-stop | always | yes | none | move 8 / 64 px (shipped) |
| `frame-width` | `Alt+←`, `Alt+→`, with Shift 64 | frame-stop | always | yes | none | width ∓ 8 / 64 px, clamped to `MIN_FRAME_WIDTH`..`MAX_FRAME_WIDTH` |
| `pick-parent` | `↑` | in-frame (and the popover with an empty box, shipped) | Edit, Comment with a pick | no | none | parent |
| `pick-child` | `↓` | in-frame (and the popover with an empty box, shipped) | Edit, Comment with a pick | no | none | child back down the trail, else the first rendered child |
| `pick-prev` | `←` | in-frame | Edit with a pick | no | none | previous rendered element sibling, no wrap |
| `pick-next` | `→` | in-frame | Edit with a pick | no | none | next rendered element sibling, no wrap |
| `go-to` (13g2) | `G`; Cmd/Ctrl+Shift+O forwarded from a frame | anywhere | always | no | Edit, Comment | post `panel:go-to` |
| `copy-open-comments` (13g2) | none | palette | always | no | none | `comments.handleCopyOpen` |

"A frame exists" is `canvas.frames.length > 0`, the toolbar buttons' own disabled rule; the mode rows keep the shipped live-frame rule (`liveIframeIds`), so on a tile-only page the mode buttons are enabled while `V` / `E` / `C` do nothing (shipped gap, noted). Hint rows (Edit with a pick): `pick-parent` / `pick-child`, `pick-prev` / `pick-next`, `escape` ("Esc deselect"). Sheet groups: General (modes, comments panel, sheet, go-to, undo, redo, escape), View (zoom rows, fit, next / previous frame), Frames (Enter, nudge, width), Selection (parent, child, siblings). Display: on macOS the symbols `⇧ ⌥ ⌘` (`⇧1`, `⌘Z`, `⇧⌘Z`, `⌥←`), elsewhere words (`Shift+1`, `Ctrl+Z`, `Ctrl+Shift+Z`, `Alt+←`). `aria-keyshortcuts` values: `V`, `Shift+1`, `?`, `Plus`, `Minus`, `Meta+Z` on macOS and `Control+Z` elsewhere, `Alt+ArrowLeft`.

### `stepZoom({ zoom, direction })`

Presets are `ZOOM_PRESETS` (0.5 … 2), compared by rounded percent (0.996 counts as 100%). `up`: the smallest preset above the current percent; at or above 200%, `zoom × 1.25`; clamped to `MAX_STAGE_ZOOM`. `down`: the largest preset below the current percent; at or below 50%, `zoom × 0.8`; clamped to `MIN_STAGE_ZOOM`. At a clamp the result equals the input (no change).

### Escape ladder (`escapeStep`)

Rungs 1-3 are handled by their owners in an earlier listener, which `preventDefault` the key only when they acted (the gesture owners only when a gesture was running); the bubble dispatcher ignores a prevented key. `escapeStep` returns the first of: `'cancel-draft'` (popover open, not forwarded), `undefined` (popover open, forwarded), `'deselect'` (Edit with a pick), `'leave-mode'` (Edit or Comment), `'to-stop'` (Interact, forwarded from the frame that holds focus), else `undefined`. The inspector-field Escape (rung 2) is the dispatcher's zone `'overlay'` special case: field revert, then frame focus.

### Messages

- **frame → chrome `cd:key`** (changed): `{key: FrameForwardId}`. `FRAME_FORWARD_IDS` are the rows with a forwarded mode (13g1: `mode-interact`, `mode-edit`, `mode-comment`, `comments-panel`, `fit-all`, `zoom-selection`, `zoom-100`, `zoom-in`, `zoom-out`, `next-frame`, `prev-frame`, `shortcuts`, `undo`, `redo`, `escape`; 13g2 adds `go-to`). The old values `'c'` and `'Escape'` go: chrome and runtime ship in one bundle, and the exported `canvas.html` controller ignores `cd:key`. Sent only from a non-editable origin, only on a repeat when the row allows it, never while composing, and only the ids the frame's current mode forwards. The chrome acts only when the sender holds focus (`activeElement` is that iframe and `document.hasFocus()`) and the current mode is in the row's forwarded set, and ignores every `cd:key` while the add-comment popover is open.
- **chrome → frame `cd:pick-first`** (new): no payload; acted on in Edit or Comment only; answered by `cd:pick {..., repost: false}` (with `edit` in Edit). `ponytail:` Enter before the frame's runtime is ready loses it (no answer; focus sits in the frame); Enter again works.

Every object is strict (`z.strictObject`) and parsed by the existing schema for its channel (`frameMessageSchema`, `hostMessageSchema`, `chromeMessageSchema`; chrome → frame by `parseChromeFrameMessage`). No disk, MCP or Agent-visible change. No new persisted state: the stop, the sheet's open state, the frame flash and a held reveal live in memory only.

## Testing

- **Vitest (pure rules):** `forwardKeys.test.ts` (forward matcher by mode, precedence); `shortcuts.test.ts` (rows, matcher, zones, popover rules, ladder, titles, aria strings, sheet groups covering every keyed row once); `zoomChoices.test.ts` (`stepZoom`); `canvasLayout.test.ts` (reading order, next / previous); `undoRedo.test.ts` (any-mode rule); `pickPath.test.ts` (siblings, descend); `frameMessageSchema.test.ts` (`cd:key` ids); `frameMessages.test.ts` (`cd:pick-first` guard; map names); `runtime.test.ts` (size budget, post count); `commentPick.test.ts` (`modeKeyAction` cases deleted with it). 13g2: `goTo.test.ts`, `sidebarPages.test.ts`, `hostMessageGuard.test.ts`, `chromeMessages.test.ts`, `panelOutbox.test.ts`.
- **Browser (`tests/browser/keyboard.spec.ts`, new):** table-driven, one expectation per keyed `SHORTCUTS` id, failing when a row has none (13j-13o add theirs). Each `anywhere` row runs from chrome stage focus and, when forwarded, from focus inside an Edit frame; `C` and `Esc` also from an Interact frame; zone (a) proven with focus in an inspector text field, the comment composer and the open Pages menu (no row fires). Plus the popover-open rules, the ladder walks (from the frame, the stop, a nudge and a field), the Tab order with pins, Enter in all three modes, `Alt+→`, siblings, the sheet's rows and focus return, tooltips and `aria-keyshortcuts` equal to the table, Shift+2 zooming in, undo after switching to Interact; 13g2 adds `G`, reveal and `panel:command`.
- **Gallery:** the open sheet in both themes with WCAG contrast (`pnpm gallery`).
- **F5 (steps 9 and 14):** the editor-routing and out-of-process-frame checks no browser test can run. Nothing else claims live evidence.

## Notes for the AI

- Svelte: rule 08 throughout (docs before writing, autofixer after every edit, `svelte-file-editor`). Containers hold state, rules live in `.ts` with tests, views are props in, callbacks out.
- Delete, do not twin: `modeKeyAction`, `FRAME_KEYS`, `FrameKey`, `CommentPicker.handleKeydown` / `handleFrameKey`, `EditState.handleHistoryKeydown` go; `historyKeyStep` stays with its new input as the undo rule the dispatch map calls. After step 7, `event.key` comparisons in `src/webview` remain only in the rung 1-2 owners (Pages menu, thread, popover and card composers, Field's Enter), `StageGestures`' arrow handling behind a matched `frame-nudge` / `frame-width` row, `frameGesture.ts` `arrowNudge`, and the runtime's picking blocker.
- The runtime is embedded in every frame and in the exported `canvas.html`: it imports only `forwardKeys.ts` (DOM-free, zod-free, no labels).
- `iframe.focus()` from the chrome is the shipped way to give a frame focus (`CommentPicker.#closeDraft`). Focus first, then `cd:pick-first`, so `edit.handlePick` sees the frame holding focus and sets the history frame.
- `ponytail:` comments to write: reading order sorts by `y`, then `x`, then id (frames a few px apart in `y` read top first); a design's own bare `c` still toggles Comment in Interact (shipped ceiling, now by table id); a design that closes its own modal on Esc in Interact also sends focus to the stop (rung 6 cannot see the design's handling); `revealFrame` never raises zoom, so `N` over tall frames ratchets zoom down until the user zooms back; `Shift+2`'s 200% cap; Enter before `cd:ready`; Go to reads every page's HTML.
- Keep `Field.svelte` untouched (13i). If the inspector Escape cannot be done from the container, stop and say so.
- No new dependency. No `{@html}`: sheet text is static table copy.
- Baseline at spec time (2026-12-06, `00b237c`): `pnpm verify` green, 89 test files passed (1 skipped), 1120 tests passed (36 skipped).
- F5 results (step 9): pending — batched F5 on main (Bombic, 2026-12-06: the finished 0.5.2 items land with their manual checks pending and he runs them together on main; a failure becomes a `/fix`, including the D31 `[` / `]` fallback if `Alt+←/→` fails). Step 14 belongs to 13g2.

## Implementation notes (13g1, as built)

Steps 1-8 built; step 9 (F5) is Bombic's and is recorded above under F5 results. Where the build differs from the steps:

- **Reading order lives in `src/webview/canvasFrames.ts`** (`readingOrder`, `nextFrameId`), not `src/disk/canvasLayout.ts`: the chrome never imported `canvasLayout.ts` (it pulls `zod/mini` and disk errors), so the premise "already imported by both" was wrong. 13g2's host list imports it from there (pure, DOM-free) or moves it.
- **The dispatcher is `src/webview/pageKeys.svelte.ts` (`PageKeys`)**, created once by `DesignPage`, not inline in `DesignPage`: the key rules and the sheet's focus return would otherwise mix with page wiring. `DesignPage` only wires its listeners and `cd:key`.
- **No `EditState.handleHistoryKey`:** the dispatcher calls the existing `handleHistoryStep(step)` after `historyKeyStep` allowed it (same job; no twin).
- **Signatures:** `frameForwardId(input, mode)` and `matchShortcut(key, context)` take the key and its context as two arguments (a `KeyboardEvent` is a `KeyInput`, so nothing is copied). The `letter` matcher has an optional `mod` (Ctrl or Meta) for undo / redo; a `char` row displays its first char.
- **`escapeStep`** takes `hasEditPick` (the caller's Edit-and-pick test) and `forwarded`; no sender flag: a forwarded Escape reaches it only after the sender-focus gate.
- **Escape key reads that stay:** besides the rung 1-2 owners, `Stage` (label Escape, rung 3: cancels a held keyboard gesture), `StageGestures` (pointer-gesture Escape, now capture phase) and `PageKeys` (rung 2, the inspector field revert).
- **`handoff.test.ts`:** its "no comment UI in `canvas.html`" check ignores the row id `comments-panel`, which the runtime now embeds through `forwardKeys.ts`; the canvas snapshot was updated on purpose.
- **Runtime size:** measured 41,529 bytes; `RUNTIME_SIZE_BUDGET` re-baselined 39,925 → 45,625 with a `ponytail:` comment.
- **Gallery:** the `frame-resize-handle` focus state went (handles are pointer-only); `toolbar shortcut-sheet` was added (the open sheet; the per-shot contrast sweep covers it).
- **`pick-*` rows repeat:** the Key table says no repeat, but the runtime's picking blocker has always stepped on a held ↑ / ↓ (shipped), and ← / → follow it; the rows say `repeat: true` to match (they are sheet and hint metadata; the runtime, not `matchShortcut`, handles them).
- **Audit repairs (F-241 onward):** see `blueprint/context/findings.md`.
- **Rules:** `.claude/rules/02-mcp-webview.md` (undo / redo rule) and rule 08's owner catalog updated. `skills/vibeboard/SKILL.md` unchanged: no MCP tool, error code, limit, sandbox or CSP changed.

## Decisions

Bombic approved every decision below as recommended on 2026-12-06 16:31: S1, D7, D22, D23, D24, D25, D27, D28, D29, D30, D31 (the `[` / `]` fallback applies only if the step 9 F5 check shows the Alt+←/→ conflict). D25 governs 13g2.

- **S1 (split).** Split 13g into 13g1 (panel keyboard model, steps 1-9) and 13g2 (Go to and palette, steps 10-14). Approved: two reviewable branches; 13j-13o wait only for 13g1; 13g2 lands after 13h.
- **D7.** 13g is the keyboard model's scope; 13o only adds gaps. Approved.
- **D22.** Three zones, refined: open overlays (Pages menu, thread, popover, sheet) count with text entry; stage-zone rows split into `anywhere`, `frame-stop` and `in-frame`, so arrows, Enter, width (and 13m's Delete) never fire from the toolbar, inspector or comments panel. Approved with the refinement.
- **D23.** Escape ladder, one rung per press; Esc deselects before it leaves a mode; Esc in an inspector text field reverts the draft (does not commit it) and returns focus to the frame; with the add-comment popover open, Esc from elsewhere cancels the draft (shipped) and mode keys do nothing. Approved.
- **D24.** The map in the key table; `V` for Interact; `=` also zooms in (US users press it unshifted); `+` / `-` step through the presets, then ×1.25 / ×0.8 beyond them; `Shift+2` may zoom in, capped at 200%; Edit-only `←` / `→` siblings and `↓` descending to the first child, needed for keyboard-only selection. Approved.
- **D25 (wording changed).** The plan says "while the panel has focus"; the spec implements it as `activeWebviewPanelId == 'vibeboard.artboard' && !inputFocus && !terminalFocus` (F5 confirms), plus the runtime forwarding the chord from Edit and Comment frames; in an Interact frame the design owns the chord. `G` inside the panel. Approved.
- **D27 (new).** Undo / redo from the stage in Interact or Comment fires only when the history frame can step; otherwise the key goes to the editor. Edit keeps the 9f rule. Approved.
- **D28 (new).** Enter on a frame in Comment mode picks its first element and opens the add-comment popover, as a click would. Approved.
- **D29 (new).** Shortcut display uses macOS symbols (`⇧1`, `⌘Z`, `⌥←`) on macOS and words (`Shift+1`, `Ctrl+Z`, `Alt+←`) elsewhere. Approved.
- **D30 (new).** "Reload from disk" stays in 13h, not in 13g's palette commands. Approved.
- **D31 (new, only if F5 fails).** If `Alt+←/→` in the panel also runs the editor's Navigate Back / Forward (Windows, Linux), frame width moves to `[` / `]` (Shift for 64 px). Approved: `Alt+←/→` while it passes F5, `[` / `]` as the fallback.

## Deferred to 13g2

Not built in this branch. Lift this section into the 13g2 spec at its `/feature` (after 13h lands); renumber the steps there. Text kept as approved on 2026-12-06.

### In scope (13g2)

- `Vibeboard: Go to...` (`vibeboard.goTo`): a native QuickPick, pages first, then every page's frames as `Pricing v3 · Marketing`. A page opens that page; a frame opens its page when needed, pans to the frame, flashes it and puts focus on its stop. `G` in the panel runs it; `Cmd/Ctrl+Shift+O` runs it while the panel has focus (D25), through `contributes.keybindings` (rebindable) and, with focus inside an Edit or Comment frame, through the runtime's forward list.
- Palette commands for the toolbar: Fit All, Interact Mode, Edit Mode, Comment Mode, Toggle Comments Panel, Copy Open Comments for Agent, Keyboard Shortcuts; shown only while the panel is the active editor. `vibeboard.openPage` is shown in the palette; with no page argument it shows the Go to list's pages.

### Build steps (13g2)

10. **Go to list.** Add `src/host/goTo.ts`: `readGoToItems({ ports })`: untrusted or no folder → `[]`; else `resolveOpenPage` once (the shipped resolver: migration, index, `.vibeboard` ownership), then per page in `project.json` `pages`, `resolveRequestedPage({ workspaceRoot, pageId })` (requires `isPageId`, an indexed id and a `pages/<id>/` directory) and `readCanvasView({ page })` (the panel's own read: same label rule, same owned-directory checks). A page whose resolve or read throws keeps its page row, has no frame rows and is logged `goTo.read`. `ponytail:` it reads every page's HTML (as a panel refresh does per page); upgrade path a title-only scan. Pure `goToItems(pages)` builds the QuickPick items: a "Pages" separator, one row per page (`label` its title, `description` "open" on the open page), a "Frames" separator, one row per frame (`label` `<frame label> · <page title>`), pages in `project.json` order and frames in `readingOrder`. Labels and titles come from disk and Agents: every `$(` in them is rendered literally (`$` followed by a zero-width space) so the QuickPick never draws an icon from them. Register `vibeboard.goTo` ("Go to...", category Vibeboard): untrusted or no folder → the shipped no-workspace info copy; else `showQuickPick`; a page → the sidebar's path (`openPageFromSidebar`: `openPage`, then open the panel); a frame → the same, then the reveal (step 11). `vibeboard.openPage` with no valid `pageId` argument shows the pages-only list (handler change in `extension.ts`); its `commandPalette` `when: false` entry goes, and `src/host/sidebarPages.test.ts`'s assertion of that entry changes with it.
    Done when: `goTo.test.ts` covers item order, the open-page mark, the `$(` escape, a failed page read and an empty project; `sidebarPages.test.ts` green; `pnpm exec vp test` green.

11. **Reveal a frame from the host; the `G` key.** New host → chrome `panel:reveal-frame {pageId, frameId}` (strict schema in `hostMessageGuard.ts`; `pageId` passes `isPageId`, `frameId` the artboard-id rule). The outbox holds only the latest one until `artboard:ready`, sends it after the snapshot and the comment list, and never replays it on a later ready. `App.svelte` holds it; the mounted page applies it when its `pageId` matches, the frame is among its frames and the page has committed its first view (viewport measured, after `#applyInitialView`): `canvas.revealFrame`, flash the frame (new `CanvasState.frameFlash` `{frameId, sequence}`; `DesignPage` passes `pinThread.flashOutline ?? canvas.frameFlashOutline` to Overlay's `flash`, the comment jump's look), move the stop and focus its label. Until then it stays held; another page mounting drops it. New chrome → host `panel:go-to` (no payload; `chromeMessageSchema`): add the `go-to` row (`G`, `anywhere`, forwarded in Edit and Comment; also Cmd/Ctrl+Shift+O forwarded from an Edit or Comment frame, whose keydown never reaches the editor's keybindings) to the table; the chrome posts `panel:go-to` and the host runs `vibeboard.goTo`. Update the system-map table, the Runtime map edges, `frameMessages.test.ts`'s `HOST_TO_CHROME` / `CHROME_TO_HOST` records and the architecture review / render (Build loop).
    Done when: `hostMessageGuard.test.ts` and `chromeMessages.test.ts` cover both messages; `panelOutbox.test.ts` covers hold, flush order and no replay; `keyboard.spec.ts` reveals a frame on the staged page and on a page staged after the message (the reveal waits for the first committed view).

12. **Palette commands and the chord.** Commands `vibeboard.fitAll` (Fit All), `vibeboard.modeInteract` (Interact Mode), `vibeboard.modeEdit` (Edit Mode), `vibeboard.modeComment` (Comment Mode), `vibeboard.toggleComments` (Toggle Comments Panel), `vibeboard.copyOpenComments` (Copy Open Comments for Agent), `vibeboard.showShortcuts` (Keyboard Shortcuts), category Vibeboard. Each posts host → chrome `panel:command {command}` with its id (`fit-all`, `mode-interact`, `mode-edit`, `mode-comment`, `comments-panel`, `copy-open-comments`, `shortcuts`), which the chrome sends through the same dispatch map as a key. Add `copy-open-comments` as a palette-only row (no keys, not in the sheet; `comments.handleCopyOpen`). Posted only while the panel exists and is ready; otherwise the command does nothing (no message, no error). `contributes.menus.commandPalette` shows these seven `when: activeWebviewPanelId == 'vibeboard.artboard'`. `contributes.keybindings`: `vibeboard.goTo` on `ctrl+shift+o`, `mac: cmd+shift+o`, `when: activeWebviewPanelId == 'vibeboard.artboard' && !inputFocus && !terminalFocus` (starting clause; step 14 confirms it fires only while the panel has focus). Update the system-map table, the Runtime map edge, `frameMessages.test.ts`'s `HOST_TO_CHROME` record and the architecture review / render. README's command list names Go to and the shortcut sheet.
    Done when: `hostMessageGuard.test.ts` covers `panel:command`; a host unit test maps each command to its id; `pnpm verify` green.

13. **Part 2 tests.** `keyboard.spec.ts` gains `G` (posts `panel:go-to`, from chrome and from an Edit frame) and each `panel:command` (same effect as its key). Then `pnpm verify` and full `pnpm test:browser` green.

14. **13g2 F5 checks (Cursor and VS Code, recorded in Notes for the AI before `/complete`).** `activeWebviewPanelId` exists and scopes the menus; Cmd/Ctrl+Shift+O opens Go to with focus on the panel chrome and inside an Edit or Comment frame, does **not** with focus in the agent chat or a terminal while the panel is the active editor, and still opens Go to Symbol in a text editor; focus returns to the panel after the QuickPick closes; a forged `cd:key` `go-to` from a design while the QuickPick is open is ignored.
    Done when: each check is recorded pass or fail with the editor version; a `when` clause that does not hold changes the clause (and D25's record) before `/complete`; any other fail becomes a spec change or a `/fix` finding.

### Files / areas (13g2)

**13g2**: `src/host/goTo.ts` + test (new), `src/extension.ts`, `src/commands/commandIds.ts`, `package.json` (`contributes.commands`, `menus.commandPalette`, `keybindings`), `src/host/sidebarPages.test.ts`, `src/panel/openArtboardPanel.ts`, `src/host/panelOutbox.ts` + test, `src/host/chromeMessageSchema.ts` / `chromeMessages.ts` + test, `src/webview/hostMessageGuard.ts` + test, `src/webview/hostMessages.ts`, `src/webview/App.svelte`, `src/webview/DesignPage.svelte`, `src/webview/canvasState.svelte.ts` (`frameFlash`), `src/webview/shortcuts.ts` + `frame/forwardKeys.ts` (`go-to`, `copy-open-comments` rows), `src/webview/frame/frameMessages.test.ts`, `blueprint/context/system-map.md`, `docs/architecture/`, `README.md`.

### Messages (13g2)

- **host → chrome `panel:reveal-frame`** (13g2, new): `{pageId, frameId}`; latest held until ready, flushed after snapshot and comments, never replayed; applied after the page's first committed view.
- **host → chrome `panel:command`** (13g2, new): `{command: 'fit-all' | 'mode-interact' | 'mode-edit' | 'mode-comment' | 'comments-panel' | 'copy-open-comments' | 'shortcuts'}`; only while ready; never held or replayed.
- **chrome → host `panel:go-to`** (13g2, new): no payload; the host runs `vibeboard.goTo`. Not page-bound (no `pageId`).


<!-- blueprint:completion {"schemaVersion":2,"specBytes":52978,"specSha256":"47d91be8aa82d12e58223ee449baf610984550f26b940a7668cf7c434a55cafe","branch":"refs/heads/feature/keyboard-model","head":"433995a2946561cbede4a1bf9e41c5e41e50aa55","baseRef":"refs/heads/main","baseCommit":"b22cdc59692e6ed5edc64bd744405fbac51c2596","sourceTree":"a917b61a372cf100c1948d217637d9786eed7eb5","landing":"local-merge","absentOptional":[]} -->

## Findings

### 13g1/F-241 [P1] closed - Three unused exports fail knip in Verify

**File:** src/webview/frame/commentPicking.ts:71, src/webview/frame/forwardKeys.ts:100
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** `isRenderedElement`, `firstRenderedChild` and `matchesKey` were exported but used only in their own files; `knip` and `knip --production` exit 1, so `pnpm verify` fails.
**Suggested fix:** Drop the three `export`s.
**Resolution:** Exports dropped; `knip` and `knip --production` clean. Closed 2026-12-06 by the fresh dual re-review (breaker and literalist: closable).

### 13g1/F-242 [P2] closed - README and Edit mode reference describe the old keys

**File:** docs/edit-mode.md:5, README.md:125
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Both said Edit has no key and Esc goes straight back to Interact; Edit is now `E` and Esc deselects a pick first.
**Suggested fix:** One-line edits.
**Resolution:** Both lines updated (E, Enter picks the first element, Esc deselects then leaves, `?` lists every shortcut). Closed 2026-12-06 by the fresh dual re-review (breaker and literalist: closable).

### 13g1/F-243 [P3] closed - Comments and the Comment-mode sequence name the removed mode-key handler

**File:** src/webview/PagesMenu.svelte:92, src/webview/CommentThread.svelte:43, blueprint/context/system-map.md:946
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** They describe the deleted `modeKeyAction` path and the old `cd:key {key: 'c' | 'Escape'}` wire values.
**Suggested fix:** Name the window key dispatcher and the new ids.
**Resolution:** Comments now name the window key dispatcher; the sequence diagram shows `cd:key {key: 'mode-comment' | 'escape'}` and the focus gate. Architecture gate still green (section not watched). Closed 2026-12-06 by the fresh dual re-review (breaker and literalist: closable).

### 13g1/F-244 [P3] closed - `pick-*` rows say no repeat, the runtime repeats

**File:** src/webview/shortcuts.ts:107
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The table claimed held arrows do not step; the runtime's picking blocker has always stepped on a held ↑ / ↓ (shipped), and ← / → follow it.
**Suggested fix:** Make the table match the code.
**Resolution:** The four rows say `repeat: true`; the deviation is recorded in the spec's Implementation notes. Closed 2026-12-06 by the fresh dual re-review (breaker and literalist: closable).

### 13g1/F-245 [P3] closed - Twin inspector focus helper in PageKeys

**File:** src/webview/pageKeys.svelte.ts:28
**Found:** 2026-12-06 by /audit (scope: current; lenses: quality) (found by: literalist)
**Why it matters:** `focusedIn('[data-cd-inspector]')` repeated `commentPicker.svelte.ts`'s `inspectorHasFocus`.
**Suggested fix:** Export the existing helper and reuse it.
**Resolution:** `inspectorHasFocus` exported and reused; `focusedIn` deleted. Closed 2026-12-06 by the fresh dual re-review (breaker and literalist: closable).

### 13g1/F-246 [P3] closed - Runtime budget comment states the wrong delta

**File:** src/webview/frame/runtime.test.ts:15
**Found:** 2026-12-06 by /audit (scope: current; lenses: quality) (found by: literalist)
**Why it matters:** The previous baseline was 35,829, not 35,893.
**Suggested fix:** Correct the comment.
**Resolution:** Re-measured after the repairs (41,529); budget 45,625, comment says +5,700 over 35,829. Closed 2026-12-06 by the fresh dual re-review (breaker and literalist: closable).

### 13g1/F-247 [P3] closed - The popover-open clause of the cd:key gate was never isolated by a test

**File:** src/webview/pageKeys.svelte.ts:239, tests/browser/keyboard.spec.ts
**Found:** 2026-12-06 by /audit (scope: current; lenses: tests) (found by: both)
**Why it matters:** The only forged-key test with a draft open forged while focus was in the textarea, so the focus clause alone blocked it; deleting the draft clause kept the suite green.
**Suggested fix:** Focus the frame with the popover open, forge `mode-interact`, assert Comment mode and the draft kept.
**Resolution:** Test "with the add-comment popover open, even the focused frame forwards nothing" added; a probe deleting the draft clause fails it. Closed 2026-12-06 by the fresh dual re-review (breaker and literalist: closable).

### 13g1/F-248 [P3] closed - Shift+C from inside the comments panel dropped focus to body

**File:** src/webview/pageKeys.svelte.ts:145
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Panel buttons are zone `chrome`, so Shift+C closed the panel and unmounted the focused button; focus fell to body (new path in 13g1).
**Suggested fix:** When focus was in the panel, send it to the stage after the toggle.
**Resolution:** The action calls `stage.focusViewport()` (the stop, else the viewport) when focus was inside `#cd-comments-panel`; browser test added, probe-verified. Closed 2026-12-06 by the fresh dual re-review (breaker and literalist: closable).

### 13g1/F-249 [P3] closed - Escape-ladder focus could land on an off-screen stop with no pan

**File:** src/webview/Stage.svelte:161, src/webview/pageKeys.svelte.ts:81
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** `focusStop` always skipped the reveal pan, which is right only for N / Shift+N; Esc rung 4 (from the inspector) and rung 6 could focus a label outside the viewport.
**Suggested fix:** Let callers choose the reveal.
**Resolution:** `focusStop(id, { reveal })`; only `#moveStop` passes `false`. Browser test (Esc from the off-screen frame c pans its stop into view) added, probe-verified. Closed 2026-12-06 by the fresh dual re-review (breaker and literalist: closable).

### 13g1/F-250 [P3] closed - Keyboard picking skipped box-less containers and their drawn children

**File:** src/webview/frame/commentPicking.ts:71
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** `isRenderedElement` required a non-zero box, so a `display: contents` wrapper (or a 0-height wrapper of absolute children) and everything inside it were unreachable by Enter, ↓ and ← / →.
**Suggested fix:** Count an element as rendered when it has a box or a rendered descendant.
**Resolution:** Done, with a `ponytail:` note on the subtree walk; browser test (Enter picks `#wrap`, ↓ reaches `#inner`) added, probe-verified. Closed 2026-12-06 by the fresh dual re-review (breaker and literalist: closable).

### 13g1/F-251 [P3] invalid - Held keyboard gesture survives its label's removal

**File:** src/webview/stageGestures.svelte.ts:146
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Claimed a stale held kind would carry over to the next stop after the agent removed the held frame.
**Suggested fix:** Key the hold by frame id.
**Resolution:** Chromium (and so Electron) fires `blur` on a focused element that is removed, and `handleFrameBlur` ends the hold. The browser test "a held width key on a removed frame does not carry over to the next stop" passes on the unchanged code; the test stays as a guard. Both re-reviewers agree (it relies on Chromium's blur-on-removal, which Electron shares).

### 13g1/F-252 [P3] closed - No test proved the design is blocked from forwarded keys in Edit

**File:** src/webview/frame/runtime.ts:152, tests/browser/keyboard.spec.ts
**Found:** 2026-12-06 by /audit (scope: current; lenses: tests) (found by: breaker)
**Why it matters:** Every "from an Edit frame" case used a frame with no design key listener; removing the block left the suite green.
**Suggested fix:** Press a forwarded key in an Edit frame whose design listens.
**Resolution:** Test "an Edit frame keeps forwarded keys from the design" added; a probe removing `preventDefault` / `stopImmediatePropagation` fails it. Closed 2026-12-06 by the fresh dual re-review (breaker and literalist: closable).

## Try it now

Step 9, pending — batched F5 on main (Bombic), in Cursor and in VS Code; record pass or fail with the editor version. F5 opens `fixtures/dev-workspace`; open the Vibeboard panel and click an empty spot of the canvas.

1. Press `V`, `E`, `C`, `N`, `?`, `Shift+1`, `+` one at a time: each acts in the panel (mode, next frame, the shortcut sheet, zoom) and no editor shortcut runs instead.
2. Tab to a frame (its label is the stop), press `Alt+→` then `Alt+←`: the frame widens and narrows, and the editor does not also go Back / Forward (matters on Windows and Linux). If it does, D31's `[` / `]` fallback becomes a `/fix`.
3. In Edit mode, on the focused frame press Enter: keyboard focus moves into the design (Cursor's out-of-process frame); Esc walks the ladder (deselect, then Interact, back to the stop). While the frame holds focus, mode keys still reach the chrome (`document.hasFocus()` true in the chrome; F-253).
