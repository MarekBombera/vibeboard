# Fix: Open in new window sidebar button

**Type:** Fix
**Status:** verified (steps 1-3: `pnpm verify` and `pnpm test:browser` green, dual audit closed; step 4 live check V1-V7 pending, Bombic)
**Branch:** fix/open-in-new-window-sidebar-button

## The problem

Bombic works with Vibeboard in its own OS window, not among the editor tabs. Today the only way is
to open the panel, then run **View: Move Editor into New Window** by hand every session.

A second blocker is in the rules: sacred rule 6 in `.claude/rules/00-vibeboard-core.md` (the
panel-only lock: no CustomTextEditor, no OS auxiliary window) and the matching non-goals in
`blueprint/project-plan.md` and `blueprint/context/project-overview.md` forbid exactly this. Bombic:
the rule is wrong. It goes completely, not only for this button.

## The fix

### Decisions

- **D1. One new command, one existing open path.** `vibeboard.openInNewWindow`, id
  `OPEN_IN_NEW_WINDOW_COMMAND` in `src/commands/commandIds.ts`. `package.json` contributes it right
  after `vibeboard.openArtboard` as `title: "Open Artboard in New Window"`, `category: "Vibeboard"`,
  and does not hide it from the Command Palette (no `menus.commandPalette` entry). `src/extension.ts`
  registers it next to `OPEN_ARTBOARD_COMMAND`; its handler is
  `void handleOpenArtboard({ context, ports, newWindow: true })`. `handleOpenArtboard`
  (`src/host/handleOpenArtboard.ts`) gains the optional `newWindow?: boolean` flag. The built-in id
  `'workbench.action.moveEditorToNewWindow'` is one named constant in `handleOpenArtboard.ts` (not in
  `commandIds.ts`, which holds Vibeboard's own ids). No setting, no new module.
- **D2. Exact order on the folder path.** `await refreshPanel(...)`, `openArtboardPanel({ context })`
  (reveals with focus), `ensureArtboardWatcher(...)`, then, only when `newWindow` is true, the wait for the panel
  to be active (D6) and the move:
  `try { await vscode.commands.executeCommand(MOVE_EDITOR_TO_NEW_WINDOW) } catch (error) {
  ports.log('panel.newWindow', error) }`. The try/catch wraps only the `executeCommand`. The watcher
  is armed before the move, so a slow or rejected move never delays it.
- **D3. No folder: unchanged.** The existing early return (error message, then the panel) runs before
  any move, so a folderless window never gets an aux window.
- **D4. A failed move keeps the tab.** A rejection is logged once (`panel.newWindow`, D2) and not
  rethrown; the panel stays where it is. No user-facing error (the panel itself opened fine).
- **D5. One move at a time.** A module-level `let movingToNewWindow = false` in
  `handleOpenArtboard.ts`. A `newWindow` call that starts while it is true logs `panel.newWindow`
  and returns, doing nothing else (a double-click, or the button plus the palette command). It is
  taken after the no-folder early return (that path never moves, and its error toast must not hold
  the guard; audit F-67) and released in a `finally` after the move. Plain **Open Vibeboard** ignores
  it. A `ponytail:` comment names the ceiling: a move that never settles keeps dropping presses until
  the window reloads.
- **D6. Which editor moves.** The built-in command takes no target from an extension; it moves the
  active editor of the active group. So before the move the handler waits for the panel to report
  active (`panel.active`, else the next `onDidChangeViewState` with `active: true`, 1 s timeout; on
  timeout it skips the move and logs `panel.newWindow`; audit F-72). A revealed existing panel
  reports active only once its group is active, so the wait protects it (V7). A new panel reports
  active when created, so the wait returns at once; it relies on the workbench opening a new webview
  editor, and activating its group, before the move command runs (audit F-75). A `ponytail:` comment
  at the wait names the remaining ceiling: Cursor can drop a new panel during its first-run settings
  import, and the move would then take the active code file (upgrade path: check
  `vscode.window.tabGroups.activeTabGroup.activeTab`). A `ponytail:` comment at the move names the
  second press: a panel already alone in an aux window is moved into another new window, and VS Code
  closes the emptied one (one window flash; no API says which window a tab group is in). Live checks
  V6 and V7 prove it.
- **D7. New sidebar action `sidebar:open-window`, no fields.** Added to `sidebarActionSchema` in
  `src/webview/sidebar/sidebarMessages.ts` as a `z.strictObject`, right after `sidebar:open`, and
  mapped in `actionCommand` (`src/host/sidebarHome.ts`) to `OPEN_IN_NEW_WINDOW_COMMAND`.
  `sidebarHomeView.ts` needs no change: it already runs whatever `actionCommand` returns,
  fire-and-forget.
- **D8. Button: stacked under Open Vibeboard.** In the same `.open` group, directly below **Open
  Vibeboard** and above the Command Palette hint. Side by side cannot fit the 170 px minimum width.
  Same `Button variant="secondary" block`, label **Open in new window**, icon `window`: a new entry in
  `src/webview/ui/icons.ts`, a 16 px outline glyph of a window with a title bar and an arrow pointing
  out of it, in the same stroke style as `artboard`. Shown whenever **Open Vibeboard** is shown
  (always). The hint text stays exactly "Also in the Command Palette: Vibeboard: Open Artboard".
  **If the label clips at 170 px** (the step 2 assertion fails), this one button drops its icon; the
  label stays as Bombic named it.
- **D9. The panel's state survives through existing paths.** Moving an editor to another window
  reloads its webview. The chrome restores from webview state (`savedState.ts`) and the host re-posts
  on the chrome's ready message, the same path a tab switch takes (no `retainContextWhenHidden`). No
  new state code; V2 proves it.
- **D10. The panel-only rule is removed completely.** Rule 00 drops item 6 and renumbers **Brand** to
  6. `blueprint/project-plan.md` drops "CustomTextEditor, OS auxiliary window" from the v1 non-goals,
  drops the sentence "Panel-only MVP." in section 7, and adds **Open Artboard in New Window** to that
  section's Commands sentence. `/overview` regenerates `project-overview.md` (its non-goals lose
  CustomTextEditor and OS auxiliary window). Notion: the hub page (URL in `AGENTS.md`) and every page
  a Notion search for `Panel-only`, `auxiliary window` and `CustomTextEditor` finds lose the lock; the
  chat report names each page changed. Shipped history (`blueprint/history/`) stays as written.

