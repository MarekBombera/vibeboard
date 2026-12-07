# Feature: Frame placement and layout rules

**From build-plan:** feature 13f1
**Build attempt:** 1
**Branch:** feature/frame-placement-and-layout-rules
**Status:** verified

## Goal

An agent's frames land organised and close together without the agent computing a coordinate. `set_artboard` always places the new frame itself (in its source's row, at the end of a group's row, or in a new row), never moves an existing frame, and never overlaps one by the heights it knows (the measured hint, 1200 px when unmeasured). Rows use real frame heights: the panel persists each frame's last measured height as a layout hint (D21). The skill carries the layout rules (what a page, a group, a version and a state are) so the agent picks `after`, `group` and `width`; the tool computes every coordinate (D11).

Source: `blueprint/reference/0.5.2-quality-of-life-plan.md` 13f (LT-12), D11, D21. 13f was split on 2026-12-07 (Bombic): targeting (the user sets the active artboard, Copy frame reference, labels follow titles, toolbar label) is 13f2. Spec revised after `/feature-review` (Breaker, Literalist).

## In scope

- Pure placement in `src/disk/canvasLayout.ts`: `after`, existing `group`, new row; 24 px between frames in a row (the existing `FRAME_GAP`), 160 px between rows (new `ROW_GAP`); a deterministic push-right rule; heights from the hint file, 1200 px when unmeasured (`ponytail:` comment).
- `set_artboard` gains optional `width`, `group`, `after`; after the lock-free `createArtboard` it places the new frame through one locked canvas read-modify-write and returns the placed frame, or the artboard plus `placementError`.
- `place_frame` gains optional `after` (exclusive with `x` / `y`); its result lists `overlaps`; its listing moves inside the lock (retires its list-then-lock `ponytail:`).
- Height hint file `.vibeboard/pages/<pageId>/frame-heights.json`: the panel posts measured heights, the host writes the file, the disk watcher ignores it, placement reads it, `list_artboards` frames carry `height` when measured.
- Skill: Essentials create line rewritten; the "First design" pin step and the "Several frames" section replaced by a Layout part; Tools entries for `set_artboard`, `place_frame`, `list_artboards`; Background names the hint file; `set_artboard`'s description carries the full rules; guards in `agentSkill.test.ts`.
- Docs that state the old contract: `README.md` tool table, `.claude/rules/02-mcp-webview.md`; `blueprint/context/system-map.md` (shipped flows only, at `/complete`) with an architecture review recorded if a watched section changes; the Notion 0.5.2 page records the 13f split and D21's built form at `/complete`.

## Out of scope

