# Feature: Middle-mouse pan from inside a frame

**From build-plan:** feature 15e
**Build attempt:** 1
**Status:** verified
**Branch:** feature/middle-mouse-pan-from-inside-a-frame

## Goal

A middle-button drag that starts inside a frame pans the stage 1:1 with the pointer at any Cursor
window zoom and any stage zoom. It does not drift or speed up, it keeps tracking when the pointer
crosses onto or off frames mid-pan, and it stops on release. Today it slides and speeds up. A drag
that starts on the empty stage already tracks correctly.

Notion acceptance check (QoL 8), word for word: "middle-mouse panning that starts inside a frame
tracks the mouse 1:1 with no drift or acceleration, also when the pointer crosses onto or off frames
mid-pan, and stops on release; a test covers it."

The first F5 capture disproved the original 15e formula. Gate results below supersede the
implementation lead in the 0.5.4 plan. The user approved a temporary speed error while recalibrating after a window zoom change.
The canvas must never run away, and release must always stop it.

## In scope

- Correct middle-button motion and the 13n2 reorder threshold in both observed coordinate systems.
- Preserve frame capture, event suppression, release relay and webview-lifetime ratio measurement.
- Document changed messages and regression-test both axes, including release and crossing edges.

## Out of scope

Empty-stage pan, wheel, keys, resize, selection, drag preview, MCP, host, CSP, disk formats and
handoff viewer changes. Handoff sends no zoom, so zoom and ratio default to 1.

## Build loop

Use the feature branch above. No checkpoints. Follow AGENTS.md focused checks, rule 08 Svelte
checks, one final browser run and Verify. Only Bombic runs Cursor F5. Do not commit diagnostics.

## Build steps

### Step 1. Reproduce in Cursor

- [x] Instrument, reproduce and record the failing model under Gate results. Stop the original
  approach on the first contradictory capture. The revision uses that evidence directly.

**Done when** the recorded numbers distinguish the two models. No more diagnostic runs required.

### Step 2. Frame coordinates

- [x] Remove all temporary diagnostics. In stageGeometry.ts add screen ratio bounds 0.2 and 5.
  Update ChromeFrameMessage and parseChromeFrameMessage in frameMessages.ts. Send ratio 1 and calibrated true from
  both canvasState.svelte.ts sites for the isolated Step 2 browser check only. Confirm frameMessageSchema.ts is inbound only.
- [x] Implement Data / contracts in stageZoom.ts, middlePan.ts and dragMove.ts. Update stale
  comments, remove the old ratio ceiling and keep the release guard and re-base tests below.
- [x] Measure runtime.test.ts against 72,343 bytes. If exceeded, document the measured size and
  15e in the budget comment and re-baseline deliberately. Regenerate and inspect only the
  embedded runtime change in src/disk/__snapshots__/handoffCanvasHtml.test.ts.snap.

**Done when** frame Vitest, handoff snapshot, pnpm run check and existing middle pan and drag
browser tests pass. Reverting the coordinate fix must fail the recorded regression.

### Step 3. Chrome: measure the ratio once per webview, keep it, and send it

- [x] New pure module `src/webview/screenRatio.ts`, with a colocated `screenRatio.test.ts`:

  ```ts
  const RATIO_SAMPLE_PX = 128;      // chrome CSS px on the sample's larger axis
  const RATIO_AGREEMENT = 0.02;     // relative, |a − b| / b
  export type RatioPoint = { screenX: number; screenY: number; clientX: number; clientY: number };
  export type RatioState = {
    anchor: RatioPoint | undefined;
    lastSample: number | undefined;
    ratio: number | undefined;             // undefined = never measured
  };
  export const nextScreenRatio = (state: RatioState, point: RatioPoint): RatioState;
  export const resetRatioAnchor = (state: RatioState): RatioState; // anchor and lastSample cleared, ratio kept
  ```

  - **Anchor.** With no anchor, the point becomes the anchor.
  - **Sample.** Once `|Δclient|` on the larger axis is at least `RATIO_SAMPLE_PX`, the sample is
    `Δscreen / Δclient` on that axis, and the anchor resets to the point.
  - **Discard.** A sample that is not finite, is ≤ 0, or is outside
    `MIN_SCREEN_RATIO..MAX_SCREEN_RATIO` is thrown away. `lastSample` is cleared, so nothing is
    adopted from it. A sample is never clamped into adoption.
  - **Adopt.** The window slides: each valid sample is compared with `lastSample`. When
    `|sample − lastSample| / lastSample ≤ RATIO_AGREEMENT`, `ratio` becomes their mean. Either way,
    `lastSample` becomes the sample.