### Must not break

- **Open Vibeboard**, the Pages row open and the watcher's `preserveFocus` reveal behave exactly as
  today (`newWindow` absent means no move and no guard).
- The sidebar schema stays strict: an unknown key on `sidebar:open-window` rejects the message.
- The sidebar CSP, the chrome CSP and MCP are unchanged; no Agent skill change (no tool, prompt,
  error code, limit or sandbox change).
- The uncommitted 0.5.1 fold edits on `main` (`build-plan.md`, `project-plan.md`,
  `project-overview.md`, history) are not this fix's. See Open questions.

## Build steps

1. **Host and schema.** `commandIds.ts`, the `package.json` command, the `extension.ts`
   registration, `handleOpenArtboard` (D1-D6), `sidebar:open-window` in the schema and `actionCommand`
   (D7). Tests:
   - `sidebarMessages.test.ts`: accepts `{ type: 'sidebar:open-window' }`, rejects it with an extra
     key.
   - `sidebarHome.test.ts`: `actionCommand({ type: 'sidebar:open-window' })` is
     `OPEN_IN_NEW_WINDOW_COMMAND`; the command is contributed in `package.json` and not hidden
     (same manifest pattern as the Open Page test in `sidebarPages.test.ts`; built: the manifest
     test lives in `sidebarPages.test.ts`, next to that test, which already parses the manifest).
   - New `src/host/handleOpenArtboard.test.ts` (`vi.mock('vscode')`, mocked `refreshPanel`,
     `openArtboardPanel`, `ensureArtboardWatcher`, `firstWorkspaceFolder`): with a folder and
     `newWindow`, the move runs once, after `ensureArtboardWatcher`; without `newWindow`, it never
     runs; with no folder, it never runs; a rejected move is logged `panel.newWindow` and the call
     resolves; a second `newWindow` call while the first move is pending is logged and runs nothing,
     while a plain call still opens; with no folder and the error still open, a second press shows
     the error again; an inactive panel moves only after an active view-state event; a panel that
     never becomes active is logged after 1 s and not moved.
   Done when: `pnpm test` passes, and each new assertion fails when its mapping, schema entry,
   contribution, order or guard is removed.
