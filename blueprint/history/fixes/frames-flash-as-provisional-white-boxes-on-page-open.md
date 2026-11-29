# Fix: Frames flash as provisional white boxes on page open

**Type:** Fix
**Status:** verified
**Branch:** fix/frames-flash-as-provisional-white-boxes-on-page-open

## The problem

Every time a page mounts (open the panel, switch page, create a page, switch back to the panel
tab), every iframe frame is drawn as a white 800 px box, then each one jumps to its real height and
content a moment later. At low zoom this reads as a row of identical white rectangles, with comment
pins floating at 800 px-based positions (user screenshots, 2026-11-29).

Root cause, traced:

1. `App.svelte` remounts `DesignPage` per page (`{#key stage.pageId}`), and a tab switch reloads
   the whole webview (no `retainContextWhenHidden`). Either way `CanvasState` starts with no
   records.
2. `newRecord` (`src/webview/canvasFrames.ts`) seeds `measuredHeight` with
   `PROVISIONAL_FRAME_HEIGHT` (800, `stageGeometry.ts`), and `mergeRecord` draws an iframe at
   `record.measuredHeight`. Heights live only in memory; `canvas.json` has none (by design: height is
   measured from content, not authored).
3. `Frame.svelte` shows the iframe at once; until the blob document paints, only its
   `background: Canvas` (white) is visible.
4. The runtime posts `cd:frame-height` ~100 ms after its first `ResizeObserver` callback or `load`
   (`frame/runtime.ts`); `applyFrameHeight` then resizes the frame. That is the jump.

Also follows from (2): the first fit (`#applyInitialView`) and fallback pin positions
(`pin.y * height`) use 800 px heights on every mount.

Not a regression from 11g; page switching (0.5) just made the remount frequent.

## The fix

UX goal: a page you have seen before appears at its final layout, frames fading in; a page you
have never seen shows no placeholder boxes and no jumping content. Chrome webview only; no host,
MCP or disk change; the frame → chrome `cd:frame-height` gains `width` (the width it measured at).

**A. Remember measured heights in webview state.**

- Types and parse (`savedState.ts`):
  - `SavedFrameHeights = ReadonlyMap<string, { height: number; hash: string; width: number }>`
    (frame id → the height and the disk `hash` and frame `width` it was measured at) for one page. Maps, never plain-object lookups:
    artboard ids such as `constructor` or `__proto__` are legal (`src/disk/parse.ts`), and a
    plain-object read would return an `Object.prototype` member.
  - Stored in webview state under `frameHeights` as a JSON object
    `{ [pageId]: { [frameId]: { height, hash, width } } }`.
  - `parseSavedFrameHeights(state: unknown, pageId: string): SavedFrameHeights` reads only that
    page's entry. It iterates own entries (`Object.entries`) and keeps a pair only when the page id
    passes `isPageId`, the page entry is a non-array record, the frame id is a non-empty string, the
    height is finite and inside `[MIN_FRAME_HEIGHT, MAX_FRAME_HEIGHT]`, the hash is a non-empty
    string, and the width is inside `[MIN_FRAME_WIDTH, MAX_FRAME_WIDTH]`. Anything else is dropped, never thrown.
  - Export `MIN_FRAME_HEIGHT` from `stageGeometry.ts` (today a local, value 1) and import
    `MAX_FRAME_HEIGHT` from `../disk/layout`. `nextFrameHeight` keeps using the same constant, so
    there is one definition.
- Read and write (`hostBridge.svelte.ts`):
  - `readSavedFrameHeights(pageId): SavedFrameHeights` returns the parsed map, or an empty map when
    there is none.
  - `saveFrameHeights(pageId, heights: SavedFrameHeights)` writes that page's entry with
    `Object.fromEntries` (an own `__proto__` key stays an own key). It keeps every other key and
    every other page's entry (the `savedRecord()` pattern).
- Pure rules (`canvasFrames.ts`, with `canvasFrames.test.ts` cases):
  - `mergeCanvasFrames({ records, frames, seedHeights? })` (default: an empty `Map`; `CanvasState`
    always passes it).
  - `newRecord(entry, seedHeight: number | undefined)` sets `measuredHeight` to
    `seedHeight ?? PROVISIONAL_FRAME_HEIGHT`, where the seed applies only when its `hash` equals
    the posted entry's and its `width` is within 1 px of it (`seedFor`; the runtime reports an
    integer width, a width resized at a zoom may be fractional on disk). A document sized by its
    viewport (`html, body { height: 100% }`) never reports smaller than its frame, so a seed for
    changed content or another width would stick; the gate stops that. `heightReported` stays `false`, so the size label and part B still wait for a real
    report.
  - `FrameRecord.measuredHash`: the disk hash `measuredHeight` belongs to (`''` for 800; the seed's
    hash for a seeded record; `record.hash` after each report; carried to the answer's hash when a
    previewed edit answer is adopted, since the live document already shows the edit; not for an
    undo / redo answer; reset to `''` by `reloadFrame`, so the reloaded document's first report
    always saves).
  - `frameHeightsToSave(records): SavedFrameHeights` builds the page's map from the current records
    only (ids no longer on the page drop out): `{ height: measuredHeight, hash: measuredHash,
    width: measuredWidth }` for each record whose `measuredHash` is its current `hash`
    (`measuredWidth`: the `width` of the report that measured it, or the posted width for a seed). A frozen guard (`guard.frozen`) is left
    out: its height is a runaway artefact, and saving it would grow the frame by one step on every
    remount. A record reloaded with new content waits for its next report.
  - `heightSaveNeeded({ before, after })`: true only when `measuredHeight`, `measuredHash`,
    `measuredWidth` or `guard.frozen` changed. An edit or a resize that keeps the height still
    saves its new hash or width; the frozen flip drops a runaway frame from the map.