- [x] New owner `src/webview/screenRatio.svelte.ts`. It is module-level, so the ratio lives for the
  whole webview, not one page's `CanvasState`.
  - **State.** Keep `sentRatio` and `calibrated` reactive. A new measurement after invalidation
    must publish freshness even when the ratio is unchanged.
  - **Seed.** `sentRatio` starts from webview state: a `screenRatio` field read and written through
    `hostBridge.svelte.ts`, beside the saved stage view (`vscodeApi.getState` / `setState`). With
    nothing saved, it starts at 1, and the measurer `ratio` starts `undefined`. Save the DPR
    observed at adoption alongside the ratio. Restore freshness only with a valid matching DPR
    and a valid ratio. Treat missing, invalid or mismatched metadata as uncalibrated.
  - **Measure.** `installScreenRatio()` adds a trusted `pointermove` listener on the chrome
    `window`, for `isPrimary` mouse pointers with buttons === 0 only, that feeds `nextScreenRatio`. It returns its
    cleanup. Ignore held moves, including those also observed during frame capture.
  - **Publish.** On the first adoption after startup or invalidation, publish the mean. Later
    publish when |adopted − sentRatio| / sentRatio > 0.001. Always compare to the last sent
    ratio. Save the published ratio and DPR, preserving the rest of the webview state.
  - **Zoom change.** On a resolution media query change, clear the anchor and last sample, mark
    uncalibrated, clear saved freshness, keep the estimate for temporary speed scaling, and
    re-arm for the new DPR. Compare DPR before each sample as well. Clean up the current
    listener on disposal. A monitor move is no basis for multiplying the estimate by DPR.
  - **Message.** Export `zoomMessage(zoom)` returning
    `{ type: 'cd:zoom', zoom, ratio: sentRatio, calibrated }`.
  - `App.svelte` calls `installScreenRatio()` once in an `$effect` outside `{#key stage.pageId}`.
- [x] `canvasState.svelte.ts`: the `cd:zoom` effect and `sendZoom` use `zoomMessage(this.#zoom)`.
  The effect reads `sentRatio` through it, so a published ratio re-sends to every live frame, as a
  zoom change does today.
- [x] `blueprint/context/system-map.md`:
  - Update the `cd:zoom` row: payload `{zoom, ratio, calibrated}`, who measures, the webview-state seed, when
    it is sent.
  - Update the `cd:pan` row with chrome CSS px and the `cd:pan-release` row with the
    trusted-only guard and conditional final delta.
  - Then run the architecture workflow in `docs/architecture/README.md`. Record the review; never
    edit the HTML or `stamp.json` by hand.

**Done when:**

- `pnpm exec vp test src/webview/screenRatio.test.ts` passes. Verify the owner through the browser harness as described in Testing.
- The existing browser middle-pan specs pass. Exercise both cold and calibrated paths. For calibrated cases move across the empty stage
  before pressing and verify the actual message. Preserve all existing movement assertions.
- `pnpm run check` passes, including the architecture gate.

### Step 4. Crossing frame edges, and Playwright