2. **Sidebar button.** `Sidebar.svelte` second button (D8), the `window` glyph in `icons.ts`.
   `tests/browser/sidebar.spec.ts`:
   - The action test clicks **Open in new window** right after **Open Vibeboard**, and the expected
     array has `{ type: 'sidebar:open-window' }` right after `{ type: 'sidebar:open' }`.
   - "Tab order is Open, the card top to bottom, then the footer": 10 presses, with
     `'Open in new window'` second in the expected list.
   - At 170 px: both buttons have `scrollWidth <= clientWidth`, and **Open in new window**'s box is
     below **Open Vibeboard**'s.
   `pnpm gallery` once (the look changed); its sidebar stills stay 300 px, both themes, as evidence.
   Done when: the sidebar spec passes, and the gallery stills show both buttons stacked, full width.
3. **Docs and rules.**
   - Rule 00 (D10). Rule 02 point 6: five sidebar → host actions, four run commands through
     `actionCommand`, `sidebar:open-window` named. Rule 05 catalog: `handleOpenArtboard` owns the
     open and the optional move to a new window. Rule 08 `icons.ts` note: `window` is the sidebar's
     new-window glyph.
   - `blueprint/context/system-map.md`: the Last verified line; the Sidebar node lists
     `sidebar:open-window`; the Sidebar → Cmds edge names `vibeboard.openInNewWindow`; the `Cmds`
     node adds Open in New Window; the `Cmds --> Panel` edge names the move
     (`moveEditorToNewWindow`); the Sidebar prose ("each runs one existing command") becomes "each
     runs one command"; a message-table row for `sidebar:open-window`. Then
     `pnpm architecture:render` and `pnpm architecture:reviewed` (never hand-edit `docs/architecture/`).
   - README: the Quick start "Open the panel" step and the Sidebar paragraph name the button; the
     Commands table gets **Vibeboard: Open Artboard in New Window**. CHANGELOG `[Unreleased]` line.
   - `project-plan.md` (D10), then `/overview`. Notion (D10).
   Done when: `pnpm verify` is green (agent rules, architecture gate, knip), and
   `grep -n "Panel-only\|CustomTextEditor\|OS auxiliary window" .claude/rules/00-vibeboard-core.md
   blueprint/project-plan.md blueprint/context/project-overview.md` finds nothing. Expected hits
   elsewhere are fine: `current-feature*.md` and `feature-review.md` (archived or reset at
   `/complete`), `blueprint/history/`, and the unrelated comment in `src/mcp/agentSkill.test.ts`.
4. **Live check (F5, Cursor; then VS Code).** Bombic runs it: the agent CDP rig is broken since
   Cursor 3.32. Done when V1-V7 below pass.

## Verify

- **V1.** Sidebar → **Open in new window** with no panel open: the panel opens and lands alone in a
  new OS window, showing the open page with frames loaded.
- **V2.** Panel open as a tab, zoomed and panned: **Open in new window** moves it; the new window
  shows the same page, zoom and pan, and the main window has no Vibeboard tab left.
- **V3.** An agent writes an artboard while the panel is in the aux window and the main window has
  focus: the frame reloads in the aux window, no second panel opens in the main window, and the main
  window keeps focus (the aux window is not raised).
- **V4.** **Open Vibeboard** while the panel is in the aux window: it focuses the panel there; nothing
  moves.
- **V5.** No folder open: **Open in new window** behaves exactly like **Open Vibeboard** today (error,
  then the panel as a tab); no new window.
- **V6.** Double-click **Open in new window** with the panel as a tab: exactly one aux window with the
  panel, no empty window, no other editor moved.
- **V7.** Panel alone in an aux window, a code file focused in the main window (in a second editor
  group): **Open in new window** ends with the panel alone in one aux window, the code file still in
  the main window, and no empty window left (D6: the wait for the panel to be active).
- Unit and browser checks: steps 1-2.

## Open questions