- Wiring (`CanvasState`):
  - The constructor reads `#seedHeights = readSavedFrameHeights(pageId)` once. When `pageId` is
    `''` there is no read and no save.
  - `applyCanvasUpdated` passes `seedHeights` to `mergeCanvasFrames`.
  - `handleFrameHeight` (after `#updateFrame`) and `adoptEditAnswer` save
    `frameHeightsToSave(this.frames)` when `heightSaveNeeded` says so.
  - ponytail: a deleted page's entry stays in webview state, a few numbers per page. Upgrade: prune
    keys not in the posted page list.

Effect: a page seen before (this panel session, including after a tab switch) mounts at the right
heights, so fit, labels and pins are right from the first frame. Content changed while away gets no
seed (hash gate) and measures from 800 as before. ponytail: a viewport-sized document shrunk in
place keeps its taller height across remounts (before, a remount restarted at 800).

**B. Conceal each iframe frame until its first height report, then fade it in.**

- `StageFrame` gains `heightReported: boolean`, moved out of the `FrameRecord` extension.
- `Stage.svelte` passes `revealed={frame.kind !== 'iframe' || frame.heightReported}` to `Frame`
  (a new prop).
- `Frame.svelte`:
  - While not revealed, the wrapper gets class `concealed`. It loses its shadow
    (`box-shadow: none`), so no 800 px outline shows. Its iframe gets `opacity: 0;
    pointer-events: none` and `tabindex="-1"`.
  - Hide with opacity, never `visibility` or `display`. Chromium throttles rendering of hidden
    cross-origin (opaque-origin sandbox) iframes, which would stall the `ResizeObserver` report and
    turn every reveal into the safety timeout.
  - On reveal the iframe fades in with `transition: opacity var(--cd-dur) var(--cd-ease)` (120 ms;
    0 ms under reduced motion, from the existing tokens). Nothing else animates.
- Safety reveal, so a frame whose runtime never reports is never invisible forever:
  - `theme.css` gets `--cd-frame-reveal: cd-frame-reveal 0s linear 2s forwards` beside
    `--cd-spin`, and `@keyframes cd-frame-reveal { to { opacity: 1; visibility: visible; } }`
    beside `cd-spin`. No `pointer-events` in the keyframes: an animated value would beat Stage's
    drag-time `pointer-events: none` backup, so a frame that never reports stays click-through.
  - The concealed iframe uses `animation: var(--cd-frame-reveal)`. Reduced motion does not change
    it, because it is a delayed switch, not motion.
  - `theme.test.ts` stays green; extend its tables only if it checks tokens or keyframes.
- Reload behaviour: a reload of an already-reported frame (edit, undo, `documentVersion` bump)
  keeps `heightReported`, so it never conceals again. Tiles are never concealed.
- Pins: a pin whose frame is not revealed is drawn concealed too. `layoutPins` sets
  `PlacedPin.concealed` (`!frame.heightReported`); `Pins.svelte` draws it with opacity 0 and
  `visibility: hidden` (out of Tab order and hit-testing), the same fade and the same safety
  reveal. Pin placement (open-thread and held-thread rules) does not change: the pin is still
  placed, only not shown. Escape on a thread whose pin cannot take focus hands focus to the stage
  viewport.
- Labels and resize handles stay as they are. A label sits above the frame top, which never moves,
  so it is a stable "loading" anchor.

Must not break:

- the reload-loop guard in `Frame.svelte` (the blob effect still reads only html, version and
  nonce);
- the height growth guard (frozen heights are never seeded, per A);
- the stale-pre-write rule;
- comment picking, pins and threads on revealed frames;
- the exported `canvas.html` (its layout and `PROVISIONAL_FRAME_HEIGHT` are unchanged; only its
  embedded runtime now posts `width`, which its preview controller ignores).

Out of scope: the first-ever visit to a page still fits on 800 px heights, and frames fade in one
by one. Refitting once all heights arrive is a separate UX change.

## Build steps

1. [x] **Saved heights (A).**
   - `savedState.test.ts`: a valid map is kept; a bad page id, an empty frame id, NaN, out-of-range
     values and non-record values are dropped; frame ids `constructor` and `__proto__` round-trip
     as own entries; another page's entry is not returned.
   - `canvasFrames.test.ts`:
     - A seeded new iframe record has `measuredHeight` and `height` equal to the seed, with
       `heightReported` false.
     - An unseeded record, including one with id `constructor`, gets 800.
     - A seed for an id not on the page is ignored.
     - `frameHeightsToSave` keeps reported heights and unreported seeds, leaves out frozen records,
       and drops ids no longer on the page.
   - Wire `hostBridge` and `CanvasState` as above.
   - Done when: `pnpm test` is green with the new cases.
