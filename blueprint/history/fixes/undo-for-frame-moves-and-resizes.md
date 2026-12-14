# Fix: Undo for frame moves and resizes

**Type:** Fix
**Status:** verified
**Branch:** fix/undo-for-frame-moves-and-resizes

## The problem

Undo / redo (9f) covers only the panel's own HTML writes in Edit mode
(`src/host/editHistory.ts`: whole-file snapshots per frame). A frame move (title drag, arrow nudge)
or a width resize (handle, Alt+←/→, Edit only since 15c) is written to `canvas.json` by
`frame:place` (`placeFrameFromChrome`, `src/host/artboardDisk.ts`) and records nothing, so
Cmd/Ctrl+Z and the inspector's Undo cannot take it back. Bombic expects it to, like every other
change he makes in the panel (decided 2026-12-14, after 15c).

## The fix

One undo stack per frame, shared by HTML edits and placements, in the order the user made them.
Cmd/Ctrl+Z undoes the frame's last change, whichever kind it was.

### History model (`src/host/editHistory.ts`)

- The stack holds changes, type `HistoryChange` (not "step": `HistoryStep` is already
  `'undo' | 'redo'`):
  - `{ kind: 'html', before: { html, hash }, after: { html, hash } }`
  - `{ kind: 'place', before: Placement, after: Placement }`, `Placement = { x, y, width }`.
- `undo` and `redo` stay one list each, capped together at `MAX_HISTORY_STEPS`. A new change of
  either kind pushes onto `undo` and empties `redo`.
- Undo applies the top `undo` change's `before`; redo the top `redo` change's `after`. The top
  change's `kind` picks the axis. Each step writes one axis only.
- An **axis is held** when a change of that kind sits in `undo` or `redo`. A held axis has a
  current value: the `after` of its newest `undo` change, else the `before` of its oldest
  `redo` change (the value the last write or step left on disk). An axis that is not held has no
  current value and is ignored by every rule below.
- When the cap evicts an axis's last change, that axis stops being held.

Exports (internal; callers updated in the same change):

- `recordEdit({ pageId, frameId, base, next, epoch })`: as today. If the html axis is held and
  its current hash is not `base.hash`, the html changes are dropped first (the place changes
  stay); then `{ kind: 'html', before: base, after: next }` is pushed.
- `recordPlace({ pageId, frameId, before, after, epoch })`: new, same shape. If the place axis
  is held and its current is not `before`, the place changes are dropped first; then the change
  is pushed.
- `historyStepTarget({ pageId, frameId, step })`: returns the top change for that step, or
  undefined.
- `recordStep({ pageId, frameId, step, change, epoch })`: moves the top change between the lists
  after its write succeeded. The write's own base check (`updateArtboard`'s `baseHash`,
  `placeFrame`'s `base`) is what proves disk matched. Built: `change` is the change
  `historyStepTarget` returned; when the top differs (the history changed meanwhile), that axis
  is forgotten, since disk no longer matches what the history holds.
- `keepUnchangedHistories({ pageId, frames })`: each frame now carries `{ id, hash, x, y,
  width }`.

### What forgets what

| Event | Forgets |
| --- | --- |
| html step: `ConflictError` | the frame's html changes |
| place step: `FrameMovedError` | the frame's place changes |
| either step: `ArtboardNotFoundError` | the frame's whole history |
| `recordEdit`, html current ≠ `base.hash` | html changes (then pushes) |
| `recordPlace`, place current ≠ `before` | place changes (then pushes) |
| outside rule, posted hash not held by the html axis | html changes |
| outside rule, posted placement not held by the place axis | place changes |
| busy, disk error | nothing |

"Held by the axis" means the axis's current, or any of its changes' `before` / `after`. A history
left with no changes is deleted. Forgetting one axis keeps the other axis's changes in their
order: the axes never depend on each other.

So an Agent `place_frame` drops the user's placement undo for that frame and keeps their text
undo; an Agent HTML write does the reverse.

### Recording a placement (`placeFrameFromChrome`)

- Read `historyEpoch()` before the `resolveRequestedPage` await, as `answerEditRequest` does.
- After `placeFrame` succeeds, take the frame's stored `{ x, y, width }` from its result
  (`frames.find(id)`), not the message: `placeFrame` clamps the width. `before` is the message's
  `base` (`placeFrame` already checked it against disk under the lock).