- **The uncommitted 0.5.1 fold on `main`.** It touches `project-plan.md` and `project-overview.md`,
  which this fix also edits. Without `git add -p`, it would ride along in this fix's squash commit.
  Recommended: commit it on `main` as its own docs commit before branching (needs Bombic's yes).
  Otherwise it lands in this fix's commit, named in the commit message.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":12899,"specSha256":"b38f75813b66954448374d12dcc984f8b311ece6b7b657fc6400fb9e9d2d3d4f","branch":"refs/heads/fix/open-in-new-window-sidebar-button","head":"e1415327185d77184504d98e9df295e2c500bdec","baseRef":"refs/heads/main","baseCommit":"e1415327185d77184504d98e9df295e2c500bdec","sourceTree":"3d9a3963220b5497eee52950f82f0ee51ff688d8","landing":"local-merge","absentOptional":[]} -->

## Findings

### open-in-new-window-sidebar-button/F-67 [P3] closed - New-window guard is held while the no-folder error is unanswered

**File:** src/host/handleOpenArtboard.ts:26
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** The guard is set before the no-folder branch, which awaits `showErrorMessage` until the toast is closed. In a folderless window every later **Open in new window** press does nothing (no error, no panel, no log) until the first toast is dismissed, unlike **Open Vibeboard** (D3 / V5: "behaves exactly like Open Vibeboard today").
**Suggested fix:** Take the guard after the synchronous `firstWorkspaceFolder()` early return; the no-folder path never moves. Test: a held error, then a second press still shows the error.
**Resolution:** Fixed: the guard is taken after the no-folder early return; test `no folder: ... no guard held while the error is open` (a held error, a second press still shows it). Probe: guard before the folder check fails it. Closed 2026-12-06 by /audit re-review (breaker and literalist both CLOSE).

### open-in-new-window-sidebar-button/F-68 [P3] closed - A dropped new-window press is silent

**File:** src/host/handleOpenArtboard.ts:27
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Rule 06.3: a deliberate silent path logs first and carries a `ponytail:` comment. A press dropped while a move is pending leaves nothing in the output channel.
**Suggested fix:** Log the drop (`panel.newWindow`) and mark the guard `ponytail:` with its ceiling.
**Resolution:** Fixed: a dropped press logs `panel.newWindow`; the guard carries a `ponytail:` comment naming the never-settling-move ceiling. Closed 2026-12-06 by /audit re-review (breaker and literalist both CLOSE).

### open-in-new-window-sidebar-button/F-69 [P3] closed - No test that plain Open still runs during a pending move

**File:** src/host/handleOpenArtboard.test.ts:92
**Found:** 2026-12-06 by /audit (scope: current; lenses: tests) (found by: breaker)
**Why it matters:** "Must not break": plain Open ignores the guard. A guard widened to every call would drop **Open Vibeboard** during a move with every test green.
**Suggested fix:** In the pending-move test, call `handleOpenArtboard({ context, ports })` and assert refresh, panel and watcher ran.
**Resolution:** Fixed: the pending-move test also runs plain Open and asserts refresh, panel and watcher. Probe: guard on every call fails it. Closed 2026-12-06 by /audit re-review (breaker and literalist both CLOSE).

### open-in-new-window-sidebar-button/F-70 [P3] closed - Pending-move test leaks `releaseMove` and fails only by timeout

**File:** src/host/handleOpenArtboard.test.ts:74
**Found:** 2026-12-06 by /audit (scope: current; lenses: tests) (found by: breaker)
**Why it matters:** `beforeEach` does not reset `openMock.releaseMove`, so a later test that leaves it set makes `vi.waitFor` pass at once; a missing guard is caught only by the 5 s test timeout, not an assertion.
**Suggested fix:** Reset `releaseMove` in `beforeEach`; drop the `vi.waitFor` (the flag is set synchronously) and assert the second call's calls directly.
**Resolution:** Fixed: `beforeEach` resets `releaseMove`; the dropped press is asserted directly (calls and one `panel.newWindow` log), not by timeout. Re-review: literalist KEEP OPEN (breaker CLOSE; the literalist probe wins): with the guard disabled the test still failed only by timeout, since the unguarded second call hit the held move. Fixed again: after `releaseMove` is seen the test sets `holdMove = false`, so later moves settle; probe with the guard disabled now fails on the calls assertion (AssertionError), not a timeout. Closed 2026-12-06 by /audit close-out review (breaker and literalist both CLOSE; breaker re-ran the F-70 probe: AssertionError, not a timeout).

### open-in-new-window-sidebar-button/F-71 [P3] closed - Overview Sidebar bullet omits Open in new window

**File:** blueprint/context/project-overview.md:82
**Found:** 2026-12-06 by /audit (scope: current; lenses: quality) (found by: literalist)
**Why it matters:** The Panel and Commands bullets name the new button and command; the Sidebar bullet still lists only Open Vibeboard.
**Suggested fix:** Add "Open in new window" after "Open Vibeboard".
**Resolution:** Fixed: the Sidebar bullet names Open in new window. Closed 2026-12-06 by /audit re-review (breaker and literalist both CLOSE).

### open-in-new-window-sidebar-button/F-72 [P3] closed - The move does not wait for the panel to be the active editor

**File:** src/host/handleOpenArtboard.ts:49
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: breaker, as an unverified risk; confirmed as a missing guard)
**Why it matters:** `moveEditorToNewWindow` moves the active group's editor. The reveal and the command arrive in order, but the main thread's `openEditor` and `executeCommand` both pass `await` steps, so the panel's group may not be active yet (a fresh panel in `ViewColumn.One`, or V7: panel in an aux window, code file focused in the main window). The user's code file could move instead. The spec's D6 fallback (wait for `panel.active`, 1 s) is the fix.
**Suggested fix:** Apply the D6 fallback now: wait for `panel.active` or the next `onDidChangeViewState` with `active`, 1 s timeout; on timeout log `panel.newWindow` and skip the move.
**Resolution:** Fixed: `whenActive` waits for `panel.active` or the next active `onDidChangeViewState` (1 s); on timeout it logs `panel.newWindow` and skips the move. Tests: inactive then active moves once; never active logs after 1 s; listeners disposed. Probe: skipping the wait fails both. Spec D6 updated.
 Closed 2026-12-06 by /audit re-review (breaker and literalist both CLOSE).

