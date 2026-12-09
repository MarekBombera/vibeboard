# Feature: Keyboard-only audit

**From build-plan:** feature 13o
**Build attempt:** 1
**Status:** verified
**Branch:** feature/keyboard-only-audit

## Goal

Prove that every panel and sidebar flow in 0.5.2 can be done with the keyboard alone, and fix the gaps the proof finds. LT-7 part 2. This is an audit of 13g's keyboard model (D7): it adds what is missing. It does not redesign keys or pick new ones without Bombic.

Source: `blueprint/reference/0.5.2-quality-of-life-plan.md` 13o and D7, D22-D24; the 13g1 and 13g2 archives (`blueprint/history/features/13g1-keyboard-model-in-the-panel.md`, `13g2-go-to-and-palette-commands.md`).

## In scope

- One new browser test file, `tests/browser/keyboardOnly.spec.ts`. It holds one journey per surface. Every user input in it goes through `page.keyboard.*`; a guard test enforces that (step 1).
- Surfaces (from the plan's 13o line): the stage and frames, the toolbar, Edit and the inspector, comments (popover, pins, thread, panel), the Pages menu, the sidebar, and every control 0.5.2 added (frame rename and delete with the Undo toast, the element delete toast, Move earlier / Move later, the agent work chip, the first-run buttons, the Reload from disk action, the side panel handles and close buttons, the shortcut sheet).
- Fixing each gap the journeys find, in the module that owns the control.
- A keyboard path for **Copy frame reference** (13f2). Today it exists only in the frame title's right-click menu (`webview/context` in `package.json`), and macOS has no key that opens a webview context menu. Q1 below: approving this spec answers Q1 as option (a), which step 3 builds.
- The F5 checks a browser test cannot make (native menus, QuickPicks, the palette, the Pages tree, the walkthrough), as a written checklist.

## Out of scope

- New or changed key-table rows. A gap that needs one goes to Bombic as a question (step 2).
- Pointer behavior, visuals, and copy changes a gap does not need.
- The design inside a frame in Interact (it owns its keyboard, D22c), beyond J8's enter-and-leave check.
- A screen-reader pass (no VoiceOver or NVDA run).
- Re-testing key-table rows, names, titles or `aria-keyshortcuts`: `tests/browser/keyboard.spec.ts` already proves every row from the stop and from a frame, and that every mapped control carries the table's `title` and `aria-keyshortcuts` (13g1). Journeys press table keys only as navigation; what they assert is focus, the posted message or the visible result.
- Any MCP tool, Agent skill or disk schema change.

## Build loop

`workflow.stepReview` is `feature`: build all steps, then one review. `workflow.checkpointCommits` is `disabled`. Per step: iterate on one journey (`vp build -c vite.webview.config.ts`, or `vite.sidebar.config.ts` for J7, then `playwright test -c tests/browser keyboardOnly.spec.ts --grep "<journey>"`). Run the full `pnpm test:browser` once at the end; `/complete` needs that run green (Verify does not run browser tests). Then `pnpm verify`.

## Build steps

1. [x] **Journeys and the no-pointer guard.** Write `tests/browser/keyboardOnly.spec.ts`:
   - **Allowed harness imports** (anything else from `./harness` is a guard failure): `openHarness`, `postToChrome`, `requestsOf`, `lastRequest`, `posted`, `isMessageOfType`, `canvasUpdated`, `editFrame`, `readPickingFixture`, `readEditFixture`, `frameOf`, `untilHeightReported`, `nextAnimationFrame`, `boxOf`, `frameBox`, `stageBox`, `stopLabel`, `inspector`, `pinOf`, `pageButton`, `pagesMenu`, `pageRow`, `thread`, `threadButton`, `popover`, `commentButton`, `editButton`, `openSidebarHarness`, `postSidebarState`, `FULL_SIDEBAR_STATE`, `sidebarButton`, `sidebarCard`, `sidebarSkillsCard`. Forbidden by name: `enterEditMode`, `openThread`, `clickChrome`, `clickAt` (they click).
   - **Guard test** titled `no pointer or direct-focus call outside the guard`. It reads the file's own source, cuts out the text between the lines `// guard:start` and `// guard:end` (the guard's own pattern list sits between them), and fails when the rest matches any of: `.click(`, `.dblclick(`, `.hover(`, `.focus(`, `.tap(`, `.press(`, `.fill(`, `.type(`, `.pressSequentially(`, `.selectOption(`, `.check(`, `.uncheck(`, `.dragTo(`, `.setInputFiles(`, `.scrollIntoViewIfNeeded(`, `page.mouse`, `page.touchscreen`, `dispatchEvent(`, or an import from `./harness` outside the allowed list. `page.keyboard.press(` is allowed: the check matches `.press(` only when not preceded by `keyboard`. Host answers through `postToChrome` / `postSidebarState` are allowed (they play the host).
   - **Two local helpers**, in this file only (no other spec uses them):
     - `tabUntil(page, target, { shift = false, max = 40 })` presses Tab (or Shift+Tab) until `target` is focused. It throws when focus lands on `body` or after `max` presses.
     - `expectFocusNotBody(page)`: a retrying `expect.poll` that `document.activeElement !== document.body` (no sleeps, rule 09).
   - **Journeys J1-J8** (below), one `test(...)` each. Each starts with focus on `body` and first uses `tabUntil` to reach its first control. `expectFocusNotBody` runs after each focus-moving step from then on. Exceptions: steps the spec names as ending focus elsewhere (J8 inside the frame, J7 in the sidebar page).
   - Press strings: use the strings `keyboard.spec.ts` already uses for the same keys (for example `Shift+Digit1`, `Shift+Slash`, `Shift+KeyC`).
   - Run them. Record every failing step in the **Gap log** (Notes), with the cause found in code and the owning module.
   - Done when: the guard passes; J1-J8 have run; each failure is a Gap log row with cause and module.