2. [x] **Concealed frames and pins (B).** `StageFrame` type, `Stage.svelte` prop, `Frame.svelte` class
   and CSS, `theme.css` token and keyframes, `Pins.svelte` concealment.
   - Done when: `pnpm test` and `pnpm run check` are green.
3. [x] **Browser tests.**
   - Harness (`tests/browser/harness.ts`): `untilHeightReported` also waits until
     `[data-cd-frame-id=X]` no longer has class `concealed`. Harness clicks are coordinate-based
     (`page.mouse.click`), so nothing auto-waits.
   - Run the full suite once, then add `untilHeightReported` before the first frame interaction in
     every failing test. Check `picking.spec`, `pins.spec`, `stage.spec` and `pages.spec` in
     particular.
   - New tests in `tests/browser/stage.spec.ts`:
     - Report-driven reveal: set `--cd-frame-reveal` to a 60 s delay on `body` (page style) so
       the safety timeout cannot reveal. Post a canvas. Assert the frame wrapper has `concealed`
       and the iframe's computed opacity is 0. After `untilHeightReported`, the iframe's computed
       opacity reaches 1.
     - Seeded height: `openHarness` with `state.frameHeights = { [pageId]: { [frameId]: { height:
       1234, hash, width } } }` (the posted frame's hash and width), plus another page's entry and
       another state key.
       Post the canvas. In one `page.evaluate`, read the wrapper's style height and the count of
       captured `cd:frame-height` messages for that frame. Assert 1234 and 0 (a report needs load
       plus 100 ms, so the read is ahead of it).
     - Saved after a report: after `untilHeightReported`, `savedState(page)` holds that frame's
       height, hash and width under `frameHeights[pageId]`, and the other page's entry and key
       survive. Two more: the saved width is the frame-reported one (a 400.6 px frame), and a width
       change at the same height reports again and re-labels the entry.
     - Safety reveal: with `--cd-frame-reveal` at a 0 s delay, a frame still concealed (no report
       yet) has iframe opacity 1.
   - `pnpm gallery` uses `animations: 'disabled'`, which fast-forwards the safety reveal, so it is
     not evidence for part B. Run it only if the chrome's look changed.
   - Done when: the narrow new tests pass, then one full `pnpm test:browser` is green.
4. [x] **Docs, same change.**
   - Rule 08 owner catalog: the `savedState.ts` line names the frame heights parse.
   - `blueprint/context/system-map.md`: the webview-state node (line 64) adds `frameHeights`, and
     the `cd:frame-height` flow notes that the chrome saves the height and reveals the frame.
   - Done when: `pnpm verify` is green (it includes the agent-rules check).

## Implementation notes

- `Frame.svelte`: the `.concealed` rules come after `.frame > iframe`, so `pointer-events: none`
  wins at equal specificity.
- The exported `canvas.html` snapshot changed in bundling (`MIN_FRAME_HEIGHT` is now exported from
  `stageGeometry.ts`) and in its embedded runtime (the `lastSent` pair dedupe and `width`).
- `commentsPanel.spec.ts`'s exact-keys test leaves out `frameHeights`: the stage saves that key, not
  the comment UI.
- Audit F-23 to F-25 repaired: saved heights also carry the width they were measured at
  (`FrameRecord.measuredWidth`), and `seedFor` requires it to match the posted width (a
  `place_frame` width change while away gets no seed); `heightSaveNeeded` compares it. The width
  comes from the frame itself: `cd:frame-height` is now `{ height, width }`, `width` being
  `document.documentElement.clientWidth` when the runtime measured (a report landing after a
  resize drag ended still carries the width it was measured at). This changes the frame → chrome
  contract (`frameMessageSchema.ts`, system-map table); the exported `canvas.html` reads only
  `height`, and its snapshot changed only in the embedded runtime. Long lines rewrapped.
- Audit F-31 to F-33, F-35 and F-36 repaired, plus F-30's missing test: a browser test for the
  width-only report (a reverted runtime dedupe fails it); the spec body, system map and a test
  title brought in line with width; the pin-concealment test posts comments before the canvas
  and polls until the pin is placed. F-34 (one hover timeout under load) stays unverified.
- Audit F-26 to F-30 repaired: picking.spec's forged nested post is well-formed (width included)
  so only the source check can reject it; the overview names the message change; a browser test
  proves the saved width is the frame-reported one; `seedFor` matches widths within 1 px (a width
  resized at a zoom is fractional on disk, `clientWidth` is an integer); the runtime posts when
  the (height, width) pair changes, not only the height.
- Audit F-18 to F-21 repaired: `adoptEditAnswer({ ..., previewed })`, where `answerEdit`
  (`editRequests.ts`) decides `previewed` (`inFlight.kind === 'edit'`) and CanvasState's
  `adoptEditAnswer` takes that `adopt` object as is; `reloadFrame` clears `measuredHash`; the
  `seedFor` `ponytail:` names every known path of the viewport-sized ceiling.
- Audit F-16 and F-17 repaired: `measuredHash` (saves track the content a height was measured on,
  including same-height edits and adopted edit answers); a pins.spec browser test for pin
  concealment. The Escape focus fallback (F-02) has no browser test: restoring a thread before the
  frame's first report depends on the held-thread anchor timing; the rule is one line in
  `handleThreadClose`.
- Audit F-01–F-15 (2026-11-29) repaired: hash-gated seeds, `heightSaveNeeded`, keyframes without
  `pointer-events`, concealed iframe out of Tab order, pin focus fallback, safety-reveal and
  save-keeps-other-keys browser tests, docs.

## Verify

- `pnpm verify` green; one full `pnpm test:browser` green.
- F5 (`fixtures/dev-workspace`, the `comment-lab` page from the screenshots):
  - Open the panel, then switch Page 1 → another page → back. No white 800 px boxes at any point.
    On the revisit, frames fade in at their final heights with no jump, and pins appear with their
    frame.
  - Switch to another editor tab and back: same.
  - Pan so some frames are offscreen, then switch pages and back. Every frame reveals well under
    2 s, not at the safety timeout. If they wait the full 2 s in Cursor, stop and report: opacity
    concealment is then being throttled too.
- An artboard edit (Edit mode) still reloads its frame without concealing it.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":16923,"specSha256":"bafd336794af96211586c599e516fc6c0811bd9e1256be25e68d3992e9fc5934","branch":"refs/heads/fix/frames-flash-as-provisional-white-boxes-on-page-open","head":"b553de17e92a1e2a6f9637888504f2bffa29cbdd","baseRef":"refs/heads/main","baseCommit":"b553de17e92a1e2a6f9637888504f2bffa29cbdd","sourceTree":"beb11e232d4f7030efaf7361a6f6bc5f80e60f80","landing":"local-merge","absentOptional":[]} -->

## Findings

### frames-flash-as-provisional-white-boxes-on-page-open/F-01 [P2] closed - A stale saved height sticks for viewport-locked documents

**File:** src/webview/canvasFrames.ts:61 (seed), src/webview/frame/runtime.ts:19
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `measureHeight` is `max(html rect, body.scrollHeight)`. With `html, body { height: 100% }` the html rect equals the iframe height, so a frame never reports smaller than it is drawn. Content saved at 1500 px and rewritten to 900 px while the user is away seeds 1500, reports 1500 and re-saves it: stuck tall for the panel's life. Before this fix a remount restarted at 800 and settled at 900. The spec's "a stale seed is corrected by the first report" is false for these documents.
**Suggested fix:** Seed only when the content is unchanged: save each height with the record's `hash` and use the seed only when the posted entry's `hash` matches. Mark the remaining in-place-shrink ceiling with `ponytail:`.
**Resolution:** Seeds carry the disk `hash` they were measured for; `seedFor` applies one only to matching content, `frameHeightsToSave` keeps unreported seeds only while the hash matches. In-place shrink of a viewport-sized document marked `ponytail:` at `seedFor`. Tests: canvasFrames.test.ts (stale-hash seed ignored), stage.spec.ts (frame b with an old hash mounts at 800). Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-02 [P3] closed - Escape on a thread whose pin is still concealed drops focus to body

**File:** src/webview/pinThread.svelte.ts:208, src/webview/Pins.svelte:109
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** A restored `openThreadId` reopens the thread at mount; Escape before the frame's first report calls `focusPin` on a `visibility: hidden` button, which cannot take focus.
**Suggested fix:** `focusPin` falls back to `stage.focusViewport()` when the pin did not take focus.
**Resolution:** `Pins.focusPin` returns whether the pin took focus; `handleThreadClose` falls back to `stage.focusViewport()`. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-03 [P3] closed - Safety-reveal keyframes override Stage's gesture pointer-events backup

**File:** src/webview/ui/theme.css:332, src/webview/Stage.svelte:451
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** An animation's fill beats normal declarations, so after the safety reveal `pointer-events: auto` wins over `.frame-gesture-move :global(iframe) { pointer-events: none }`.
**Suggested fix:** Keyframes animate only `opacity` and `visibility`; a concealed iframe that never reports stays click-through (its runtime is dead anyway); pins rely on `visibility` for hit-testing.
**Resolution:** `@keyframes cd-frame-reveal` animates only opacity and visibility; a never-reporting frame stays click-through (comment in Frame.svelte and theme.css). Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-04 [P3] closed - A pin's safety timer starts at pin creation, not at its frame's

**File:** src/webview/Pins.svelte:113
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** On a frame that never reports, a pin created later (comments posted after the canvas) stays hidden up to 2 s after its frame shows.
**Suggested fix:** Accept as a `ponytail:` ceiling (only never-reporting frames).
**Resolution:** Accepted ceiling marked `ponytail:` on Pins.svelte `.concealed` (only frames that never report). Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-05 [P3] closed - The save-needed decision lives in the container, untested

**File:** src/webview/canvasState.svelte.ts:202
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** The `guard.frozen` flip check is what drops a freezing frame from the saved map; deleting it brings back per-remount creep and no test fails. Rule 08: deciding logic belongs in a pure module.
**Suggested fix:** A pure `heightSaveNeeded({ before, after })` in `canvasFrames.ts` with a frozen-flip case.
**Resolution:** Pure `heightSaveNeeded({ before, after })` in canvasFrames.ts with a frozen-flip case in canvasFrames.test.ts; CanvasState only calls it. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-06 [P3] closed - The 2 s safety reveal has no test

**File:** src/webview/ui/theme.css:169
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** A typo in the token or keyframes would leave never-reporting frames invisible forever with every test green.
**Suggested fix:** A browser test with a 0 s reveal delay asserts a still-concealed frame's iframe has opacity 1.
**Resolution:** stage.spec.ts 'a frame that never reports is revealed by the safety timeout' (0 s delay); a renamed keyframe makes it fail (mutation probe run). Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-07 [P3] closed - saveFrameHeights' keep-other-keys and keep-other-pages contract is untested

**File:** src/webview/hostBridge.svelte.ts:49
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** Dropping the other pages' entries or other state keys would pass every test.
**Suggested fix:** The saved-heights browser test opens with another page's entry and another key and asserts both survive.
**Resolution:** The saved-heights browser test opens with another page's entry and `commentsPanelOpen` and asserts both survive the save. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-08 [P3] closed - Deleted-page heights ceiling has no ponytail marker

**File:** src/webview/hostBridge.svelte.ts:49
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** Rule 03 requires a `ponytail:` comment for the spec's known ceiling.
**Suggested fix:** Add it above `saveFrameHeights`.
**Resolution:** `ponytail:` above `saveFrameHeights`. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-09 [P2] closed - System-map sequence message has a bare `;`

**File:** blueprint/context/system-map.md:513
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** Mermaid treats `;` as a statement separator, so the diagram garbles or fails to render.
**Suggested fix:** Use a comma.
**Resolution:** Message uses a comma (no `;`). Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-10 [P3] closed - System-map says concealment never uses visibility; pins do

**File:** blueprint/context/system-map.md (Frame heights across a remount)
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** Doc contradicts Pins.svelte.
**Suggested fix:** "never `visibility` on the iframe; pins also take `visibility: hidden`".
**Resolution:** System-map bullet rewritten: never `visibility` on the iframe; pins take `visibility: hidden`. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-11 [P3] closed - A concealed iframe stays in Tab order

**File:** src/webview/Frame.svelte:109
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** Tab can land in an invisible document with an invisible focus ring.
**Suggested fix:** `tabindex={revealed ? undefined : -1}` on the iframe.
**Resolution:** Iframe `tabindex={revealed ? undefined : -1}` (svelte-ignore a11y_no_noninteractive_tabindex with a reason line). Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-12 [P3] closed - PROVISIONAL_FRAME_HEIGHT and measuredHeight comments are now false

**File:** src/webview/stageGeometry.ts:25, src/webview/canvasFrames.ts:37
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** A seeded record starts at its saved height, and `measuredHeight` may be a seed.
**Suggested fix:** Reword both.
**Resolution:** Both comments reworded (seed / no saved height for that content). Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-13 [P3] closed - Object.hasOwn(all, pageId) is dead code

**File:** src/webview/savedState.ts:48
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** `isPageId` (`/^page-[1-9][0-9]{0,5}$/`) already excludes prototype names; no test can fail on the clause.
**Suggested fix:** Delete it.
**Resolution:** Clause removed; comment says `isPageId` admits no prototype name; test covers page id `constructor`. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-14 [P3] closed - Spec body drifted from the shipped pin and seedHeights design

**File:** blueprint/context/current-feature.md (The fix A and B)
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The spec text says DesignPage passes unrevealed ids and `seedHeights` is required; the code uses `PlacedPin.concealed` and an optional param.
**Suggested fix:** Rewrite the two bullets.
**Resolution:** Spec A and B bullets rewritten to the shipped design (PlacedPin.concealed, optional seedHeights, hash gate). Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-15 [P3] closed - An array page entry parses as frame ids "0", "1", ...

**File:** src/webview/savedState.ts:52
**Found:** 2026-11-29 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** `isRecord` accepts arrays; a malformed saved entry seeds junk ids (harmless but not strict).
**Suggested fix:** Reject an array page entry.
**Resolution:** Array page entry rejected (`Array.isArray`); savedState.test.ts case added. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-16 [P2] closed - A same-height edit kept the old hash in saved state, so the frame lost its seed

**File:** src/webview/canvasFrames.ts (heightSaveNeeded, frameHeightsToSave), src/webview/canvasState.svelte.ts
**Found:** 2026-11-29 by /audit re-review (scope: current; lens: all)
**Why it matters:** An Agent edit that reloads a frame without changing its height reports the same height, so nothing was saved; webview state kept the old hash and the next remount started that frame at 800, concealed. Between a reload and its first report, a whole-page save could also write the old document's height with the new hash (F-01's sticky height for viewport-sized documents).
**Suggested fix:** Record the hash a height was measured on and save `{ measuredHeight, measuredHash }` only when it equals the current hash; a hash change counts as a change.
**Resolution:** `FrameRecord.measuredHash` (set by seed, by each report, and carried through `adoptEditAnswer` because the live document already shows the edit). `frameHeightsToSave(records)` saves only current-content heights; `heightSaveNeeded` includes the hash; `CanvasState.adoptEditAnswer` also saves. Tests in canvasFrames.test.ts: reload then same-height report saves the new hash; a reloaded record is not saved; an adopted answer moves a current height to its hash, an older one stays out. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-17 [P3] closed - Pin concealment and the Escape focus fallback had no browser test

