# Feature: Go to and palette commands

**From build-plan:** feature 13g2
**Build attempt:** 1
**Branch:** feature/go-to-and-palette-commands
**Status:** verified (2026-12-07, `/complete`: dual Opus + Sonnet `/audit current` is the review gate (F-391..F-397; F-391..F-396 closed, F-397 unverified pending F5); rebased onto `main` `a9f4121` (13k); `pnpm exec vp check` green; full `pnpm test:browser` green 364 passed; `pnpm verify` green 1335 passed, 36 skipped (107 files)). Step 6 F5 pending: batched on main.

Worktree: `../vibeboard-wt/go-to-and-palette-commands`, off `main` 66224ee (13e). Runs in parallel with 13k (side panels, `../vibeboard-wt/side-panels`); see Notes for the AI for the shared files. Baseline `pnpm verify` green at spec time: 1,305 passed, 36 skipped.

## Goal

Part 2 of LT-7. A native **Vibeboard: Go to...** QuickPick jumps to any page or frame (pages first, then frames as `Pricing v3 · Marketing`). A frame jump opens its page when needed, pans to the frame, flashes it and makes it the stage's stop. `G` in the panel and Cmd/Ctrl+Shift+O while the panel has focus open it (D25). The toolbar's actions become palette commands, shown only while the panel is the active editor. `vibeboard.openPage` shows in the palette.

Source: the approved "Deferred to 13g2" section of `blueprint/history/features/13g1-keyboard-model-in-the-panel.md` (steps 10-14, approved 2026-12-06 with D25 and D30), renumbered and corrected against the code shipped since: 13b added the frame flash (`canvas.flashFrame`), 13l added a host → chrome non-answer on the answer path (`frame:action`), 13h shipped Reload from Disk. Two changes from that text, recorded here: `copy-open-comments` is not a key-table row (it has no key, so no matcher, sheet or tooltip reads it; `PageKeys.runCommand` handles it), and Go to reads pages the sidebar's way (`readSidebarPages`, no resolve) instead of `resolveOpenPage` per page. Update the Notion page at `/complete`.

## In scope

