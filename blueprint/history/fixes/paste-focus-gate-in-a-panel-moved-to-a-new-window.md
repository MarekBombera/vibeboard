# Fix: Paste focus gate in a panel moved to a new window

**Type:** Fix
**Status:** verified
**Branch:** fix/paste-focus-gate-in-a-panel-moved-to-a-new-window
**Fixes:** F-596

## The problem

The host reads the clipboard for a frame's paste only when `isArtboardPanelFocused()` holds
(`src/panel/openArtboardPanel.ts:76`): `currentPanel?.active === true && vscode.window.state.focused`.
Vibeboard ships Open in New Window (`vibeboard.openInNewWindow`, which runs
`workbench.action.moveEditorToNewWindow`), and the 15d F5 checks ran only in the main window. If
`window.state.focused` or `panel.active` is false while the moved panel's own window has focus,
Cmd/Ctrl+V in a frame there silently pastes nothing (the host answers `null`).

Two gaps:

1. Nobody has checked paste in a moved panel.
2. No test exercises `isArtboardPanelFocused` itself. `panelClipboard.test.ts` injects `isFocused`,
   so dropping either operand passes every test.

Expected (not yet observed): VS Code's host service counts focus in any of its windows, auxiliary
windows included, so the gate should hold in a moved panel. Step 2 confirms this in Cursor.

## The fix

- Pin the shipped gate with one test: true only when the panel is active and the window is
  focused, false when either is false, and false with no panel open.
- Confirm both sides at F5 in a moved panel. Paste works while the moved panel has focus. The
  panel stops being active when focus moves to a code editor in the main window. No gate code
  change when both hold.
- Must not weaken the gate. Paste still needs a trusted workspace, the paste consent, an active
  panel and a focused window.
- No change to messages, the frame runtime, the chrome, MCP, disk, CSP or docs.

## Build steps

- [x] 1. In `src/panel/openArtboardPanel.test.ts`:
  - Add `focused: true` to `panelMock` and reset it to `true` in `beforeEach`.
  - Add `state: { get focused() { return panelMock.focused; } }` to the `vi.mock('vscode')`
    `window` object.
  - Add `active: true` to the panel object that `createWebviewPanel` returns.
  - Add one test, importing `isArtboardPanelFocused` from `./openArtboardPanel`:
    1. Call `openArtboardPanel(...)` and cast the result `as { active: boolean }`, as the
       `visible` test does.
    2. Assert true with both values true, false with `active = false`, and false with
       `panelMock.focused = false`.
    3. Call `panelMock.dispose?.()`, then assert false.

  Done when the test passes and two mutation probes each fail it:
  - Replace the body with `vscode.window.state.focused`.
  - Replace the body with `currentPanel?.active === true`.