**File:** src/webview/Pins.svelte, src/webview/pinThread.svelte.ts
**Found:** 2026-11-29 by /audit re-review (scope: current; lens: all)
**Why it matters:** Dropping the pin's `concealed` class or rule, or reverting `focusPin` to void, passed every test.
**Suggested fix:** A browser assertion that a pin is hidden before its frame's first report and visible after.
**Resolution:** pins.spec.ts "a pin is hidden with its frame until the frame first reports, then shows" (60 s reveal delay); removing `concealed: pin.concealed` makes it fail (mutation probe run). The Escape fallback stays reasoned, not tested: restoring a thread before the frame's first report depends on held-thread anchor timing (noted in the spec). Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-18 [P3] closed - An undo / redo answer moved the measured hash before its reload reported

**File:** src/webview/canvasFrames.ts (adoptEditAnswer), src/webview/canvasState.svelte.ts, src/webview/editState.svelte.ts
**Found:** 2026-11-29 by /audit re-review (scope: current; lens: all)
**Why it matters:** For undo / redo the iframe still shows the base document until `reloadFrame`, so adopting saved the base document's height under the undo's hash; a remount in that window seeded a height never measured on that content.
**Suggested fix:** A `previewed` flag: move `measuredHash` only for an edit the iframe already previews.
**Resolution:** `adoptEditAnswer({ record, answer, baseHash, previewed })`; `CanvasState.adoptEditAnswer({ answer, baseHash, previewed })`; `editState` passes `step.stepDone === undefined`. Test: an undo / redo adopt saves nothing for the frame. The `seedFor` `ponytail:` now names undo and refused-edit reloads in the viewport-sized ceiling. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-19 [P3] closed - A frozen frame reloaded at the same height was never re-saved