- 13f2: the user's click or pick setting the active artboard, results saying who set it, Copy frame reference, `update_artboard({ title })` renaming the label, the toolbar label.
- Moving or re-flowing existing frames; a "tidy up" action; inserting a frame next to its source inside a row (existing frames never move, so `after` appends at the row's end); changing how frames with no `canvas.json` entry resolve (hand-written files, old pages, the starter frame keep the right-of-everything fallback).
- `create_page`'s starter frame placement (an empty page resolves it at 0,0 already).
- A 13l restore landing on a slot a newer frame took (13l restores at its old position; no overlap check there).
- Gitignoring the hint file: `.vibeboard/` is gitignored by users (rule 02), so it creates no diff noise there.
- Frame copy operations, `htmlPath` writes (0.6).

## Build loop

`workflow.stepReview: feature`: build every step, run `pnpm verify` after each, present the whole feature for review at the end. Steps are ordered so each step's new exports have a production caller in that step (`knip --production` runs in Verify). `checkpointCommits: disabled`: no commits until `/complete`. Dual audit at `/audit current` (MCP, disk, lock). Agent-testable checks are delegated; Bombic gets only the live agent run and F5.

## Build steps

1. **Placement core and `set_artboard` places (heights not yet read).** Add `ROW_GAP = 160` and `UNMEASURED_FRAME_HEIGHT = 1200` to `layout.ts`.
   - In `canvasLayout.ts` add a pure `computePlacement({ frames, heights, target })`. `frames`: the resolved frames, never including the frame being placed. `heights`: `ReadonlyMap<string, number>`; a frame's box is `x, y, width, heights.get(id) ?? UNMEASURED_FRAME_HEIGHT`. `target` is one of `{ kind: 'after', anchor: CanvasFrame, height, width?, group? }`, `{ kind: 'group', group: string, height, width? }` (a group at least one frame has) or `{ kind: 'newRow', height, width?, group? }`; `height` is the candidate's own box height. Returns `{ x, y, width, group? }`.
     - `after`: the row is the frames with the anchor's `group` when it has one, else the frames with `y === anchor.y` (exact; `ponytail:` a dragged row with a fractional `y` falls back to the anchor alone, and push-right still avoids overlap). Start at `x = max(x + width in the row, anchor included) + FRAME_GAP`, `y = anchor.y`; `width = target.width ?? anchor.width`; group: `target.group` when given (`''` means no group), else `anchor.group`.
     - `group`: the row is that group's frames; `y` is the `y` of the row frame with the largest right edge (`x + width`; a tie: the first in list order), `x` that edge + `FRAME_GAP`; `width = target.width ?? DEFAULT_FRAME_WIDTH`.
     - `newRow`: `x = 0`, `y = max(y + height) + ROW_GAP` over all frames, or `0` on an empty page; `width = target.width ?? DEFAULT_FRAME_WIDTH`; `group = target.group` when non-empty.
     - No overlap: clamp the width (`clampFrameWidth`) first; then, while the candidate box intersects any frame's box (open intervals: touching edges do not overlap), set `x` to the largest right edge among the intersecting frames + `FRAME_GAP` and test again. `x` only grows past finite edges, so it ends.
   - Add a cheap id-and-title scan in `canvasView.ts` (or beside `scanArtboardFiles`): `readdir` of the page's `artboards/` plus each stored meta's title (the same title `listArtboards` reports: stored meta title, else `DEFAULT_ARTBOARD_TITLE`), never reading HTML and never reading `canvas.json`.
   - `set_artboard` schema: `width` (finite number, clamped), `group` (string; `''` = no group), `after` (string). In `beforeResolve`, next to the id check: `parseArtboardId(after)` and `after === artboardId` are `INVALID_ARGS`, so a bad `after` never creates a fresh project. In the operation, before `createArtboard`: `after` naming no id in the cheap scan of the target page is `INVALID_ARGS` with "after names no artboard on this page. Fix args and retry." (on a fresh folder the resolver has already created the project and starter page; nothing else is written).
   - Then `createArtboard` (unchanged, lock-free), then a new `placeNewFrame({ page, id, after, group, width, label })` in `artboardFs.ts`, under `withWorkspaceLock`: the cheap scan, `readCanvasLayoutFile`, then `resolveCanvasFrames` with the new id **left out of `artboards`** (so every other unplaced frame keeps the slot it had before the create); target `after` when the anchor is still in the resolved list, else `group` when a frame has that non-empty group, else `newRow` carrying `group`. The candidate's `height`: the anchor's box height for `after`, the tallest box height in the row for `group`, `UNMEASURED_FRAME_HEIGHT` for `newRow`. The new id's own hint, if any, is ignored and dropped from `frame-heights.json` inside the same lock, before the canvas write (a reused id is a new frame, so `list_artboards` never reports the deleted frame's height). Then `placeCanvasFrame` with `current` built for the new id (`label` = the title when non-empty, else the id) and the resolved list as `resolved`, so other unplaced frames are pinned where they stood. In this step `heights` is an empty map.
   - Result: existing fields plus exactly one of `frame: { x, y, width, label, group? }` or `placementError: { code, message }`. A `VibeboardError` thrown by placement (`WORKSPACE_BUSY`, `CORRUPT_CANVAS`, `UNSUPPORTED_CANVAS_VERSION`, `ARTBOARD_NOT_FOUND` from a delete racing the call, `DISK_ERROR`) becomes `placementError` with its `code` and its own `message` plus one authored sentence: for `WORKSPACE_BUSY`, `DISK_ERROR` and `ARTBOARD_NOT_FOUND`, "The artboard was created but not placed: call place_frame with this id and the same after, plus width and group: the ones you passed, else the after frame's." when `after` was given; with only a non-empty `group`, "...call place_frame with this id, the same group and width, and after: the last frame of that group's row (none yet: leave after out)." (`place_frame` has no group-row target); with neither, "...call place_frame({ id }) to pin it where it stands now."; for `CORRUPT_CANVAS` and `UNSUPPORTED_CANVAS_VERSION`, "The artboard was created but not placed: tell the user canvas.json needs repair." Any other error is logged and mapped exactly as `toMcpToolError` maps it (generic `DISK_ERROR` text, no raw message): share that mapping through one exported helper in `mcpToolResult.ts`, not a copy. `set_artboard` still succeeds in all these cases (the HTML exists; a retry would hit `ARTBOARD_EXISTS`).
   - Done when: `canvasLayout.test.ts` covers `after` (grouped and ungrouped), `after` with `group: ''` clearing and with `group` omitted inheriting, end of a group, a new row below every frame, an empty page, push-right past a tall frame of another row choosing the largest right edge when two intersect, the candidate height (an `after` in row 1 with row 2 sitting 160 px below short measured frames stays in row 1), touching edges allowed, width inherited and clamped, and no input frame changing. `artboardFs.test.ts` / `artboardTools.test.ts`: a create with neither `group` nor `after` starts a new row below every frame; `after` lands at the anchor row's end at the anchor's `y`; an existing `group` appends to its row; an unknown `after` or `after === artboardId` writes no artboard; a corrupt `canvas.json` returns the artboard plus `placementError` with `CORRUPT_CANVAS`; an unplaced hand-written frame whose id sorts after the new id keeps its pre-create resolved position; every other stored frame's coordinates are unchanged; `title: ''` gives label = id; the contract test lists the new args. `pnpm verify` green.
