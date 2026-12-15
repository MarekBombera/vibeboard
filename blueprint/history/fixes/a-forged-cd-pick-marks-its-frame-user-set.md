# Fix: A forged cd:pick marks its frame user-set

**Type:** Fix
**Status:** verified
**Branch:** `fix/a-forged-cd-pick-marks-its-frame-user-set`
**Fixes:** F-415

## The problem

A design's own script can post a well-formed window `cd:pick` from its frame. In Edit or Comment
mode the chrome takes it as a new pick:

- `CommentPicker.handlePickMessage` (`src/webview/commentPicker.svelte.ts:290-318`) calls
  `this.#canvas.activateFrame(frame.id)` when `pickCounts` passes. The chrome posts `frame:activate`
  and the host runs `setActiveArtboard({ setBy: 'user' })` (`src/host/artboardDisk.ts`).
- So a design in frame B can make B the active artboard with `activeSetBy: "user"`. The agent treats
  "this one" / "the selected frame" as B (the skill's rule) and edits the wrong frame.
- The same forged pick also retargets the inspector (style and text edits) and a Comment draft. The
  F-448 / F-565 guard (`isRuntimePick`, `portPicks`, `refusalFields` in
  `src/webview/hostBridge.svelte.ts`; `EditState.#runtimePickOr`) only refuses a delete or move whose
  pick differs from the runtime's last port copy. It cannot gate activation: the window pick and its
  port copy travel on different channels with no ordering guarantee.

Root cause: the chrome accepts `cd:pick` from the frame's window, which any design script can post.

## The fix

The chrome acts only on the key port's copy of each `cd:pick`. The window copy stays, as an
ordering signal only.

> **Changed at implement (2026-12-15).** The reviewed spec made `cd:pick` port-only. The full browser
> run showed why that breaks. A port message has no order with the click's focus change, but the
> window copy arrives after it. The Comment popover (`focusBody`) and the Undo target
> (`senderHasFocus`) read focus at the pick. A port pick that landed first left focus on the frame
> and Undo on the old frame (about 25 failing tests). So the runtime keeps posting both copies, and
> the chrome releases a port pick when its window twin arrives.

- **Runtime.** `postPick` (`src/webview/frame/commentPicking.ts`) keeps both sends: `postToChrome`
  and `sendTrusted`. Only the comments change. It is the one place a pick is built.
- **Bridge** (`hostBridge.svelte.ts`). Per iframe it keeps one waiting port pick and the last
  `MAX_PICK_TWINS` (8) window twins, keyed by `JSON.stringify` of the parsed message.
  - **A port `cd:pick`:** releases any pick still waiting. If its twin is already in, it is handled
    at once; otherwise it waits.
  - **A window `cd:pick`:** releases the waiting pick when the keys match; otherwise it is kept as a
    twin.
  - **Content.** The window copy's content is never passed on.
  - **Disarm.** `disarmKeyPort` drops the state.
  - **Stays port-only.** `isPortOnlyMessage` (`elementDelete.ts`) adds `FRAME_PICK_MESSAGE`, so no
    window path routes a pick's content.
- **Delete the F-448 / F-565 compare:**
  - `portPicks`, `refusalFields`, the local `PickFields` type and `isRuntimePick`;
  - the `cd:mode` clear in `postToFrame`;
  - `EditState.#runtimePickOr`.
- **Keep F-500's refusal** (`isRuntimePick` used to carry it). `isStaleDocument(iframe)` (exported
  from the bridge) and `EditState.#livePickOr` refuse a delete or move while the frame's new document
  is stamped. The pick held then is the old document's.
- **Comments.**
  - `runtime.ts`: the chrome acts only on the key channel's copy.
  - The bridge: F-415 rationale, plus a `ponytail:` for the twin's ceiling (a forged twin equal to
    the next real pick releases it early).
  - A `ponytail:` at `armKeyPort` for a self-reloading or self-replacing design.
  - The frame-route `ponytail:`: a late `cd:pick` comes on the closed port.
  - The `runtime.ts` built-ins `ponytail:`: tampering could also capture the port.

It must not break:

- Real picks in Edit and Comment mode, every step, re-pick after undo / move (`cd:pick-source`), the
  inspector, Comment drafts and their focus, the Undo target, `frame:activate` on a real pick, pins,
  and the drag-to-reorder drop.
- A pick posted before the chrome takes the port: `MessagePort` queues messages until `onmessage` is
  set, and the runtime posts `cd:ready` (with the port) before any design script runs.
- Interact mode (the runtime sends no picks there).

### Why the twin, and its ceiling