### open-in-new-window-sidebar-button/F-73 [P3] closed - Spec D2, D6 and the step 1 test list lag the F-72 repair

**File:** blueprint/context/current-feature.md (D2, D6, build step 1)
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: quality) (found by: literalist)
**Why it matters:** D6 still opened on the ordering assumption and named a `ponytail:` the code does not have, then contradicted itself; D2 ("Exact order") skipped the active wait; step 1 omitted the new tests. A literal reader of D2 drops the wait.
**Suggested fix:** Rewrite D6 with the wait as the design; add the wait to D2; list the added tests in step 1.
**Resolution:** Fixed: D6 rewritten (wait, new-panel fast path, both `ponytail:` comments), D2 names the wait, step 1 lists every handler test. Also reworded "from the sidebar" in `project-plan.md` section 7 and the overview Panel bullet to "(sidebar or Command Palette)" (out-of-delta note, same reviewer). Closed 2026-12-06 by /audit close-out review (breaker and literalist both CLOSE; breaker re-ran the F-70 probe: AssertionError, not a timeout).

### open-in-new-window-sidebar-button/F-74 [P3] closed - `ACTIVE_TIMEOUT_MS` has no why

**File:** src/host/handleOpenArtboard.ts:12
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: quality) (found by: literalist)
**Why it matters:** Rule 04: comment why a value is what it is; the 1 s lived only in the spec.
**Suggested fix:** One-line reason.
**Resolution:** Fixed: a comment gives the reason (long enough for a revealed panel's view-state update, short enough that a press that cannot move does not feel dead). Closed 2026-12-06 by /audit close-out review (breaker and literalist both CLOSE; breaker re-ran the F-70 probe: AssertionError, not a timeout).

### open-in-new-window-sidebar-button/F-75 [P3] closed - The active-wait comment and docs claim it protects a new panel

**File:** src/host/handleOpenArtboard.ts:17
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** A new `WebviewPanel` reports `active: true` when created (Cursor's bundled ext host: `createNewWebviewPanel(..., true)`), so `whenActive` returns at once; the new-panel case is safe only because the workbench opens a new webview editor and activates its group synchronously. The comment, D6 and the system-map row said the wait covered it.
**Suggested fix:** Reword the comment, D6 and the system-map row; or check `vscode.window.tabGroups.activeTabGroup.activeTab`.
**Resolution:** Fixed by rewording: the comment, D6 and the system-map row say a revealed panel waits and a new one reports active when created and relies on the synchronous open. The `tabGroups` check is the named upgrade path (F-76). Closed 2026-12-06 by /audit close-out review (breaker and literalist both CLOSE; breaker re-ran the F-70 probe: AssertionError, not a timeout).

## Try it now

F5 (Cursor), trusted folder with a `.vibeboard/` page: Vibeboard icon in the Activity Bar, then **Open in new window**. Expected: the panel lands alone in a new OS window with the same page, zoom and pan; the main window has no Vibeboard tab. Wrong: a code file moves, an empty window is left, or the panel stays a tab with nothing in Output → Vibeboard. Then the spec's V3-V7 (agent write, Open Vibeboard while in the aux window, no folder, double-click, code file focused in the main window).