2. **`place_frame` gains `after` and `overlaps`.** `placeFrame` moves its listing inside the lock, using the cheap scan (retire the list-then-lock `ponytail:` there); this covers the panel's `frame:place` path too, whose behavior is otherwise unchanged. `after` with `x` or `y` is `INVALID_ARGS`; `after` equal to `id` or naming no id on the page is `INVALID_ARGS` with "after names no artboard on this page. Fix args and retry." (the charset check stays `parseArtboardId`). With `after` the position comes from `computePlacement` (the frame itself left out of `frames`, candidate height = its own hint or 1200); `width`, `label` and `group` keep the frame's current values unless given (`place_frame` never regroups by itself: it passes `target.group` = the given `group`, else the frame's current group, never the anchor's). Every `place_frame` result adds `overlaps: string[]`: ids whose boxes intersect the placed frame's box, computed in the same lock from the same resolved list and heights, in list order, the frame itself excluded; `overlapsOf({ frames, heights, frame })` in `canvasLayout.ts` does it. The panel path ignores `overlaps`.
   - Done when: Vitests for `after` placement, `after` with `x` refused, `after === id` and unknown `after` refused, group and label kept, `overlaps` naming an overlapped frame and `[]` otherwise; existing `placeFrame` tests (including `FrameMovedError` with `base`) stay green. `pnpm verify` green.