- **Forged window pick.** It never has a port copy, so it changes nothing.
- **Forged twin.** One equal to the next real pick only releases that pick early, maybe before its
  focus (a hostile design only; `ponytail:`).
- **Lost twin.** The next port pick releases the waiting one, so a pick is delayed by one, never
  dropped.

### Decisions

- **A forged pick is dropped, not refused.** The chrome never sees it: no outline, no inspector
  change, no activation. A real key or button then acts on the user's real pick (previously: refused
  with the not-removable copy).
- **A design that reloads or replaces its own document** gets no picks in Edit or Comment mode until
  the panel reloads the frame (an agent write, Reload from Disk). That covers `location.reload()` and
  blob self-navigation (the same blob URL), and `document.open` / `document.write` after load. Such a
  document keeps the dead port (F-447: only the first `cd:ready` per arm takes a port), so it shows no
  outline, inspector or comment draft, and no hint. Today it can pick but Delete / Move refuse.
  Accepted (Bombic, 2026-12-15): such designs are rare and agent-written, nothing is lost, and the
  next agent write recovers it; a safe re-arm needs a document id, which is out of scope. Record it as
  a `ponytail:` at `armKeyPort`.
- **The guarantee holds for a design that does not tamper with built-ins.** A design that rewrites
  `MessagePort` / `Event` prototypes before the runtime's next `sendTrusted` could capture the port
  (the existing `runtime.ts` `ponytail:` already says so for keys). Say so in the F-415 Resolution;
  no hardening here.

### Tests

Browser tests go through `tests/browser/harness.ts`; unit tests are colocated.

- **Harness:** no change. Each real pick still has a window copy, so `picksOf`, `lastPick` and
  `messagesOfType(..., 'cd:pick')` count as before.
- **Unit.** `src/webview/elementDelete.test.ts` "isPortOnlyMessage ..." asserts `cd:pick` is
  port-only.
- **New activation test** (`picking.spec.ts` or `editMode.spec.ts`, next to the existing forged-pick
  tests). Two frames A and B, Edit mode:
  1. The user picks an element in A, and a `frame:activate` with `frameId` A is posted.
  2. B's script posts a well-formed Edit-mode `cd:pick` from its window: A's last pick with `edit`
     fields, as `editMode.spec.ts:351` builds it, so `pickCounts` takes it on `main`.
  3. Settle: wait until the harness recorded that window post for B, then `nextAnimationFrame`.
  4. Assert: no `frame:activate` with `frameId` B was posted, and the inspector still names A's
     element.

  It fails on `main` today.
- **Rewrite in `deleteElement.spec.ts`:**
  - **F-448 / F-565 tests.** A forged pick (any field) is now ignored, so a real Backspace deletes
    the user's real pick: assert the delete names the real element's tag, never the forged one. Fold
    "a forged cd:pick never steers a real delete or move", "a forged copy of a pick from before a mode
    switch steers no delete" and "a forged copy that flips a refusal field steers no delete" into one
    test, "a forged cd:pick changes nothing; Backspace deletes the real pick".
  - **F-443 / F-447 forged-document tests**: the `forgedScript` / `spamReady` / `replaceByDocOpen` /
    `replaceByBlobNavigation` cases and "a design that calls document.open in its first parse gets no
    key port". They restore the pick with a window `parent.postMessage(pick, '*')` after a forged
    `cd:ready`. Each now sends the pick on every port it holds and on the window (its twin), then the
    `element-delete`, so a port the chrome wrongly took would delete.
- **Rewrite in `editMode.spec.ts`: "a pick from a frame without focus never retargets Undo / Redo".**
  Its retarget half forged a window pick from focused frame b. Now:
  1. A forged window pick from b, with b unfocused and then focused, leaves `Undo in Edit`.
  2. A real pick in b (click an element in b) moves it to `Undo in Other`. Frame b sits at x 850, so
     its left edge is clear of the inspector.
- **Rewrite in `dragMove.spec.ts`: the F-479 test.** It is now "a forged pick during a drag is
  ignored and the drop moves the dragged element". No real input changes the pick mid-drag: the
  frame's drag `keydown` listener swallows every key (`dragMove.ts`), so an `ArrowUp` step is not a
  path. The `handleDrop` guard stays as defence.
- **Keep passing unchanged:** the "a forged cd:pick ... draws nothing / changes nothing" tests in
  `picking.spec.ts` and `editMode.spec.ts`. The harness still records the forged window post, so
  their counts hold.