- [x] 2. Bombic, F5 in Cursor (`fixtures/dev-workspace`, macOS). Record the results on the F5 line
  under Verify.
  1. Control, in the main window: copy `vb-paste-596-a` from an editor tab. In Edit mode,
     double-click a frame paragraph and press Cmd/Ctrl+V. If the consent prompt shows, choose
     Allow Paste, then double-click and press Cmd/Ctrl+V again. Done when `vb-paste-596-a`
     appears.
  2. Run Vibeboard: Open in New Window. In the moved panel, double-click a frame paragraph in Edit
     mode and press Cmd/Ctrl+V. Done when `vb-paste-596-a` appears.
  3. Copy `vb-paste-596-b` from an editor tab in the main window. Double-click the same frame
     paragraph in the moved panel again and press Cmd/Ctrl+V. Done when `vb-paste-596-b`
     appears.
  4. Dropped at F5 (the judge's call while handing the check to Bombic): the logpoint only
     re-checks `WebviewPanel.active`, which VS Code documents as "focused by the user". It is
     recorded under Verify as not run.
     Was: in the parent Cursor (the F5 debugger), set a logpoint at `src/panel/openArtboardPanel.ts:245`
     (in `onDidChangeViewState`) that logs `active={panel.active}`. Click into the moved panel,
     then into a code editor in the main window. Done when the Debug Console logs `active=true`,
     then `active=false`.

  If any done-when fails, stop. Record the result and ask Bombic before changing the gate (see
  Open questions).
- [x] 3. Write F-596's `Resolution:` in `blueprint/context/findings.md`. Name the Step 1 test and
  give the F5 result (macOS only), or Bombic's decision. As a P3 it closes on this check
  (`closed`, no re-review).
  Done when the line is written.

## Verify

Runs (2026-12-16): `pnpm verify` green, 1697 passed, 37 skipped; full `pnpm test:browser` green,
505 passed, 288 skipped, `parallel` and `serial` both ran. Mutation probes (2), both killed.

- `pnpm verify` and the full `pnpm test:browser` green.
- F5 (Step 2), 2026-12-16, macOS 26.6.2, Cursor 3.35.4: Bombic reported "all good" for the paste
  steps, the main-window control and the moved panel (2.1 to 2.3). 2.4 (logpoint) was not run;
  `panel.active` going false on a main-window editor is unobserved.
- Coverage limit: macOS only. Windows and Linux report auxiliary-window focus through their own
  Electron paths and stay unchecked. The F-596 Resolution records this.

## Open questions

- Only if Step 2 fails. Options:
  1. Keep the gate as a known limit: no paste in a moved panel, documented.
  2. Rely on `panel.active` alone, which drops the window-focus operand. The paste consent stays,
     but a frame in an unfocused app could then read the clipboard.

  If 2.4 shows `active` staying true while a main-window editor has focus, the gate is wider than
  documented, and Bombic decides the repair. The Step 1 test changes with whichever option Bombic
  picks. Bombic decides; do not guess.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":5521,"specSha256":"07baaf2839af44657b9576999dc16ad7317b975e91a08a2a6c0be69a740b698d","branch":"refs/heads/fix/paste-focus-gate-in-a-panel-moved-to-a-new-window","head":"2de3c164e9875327c6378692e81d3b0e21627906","baseRef":"refs/heads/main","baseCommit":"2de3c164e9875327c6378692e81d3b0e21627906","sourceTree":"9e1de42025ad5fb9ae59d0335b199ddbbfc190f7","landing":"local-merge","absentOptional":[]} -->

## Findings

### paste-focus-gate-in-a-panel-moved-to-a-new-window/F-596 [P3] closed - The paste focus gate is untested in a panel moved to a new window

**File:** src/panel/openArtboardPanel.ts:76
**Found:** 2026-12-16 by /audit independent (scope: current; lenses: all; claude-sonnet-5-5)
**Why it matters:** `isArtboardPanelFocused` is `currentPanel?.active === true && vscode.window.state.focused`. Open in New Window (`workbench.action.moveEditorToNewWindow`) is a shipped command, and whether `window.state.focused` is true while an auxiliary window holds focus is not shown by the spec's F5 checks (main window only, macOS). If it is false there, Cmd/Ctrl+V in a moved panel silently pastes nothing (the host answers `null`). No unit test exercises `isArtboardPanelFocused` itself: `panelClipboard.test.ts` injects `isFocused`, so dropping either operand passes every test.
**Suggested fix:** Check a paste in a panel moved to a new window at the next F5 pass, and add one `openArtboardPanel.test.ts` case for the two operands if the check shows the gate is right.
**Resolution:** 2026-12-16, fix/paste-focus-gate-in-a-panel-moved-to-a-new-window: test "isArtboardPanelFocused needs an active panel in a focused window" (`openArtboardPanel.test.ts`) pins both operands and the no-panel case (two mutation probes killed). F5 on macOS 26.6.2, Cursor 3.35.4: paste works in a panel moved with Open in New Window, so the gate needed no change. Not checked: Windows and Linux, and `panel.active` going false while a main-window editor has focus (logpoint not run). P3, no re-review.

## Try it now

1. In Cursor, press F5 (or install the build) and open the Vibeboard panel on a page with a frame, in a workspace that allowed paste.
2. Run Vibeboard: Open in New Window.
3. Copy some text in an editor tab. In the moved panel, in Edit mode, double-click a frame paragraph and press Cmd/Ctrl+V: the text appears.
4. Wrong result: nothing pastes in the moved panel while it has focus.