3. **Height hint file (disk, host, panel).** `layout.ts`: `FRAME_HEIGHTS_FILE = 'frame-heights.json'` and a path builder from `pageDirSegments` (do not add it to `PAGE_ENTRIES`: `openPage.ts` iterates those to migrate 0.4 root entries).
   - `layoutFs.ts`: `readFrameHeightsFile(page)` returns a `Map`; a missing file is empty; an unparsable or wrong-shape file, or a symlink or non-file (`readUtf8IfExists` throws `DiskError`), reads as empty and logs once per read; a bad entry drops alone. `writeFrameHeightsFile(page, heights)` through `writeUtf8`, no lock (last writer wins; a hint), and never creates the page folder: a missing folder (ENOENT) is logged and dropped. Format `{ "version": 1, "heights": { "<artboardId>": <integer> } }`: build and read through `Map` and `Object.fromEntries` (`__proto__` is a legal id), keys in plain `sort()` (code-unit) order, values `Math.ceil`ed, then kept only in `1..MAX_FRAME_HEIGHT`, trailing newline.
   - Readers: `placeNewFrame` and `placeFrame` pass the hint map to `computePlacement` / `overlapsOf` (read inside their lock); `listArtboards` adds `height` to each frame whose id has a hint.
   - Chrome message `frame:heights` `{ type, pageId, heights: Record<string, number> }`, no requestId (like `frame:place`), zod-checked in `chromeMessageSchema.ts`: at most 500 entries, finite numbers in `1..MAX_FRAME_HEIGHT` (`z.custom`, not `z.record`, which skips an own `__proto__` key). The host handler sits next to the `frame:place` handling in `src/host/artboardDisk.ts` and passes the same folder and trust gate. It resolves the page with `resolveRequestedPage`, checks each id with `parseArtboardId`, keeps only ids `scanArtboardTitles` lists for that page (never `listArtboards`; the scan asserts the layout dirs first), merges over the stored map (ids no longer on the page dropped), and writes only when the serialized bytes differ. It never answers and never calls `refreshPanel` (a refresh would re-measure and could loop); a failure is logged, never shown. `ponytail:` two overlapping handler runs can collide on `writeUtf8`'s per-pid tmp name; the loser logs and the next post repairs it.
   - Panel: `canvasState.svelte.ts` posts `frameHeightsToSave(this.frames)` heights only (numbers, no hash or width) for its own `#pageId`: once after the page's frames first settle in this panel session (so heights already in webview state reach a missing file), then on every `heightSaveNeeded` change, debounced 500 ms. The timer captures `pageId` and the map at schedule time; a pending post is dropped when the `CanvasState` is destroyed (the next session's first post repairs it). At most 500 entries, in frame list order (`ponytail:` a page with more frames leaves the rest at 1200).
   - `watchStep.ts` ignores writes and deletes of `frame-heights.json`. Check that export and handoff never copy it (`exportFs.ts`) and that page delete moves it with the page folder (`pageOps.ts`); no code change expected.
   - Done when: Vitests for the reader (missing, corrupt, bad entry, symlink), the writer (sorted keys, ceil, `__proto__` id, unchanged bytes skip the write, missing page folder not created), the schema (over 500 entries, non-finite, out of range refused), the handler (ids not on the page dropped, no refresh), `stepWatch` ignoring the file, `listArtboards` `height` only for hinted ids, and placement using a hint (a new row below a measured 3000 px frame lands at its bottom + 160). One browser test: a measured frame posts `frame:heights` once after settling and not again when nothing changed. `pnpm verify` green.
4. **Skill, descriptions, guards, docs.** In `skills/vibeboard/SKILL.md`:
   - Essentials: replace the create line ("Create with `set_artboard(...)`, then pin it at once with `place_frame(...)`...") with: create with `set_artboard({ artboardId, html, title, width, group, after })` and never send `x` / `y`; it places the frame; a group is one screen or flow and one row; another version or a state of a frame goes `after` it (end of its row), a breakpoint passes its `width`, "start over" is a new group, an unrelated design a new page; say where it went. Keep the starter-frame sentence. Measure with the test: the Essentials end at 3,381 of 3,520 units today; cut wording elsewhere in Essentials if needed, never raise the guard.
   - "First design" step 3 (`place_frame({ id, x: 0, y: 0, width })`) goes: `set_artboard` places.
   - "Several frames" is replaced by a Layout part: a page is one topic, a group one screen or flow, one row; versions oldest first (each new one `after` the last), breakpoints widest first with `width`, flow steps in order; `after` names the row and the frame lands at its end, 24 px gap, a new row 160 px below every frame; heights are the panel's measured hint (1200 px when unmeasured, so keep the panel open for tight rows); labels `<Screen> v<N>` plus ` / <State>`, unique on the page; never move or resize a frame the user placed unless asked; use `place_frame` with `x` / `y` only when the user asks for a position, and check `overlaps`; say where it went ("Added Pricing v4 right of v3, page Marketing").
   - Tools: `set_artboard` (new args, `frame` / `placementError`), `place_frame` (`after`, `overlaps`; drop "Height is never stored"), `list_artboards` (frame `height`). Background: the page file list names `frame-heights.json` as the panel's height hint.
   - `set_artboard`'s MCP description carries the Layout rules in full (no client cuts tool descriptions); `place_frame`'s and `list_artboards`'s descriptions name `after`, `overlaps`, `height` and drop "Call list_artboards first and avoid overlapping frames" and "Height is never stored".
   - `agentSkill.test.ts`: keep the `${FRAME_GAP} px gap` guard (the Layout part states it); add `${ROW_GAP} px` and `${UNMEASURED_FRAME_HEIGHT} px` guards; add a guard that the skill has no coordinate pin instruction: no `place_frame({ id, x: ` and no "Pin every new frame".
   - `README.md` tool table row for `place_frame` (and `set_artboard` if it states placement); `.claude/rules/02-mcp-webview.md`: `place_frame` returns every frame and `overlaps`, `set_artboard` places, and the page file list gains `frame-heights.json`.
   - Done when: `pnpm verify` green; `get_guide({ section: 'workflows' })` returns the Layout part.

