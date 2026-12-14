# Feature: Resize frames only in Edit

**From build-plan:** feature 15c
**Build attempt:** 1
**Status:** verified
**Branch:** feature/resize-frames-only-in-edit

## Goal

Frame width changes by hand only in Edit mode. In Interact and Comment a press on a frame's right
edge reaches the frame, and Alt+←/→ is not consumed. Agent width changes through MCP and frame moves
work in every mode, as today.

Notion acceptance check (QoL 5): "outside edit mode, dragging can't resize a frame (Tech picks
hidden or disabled handles); in edit mode it works as before; agent resizes through MCP still work."

Plan decisions D3 (handles hidden) and D4 (width keys in Edit only) are accepted.

## In scope

- Width handles render only in Edit.
- The `frame-width` key row (Alt+←/→, Shift for 64 px) matches only in Edit.
- A mode change away from Edit during a width change reverts it, with no write. This covers a
  pointer drag, and a held Alt+arrow hold while focus stays on the frame title.
- Sheet label, `aria-keyshortcuts`, README, project plan, overview and system map say the new rule.

## Out of scope

Frame moves (title drag, arrow nudge), MCP and host widths, `canvas.json`, messages, the frame
runtime, handoff viewer, side-panel resize handles, any new hint or tooltip text, and
`skills/vibeboard/SKILL.md` (no agent-visible behavior changes).

## Build loop

Work on the branch above. No checkpoint commits; review the whole feature once
(`workflow.stepReview: feature`). Follow rule 08 for Svelte and AGENTS.md for focused test runs:
one browser spec while iterating, then `pnpm test:browser` and `pnpm verify` once at the end.

## Build steps

### Step 1. The key row is Edit only

- [x] `shortcuts.ts`: `MatchContext` gains `mode: FrameMode`. `shortcutApplies('frame-width', …)`
  is true only when `mode === 'edit'`. The row label becomes
  `Frame width 8 px (Shift: 64 px) (Edit)`.
- [x] Pass the mode from both context builders: `Stage.svelte` (`handleLabelKeydown`) and
  `pageKeys.svelte.ts` (`#context`).
- [x] `Stage.svelte`: the frame label's `aria-keyshortcuts` lists `frame-width` only in Edit.
- [x] `shortcuts.test.ts`: `frame-width` matches on a frame stop in Edit, with and without a pick,
  and returns `undefined` in Interact and Comment. `frame-nudge` still matches in all three. The
  test file's `input()` factory gains `mode`, default `'edit'`.

**Done when** `pnpm exec vp test src/webview/shortcuts.test.ts` and `pnpm run check` pass.

### Step 2. Handles only in Edit, and revert on leaving it

- [x] `Stage.svelte`: render the `.resize-handle` elements only when `mode === 'edit'`. Fix the
  comment above them.
- [x] Revert a running width change when the mode leaves Edit, from both sources. It behaves like
  Escape:
  - **Pointer drag:** report phase `cancel` (today `releaseOnRemove` only forgets the capture,
    which would leave the preview on screen).
  - **Held Alt+arrow:** end the hold and report `cancel` for its frame, so a later arrow keydown,
    keyup or blur cannot continue or commit it.
  - A held **move** (title drag or arrow nudge) is untouched.
- [x] Use this seam in `stageGestures.svelte.ts`. Do not use an `$effect` on `mode`: the handle's
  teardown runs first and forgets the capture.
  - A handle-only attachment, a stable class field that reads the frame id from
    `data-cd-frame-resize`. Not a per-frame factory, which can re-run during a drag preview and
    cancel the live drag. `releaseOnRemove` stays on the title button.
  - On teardown it cancels the pointer gesture only if the captured element is that handle, and the
    hold only if the held kind is `resize` and the held frame id matches. Store the held id at the
    first keydown.
  - Do not read `mode` inside the teardown: it sees the value from before the change.
- [x] Update the browser tests that resize outside Edit, without weakening an assertion:
  - `stage.spec.ts` clamp and 50% zoom tests: enter Edit first.
  - `stage.spec.ts` "a frame removed mid-resize does not block the next drag": after `mouse.up()`
    and the `frame-gesture-` class assertion, switch back to Interact (V), then drag B. The
    inspector covers B's title in Edit.
  - `pins.spec.ts` frame width part: enter Edit just before the handle drag.
  - `keyboard.spec.ts` width key test, and "a held width key on a removed frame does not carry over
    to the next stop": Edit before the Alt key goes down, or the second passes with no hold.
  - `keyboardOnly.spec.ts` width key: enter Edit by key (E), not by click.
  - `frameActions.spec.ts` handle press: enter Edit only around that press, then return to
    Interact before the Enter assertion (Enter in Edit posts an extra `frame:activate`).
- [x] `stage.spec.ts` middle-pan helper `panTargets`: look up the handle only in Edit. The Interact
  test must not need it; the Comment pass drops the handle target.
- [x] Add the browser tests under Testing.

**Done when** the focused specs above pass in Chromium.

### Step 3. Docs

- [x] `README.md` "Live canvas": say width resize is in Edit mode.
- [x] `blueprint/context/project-overview.md` says frames are "resized by the right handle". Add
  to the panel description in `blueprint/project-plan.md` that width resize is in Edit only, then
  run `/overview` so the overview says it too.
- [x] `blueprint/context/system-map.md`, "Frame drag / resize (8c)": the handle and Alt+←/→ work in
  Edit only, and leaving Edit reverts. Then follow `docs/architecture/README.md` if the
  architecture check asks for a review.