- If all three fields of `before` and the stored value are `===` equal, record nothing. Else
  `recordPlace`. A refused or failed `frame:place` records nothing.

### Stepping a placement (`answerHistoryRequest`)

- `artboard:history` keeps its shape `{ requestId, pageId, frameId, step }`; the host still
  writes only values its history holds.
- A `place` target calls `placeFrame({ page, id, x, y, width, base })` with the target
  placement and `base` = the place axis's current. `label` and `group` are omitted, so they stay.
  It takes the lock; never wrap it.
- On success: `recordStep`, answer `artboard:placed`, then refresh the panel: `void
  refreshPanel(...)`, so the stage shows the placement without waiting for the watcher. Built:
  no `.catch`, since `refreshPanel` never rejects (it logs its own failures).
- The write acts on the requested page (`resolveRequestedPage`), never the open page. Built:
  the answer carries no page, and `refreshPanel` re-reads the open page, as every panel handler's
  refresh does.
- `panelRequestCopy.ts`: `editRequestErrorMessage(error, 'history')` maps `FrameMovedError` to
  the existing `HISTORY_CLEARED_MESSAGE` ("This frame changed on disk, so its undo history was
  cleared."). `FrameMovedError`'s own message is Agent copy and never reaches the panel.
- The `catch` forgets per the table above.

### `artboard:placed` (host → chrome)

- `{ type: 'artboard:placed', requestId, frameId, canUndo, canRedo }`, on the answer path like
  `artboard:edited`. Add it wherever `artboard:edited` is declared: `hostMessageGuard.ts`,
  `hostMessages.ts`, `PanelAnswer` in `panelOutbox.ts`, and the system map's message table.
- Chrome (`editRequests.ts`, beside its `artboard:edited` branch): ends the step request,
  applies the flags to that frame's record (a new flags-only update in `canvasFrames.ts`; never
  `adoptEditAnswer`, which is html-gated), never reloads the frame or adopts html, and announces
  the same "Undone in <frame>." / "Redone in <frame>." as an html step. The placement itself
  arrives in the refresh's `canvas:updated`.

### Chrome: which frame Undo acts on

- Undo follows the user's last change. A posted `frame:place` makes that frame the history frame
  (`EditState.historyFrameId`), in any mode, as an Edit pick from the focused frame does today.
  Consequence, accepted: after moving frame B, Undo acts on B; frame A's text undo comes back by
  picking A again. A refused `frame:place` still moves the history frame; B then has nothing to
  step.
- The key rule is unchanged (`historyKeyStep`): Edit always takes Cmd/Ctrl+Z; Interact and Comment
  take it only when the history frame can step. So a move in Interact followed by Cmd+Z undoes the
  move; with nothing to step it passes on to the editor.
- Tiles can be moved, so a tile holds place changes; a frame with html history can also become a
  tile (emptied, or a render error), so it can hold html changes too. `isSendableStep` accepts a tile as well as an iframe, so a step on a tile is sent, not
  silently dropped while its key was prevented.
- The inspector's Undo / Redo buttons act on the same history frame, as today.

### Must not break

- HTML undo / redo, the delete toast's Undo, and rule 02's "Undo / redo writes only bytes the
  host's history holds, never HTML from the chrome" (now: values, for placements).
  Built (audit F-539): a posted `frame:place` closes that frame's delete toast, since a move keeps
  the hash and would otherwise leave the toast's Undo popping the move.
- 15c: resize by hand stays Edit only; a reverted gesture posts no `frame:place`, so it records
  nothing.