## Files / areas

- `src/disk/layout.ts`, `src/disk/canvasLayout.ts` (+ test), `src/disk/canvasView.ts` (cheap scan, `listArtboards` frame `height`), `src/disk/layoutFs.ts` (+ test), `src/disk/artboardFs.ts` (+ test)
- `src/mcp/artboardTools.ts` (+ tests and contract tests), `src/mcp/mcpToolResult.ts` (shared error-body helper)
- `src/host/chromeMessageSchema.ts`, `src/host/chromeMessages.ts` (routing), `src/host/artboardDisk.ts` (handler next to `frame:place`), `src/host/watchStep.ts` (+ test)
- `src/webview/canvasState.svelte.ts` (post) and the webview's post helper
- `skills/vibeboard/SKILL.md`, `src/mcp/agentSkill.test.ts`, `README.md`, `.claude/rules/02-mcp-webview.md` (and its `.cursor/rules` symlink, nothing to copy)
- `tests/browser/`: one height-post test
- `blueprint/context/system-map.md` at `/complete` (new message, new file)

## Data / contracts

- `set_artboard` args: existing plus `width?: number` (clamped 120..3840), `group?: string` (`''` = no group), `after?: string` (an artboard id on the same page, not the new id). Result: existing plus exactly one of `frame: { x, y, width, label, group? }` or `placementError: { code, message }` (`code` from the `VibeboardError`, or `DISK_ERROR` for anything else).
- `place_frame` args: existing plus `after?: string` (not with `x` / `y`; not `id`). Result: `{ frames, overlaps: string[] }` plus `page` as today; `overlaps` in frame list order, the frame itself excluded.
- `list_artboards` `frames[i].height?: number`: the measured hint; absent means unmeasured (placement counts 1200).
- `frame-heights.json`: `{ "version": 1, "heights": { [artboardId]: integer in 1..MAX_FRAME_HEIGHT } }`, keys in code-unit order, trailing newline. A hint only: never a conflict base, never exported, used only by placement, `overlaps` and `list_artboards`.
- Chrome message `frame:heights`: `{ type: 'frame:heights', pageId, heights }`, at most 500 entries, finite numbers in `1..MAX_FRAME_HEIGHT`; ids checked with `parseArtboardId` on the host. No answer, no refresh.
- Constants: `FRAME_GAP = 24` (existing), `ROW_GAP = 160`, `UNMEASURED_FRAME_HEIGHT = 1200`.
- Lock: placement (`placeNewFrame`, `placeFrame`) lists, reads and writes inside `withWorkspaceLock`, after the lock-free `createArtboard` (which `createPage` also calls inside its own lock). The heights file is written without the lock.
- Error codes: none new. `INVALID_ARGS` for a bad `after`, `after` with `x` / `y`, or `after` equal to the frame's own id.

## Testing

- Vitest per step (`pnpm test`); `pnpm verify` after every step. Baseline before this spec: `pnpm verify` on `a9f4121` in this worktree failed 2 tests in `src/disk/commentTarget.test.ts` by timeout (10-13 s each) while other worktrees ran tests; rerun them alone before building.
- One browser test for the height post (narrowed run first, then the full `pnpm test:browser` once).
- Recorded live check (Bombic or a live agent run, not Verify), with the Vibeboard panel open and visible: an agent asked for three variants of a screen at desktop and mobile, then a four-step flow, sends no `x` or `y`; each group is one contiguous row; Fit all shows the page legibly; nothing overlaps.

## Notes for the AI

- `createArtboard` must stay lock-free (`createPage` calls it inside its lock). Never call `placeNewFrame` inside another `withWorkspaceLock`.
- `resolveCanvasFrames` stays the fallback for frames with no `canvas.json` entry; do not change its rule. Leaving the new id out of its input is what keeps other unplaced frames still.
- `placeCanvasFrame` already pins every unplaced frame where it stands; reuse it, never a second canvas writer.
- Under the lock read no HTML: the cheap scan only (the lock times out at 2 s).
- The panel already keeps measured heights in webview state (`savedState.ts`, `frameHeightsToSave`); post those values, do not measure again.
- `ponytail:` comments on the 1200 px fallback (ceiling: an unmeasured tall frame can overlap the next row; upgrade: measure in the host), the exact-`y` row match, the lock-free heights write and the 500-entry cap.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":22210,"specSha256":"13655e3f0bc5b95e1025ff328a5d9dcfc5def71a8da27ba67528dd498fa3cdea","branch":"refs/heads/feature/frame-placement-and-layout-rules","head":"71c8b6e06b89762292d42770bdb6df355cf5a3a7","baseRef":"refs/heads/main","baseCommit":"71c8b6e06b89762292d42770bdb6df355cf5a3a7","sourceTree":"1d799625ca2278fe11c63cf08cc269cdef70f44f","landing":"local-merge","absentOptional":[]} -->