2. [x] **Fix the gaps.** For each Gap log row, fix it in the owning module (Stage, Toolbar, Inspector, CommentsPanel, CommentCard, PagesMenu, FirstRun, sidebar, the toast wiring in `DesignPage.svelte`). Before changing a shared component (`ui/Toast.svelte`, `ui/Button`, `ui/Field.svelte`, `ui/PanelHeader.svelte`), grep every caller of it and fix it there once.
   - **A gap that needs a new or changed key is not fixed here.** Add it as Q2, Q3, … under Open questions. Set the activity to `blocked`, with resume `/implement`, and ask Bombic. The item does not go to review or `/complete` while a Question row is open. No `test.fail` and no skip.
   - Done when: J1-J8 pass, the touched modules' existing browser specs pass, and each Gap log row says Fixed, with its file.

3. [x] **Copy frame reference from the keyboard (Q1 option a; builds on 13f2).**
   - In `package.json` `menus.commandPalette`, change the `when` for `vibeboard.copyFrameReference` from `"false"` to `"activeWebviewPanelId == 'vibeboard.artboard'"`.
   - In `copyFrameReference` (`src/commands/frameTitleMenu.ts`), handle a missing context as described in Data / contracts. The title menu path keeps its behavior; only its success copy names the frame.
   - Vitest, in `src/commands/frameTitleMenu.test.ts`. Extend its `copy()` helper: it already writes a real temp workspace, so each case writes the manifest it needs. No new ports.
     - (1) `undefined` context with a user-set active frame copies that frame's reference, and the info message names its label.
     - (2) `undefined` with an agent-set active frame: info only, nothing copied.
     - (3) `undefined` with no active frame: info only.
     - (4) `undefined` whose active id is not in the page's frames: info only.
     - (5) `undefined` with no open page (`openPageId` null): info only.
     - (6) `null` and `{}` stay on the existing `InvalidArgsError` path.
     - (7) A menu context still copies its own frame, even when another frame is active.
   - Done when: those seven cases pass.

4. [x] **Record.**
   - In the README's palette paragraph (the line listing Fit All … Keyboard Shortcuts), add **Copy Frame Reference**, which copies the frame last selected.
   - Add one "Built (13o)" line to `blueprint/reference/0.5.2-quality-of-life-plan.md` 13o, with the Gap log summary and Q1.
   - The system map and the Notion 0.5.2 page are updated at `/complete` (rule 00).
   - Done when: both lines are written and `pnpm verify` is green.