**File:** src/webview/canvasFrames.ts (reloadFrame, heightSaveNeeded)
**Found:** 2026-11-29 by /audit re-review (scope: current; lens: all)
**Why it matters:** The freeze dropped the frame from the map; `reloadFrame` reset the guard without a save, and a same-height report after it compared equal, so the frame stayed out and a remount restarted it at 800.
**Suggested fix:** Make the reloaded document's first report always save.
**Resolution:** `reloadFrame` sets `measuredHash: ''`, so `frameHeightsToSave` skips the frame until the new document reports, and that report changes `measuredHash`, so `heightSaveNeeded` is true. Test: frozen, reloaded, same-height report saves. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-20 [P3] closed - The previewed decision was derived in the container from an unrelated field

**File:** src/webview/editState.svelte.ts:365, src/webview/editRequests.ts
**Found:** 2026-11-29 by /audit re-review (scope: current; lens: all)
**Why it matters:** `previewed: step.stepDone === undefined` lived in the container and had no test; a later change setting `stepDone` for edits, or replacing it with `true`, would silently bring back F-18.
**Suggested fix:** `answerEdit` returns `adopt.previewed = inFlight.kind === 'edit'`; `editState` passes `step.adopt` through.
**Resolution:** Done; editRequests.test.ts asserts `previewed: true` for an edit answer and `false` for a step answer. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-21 [P3] closed - The seedFor ceiling note did not name a discarded draft preview