- **`src/webview/frame/runtime.test.ts`.** The counts are unchanged: `postToChrome(host, {` 7,
  `postToChrome(host, pick)` 1, `.postMessage(` 3. The comment says the chrome acts only on the key
  channel's copy.
- **Handoff snapshot.** Update `src/disk/handoffCanvasHtml.test.ts`'s snapshot
  (`src/disk/__snapshots__/handoffCanvasHtml.test.ts.snap`) on purpose: it embeds the runtime.

### Docs

- `blueprint/context/system-map.md`:
  - the `cd:pick` row: the chrome acts on the key port's copy, released by its window twin;
  - the `cd:ready` row: remove the F-448 "only recorded" and "every chrome `cd:mode` clears" text;
  - check the sequence diagrams that show `cd:pick` for window wording;
  - add a new top Last verified entry and leave the older entries as history.

  Run `pnpm architecture:reviewed` after checking the diagram (its Frames → Chrome edge already lists
  `cd:pick`).
- `.claude/rules/02-mcp-webview.md` item 7 ("A design's own script can post any cd:* message") stays
  true; add nothing unless a line there names `cd:pick` as window-borne.
- `skills/vibeboard/SKILL.md`: no change (no tool, arg, error code, limit, sandbox or CSP change).

## Build steps

- [x] 1. **Chrome acts only on the port pick.**
  - The bridge twin logic and `isPortOnlyMessage`.
  - The deletions, and the F-500 `#livePickOr`.
  - The comments and the `ponytail:`s.
  - The `elementDelete.test.ts` assertion and the handoff snapshot.

  Done when these pass and `knip` reports nothing unused:
  - `pnpm exec svelte-check --tsconfig ./tsconfig.webview.json --fail-on-warnings`;
  - `vp test` on `elementDelete.test.ts`, `runtime.test.ts` and `handoffCanvasHtml.test.ts`.
- [x] 2. **Tests.** The new activation test, and the rewritten `deleteElement.spec.ts`,
  `editMode.spec.ts` and `dragMove.spec.ts` tests.

  Done when:
  - with the window pick routed as before, the three forged-pick tests fail (activation, delete,
    drag), and they pass with the fix;
  - with `takeKeyPort` taking any port, the three F-443 forged-document tests fail. The F-447
    cd:ready-spam test still passes under that probe: it guards the arm order, not the url;
  - the changed tests pass with `--repeat-each=3`.
- [x] 3. **Docs and ledger.**
  - The system-map rows and the new Last verified entry, then `pnpm architecture:reviewed`.
  - F-415 marked `fixed`, with the built-ins caveat in its Resolution.
  - The `closed` F-448 / F-565 entries: append "superseded by F-415" to their Resolution notes,
    without reopening them.

  Done when: `pnpm verify` passes.

## Verify

- `pnpm verify` green: 2026-12-15, 1662 passed, 37 skipped. The first run timed out 3 unit tests
  under load average 58, all in code this fix does not touch; the rerun was green.
- Full `pnpm test:browser`: 2026-12-15, 495 passed, 288 skipped, the serial project ran.
- After the audit fixes (F-566 to F-570): `pnpm verify` 1662 passed (one rerun after two load
  timeouts in untouched tests); full `pnpm test:browser` 2026-12-15, 495 passed, 288 skipped, the
  serial project ran.
- Full `pnpm test:browser` green (AGENTS.md Before landing); record date and passed count here.
- The new activation test fails on `main` (probe) and passes on the branch.
- By hand (Bombic, F5, recommended before landing):
  - a real pick in Edit and in Comment mode moves the outline and the inspector;
  - after an agent write reloads the frame, picks still work;
  - a design whose script posts a `cd:pick` on a timer never moves the outline or the toolbar's
    active-frame name.

  The key port already carries Delete, Move, drop and text commits in Cursor, so the transfer itself
  is proven there; this checks the picks on it.

## Out of scope

- A document id on frame messages (a safe re-arm after a self-reload, and dropping a late window
  `cd:frame-height` from a previous document).
- Hardening the runtime against a design that tampers with `MessagePort` / `Event` built-ins.
- Moving other window messages (`cd:hover`, `cd:frame-height`, `cd:anchor-rects`,
  `cd:drop-indicator`) to the port: they carry geometry only and change no disk or active frame.
- F-552 / F-263 / F-384 load flakes.

## Findings

### a-forged-cd-pick-marks-its-frame-user-set/F-415 [P3] closed - A design script can forge cd:pick to mark its frame user-set

