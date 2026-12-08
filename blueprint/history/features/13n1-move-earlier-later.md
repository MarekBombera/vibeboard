# Feature: Move earlier / later

**From build-plan:** feature 13n1
**Build attempt:** 1
**Status:** verified 2026-12-08 at `/complete`: `pnpm verify` green (109 files, 1434 passed, 36 skipped); full browser suite 409 passed; dual `/audit current` plus re-review closed F-449..F-460; no independent review requested (`qualityGates.regular.independentReview` is `when-sensitive`, not invoked).
**Branch:** `feature/move-earlier-later`

Plan: `blueprint/reference/0.5.2-quality-of-life-plan.md` § Wave 3 intro and "13n", decisions D2 (siblings only; buttons and keys first; the drag may slip), D22 (focus zones), D24 (shortcut map: `Alt+↑` / `Alt+↓` move earlier / later), repo fact "Edit core (LT-1, LT-4)". 13n was split on 2026-12-08 (Bombic, in chat): 13n1 is this item, 13n2 is the drag with a drop indicator on this item's move core. Builds on 13m (`blueprint/history/features/13m-delete-element.md`): same edit path, same key port, same re-pick. Review class: **dual audit** (a second writer that now moves tags, and the frame message contract). Spec reviewed 2026-12-08 (Breaker Opus 5.5, Literalist Sonnet 5.5, both NEEDS-FIXES, no P0/P1); all P2s applied.

## Goal

In Edit mode the user moves the selected element one place earlier or later among its siblings: `Alt+↑` / `Alt+↓` in the stage zone, or the inspector's Move earlier / Move later buttons. The element's source range and its adjacent element sibling's source range swap places in the frame's HTML through the shipped Edit compare-and-write, so nothing else in the file changes and the shipped undo history restores it. The moved element stays selected and focus stays where it was, so the user can press the key again. A live-region line says what moved, naming it by `elementLabel` (tag plus id, e.g. "Moved p#intro earlier.").

This changes the 0.4 own-edit rule again. **New rule (13n1):** the panel's Edit mode changes an element's text and inline style in place, may remove one whole element (13m), and may **move one whole element past its adjacent element sibling** (the two source ranges swap; the bytes between them stay). It never adds tags and never moves an element into another parent (0.8). `/complete` patches the Notion 0.4 version page with this rule, and the build-plan 13n1 line's "cut a source range, insert it before or after a sibling" wording to "swap with its adjacent sibling" (13n2 adds the insert).

## In scope

1. **Edit core** (`src/disk/artboardEdit.ts`): a fourth edit variant `{ field: 'move', tagName, direction: 'earlier' | 'later' }` that swaps the numbered element's range with its adjacent element sibling's range, with refusals; the shared "own range" rule extracted from `removeElement` so delete and move use one rule; a successful move returns the element's new source number.
2. **Message contract**: a fourth strict `artboard:edit` variant `{..., field: 'move', tagName, direction}`; `artboard:edited` gains optional `movedTo`; `cd:key` gains `element-move-earlier` and `element-move-later`, both sent only over the frame's key port for a trusted keydown (as `element-delete`).
3. **Host** (`src/host/panelEdit.ts`): the move runs through `answerEditRequest` (same compare-and-write, same `recordEdit` undo step); the answer carries `movedTo`.
4. **Keys** (13g1 key table): two rows, `element-move-earlier` (`Alt+↑`) and `element-move-later` (`Alt+↓`), forwarded by an Edit-mode frame and matched on a frame stop while there is an Edit pick; never from the toolbar, inspector, comments panel or any other chrome control.
5. **Inspector**: Move earlier and Move later buttons in the header actions, with two new icons; tooltips and `aria-keyshortcuts` from the table.
6. **Feedback**: the element stays selected after a move (re-picked by its new number after the frame reloads; the stage pans to it when it went off-screen); focus stays in the frame, on the stop or on the button; the live region says "Moved h1#title earlier." / "Moved h1#title later." (`elementLabel`: tag plus id when it has one, else the tag); a refusal shows its copy in the inspector's error region (`aria-live`, always mounted in Edit: the inspector closes only by leaving Edit) and keeps the pick.
7. **Undo / redo**: one undo step per move (shipped history); undoing the latest move re-picks the element at its old number; redoing it flashes the frame, as 13m does for a delete.

## Out of scope