**File:** src/webview/canvasFrames.ts:53
**Found:** 2026-11-29 by /audit re-review (scope: current; lens: all)
**Why it matters:** A live draft preview that grew a viewport-sized frame is saved under the unchanged disk hash; a tab switch discards the draft, and the taller height seeds the remount. Same documented ceiling, unnamed path.
**Suggested fix:** Name the path in the `ponytail:` comment.
**Resolution:** Added "a live draft preview discarded by a tab switch" to the `seedFor` `ponytail:`. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-22 [P3] closed - pages.spec stagePage clicked a frame still concealed after a page switch

**File:** tests/browser/pages.spec.ts:76
**Found:** 2026-11-29 by /implement full browser run (1 of 5 repeats failed)
**Why it matters:** `stagePage` waited only for the new document's `cd:ready`; a remounted page conceals the frame until its height report, so `openDraft`'s coordinate click could miss it (flaky "a new draft on B replaces A's slot").
**Suggested fix:** Wait for the reveal too.
**Resolution:** `stagePage` ends with `untilHeightReported`. pages.spec.ts passes 60/60 with `--repeat-each=5`; the parallel project passes 705/705 with `--repeat-each=3`. The other load-count waits in the suite are same-record reloads (never concealed) or never click into the frame. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-23 [P2] closed - The seed gate ignored frame width, so a width change brought F-01 back