- [x] `tests/browser/stage.spec.ts`: add one edge-crossing test per stage zoom 0.25 and 2
  (`for (const zoom of [0.25, 2])`), beside the 13n2 Step 7 middle-drag tests. A correct 1:1 pan
  keeps the pointer over what it pressed, so the crossing comes from one move larger than the
  distance to the edge, before the pan lands:
  1. Open with frames A and B. Use a saved view that leaves A’s right edge and the target
     visible (at 200%, use x = 200 and y = −800 for the 1200 px tall fixture). Wait for A's height
     report.
  2. Press the middle button 10 screen px inside A's right edge, at A's vertical middle.
  3. Verify the target 150 px right is in the visible gap using the initial frame and stage boxes.
     Move there in one step. Assert A holds capture and its box moves the full 150 px before
     moving back or releasing, so a release correction cannot mask lost tracking.
  4. Move 150 px back left in one step, then 60 px left in 6 steps. Release.
  5. A's box moved by the net mouse delta within 1 px (`expectBoxNear`).
  6. A plain move after release moves nothing (`expectNoPanOnMove`).
  7. A's design saw no trusted middle event (the `middleLog` pattern).
- [x] Emulation attempt, time-boxed to 30 minutes. Try to give Playwright a non-1 editor ratio:
  CDP `Emulation.setPageScaleFactor`, a CDP browser zoom, or a `--force-device-scale-factor`
  launch. Each counts only if it changes `ΔscreenX / ΔclientX` over a stationary chrome sweep.
  - If one works, warm up first: move the pointer 3 × 150 px across the empty stage, so the
    chrome adopts the ratio. Confirm the non-1 calibrated value received on `cd:zoom`. Then run the step 2–5 drag, which must fail with Step 2's
    `screenPoint` change reverted.
  - If none works, write "not emulable in Playwright; Vitest model plus F5 carry it" under a
    `## Test notes` section at the end of this spec, and in the `/complete` report.
  - Never add a test that passes for the wrong reason.
- [x] Keep green: the existing middle-pan specs (including the F-435 / F-436 misrouted-release
  test), the 13n2 drag specs, `runtime.test.ts` and the handoff snapshot from Step 2.

**Done when:** the focused stage tests pass. Run the full gates after Step 5.

### Step 5. Drag re-check (13n2), automated part