- `vibeboard.goTo` ("Go to...", category Vibeboard): a native QuickPick over every page in `project.json` and every frame of each page.
- A page row opens that page (the sidebar's path). A frame row does the same, then reveals the frame.
- `G` (stage zone; forwarded from Edit and Comment frames) and Cmd/Ctrl+Shift+O (`contributes.keybindings`, rebindable; forwarded from Edit and Comment frames, whose keydown never reaches the editor) run Go to.
- Palette commands: Fit All, Interact Mode, Edit Mode, Comment Mode, Toggle Comments Panel, Copy Open Comments for Agent, Keyboard Shortcuts. Shown only while the panel is the active editor; each runs what its key runs, under the key's own rules.
- `vibeboard.openPage` in the palette: with no valid page id argument it shows the pages-only list.
- Fix the shared outbox so a send to a hidden panel waits for its next `artboard:ready` (the webview is not retained when hidden, so a post there is lost).
- README's command list names Go to and the shortcut sheet.

## Out of scope

- Reload from Disk: shipped in 13h (D30), already a palette command.
- An in-panel palette or search box (the plan says native QuickPick).
- Rename / Delete Frame in the palette (13l's title-menu commands stay hidden; they need a frame context).
- Any new single-key row besides `G`; the 13o keyboard audit.
- A title-only scan or a busy QuickPick for Go to (see the `ponytail:` note in step 1).
- MCP, disk writes, the Agent skill, CSP: none change.

## Build loop

Per step: build, run the step's Vitest or one browser spec (`vp build -c vite.webview.config.ts`, then `playwright test -c tests/browser <file> --grep "<test>"`), then `pnpm verify`. `workflow.stepReview` is `feature`: one review at the end, not per step. `checkpointCommits` is disabled: no commits until `/complete`. Full `pnpm test:browser` once, at the end of step 4. Steps 2-4 change the message contract: step 5 updates `blueprint/context/system-map.md`, then runs `pnpm architecture:reviewed` and `pnpm architecture:render` (the render needs GitHub access and a local Chrome; if it fails, say so and leave the gate red rather than hand-edit the HTML or `stamp.json`).

## Build steps

1. [x] **Go to list and command (host).** Add `src/commands/goTo.ts` (rule 05: one file per command handler; vscode-free with injected ports, as `frameTitleMenu.ts`):
   - `readGoToPages({ ports })`: `readSidebarPages({ ports })` for the page rows (the sidebar's guarded `listPages` read: trust and folder check, `.vibeboard` ownership, `project.json` order, the `open` flag; never resolves, locks or writes). For each page row, `readCanvasView({ page: { workspaceRoot, pageId } })` for its frames (the panel's label rule; a page with no folder reads as no frames). A page whose read throws keeps its page row, gets no frame rows and is logged `goTo.read`. Returns `{ kind: 'pages', pages: { pageId, title, open, frames: { id, label, x, y }[] }[] }` or `{ kind: 'error', message }` (the sidebar's error row). `ponytail:` comment: it reads every page's HTML before the QuickPick shows (as a panel refresh does for one page); upgrade path a title-only scan, or `createQuickPick` with `busy`.
   - Pure `goToItems({ pages, pagesOnly })` builds plain items (no `vscode` import): a `{ kind: 'separator', label: 'Pages' }`, one row per page (`label` its title, `description` `open` on the open page), then, unless `pagesOnly` or no page has frames, a `Frames` separator and one row per frame (`label` `<frame label> · <page title>`). Pages in `project.json` order; frames page by page, each page's in `readingOrder` (`src/webview/canvasFrames.ts`, pure; the host already imports webview rule modules such as `agentWork.ts`). Each row carries its target (`{ kind: 'page', pageId }` or `{ kind: 'frame', pageId, frameId }`). Every `$(` in a label or title is rendered literally (`$` followed by U+200B) so the QuickPick never draws an icon from disk or Agent text.
   - `runGoTo({ pagesOnly, ports })`, ports injected: `workspaceRoot`, `isTrusted`, `read` (above), `pick` (the QuickPick; `extension.ts` maps `kind: 'separator'` to `vscode.QuickPickItemKind.Separator`), `openPage` (returns whether the page opened), `reveal`, `showInfo`, `showError`. No folder → `showError(NO_FOLDER_MESSAGE)` (`hostFs.ts`, as Open Artboard). Untrusted → `showError(UNTRUSTED_WORKSPACE_MESSAGE)` (`canvasSnapshot.ts`; defense in depth, the extension does not run untrusted). Read error → `showError(message)` from the error row. No pages → `showInfo('No pages yet. Run Vibeboard: Open Artboard to start one.')`, no QuickPick. Else the QuickPick (placeholder `Go to a page or frame`, pages-only `Open a page`); Esc → nothing. A page row → `openPage`. A frame row → `openPage`; only when it returns `true`, `reveal` (step 2; in this step a frame row only opens its page).
   - `openPageFromSidebar` (`src/host/sidebarPages.ts`) returns `Promise<boolean>`: `true` only after `openPanel` resolved; every early return and catch returns `false`. Its sidebar caller ignores the value.
   - Register `vibeboard.goTo` in `extension.ts` (id in `commandIds.ts`; `package.json` command `Go to...`, category Vibeboard, always in the palette) with the real ports: `openPage` is `openPageFromSidebar` with `handleOpenArtboard` and `showErrorMessage`, as the `vibeboard.openPage` registration builds it.
   - `vibeboard.openPage(arg)`: `isPageId(arg)` → today's path unchanged (a well-formed unknown id keeps its error); otherwise `runGoTo({ pagesOnly: true })`. Its `commandPalette` `when: false` entry goes, and `src/host/sidebarPages.test.ts`'s assertion of that entry changes with it.
   Done when: `goTo.test.ts` covers item order (pages, then frames in reading order, page by page), the `open` mark, the `$(` escape, `pagesOnly`, no `Frames` separator when no page has frames, a failed page read (page row kept, no frames, logged), and through `runGoTo` with fake ports: no folder, a read error, no pages (info, no pick), Esc, and a frame pick whose `openPage` returns `false` (no reveal); `sidebarPages.test.ts` covers `openPageFromSidebar` returning `false` on a failed `openPage`; `pnpm exec vp test` green.

2. [x] **Reveal a frame from the host.** New host → chrome `panel:reveal-frame {pageId, frameId}`: strict schema in `hostMessageGuard.ts` (`pageId` the existing `pageIdField`, `frameId` `z.string()` as 13l's `frame:action`: the chrome acts only on an id in its own frame list), type inferred in `hostMessages.ts`.
   - Outbox (`panelOutbox.ts`): new `postRevealFrame(message)` keeps only the latest in `pendingReveal` and calls `flushReveal`, which posts it and clears it when the chrome is ready. `markReady` flushes view, status, comments, then the reveal. `reset()` clears `pendingReveal`. New `markHidden()` sets the chrome not ready: `openArtboardPanel.ts` calls it from `onDidChangeViewState` when the panel is not visible (the panel has no `retainContextWhenHidden`, so a hidden webview loses posts and reloads on show, then posts `artboard:ready`). This fixes the same loss for snapshots and answers.
   - `openArtboardPanel.ts` exports `postRevealFrameToPanel(message)` (calls `outbox.postRevealFrame`). Go to's `reveal` port calls it after `openPage` returned `true`; `handleOpenArtboard` has already run `refreshPanel`, so the page's `canvas:updated` is sent or held ahead of the reveal.
   - Chrome: `App.svelte` holds the latest reveal (`$state.raw`) only when its `pageId` is the staged page (the outbox sends the page's view first), else drops it on arrival (F-391). `stagePage` drops it when the staged page is not its `pageId`. App passes it to `DesignPage` as a `reveal` prop with an `onRevealed` callback that clears it. `DesignPage` applies it in one `$effect` once `reveal.pageId === pageId`, `canvas.committedView !== undefined`, `canvas.viewportWidth > 0` and `canvas.viewportHeight > 0` (the conditions `revealFrame` needs): when the frame is in `canvas.frames`, `showFrame(id, document.hasFocus())`; then `onRevealed()` either way (a frame not on the page drops silently).
   - `showFrame(id, focus)`: one helper in `DesignPage` for the `showAgentWork` sequence (`canvas.revealFrame`, `canvas.flashFrame`, `canvas.setStop`, then `pinThread.stage?.focusStop(id, { reveal: false })` when `focus`). `showAgentWork` calls it with `agentWork.chip === undefined`. The reveal focuses only while the webview has focus (the file's existing rule: focusing a blurred webview pulls focus out of the user's chat or file).
   Done when: `hostMessageGuard.test.ts` covers the message (valid, extra key, bad page id, non-string frame id); `panelOutbox.test.ts` covers hold before ready, flush order (view, status, comments, reveal), latest wins, sent once (no replay on a second ready), ready then `markHidden` then a reveal then ready again (sent once, after the view), and `reset()` dropping a held reveal; a browser test reveals a frame on the staged page and right after its page stages (the reveal waits for the first committed view), and drops a reveal for a page that is not staged (even when that page stages next).

3. [x] **`G` and the forwarded chord.** New chrome → host `panel:go-to` (no payload, not page-bound) in `chromeMessageSchema.ts`; `hostBridge.svelte.ts` gains `postGoTo()` next to `postPanelReload`. `openArtboardPanel.ts` routes it to a new `ArtboardPanelHandlers.onGoTo` (as `panel:reload` → `onReload`); `extension.ts` wires `onGoTo` to the same `runGoTo` the command runs (no trust gate there: `runGoTo` owns it; errors logged `panel.goTo`).
   - Key table: add the `go-to` row to `FORWARD_ROWS` (`frame/forwardKeys.ts`): keys `letter('g')` and `{ kind: 'letter', letter: 'o', shift: true, mod: true, forwardOnly: true }`, `repeat: false`, forwarded in Edit and Comment. `KeyMatcher`'s `letter` variant gains `forwardOnly?: true`. `frameForwardId` ignores it (the frame forwards the chord). `shortcuts.ts` drops `forwardOnly` matchers when it spreads `FORWARD_ROWS` into `SHORTCUTS`, so the chrome's matcher, the sheet, tooltips and `aria-keyshortcuts` see only `G`: in the chrome the chord reaches the editor's keybinding (step 4), never a second post. `FORWARD_META`: `'go-to': anywhere('Go to page or frame', 'General')` (13g1's table puts it in General; no new group). `PageKeys`' dispatch map: `'go-to': () => postGoTo()`.
   - `ponytail:` comment on the `forwardOnly` matcher: the forwarded chord ignores a user rebind of `vibeboard.goTo`, and on macOS Ctrl+Shift+O forwards too (`mod` is Ctrl or Meta); upgrade path a platform-specific mod matcher.
   - Measure `runtimeSource.length` first; bump the budget in `runtime.test.ts` only if needed, with the measured delta in its comment.
   Done when: `forwardKeys.test.ts` covers the row (G and the chord forwarded in Edit and Comment, neither in Interact); `shortcuts.test.ts` covers `matchShortcut` returning `go-to` for `G` and nothing for the chord, and the sheet listing only `G` under General; `chromeMessages.test.ts` covers parsing `panel:go-to` (valid, extra key); `keyboard.spec.ts` sees `panel:go-to` posted once for `G` from chrome focus and from an Edit frame, once for the chord from an Edit frame, and none for the chord from chrome focus or for `G` from an Interact frame.

4. [x] **Palette commands and the keybinding.** Commands (ids in `commandIds.ts`, category Vibeboard): `vibeboard.fitAll` (Fit All), `vibeboard.modeInteract` (Interact Mode), `vibeboard.modeEdit` (Edit Mode), `vibeboard.modeComment` (Comment Mode), `vibeboard.toggleComments` (Toggle Comments Panel), `vibeboard.copyOpenComments` (Copy Open Comments for Agent), `vibeboard.showShortcuts` (Keyboard Shortcuts).
   - `PANEL_COMMANDS` in `commandIds.ts` (next to `START_ACTION_COMMANDS`) maps each command id to its `panel:command` id (`fit-all`, `mode-interact`, `mode-edit`, `mode-comment`, `comments-panel`, `copy-open-comments`, `shortcuts`), typed `satisfies Record<string, PanelCommand>`. `extension.ts` registers all seven from that one table; each posts `{ type: 'panel:command', command }` through a new `postPanelCommandToPanel` in `openArtboardPanel.ts` (`outbox.postAnswer`, like `postFrameActionToPanel`: only while ready, never held or replayed; with no ready panel nothing happens, no error). `PanelAnswer` gains the message type with the comment that, like `frame:action`, it is not an answer but rides that path.
   - Chrome: host → chrome `panel:command {command}` (strict; `command` a `z.enum` of the seven ids, `PanelCommand` inferred). `App.svelte` drops it while the stage is the `''` page. `DesignPage.handleHostMessage` gets an explicit branch (no fall-through to `edit.handleEditAnswer`) calling `keys.runCommand(command)`.
   - `PageKeys.runCommand(command)`: `copy-open-comments` opens the comments panel when it is closed, then calls `comments.handleCopyOpen()` (which already refuses with no open comments, a copy in flight or "Copied" showing; the panel shows the result). Every other id runs its dispatch-map action only when the key's applies rule holds for the page now (`shortcuts.ts` exports `applies` as `shortcutApplies`; context from `#context('chrome', 'bubble')`; the zone and an open sheet are ignored, the palette took focus); otherwise nothing.
   - `package.json`: `contributes.menus.commandPalette` shows these seven with `when: activeWebviewPanelId == 'vibeboard.artboard'`. `contributes.keybindings`: `vibeboard.goTo` on `ctrl+shift+o`, `mac: cmd+shift+o`, `when: activeWebviewPanelId == 'vibeboard.artboard' && !inputFocus && !terminalFocus` (step 6 confirms the clause).
   - README's command list names Go to and the shortcut sheet.
   Done when: `hostMessageGuard.test.ts` covers `panel:command` (each id, unknown id, extra key); `goTo.test.ts` asserts `PANEL_COMMANDS` names every `PanelCommand` once, each command and its `when` clause is in `package.json`, `vibeboard.goTo` and `vibeboard.openPage` are not hidden, and the keybinding; `keyboard.spec.ts` drives each `panel:command` and sees the same effect as its key (copy: the comments panel opens and the `ui:copied` answer shows Copied), plus one gated case (`fit-all` on an empty page, `mode-edit` with the add-comment popover open: nothing happens); `pnpm verify` and full `pnpm test:browser` green.

5. [x] **Docs and map.** `blueprint/context/system-map.md`: host → chrome `panel:reveal-frame` and `panel:command`, chrome → host `panel:go-to` in the message table and the Runtime map edges; the Panel open and handshake prose (the held reveal, `markHidden`); "Last verified". `frameMessages.test.ts`: the two host → chrome types in `HOST_TO_CHROME`, `panel:go-to` in `CHROME_TO_HOST`. Rule 05's catalog (`src/commands/goTo.ts`, `PANEL_COMMANDS`, `postRevealFrameToPanel`, `postPanelCommandToPanel`, the outbox's reveal and `markHidden`) and rule 08's (`postGoTo`, `PageKeys.runCommand`, `showFrame`). `pnpm architecture:reviewed`, `pnpm architecture:render`. `CHANGELOG.md` entry.
   Done when: `pnpm verify` green including the architecture gate.

6. **F5 checks (Cursor and VS Code; batched on main per Bombic's 2026-12-06 rule; results recorded in Notes for the AI).** `activeWebviewPanelId` exists and scopes the palette; Cmd/Ctrl+Shift+O opens Go to with focus on the panel chrome and inside an Edit or Comment frame, does **not** with focus in the agent chat or a terminal while the panel is the active editor, and still opens Go to Symbol in a text editor; with focus in a chrome text field (composer, inspector) record what the chord does; focus returns to the panel after the QuickPick closes; a frame jump to another page lands on the frame; a frame jump with the panel tab in the background lands on the frame; a forged `cd:key` `go-to` from a design while the QuickPick is open opens no second QuickPick (pass: the chrome's `document.hasFocus()` gate drops it); hide and show the panel tab, maximise another editor group, and move the panel to a new window: after each, the panel still updates after an Agent write (F-397, `markHidden`).
   Done when: each check recorded pass or fail with the editor version; a `when` clause that does not hold changes the clause (and D25's record) before `/complete`; any other fail becomes a `/fix` finding.

## Files / areas

- New: `src/commands/goTo.ts`, `src/commands/goTo.test.ts`.
- Host: `src/extension.ts`, `src/commands/commandIds.ts`, `src/panel/openArtboardPanel.ts`, `src/host/panelOutbox.ts` (+ test), `src/host/chromeMessageSchema.ts`, `src/host/chromeMessages.test.ts`, `src/host/sidebarPages.ts` (+ test), `package.json` (`contributes.commands`, `menus.commandPalette`, `keybindings`).
- Chrome: `src/webview/hostMessageGuard.ts` (+ test), `src/webview/hostMessages.ts`, `src/webview/hostBridge.svelte.ts`, `src/webview/App.svelte`, `src/webview/DesignPage.svelte`, `src/webview/pageKeys.svelte.ts`, `src/webview/shortcuts.ts` (+ test), `src/webview/frame/forwardKeys.ts` (+ test), `src/webview/frame/runtime.test.ts` (budget only, if needed), `src/webview/frame/frameMessages.test.ts`.
- Tests: `tests/browser/keyboard.spec.ts`.
- Docs: `README.md`, `CHANGELOG.md`, `blueprint/context/system-map.md`, `docs/architecture/`, `.claude/rules/05-single-job.md`, `.claude/rules/08-svelte-chrome.md`.
- Not touched: `src/mcp/`, `src/disk/`, `skills/vibeboard/SKILL.md`, CSP, `canvasState.svelte.ts`, `canvasFrames.ts`.

## Data / contracts

- **host → chrome `panel:reveal-frame`** (new): `{type, pageId, frameId}`, strict (`pageId` the page-id rule, `frameId` a string). Outbox: latest held while the chrome is not ready (before `artboard:ready`, or hidden since), sent after view, status and comments, then cleared (never replayed); `reset()` drops it. Chrome: App holds it only for the staged page (one for another page is dropped on arrival) and drops it when another page stages; the page applies it once after its first committed view, or drops it when the frame is not on the page.
- **host → chrome `panel:command`** (new): `{type, command: 'fit-all' | 'mode-interact' | 'mode-edit' | 'mode-comment' | 'comments-panel' | 'copy-open-comments' | 'shortcuts'}`, strict. Only while ready; never held or replayed. Dropped on the `''` page; a command whose key rule does not hold does nothing.
- **chrome → host `panel:go-to`** (new): `{type}`, no payload, not page-bound. The host runs `runGoTo`.
- **Outbox** (changed): `markHidden()` on a hidden panel sets not-ready; the next `artboard:ready` flushes as after a reload.
- **Key table** (new row): `go-to`: `G`, plus Cmd/Ctrl+Shift+O as a `forwardOnly` matcher (the frame forwards it; the chrome's table never sees it); `anywhere`; forwarded in Edit and Comment; no repeat; sheet group General. No `copy-open-comments` row.
- **Commands** (new): `vibeboard.goTo` (always in the palette), `vibeboard.fitAll`, `vibeboard.modeInteract`, `vibeboard.modeEdit`, `vibeboard.modeComment`, `vibeboard.toggleComments`, `vibeboard.copyOpenComments`, `vibeboard.showShortcuts` (palette only while the panel is active). Changed: `vibeboard.openPage` visible in the palette; a non-page-id argument shows the pages-only list.
- **Keybinding**: `vibeboard.goTo`, `ctrl+shift+o` / mac `cmd+shift+o`, `when: activeWebviewPanelId == 'vibeboard.artboard' && !inputFocus && !terminalFocus`.
- **`openPageFromSidebar`** (changed): returns `Promise<boolean>`, `true` only when the page opened and the panel open resolved.
- **User copy**: no folder `NO_FOLDER_MESSAGE` (error); untrusted `UNTRUSTED_WORKSPACE_MESSAGE` (error); read failure the sidebar's `Could not read the pages. Check the Output panel: Vibeboard.` (error); no pages `No pages yet. Run Vibeboard: Open Artboard to start one.` (info). QuickPick labels from disk with `$(` escaped as `$` + U+200B; the editor renders QuickPick labels as plain text.
- No disk write, no lock, no resolve, no MCP change, no CSP change.

## Testing

- Vitest: `goTo.test.ts` (items, `runGoTo` paths, the `package.json` contributes and `PANEL_COMMANDS`), `panelOutbox.test.ts`, `hostMessageGuard.test.ts`, `chromeMessages.test.ts`, `shortcuts.test.ts`, `forwardKeys.test.ts`, `sidebarPages.test.ts`, `frameMessages.test.ts`.
- Browser (`keyboard.spec.ts`): `G` and the chord (step 3), reveal on the staged and on a later-staged page and the dropped reveal (step 2), each `panel:command` and one gated case (step 4). Probes (≤ 3): drop the outbox's clear-after-send (replay); keep `forwardOnly` matchers in `SHORTCUTS` (the chrome posts on the chord); apply the reveal before the first committed view.
- F5 (step 6): batched, not blocking review.
- Not claimed: the real QuickPick UI, the real keybinding routing and the hidden-panel reload (F5 only; the browser harness has no editor).

## Notes for the AI

- **Parallel with 13k.** 13k (side panels) also edits `src/webview/shortcuts.ts` (+ test), `pageKeys.svelte.ts`, `App.svelte`, `DesignPage.svelte` and `tests/browser/keyboard.spec.ts`. Keep this branch's edits there small and additive (one row, one matcher filter, one handler branch, one held message, one helper) so the rebase is mechanical. Whichever lands second rebases. Nothing here touches `src/mcp/` or `src/disk/`.
- Never compare `event.key` for a table row outside `shortcuts.ts` / `forwardKeys.ts`.
- `DesignPage.svelte` is large: additions stay wiring (the reveal `$effect`, `showFrame`, one message branch).
- Rule 08 (Svelte chrome, Svelte MCP autofixer) applies to every webview edit.
- Reuse, do not duplicate: `readSidebarPages`, `openPageFromSidebar`, `readCanvasView`, `readingOrder`, `canvas.revealFrame`, `canvas.flashFrame`, Stage's `focusStop`, the outbox's answer path, `START_ACTION_COMMANDS`'s table pattern, `postPanelReload`'s post pattern.
- Defaults chosen at review (Bombic may override): palette Copy Open Comments opens the comments panel first; no pages shows an info message instead of an empty QuickPick; a second Go to replaces an open QuickPick (VS Code's own `showQuickPick` behaviour, no guard); a reveal focuses the stop only while the webview has focus; a palette command whose key rule fails does nothing; the sheet shows only `G` for Go to. Bombic decided (2026-12-07, F-395): a palette mode command sets its mode (in that mode already, nothing), while its key keeps toggling.
- F5 results: pending — batched F5 on main (step 6).
- **Notion still to update (Bombic, by hand):** the Notion 0.5.2 page still needs the 13g2 deviations: no copy-open-comments key-table row (palette command only), no resolver use (Go to reads pages the sidebar's way), palette mode commands set their mode rather than toggle. The repo plan (`blueprint/reference/0.5.2-quality-of-life-plan.md` § 13g) records them.
- **Rebased (2026-12-07)** onto `main` `a9f4121` (13k side panels): conflicts in `App.svelte`, `DesignPage.svelte` (props: both `widths` and `reveal` / `onRevealed`), `shortcuts.test.ts` (both tests kept), rule 08 (both rows merged), `system-map.md` Last verified (both entries), `findings.md` (13k's F-388..F-390 then 13g2's F-391..F-400; no ID clash), the overview and `stamp.json` (watched sections re-reviewed, diagram re-rendered). `runCommand`'s Copy now opens the panel through 13k's `PageKeys.toggleCommentsPanel` (the one toggle).
- **Implementation notes (2026-12-07, build attempt 1).**
  - `goTo.ts` takes all its effects as ports, but imports `NO_FOLDER_MESSAGE` from `hostFs.ts`, which imports `vscode`; `goTo.test.ts` mocks `vscode` (as `handleOpenArtboard.test.ts`) instead of moving the constant.
  - The palette command's `runGoTo` failures log `goTo`; the chrome's `panel:go-to` logs `panel.goTo` (one `goTo(pagesOnly, scope)` helper in `extension.ts` serves `vibeboard.goTo`, `vibeboard.openPage` without a page id and `onGoTo`).
  - `frameMessages.test.ts`'s type-pinned message lists changed in step 4 (the new types fail type-checking until listed); the system-map rows followed in step 5.
  - `runtimeSource.length` is 41,934 with the `go-to` row, under the 45,625 budget: no bump.
  - `diagram.json` unchanged: the Runtime map gained no node or edge, only labels on existing edges, and the diagram's labels ("snapshots, answers", "requests", the Commands node) still hold. `pnpm architecture:reviewed` recorded that review; `pnpm architecture:render` ran (re-rendered HTML).
  - `goToItems` is module-private (knip `--production` flags test-only exports); `goTo.test.ts` reads the items through `runGoTo`'s `pick` port.
  - `src/disk/__snapshots__/handoffCanvasHtml.test.ts.snap` updated: the exported canvas embeds the frame runtime, which gained the `go-to` row (the only snapshot change). No other `src/disk/` file changed.
  - `openArtboardPanel.test.ts` routes `panel:go-to` to `onGoTo` (and drops one with an extra key).
  - The reveal browser check asserts the frame is centred and the saved view moved (a first version that only checked "label in view" let probe 3 survive: focusing the off-screen stop scrolled it into view).
  - Browser tests: `ANYWHERE['go-to']` (G from the stop and from an Edit frame), the chord from an Edit frame and not from the chrome, G from an Interact frame, the three reveal cases and the seven `panel:command` cases plus the gated case, all in `keyboard.spec.ts`.
  - F-400 (commentsPanel "jumping to ..." flaky under parallel load) was not a 13g2 regression. Root cause: `jump` clicked the panel's jump button over the part of the 1400 px frame clipped by the stage, and right after the frame is created Chromium can route that click into the out-of-process frame (no pointer events in the chrome, focus moves to the iframe; the same click seconds later works). main 66224ee fails identically at the same rate under the same load. Fix (test-only): `jump` focuses the button and presses Enter, and returns the flash box read as soon as it shows.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":27769,"specSha256":"b470f7ddc8fddcbb44b0e35e656ac041a946a36d4fe74cf4880a22b50919ae81","branch":"refs/heads/feature/go-to-and-palette-commands","head":"a9f4121a99179d0e23959796386d4f5235b48761","baseRef":"refs/heads/main","baseCommit":"a9f4121a99179d0e23959796386d4f5235b48761","sourceTree":"76b1fcc6a8107dce7c63149d7c0804a784dc0b8c","landing":"local-merge","absentOptional":[]} -->

## Findings

### 13g2/F-391 [P3] closed - A reveal for a page that is not staged is held indefinitely

**File:** src/webview/App.svelte:107 (held on arrival), :58 (dropped only in `stagePage`)
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** If the held reveal's page never stages (the agent opens another page before a hidden panel shows, or the target page's refresh answers `ui:error`), App keeps it; the next time that page stages, maybe much later, it jumps, flashes and takes the stop. No disk write.
**Suggested fix:** On arrival, drop a `panel:reveal-frame` whose `pageId !== stage.pageId` (the outbox already sends the page's view first); change the browser test "a reveal before its page stages waits for the first committed view" to expect the drop, or keep the wait only for the committed view of the already-staged page.
**Resolution:** App.svelte keeps a `panel:reveal-frame` only when its `pageId` is the staged page, else drops it on arrival; the browser tests now are "a reveal right after its page stages waits for the first committed view" and "a reveal for a page that is not staged is dropped, even when that page stages next"; spec step 2, Data contracts and system-map updated (`pnpm architecture:reviewed`, diagram unchanged); checked by those two tests in `keyboard.spec.ts` (probe: holding every reveal fails the drop test). P3, no re-review.

### 13g2/F-392 [P3] closed - The `markHidden` wiring has no test

**File:** src/panel/openArtboardPanel.ts:209; src/panel/openArtboardPanel.test.ts:29 (`onDidChangeViewState: () => {}`)
**Found:** 2026-12-07 by /audit (scope: current; lenses: tests) (found by: both)
**Why it matters:** The one line that fixes lost posts to a hidden panel can be deleted with the suite green; only the outbox method is tested.
**Suggested fix:** Capture the view-state listener in the mock, fire it with `visible = false`, post a snapshot, assert nothing is posted until `artboard:ready`.
**Resolution:** `openArtboardPanel.test.ts` captures the view-state listener and `postMessage`; new test fires it with `visible = false`, posts a snapshot, asserts nothing posted until `artboard:ready`; checked by "a hidden panel holds a snapshot until the chrome posts artboard:ready again" (probe: removing the `markHidden` call fails it). P3, no re-review.

### 13g2/F-393 [P3] closed - `vibeboard.openPage` split and the separator mapping live untested in `extension.ts`

**File:** src/extension.ts:120-124, :153-158
**Found:** 2026-12-07 by /audit (scope: current; lenses: tests) (found by: both)
**Why it matters:** `isPageId(arg)` → open, else the pages-only Go to, is real logic in a file with no tests.
**Suggested fix:** Move the split into `src/commands/goTo.ts` (e.g. `openPageCommand(arg, ports)`) and add one Vitest; keep the `vscode` separator mapping as the thin wrapper.
**Resolution:** The split moved to `openPageCommand({ arg, openPage, goTo })` in `src/commands/goTo.ts`; `extension.ts` only wires it; checked by `goTo.test.ts` "Open Page: a page id opens it; anything else is the pages-only Go to" and `knip --production` in `pnpm verify`. P3, no re-review.

### 13g2/F-394 [P3] closed - Go to reads pages one after another

**File:** src/commands/goTo.ts:29-44
**Found:** 2026-12-07 by /audit (scope: current; lenses: performance) (found by: breaker)
**Why it matters:** Each `readCanvasView` reads and hashes every frame's HTML, and the loop awaits each page before the QuickPick shows. Within the `ponytail:` ceiling, but cheap to halve. The in-loop `workspaceRoot` guard is dead (`readSidebarPages` returns `[]` without a root).
**Suggested fix:** `Promise.all` over the rows, keeping per-page try/catch and project order; drop the dead guard.
**Resolution:** `readGoToPages` returns the sidebar's error row first, then reads every page with `Promise.all` (per-page try/catch, project order kept); the in-loop root guard became one early return that exists for types only; checked by `goTo.test.ts` "a page whose read fails keeps its row, lists no frames and is logged" and "the sidebar’s error row becomes the read error". P3, no re-review.

### 13g2/F-395 [P3] closed - Palette mode commands toggle instead of set

**File:** src/webview/pageKeys.svelte.ts (`runCommand` → `handleChooseMode` → `pressedMode`)
**Found:** 2026-12-07 by /audit (scope: current; lenses: quality) (found by: literalist)
**Why it matters:** "Edit Mode" run while already in Edit returns to Interact, as pressing `E` again does. Spec-conformant ("runs what its key runs"), but a palette title reads as "set". Needs Bombic's call.
**Suggested fix:** Either record "a mode command toggles like its key" in the spec defaults, or have `runCommand` skip a mode command when the mode already equals its target (one line) and add one browser assertion.
**Resolution:** Bombic decided set: `PageKeys.runCommand` does nothing for `mode-<current mode>`; keys keep toggling; recorded in the spec's Notes for the AI defaults and rule 08; checked by "13g2: a palette mode command sets its mode; run twice it stays" (probe: without the guard it fails). P3, no re-review.

### 13g2/F-396 [P3] closed - Rule 08 catalog misses `shortcutApplies`, `forwardOnly` and App's held reveal

**File:** .claude/rules/08-svelte-chrome.md (the `shortcuts.ts`, `forwardKeys.ts` and `App.svelte` rows)
**Found:** 2026-12-07 by /audit (scope: current; lenses: quality) (found by: literalist)
**Why it matters:** The next agent may add a twin applies rule or miss that `forwardOnly` matchers are dropped from `SHORTCUTS`.
**Suggested fix:** Name `shortcutApplies` (shared by `matchShortcut` and `PageKeys.runCommand`), the `forwardOnly` filter, and "the held `reveal` (13g2)" in App's row.
**Resolution:** Rule 08 names `shortcutApplies` (shared by `matchShortcut` and `PageKeys.runCommand`), the `forwardOnly` filter in `SHORTCUTS`, and App's held `reveal` (13g2); checked by `pnpm verify` (agent rules check). P3, no re-review.

### 13g2/F-399 [P3] closed - Flaky comment-jump flash test under load

**File:** tests/browser/commentsPanel.spec.ts:800 ("jumping to a target taller than the stage at 200% zooms out until it fits")
**Found:** 2026-12-07 by the 13g2 final browser run
**Why it matters:** Failed once in a full parallel run (`[data-cd-flash]` not visible within 5 s, test took 9.2 s), passes 6/6 alone. The flash lives `JUMP_FLASH_MS`, so a loaded run can miss the window. 13g2 does not change the flash wiring (only a comment line). Together with F-398 and the fixed 13g1 `pickedSelector` race, full runs are red at random.
**Suggested fix:** Same `/fix` as F-398: assert the flash with a captured attribute or a longer-lived marker instead of racing its timer.
**Resolution:** Root-caused in F-400: the flash timer was not the cause; the jump click landed in the frame.

### 13g2/F-400 [P3] closed - Comment-jump tests click into the clipped frame under the panel

**File:** tests/browser/commentsPanel.spec.ts (`jump`; the four "jumping to ..." tests)
**Found:** 2026-12-07 by the 13g2 stress repro (`--grep "jumping to" --repeat-each 8 --workers 5`: 6/32 failed twice)
**Why it matters:** `jump` clicked the panel item's jump button with the mouse. The 1400 px jump frame runs on under the comments panel (stage clip at x 960, iframe 40..1440 or 40..2840 at 200%), and for a while after the frame is created Chromium routes a click there into the out-of-process frame: event logging showed no pointerdown/click in the chrome, a window blur to the iframe about 700 ms later, and the same click 5 s later reaching the button and flashing. Not a 13g2 regression: commentsPanel.spec is unchanged by 13g2, and main 66224ee fails the same way at the same rate under the same load (instrumented 5/128 there vs 8/128 on 13g2; plain 2/96 vs 5/96; load average 15 to 22). The earlier 32/32 vs 6/32 was run-to-run noise.
**Suggested fix:** Activate the jump button without hit-testing; read the flash box inside `jump` so later reads never race `JUMP_FLASH_MS`.
**Resolution:** Fixed: `jump` focuses the button and presses Enter (the button's click handler runs as for a click), then returns the flash box read right after it shows; the four tests compare that box. The stale "panel opens before the frame exists" comment on `openJumpStage` is gone (that ordering never prevented it). Checks: stress command 0 failed in 4 consecutive runs (128/128, load average up to 94; with Enter alone, before the box read moved into `jump`, 1 of 224 failed); keyboard.spec `--grep 13g2` 11 passed; full `pnpm test:browser` 348 passed, 0 failed (256 skipped: gallery shots), exit 0; `pnpm verify` exit 0 (1,326 passed, 36 skipped). No product change: a real click lands in this window only during frame creation under heavy load. Re-scored P1 → P3 by the orchestrator: test-only flake also present on main (main 2/96, 5/128 under the same load), no product defect. P3, no re-review.

## Try it now

Open the Vibeboard panel (F5 on `fixtures/dev-workspace`, then **Vibeboard: Open Artboard**) on a workspace with two pages and a few frames.

1. Click the canvas and press **G**, or **Cmd/Ctrl+Shift+O** while the panel has focus: a QuickPick lists pages first, then frames as `Frame · Page`. Pick a frame on the other page: that page opens, the frame pans into view and flashes.
2. Switch to Edit, click into a frame, then press the chord: the same QuickPick opens, once.
3. Cmd/Ctrl+Shift+P with the panel active: "Vibeboard: Fit All", "Interact / Edit / Comment Mode", "Toggle Comments Panel", "Copy Open Comments for Agent", "Keyboard Shortcuts" are listed; run "Edit Mode" twice: it stays in Edit. Focus a text editor: those commands are gone, and Cmd/Ctrl+Shift+O is Go to Symbol again.
4. "Vibeboard: Open Page" from the palette lists pages only.
5. Put the panel tab in the background, run Go to and pick a frame: when the tab shows, the frame is revealed.

Wrong result: two QuickPicks from one chord, a palette mode command that toggles back to Interact, panel commands listed while a text editor is active, or a frame jump that lands on the wrong page.