**File:** src/webview/canvasFrames.ts (seedFor, frameHeightsToSave), src/webview/savedState.ts
**Found:** 2026-11-29 by /audit re-review (scope: current; lens: all)
**Why it matters:** A viewport-sized artboard measured at 1500 px while 400 px wide, then widened by `place_frame` while the user was away, kept its hash, so the remount seeded 1500 and the document re-reported and re-saved it: stuck tall.
**Suggested fix:** Save the width with each height and seed only when hash and width both match.
**Resolution:** `SavedFrameHeight` is `{ height, hash, width }` (width parsed inside `[MIN_FRAME_WIDTH, MAX_FRAME_WIDTH]`); `frameHeightsToSave` saves `record.width`; `seedFor` requires `seed.width === entry.width`. Tests: canvasFrames.test.ts (same hash, other width mounts at 800), savedState.test.ts (narrow and missing width dropped), stage.spec.ts (saved entry carries the width). The in-panel resize joins the `seedFor` `ponytail:` list. Re-review 2026-11-29 kept it open: `record.width` is the committed width, so a height reported mid-drag-resize was saved under the old width. Repaired again: `FrameRecord.measuredWidth`, set from the drawn width (`displayFrames`, preview included) by `applyFrameHeight({ drawnWidth })` in `handleFrameHeight`, from `entry.width` for a new record; `frameHeightsToSave` saves `measuredWidth`; `heightSaveNeeded` compares it. Test: a report at a drawn width other than `record.width` saves the drawn width. Closed 2026-11-29 by fresh /audit re-review (Opus): no deterministic path saves a height under a width it was not measured at; the residual report-handling race is F-25. (The `drawnWidth` / `displayFrames` repair described here was superseded by F-25: the width now comes from the report.)

### frames-flash-as-provisional-white-boxes-on-page-open/F-24 [P3] closed - Two added lines exceeded the 100-column wrap

**File:** src/webview/canvasFrames.ts:57, blueprint/context/system-map.md:1049
**Found:** 2026-11-29 by /audit re-review (scope: current; lens: all)
**Why it matters:** Comment and prose lines past the wrap the rest of the files keep.
**Suggested fix:** Rewrap.
**Resolution:** The `seedFor` comment and the system-map bullet were rewritten within 100 columns. Closed 2026-11-29 by fresh /audit re-review (Opus): defect gone, no new defect from this repair.

### frames-flash-as-provisional-white-boxes-on-page-open/F-25 [P3] closed - The chrome labelled a height with its drawn width at handling time, not the measuring width

**File:** src/webview/canvasState.svelte.ts:207, src/webview/frame/runtime.ts:25
**Found:** 2026-11-29 by /audit re-review (scope: current; lens: all)
**Why it matters:** A runtime report measured at a drag's preview width but handled after Escape, a refused place or an Agent placement put the frame back at its disk width was saved under the disk width. For a viewport-sized document that seeds a wrong (taller) height on the next remount: F-01's symptom, in a sub-frame window.
**Suggested fix:** The runtime sends the width it measured at; the chrome saves that.
**Resolution:** `cd:frame-height` is `{ height, width }` (`runtime.ts` posts `document.documentElement.clientWidth`; strict `frameMessageSchema.ts` requires a finite `width`; `FrameHeightMessage` type). `CanvasState.handleFrameHeight(frameId, message)` passes `measuredAt: message.width` to `applyFrameHeight`; the `displayFrames` lookup is gone. Tests: frameMessageSchema.test.ts (width required and finite), canvasFrames.test.ts (saved at the measured width). The `canvas.html` snapshot changed only in the embedded runtime; system-map diagram and message table updated. Closed 2026-11-29 by fresh /audit dual re-review (Opus breaker + Sonnet literalist): the pair is read in one layout; clientWidth matches the CSS frame width in standards mode; a mismatch only misses a seed.

### frames-flash-as-provisional-white-boxes-on-page-open/F-26 [P2] closed - The nested-iframe forgery test no longer isolated the source check