5. [x] **Audit repairs (F-497..F-500).** J4 proves the pan by the pin's move; the guard's markers are line-anchored and its bypasses closed; J1, J3 and J8 assert the payloads and in-design focus; the system map names the palette path. Done when: journeys pass, three guard probes fail it, Verify and the browser suite are green.

## Journeys

Each journey opens the harness with a two-frame canvas (`editFrame` fixtures), unless it names something else. Each starts from focus on `body`, then uses only keys.

- **J1 Stage and frames.**
  - `tabUntil` the stop (first frame's label).
  - `N` moves the stop to the second frame's label; `Shift+N` moves it back. Assert focus.
  - `Shift+1`, `+`, `-`, `Shift+0` change the zoom readout in the toolbar.
  - An arrow posts the frame move. `Alt+→` posts the width change.
  - `F2` opens rename; type; Enter posts `frame:rename`.
  - `Delete` posts `frame:delete`. After the host's deleted answer (as `frameActions.spec.ts` sends it), `tabUntil` reaches "Undo delete of …" past any pins, within the toast's 10 s window. Enter posts `frame:restore`.
  - `?` opens the sheet. Escape closes it, and focus is back on the stop.
- **J2 Toolbar.**
  - From the stop, `tabUntil` with `shift` reaches Interact, Edit, Comment, the zoom select, Fit all and the Comments toggle.
  - Space or Enter on a mode button changes the mode.
  - Enter on Fit all fits.
  - Enter on the Comments toggle opens the panel.
  - The zoom select only has to be reachable. Changing its value with arrows is native-control behavior and an F5 row, because macOS Chromium opens the popup.
- **J3 Edit and inspector.**
  - `tabUntil` the stop. `E`, then Enter on the stop picks the first element.
  - `→` / `←` siblings, `↓` child and `↑` parent change the pick.
  - `tabUntil` with `shift` reaches the inspector Text field. Type; Enter posts one `artboard:edit`. Escape returns focus to the stage with the pick kept.
  - `Alt+↓` posts a move (`artboard:edit` `field: 'move'`).
  - `tabUntil` with `shift` reaches Move later; Enter posts a move, and focus stays on the button.
  - Back on the stop, `Backspace` posts the delete (`artboard:edit` `field: 'delete'`). After the host answer (as `deleteElement.spec.ts` sends it), `tabUntil` reaches "Undo delete", and Enter posts the undo step.
  - Cmd/Ctrl+Z from the stop posts an undo step.
  - Escape, Escape ends in Interact, with focus on the stop.
- **J4 Comments.**
  - `tabUntil` the stop. `C`, then Enter on the stop opens the popover with focus in the box. Type; Enter posts `comment:create`.
  - After the host's comments answer, `tabUntil` the pin; Enter opens the thread. `tabUntil` Reply, type, and Enter posts the reply. Escape, Escape closes it, with focus on the pin.
  - `Shift+C` opens the panel. `tabUntil` reaches the card's Show on canvas (Enter pans), Resolve (posts the set-status), Copy for Agent (posts the copy) and the header's Copy open. `Shift+C` closes it, with focus on the stop.
  - With a `PICK_OUTDATED` answer to a new draft, `tabUntil` from the box reaches Reload from disk, and Enter posts `panel:reload`.
- **J5 Pages menu.** Written new here. `pagesMenu.spec.ts` "the whole flow works from the keyboard" stays and does not cover rename or create.
  - `tabUntil` the page button. Enter opens the menu.
  - `tabUntil` another page; Enter posts `page:open`.
  - Reopen the menu. `tabUntil` Rename; type; Enter posts the rename. `tabUntil` New blank page; Enter posts `page:create`.
  - Escape closes the menu, with focus on the page button.
- **J6 Panel extras.**
  - Agent chip: after an agent write (host message as in `agentWork.spec.ts`), `tabUntil` reaches Show and Dismiss. Enter on Show puts that frame's label inside `stageBox`.
  - Side panels: `tabUntil` reaches the comments resize handle; an arrow changes the panel's width (`boxOf`). Then `tabUntil` the close button; Enter closes the panel, and focus goes to the stage.
  - First run (an empty canvas, as `firstRun.spec.ts`): `tabUntil` reaches "Connect an agent", Copy prompt and "Take the tour". Enter on each posts its `start:action`.
- **J7 Sidebar.** `openSidebarHarness` with `FULL_SIDEBAR_STATE`. `tabUntil` reaches each control below, and Enter on each posts its message (names as `sidebar.spec.ts` asserts them):
  - Open Vibeboard
  - Open in new window
  - Get started
  - an agent's Connect
  - Copy rule
  - Copy MCP setup
  - a Design skill's Install
- **J8 Interact frame.** One frame with `readPickingFixture()`.
  - In Interact, `tabUntil` the stop. Enter moves focus into the design; assert the frame's own `document.activeElement` (via `frameOf`) is in the design.
  - Tab moves between `#link` and `#change-button` inside the design.
  - Escape returns focus to the stop.

## Files / areas

- New: `tests/browser/keyboardOnly.spec.ts`.
- Gap fixes only:
  - `src/webview/DesignPage.svelte`, `Stage.svelte`, `Toolbar.svelte`, `Inspector.svelte`, `CommentsPanel.svelte`, `CommentCard.svelte`, `PagesMenu.svelte`, `FirstRun.svelte`
  - `src/webview/ui/*`, `src/webview/sidebar/*`
- Step 3: `package.json` (`menus.commandPalette`), `src/commands/frameTitleMenu.ts`, `src/commands/frameTitleMenu.test.ts`.
- Step 4: `README.md` (palette paragraph), `blueprint/reference/0.5.2-quality-of-life-plan.md`.

## Data / contracts

- No new webview message, MCP tool or disk schema.
- **Copy frame reference with no menu context (step 3).** "No context" means exactly `context === undefined`. A palette run passes no argument. `null`, `{}` or any other malformed value stays on the existing `InvalidArgsError` path.
- Order of checks:
  1. Trust and workspace, as today.
  2. When `context === undefined`:
     - Read `listPages({ workspaceRoot }).openPageId`. That is the read-only source Go to and the sidebar use; there is no panel check, because the palette `when` already requires the panel to be active.
     - Read that page's `listArtboards` (built: `readCanvasView` carries no `activeSetBy`; `listArtboards` is the lock-free read that does, with the same resolved frames).
     - Copy only when `activeSetBy === 'user'` and `activeArtboardId` is one of its `frames`.
     - Otherwise, whether there is no open page, no active frame, an agent-set frame or a missing frame: `notify.info("Select a frame first: press Enter on its title, then run Copy Frame Reference again.")`. Nothing is copied or logged.
  3. Copy as the menu path does: the same text, `frame "<label>" (id <id>, page "<page title>")`. The active artboard never changes.
- Success copy, for both paths: `Copied reference to frame "<label>".` (was `Copied frame reference.`). The palette path copies the frame last selected (Enter or a click on its title, or a pick), not the stop that `N` moved to. Naming the label lets the user notice.

## Testing

- `tests/browser/keyboardOnly.spec.ts`: the guard plus J1-J8, run with `pnpm test:browser` (local only, not Verify). If J1 or J3 flakes under `--repeat-each=3` because the toast window runs out while Tab walks past pins, tag it `@serial`.
- `src/commands/frameTitleMenu.test.ts`: the seven cases in step 3 (Vitest, in Verify).
- Existing specs stay green: `keyboard.spec.ts`, `frameActions.spec.ts`, `deleteElement.spec.ts`, `moveElement.spec.ts`, `commentPopover.spec.ts`, `commentsPanel.spec.ts`, `pagesMenu.spec.ts`, `sidePanels.spec.ts`, `agentWork.spec.ts`, `firstRun.spec.ts`, `sidebar.spec.ts`.
- One mutation probe: put `tabindex="-1"` on the frame toast's Undo and confirm J1 fails.

### F5 checklist (Cursor, by hand; no test claims these)

1. `Cmd/Ctrl+Shift+O` opens Go to; arrows and Enter open a frame on another page.
2. In the Command Palette, each of these runs with the keyboard alone: Fit All, the three modes, Toggle Comments Panel, Copy Open Comments for Agent, Keyboard Shortcuts, Reload from Disk, and Copy Frame Reference. Copy Frame Reference names the frame after Enter on its title.
3. On Windows or Linux, Shift+F10 on a focused frame title opens the title menu. If it does not, record it as a known limit in the plan's Built line; the palette covers it.
4. The zoom select changes zoom from the keyboard.
5. The sidebar's Pages tree: arrows and Enter open a page.
6. `Vibeboard: Design skills`: arrows and Enter type the install command into a terminal without running it.
7. The sidebar's Get started opens the walkthrough, and its steps work from the keyboard.
8. Moving focus from the editor into the panel with the keyboard (`View: Focus Active Editor Group`) lands in the panel, and Tab reaches the stop.

## Notes for the AI

- The audit only proves and fixes. If a fix seems to need a key, stop and ask.
- Press keys as the key table (`src/webview/shortcuts.ts`) defines them, with `keyboard.spec.ts`'s press strings.
- Known from inspection, to confirm in J1 and J3:
  - `DesignPage.svelte` says Tab goes stop, pins, then the Undo toast, then Show and Dismiss.
  - `frameActions.spec.ts` reaches the toast with `.focus()`, so the Tab path is unproven.
- The stage resize handles are `aria-hidden` and pointer-only by design: width is `Alt+←/→`. That is not a gap.
- A gap is one of these:
  - a control a keyboard user cannot reach;
  - a control they can reach but not run;
  - a step that leaves focus on `body`.
- Rule 03: fix a shared component once. No journey abstraction beyond `tabUntil` and `expectFocusNotBody`.

### Gap log

Step 1 ran J1-J8: no gap. No control a keyboard user cannot reach or run, and no journey step leaves focus on `body`. Step 2 had nothing to fix.

| # | Journey step | Cause | Module | Status |
| - | ------------ | ----- | ------ | ------ |
| - | none | - | - | - |

First-run failures, all test-side (fixed in the spec file, not product):

- J1: `Alt+→` right after an arrow nudge posted nothing until the host echoed the nudge (`canvas:updated`), as the watcher does. The journey now sends the echo.
- J3: a `ui:error` answer to the text edit dropped the pick (by design). The journey answers each edit with the real edit core, as `deleteElement.spec.ts` does. The frame labels sit after the frames in Tab order, so the stop is reached forward from inside a frame.
- J4: the reply, Resolve and Copy for Agent stay pending until answered (one request at a time); the panel sits before the stage, so Show on canvas is reached with Shift+Tab.
- J5: page rows are one roving stop (13g1): arrows move between rows, Tab walks a row's controls. The journey uses `ArrowDown` for "another page".
- J6: the comments handle sits before the stage: reached with Shift+Tab.

### Built decisions

- Guard allow-list adds read-only harness readers the list missed: `sidebarActions` (J7 needs the sidebar posts), `zoomSelect`, `zoomReadout`, `panel`, `panelButton`. None clicks.
- The guard exempts `page.keyboard.type(` as it does `page.keyboard.press(`: it presses a key per character.
- J3 is tagged `@serial` and `test.slow()`: it flaked once in 30 runs under `--repeat-each=3` in the parallel project. In the serial project it then hung 3 of 4 runs: a key pressed while the focused, out-of-process frame was reloading after a host answer never returned. The journey now waits for each reload, as `deleteElement.spec.ts` does (6 of 6 serial runs pass). A test race, not a product gap.
- J6's first-run part is its own test (`J6 first run buttons`): it needs an empty canvas.
- Mutation probe: `tabindex={-1}` on `Toast.svelte`'s action button fails J1 at "Undo delete of …" (reverted).

## Open questions

- **Q1. Copy frame reference on macOS. Answered by approving this spec as (a).** The options were:
  - (a) Show it in the Command Palette while the panel is active. It copies the open page's user-set active frame and names it (step 3), with no new key.
  - (b) Leave it right-click only on macOS, with LT-7 left open for it.
  - (c) A new key-table row, which needs a key choice from Bombic (D7).


<!-- blueprint:completion {"schemaVersion":2,"specBytes":19987,"specSha256":"9ec74b0715456d42c0dfd511a57584370bf7262b638885f9746f6597d0363ff7","branch":"refs/heads/feature/keyboard-only-audit","head":"f118673e294d7716d05754032aee25923cdd0aa6","baseRef":"refs/heads/main","baseCommit":"f118673e294d7716d05754032aee25923cdd0aa6","sourceTree":"4b290dedab45919d35889520a6a36ea58ddb8975","landing":"local-merge","absentOptional":[]} -->

## Findings

### 13o/F-497 [P2] closed - J4 "Show on canvas" assertion passes without the Enter press

**File:** tests/browser/keyboardOnly.spec.ts:519-527
**Found:** 2026-12-09 by /audit (scope: current; lens: all; feature 13o)
**Why it matters:** the spec's J4 says Enter on the card's Show on canvas pans. The journey presses it, then asserts the pin lies inside `stageBox`. A probe printed the pin box before the press: `x 24, y 105` inside a stage of `x 0, y 36, 960 x 764`, so the assertion already holds before Enter and would pass if Show on canvas did nothing (a keyboard user could reach it but the test would not notice it cannot run it). The same journey's J6 chip check is sound (its frame starts at x 6000, off the stage).
**Suggested fix:** assert the effect: record the pin box before Enter and expect it to change (after the press the probe showed `x 180, y 371`), or put the commented frame off the stage (as J6 does) so "inside the stage" can only come from the pan.
**Resolution:** fixed 2026-12-09 - J4 records the pin box before Enter on Show on canvas and polls until it changes, then checks it lies inside the stage. Journeys pass. Closed by /audit 2026-12-09 (re-review): the spec now records the pin box before Enter and polls until it changes, then checks it lies inside the stage; J4 passes on this tree.

### 13o/F-498 [P3] closed - Guard test: the `// guard:end` marker is dead and several bypasses and gaps remain

**File:** tests/browser/keyboardOnly.spec.ts:117-129 (the cut), 93-113 (`FORBIDDEN`)
**Found:** 2026-12-09 by /audit (scope: current; lens: tests; feature 13o)
**Why it matters:**
- `source.indexOf('// guard:end')` (line 118) finds the string literal on line 118, not the comment on line 130. The excluded text is lines 50-117; lines 118-129 (the test's own body) are scanned and the real `// guard:end` at line 130 is unused. It passes today only because those lines hold no forbidden text. A reader or editor trusting the markers gets the wrong region.
- The import check matches only `import { ... } from './harness'` in single quotes. `import * as h from './harness'`, a double-quoted path, `./harness.ts`, `../browser/harness` or a re-export through another module all skip the allow-list (checked with a script).
- `(?<!keyboard)` accepts any identifier ending in `keyboard` before `.press(` / `.type(` (for example `const myKeyboard = locator` ... `myKeyboard.press(`), not only `page.keyboard`.
- Pointer-style calls missing from the list (also from the spec): `.dragAndDrop(`, `.setChecked(`, `.selectText(`, bracket access `['click']`.
**Suggested fix:** find the markers line-anchored (`indexOf('\n// guard:end')`, same for start), or build the marker strings by concatenation. Use `(?<!page\.keyboard)`. Reject any `from ['"]` that is not `./harness` single-quoted list, or any `./harness` import not matching the brace form. Add `dragAndDrop`, `setChecked`, `selectText` to the list. None of these is reachable by the current file; the guard is a tripwire for later edits.
**Resolution:** fixed 2026-12-09 - markers found line-anchored (`/^\/\/ guard:end$/m`), so a quoted marker never matches; `(?<!page\.keyboard)` for press and type; `.selectText(`, `.setChecked(`, `.dragAndDrop(`, bracket access and `import(` of the harness are forbidden; every `from '...harness...'` must be the single-quoted brace import the allow-list reads. Probes in a deleted copy: a locator `.click(`, `import * as h from './harness'` and `myKeyboard.press(` each fail the guard. Closed by /audit 2026-12-09 (re-review): markers are line-anchored and sit outside the guarded text, so the cut is lines 50 to the real `// guard:end`; probes in a scratch copy (deleted): a locator `.press(` plus a bracket `['click']`, and `import * as h from './harness'`, each fail the guard; the real file passes.

### 13o/F-499 [P3] closed - Three journey steps assert less than the spec's J1, J3 and J8 name

**File:** tests/browser/keyboardOnly.spec.ts:220-221 (J1 arrow), 454-455 (J3 Cmd/Ctrl+Z), 727-729 (J8 Enter)
**Found:** 2026-12-09 by /audit (scope: current; lens: tests; feature 13o)
**Why it matters:** not in the Built decisions or Gap log.
- J1: "An arrow posts the frame move" only counts `frame:place` (1); the payload (the frame moved right) is never read.
- J3: "Cmd/Ctrl+Z from the stop posts an undo step" only counts `artboard:history` (2); the second request's `step: 'undo'` and `frameId` are not checked (the first is).
- J8: the spec says after Enter "assert the frame's own `document.activeElement` is in the design". The journey asserts only that the parent's active element is the IFRAME, then Tabs into `#link`; whether Enter itself put focus inside the design is not checked.
Each would pass for a wrong key target. Low risk: `keyboard.spec.ts` proves the table rows.
**Suggested fix:** J1: `expect((await requestsOf(page, 'frame:place'))[0]).toMatchObject({ id: 'a', x: 8 })` (or the real step). J3: `toMatchObject({ frameId: 'a', step: 'undo' })` on index 1. J8: after Enter, `expect.poll` that `design.evaluate(() => document.hasFocus())` or that the design's `activeElement` is not null/non-body, or reword the spec.
**Resolution:** fixed 2026-12-09 - J1 checks the nudge payload (`id: 'a', x: 8, width: 600`); J3 checks the second history request (`frameId: 'a', step: 'undo'`); J8 polls the design's own `document.hasFocus()` after Enter. Closed by /audit 2026-12-09 (re-review): J1 asserts the nudge payload, J3 the second history request (`frameId: 'a'`, `step: 'undo'`), J8 polls the design's `document.hasFocus()` after Enter; J1, J4 and J8 pass.

### 13o/F-500 [P3] closed - System map still describes Copy Frame Reference as title-menu only and panel-free

**File:** blueprint/context/system-map.md:56, 86, 1358-1364
**Found:** 2026-12-09 by /audit (scope: current; lens: quality; feature 13o)
**Why it matters:** these lines say Copy Frame Reference lives only in the title's `webview/context` menu, "works with no panel", and reads `resolveRequestedPage, readCanvasView, listPages`. 13o adds a palette entry (`commandPalette` `when` requires the panel), a context-less path (`listPages` then `listArtboards`, user-set active frame, else the "Select a frame first" info) and the new success copy. The spec defers the map and the Notion 0.5.2 page to `/complete` (rule 00), so this is a reminder, not a defect in the diff. The architecture gate does not fire because the watched Runtime map section is unchanged.
**Suggested fix:** at `/complete`, update the Cmds node (line 56), the Cmds -> Disk edge (line 86) and the Title menu paragraph (lines 1358-1364), then run `pnpm architecture:reviewed` if a watched section changed.
**Resolution:** fixed 2026-12-09 - system map: the Cmds node and the Cmds -> Disk edge name the palette path; the Title menu section gains a Palette paragraph (listPages, listArtboards, user-set frame, the select-first info, the new success copy). The diagram names neither, so `pnpm architecture:reviewed` recorded the review; `check-architecture.mjs` passes. Closed by /audit 2026-12-09 (re-review): system-map Cmds node, Cmds -> Disk edge and a Palette paragraph name the palette path; `node scripts/check-architecture.mjs` exits 0.

## Try it now

1. Press F5. In the panel, focus a frame title and press Enter.
2. In the Command Palette, run **Vibeboard: Copy Frame Reference**.
3. Expected: the notice `Copied reference to frame "<label>".`; the clipboard holds `frame "<label>" (id <id>, page "<page title>")`.
4. Wrong: the command is missing from the palette, or it asks you to select a frame anyway.