## Findings

### 13f1/F-399 [P2] closed - New placement args missing from NEWER_SERVER_ARGS

**File:** src/mcp/mcpToolResult.ts:97
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** An older MCP server still running after an update refuses `after` / `group` / `width` with the plain "Fix args and retry." The agent drops `after` and the frame lands at the right-of-everything fallback instead of being told to restart.
**Suggested fix:** Append `'after', 'group', 'width'` (the comment says later items append); one `parseToolArgs` test case.
**Resolution:** `NEWER_SERVER_ARGS` gains `after`, `group`, `width` (`src/mcp/mcpToolResult.ts`). Test: `src/mcp/mcpToolResult.test.ts` "an unknown newer arg (pageId, offset, limit, after, group, width) adds the restart sentence naming that key". Closed 2026-12-07 by the dual re-review (breaker + literalist): defect gone, no new P0-P2.

### 13f1/F-400 [P2] closed - placementError retry advice misplaces a group frame

**File:** src/mcp/artboardTools.ts:~110-126 (`placementErrorOf`)
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** After `set_artboard({ group })` hits `WORKSPACE_BUSY`, the advice "call place_frame with this id and the same after or group" pins the frame at the fallback, not the group's row: `place_frame` has no group-row targeting. "place_frame({ id }) to pin it" likewise pins at the fallback, not a new row.
**Suggested fix:** For `group`: "call place_frame with after: the last frame of that group's row". For neither: say it pins where it stands. Same wording in the spec.
**Resolution:** `placementErrorOf` takes `after` and `group`: with `after`, "call place_frame with this id and the same after and group."; with only `group`, "call place_frame with this id, the same group and after: the last frame of that group's row."; with neither, "call place_frame({ id }) to pin it where it stands now." Spec step 1 says the same; the skill only says "do what its message says" (unchanged). Test: `src/mcp/artboardTools.test.ts` "set_artboard placementError retry advice matches what place_frame can do" (symlinked `canvas.json` forces `DISK_ERROR`). Closed 2026-12-07 by the dual re-review (breaker + literalist): defect gone, no new P0-P2.

### 13f1/F-401 [P3] closed - frame:heights handler skips assertLayoutDirsOwned

**File:** src/host/artboardDisk.ts:260-307 (`onPageCheck`, `saveFrameHeightsFromChrome`)
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** Every other page op asserts the layout dirs are real directories first; a symlinked page or `artboards/` folder is followed and `frame-heights.json` written through it. Trusted workspace and fixed contents keep the impact small.
**Suggested fix:** `await assertLayoutDirsOwned(page)` after `resolveRequestedPage`, plus a test.
**Resolution:** `saveFrameHeightsFromChrome` now lists the page through `scanArtboardTitles`, which calls `assertLayoutDirsOwned` first; a symlinked dir throws, is logged, and nothing is written. Test: `src/host/artboardDisk.test.ts` "frame:heights on a symlinked artboards dir is logged and writes nothing" (fails with the assert removed, probe-checked). Closed 2026-12-07 by the dual re-review (breaker + literalist): defect gone, no new P0-P2.

### 13f1/F-402 [P3] closed - Third copy of the on-page id scan

**File:** src/host/artboardDisk.ts:260 (`onPageCheck`)
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Repeats the readdir + `.html` + `isArtboardId` filter of `scanArtboardTitles` (rule 03: no twin helpers).
**Suggested fix:** Use `scanArtboardTitles` ids (which also asserts the dirs, covering F-401).
**Resolution:** `onPageCheck` deleted; the handler uses `scanArtboardTitles` ids (same change as F-401). Covered by the existing frame:heights handler test and the F-401 test. Closed 2026-12-07 by the dual re-review (breaker + literalist): defect gone, no new P0-P2.

### 13f1/F-403 [P3] closed - A `__proto__` frame height is dropped on the host