**File:** tests/browser/picking.spec.ts:511
**Found:** 2026-11-29 by /audit dual re-review (found by: both)
**Why it matters:** The forged `cd:frame-height` lacked `width`, so the strict schema rejected it before the source-window check; a regression letting a nested window post as its frame would pass the test.
**Suggested fix:** Make the forged message well-formed.
**Resolution:** The forged message carries `width: 800` (frame a's width), with a comment that only the source check may reject it. Closed 2026-11-29 by fresh /audit dual re-review (Opus + Sonnet).

### frames-flash-as-provisional-white-boxes-on-page-open/F-27 [P3] closed - The overview still described the old message and "no message change"

**File:** blueprint/context/current-feature-overview.md:13, :28
**Found:** 2026-11-29 by /audit dual re-review (found by: literalist)
**Why it matters:** Doc drift after F-25.
**Suggested fix:** Update both lines.
**Resolution:** TL;DR, the seed bullet and the key-loop line now name `{ height, width }`, the hash and the width. Closed 2026-11-29 by fresh /audit dual re-review (Opus + Sonnet).

### frames-flash-as-provisional-white-boxes-on-page-open/F-28 [P3] closed - No test proved the chrome saves the frame-reported width

**File:** src/webview/canvasState.svelte.ts:211, tests/browser/stage.spec.ts
**Found:** 2026-11-29 by /audit dual re-review (found by: literalist)
**Why it matters:** Replacing `measuredAt: message.width` with `record.width` kept every test green.
**Suggested fix:** A browser test where the reported width differs from the stored width.
**Resolution:** stage.spec.ts "a height is saved at the width the frame measured it at, not the stored width": a frame stored at 400.6 px reports an integer width, and the saved entry holds the reported width. Closed 2026-11-29 by fresh /audit dual re-review (Opus + Sonnet).

### frames-flash-as-provisional-white-boxes-on-page-open/F-29 [P3] closed - A fractional stored width never matched the integer measured width

**File:** src/webview/canvasFrames.ts (seedFor)
**Found:** 2026-11-29 by /audit dual re-review (found by: literalist)
**Why it matters:** Widths are clamped, never rounded (`canvasLayout.ts`), and a resize at a zoom commits fractional stage px; strict equality meant such a frame never seeded (the old flash, silently).
**Suggested fix:** Compare within 1 px.
**Resolution:** `seedFor` requires `Math.abs(seed.width - entry.width) < 1`; canvasFrames.test.ts seeds a 400.6 px frame from a 400 px entry. Closed 2026-11-29 by fresh /audit dual re-review (Opus + Sonnet).

### frames-flash-as-provisional-white-boxes-on-page-open/F-30 [P3] closed - The runtime skipped a report when only the width changed

**File:** src/webview/frame/runtime.ts:28
**Found:** 2026-11-29 by /audit dual re-review (found by: breaker)
**Why it matters:** After a resize that keeps the height, the saved entry kept the old width, so the next remount at the new width got no seed (one flash at 800).
**Suggested fix:** Dedupe on the (height, width) pair.
**Resolution:** The runtime keeps the last posted `${height}x${width}` and posts when either changes; the chrome re-labels the entry (`heightSaveNeeded` compares `measuredWidth`). The `canvas.html` snapshot changed only in the embedded runtime. Re-review kept it open for a test gap (logic correct): stage.spec.ts 'a width change at the same height still reports, and re-labels the saved height' added; reverting the runtime to height-only dedupe makes it fail (mutation probe run). Closed 2026-11-29 by fresh /audit dual re-review (Opus + Sonnet).

### frames-flash-as-provisional-white-boxes-on-page-open/F-31 [P3] closed - Spec said "no message change" and described exact width equality

**File:** blueprint/context/current-feature.md (The fix A, build step 3 notes; line numbers at the time); blueprint/context/system-map.md (Frame heights bullet)
**Found:** 2026-11-29 by /audit dual re-review (found by: literalist)
**Why it matters:** The spec body and system map lagged the shipped width handling (1 px tolerance, `measuredWidth` saved and compared, `cd:frame-height` gained `width`).
**Suggested fix:** Bring the five spec spots and the system-map line in line.
**Resolution:** Updated; the spec now names the message change, the 1 px tolerance, `measuredWidth` in the saved entry and in `heightSaveNeeded`, and the width in the browser test notes. Closed 2026-11-29 by fresh /audit dual re-review (Opus + Sonnet).

### frames-flash-as-provisional-white-boxes-on-page-open/F-32 [P3] closed - heightSaveNeeded test title and cases omitted the width

**File:** src/webview/canvasFrames.test.ts:439
**Found:** 2026-11-29 by /audit dual re-review (found by: literalist)
**Why it matters:** The title listed height, hash and frozen only; no width-only case in that test.
**Suggested fix:** Add the width to the title and one width-only assertion.
**Resolution:** Done. Closed 2026-11-29 by fresh /audit dual re-review (Opus + Sonnet).

### frames-flash-as-provisional-white-boxes-on-page-open/F-33 [P3] closed - The new pin-concealment browser test read before the pin was placed

**File:** tests/browser/pins.spec.ts:629
**Found:** 2026-11-29 by /implement parallel repeat run (1 of 4 repeats: visibility "missing")
**Why it matters:** One evaluate right after the posts could run before the pin rendered, so the test flaked.
**Suggested fix:** Poll the same single-evaluate read until the pin exists, still asserting hidden with no report.
**Resolution:** `expect.poll` over the one-evaluate read, expecting `{ visibility: 'hidden', reports: 0 }`. The six new browser tests pass 60/60 with `--repeat-each=10`; the parallel project passed 948/948 twice with `--repeat-each=4`. Closed 2026-11-29 by fresh /audit dual re-review (Opus + Sonnet).

### frames-flash-as-provisional-white-boxes-on-page-open/F-35 [P3] closed - The pin-concealment test could still flake the other way

**File:** tests/browser/pins.spec.ts:626
**Found:** 2026-11-29 by /audit dual re-review (found by: breaker)
**Why it matters:** The pin waits for the first committed view (Stage's ResizeObserver) plus a separate `comments:updated` round trip; a height report handled in between places the pin already revealed, so the poll could never match.
**Suggested fix:** Post `comments:updated` before `canvas:updated`.
**Resolution:** Reordered with a comment: App holds the comments for the page, so the pin is placed with the frame's first view. Closed 2026-11-29 by fresh /audit re-review (Opus).

### frames-flash-as-provisional-white-boxes-on-page-open/F-36 [P3] closed - Spec notes on canvas.html and the F-31 line numbers drifted

**File:** blueprint/context/current-feature.md (Must not break, Implementation notes), blueprint/context/findings.md (F-31)
**Found:** 2026-11-29 by /audit dual re-review (found by: literalist)
**Why it matters:** "canvas.html untouched / bundling only" contradicted the runtime change in its snapshot; one note omitted F-33; F-31 line numbers had shifted.
**Suggested fix:** Reword.
**Resolution:** Must-not-break and the first note name the embedded runtime change; the close-out note names the pin test fix; F-31 points at sections instead of line numbers. Closed 2026-11-29 by fresh /audit re-review (Opus).
