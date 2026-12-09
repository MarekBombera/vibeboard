# Feature: Drag to reorder

**From build-plan:** feature 13n2
**Build attempt:** 1
**Status:** verified 2026-12-09 at `/complete`: `pnpm verify` green (114 files, 1478 passed, 36 skipped); full browser suite 427 passed, then `dragMove.spec.ts` 15 passed after the last repair (F-496); dual `/audit current` (Breaker Opus 5.5, Literalist Sonnet 5.5) plus fresh re-reviews closed F-468..F-496; no independent review requested (`qualityGates.regular.independentReview` is `when-sensitive`, not invoked; review class dual audit).
**Branch:** `feature/drag-to-reorder`

Plan: `blueprint/reference/0.5.2-quality-of-life-plan.md` § "13n" (LT-4) and decision D2 (siblings only; Undo restores; the drag is the last Edit item and may slip to 0.8 without blocking the publish, LT-4's drag check then stays open). Builds on 13n1 (`blueprint/history/features/13n1-move-earlier-later.md`): the same move core, wire message, answer (`movedTo`), re-pick, undo feedback and key port. 13n1's Notes for the AI: "13n2 will add a 'move before / after this target' wire variant and reuse `moveElement`'s swap generalized to a range insert." Review class: **dual audit** (the edit core writes a new kind of move; a new frame message rides the trusted key port). Spec reviewed 2026-12-08 (Breaker Opus 5.5, Literalist Sonnet 5.5, both NEEDS-FIXES; one P1, the zoom-dependent threshold, and all P2s applied).

## Goal

In Edit mode the user drags the selected element to a new place among its siblings. While the pointer moves, a drop indicator (a line at the edge of the sibling it would land next to) shows where it goes; releasing moves it there through the shipped Edit compare-and-write, so the file changes only by that element's new place, Undo restores it, and the element stays selected. The live region says "Moved p#intro." (`elementLabel`). Where CSS makes the visual order differ from the source order (reversed flex, `order`, explicit grid placement, column-flow grid, absolute or fixed position, floats, a right-to-left row), the drag is refused with copy that points at Move earlier / Move later, because a drop indicator there would lie.

Own-edit rule (13n1), extended: the panel's Edit mode may **move one whole element to before or after any element sibling** (the elements between shift one place; the whitespace and comments between them stay where they were). It still never adds tags and never moves an element into another parent (0.8). `/complete` patches the Notion 0.4 version page and the build-plan 13n line (LT-4 closed).

## In scope

1. **Edit core** (`src/disk/artboardEdit.ts`): a second move form `{ field: 'move', tagName, targetNumber, position: 'before' | 'after' }`; one generalized move (a rotation of a sibling run) that also serves 13n1's `direction` form as its one-step case.
2. **Message contract**: a fifth strict `artboard:edit` variant (the target move); two new frame → chrome messages: `cd:drop-indicator` (window, geometry only) and `cd:drop` (key port only, trusted pointer release).
3. **Frame runtime**: a pointer drag of the current Edit pick inside the frame, with a 4 screen-px start threshold; the drop slot, the axis, the indicator line and the decoupled-order refusal as pure rules; slots only where the host can move; cancel on Escape, a lost pointer, or a mode change.
4. **Chrome**: the drop indicator drawn on the Overlay; the drop sent as a target move through the shipped edit queue; the refusal shown in the inspector's error region; the live-region line; re-pick and Undo as 13n1.

## Out of scope

- Moving into another parent, multi-select, a layers panel, dragging an element that is not the current pick (0.8).
- Dragging in Interact or Comment mode, or across frames.
- Autoscroll while dragging (the stage or a scrollable container in the design); a grab cursor (the runtime never writes design DOM outside `cd:edit-apply`).
- Any MCP tool, tool argument, Agent-visible error code, runtime limit, sandbox or CSP change: `skills/vibeboard/SKILL.md` is unchanged.
- A new key, inspector button, toast or shortcut-sheet row (the keyboard path is 13n1's Move earlier / later, which is also the WCAG 2.5.7 single-pointer alternative).
- Rewriting comment selectors (13n1's recorded `nth-of-type` limit; a drag over k siblings can now shift k of them).
- Changing 13n1's keyboard move refusals: it stays defined on source order (13n1 Out of scope).

## Build loop

`workflow.stepReview: feature`, `checkpointCommits: disabled`: build every step on the branch, run each step's check, present the whole feature once; no checkpoint commits; `/complete` makes the one commit. Steps 4 and 5 typecheck only together (Step 4's new frame message types reach `DesignPage.handleFrameMessage`'s routing): Step 4 runs its Vitest files, `vp check` gates the end of Step 5. Iterate browser work on one spec (`vp build -c vite.webview.config.ts`, then `playwright test -c tests/browser <file> --grep "<test>"`); the full `pnpm test:browser` once at the end; `pnpm gallery` once (the drop line is a new look). `pnpm verify` green before review. Svelte edits go through `svelte-file-editor` with the Svelte MCP autofixer (rule 08).

## Build steps

- [x] **Step 1 - Edit core: the target move**
  - `src/disk/editValues.ts`: `EditChange` gains `| { field: 'move'; tagName: string; targetNumber: number; position: 'before' | 'after' }` (doc comment: "or moved to before or after another element sibling"). No new `EditRefusal`.
  - `src/disk/artboardEdit.ts`:
    - `checkedEdit` returns `{ move: { tagName, direction } }` (13n1) or `{ move: { tagName, targetNumber, position } }`: `targetNumber` a safe integer ≥ 0, `position` exactly `'before'` or `'after'`; both forms present, or neither, is `undefined` → `invalid-value`.
    - Factor 13n1's own-range-and-own-entry rule out of `adjacentSibling` as `qualifiedSibling({ html, node, entries }): SourceRange | undefined` (an element node with an `ownRange` whose `entries` entry at that start holds exactly that one element; else `undefined`). `adjacentSibling` and the target check both use it; one rule.
    - One move: `moveElement` takes `{ html, document, entries, element, sourceNumber, tagName, to }` (built: `sourceNumber` answers the unchanged-order `movedTo`), `to` = `{ direction }` or `{ targetNumber, position }`.
      1. `targetRange` and the element-parent check as today → `not-movable`.
      2. The target. For `direction`: `adjacentSibling` as today (`undefined` → `no-sibling`, `'blocked'` → `not-movable`), with `position` = `'before'` for earlier, `'after'` for later. For `targetNumber`, each clause with its code: no `entries` entry at that number → `not-movable`; an entry holding more than one element → `not-movable`; the entry's element is `element` → `invalid-value`; its `parentNode` is not `element.parentNode` → `not-movable`; `qualifiedSibling` gives `undefined` → `not-movable`.
      3. The run: `parent.childNodes` from the element to the target, both ends included, in source order. Every node strictly between must be a comment, ASCII-whitespace-only text, or an element passing `qualifiedSibling`; visible text or any other element → `not-movable`. The run's element ranges `r0 … rk` must satisfy `r[i].end <= r[i+1].start` (the foster-parented case) → else `not-movable`.
      4. The new order: remove the element from `r0 … rk` and insert it before or after the target. Unchanged order (before its own next sibling, after its own previous sibling) → `{ ok: true, html, movedTo }` with `html` unchanged and `movedTo` its current number (no write; the chrome never sends one, Step 3).
      5. `next` = the text before `r0`, then for each slot `i` the element range now at slot `i` followed by the original gap `html.slice(r[i].end, r[i+1].start)` (the last slot has no gap), then the text after `rk`. The gaps stay in place; the elements shift. For a run of two this is exactly 13n1's swap.
      6. Structure check (generalize, no second checker): `treeTokens`' `swap` pair becomes `reorder?: ReadonlyMap<TreeNode, ArtboardElement>` (built keyed by `TreeNode`; the child at a slot → the element emitted there). `keepsTreeAfterMove` takes `pieces: readonly { from: SourceRange; to: SourceRange }[]` (each element range and each gap of the run, its old and new place) and maps an offset `x` in a piece's `from` to `to.start + (x - from.start)`; outside the run unchanged. The old tree with that `reorder` and mapping must equal the tokens of `next`'s one re-parse; else `not-movable`.
      7. `movedTo` from that same re-parse, by the element's new start offset (as 13n1). `ponytail:` one re-parse per move, unchanged.
    - `editArtboardHtml` passes `checked.move` through as `to`; the number-lookup refusals stay `not-movable` for both forms.
  - **Done when:** `src/disk/artboardEdit.test.ts` passes new cases, each asserting the exact result string and `movedTo`, on the 13n1 hero (`<div class="hero">` with `h1`, `p`, `button` on their own indented lines): `button` before `h1`, `h1` after `button`, `p` after `button`, `h1` before `p` (the unchanged-order no-op: `html` unchanged, `movedTo` its own number); a run with an HTML comment in a gap (the comment stays in its slot); a run crossing an element with children (`movedTo` right); a target in another parent → `not-movable`; visible text between element and target → `not-movable`; a `<script>` sibling between → `not-movable`; a target number that is unknown, shared, or the element itself → `not-movable` / `not-movable` / `invalid-value`; both `direction` and `targetNumber` present, `position: 'middle'`, `targetNumber: -1` → `invalid-value`; a re-nesting rotation (the 13n1 `em` / `span` / `b` case extended to a three-element run) → `not-movable`. Every 13n1 move test and 13m delete test passes unchanged. Probe: dropping the structure check fails the re-nest case.

- [x] **Step 2 - Wire contract and host**
  - `src/host/chromeMessageSchema.ts`: the inline `z.int().check(z.gte(0), z.lte(Number.MAX_SAFE_INTEGER))` of `sourceNumber` becomes one module const `sourceNumberInt`, used by `sourceNumber` and the new `targetNumber`. `artboardEditTargetMoveSchema = z.strictObject({ ...artboardEditShape, field: z.literal('move'), tagName: tagNameString, targetNumber: sourceNumberInt, position: z.enum(['before', 'after']) })`, a fifth member of the union. A message with both `direction` and `targetNumber` fails both strict variants.
  - `src/host/chromeMessages.ts` `toArtboardEdit`: the move branch maps either form key by key.
  - `src/host/panelEdit.ts`: no change expected (`movedTo` already rides every successful move answer); confirm by test.
  - **Done when:** schema tests: the target move parses; extra `direction`, a missing `position`, `position: 'middle'`, `targetNumber: 1.5` or `-1` are malformed. `chromeMessages.test.ts` maps it. `src/host/panelEdit.test.ts` (real temp workspace): a target move writes exactly the rotated bytes and answers `artboard:edited` with `movedTo`; an `artboard:history` undo restores the original bytes.

- [x] **Step 3 - Frame drop rules (pure)**
  - `src/webview/frame/dropTarget.ts` (new, DOM- and zod-free; owner: the drag's decisions). Style inputs are the computed-style strings as `getComputedStyle` returns them. Each export gets a one-line purpose doc:
    - `dropAxis({ parentDisplay, flexDirection, elementDisplay, boxes })` → `'x' | 'y'`: `'x'` when the parent is `flex` / `inline-flex` with `flex-direction: row`, or the parent is `grid` / `inline-grid` or the element's own display starts with `inline` or is `table-cell` (F-490: cells in a row drew a horizontal line), and two of the candidate `boxes` share a row (their vertical extents overlap); else `'y'` (a one-column grid stacks on `y`; an inline-block on its own line between blocks stacks on `y`: built 2026-12-08, the browser run found a lone `button` drew a vertical line).
    - `orderDecoupled({ parent: { display, flexDirection, flexWrap, gridAutoFlow, direction }, siblings, axis })` → `boolean`, `siblings` = the candidate window's computed `{ order, position, float, gridRowStart, gridRowEnd, gridColumnStart, gridColumnEnd }` (strings). True for a `*-reverse` flex direction, `flex-wrap: wrap-reverse`, a grid whose `grid-auto-flow` contains `dense` or `column`, a grid sibling with explicit placement (a placement value other than `auto` or `span <n>`), any sibling with `position` `absolute` or `fixed`, with `order` other than `'0'` in a flex or grid parent, or with `float` other than `none` in any other parent (F-495: each is inert in the other layout; a `display: contents` parent checks both, F-496), and `direction: rtl` on the `x` axis. `ponytail:` a right-to-left row is refused rather than mirrored; transforms, `writing-mode: vertical-*`, `display: contents` children and multi-column flow are not checked (the line may then sit off the element's visual place). Upgrade path: mirror on `rtl`; measure boxes instead of reading styles.
    - `dropSlot({ candidates, draggedIndex, axis, point, zone })` → `{ targetIndex, position, line } | undefined`. `candidates`: the window in source order, each `{ box: FrameRect; visible: FrameRect | null }` (frame-local; `visible` from `visibleRect`). `undefined` when `point` is outside `zone`; else the target is the candidate whose `box` is nearest the point by Euclidean distance to the rect (0 inside; a tie goes to the earlier); `position` is `'before'` when the point lies before the box's midpoint on `axis`, else `'after'`; `undefined` when the target is the dragged one or the slot leaves the order unchanged (before the dragged one's next, after its previous). `line`: zero thickness on the drop axis, on the target box's leading (`before`) or trailing (`after`) edge, spanning the target's `visible` extent across the axis (`y` axis: `height: 0`; `x` axis: `width: 0`), every coordinate clamped to `±MAX_FRAME_COORDINATE`; `null` when `visible` is `null`.
  - **Done when:** `dropTarget.test.ts` covers: a vertical stack (above the midpoint of the first → before it; below the last → after it; the two unchanged-order slots and the dragged box itself → `undefined`; a point in a gap goes to the nearest box; outside the zone → `undefined`; a clipped target's line spans only its visible extent; a target with `visible: null` gives `line: null`); a row (`x` axis) the same way; `dropAxis` for block, row flex, column flex, a two-column grid (`x`), a one-column grid (`y`) and an inline element; `orderDecoupled` true for each listed case (including `grid-auto-flow: column`) and false for a plain column, a plain row flex, an auto-placed grid and a grid sibling with `span 2`.

- [x] **Step 4 - Frame runtime: the drag**
  - `src/webview/frame/frameMessages.ts`: constants `FRAME_DROP_INDICATOR_MESSAGE = 'cd:drop-indicator'` and `FRAME_DROP_MESSAGE = 'cd:drop'`. `src/webview/frame/frameMessageSchema.ts`: `cd:drop-indicator {rect: FrameRect | null, refused: boolean}` (refine: `refused` → `rect` null) and `cd:drop {sourceNumber, targetNumber, position: 'before' | 'after'}` (both `z.int().check(z.gte(0))`, as `pickEdit.sourceNumber`; refine `targetNumber !== sourceNumber`).
  - `src/webview/frame/dragMove.ts` (new; owner: the frame's one element drag) `installDragMove({ host, sendTrusted, dragged, isRendered, visibleRect, onDragStart, onDragEnd }): { cancel: () => void }` (built: `visibleRect` passed in like `isRendered`, no cycle), called by `installCommentPicking` before its blocking listeners (they stop `pointerdown` / `pointerup` / `click` / `keydown` with `stopImmediatePropagation`). Picking passes `isRendered` (its module-private `isRenderedElement`; no import back, no cycle) and `dragged()`: in Edit mode with a path whose `path.at(-1)` is not a root, that element and its number (`data-cd-src` of `editTargetOf(element)`, the same element `describeEditTarget` reads, matched by exactly one element), else `undefined`. This module never stops `pointerdown`, so picking still blocks it (no text selection, no native drag) and a short press still picks.
    - **Arm:** a trusted `pointerdown`, button 0, no Ctrl / Meta / Shift / Alt, with `dragged()` defined and its element in `document.elementsFromPoint` at the press point, records the pointer id and the start `screenX` / `screenY`. A new `pointerdown`, a `pointerup`, a `pointercancel`, a `pointermove` without the primary button and any `cd:mode` clear the arm.
    - **Start:** a trusted `pointermove` of that pointer with `buttons & 1` whose `screenX` / `screenY` lie more than 4 screen px from the start (Step 7: Chromium reports these in frame px inside the zoomed iframe, so the distance is scaled by the stage zoom the chrome sends). Then: `setPointerCapture` on the document element (try / catch), `window.focus()` (as a click does, so Escape reaches the frame), `onDragStart()` (picking: `cancelPendingHover()`, `postHover(undefined)` through its own memo, no hover while dragging). This module's `pointermove` listener, installed before picking's hover listener, stops moves during a drag. Read the **candidate window** once: from the dragged element, walk `parent.childNodes` outward in both directions; skip comments, ASCII-whitespace-only text and elements that carry a unique `data-cd-src` but fail `isRendered` (hidden: passable, not offered); stop at visible text or any element without a unique `data-cd-src` (untagged `script` / `style`, shared numbers). The rendered, numbered elements inside, the dragged one included, are the candidates. Then the computed styles (read without any `.style` property access; `runtime.test.ts` bans that substring). Fewer than two candidates → a dead drag with no message. Else `orderDecoupled` → post `cd:drop-indicator {rect: null, refused: true}` once and stay in a dead drag. A dead drag has no indicator and no drop until it ends.
    - **Move:** each `pointermove` schedules one rAF (`pendingIndicator`) that re-reads the candidates' `getBoundingClientRect()` and `visibleRect`, runs `dropSlot` (zone = the parent's border box, or the candidates' union when the parent has no box) and posts `cd:drop-indicator {rect: line, refused: false}` only when the slot or line changed. `ponytail:` a design scroll without a pointer move leaves the line where it was until the next move.
    - **Drop:** a trusted `pointerup` of that pointer: recompute `dropSlot` at the pointerup point; with a slot, `sendTrusted({ type: FRAME_DROP_MESSAGE, sourceNumber, targetNumber, position })` (numbers from the candidates' `data-cd-src`); then end. A drag that started swallows the next **trusted** `click` (capture, `preventDefault` + `stopImmediatePropagation`), so a drop never re-picks the element under the pointer. Built (F-469): only a pointer click (`detail > 0`) is swallowed, so a keyboard click always reaches the design, and the flag clears on the next `pointerdown` or `cancel()`.
    - **Hover around a drag (built after audit F-487 to F-489):** picking posts the hover at once on a trusted primary `pointerdown` outside Interact (not on rAF), so another frame's cancel leaves at the press; with the button held it re-posts only after a pause over `REENTRY_GAP_MS` (100 ms, `ponytail:` time heuristic); `repostFrame` skips the scroll re-post while the button is held.
    - **Candidate order:** the window follows the live DOM order while the host moves by source order. `ponytail:` a design that reorders its own children can make the write differ from the line (F-494, inside the F-439 ceiling; Undo restores).
    - **Keys:** while a drag is active, every trusted `keydown` is prevented and stopped (never stepped by picking, never forwarded, no 13n1 move mid-drag); Escape also cancels.
    - **End / cancel:** idempotent (a no-op when no drag is active, so the `lostpointercapture` after a release does nothing): cancel `pendingIndicator`, post `cd:drop-indicator {rect: null, refused: false}`, release capture, `onDragEnd()` (picking: `hover = undefined`, `lastPointer = undefined`, so the next move re-posts hover). Ends on: drop, Escape, `pointercancel`, `lostpointercapture`, a `pointermove` without the primary button, and `cancel()`, which `setMode` calls on every `cd:mode`. A release delivered to the chrome (F-429; reproduced in the F-480 probe: the frame sees no `pointerup`, `lostpointercapture` or `blur`) ends the frame's drag through the chrome → frame `cd:drop-release` (built after audit F-480; the chrome's window `pointerup` capture runs `releaseDrop`).
  - `src/webview/frame/runtime.ts`: create `keyChannel` before `installCommentPicking`; one `sendTrusted = (message) => keyChannel.port1.postMessage(message)`, used by the keydown port-only branch and passed in: `installCommentPicking(host, mode, sendTrusted)`.
  - `runtime.test.ts`: `FRAME_DROP_INDICATOR_MESSAGE` joins the posted-type list; the `postToChrome(host, {` count becomes 8 (one indicator post site in `dragMove.ts`; hover stays picking's); the `.postMessage(` count stays 3 (`sendTrusted` is the one port send); `RUNTIME_SIZE_BUDGET` re-baselined with a note only if the drag pushes it over; no zod in the runtime.
  - **Done when:** `frameMessageSchema.test.ts`: both messages parse; `refused: true` with a rect, `targetNumber === sourceNumber`, a negative number and an unknown key reject. `runtime.test.ts` passes with the pins above. Browser checks run at the end of Step 5.

- [x] **Step 5 - Chrome: indicator, drop and refusal**
  - `src/webview/elementDelete.ts`: `isPortOnlyKey` becomes `isPortOnlyMessage` (a `cd:key` with a `PORT_ONLY_KEYS` key, or any `cd:drop`); `hostBridge.svelte.ts` uses it on both paths: the port accepts only these, the window path drops them. The `armKeyPort` comment names `cd:drop`.
  - `src/webview/commentPick.ts` / `commentPicker.svelte.ts`: picking state gains `drop: { frameId, rect } | undefined`, set by `cd:drop-indicator` with a rect in Edit mode, cleared by a null rect, that frame's `cd:ready`, that frame's `cd:drop`, a mode change, a frame leaving (as `hover`), `releaseDrop` and an Edit `cd:hover` from another frame (F-481); `dropOutline` derived with `frameOutline` like `hoverOutline`.
  - `src/webview/Overlay.svelte` (via `Stage.svelte`): a `drop` prop drawn as a `.drop` box at the zero-thickness rect with `outline: 1px solid var(--cd-accent)`, a 2 px line at any zoom (the Overlay is in viewport screen px, no `--cd-stage-zoom` division). `DesignPage.svelte`: the chrome window's capture `pointerup` (primary button, Edit mode) calls `picker.releaseDrop` (a release the frame never saw, F-429): it clears the line and sends `cd:drop-release` to the pick's frame (F-480).
  - `src/webview/elementMove.ts`: `moveAnnouncement` takes an optional `direction` (absent: "Moved p#intro."); `DRAG_REFUSED_COPY` = "This element's place is set by its CSS, so it cannot be dragged. Use Move earlier or Move later."
  - `src/webview/editRequests.ts`: the move commit carries either `direction` or `{ targetNumber, position }`; `nextSend` builds the matching variant; `moveDone.direction` becomes optional.
  - `src/webview/editState.svelte.ts`:
    - `handleDrop(frameId, drop)`: the `handleMove` gate (Edit, a pick in `frameId`, a live iframe; a structural edit in flight or a pending re-pick ignores it), plus `pick.edit.sourceNumber === drop.sourceNumber` (else ignored: the pick changed under the drag); `moveRefusal` as 13n1; then enqueue `{ field: 'move', tagName, targetNumber, position, label }` and pump. Answer, reload, re-pick, `#lastStructural` and the focus rule are 13n1's `#moveDone` unchanged. `ponytail:` as 13n1, a drop ignored while a structural edit is in flight is silent.
    - `handleDragRefused(frameId)`: with an Edit pick in that frame, sets the request error to `DRAG_REFUSED_COPY` keyed to the pick (as `moveRefusal`). Built (F-470): through `notSaved`, so an error already shown wins. `ponytail:` a second refused drag sets the same text, which a screen reader may not announce again.
  - `src/webview/DesignPage.svelte` `handleFrameMessage`: `cd:drop-indicator` → the picker (and `handleDragRefused` when `refused`); `cd:drop` → the picker's clear for that frame, then `edit.handleDrop`.
  - **Done when:** `vp check` passes (Steps 4 and 5). Vitest: `elementMove.test.ts` (the announcement without a direction; the refusal copy); `editRequests.test.ts` (a target move is sent as `{field: 'move', tagName, targetNumber, position}` only, adopted unpreviewed with `moveDone`); `commentPick` tests (indicator set and cleared by each rule above); `elementDelete.test.ts` (`isPortOnlyMessage` true for a `cd:drop` and the three port keys, false for `undo` and `cd:drop-indicator`). Browser (`tests/browser/dragMove.spec.ts`, the 13n1 hero; answers built with the real `editArtboardHtml` and `sourceTaggedHtml`; real `page.mouse` drags inside the iframe, at 100 % zoom unless named): click the `button`, drag it above the `h1`: the indicator shows on the `h1`'s top edge while dragging, the posted request is `artboard:edit {field: 'move', targetNumber: <h1>, position: 'before'}`, the frame reloads in the new order, the `button` is picked again, the live region reads "Moved " plus the button's `elementLabel` plus ".", and the `h1` is not picked by the release's click; Cmd/Ctrl+Z restores the order and re-picks the `button`; at 25 % zoom a press-and-release moving 2 screen px picks as a click (no request, no indicator); Escape mid-drag hides the indicator and posts nothing; ↓ mid-drag does not step the pick; a drag released over its own slot posts nothing; a hero with `flex-direction: row-reverse` shows the refusal copy and posts nothing; a sibling separated by visible text is never offered (no indicator past the text); a design script that posts window `cd:drop` posts no `artboard:edit`; a drag in Comment mode posts nothing. Probes: sending `cd:drop` on the window path (not the port) fails the forged test; measuring the threshold in frame px fails the 25 % zoom case.

- [x] **Step 7 - Stage zoom in the frame (decided 2026-12-08, Bombic)**
  - Finding (Step 5 browser run): in Chromium, `screenX` / `screenY` / `movementX` inside the CSS-scaled iframe arrive in frame CSS px, not screen px (at 25 % a 2 screen px move reads as 8), and nothing in the frame exposes the zoom. Step 4's 4 px threshold therefore shrinks to 1 screen px at 25 % (the 25 % case fails), and 13j's middle pan runs at 1/zoom speed (its test runs only at 100 %). Same root cause; fixed once.
  - `cd:zoom {zoom}` (new chrome → frame message, window path like `cd:mode`; `zoom` a finite number > 0): the chrome sends the committed stage zoom to a frame on its `cd:ready` and to every live frame when the zoom changes. The frame keeps it (default 1 until the first one). Built (F-471): the frame takes it only as a trusted message from the host and clamps it to the stage zoom range, so a design script cannot forge it.
  - `dragMove.ts`: start when `Math.hypot(dx, dy) * zoom > 4` (`dx`, `dy` the frame-px `screenX` / `screenY` deltas).
  - Middle pan: planned as a chrome-side scale of `cd:pan`; superseded by the Measured bullet below (the frame converts with `screenPoint`, the chrome is unchanged).
  - Measured (built 2026-12-08, before the fix; new `stage.spec.ts` case, frame A seeded at x 400, an 80 × 60 px middle drag): at 25 % the stage moved 230 × 210 (no constant factor), at 200 % 65.3 × 49.6. A probe showed why: Chromium's `screenX` inside the scaled iframe is the iframe's screen origin (unscaled, moving as the stage pans) plus `clientX` in frame px, so a plain chrome-side scale is wrong while the iframe moves between events. Built instead: `frame/stageZoom.ts` keeps the `cd:zoom` value and `screenPoint(event)` = `screenX − clientX + clientX · zoom` (same for y), the pointer in screen px; `middlePan.ts` posts `cd:pan` deltas of it (the chrome is unchanged, `cd:pan-release`'s chrome screen point is used as is) and `dragMove.ts` measures the 4 px start with it (equal to `hypot · zoom` while the frame stands still). `canvasState.svelte.ts` sends `cd:zoom` (`sendZoom` on `cd:ready`, an `$effect` on a zoom change).
  - Docs: system map Message contract row for `cd:zoom` (+ architecture gate), rule 08 owner line if a module gains the job, `docs/edit-mode.md` unchanged unless it names the threshold unit. `skills/vibeboard/SKILL.md` unchanged (internal frame message; no limit, sandbox or CSP change).
  - **Done when:** `frameMessageSchema.test.ts` / chrome-side message tests: `cd:zoom` parses, `0`, negative, `NaN` and an unknown key reject. Browser: the `dragMove.spec.ts` 25 % case passes (a 2 screen px press picks; a 10 screen px drag still shows the indicator at 25 %); a new `stage.spec.ts` case: a middle drag at 25 % (and at 200 %) moves the stage by the hand's move within 1 px. The full `pnpm test:browser` green once; `pnpm verify` green.

- [x] **Step 8 - Audit repairs (2026-12-09)**
  - F-490 table cells on `x` and F-495 `order` / `float` gated by the parent's layout (`dropTarget.ts`, cases in `dropTarget.test.ts`); F-492 one `sourceNumber` schema and the frame's one whitespace rule (`editTarget.ts`'s `NOT_ASCII_WHITESPACE`); F-494 `ponytail:` comment on the candidate window; F-493 comment nits; F-491 this spec, the `FRAME_ZOOM_MESSAGE` comment and the system map.
  - **Done when:** the frame Vitest files pass; `pnpm verify` green; the full `pnpm test:browser` green once.

- [x] **Step 6 - Docs, catalogs and the architecture gate**
  - System map: **Message contract** rows (`artboard:edit` target move; `cd:drop-indicator`; `cd:drop` port-only; the `cd:ready` row's list of what the key port carries gains `cd:drop`), the 9c "Panel edit message" chart's `artboard:edit` line and prose (a move to a target rotates the run; gaps stay), the frame → chrome edges of the Runtime map if they name messages, and the **Last verified** line.
  - `.claude/rules/05-single-job.md`: `artboardEdit.ts`'s `moveElement` "to before or after an element sibling (13n2; 13n1's swap is its one-step case)", `qualifiedSibling`. `.claude/rules/08-svelte-chrome.md`: frame runtime `dragMove.ts` (the one element drag) and `dropTarget.ts` (the drop rules); `elementDelete.ts`'s `isPortOnlyMessage`; `editState.svelte.ts` owns `handleDrop`; `commentPicker.svelte.ts` the drop indicator.
  - `docs/edit-mode.md`: a Drag paragraph in the Move section (what is refused and why; the keyboard alternative). README / CHANGELOG: one line each.
  - Gallery: a state with the drop line shown, made by posting a `cd:drop-indicator` from inside the frame (the window path, as a design script could).
  - Architecture gate: `node scripts/check-architecture.mjs` (inside `pnpm run check`); follow the fix it names; never record a review not done.
  - **Done when:** `pnpm verify` green; the full `pnpm test:browser` green once; `pnpm gallery` reviewed for the drop line in both themes.

## Files / areas

- Disk: `src/disk/artboardEdit.ts`, `src/disk/editValues.ts` (+ `artboardEdit.test.ts`).
- Host: `src/host/chromeMessageSchema.ts`, `src/host/chromeMessages.ts` (+ tests; `panelEdit.test.ts`).
- Frame runtime: `src/webview/frame/dropTarget.ts` (new), `src/webview/frame/dragMove.ts` (new), `src/webview/frame/commentPicking.ts` (install, `dragged`, `isRendered`, hover hooks, cancel on `cd:mode`), `src/webview/frame/runtime.ts` (`sendTrusted`), `src/webview/frame/stageZoom.ts` (new, Step 7), `src/webview/frame/middlePan.ts` (Step 7), `src/webview/frame/frameMessages.ts` (+ the chrome → frame `cd:zoom` guard), `src/webview/frame/frameMessageSchema.ts`, `src/webview/frame/runtime.test.ts`.
- Chrome: `src/webview/hostBridge.svelte.ts`, `src/webview/elementDelete.ts`, `src/webview/elementMove.ts`, `src/webview/editRequests.ts`, `src/webview/editState.svelte.ts`, `src/webview/commentPick.ts`, `src/webview/commentPicker.svelte.ts`, `src/webview/Overlay.svelte`, `src/webview/Stage.svelte`, `src/webview/DesignPage.svelte`, `src/webview/canvasState.svelte.ts` (`sendZoom`, Step 7).
- Tests: `tests/browser/dragMove.spec.ts` (new), the gallery spec; the Vitest files above.
- Docs: `blueprint/context/system-map.md`, `docs/edit-mode.md`, rules 05 / 08 catalogs, README, CHANGELOG. Not `skills/vibeboard/SKILL.md`.

## Data / contracts

- **chrome → host `artboard:edit`, target move:** `{type, requestId, pageId, frameId, sourceNumber, hash, field: 'move', tagName, targetNumber, position: 'before' | 'after'}`, strict; `targetNumber` the same integer rule as `sourceNumber`; same queue, answer (`artboard:edited` with `movedTo`, or `ui:error`) and compare-and-write as every edit. 13n1's `{…, field: 'move', tagName, direction}` is unchanged.
- **frame → chrome `cd:drop-indicator`:** `{rect: FrameRect | null, refused: boolean}`, window `postMessage` (untrusted geometry: a forged one draws a line or shows the refusal copy, nothing else). `rect` is frame-local CSS px, zero thickness on the drop axis, clamped and limited to the target's visible extent; `refused: true` only with `rect: null`, once per refused drag. The chrome ignores it outside Edit mode.
- **frame → chrome `cd:drop`:** `{sourceNumber, targetNumber, position}`, only over the frame's key port, only after a trusted pointer drag and release (the 13m / 13n1 port design); the bridge drops one that arrives on the window. The chrome acts only when `sourceNumber` is its pick's number.
- **host → chrome:** no change (`movedTo` already on every successful move answer). **chrome → frame:** `cd:drop-release` (F-480: a release the frame never saw ends its drag, no drop; trusted `postMessage` from the host only); `cd:zoom {zoom}` (Step 7: the committed stage zoom, on `cd:ready` and on every zoom change; trusted host messages only, clamped, F-471); `cd:pick-source {movedTo}` re-picks on the next `cd:ready`.
- **Disk:** the artboard HTML changes only inside the run `[r0.start, rk.end)`, where the element ranges are re-ordered and the gaps between them keep their slots; meta by `updateArtboard`. `comments.json`, `canvas.json`, `manifest.json` untouched.
- **Trust:** the chrome's own pick names the element; the frame names the target by number. The edit core re-checks tag, sibling, ranges, run and tree. A design script cannot start a drag (trusted pointer events only) or post `cd:drop` (port only); it can rewrite `data-cd-src` attributes so a real drag names another target number, within the same parent's qualified siblings: the same ceiling 13m / 13n1 accepted for a forged pick (F-439).
- **Concurrency:** an Agent write during the drag reloads the frame (the watcher): the drag dies with the document, `cd:ready` clears the line, nothing is sent. An Agent write between the drop and the host's read is a hash conflict (`ui:error`); nothing moves.
- **Refusals:** host `not-movable` (target unknown, shared, in another parent, not qualified, blocked run, overlap, re-nest), `invalid-value` (target is the element; malformed forms), conflict and busy as shipped; chrome `moveRefusal` (page pick, no or shared number) and `DRAG_REFUSED_COPY` (decoupled order). The frame offers no slot across visible text or an unnumbered element, and never sends a drop that would not change the order; a host refusal after a drop (an implied-tag sibling, or one without an end tag, which the frame cannot see; F-472) shows the host copy.
- **Comments:** as 13n1: a move writes no comment; positional selectors on the run's elements may now resolve to a neighbour (recorded limit, no new code).

## Testing

- Baseline at `/feature` (2026-12-08, `main` `ca3d94a`): `pnpm verify` green, 111 files passed (1 skipped), 1455 tests passed, 36 skipped.
- Vitest (`pnpm test`): Steps 1-5 name the cases; byte equality of the file is proven in `artboardEdit.test.ts` and `panelEdit.test.ts`.
- Browser (`pnpm test:browser`): `dragMove.spec.ts` (Step 5); real `page.mouse` drags are trusted inside the iframe.
- Probes (at most 3): drop the run's structure check (Step 1 re-nest case fails); send `cd:drop` on the window path (Step 5 forged test fails); measure the threshold in frame px (Step 5 25 % zoom case fails).
- F5 (batched, Cursor): drag the selected element above and below siblings in a column and a row flex; the indicator follows at 25 % and 100 % zoom; a tiny press at 25 % still picks; release outside the frame clears the line; Cmd+Z restores; the file on disk differs only by the moved run.

## Notes for the AI

- The `direction` form keeps its exact 13n1 behaviour: it is the run-of-two case of the same move (`artboardEdit.test.ts`'s 13n1 cases are the regression net).
- The runtime never writes design DOM for the drag: the indicator is the chrome's Overlay, positioned like hover and pick by `frameOutline`.
- Listener order matters: `installMiddlePan`, then `installDragMove`, then picking's hover and blocking listeners, all window capture. Hover state stays picking's: the drag only calls its hooks.
- Rule 03: no new dependency; the edit core stays pure and parse5-only; the frame's decisions sit in one pure module with one colocated test.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":37103,"specSha256":"ac09f613a2c1dcd04c55abd7829906ee29b52e0038e6e4e6adcfceed3e72450c","branch":"refs/heads/feature/drag-to-reorder","head":"ca3d94afd2e09ae3b83dea1b7761107cbdab8227","baseRef":"refs/heads/main","baseCommit":"ca3d94afd2e09ae3b83dea1b7761107cbdab8227","sourceTree":"cebd9d6efac40cff6fdcb69c4475139f8343d5c1","landing":"local-merge","absentOptional":[]} -->

## Findings

### 13n2/F-468 [P2] closed - Pre-existing: 13m's deleteElement.spec.ts flakes under the full parallel browser run

**File:** tests/browser/deleteElement.spec.ts:366, :414
**Found:** 2026-12-08 by /implement for 13q (full `pnpm test:browser`, two runs)
**Why it matters:** each full run failed one different test in this spec: "the previous document cannot take the reload key port by spamming cd:ready" (a 5 s poll timeout, a 15.9 s test), then "a design that replaces its document by a blob: self-navigation gets no key port" (title `replaced`, not `forged`). A parallel failure skips the serial project (282 tests did not run). Alone, the spec passes 19 of 19, and the first test passes 3 of 3 with `--repeat-each 3`. 13q touches no panel, frame or edit code, so this is load timing in 13m's tests, not a 13q defect.
**Suggested fix:** investigate in a separate `/fix`: tag the load-sensitive tests `@serial` (rule 09), or make their waits event-based.
**Resolution:** Fixed 2026-12-08 in the 13q branch at Bombic's request: both load-sensitive tests (the `replaces its document` pair and `spamming cd:ready`) now take `{ tag: '@serial' }`, so the `serial` project runs them alone, after the rest (rule 09). On Bombic's instruction no check was run after the change, so it is not re-reviewed: the next full `pnpm test:browser` confirms it. Re-review 2026-12-09 (/audit current, 13n2): the full `pnpm test:browser` ran green (427 passed, 0 failed); all three tagged tests ran in the `serial` project and passed (deleteElement.spec.ts:412 ×2, :464), and the serial project was not skipped. Closed.

### 13n2/F-469 [P2] closed - A stale drag click-swallow eats a later keyboard click

**File:** src/webview/frame/dragMove.ts:183, :238, :316-319
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `swallowClick` is set when a drag starts and cleared only by the next `pointerdown` or `click`; `end()` / `cancel()` leave it. A drag ended by Escape, `pointercancel` or a release outside the frame produces no click, so the flag stays set: the next trusted keyboard click (Space / Enter on a design button, `detail === 0`, no `pointerdown` first) is prevented and stopped, in Interact too after a mode switch. The design silently ignores the user's key.
**Suggested fix:** swallow only pointer clicks (`event.detail > 0`), and clear the flag in `cancel()` (the mode change), not in the drop's `end()`. A browser case: drag, Escape, Interact, keyboard-activate a design button → its handler runs.
**Resolution:** Fixed: `dragMove.ts` swallows only `event.detail > 0` clicks and `cancel()` clears the flag. Browser test "after a drag ended by Escape, Interact lets a keyboard click reach the design"; reverting both guards fails it (probe). Re-review 2026-12-08 (breaker): repaired, no new defect: the swallow fires only on `detail > 0` and every `pointerdown` and `cancel()` reset it. Closed. The test's isolation gap is F-484.

### 13n2/F-470 [P3] closed - A forged refused indicator shows the drag refusal and replaces a real error

**File:** src/webview/DesignPage.svelte:216; src/webview/editState.svelte.ts (`handleDragRefused`)
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `cd:drop-indicator {rect: null, refused: true}` arrives on the untrusted window path. A design script can show `DRAG_REFUSED_COPY` with no drag at all, and it overwrites `requests.error`, hiding an earlier "Not saved" failure.
**Suggested fix:** leave an existing request error in place (do not overwrite a real failure with the refusal copy); the forged copy alone is cosmetic, within the spec's "untrusted geometry" ceiling.
**Resolution:** `handleDragRefused` goes through the existing `notSaved` rule, so a copy already showing wins (`editState.svelte.ts:252`), covered by that rule's `editRequests.test.ts` cases. P3, no re-review.

### 13n2/F-471 [P3] closed - A design script can forge cd:zoom past the source check

**File:** src/webview/frame/stageZoom.ts:9-11
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** the listener checks only `event.source !== host`; a design can `dispatchEvent(new MessageEvent('message', { source: window.parent, data: { type: 'cd:zoom', zoom: 1e300 } }))`. At 1e300 any jitter starts a drag (clicks inside the pick stop picking); at 1e-300 a drag never starts. Only the design's own frame is affected.
**Suggested fix:** require `event.isTrusted` in this listener (a real `postMessage` from the chrome is trusted), and clamp the parsed zoom to the stage's zoom range.
**Resolution:** `stageZoom.ts` requires `event.isTrusted` and clamps the zoom to the stage range; Vitest and the 25 % browser cases pass. P3, no re-review.

### 13n2/F-472 [P3] closed - The frame offers a drop slot the edit core then refuses (a sibling without an end tag)

**File:** src/webview/frame/dragMove.ts:76-101; src/disk/artboardEdit.ts (`qualifiedSibling`)
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** in `<div><p>a</p><p>b<p>c</p></div>` the frame draws a line for p#1 after p#3; the host answers `not-movable` (confirmed by probe). Conservative: nothing is written, the host copy shows. The frame cannot see source end tags.
**Suggested fix:** record it as a known ceiling: a `ponytail:` note at the candidate-window walk and one line in the spec's Refusals (the existing "implied-tag sibling the frame cannot see" clause names the class).
**Resolution:** `ponytail:` note at `dragMove.ts:77`; spec Refusals names it. P3, no re-review.

### 13n2/F-473 [P3] closed - The unique-number rule is written twice in the frame

**File:** src/webview/frame/dragMove.ts:34-37; src/webview/frame/commentPicking.ts:383-384
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** rule 03 / 05: a twin helper drifts. `dragged()` re-derives `uniqueNumber` inline.
**Suggested fix:** export `uniqueNumber` once (from the module that owns `describeEditTarget`, or `dragMove.ts`) and use it in both places without an import cycle.
**Resolution:** `uniqueNumber` exported from `dragMove.ts`, used by `commentPicking.ts:383`. P3, no re-review.

### 13n2/F-474 [P3] closed - The 25 % middle-pan test comment describes the fix that was not built

**File:** tests/browser/stage.spec.ts (the new zoom cases' comment)
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** it says the chrome scales `cd:pan` by its zoom; the frame converts with `screenPoint` and the chrome is unchanged.
**Suggested fix:** reword to the frame-side conversion.
**Resolution:** Comment now describes the frame-side `screenPoint` conversion. P3, no re-review.

### 13n2/F-475 [P3] closed - The spec text lags the built code

**File:** blueprint/context/current-feature.md (Step 1, Step 4, Step 7, Files / areas)
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** Step 7's Middle pan bullet still names the chrome-side scale; Files / areas omits `stageZoom.ts`, `middlePan.ts`, `canvasState.svelte.ts`; `installDragMove` also takes `visibleRect`, `moveElement` takes `sourceNumber`, and `treeTokens`' `reorder` is keyed by `TreeNode`. Code > plan; the archived spec should say what shipped.
**Suggested fix:** amend those lines.
**Resolution:** Spec amended: Step 1 `moveElement` (`sourceNumber`) and `reorder` key (`TreeNode`), Step 4 `installDragMove` (`visibleRect`), Step 7 Middle pan bullet marked superseded by Measured, Files / areas gains `stageZoom.ts`, `middlePan.ts`, the `cd:zoom` guard and `canvasState.svelte.ts`; Refusals names F-472. P3, no re-review: checked by reading the changed lines.

### 13n2/F-476 [P3] closed - Rule 08 owner catalog misses three new names

**File:** .claude/rules/08-svelte-chrome.md
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** `commentPick.ts`'s `applyDropMessage`, `frameMessages.ts`'s `FRAME_ZOOM_MESSAGE` in the chrome → frame guard and `elementMove.ts`'s `DRAG_REFUSED_COPY` are not listed; the catalog is how agents find an owner instead of writing a twin.
**Suggested fix:** add the three names.
**Resolution:** Rule 08 now names `applyDropMessage`, `FRAME_ZOOM_MESSAGE` in the guard and `DRAG_REFUSED_COPY`. P3, no re-review: `node scripts/check-agent-rules.mjs` passes and the lines were read.

### 13n2/F-477 [P3] closed - The "shared target number" test does not isolate the shared rule

**File:** src/disk/artboardEdit.test.ts (the shared-target case)
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** `<p><b>x</p><p>y</p>` also puts the target in another parent, so deleting the `entry.length > 1` clause still passes.
**Suggested fix:** use a shared number whose elements sit in the dragged element's parent, and prove it with a one-off probe deleting that clause.
**Resolution:** Test now uses `<div><p><em>e</em><b>x</p>y</div>` (the shared `b`'s first copy sits in the parent). Probe: no input isolates `moveTarget`'s `entry.length > 1` clause, because every shared-number copy the parser builds also lacks its own end tag and fails `ownRange` first; the clause is kept as a spec-listed trust-boundary guard (redundant backup). P3, no re-review.

### 13n2/F-478 [P3] closed - The armKeyPort comment's first line runs past 100 columns

**File:** src/webview/hostBridge.svelte.ts (~:213)
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** local comment wrap convention; the formatter does not wrap comments.
**Suggested fix:** re-wrap.
**Resolution:** Re-wrapped to 100 columns (`hostBridge.svelte.ts:213-220`). P3, no re-review.

### 13n2/F-479 [P3] closed - handleDrop's "pick changed under the drag" guard has no test

**File:** src/webview/editState.svelte.ts (`handleDrop`)
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** the spec's guard (`pick.edit.sourceNumber === drop.sourceNumber`, else ignored) is untested; a regression would move the wrong element's neighbour.
**Suggested fix:** the smallest test that exercises it (e.g. a browser case that re-picks another element while a drop is posted), or extract the gate to the pure `elementMove.ts` rule module with a Vitest case.
**Resolution:** Browser test "a drop after the pick changed under the drag posts no artboard:edit" (re-pick via the design's window `cd:pick` mid-drag); removing the guard fails it (probe). P3, no re-review.

### 13n2/F-480 [P2] closed - A primary-button release delivered to the chrome leaves the frame's drag alive

**File:** src/webview/frame/dragMove.ts; src/webview/Stage.svelte (`onDropClear`)
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** the spec accepts it (F-429 `ponytail:`): the chrome clears its line, the frame's drag lives until the next button-up move inside it. Meanwhile keys in the frame are blocked (only Escape) and the drop is lost silently. Unknown whether Chromium delivers a captured primary release to the chrome at all.
**Suggested fix:** probe in the browser with a release over the chrome. If it reproduces, tell the frame as middle pan does (`cd:pan-release`) or end the drag on the frame's `blur`.
**Resolution:** Reproduced (probe: drag inside the frame, release over the toolbar: the frame got no `pointerup`, `lostpointercapture`, `pointerleave` or `blur`; drag and line stayed). Status unverified → fixed: chrome window `pointerup` capture → `picker.releaseDrop` clears the line and sends `cd:drop-release` to the pick's frame; `dragMove.ts` ends the drag with no drop on a trusted host message. `Stage.svelte`'s `onDropClear` removed. System map row + architecture review recorded. Browser test "a drag released over the chrome ends in the frame and posts nothing"; removing the frame listener fails it (probe). Re-review 2026-12-08 (breaker): repaired for a release over the chrome (pointerup over the chrome in a middle pan, with no drag or no pick, a forged release, a double end and a mode or page switch were traced harmless). The same defect through a release over another frame is F-481. Closed.

### 13n2/F-481 [P1] closed - A drag released over another frame stays alive, and a later gesture from that frame writes a move

**File:** src/webview/frame/dragMove.ts:267-311; src/webview/commentPicker.svelte.ts (`releaseDrop`)
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** tested in Playwright Chromium (frames `a` and `b` side by side): drag `#buy` in `a`, release over `b`. `b` gets the `pointerup`; `a` and the chrome get nothing (no `pointerup`, `lostpointercapture`, `pointerleave` or `blur`), so no `cd:drop-release`: the line stays and `a` eats every key but Escape. Then a press in `b` dragged into `a` and released there resumes `a`'s old drag (`buttons & 1` with `drag` still set) and sends a trusted `cd:drop`: the chrome posts `artboard:edit {field: move, ...}`, a disk write from a gesture that started in another frame. Same defect class as F-480 through a sibling path.
**Suggested fix:** the frame must never drop from a gesture whose press it did not see, and the stale drag must end. Candidates, pick the one a browser test proves: the chrome sends `cd:drop-release` to the pick's frame when another frame posts `cd:hover` / `cd:pick` (or a chrome `pointerover` targets another iframe) while a drop is live; and/or the frame ends a drag when the pointer re-enters its document from outside.
**Resolution:** Measured (Chromium, two frames): leaving `a` with the button down gives `a` no `pointerout`, `pointerleave`, `lostpointercapture`, `blur` or `pointerup`, with or without capture; a press in `b` dragged back into `a` reaches `a` as plain captured button-down moves then a `pointerup`, indistinguishable from its own drag, so no frame-only signal exists. Fixed in the chrome: `commentPick.ts` `applyPickMessage` (~:116) treats an Edit-mode `cd:hover` from a frame other than the pick's as proof the pointer is elsewhere: it clears the drop line and sends `cd:drop-release` to the pick's frame (a forged hover can only cancel a drag); `commentPicking.ts` (~:481) resets the hover memo on a button-down move so `b` always posts. Tests: `commentPick.test.ts` unit case; browser "another frame" case replaying the breaker's repro fails before the fix (line stays; 1 `artboard:edit` move) and passes after. Full `pnpm test:browser` 425 passed; `pnpm verify` exit 0 (1478 passed). Re-review 2026-12-08 (breaker, round 3, probes against a fresh build): repaired for the named path and every variant reachable while `b` has a ready runtime (1-12 step returns, immediate press, one-step flicks, root / page picks, presses on the stage gap or a title, a second press in `a`, middle pan); no new P0-P2. The reloading-`b` race is F-487. Closed.

### 13n2/F-482 [P3] closed - The system map and spec still name the removed stage pointerup clear

**File:** blueprint/context/system-map.md:1460; blueprint/context/current-feature.md:82-83
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** the `cd:drop-indicator` row says "a stage `pointerup`" and Step 5 names `Stage.svelte` `onDropClear` / `picker.clearDrop()`; the code clears on the chrome window's capture `pointerup` (`releaseDrop`).
**Suggested fix:** reword both; re-record the architecture review after reviewing the row.
**Resolution:** System map `cd:drop-indicator` row and spec Step 5 now name the window capture `pointerup` → `picker.releaseDrop`; architecture review recorded. P3, no re-review.

### 13n2/F-483 [P3] closed - releaseDrop runs on every chrome pointerup, unlike its documented contract

**File:** src/webview/commentPicker.svelte.ts (`releaseDrop`); src/webview/frame/frameMessages.ts (`DROP_RELEASE_MESSAGE` comment); system-map `cd:drop-release` row
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** the docs say "a primary release the chrome received in Edit mode"; the code sends on any button, any mode, whenever there is a pick. Harmless (`end()` is idempotent) but says-vs-does drift.
**Suggested fix:** gate on `event.button === 0` and Edit mode, or reword the docs; one or the other.
**Resolution:** `releaseDrop(event)` returns unless `event.button === 0` and Edit mode (`commentPicker.svelte.ts:332`). P3, no re-review.

### 13n2/F-484 [P3] closed - The F-469 browser test passes without the detail guard

**File:** tests/browser/dragMove.spec.ts ("after a drag ended by Escape, Interact lets a keyboard click reach the design")
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** the switch to Interact runs `cancel()`, which clears the flag, so deleting the `event.detail === 0` clause does not fail it.
**Suggested fix:** a case that keeps the flag (no mode change) and proves a keyboard click is not swallowed, or a Vitest-level check; prove with the deletion probe.
**Resolution:** No browser path can observe the guard (Edit blocks Enter / Space keydown; a mode change cancels); new `src/webview/frame/dragMove.test.ts` (happy-dom) fails when the `event.detail === 0` clause is deleted (probe). P3, no re-review.

### 13n2/F-485 [P3] closed - dragMove's message trust check is not pinned by runtime.test

**File:** src/webview/frame/dragMove.ts (message listener); src/webview/frame/runtime.test.ts
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** the listener spells it `event.source === host && event.isTrusted`; the pin counts `event.source !== host` (4), so deleting the check fails nothing (a forged `cd:drop-release` could then cancel a drag; no drop).
**Suggested fix:** use the `if (event.source !== host || !event.isTrusted) return;` shape and bump the pin to 5.
**Resolution:** Listener uses `if (event.source !== host || !event.isTrusted) return;`; `runtime.test.ts` pin is 5. P3, no re-review.

### 13n2/F-486 [P3] closed - stageZoom has no colocated unit test

**File:** src/webview/frame/stageZoom.ts; blueprint/context/system-map.md (`cd:zoom` row)
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** `screenPoint`, the clamp and the trust guard are only covered by the 25 % / 200 % browser cases (rule 03: non-trivial logic leaves one small colocated test); the map row omits the clamp. Rule 08's `dragMove.ts` entry omits `uniqueNumber`.
**Suggested fix:** a small `stageZoom.test.ts` (`screenPoint` at 0.25, 1, 2; a clamped out-of-range zoom); add the clamp to the row and `uniqueNumber` to rule 08.
**Resolution:** New `stageZoom.test.ts` (`screenPoint` at 1, 0.25, 2; clamp max / min; untrusted or foreign message ignored; removing the clamp fails it, probe). Clamp in the `cd:zoom` row; `uniqueNumber` in rule 08. P3, no re-review.

### 13n2/F-487 [P3] closed - A release over a reloading frame still leaves the stale drag, and a one-step flick can write a move

**File:** src/webview/commentPick.ts:116-124; src/webview/frame/commentPicking.ts:481-486
**Found:** 2026-12-08 by /audit re-review round 3 (scope: current; lens: all) (found by: breaker)
**Why it matters:** tested 3 of 3: drag the pick in `a` over `b` while `b` reloads (an Agent write mid-drag), release during the reload (no hover posted, the line stays), then press in `b` and flick into `a` in one move: `a`'s `pointerup` beats the `b` rAF hover → chrome → `cd:drop-release` round trip and one `artboard:edit` move is written (undoable). Narrow race; 12-step returns cancel in time.
**Suggested fix:** in `commentPicking.ts`, on a trusted primary `pointerdown` outside Interact, reset `hover` and post it at once (not on rAF), so the cancel leaves at the press, a whole gesture ahead.
**Resolution:** Fixed in the tree as suggested: `commentPicking.ts` (~:458-470) resets `hover` and posts it at once on a trusted primary `pointerdown` outside Interact. Confirmed by both reviewers' code reads on 2026-12-09 (/audit current); no repro test for the reload race. P3, no re-review.

### 13n2/F-488 [P3] closed - The hover-memo reset re-posts an identical cd:hover every frame while the button is held

**File:** src/webview/frame/commentPicking.ts:484-486
**Found:** 2026-12-08 by /audit re-review round 3 (scope: current; lens: all) (found by: breaker)
**Why it matters:** tested: 21 identical posts for 20 button-down moves (0 with the button up), in Edit and Comment; each rebuilds `picking` and redraws the overlay in the chrome.
**Suggested fix:** reset the memo only once per held gesture (the first button-down move, or the press per F-487's fix), not on every move.
**Resolution:** Fixed: the memo resets only after a pause over `REENTRY_GAP_MS` (100 ms, `ponytail:` time heuristic) with the button held, plus the press post (F-487). Browser case in `dragMove.spec.ts` (~:334) green in the 2026-12-09 full run. P3, no re-review.

### 13n2/F-489 [P3] closed - A self-scrolling design in another frame can cancel a real drag through a stale hover re-post

**File:** src/webview/frame/commentPicking.ts:507-516 (`repostFrame`)
**Found:** 2026-12-08 by /audit re-review round 3 (scope: current; lens: all) (found by: breaker)
**Why it matters:** after the F-481 gesture `b`'s hover is never cleared; if `b`'s design scrolls itself during a later drag in `a`, `repostFrame` re-posts the hover and the chrome sends `cd:drop-release` to `a`: the drag dies with no drop. Reasoning only.
**Suggested fix:** confirm with a probe; then have `repostFrame` skip `postHover` while `lastPointer` is undefined, or have the chrome cancel only on pointer-origin hovers.
**Resolution:** Fixed: `repostFrame` skips the re-post while `held` (`commentPicking.ts` ~:552-555). Browser case in `dragMove.spec.ts` (~:355) green in the 2026-12-09 full run. P3, no re-review.

### 13n2/F-490 [P2] closed - Table cells get a vertical drop axis: the line sits on the wrong edge and "after the last cell" is hard to reach

**File:** src/webview/frame/dropTarget.ts:20-43 (`dropAxis`)
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `dropAxis` returns `'x'` only for a row flex, or for an `inline*` element or a grid parent with two boxes in a row. A `<td>` / `<th>` (`display: table-cell` in a `table-row`) matches neither, so it falls through to `'y'`. Probe (pure functions, three cells in one row, pointer at the right end of the last cell): `{axis: 'y', slot: {targetIndex: 2, position: 'before', line: horizontal on the cell's top edge}}`. The user points past the last cell, sees a line on its top edge, and the drop writes `before` it (Undo restores). The spec refuses a drag whose indicator would lie; this one is neither refused nor drawn right. Tables are a plausible design target (pricing, comparison).
**Suggested fix:** decide `'x'` from the boxes (`twoInARow`) for every non-flex parent, or at least add `elementDisplay === 'table-cell'` to the `inline || grid` gate; one `dropTarget.test.ts` case for a table row.
**Resolution:** Fixed 2026-12-09: `dropAxis` adds `elementDisplay === 'table-cell'` to the `inline || grid` gate, so cells sharing a row flow on `x`. `dropTarget.test.ts`: three cells in a `table-row` give `x`, a `table-row` stacks on `y`, and the breaker's point (290, 5) past the last cell gives `{targetIndex: 2, position: 'after'}` with a vertical line on its right edge. Frame Vitest 90 passed; `pnpm verify` exit 0 (1478 passed); full `pnpm test:browser` 427 passed. Re-review 2026-12-09 (fresh reviewer, Sonnet 5.5 high): repaired; cells in a row get `x`, rows `y`, past the last cell gives `after`; an `rtl` table is now refused like an `rtl` flex row (correct); the one new defect is F-496. Closed.

### 13n2/F-491 [P3] closed - The spec and system map lag four shipped behaviours

**File:** blueprint/context/current-feature.md:73, :88, :121 and Step 7; blueprint/context/system-map.md:10, :762
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** code > plan, so the plan must record the decisions. (1) The spec never mentions the press-time hover post, `held` or `REENTRY_GAP_MS` (F-487 to F-489). (2) Step 4 "Drop" says the next trusted `click` is swallowed; the code swallows only `detail > 0` and `cancel()` clears it (F-469). (3) Step 7 and Data / contracts call `cd:zoom` untrusted geometry a design can forge; `stageZoom.ts` requires `isTrusted` and clamps (F-471), and the `FRAME_ZOOM_MESSAGE` comment says the same stale thing. (4) Step 5 says `handleDragRefused` sets the request error; it goes through `notSaved`, so an error already shown wins (F-470). System map :762 says hover posts "every frame while the button is down" (the F-488 bug, now fixed); the :10 Last verified line omits `cd:drop-release`.
**Suggested fix:** one sentence each in Steps 4, 5 and 7 and Data / contracts; reword the `FRAME_ZOOM_MESSAGE` comment; map :762 to "once at a press, and again after a pause over 100 ms with the button down"; add `cd:drop-release` to :10; then `pnpm architecture:reviewed` after actually reviewing the map section.
**Resolution:** Fixed: spec Steps 3, 4, 5, 7 and Data / contracts record F-469 to F-471, F-487 to F-489, F-490, F-494 and F-495 as built (new Step 8); `FRAME_ZOOM_MESSAGE` comment says trusted host only; system map :762 hover line, the `cd:zoom` row and the 13n2 Last verified line (now naming `cd:drop-release`). `pnpm architecture:reviewed` recorded after checking `diagram.json` carries no message labels; `check-architecture.mjs` exit 0. P3, no re-review.

### 13n2/F-492 [P3] closed - Two twin rules: the frame source-number schema and the whitespace-only regex

**File:** src/webview/frame/frameMessageSchema.ts:73, :106-107; src/webview/frame/dragMove.ts:19
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** rule 03: a twin helper is a bug. `frameMessageSchema.ts` adds `const sourceNumber = z.int().check(z.gte(0))` ("The pickEdit.sourceNumber range") while `pickEdit` at :73 still inlines the same expression. `dragMove.ts`'s `WHITESPACE_ONLY` repeats `artboardEdit.ts`'s `ASCII_WHITESPACE_ONLY` (the disk module imports parse5, so the frame cannot import it); `frame/editTarget.ts` already owns the frame's `NOT_ASCII_WHITESPACE`.
**Suggested fix:** move the `sourceNumber` const above `pickEdit` and use it there; in `dragMove.ts`, reuse `editTarget.ts`'s rule (export it, test `!NOT_ASCII_WHITESPACE.test(text)`).
**Resolution:** Fixed: `frameMessageSchema.ts` declares one `sourceNumber` above `pickEdit`, which uses it; `dragMove.ts` drops `WHITESPACE_ONLY` for `editTarget.ts`'s exported `NOT_ASCII_WHITESPACE`. Frame Vitest and the handoff snapshot (updated: only these runtime lines changed) pass. P3, no re-review.

### 13n2/F-493 [P3] closed - Two comment nits: an over-long doc line and an unexplained budget step

**File:** src/disk/editValues.ts (doc above `EditChange`); src/webview/frame/runtime.test.ts (size budget comment)
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** the `EditChange` doc's appended line runs past 100 columns; the runtime budget comment jumps from 45,699 to 46,540 with no note of what added the 841.
**Suggested fix:** rewrap the doc line; name the step in the budget comment.
**Resolution:** Fixed: `EditChange` doc rewrapped under 100 columns; the runtime budget comment names 13n1's 45,699 -> 46,540 step. P3, no re-review.

### 13n2/F-494 [P3] closed - A design that reorders its own DOM can make the drop differ from the line, and no ponytail comment names it

**File:** src/webview/frame/dragMove.ts (candidates and slot from the live DOM order)
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** the frame computes candidates, the slot and the unchanged-order check on the live DOM, while the host applies `targetNumber` / `position` in source order. A design script that reorders its children (a carousel's `appendChild`) can make the written move differ from the line shown. No data loss: the host re-checks parent and run, writes only the rotation, and Undo restores. It sits inside the accepted F-439 ceiling, but rule 03 asks for a `ponytail:` comment naming it.
**Suggested fix:** one `ponytail:` comment at the candidate collection naming the ceiling (live DOM vs source order) and the upgrade path (order candidates by `data-cd-src` number and refuse when it disagrees with the DOM).
**Resolution:** Fixed: `ponytail:` comment on `candidateWindow` in `dragMove.ts` names the live-DOM vs source-order ceiling (inside F-439) and the upgrade path; recorded in spec Step 4. P3, no re-review.

### 13n2/F-495 [P3] closed - orderDecoupled refuses float or order where the parent's layout ignores them

**File:** src/webview/frame/dropTarget.ts:91-104
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** any sibling with `order` other than `0` or `float` other than `none` refuses the drag whatever the parent's display. `order` does nothing in block layout, and `float` does not apply to flex or grid items, though `getComputedStyle` likely still reports it. A legacy `float: left` on flex items or a stray `order` in a block parent refuses a drag that would be honest. The spec asks for this, so it is a UX ceiling, not a contract break. Reasoning only: not probed in a real layout.
**Suggested fix:** confirm with one browser case; then gate `order` on a flex or grid parent and `float` on a non-flex, non-grid parent.
**Resolution:** Fixed without a browser probe (the gate is correct whatever `getComputedStyle` reports): `orderDecoupled` checks `order` only in a flex or grid parent and `float` only in any other parent. `dropTarget.test.ts`: flex and grid `order` refuse; block `order`, flex `float` and grid `float` pass; reverting the gate fails it. P3, no re-review.

### 13n2/F-496 [P3] closed - The F-495 gate stops refusing `order` under a `display: contents` parent

**File:** src/webview/frame/dropTarget.ts (`orderDecoupled`)
**Found:** 2026-12-09 by the F-490 re-review (scope: current; lens: all)
**Why it matters:** `<div style="display:flex"><div style="display:contents"><a style="order:-1">…</a><b>…</b></div></div>`: the drag's parent reports `display: contents`, so after F-495 `flexOrGrid` is false and `order` is skipped; the line is drawn at the DOM place while the item shows elsewhere. Cosmetic: the source-order write is valid and Undo restores.
**Suggested fix:** treat a `contents` parent as an unknown layout and check both `order` and `float`.
**Resolution:** Fixed: a `contents` parent checks `order` and `float` (as before F-495). `dropTarget.test.ts` cases `contents order` and `contents float`; reverting the `contents` term fails it (probe). Spec Step 3 records it. P3, no re-review.

## Try it now

In Cursor (F5, `fixtures/dev-workspace`), on a page with a frame whose design stacks a few sibling elements (a heading, a paragraph, a button):

1. Press `E` for Edit, click the button, then drag it above the heading. While dragging, a thin accent line sits on the heading's top edge. Release: the button moves above the heading, stays selected, and the file on disk differs only by the moved lines.
2. Press Cmd+Z (Ctrl+Z): the original order comes back and the button is selected again.
3. Zoom the stage to 25 %, then press and release on an element with a tiny wobble: it is picked, no line appears, nothing moves.
4. Start a drag and press Escape: the line disappears and nothing is written.
5. On a design whose row uses `flex-direction: row-reverse`, drag a child: the inspector says "This element's place is set by its CSS, so it cannot be dragged. Use Move earlier or Move later." and nothing moves.
6. In a table, drag the first cell of a row past the last cell: the line is vertical, on the last cell's right edge, and the cell lands at the end of the row.