- A history step never moves a frame the Agent moved since (checked by `placeFrame`'s `base`).

## Out of scope

Undo for label, group, rename, delete (has its own toast Undo), page ops, Agent changes, or a
history that survives a panel close. No `canvas.json`, MCP, frame runtime or agent skill change.

## Build steps

### Step 1. Shared history in the host

- [x] `editHistory.ts`: the model, exports and forget table above.
- [x] `artboardDisk.ts` `placeFrameFromChrome`: record the stored placement after a successful
  write.
- [x] `panelEdit.ts` `answerHistoryRequest` and `panelRequestCopy.ts`: the place step, its
  answer, refresh, copy and per-kind forgetting.
- [x] `hostMessageGuard.ts`, `hostMessages.ts`, `panelOutbox.ts`: `artboard:placed`; the outside
  rule gets each posted frame's placement.
- [x] Vitest (`editHistory.test.ts`, `panelEdit.history.test.ts`, and the guard's test):
  - an html edit, a move and a resize undo in reverse order and redo forward;
  - a new change clears redo; the cap counts both kinds and an evicted axis stops being held;
  - a place-only history survives a posted snapshot with any hash, and an html-only one any
    placement;
  - an outside placement forgets only place changes, an outside hash only html changes;
  - a refresh posting the pre-write placement keeps the change;
  - a clamped width records the stored width; a `frame:place` that changed nothing records
    nothing;
  - a `FrameMovedError` step answers `HISTORY_CLEARED_MESSAGE` and forgets only place changes;
    `ArtboardNotFoundError` forgets the whole history;
  - `artboard:placed` parses, and an extra key rejects it.

**Done when** `pnpm exec vp test src/host src/webview/hostMessageGuard.test.ts` and
`pnpm run check` pass.

### Step 2. Chrome

- [x] A posted `frame:place` sets the history frame to its frame.
- [x] `editRequests.ts` takes `artboard:placed` as a step's answer (flags, announce, no reload);
  `isSendableStep` accepts tiles.
- [x] Browser tests (built in `stage.spec.ts`, which owns the drag helpers), with the harness answering as the host:
  - Interact: drag a title, post the host's `canvas:updated` with `canUndo: true`, Cmd/Ctrl+Z
    posts `artboard:history { step: 'undo' }` for that frame and is prevented; with nothing to step
    it is not prevented.
  - Edit: a handle resize, then the inspector's Undo posts the step for that frame.
  - An `artboard:placed` answer ends the request (the next step can be sent), announces
    "Undone in <frame>.", and the frame's iframe does not reload.
  - A moved tile's Cmd/Ctrl+Z posts its step.

**Done when** the focused browser specs pass in Chromium.

### Step 3. Docs

- [x] `blueprint/context/system-map.md` "Undo / redo (9f)" and "Frame drag / resize (8c)": the
  shared stack, the placement step and its refresh; the message contract table and the Runtime
  map gain `artboard:placed`. Rule 02's undo line (quoted above) says placements too. Follow
  `docs/architecture/README.md` if the architecture check asks for a review.
- [x] README "Live canvas" / Edit mode: undo covers frame moves and resizes.

**Done when** `pnpm verify` and `pnpm test:browser` both pass.

## Verify

F5 in Cursor:

1. Interact: drag a frame by its title, then Cmd+Z: it goes back. Shift+Cmd+Z: it moves again.
2. Edit: change a text, resize the frame, then Undo twice: the width goes back first, then the
   text.
3. Move a frame, have the agent move it again, then Cmd+Z: the frame does not move. If the frame
   also has text changes, Cmd+Z undoes the newest of those instead.
4. With nothing to undo in Interact, Cmd+Z reaches the editor behind the panel.
5. Pick a text in frame A, move frame B, then Undo: B goes back; A's text is untouched.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":11749,"specSha256":"10b6f27e6fe77184f60fa428f7a7873b0a92953d82812dc40c7d987a6aba2608","branch":"refs/heads/fix/undo-for-frame-moves-and-resizes","head":"415aff922bde9f60163044120a44462f3614f321","baseRef":"refs/heads/main","baseCommit":"415aff922bde9f60163044120a44462f3614f321","sourceTree":"faa68de2d71a8c19888cbda27711dace78599a23","landing":"local-merge","absentOptional":[]} -->

## Findings

### undo-for-frame-moves-and-resizes/F-539 [P1] closed - The delete toast's Undo undid a frame move instead of the delete

**File:** src/webview/editState.svelte.ts:722
**Found:** 2026-12-14 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** A move keeps the frame hash, so the toast stayed up after a drag or nudge. Its Undo sends a plain undo step, which popped the move; the deleted element stayed deleted (13m contract).
**Suggested fix:** Dismiss the frame's delete toast when a `frame:place` is posted.
**Resolution:** `followPlacement` dismisses that frame's toast. Browser test `a move of the frame closes its toast` in `deleteElement.spec.ts`; it fails with the dismissal removed. Re-review (Sonnet 5.5 high, fresh context): defect gone, the repair adds no defect; its verdict line said keep fixed only because it did not run the browser test, which passes here.

### undo-for-frame-moves-and-resizes/F-540 [P2] closed - A frame:place landing during an html step forgot the whole html history

**File:** src/host/editHistory.ts:183
**Found:** 2026-12-14 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `frame:place` is not in the chrome's one-in-flight queue. A place change recorded while an html undo was writing put another change on top, and `recordStep` then forgot every html change, though disk still matched the older ones.
**Suggested fix:** When an undone change is still on the undo list under a newer change, drop only it.
**Resolution:** `recordStep` drops the undone change when it is still on the undo list (a new change ends redo anyway); otherwise it forgets the axis as before. Unit test `an undo under a newer change of the other axis drops only that change`; it fails with the old behavior. Re-review (Sonnet 5.5 high, fresh context): consistent with disk on both axes (a newer change always empties redo; same-axis overlap is refused by placeFrame's base); no new defect.

### undo-for-frame-moves-and-resizes/F-541 [P2] closed - docs/edit-mode.md Undo and Redo described HTML-only undo

**File:** docs/edit-mode.md:58
**Found:** 2026-12-14 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The README's Edit mode reference said steps cover saves only, always reload the frame, and any outside change clears the history.
**Suggested fix:** Rewrite the paragraph for moves, resizes and the per-kind outside rule.
**Resolution:** Re-review (Sonnet 5.5 high): matches the code; its one wording nit is F-551. The paragraph now names moves and resizes, the no-reload placement step, the shared 20 steps and the per-kind outside rule.

### undo-for-frame-moves-and-resizes/F-542 [P2] closed - The clamped-width test passed even if the clamp was not recorded

**File:** src/host/panelEdit.history.test.ts:427
**Found:** 2026-12-14 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The undo and redo answers were discarded and the width was MIN before and after, so recording the posted width would still pass.
**Suggested fix:** Assert each answer is `artboard:placed` and the width after the undo.
**Resolution:** Asserts `artboard:placed` for undo and redo, `START.width` after the undo and `MIN_FRAME_WIDTH` after the redo. Re-review (Sonnet 5.5 high): the test now fails if the posted width were recorded.

### undo-for-frame-moves-and-resizes/F-543 [P3] closed - A tile can hold html changes; the comment and spec said never

**File:** src/webview/editRequests.ts:105
**Found:** 2026-12-14 by /audit (scope: current; lens: all) (found by: breaker; P2 there)
**Why it matters:** A frame with html history can become a tile (emptied, render error). Its html step is now sent (before, it was dropped), and its flags stay stale only until the write's `canvas:updated`.
**Suggested fix:** Correct the comment and spec.
**Resolution:** P3, no re-review. Comment and spec now say a tile can hold html changes and name the short stale-flags window. Severity lowered: the window ends with the watcher's refresh.

### undo-for-frame-moves-and-resizes/F-544 [P3] closed - A doc comment split from its method; an indentation slip

**File:** src/webview/canvasState.svelte.ts:646, src/webview/DesignPage.svelte:374
**Found:** 2026-12-14 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** `adoptEditAnswer` lost its comment to `applyHistoryFlags`; `handleRenderError` had an extra tab.
**Suggested fix:** Move the method above the comment with its own; remove the tab.
**Resolution:** P3, no re-review. Done; `vp check` and the autofixer pass.

### undo-for-frame-moves-and-resizes/F-545 [P3] closed - The spec said the place step's refresh acts on the requested page

**File:** blueprint/context/current-feature.md:94
**Found:** 2026-12-14 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** `refreshPanel` re-reads the open page, as every panel handler does; the spec recorded only two divergences.
**Suggested fix:** Reword the spec.
**Resolution:** P3, no re-review. The spec now says the write uses the requested page and the refresh the open page.

### undo-for-frame-moves-and-resizes/F-546 [P3] closed - Stale comments and map text about the Undo target and history writes

**File:** src/host/chromeMessageSchema.ts:209, src/webview/undoRedo.ts:5, src/webview/editState.svelte.ts:71, blueprint/context/system-map.md:109
**Found:** 2026-12-14 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** They named only HTML writes, `artboard:edited`, and Edit picks as the Undo target.
**Suggested fix:** One-line edits; record the architecture review.
**Resolution:** P3, no re-review. All four updated; the diagram's host note names place_frame; `pnpm architecture:reviewed` recorded after reading the change.

### undo-for-frame-moves-and-resizes/F-547 [P3] closed - An html reset over a place history was untested

**File:** src/host/editHistory.test.ts:83
**Found:** 2026-12-14 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** Nothing proved place changes survive an edit over another base.
**Suggested fix:** Add one case.
**Resolution:** P3, no re-review. Test `an edit over another base drops only the html changes` added and passing.

### undo-for-frame-moves-and-resizes/F-548 [P3] closed - The FrameMovedError path's stale flags were not named in the ponytail

**File:** src/host/panelEdit.ts:205
**Found:** 2026-12-14 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** After a forgotten place axis, Undo stays enabled until the next post, like the conflict case.
**Suggested fix:** Extend the ponytail comment.
**Resolution:** P3, no re-review. The comment names FrameMovedError too.

### undo-for-frame-moves-and-resizes/F-549 [P3] closed - A move landing while a delete is in flight still leaves the toast able to undo it

**File:** src/webview/editState.svelte.ts:775
**Found:** 2026-12-14 by /audit re-review (scope: current; lens: all)
**Why it matters:** `followPlacement` runs before the toast exists, so a gesture committed between the delete's send and its answer is not caught.
**Suggested fix:** A `ponytail:` note, or skip the toast after such a post.
**Resolution:** P3, no re-review. `ponytail:` comment naming the one-gesture window and the upgrade path.

### undo-for-frame-moves-and-resizes/F-550 [P3] closed - A redo under a newer change forgets the whole axis

**File:** src/host/editHistory.ts:166
**Found:** 2026-12-14 by /audit re-review (scope: current; lens: all)
**Why it matters:** Lossy (older same-axis undo steps go), never inconsistent.
**Suggested fix:** Push the redone change, or a `ponytail:` note.
**Resolution:** P3, no re-review. `ponytail:` comment naming the ceiling and upgrade path.

### undo-for-frame-moves-and-resizes/F-551 [P3] closed - docs/edit-mode.md: a move also re-enables Undo after a reload

**File:** docs/edit-mode.md:58
**Found:** 2026-12-14 by /audit re-review (scope: current; lens: all)
**Why it matters:** The doc said only an Edit pick re-enables Undo after a panel reload.
**Suggested fix:** Add "or move or resize it".
**Resolution:** P3, no re-review. Reworded.

## Commands

- `pnpm verify` after the audit fixes: pass (1651 Vitest tests passed, 37 skipped; lint, types, knip, svelte-check, agent rules, architecture check, pack and both builds).
- `pnpm test:browser` before the audit: one fully green run (478 passed). After the audit fixes, three full runs at load average ~10 each failed 1-4 unrelated tests, a different set each time (F-552). Rerun alone, each passed except `picking.spec.ts:253`, which also fails on `main` (415aff9).
- Focused: the new `stage.spec.ts` placement-undo tests (3) and `deleteElement.spec.ts` "a move of the frame closes its toast": pass.
- Mutation probes: dropping the `recordStep` other-axis branch fails `editHistory.test.ts` "an undo under a newer change of the other axis"; dropping the `followPlacement` toast dismissal fails the toast browser test.
- `npx @sveltejs/mcp svelte-autofixer` on `DesignPage.svelte`, `editState.svelte.ts`, `canvasState.svelte.ts`: no issues.
- `pnpm architecture:render`, `pnpm architecture:reviewed` after the diagram host note and the Runtime map edge were read and updated.

## Evidence

- Spec review: one Sonnet 5.5 high reviewer (both lenses), by Bombic's choice.
- Audit: the diff is critical (message contracts), so two fresh Sonnet 5.5 high reviewers ran in parallel, Breaker and Literalist. Bombic chose Sonnet; the model policy assigns Breaker to Opus. Each finding was checked against the code before it was recorded.
- Re-review of the P1/P2 repairs: one fresh Sonnet 5.5 high reviewer. It found each defect gone and no defect added by any repair, and raised F-549 to F-551 (P3, closed with `ponytail:` notes and a doc line).
- Manual: Bombic ran the F5 checks in Cursor and reported they pass.
- No MCP tool, Agent-visible error code, limit, sandbox or CSP changed, so `skills/vibeboard/SKILL.md` needs no update.

## Try it now

F5 in Cursor (`fixtures/dev-workspace`):

1. Interact: drag a frame by its title, then Cmd+Z: it goes back. Shift+Cmd+Z: it moves again.
2. Edit: change a text, resize the frame, then Undo twice: the width goes back first, then the text.
3. Move a frame, have the agent move it again, then Cmd+Z: the frame does not move.
4. With nothing to undo in Interact, Cmd+Z reaches the editor behind the panel.
5. Edit: delete an element, then nudge its frame with an arrow key: the delete toast closes, and Cmd+Z undoes the move first.