**File:** src/host/chromeMessageSchema.ts:58-61, src/host/artboardDisk.ts (`saveFrameHeightsFromChrome`)
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: breaker; literalist as unverified)
**Why it matters:** zod-mini `z.record` assigns `out[key]`, so `{"__proto__":5}` parses to no entry (probe-confirmed). That frame always counts as 1200 px though the spec treats `__proto__` as a legal id.
**Suggested fix:** Iterate the raw message's own entries after the schema passes (or send pairs); one schema/handler test with `__proto__`.
**Resolution:** `frameHeightsSchema.heights` is a `z.custom` check (plain non-array object, at most 500 keys, every value a number in `1..MAX_FRAME_HEIGHT`) instead of `z.record`, which skipped an own `__proto__` key unchecked; the checked object passes through, so `Object.entries` in the handler sees `__proto__`. Spec step 3 notes it. Tests: `src/host/chromeMessages.test.ts` "frame:heights parses up to 500 ..." (`__proto__` kept, `__proto__: 0` / `"640"` and an array refused) and `src/host/artboardDisk.test.ts` "frame:heights keeps a __proto__ frame height" (written to `frame-heights.json`). Closed 2026-12-07 by the dual re-review (breaker + literalist): defect gone, no new P0-P2.

### 13f1/F-404 [P3] closed - Stale height hint survives a deleted then reused id

**File:** src/disk/artboardFs.ts (`placeNewFrame`), src/disk/canvasView.ts (`listArtboards`)
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: breaker; literalist as unverified)
**Why it matters:** `delete_artboard(x)` then `set_artboard(x)` with the panel closed: `list_artboards` and later placements use the old `x` height for the new frame.
**Suggested fix:** `placeNewFrame` drops the new id's hint from `frame-heights.json` (a reused id is a new frame), or a `ponytail:` note accepting it.
**Resolution:** `placeNewFrame` drops the new id's hint from the map it already read under the lock and writes `frame-heights.json` once, only when there was one, before the canvas write (spec step 1 updated). Test: `src/mcp/artboardTools.test.ts` "set_artboard drops a stale height hint left by a deleted frame with the same id" (`list_artboards` has no `height` for the new `hero`; fails without the drop, probe-checked). Closed 2026-12-07 by the dual re-review (breaker + literalist): defect gone, no new P0-P2.

### 13f1/F-405 [P3] closed - Owner catalog misses the new helpers

**File:** .claude/rules/05-single-job.md
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** `computePlacement`, `overlapsOf`, `scanArtboardTitles`, `readFrameHeightsFile` / `writeFrameHeightsFile`, `placeNewFrame`, `saveFrameHeightsFromChrome`, `mcpErrorBody` and the new layout constants are not listed, so the next agent may write twins.
**Suggested fix:** Add them to their owners' rows.
**Resolution:** `.claude/rules/05-single-job.md` rows: `layout.ts` (`ROW_GAP`, `UNMEASURED_FRAME_HEIGHT`, `FRAME_HEIGHTS_FILE` / `frameHeightsPathSegments` / `MAX_POSTED_FRAME_HEIGHTS`), `canvasLayout.ts` (`computePlacement`, `frameBoxHeight`, `overlapsOf`), `artboardFs.ts` (`placeNewFrame`), `layoutFs.ts` (`readFrameHeightsFile` / `writeFrameHeightsFile`), `canvasView.ts` (`scanArtboardTitles`), `artboardDisk.ts` (`saveFrameHeightsFromChrome`), `mcpToolResult.ts` (`mcpErrorBody`). Docs only; no test. Closed 2026-12-07 by the dual re-review (breaker + literalist): defect gone, no new P0-P2.

### 13f1/F-406 [P3] closed - Diagram note and set_artboard sequence omit the placement lock

**File:** docs/architecture/diagram.json:605, blueprint/context/system-map.md:355
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Both still say `set_artboard` writes without the lock and list no `canvas.json` write; it now places under `withWorkspaceLock`.
**Suggested fix:** Fix both, `pnpm architecture:render`, `pnpm architecture:reviewed`.
**Resolution:** `diagram.json` disk card: the lock guards `canvas.json` including `set_artboard`'s placement and `place_frame`; `set_artboard`'s html, meta and manifest, `set_active_artboard` and the panel's `frame-heights.json` are lock-free. `system-map.md` "Panel open and handshake": a locked `canvas.json` placement step after the lock-free write. `pnpm architecture:render` (rendered HTML checked for the new card text), then `pnpm architecture:reviewed`; `node scripts/check-architecture.mjs` passes. Closed 2026-12-07 by the dual re-review (breaker + literalist): defect gone, no new P0-P2.