- [x] `tests/browser/dragMove.spec.ts` already covers stage zoom 25% for the start threshold (the
  "2 screen px picks as a click" test) and the drop line (the "10 screen px drag still shows the
  indicator" test).
- [x] Add one test: at stage zoom 25% (`openStage(page, HTML, 0.25)`), dragging the button above
  the h1 posts the `artboard:edit` target move (`field: 'move'`, `position: 'before'`). That is
  the saved order, as the 100% test "dragging the button above the h1 shows the line on its top
  edge and moves it there" asserts.

**Done when:** every `dragMove.spec.ts` test passes, the new 25% move test included. Then run
`pnpm test:browser` and `pnpm verify` once. Both must pass.

### Step 6. F5 acceptance (Bombic)

- [ ] **Untested in F5.** Cold start. At Cursor zoom +1, reopen the panel. Move across the toolbar or the empty
  stage once (about 300 px), then middle-drag inside a frame: 1:1.
- [ ] **Untested in F5.** Reload the panel (hide and show). Switch page, then middle-drag inside a frame at once,
  without crossing the stage: 1:1 (the webview-state seed).
- [ ] **Untested in F5.** At Cursor zoom 0, +1 and −1, and stage zoom 25% and 200%: press the middle button inside a
  frame and drag in a slow circle, onto and off frames. The canvas stays under the pointer 1:1 and
  stops dead on release.
- [ ] **Untested in F5.** Change Cursor's zoom mid-session with the pointer resting on a frame, then pan inside the
  frame. Expected: possible speed error without feedback until the pointer crosses about 300 px of chrome.
  Then it is 1:1. Also test two consecutive zoom changes without movement.
- [ ] **Untested in F5.** If a second display exists, move the window to it and pan again.
- [ ] **Untested in F5.** 13n2 drag re-check in F5 at stage zoom 25% and 100%: threshold feel, drop line, saved order.
- [x] Record each line as passed, failed, or untested with the reason, for the `/complete` report.

**Done when:** every F5 line above has a recorded result.

**F5 status.** Cold start, reload and page switch, zoom matrix and edge crossing, repeated
window zoom changes, second display, and reorder checks are each untested in the fixed Cursor
build. Only Bombic can exercise the Extension Development Host. The pre-fix log and automated
replay do not establish interactive acceptance.

## Files / areas

- `src/webview/stageGeometry.ts`: `MIN_SCREEN_RATIO`, `MAX_SCREEN_RATIO`.
- `src/webview/frame/stageZoom.ts`, `stageZoom.test.ts`: `PanMotion`, `screenPoint`,
  `scaleEpoch`, the ratio state and its clamp, and the comment.
- `src/webview/frame/frameMessages.ts`, `frameMessages.test.ts`: the `cd:zoom` payload and parser.
- `src/webview/frame/middlePan.ts`: relay point, trusted relay, re-base, float-noise guard,
  comment, and removing the `ponytail:`.
- `src/webview/frame/runtime.ts`, `frameMessageSchema.ts`, `src/webview/elementDelete.ts` and
  its test, `DesignPage.svelte` and `hostBridge.svelte.ts` carry the private capture and move relay.
- `src/webview/frame/dragMove.ts`: frame-client threshold and re-base, comment.
- `src/webview/screenRatio.ts`, `screenRatio.test.ts` (new): the pure measurer.
- `src/webview/screenRatio.svelte.ts` (new): the webview-lifetime owner, listeners, `zoomMessage`.
- `src/webview/hostBridge.svelte.ts`: read and save `screenRatio` in webview state.
- `src/webview/App.svelte`: `installScreenRatio()` once.
- `src/webview/canvasState.svelte.ts`: the `cd:zoom` sends use `zoomMessage`.
- `src/webview/frame/runtime.test.ts`: re-baselined only if needed (Step 2).
- `src/disk/__snapshots__/handoffCanvasHtml.test.ts.snap`: regenerated (Step 2).
- `tests/browser/stage.spec.ts`, `tests/browser/dragMove.spec.ts` and the saved-state key
  exclusion in `tests/browser/commentsPanel.spec.ts`.
- `blueprint/context/system-map.md` (`cd:zoom` and `cd:pan-release` rows), and `docs/architecture/`
  through its workflow.

## Data / contracts

### `cd:zoom` (chrome → frame), changed

`{ type: 'cd:zoom', zoom: number, ratio: number, calibrated: boolean }`

- **Shape.** Exactly four keys. Require two finite positive numbers and a boolean. Drop all other shapes.
- **Clamp.** The frame clamps `zoom` to `MIN_STAGE_ZOOM..MAX_STAGE_ZOOM` and `ratio` to
  `MIN_SCREEN_RATIO..MAX_SCREEN_RATIO` (0.2..5, `stageGeometry.ts`).
- **Trust.** Taken only when `event.source === host && event.isTrusted` (F-471), so a design
  script cannot change pan speed or the drag threshold.
- **Epoch.** A message that changes any effective value bumps the frame's `scaleEpoch`.
- **When it is sent.** Always built by `zoomMessage`, with `ratio` = `sentRatio`:
  - on the frame's `cd:ready` (`sendZoom`);
  - to every live frame when the committed stage zoom changes;
  - to every live frame when `sentRatio` or freshness changes.
- **Producers.** The chrome is the only producer. The handoff preview sends none: its frames keep
  zoom 1 and ratio 1.
- **No version skew.** The frame runtime and the chrome ship in one bundle.

### Coordinates and motion

Use r = measured screen px per chrome CSS px, z = stage zoom, O = iframe origin in chrome CSS
px, C = frame client coordinate, W = constant screen offset. Apply the same rule to both axes.

- Cursor trace: S = W + r (O + z C). Use S/r directly. No client term may feed back.
- Chromium probe: S = W + r (O + C). Use S/r + (z − 1) C.
- Both give the same point W/r + O + z C. The chrome release relay always gives S/r.
- Keep pure point helpers in stageZoom.ts. A frame stores the effective zoom, ratio, freshness
  and scaleEpoch. Never branch on user agent, automation, platform or a test flag.
- On a trusted middle press retain S and C together. While the iframe is stationary compare
  D = ΔS/r with B = ΔC and z B on the axis with greatest absolute client travel. Use the same
  model on both axes. With valid calibration at z = 1 both formulas coincide.
- Select a model from the first displacement only with fresh calibration and evidence. For each candidate prediction P
  (z B for direct, B for corrected), allow error 1/r + 0.01 × |P| CSS px for endpoint rounding
  and ratio error. Select only if exactly one prediction fits. Never lock a model solely because
  the drag reached a distance threshold. Until selection, accumulate from the press with the
  frame stationary. If still ambiguous after 4 CSS px of scaled travel, measure the first applied pan as described below. Never extrapolate a correction from ambiguous samples.
- For the first actual post use z ΔC from the stationary press, once. For a selected model
  save the current converted point and use consecutive differences thereafter. A normal release
  while still pending uses z ΔC once. Ignore a relay delta while pending without a common point,
  always ending the active gesture. Chrome only knows the last frame that posted a pan, so
  an undelivered early release must also be cleared by lost buttons, cancellation or lost capture.
- **Before calibration or when both interpretations fit.** Chromium reported movementX = −40
  for a −10 CSS px move at 25%, then −50 as the frame moved. Relative increments failed
  the probe. Instead post the first scaled client displacement once, retaining the dominant
  axis slope q = ΔS / ΔC from two pointer moves before the frame moves. A hover
  at the exact press position can serve as the first move. Never use a rounded press
  coordinate to estimate q. For a zoom of one, use the screen point
  directly with the best available ratio. At other zooms, compare ΔS / q − ΔC to the known
  first iframe displacement divided by z (direct) or by 1 (corrected), using the same sign
  throughout. While the displacement still looks like zero, hold further posts. A release
  before rendering settles just the remainder. Once the first shift is visible, infer the
  ratio from q divided by the matching factor, clamp, and lock the model for this gesture.
  A short initial sample can affect speed until the next chrome measurement.
- On resolution change invalidate the model even if the estimate is unchanged. Check local
  DPR on each active event to cover delayed chrome messages. On an epoch or local DPR change,
  discard the old anchor and re-base on the next event without posting. After that accumulate
  only from this new anchor. Never change conversion during a gesture without re-basing.
  Release always ends it, including on an epoch change. Keep capture, cancel, lost-button
  and lost-capture behavior. Suppress posts with both absolute deltas below 1e-6.
- Reorder threshold: the frame does not pan as part of arming a reorder. Use the same scaled
  client displacement from press until the existing 4 CSS px threshold. Re-base on epoch change.
  Keep the existing slot, indicator, capture, drop, persistence and click behavior.

### `cd:pan` (frame → chrome), unit fixed

`{ deltaX, deltaY }`, unchanged in shape. The deltas are now chrome CSS px, which
`handleDragPan` / `panStage` already assume. Deltas with both
magnitudes under `1e-6` are not posted.

### Frame edge relay

Chromium kept pointer capture but delivered the first move over the gap to the viewport.
Register the active frame via `cd:pan-capture {active}` on the existing private key port.
The chrome forwards a trusted middle-held mouse move outside that iframe via the same port
as `cd:pan-move {x, y, screenX, screenY, time}`. The local offset uses chrome CSS px.
The frame rejects stale events, handles a crossing before selection from the local offset,
and uses a common screen point for consecutive crossings. Capture ends on release, cancellation,
lost capture or button loss. Only the frame posts deltas. A normal window message cannot
claim capture or inject a crossing.

### `cd:pan-release` (chrome → frame), changed receiver

The shape is unchanged: the chrome still sends its raw `event.screenX/Y`. The frame changes in two
ways:

- It takes the message only when `event.source === host && event.isTrusted`.
- Apply the last delta only with a common reference in the same epoch (a known model
  with compatible scales or a previous crossing). Otherwise end without a jump.

The handoff preview relays raw screen px, and its frames keep ratio 1, as today.

### Screen ratio (chrome, webview lifetime)

- **Source.** Trusted, button-free primary mouse `pointermove`s on the chrome `window`. Samples are at least
  128 chrome px on one axis. Invalid samples are discarded. Two consecutive samples within 2% are
  adopted as their mean.
- **Published value.** `sentRatio`. Publish on adoption after invalidation and on relative change above 0.1%.
- **Persistence.** `sentRatio` is saved in webview UI state (`vscodeApi.setState`, fields
  `screenRatio` and `screenRatioDpr`), so a page switch or a panel reload keeps it. Nothing is written to `.vibeboard/`.
  A missing or invalid saved value (not a finite number in range) seeds 1.
- **dpr change.** On a `devicePixelRatio` change reset both samples and invalidate freshness. Keep the ratio as an estimate.

## Testing

**Motion tests (stageZoom.test.ts and middlePan tests).** Exercise the actual selection and
subsequent deltas for both models above with r in {0.8, 1, 1.25} and z in {0.25, 1, 2}.
Move the pointer, apply the posted pan to O, then hold the pointer fixed and recompute C.
Expect zero residual within 1e-9 and the correct sign and magnitude on both axes for the next
movement. Test small initial movements, reversals, rounded press, release before selection,
no double-counted final move, direct and relayed release, cancellation and repeated zoom changes.
Use the numeric F5 samples below as a standalone regression fixture inline, independent of the
local results.md file. Test slow motion starting below one pixel and crossing the decision bound.

**Re-base test (`stageZoom.test.ts` or a `middlePan` unit test).** A `cd:zoom` that changes the
ratio between two moves of a held pan posts nothing for that move. The first eligible move or normal release includes only motion since the re-base.
Test a subpixel move after re-base, then a move that resolves the model.

**Module-state tests (`stageZoom.test.ts`).** Keep the existing cases, sending `ratio: 1, calibrated: true`. A test
that sends another ratio sends `{ zoom: 1, ratio: 1, calibrated: true }` again at its end.

**Parser test (`frameMessages.test.ts`).**

- `cd:zoom` with a missing, zero, negative, non-finite or extra key is dropped. Reject missing or nonboolean freshness. A valid one parses.
- An untrusted or foreign `cd:zoom` is ignored (existing pattern).
- An untrusted `cd:pan-release` is ignored.

**Measurer test (`screenRatio.test.ts`).**

- No sample under 128 px.
- Two samples within 2% adopt their mean.
- One outlier between agreeing samples does not adopt.
- Two `Δscreen = 0` samples adopt nothing.
- An out-of-range sample is discarded, not clamped.
- Integer-rounded inputs at r = 1.2 (`screenX` rounded) still adopt within 1%.
- `resetRatioAnchor` keeps `ratio` and clears the anchor and `lastSample`.
- Test a change from 0.2 to 0.205, incremental drift and publication at both ratio limits.

**Adversarial cases.**

- At z = 0.9 and 1.2 try slow, rounded starts through 4 CSS px. Check cumulative motion
  before release and repeated still events. Neither case may lock an ambiguous prediction.
- For actual/saved ratio pairs 1.2/1 at z = 0.25 and 1.25/0.5 at z = 0.4, exercise both
  conventions and repeated zoom changes. Feed repeated events at fixed physical coordinates
  after applying each pan. Check there is no amplification, reversal or motion on release.
- Replay the recorded Cursor relative increments (sum −3, −19) at 5/6. Verify real Chromium
  relative increments with a temporary probe at both stage zooms, including cold start, slow
  motion and coalesced release. Never infer platform behavior solely from a synthetic zero.
- For a stationary early relay at z = 0.25, press S = (462,545), C = (40,200), then relay
  (432,395). Expect zero posts and no later held movement. Check the same after a re-base.

**Browser tests.**

- Observe actual `cd:zoom` through the harness. Fresh state at z = 0.5 yields ratio 1,
  calibrated false. Seed a non-1 ratio with matching DPR, check ready, preservation through
  a view write and page remount, and recalibration to 1 in every live frame. Include a
  mismatched-DPR reload and recalibration to the same number. Never weaken motion assertions.
- Step 4: edge crossing at stage zoom 0.25 and 2, plus the emulation attempt.
- Step 5: the 25% move test.
- The existing middle-pan, F-435 / F-436, 13n2 drag, runtime-size and handoff snapshot tests stay
  green.

**Mutation probes.** One or two (AGENTS.md allows 1–3): `screenPoint` ignoring the ratio (the
model test must fail), and maybe the measurer adopting a single sample.

**F5.** Step 6. Only Bombic can run it. Report a line as untested, with the reason, if it is not
run.

## Notes for the AI

- Neither path relies on movementX/Y. Width ratio 1.592 differed from r. Never infer editor zoom solely
  from DPR, since a monitor move also changes it. Record the cold start and stale speed window
  in a ponytail comment. Never select a model from stale calibration.
- Keep existing behavioral assertions. Stop and report if a probe contradicts either model.
- 15e is based on docs/0.5.4-plan. D6 stays no preview. Use “frame” in any UI copy.

## Gate results

**Original gate stopped. The revised approach covers both measured models.** Bombic's F5 capture in local `results.md`
(2026-12-14) disproves the original Step 2 at stage zoom 0.4644721 and DPR 0.8333333. The nine planned
pairs and second display remain untested. This counterexample rules out proceeding as written.

- Chrome Δscreen/Δclient (lines 167–183) was 0.83334 X and 0.83335 Y. Width ratio was 1.59204.
  Plain frame (7–21) was 0.38709 on both axes, matching r × zoom, over 53% below r.
  Coordinates include fractional values.
- At the same timestamp and screen point (6–7), chrome client minus iframe origin minus
  frame client was (−955.44, −162.54) CSS px. Scaling the frame client by stage zoom first
  brought that shared-origin residual to (−0.40, +0.39) px for t5-tall.
- Down to up (22–164), the screen point moved (−3, −19) screen px, about (−3.6, −22.8)
  chrome CSS px. The rendered frame moved (+945.66, +1032.20) CSS px (24–166).
  Release alone moved it (+126.98, +142.80). This shows amplification during movement.
  There is no controlled stationary hold with repeated samples or comparison across editor zooms.
- Cursor here supports screen deltas divided by r, whereas
  the Chromium probe below required scaling the frame client contribution. Dividing by r
  and applying the planned client correction together would retain feedback in Cursor.
  Distinguish the two behaviors before changing the shared pan and drag calculation.


### Adversarial review follow-up

- Chromium probe at 25% stage zoom and ratio 1. The parent pointerover came after the first pan.
  The revised last plain chrome row showed A at (400, 236), with chrome screen minus client
  (22, 109). The first frame row gave (462 − 40, 545 − 200), matching both origins. The release
  contributed (10, 8) and the final box reached (320, 176). Chrome also saw moves with buttons 4
  during capture. Check that these cannot contaminate calibration. This probe cannot establish
  Cursor behavior. The temporary diagnostics were removed before regenerating the handoff snapshot.
- At 25% Chromium stage zoom, r = 1 and O = (400,236), chrome screen offset (22,109),
  the frame reported S = (462,545), C = (40,200). This requires the unscaled-client correction.
- F5 regression data (Sx, Sy, Cx, Cy) at z = 0.4644721088274823, r = 5/6. Press
  (1542,503,1482.056274,580.650024), late move (1539.11,484.02,−52.07,−1115.56), release
  (1539,484,−289.39,−1382.27). The old frame origins moved during this capture. Replay the
  direct conversion on these raw points, and use a separate closed-loop test for selection.


## Test notes

- Automated checks passed. `pnpm verify` ran 1,635 passing tests with 37 skipped.
  `pnpm test:browser` ran 470 passing tests with 286 skipped. Cursor F5 remains untested.
- The recorded physical screen path, replayed with frame client coordinates recomputed after
  each pan, moved the frame (−3.6, −22.8) chrome CSS px both cold and calibrated. The test
  suite keeps the measured endpoints and a short fractional replay.
- Non-1 editor zoom is not emulable in Playwright; Vitest model plus F5 carry it.
  The device scale flag left Δscreen/Δclient at 1. CDP page scale changed the chrome ratio
  to 1.25 but the iframe still reported 1. The browser test checks the actual calibrated
  payload, drag and return to 1. It cannot prove a common non-1 editor ratio.
- The mutation removing screen X normalization failed the F5 test (3 instead of 3.6).
  The updated runtime is 76,699 characters. The snapshot changes repeat the same generated
  runtime in the handoff frames.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":29023,"specSha256":"fdb4993a581a3d8036fcc276bdd9ed50c6f9664cef86c6c6f72fd20b8a09c877","branch":"refs/heads/feature/middle-mouse-pan-from-inside-a-frame","head":"e64d5494ada31622e41e728adc1d239c8bfec86d","baseRef":"refs/heads/main","baseCommit":"106dbac04f785cc422b5b683ea5b2038c6860842","sourceTree":"3239cdb30fde59824ab1ae1c771eef02c032b884","landing":"local-merge","absentOptional":[]} -->

## Findings

### 15e/F-533 [P3] closed - Abandoned reads and repeated refusal logs per restamp

**File:** src/host/panelAssets.ts:11
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `779a2fe`, Sonnet 5.5 high)
**Why it matters:** A read the host gave up on (30 s) keeps running and posts an unmatched `asset:loaded`. Refused and timed-out loads are not cached, so each restamp asks again: one 64 MB blob under 256 names in a hostile repo costs CPU, disk and IPC per restamp, and each refusal logs again. Bounded per stamp by `MAX_FRAME_ASSETS`; both ceilings are named in `ponytail:` comments.
**Suggested fix:** Keep as documented, or abort an abandoned read and dedupe the log per name. Bombic's call.
**Resolution:** 2026-12-11 /fix (Bombic: no audit): a timed-out read is aborted (`readAsset` `signal`, checked before the read and before the base64 encode), and a refused name is logged once per extension host (`loggedRefusals`, cleared at 1024). Tests and probes for both. P3, no re-review.

## Completion notes

- **Independent review not run.** Codex prepared a request for `e64d549` in a scratch worktree. Bombic said at `/complete` (2026-12-14) that no audit is needed for 15e, so no receipt exists.
- **Cursor F5 untested.** No Step 6 line was run in the fixed Cursor build.
- **Non-1 editor zoom** is not emulable in Playwright; the Vitest model and F5 carry it.

## Try it now

Press F5, then in the Extension Development Host:

1. Middle-drag from inside a frame, onto and off other frames. The canvas stays under the pointer and stops on release.
2. Repeat at Cursor zoom +1 and -1, with stage zoom 25% and 200%. Right after a zoom change the speed may be off until the pointer crosses about 300 px of toolbar or empty stage.
3. Middle-drag on the empty stage: unchanged.

Failure looks like sliding, speeding up, or a pan that continues after release.