**File:** src/webview/commentPicker.svelte.ts:294-306
**Found:** 2026-12-08 by /audit re-review (scope: current; lenses: all) (found by: both)
**Why it matters:** In Edit or Comment mode a design's own script can post a non-repost `cd:pick`, writing `activeSetBy: "user"` for its frame (and two such frames could alternate, each turn a locked manifest write). Same posture as every other forged `cd:*`; `pickCounts` blocks Interact mode and an unchanged id writes nothing.
**Suggested fix:** None now; revisit if agents act on a forged "user" signal in practice (frame-side provenance is the upgrade path).
**Resolution:** 2026-12-14 check (Sonnet 5.5 high, against main 782130a): confirmed. A forged window cd:pick in Edit or Comment reaches `activateFrame` (commentPicker.svelte.ts:309-318) and the host stores `setBy: 'user'`; the F-448 port check gates only delete and move. No trivially safe fix: window and port copies have no ordering guarantee, so gating activation needs the chrome to act on port picks only. 2026-12-15 fix (fix/a-forged-cd-pick-marks-its-frame-user-set): the chrome acts only on the key port's `cd:pick`, released by its window twin (hostBridge.svelte.ts `pickTwins`), so a forged window pick changes no pick, inspector, draft, Undo target or active frame (editMode.spec "a forged cd:pick from another frame posts no frame:activate and keeps the inspector"; fails with window picks routed as before). Holds for a design that leaves the frame's built-ins alone: one that rewrites `MessagePort` / `Event` prototypes could capture the port (runtime.ts `ponytail:`). 2026-12-15 re-review (/audit current, single reviewer claude-sonnet-5-5 high, Bombic's choice): no P0-P2; closed. Its five P3s are F-566 to F-570.

### a-forged-cd-pick-marks-its-frame-user-set/F-566 [P3] closed - A real Delete or Move could act on the previous pick while a port pick waits for its twin

**File:** src/webview/hostBridge.svelte.ts
**Found:** 2026-12-15 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** A port pick waits for its window twin, but a port-only key or drop on the same port was routed at once, so it could act on the pick before it (on main the F-448 compare refused that case).
**Suggested fix:** Flush the waiting pick before routing any other port-only message.
**Resolution:** Fixed: the port handler hands on a waiting pick before a key or drop (same port, same order). P3, no re-review; checked by reading the changed lines and the deleteElement / dragMove / editMode specs green.

### a-forged-cd-pick-marks-its-frame-user-set/F-567 [P3] closed - F-500 refusal had a gap between armKeyPort and the new cd:ready

**File:** src/webview/hostBridge.svelte.ts
**Found:** 2026-12-15 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** `armKeyPort` cleared the stale mark, but the chrome holds the old document's pick until the new `cd:ready`; a Delete or Move in that gap passed `#livePickOr`.
**Suggested fix:** Treat an armed iframe as stale until its cd:ready takes the port.
**Resolution:** Fixed: `isStaleDocument` is also true while the iframe is armed. P3, no re-review; "the old document deletes nothing while the new one waits for an asset" green.

### a-forged-cd-pick-marks-its-frame-user-set/F-568 [P3] closed - System map and a commentPopover ponytail still said a forged cd:pick retargets the draft

**File:** blueprint/context/system-map.md, src/webview/commentPopover.ts
**Found:** 2026-12-15 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** Two statements became false with F-415.
**Suggested fix:** Reword the map bullets; delete the ponytail.
**Resolution:** Fixed: both map bullets reworded, the ponytail removed, architecture review recorded. P3, no re-review.

### a-forged-cd-pick-marks-its-frame-user-set/F-569 [P3] closed - A leftover window twin can release a later equal real pick before its focus

**File:** src/webview/hostBridge.svelte.ts
**Found:** 2026-12-15 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** The window copy of a pick the next port pick already released stays as a twin; a later pick with identical JSON is released at port arrival.
**Suggested fix:** Name the case in the ponytail, or expire twins.
**Resolution:** Fixed: the `ponytail:` names both leftover cases (rare: `point` rarely repeats). P3, no re-review.

### a-forged-cd-pick-marks-its-frame-user-set/F-570 [P3] closed - Forged-pick browser tests no longer prove pickCounts or the schema

**File:** tests/browser/picking.spec.ts, tests/browser/editMode.spec.ts
**Found:** 2026-12-15 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** A window pick is now ignored whole, so these tests pass without `pickCounts`; the twin bookkeeping has browser coverage only.
**Suggested fix:** Say so in the tests; a unit test of the twin logic needs it extracted from the $effect.
**Resolution:** Fixed: a comment on each points at the unit tests (commentPick.test.ts, frameMessageSchema.test.ts). Twin unit test not added (needs an extraction; browser specs cover real picks). P3, no re-review.