### 13f1/F-407 [P3] closed - Docs still say height is never stored

**File:** blueprint/context/project-overview.md:61, blueprint/project-plan.md:40, docs/limits.md:20, CHANGELOG.md
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The hint file now exists and placement changed; limits lists page files without it; no CHANGELOG entry.
**Suggested fix:** Update the three lines and add an `[Unreleased]` entry.
**Resolution:** `project-overview.md` Frames invariant, `project-plan.md` page files (height is a measured hint in `frame-heights.json`, never a conflict base; new `frame-heights.json` entry), `docs/limits.md` page file list, CHANGELOG `[Unreleased]` frame placement entry. Docs only; no test. Closed 2026-12-07 by the dual re-review (breaker + literalist): defect gone, no new P0-P2.

### 13f1/F-408 [P3] closed - Lock-free heights write lacks its ponytail: comment

**File:** src/disk/layoutFs.ts:341
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The spec asks for a `ponytail:` on the lock-free write naming ceiling and upgrade.
**Suggested fix:** Prefix it: ceiling a stale hint can win, upgrade write under the lock.
**Resolution:** `writeFrameHeightsFile` comment now a `ponytail:` naming the ceiling (lock-free, last writer wins, a stale hint can win) and the upgrade (write under `withWorkspaceLock`). Comment only; no test. Closed 2026-12-07 by the dual re-review (breaker + literalist): defect gone, no new P0-P2.

### 13f1/F-409 [P3] closed - placementError retry advice wrong for inherited and empty groups

**File:** src/mcp/artboardTools.ts:112-131 (`placementErrorOf`)
**Found:** 2026-12-07 by /audit re-review (found by: both)
**Why it matters:** The `after` advice omitted the width and group `set_artboard` inherits from the anchor (`place_frame` keeps the frame's own); `group: ''` and a brand-new group got "after: the last frame of that group's row", which does not exist.
**Suggested fix:** Name width and group in the `after` branch; take the pin branch for `group: ''`; say to leave after out when the group has no frames.
**Resolution:** Fixed as suggested (spec step 1 matches); `artboardTools.test.ts` retry-advice test asserts all four cases. P3, no re-review.

### 13f1/F-410 [P3] closed - CONTRIBUTING still tells testers to lay frames out with place_frame

**File:** CONTRIBUTING.md:85
**Found:** 2026-12-07 by /audit re-review (found by: literalist)
**Why it matters:** States the pre-13f1 contract.
**Suggested fix:** `set_artboard` places each frame (`group`, `after`, `width`).
**Resolution:** Line rewritten. P3, no re-review.

### 13f1/F-411 [P3] closed - canvasLayout comment says height is never stored

**File:** src/disk/canvasLayout.ts:26
**Found:** 2026-12-07 by /audit re-review (found by: literalist)
**Why it matters:** The hint file `frame-heights.json` exists now.
**Suggested fix:** Say height is not in canvas.json; the hint is frame-heights.json.
**Resolution:** Comment rewritten. P3, no re-review.

### 13f1/F-412 [P3] closed - A failed stale-hint rewrite blocks set_artboard placement

**File:** src/disk/artboardFs.ts (`placeNewFrame`)
**Found:** 2026-12-07 by /audit re-review (found by: breaker, as unverified risk)
**Why it matters:** A hint is advisory; a `DiskError` from rewriting `frame-heights.json` turned into a `placementError` and skipped the canvas write.
**Suggested fix:** Log and continue.
**Resolution:** The rewrite's error is logged through `logStderr` and placement continues; checked by reading the changed lines and the focused disk/MCP suites (451 passed). P3, no re-review.

## Try it now

With the Vibeboard panel open and visible in Cursor, ask your agent for three versions of one screen at desktop and mobile width, then a four-step flow. Expect: no `x` / `y` in its `set_artboard` calls, each group one row 24 px apart, rows 160 px apart, nothing overlapping under Fit all, and `.vibeboard/pages/<id>/frame-heights.json` present. Incorrect: frames pinned right of everything, overlaps, or a panel refresh loop.