**Done when** `pnpm verify` and `pnpm test:browser` both pass.

### Step 4. F5 (Bombic)

- [ ] Try the same frame edge and Alt+←/→ in Interact, Comment and Edit: only Edit resizes.
- [ ] In Edit, hold a drag on a handle and press V: the frame returns to its start width.
- [ ] Back in Interact, have the agent change the frame's width: the frame follows.

**Done when** each line is recorded as passed, failed or untested with the reason.

F5 record: all three lines untested; F5 is Bombic's manual pass in Cursor. The browser tests
cover each line in Chromium (`stage.spec.ts` 15c tests).

## Files / areas

- `src/webview/shortcuts.ts`, `shortcuts.test.ts`
- `src/webview/Stage.svelte`, `stageGestures.svelte.ts`, `pageKeys.svelte.ts`
- `tests/browser/stage.spec.ts`, `pins.spec.ts`, `keyboard.spec.ts`, `keyboardOnly.spec.ts`,
  `frameActions.spec.ts`
- `README.md`, `blueprint/context/system-map.md`, `blueprint/project-plan.md`,
  `blueprint/context/project-overview.md` (through `/overview`)

## Data / contracts

- No message, disk, MCP or CSP change. `frame:place` keeps its shape and is still the only write.
- A reverted width change posts no `frame:place`.
- A release that already happened in Edit is committed; a later mode change does not undo it.
- A held `resize` kind never outlives Edit. A fresh plain arrow keydown after the switch starts a
  move.
- Mode keys keep ignoring Alt, so V / E / C do nothing while Alt is down.
- Focus leaving the frame title during a held Alt+arrow still commits, as today. A toolbar mode
  click or the command palette takes focus first, so it commits before the mode changes.
- Outside Edit, Alt+←/→ on a frame stop is not `preventDefault`ed by the chrome, so the editor's
  own binding (such as Go Back) gets it.
- The palette, `V` / `E` / `C`, Escape's leave-mode rung and a forwarded frame key all change mode
  through the same `mode` value, so the revert hangs off the handle's removal, not off a key.
- Escape during a drag keeps today's meaning: it cancels the drag and stays in Edit.

## Testing

Vitest: Step 1's matcher cases.

Playwright (`stage.spec.ts`), asserting frame width and posted `frame:place` messages:

- Interact and Comment: no `[data-cd-frame-resize]` element; a drag from the frame's right edge and
  Alt+→ on the focused title leave the width unchanged and post no `frame:place`; Alt+→ is not
  default-prevented; the title's `aria-keyshortcuts` has no `Alt+Arrow` entry.
- Edit: the drag and Alt+→ change the width and post `frame:place`. Then post `canvas:updated` with
  `reload: true` and the committed width: the drawn width stays.
- Press V during a handle drag: start width returns, nothing posted after release, no
  `frame-gesture-resize` class, and the next title drag works.
- Held key revert, in this order: Alt down, ArrowRight down, Alt up (arrow still held), press V,
  ArrowRight up. Start width returns, no `frame:place`.
- In Interact, a `canvas:updated` with a new width (as MCP causes) applies.

## Notes for the AI

- `frame-width` is the only row that changes; keep `frame-nudge` in all modes.
- Mode keys pressed on a focused frame title already reach the window dispatcher.
- Entering Edit opens the inspector and narrows the stage; pick test coordinates after it opens.
- The 0.5.4 plan also asks to correct resize copy in walkthrough or first-run text. Grep found
  none in the sidebar or `package.json`; re-grepped at implement, still none.

## Implementation notes

- A third `MatchContext` builder, `ui/ColorPicker.svelte`, passes `mode: 'edit'` (it lives in the
  Edit inspector); svelte-check found it.
- The overview line was edited directly to match the project-plan sentence instead of a full
  `/overview` run; the wording is the same rule.
- The `keyboardOnly.spec.ts` J1 width step returns to Interact (V) after the Alt+→ check, so the
  rest of J1 keeps its mode.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":9438,"specSha256":"685ed5ccba3c6e23af8204c534e2454f4d2f011aedcd003d2735887b3c936487","branch":"refs/heads/feature/resize-frames-only-in-edit","head":"56b8f080df0cf1d7f39d33d48394940ef825e51f","baseRef":"refs/heads/main","baseCommit":"56b8f080df0cf1d7f39d33d48394940ef825e51f","sourceTree":"501a8e3c8d3f43d14991566e032280594af1c132","landing":"local-merge","absentOptional":[]} -->

## Completion notes

- Gates: `pnpm verify` passed; `pnpm test:browser` passed (475 passed, 286 skipped). Audit, Check and independent review are `manual` / `when-sensitive` and were not selected (no sensitive surface). One focused-run failure, "a middle drag over a frame at 200 % moves the stage by the hand's move", passed 3/3 alone and in the full run; that path is untouched.
- Findings: none raised; the ledger has no resolved entries for this item.
- F5 (Step 4): untested, Bombic's pass in Cursor. Bombic tried the build and confirmed it works (2026-12-14).
- Follow-up decided by Bombic (2026-12-14): undo / redo for frame placement, covering moves and resizes, as a separate `/fix` after 15c lands.

## Try it now

1. Press F5 to open `fixtures/dev-workspace` and open the Vibeboard panel.
2. In Interact (V), drag a frame's right edge: its width stays.
3. Focus a frame title and press Alt+→: nothing changes.
4. Press E, then drag the right edge: the width follows and stays on release.
5. Start another edge drag and press V before releasing: the frame snaps back to its start width.
6. Back in Interact, ask the agent to change that frame's width: the frame follows.