- The drag and its drop indicator (13n2). Moving into another parent, multi-select, a layers panel (0.8).
- Moving in Comment or Interact mode.
- Any MCP tool, tool argument, Agent-visible error code, runtime limit, sandbox or CSP change: `skills/vibeboard/SKILL.md` is unchanged.
- Rewriting comment selectors or a new comment field: a move never writes `comments.json`, and its answer carries no comment count (a move loses no target; see Data / contracts for the positional-selector limit).
- A toast for a move (the selection staying put is the feedback; Undo is the inspector's and Cmd/Ctrl+Z).
- Refusing a move where CSS decouples visual from source order (`order`, reversed flex, grid placement, absolute position). The keyboard move is defined on source order, and the re-pick shows where the element went; the drag (13n2) owns that refusal, since a drop indicator there would lie.
- Queuing or repeating a held key: a press while a move of that frame is in flight or waiting for its re-pick is ignored (Step 4), and the rows do not repeat.
- `frameMessageSchema.ts` edits beyond what follows from `FRAME_FORWARD_IDS` (the `cd:key` enum grows by itself); no new frame message (`cd:pick-source` is reused).

## Build loop

`workflow.stepReview: feature`, `checkpointCommits: disabled`: build every step on the branch, run each step's check, present the whole feature for review once; no checkpoint commits; `/complete` makes the one commit. Steps 3 and 4 typecheck only together (Step 3's new `FrameForwardId`s need Step 4's `pageKeys.svelte.ts` actions, `#actions: Record<ActionId, …>`): Step 3 runs its Vitest files, and `vp check` gates the end of Step 4. Iterate browser work on one spec (`vp build -c vite.webview.config.ts`, then `playwright test -c tests/browser <file> --grep "<test>"`); the full `pnpm test:browser` once at the end; `pnpm gallery` once (two new inspector buttons). `pnpm verify` green before review. Svelte edits go through `svelte-file-editor` with the Svelte MCP autofixer (rule 08).

## Build steps

- [x] **Step 1 - Edit core: the move variant**
  - `src/disk/editValues.ts`: `EditChange` gains `| { field: 'move'; tagName: string; direction: 'earlier' | 'later' }` (doc comment: "or the whole element moved past its adjacent element sibling"); `EditRefusal` gains `'not-movable'` and `'no-sibling'`. `src/disk/errors.ts` `EDIT_REFUSED_MESSAGES`: `'not-movable'`: "This element cannot be moved here. Ask the Agent to move it."; `'no-sibling'`: "There is no element to move past in that direction."
  - `src/disk/artboardEdit.ts`:
    - `EditResult`'s ok branch becomes `{ ok: true; html: string; movedTo?: number }` (only a move sets `movedTo`).
    - `checkedEdit` returns `| { move: { tagName: string; direction: 'earlier' | 'later' } }` for `field === 'move'` with a string `tagName` and `direction` exactly `'earlier'` or `'later'`; anything else for a move is `undefined` → `invalid-value`.
    - `editArtboardHtml`: the number-lookup refusals (`unknown-number`, `shared-number`) become `not-movable` for a move, as they become `not-removable` for a delete (the panel copy says "moved"). Then `assertParsedFrom`, then `moveElement`, passing the `entries` it already computed.
    - Extract from `removeElement` one private `ownRange({ html, element })` → `{ start, end } | undefined`: `undefined` when the element has no `sourceCodeLocation` or no `startTag` (an implied element); start = `startTag.startOffset`; end = `endTag.endOffset`, else `startTag.endOffset` for an HTML void element or a foreign element whose start tag ends in `/>`, else `undefined` (implied end tag). `removeElement` calls it (behaviour unchanged; the 13m tests stay green).
    - `moveElement({ html, document, entries, element, tagName, direction })`:
      1. Refuse `not-movable` when the element's lowercased tag name differs from the lowercased `tagName`, or it is an HTML-namespace `html`, `head` or `body`, or `ownRange` is `undefined`, or its parent is not an element (the document itself).
      2. The neighbour: walk `element.parentNode.childNodes` from the element in `direction`, skipping comment nodes and text nodes whose value is only ASCII whitespace (`\t \n \f \r` and space). The first other node decides: none → refuse `no-sibling`; a text node with other characters → refuse `not-movable` (the move would carry the element past visible text); an element → it is the neighbour only when it has an `ownRange` and the `entries` entry at its start offset holds exactly that one element (one rule for an untagged `script` / `style` / `title` / `textarea`, an SVG `<text>`, an implied element and a shared start offset: none of them qualify); else refuse `not-movable`.
      3. Order the two ranges by start offset as `first = [a1, a2)` and `second = [b1, b2)`. Refuse `not-movable` unless `a2 <= b1` (a foster-parented sibling sits inside its tree neighbour's range: `<div><table><tr><td>x</td></tr><p>y</p></table></div>` puts `p` (31-39) before `table` (5-47) in the tree, verified with parse5). Then `next = html.slice(0, a1) + html.slice(b1, b2) + html.slice(a2, b1) + html.slice(a1, a2) + html.slice(b2)`: the ranges swap, the gap (whitespace and comments) stays where it was. No line rule: siblings at the same indent keep it.
      4. Structure check `keepsTreeAfterMove`: `treeTokens` gains an optional `swap: readonly [ArtboardElement, ArtboardElement]`; when a node's child list holds both, it emits them in exchanged positions (everything else in place, adjacent text runs merged as today). The old tree's tokens with `swap: [element, neighbour]` and offsets mapped (`x` in second → `a1 + (x - b1)`; in the gap → `a1 + (b2 - b1) + (x - a2)`; in first → `b2 - (a2 - a1) + (x - a1)`; else `x`) and text unchanged must equal the tokens of `next`'s one re-parse; else refuse `not-movable`. `ponytail:` one full re-parse per move, as for delete and text.
      5. `movedTo` from that same re-parse (no second `parseArtboardDocument(next)`): the index in its `numberedElements` of the entry whose offset is the element's new start (`a1` when it moved earlier, `b2 - (a2 - a1)` when it moved later). Return `{ ok: true, html: next, movedTo }`. When the two ranges hold identical bytes, `next === html` (a no-op the caller does not write) and `movedTo` is still returned.
    - Header comment: "or moves the whole element past its adjacent element sibling (the two ranges swap)".
  - **Done when:** `src/disk/artboardEdit.test.ts` passes new cases, each asserting the exact result string and `movedTo`: in a `<div class="hero">` with an `<h1>`, a `<p>` and a `<button>` on their own indented lines, moving the `p` earlier and later, and the `button` earlier (the gap's newline and indent stay put; `movedTo` equals the re-parsed index); a move with an HTML comment in the gap (the comment stays in place); an element with children moved later (`movedTo` = the old number plus the number of numbered entries in the neighbour's range, the neighbour included); a void `<img>` and a self-closing SVG `<rect/>` swapped with siblings; `\r\n` line ends unchanged; two byte-identical `<li>` siblings (`html` unchanged, `movedTo` returned). Refusals: first child earlier and last child later → `no-sibling`; `<span>a</span> and <span>b</span>` → `not-movable`; a `<script>` neighbour and an SVG `<text>` neighbour → `not-movable`; an open `<li>` (no end tag) as element or neighbour → `not-movable`; the foster-parented `table` / `p` case above → `not-movable`; `body` → `not-movable`; a tag mismatch → `not-movable`; an unknown and a shared number → `not-movable` (text and styles keep `unknown-number` / `shared-number`); `direction: 'up'` and a missing `tagName` → `invalid-value`; the re-nest case "moving the span earlier re-wraps the em in a rebuilt b": in `<div><em>e</em>\n<span><b>bold</span></div>`, moving the `span` earlier would give `<div><span><b>bold</span>\n<em>e</em></div>`, which parse5 parses as the `em` inside a reconstructed `b` (verified) → `not-movable`. The 13m delete tests pass unchanged. Probe: dropping the `keepsTreeAfterMove` call fails the re-nest case.

- [x] **Step 2 - Wire contract and host answer**
  - `src/host/chromeMessageSchema.ts`: `artboardEditMoveSchema = z.strictObject({ ...artboardEditShape, field: z.literal('move'), tagName: tagNameString, direction: z.enum(['earlier', 'later']) })`, a fourth member of the union. `src/host/chromeMessages.ts` `toArtboardEdit`: `field === 'move'` → `{ sourceNumber, field: 'move', tagName, direction }`, after the delete branch, before the `'styles' in` check.
  - `src/disk/artboardEditFs.ts` `editArtboard`: keeps the core's `movedTo` from inside the `rewrite` closure and returns it on `EditArtboardResult` (`movedTo?: number`); `patchArtboard` unchanged.
  - `src/webview/hostMessageGuard.ts`: `artboard:edited` gains `movedTo: z.optional(z.int().check(z.gte(0)))` (optional on the wire because only move answers carry it).
  - `src/host/panelEdit.ts`: `postEdited` takes `movedTo` and adds it when it is a number; `answerEditRequest` passes `edited.movedTo` for a move (written or same bytes: every successful move answer carries it). Text, style, delete and history answers never carry it. `recordEdit` unchanged: a written move is one undo step.
  - **Done when:** schema tests: the move shape parses; with `value`, `styles` or `liveText` it is malformed; a missing or invalid `tagName`, a missing `direction` or `direction: 'up'` is malformed. `chromeMessages.test.ts`: `toArtboardEdit` maps the move key by key. `src/host/panelEdit.test.ts` (real temp workspace): a move writes exactly the swapped bytes and answers `artboard:edited` with `movedTo`; an `artboard:history` undo after it restores the original bytes; a stale `hash` answers `ui:error` and writes nothing; a `no-sibling` move answers `ui:error` with its copy and writes nothing. `hostMessageGuard` test: `movedTo: -1` and `1.5` reject the message.

- [x] **Step 3 - Key rows, the key port and frame forwarding**
  - `src/webview/frame/forwardKeys.ts`: rows `{ id: 'element-move-earlier', keys: [{ kind: 'named', key: 'ArrowUp', shift: false, alt: true }], repeat: false, forwardedIn: ['edit'] }` and `element-move-later` with `ArrowDown`, after `element-delete`. A new export `PORT_ONLY_KEYS: ReadonlySet<FrameForwardId>` = `element-delete`, `element-move-earlier`, `element-move-later` (the keys only a person may send).
  - `src/webview/frame/runtime.ts`: the keydown branch `if (id === 'element-delete')` becomes `if (PORT_ONLY_KEYS.has(id))` (same body: send on `keyChannel.port1` only when `event.isTrusted`, then return). The runtime's editable-origin test (the `composedPath()[0]` input / textarea / select / contentEditable check) moves into one exported `isEditableOrigin(event)` in `commentPicking.ts`, which both use. `src/webview/elementDelete.ts` `isPortOnlyKey` becomes `message.type === FRAME_KEY_MESSAGE && PORT_ONLY_KEYS.has(message.key)` (still the one function `hostBridge.svelte.ts` routes by; its comment names all three keys).
  - `src/webview/frame/commentPicking.ts` `blockWhilePicking`: today it stops every arrow key in Edit and Comment before the runtime's forward listener runs (both are window capture listeners; picking is installed first), so `Alt+↑` / `Alt+↓` never reach `frameForwardId`. It returns before blocking only for a trusted keydown that the runtime will forward and block itself: `mode === 'edit'`, `frameForwardId(event, 'edit')` is `element-move-earlier` or `element-move-later` (so not a repeat, not composing, no Shift / Ctrl / Meta), and not `isEditableOrigin(event)`. Every other arrow keydown, a held `Alt+↓` and an `Alt+↓` from a design input included, stays blocked as today.
  - `src/webview/shortcuts.ts`: `FORWARD_META` entries: scope `'frame-stop'`, phase bubble, group `Selection`; labels "Move the selected element earlier (Edit)" and "Move the selected element later (Edit)"; hint `Alt+↑↓ move` on the earlier row only (as `pick-parent` carries the pair's hint; spelled out, not `⌥`, because `hintRows` is one string for every platform). `shortcutApplies` returns `hasEditPick` for both (no other row uses `Alt+↑/↓` on a stop: `frame-nudge` needs Alt up, `frame-width` is `Alt+←/→`).
  - **Done when:** `forwardKeys.test.ts`: `Alt+↑` / `Alt+↓` forward in Edit only (not Interact, not Comment), not on repeat, not with Shift, Ctrl or Meta, not while composing; plain `↑` / `↓` still match no row. `shortcuts.test.ts`: on zone `frame-stop` with `hasEditPick` each key matches its row, without a pick nothing; zone `chrome` and `overlay` never; the sheet lists both rows under Selection; `hintRows` for an Edit pick contains `Alt+↑↓ move`; 13m's table-driven "only these rows changed" test extended to the two new rows. `elementDelete.test.ts`: `isPortOnlyKey` is true for the three port keys and false for `undo`. `runtime.test.ts` pins still pass (the size budget: re-baseline `RUNTIME_SIZE_BUDGET` with a note only if these rows push it over). Browser checks for this step run at the end of Step 4 (`moveElement.spec.ts`): with focus in an Edit frame and a pick, a real `Alt+↓` reaches the chrome over the key port (the posted request is `artboard:edit {field: 'move', direction: 'later'}`), while plain `↓` still steps to the child; a held `Alt+↓` (repeat events after the first) sends one request and the frame's scroll position does not change; a design script that posts window `cd:key {key: 'element-move-later'}` and dispatches a synthetic `Alt+↓` right after a real click posts no `artboard:edit`. Probe: sending the move keys on the window path in `runtime.ts` (not the port) fails the forged test.

- [x] **Step 4 - Chrome move action and inspector buttons**
  - `src/webview/elementMove.ts` (new, pure; owner: the element-move rules): `moveRefusal(pick)` → `undefined` or copy (`pick.isPage`: "The whole frame cannot be moved here. Drag its title to move it."; no `pick.edit`, a null number or a shared number: "This element cannot be moved here. Ask the Agent to move it.", the same text as the host's `not-movable`, pinned by a test); `moveAnnouncement({ label, direction })` → `Moved section.hero earlier.` / `… later.` (`label` from 13m's `elementLabel`). No string says "artboard".
  - `src/webview/editRequests.ts`: `EditCommit` = `{ key } & (Exclude<EditChange, { field: 'delete' } | { field: 'move' }> | (Extract<EditChange, { field: 'delete' }> & { label: string }) | (Extract<EditChange, { field: 'move' }> & { label: string }))`. `nextSend`'s builder checks delete, then move (`{ field: 'move', tagName, direction }`), then `'styles' in`, then text. One predicate `isUnpreviewed(request)` (a delete or a move) replaces the delete-only checks where the rule is "no preview": `previewed: false` on adopt, and a refusal reloads no frame for it. `answerEdit` returns `moveDone: { frameId, sourceNumber, movedTo: number | undefined, baseHash, direction, label } | undefined`, set for every adopted move answer. `editDrafts.ts` never builds a move commit.
  - `src/webview/editState.svelte.ts` `handleMove(frameId: string, direction: 'earlier' | 'later'): boolean`: the same gate as `handleDelete` (Edit, a pick in `frameId`, a live iframe; else `false`). It returns `true` and sends nothing while a move or delete for that frame is in flight or waiting, or a re-pick for that frame is pending (`#pendingRepick?.frameId === frameId`): a second press against the old numbers would be dropped by `nextSend` as "Not saved", and ignoring it is quieter. A `moveRefusal` sets the request error keyed to the pick and returns `true`. Else `#clearRepick()` (as `handleDelete`: no stale undo latch survives a new structural edit), `enqueueEdit({ key, field: 'move', tagName: pick.tagName, direction, label: elementLabel(pick) })`, `#pump`, return `true`. The pick stays while the move is in flight (drafts of the element committed on blur already sit ahead of it in the queue; a text answer adopted with its preview keeps `documentVersion`, so the move still sends, with the frame's new hash). Focus is not moved here.
  - On `moveDone`, `handleEditAnswer`, in this order:
    - **Same bytes** (`answer.hash === baseHash`, identical siblings): nothing changed on disk or in the DOM, so no reload and no `#lastStructural`; when the pick is still the moved element and `movedTo` is a number, send `cd:pick-source {sourceNumber: movedTo}` to the unchanged document and set `#pendingPan`, so the pick follows to the twin and the next press moves on (F-450); announce `moveAnnouncement`.
    - **Adopted, changed:** reload the frame (the live DOM is in the old order and numbers inside both ranges shifted). Any pick in this frame is cleared at once (`picker.clearPick()`: its number is stale in the new document, F-449; the delete answer does the same); a pick in another frame is kept. Only when the cleared pick was the moved element (same `frameId` and `sourceNumber`) or there was no pick, and `movedTo` is a number: set the re-pick latch `{ frameId, sourceNumber: movedTo, hash: answer.hash }`. Record `#lastStructural` (below). When `document.activeElement` is that frame's iframe, call its `focus()` again after the reload, so the new document keeps keyboard focus (13m's delete focuses the iframe the same way); a stop or a button keeps focus untouched. Announce.
    - **Not adopted** (a newer post or the move's own watcher echo won and already reloaded the frame): announce only; no re-pick and no undo feedback (`ponytail:` beside the shipped 200 ms one in `panelEdit.ts`: the file moved but the selection is lost).
    - A refusal (`ui:error`) keeps the pick and shows the copy (shipped path; no reload, since a move has no preview).
  - Re-pick: the shipped `#pendingRepick` / `#pendingPan` path (13m Step 6) is reused as is: on the frame's next `cd:ready` in Edit with the matching hash it sends `cd:pick-source {movedTo}` and pans when the restored pick is off-screen. `#lastDelete` becomes `#lastStructural = { frameId, sourceNumber, baseHash, hash }` (`sourceNumber` = the element's number before the edit), set by an adopted changed delete or move; `#deleteStepFeedback` (renamed `#structuralStepFeedback`) keys on it, so undoing the latest move re-picks the element at its old number and redoing it flashes the frame. The delete toast is unchanged: it is still set only in the `deleteDone` branch. `ponytail:` as 13m: only the latest structural edit per page session gets this feedback.
  - `src/webview/pageKeys.svelte.ts`: actions `'element-move-earlier': (from) => from !== undefined && this.#edit.handleMove(from, 'earlier')` and `…-later`, behind the shipped `handleFrameKey` guards; they arrive only over the key port.
  - `src/webview/Stage.svelte` `handleLabelKeydown`: the two rows → prop `onElementMove: (id: string, direction: 'earlier' | 'later') => boolean` → `edit.handleMove` (wired in `DesignPage.svelte`), prevented only when it returned `true`. `labelShortcuts` gains both ids. Focus stays on the stop.
  - `src/webview/ui/icons.ts`: `move-earlier` and `move-later` (an arrow to a bar; distinct from `arrow-up` / `arrow-down`, which select parent and child). `src/webview/Inspector.svelte` header actions, before the trash button: `IconButton icon="move-earlier"` label "Move earlier" and `move-later` "Move later", `title` / `aria-keyshortcuts` from the rows, `aria-disabled` with no pick; a click runs `onMove(direction)` → `handleMove(pick.frameId, direction)`. Focus stays on the button (the header renders with no pick, so it survives the re-pick).
  - **Done when:** `vp check` passes (Steps 3 and 4 together). `elementMove.test.ts` (refusal copy for a page pick, no `edit`, a null and a shared number; the copy equals the host's; both announcements). `editRequests.test.ts`: a move commit is sent as `{field: 'move', tagName, direction}` only; its answer is adopted unpreviewed with `moveDone` (with and without `movedTo`); a refused move reloads no frame; a move queued behind a text save of the same element sends after it with the post-save hash. Browser (`moveElement.spec.ts`, a frame with a hero `div` holding an `h1`, a `p` and a `button`; answers built with the real `editArtboardHtml` and `sourceTaggedHtml`), each press waiting for the re-pick before the next: the `p` picked by click and moved with `Alt+↑` from the frame: the request is right, the frame reloads in the new order, the `p` is picked again (the inspector shows it), the live region reads "Moved p#intro earlier." and `document.activeElement` is the frame's iframe; two `Alt+↓` presses with no mouse move the `h1` to the end, and a third still posts a move; an `Alt+↓` while a move is in flight posts nothing more; `Alt+↑` on the first child shows "There is no element to move past in that direction." and keeps the pick; a same-bytes answer (two identical `p` twins) reloads nothing and moves the pick to the second twin (`movedTo`), and a following Cmd/Ctrl+Z re-picks nothing; a pick of another element in the same frame made while the move is in flight is gone after the answer (F-449), and one in another frame is still the pick; the inspector's Move later moves the picked element and focus stays on the button; `Alt+↓` on the frame's stop with an Edit pick moves it (focus stays on the stop), and with no pick posts nothing; `Alt+↓` with focus in an inspector field posts nothing; Cmd/Ctrl+Z after a move restores the order and re-picks the element. Plus Step 3's browser checks.

- [x] **Step 5 - Docs, catalogs and the architecture gate**
  - System map: **Message contract** rows (`artboard:edit` move variant, `artboard:edited` `movedTo`, `cd:key` adds the two ids and names all three port-only keys), the 9c "Panel edit message" prose (a move swaps ranges; `movedTo`), and the **Last verified** line. No new Runtime map edge (`cd:pick-source` already sits on `Chrome --> Frames`); if `frameMessages.test.ts` pins the `cd:key` list in the table, update the row.
  - `.claude/rules/05-single-job.md` catalog: `artboardEdit.ts` also moves an element (`moveElement`, the one own-range rule `ownRange`). `.claude/rules/08-svelte-chrome.md`: `elementMove.ts`, the one element-move rule module; `elementDelete.ts` reads "element-delete rules and the one port-only key test `isPortOnlyKey`"; frame runtime: `forwardKeys.ts` also owns `PORT_ONLY_KEYS`, `commentPicking.ts` the one editable-origin test `isEditableOrigin`; `editState.svelte.ts` owns `handleMove` and the structural re-pick.
  - `docs/edit-mode.md`: a short Move section (keys, the buttons, what is refused, that a move reloads the frame and keeps the selection) and "What a save writes" adds "or, for a move, swaps that element's source with its sibling's".
  - README / CHANGELOG: one line each.
  - Architecture gate: `node scripts/check-architecture.mjs` (inside `pnpm run check`); follow the fix it names; render only when asked (`pnpm architecture:render`), review the diagram against the Runtime map, then `pnpm architecture:reviewed`; never record a review not done.
  - **Done when:** `pnpm verify` green (architecture gate included); the full `pnpm test:browser` green once; `pnpm gallery` reviewed for the inspector header in both themes.

## Files / areas

- Disk: `src/disk/artboardEdit.ts`, `src/disk/editValues.ts`, `src/disk/errors.ts`, `src/disk/artboardEditFs.ts` (+ their tests).
- Host: `src/host/chromeMessageSchema.ts`, `src/host/chromeMessages.ts`, `src/host/panelEdit.ts` (+ tests).
- Frame runtime: `src/webview/frame/forwardKeys.ts`, `src/webview/frame/runtime.ts` (one condition; the editable test moves out), `src/webview/frame/commentPicking.ts` (`isEditableOrigin`; let a forwardable `Alt+↑/↓` through in Edit).
- Chrome: `src/webview/shortcuts.ts`, `src/webview/pageKeys.svelte.ts`, `src/webview/editState.svelte.ts`, `src/webview/editRequests.ts`, `src/webview/elementMove.ts` (new), `src/webview/elementDelete.ts` (`isPortOnlyKey`), `src/webview/hostMessageGuard.ts`, `src/webview/Inspector.svelte`, `src/webview/Stage.svelte`, `src/webview/DesignPage.svelte` (wiring), `src/webview/ui/icons.ts`.
- Tests: `tests/browser/moveElement.spec.ts` (new); the Vitest files above.
- Docs: `blueprint/context/system-map.md`, `docs/architecture/` (scripts only), `docs/edit-mode.md`, rules 05 / 08 catalogs, README, CHANGELOG. Not `skills/vibeboard/SKILL.md`.

## Data / contracts

- **chrome → host `artboard:edit`, move variant:** `{type, requestId, pageId, frameId, sourceNumber, hash, field: 'move', tagName, direction: 'earlier' | 'later'}`, strict; an extra key is malformed (`MALFORMED_EDIT_MESSAGE`). Same one-in-flight queue, same answer (`artboard:edited` or `ui:error {requestId, message}`), same compare-and-write (`rewriteArtboard`: hash compare → conflict; same bytes → no write; else one `updateArtboard({ baseHash })` under the lock).
- **host → chrome `artboard:edited`:** adds optional `movedTo` (integer ≥ 0): the moved element's source number in the new document, on every successful move answer (same bytes included); absent on text, style, delete and history answers. The chrome still handles a move answer without it (reload, no re-pick).
- **frame → chrome `cd:key`:** the enum gains `element-move-earlier` and `element-move-later` (forwarded in Edit only, blocked from the design). Like `element-delete` they travel only over the frame's key port, only for a trusted keydown (`PORT_ONLY_KEYS`); a window `cd:key` with either is dropped by the bridge.
- **chrome → frame:** no new message; `cd:pick-source {sourceNumber: movedTo}` re-picks after a move, on the frame's next `cd:ready`.
- **Disk:** the artboard HTML's two sibling ranges swap (Step 1 rule); everything outside `[a1, b2)` and the gap between them is byte-identical; meta by `updateArtboard`. `comments.json`, `canvas.json`, `manifest.json` untouched.
- **Trust.** Trusted actor: the panel's own chrome (schema-checked; the edit core re-checks tag, siblings, ranges and tree). A design's script can post any window message and any `cd:pick`, so the move keys ride the key port (13m F-430 / F-443 / F-447 design, unchanged); the stop keys and inspector buttons are the chrome's own trusted events. A forged `cd:pick` followed by a real `Alt+↓` moves whatever the forged pick names, within the same frame, through the tag check: the same ceiling 13m accepted for delete (F-439).
- **Concurrency:** base hash plus the workspace lock; an Agent write in between is a conflict and nothing moves.
- **Refusals (panel copy, `EditRefusedError`):** `not-movable` (new; also an unknown or shared number, a tag mismatch, visible text or a neighbour without its own range or entry, overlapping ranges, a re-nesting swap), `no-sibling` (new), `invalid-value`, `too-large`, conflict and busy as shipped. The chrome's own refusal (page pick, no number, shared number) sends nothing.
- **Siblings.** The neighbour is the adjacent element sibling in the source tree (comments and whitespace skipped). `ponytail:` (in `moveElement`) an element hidden by CSS counts as a sibling, so a move past it changes nothing visible (the re-pick shows the element where it was), while the frame's `←` / `→` skip such elements; and a move reorders any `<script>` inside either range, so after the reload design scripts run in the new order. Upgrade path: the pick reports the rendered neighbour's number and the move names it (13n2's target variant).
- **Comments.** A move writes no comment. A comment on the moved element or its neighbour whose selector is positional (`:nth-of-type` / `:nth-child`) may now resolve to the other one: the shipped `stale` flag shows it when the markup differs; when the two are byte-identical it reads as current. Same recorded limit and upgrade path as 13m (`lostTargetCount`'s `ponytail:`); no new code.
- **New 0.4 own-edit rule:** Goal. Recorded here; the Notion 0.4 version page is patched at `/complete`.

## Testing

- Baseline at `/feature` (2026-12-08, `main` `cd44d1a`): `pnpm verify` green, 108 files, 1418 passed, 36 skipped.
- Vitest (`pnpm test`): Steps 1-4 name the cases; byte equality of the file is proven in `artboardEdit.test.ts` and `panelEdit.test.ts`.
- Browser (`pnpm test:browser`): Steps 3-4 in `moveElement.spec.ts`; the harness has no real disk, so answers use the real `editArtboardHtml` and `sourceTaggedHtml`.
- Probes (at most 3): drop `keepsTreeAfterMove`; send the move keys on the window path; drop `isUnpreviewed` for a move (a refused move then reloads the frame: the `editRequests.test.ts` case fails).
- F5 (batched, Cursor): `Alt+↑` / `Alt+↓` from inside a frame on macOS (Option+arrow reaches the frame and is not taken by Cursor; focus survives the reload for a second press), from a stop, and the inspector buttons; Cmd+Z restores; the file on disk differs only by the swapped ranges.

## Notes for the AI

- One message, four strict variants: discriminate `field === 'move'` right after `field === 'delete'` everywhere (`checkedEdit`, `toArtboardEdit`, `nextSend`), before the `'styles' in` checks.
- 13n2 will add a "move before / after this target" wire variant and reuse `moveElement`'s swap generalized to a range insert; do not build it now. Keep `ownRange` and the `treeTokens` option shaped so a target insert can reuse them, but no unused parameters.
- The frame must reload after a changed move: numbers inside both ranges change. Scroll and page state reset as after any undo step (the shipped `ponytail:` in `editRequests.ts`).
- On macOS, `Alt` is Option; `event.key` stays `ArrowUp` / `ArrowDown` with Option held, so the `named` matcher holds.
- Rule 03: no new dependency; the edit core stays pure and parse5-only; the chrome rules sit in one pure module with one colocated test.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":34226,"specSha256":"5cd061c68d54b9b8355adb5fbb80c39ef94a947da359e3071a3f3b85c4e32034","branch":"refs/heads/feature/move-earlier-later","head":"cd44d1a3f9323bb4f0237979ffab91787d4fc23d","baseRef":"refs/heads/main","baseCommit":"cd44d1a3f9323bb4f0237979ffab91787d4fc23d","sourceTree":"8ccf31c40130d89f01cf13bc90119c45382aabe7","landing":"local-merge","absentOptional":[]} -->

## Findings

### 13n1/F-449 [P2] closed - A kept pick in the moved frame sends stale numbers until the reload lands

**File:** src/webview/editState.svelte.ts:587 (`#moveDone`; same hole in the delete branch)
**Found:** 2026-12-08 by /audit (scope: current; lens: all; 13n1) (found by: breaker)
**Why it matters:** After an adopted changed move, `reloadFrame` bumps `documentVersion` at once, but a pick of another element in the same frame keeps its pre-move `sourceNumber` until the new document's `cd:ready` drops it. In that gap Move / Delete buttons, `Alt+↑/↓` on the stop or a new draft key the stale number against the new hash and pass `nextSend`. In `<ul><li>A</li><li>B</li><li>C</li></ul>`, moving A later while B is picked, then clicking Move later, moves A again (both `li`, so the tag check passes). Verified by reading the code; not reproduced in a browser.
**Suggested fix:** In `#moveDone` and the delete branch, clear any kept pick that sits in `frameId` (the reload drops it anyway); keep a pick in another frame. Browser case: a same-frame pick made while the move is in flight is gone after the answer.
**Resolution:** `#moveDone` (adopted, changed) and the delete answer branch clear any kept pick in the edited frame (`#clearFramePick`) at the answer; only the moved element's own pick (or none) sets the re-pick latch; a pick in another frame is kept. Proved by the new browser cases `moveElement.spec.ts` and `deleteElement.spec.ts` "a pick in the same frame made while the … is in flight is gone after the answer" (read in the answer's own task; both fail with the clear removed); the other-frame test still passes. Closed 2026-12-08 by fresh re-review (Sonnet 5.5 high): defect gone, no regression.

### 13n1/F-450 [P3] closed - A same-bytes move announces a move but leaves the pick on the first twin

**File:** src/webview/editState.svelte.ts:603 (`#moveDone` same-bytes branch)
**Found:** 2026-12-08 by /audit (scope: current; lens: all; 13n1) (found by: breaker)
**Why it matters:** `<li>a</li><li>a</li><li>b</li>`: Alt+↓ on the first `li` reads "Moved li later.", the pick stays on index 0, and every later press repeats the same no-op, so the element can never pass `b`.
**Suggested fix:** On a same-bytes answer with `movedTo`, send `cd:pick-source {movedTo}` to the unchanged document (no reload), so the selection follows and the next press moves on. Update the spec's same-bytes line.
**Resolution:** A same-bytes adopted answer with a number `movedTo`, while the pick is still the moved element, sends `cd:pick-source {sourceNumber: movedTo}` to the unchanged frame and sets `#pendingPan`; spec Step 4 Same-bytes bullet and Done when updated. Proved by `moveElement.spec.ts` same-bytes test on real twin `p`s (the pick lands on `movedTo`, no reload; fails with the send removed). Closed 2026-12-08 by fresh re-review (Sonnet 5.5 high): defect gone, no regression.

### 13n1/F-451 [P3] closed - Inspector title cut to "IN…" by the two new header buttons

**File:** src/webview/Inspector.svelte:224 (header actions)
**Found:** 2026-12-08 by /audit (scope: current; lens: all; 13n1) (found by: lead (gallery 115-inspector-text, both themes))
**Why it matters:** At the default inspector width the header title "Inspector" truncates to "IN…" once Move earlier / Move later join the actions.
**Suggested fix:** Keep the title whole at the default width (e.g. tighten or regroup the header actions); recheck the gallery inspector shots in both themes.
**Resolution:** `PanelHeader.svelte`: the title no longer shrinks (`flex: 1 0 auto`) and the actions may shrink; `Inspector.svelte` `.steps` wraps (right-aligned), so the header buttons flow onto a second line instead of cutting the title; no button removed. Checked in the `pnpm gallery` inspector shots, both themes. Closed 2026-12-08 by fresh re-review (Sonnet 5.5 high): defect gone, no regression. Then at Bombic's ask (2026-12-08) tidied to one row: PanelHeader puts the actions on their own grid row under the title (DOM and tab order unchanged: title, actions, close), Inspector groups split by dividers; fits at the 240 px minimum (gallery 115, 121, 129 both themes; sidePanels.spec 16 passed; vp check green).

### 13n1/F-452 [P3] closed - hostBridge comment still names only element-delete as port-only

**File:** src/webview/hostBridge.svelte.ts:213
**Found:** 2026-12-08 by /audit (scope: current; lens: all; 13n1) (found by: literalist)
**Why it matters:** The comment above `armKeyPort` says the runtime sends element-delete on the port; three keys (`PORT_ONLY_KEYS`) do now.
**Suggested fix:** Name the port-only keys (`PORT_ONLY_KEYS`).
**Resolution:** The `armKeyPort` comment names the port-only keys (`PORT_ONLY_KEYS`: element delete, move earlier, move later). Closed 2026-12-08 by fresh re-review (Sonnet 5.5 high): defect gone, no regression.

### 13n1/F-453 [P3] closed - Browser test title claims a no-sibling refusal it never feeds

**File:** tests/browser/moveElement.spec.ts:178
**Found:** 2026-12-08 by /audit (scope: current; lens: all; 13n1) (found by: literalist)
**Why it matters:** The title says "the last has no sibling" but the test only asserts a third `later` request is posted.
**Suggested fix:** Rename the title or assert the refusal.
**Resolution:** Renamed to "two Alt+↓ presses with no mouse move the h1 to the end; a third still posts a move" (what it asserts). Closed 2026-12-08 by fresh re-review (Sonnet 5.5 high): defect gone, no regression.

### 13n1/F-454 [P3] closed - Same-frame in-flight pick not covered by the browser test

**File:** tests/browser/moveElement.spec.ts:275
**Found:** 2026-12-08 by /audit (scope: current; lens: all; 13n1) (found by: literalist)
**Why it matters:** Done-when covers "a pick … made while the move is in flight"; only the other-frame case is tested.
**Suggested fix:** Add the same-frame case with the F-449 fix (the pick is cleared after the answer).
**Resolution:** Covered by the new same-frame in-flight browser case added with F-449 (`moveElement.spec.ts`). Closed 2026-12-08 by fresh re-review (Sonnet 5.5 high): defect gone, no regression.

### 13n1/F-455 [P3] closed - shortcuts.test comment points "below" at a test above

**File:** src/webview/shortcuts.test.ts
**Found:** 2026-12-08 by /audit (scope: current; lens: all; 13n1) (found by: literalist)
**Why it matters:** Misleading pointer.
**Suggested fix:** Say "above".
**Resolution:** Comment now says "above" (the `13m: skipping rows …` test precedes it). Closed 2026-12-08 by fresh re-review (Sonnet 5.5 high): defect gone, no regression.

### 13n1/F-456 [P3] closed - Rule 05 catalog omits the shared `targetRange` helper

**File:** .claude/rules/05-single-job.md (artboardEdit.ts line)
**Found:** 2026-12-08 by /audit (scope: current; lens: all; 13n1) (found by: literalist)
**Why it matters:** `removeElement` and `moveElement` share `targetRange` (tag, html/head/body, `ownRange`); the catalog names only `ownRange`.
**Suggested fix:** Name `targetRange` in the catalog line.
**Resolution:** Rule 05's `artboardEdit.ts` line names `targetRange` (tag, not html / head / body, over `ownRange`; shared by delete and move). Closed 2026-12-08 by fresh re-review (Sonnet 5.5 high): defect gone, no regression.

### 13n1/F-457 [P3] closed - Spec announcement examples omit the id the label carries

**File:** blueprint/context/current-feature.md (Goal, In scope 6, Step 4 Done when)
**Found:** 2026-12-08 by /audit (scope: current; lens: all; 13n1) (found by: literalist)
**Why it matters:** `elementLabel` gives `p#intro`, so the live region reads "Moved p#intro earlier."; the spec says "Moved p earlier.".
**Suggested fix:** Reword the spec examples to the `elementLabel` form.
**Resolution:** Spec Goal, In scope 6 and Step 4 Done when use the `elementLabel` form ("Moved p#intro earlier.", "Moved h1#title earlier."). Closed 2026-12-08 by fresh re-review (Sonnet 5.5 high): defect gone, no regression.

### 13n1/F-458 [P3] closed - Undo / redo of a structural edit leaves the F-449 stale-pick gap

**File:** src/webview/editState.svelte.ts:642 (`stepDone` branch)
**Found:** 2026-12-08 by /audit re-review (scope: current; 13n1) (found by: re-reviewer)
**Why it matters:** The step reloads the frame but kept a pick of another element in it, holding pre-step numbers until `cd:ready`.
**Suggested fix:** Clear the frame's pick after the reload, as F-449.
**Resolution:** `#clearFramePick` after the adopted step's `reloadFrame`. P3, no re-review: moveElement, deleteElement, editMode and keyboard browser specs green (96 + 67), `pnpm verify` green.

### 13n1/F-459 [P3] closed - Spec still says three Alt+↓ presses

**File:** blueprint/context/current-feature.md:85
**Found:** 2026-12-08 by /audit re-review (scope: current; 13n1) (found by: re-reviewer)
**Why it matters:** F-453 renamed the test (two presses reach the end, a third still posts); the Done when did not follow.
**Suggested fix:** Reword the spec.
**Resolution:** Spec reworded. P3, no re-review.

### 13n1/F-460 [P3] closed - Inspector header group children not indented

**File:** src/webview/Inspector.svelte:212
**Found:** 2026-12-08 by /audit re-review (scope: current; 13n1) (found by: re-reviewer)
**Why it matters:** Cosmetic: the new group spans' children sat at the parent's indent.
**Suggested fix:** Indent one level.
**Resolution:** Indented; svelte-autofixer clean, `vp check` green. P3, no re-review.
