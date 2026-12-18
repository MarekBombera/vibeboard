# Findings

> **Generated file.** The findings ledger: review findings raised by `/audit`
> against the work in progress, each with a durable ID, severity (P0-P3), and
> status. `/implement` marks repaired findings `fixed`, a later `/audit` pass
> moves them to `closed`, and `/complete` refuses to land while any P0 or P1
> finding is `open` or `fixed`, then archives resolved findings with the work
> and resets this file.

### F-34 [P3] closed - One picking.spec hover timeout under a 4x parallel repeat

**File:** tests/browser/picking.spec.ts:167 ("Comment mode: both frames hover…")
**Found:** 2026-11-29 by /implement parallel repeat run
**Why it matters:** A single 5 s timeout waiting for a `cd:hover` message, once in about 2,800 branch runs (passes 30/30 alone, 1,896/1,896 in two later 4x repeats); `main` passed 924/924 in one 4x repeat. The test opens via `openPickingStage`, which already waits for both frames to reveal; no causal path from this change is known.
**Suggested fix:** None yet: watch for a recurrence; if it repeats, trace whether the hover is posted before `cd:mode` reaches the frame under load.
**Resolution:** Dual re-review (Opus) traced the hover path: no causal link from this diff (concealed class and pointer-events drop in the same style recalc as the report; no width change or reload in that test; cd:mode and hover routing untouched). Stays unverified. Fixed on fix/flaky-browser-tests (2026-12-07): a race in the test. It moved the pointer once; a hover needs the frame to see a move outside Interact, and every `cd:mode` cancels a pending hover, so a move landing before the toggle's `cd:mode` never posts. `hoverUntilPosted` nudges the pointer until a new hover posts. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: `hoverUntilPosted` nudges until a new cd:hover (picking.spec:102-112).

### F-64 [P3] unverified - Windows subst drive may realpath to a UNC path Claude does not key

**File:** src/host/agentConnectView.ts:118
**Found:** 2026-12-01 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** If Node's `realpath` maps a `subst` drive to a UNC path while Claude Code keys local entries by its own cwd form, a local entry is not found and reads as `none`; Reconnect would then not remove it and `claude mcp add` would still succeed at user scope (local wins).
**Suggested fix:** Probe Claude Code on Windows with a subst drive (spec Facts recipe); follow its keying.
**Resolution:** Lead only; needs a Windows machine. 2026-12-14 check (Sonnet 5.5 high, against main 782130a): still unverified: needs a Windows `subst` drive to see how Claude keys the folder.

### F-66 [P3] closed - Oracle property test timed out once in a full `pnpm verify`

**File:** src/webview/frame/selectorMatch.oracle.test.ts:142
**Found:** 2026-12-02 by /audit independent review (scope: current; lenses: all; outside the 12d delta)
**Why it matters:** The first `pnpm verify` of this review failed on `selectMatches agrees with happy-dom on random simple trees` with Vitest's default 5 s timeout (84 worker files in parallel); it passed alone in about 1 s and on the immediate full rerun (1072/1072). The 12d delta does not touch this file or `selectorMatch.ts`. A recurrence would make the Verify gate flaky at `/complete` and in CI.
**Suggested fix:** None yet: watch for a recurrence; if it repeats, give this property test an explicit timeout or a fixed `numRuns`.
**Resolution:** Fixed on fix/flaky-browser-tests (2026-12-07). V8 keeps every `WeakRef` target made in a job alive until the job ends, and happy-dom makes WeakRefs per parsed document, so the 500 synchronous runs retained all 500 documents (about 95 MB). The property is now async and yields one macrotask per run: peak heap 38 MB, 123 ms; same `numRuns`, no timeout change. No counterexample in 30,000 cases. Recurred 2026-12-08 during the 13m audit fix pass, only with the machine at load 24-38 (another worktree's browser suite and a game running): timed out at 5 s in two parallel `pnpm verify` runs, passed alone and serially, and the next full `pnpm verify` was green. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: asyncProperty yields each run (selectorMatch.oracle.test.ts:143-161).

### F-76 [P3] unverified - Cursor can drop a new panel, and the move would take the active code file

**File:** src/host/handleOpenArtboard.ts:17
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Cursor's `$createWebviewPanel` returns early while `shouldBlockNewPanelsFromPoppingUpIfTimeIsLessThan` is set (up to 10 minutes during its first-run import of VS Code settings, plus 20 s). The extension still holds a panel that reports active, so **Open in new window** in that window would move the user's active code file. Plain Open already leaves an invisible panel there (existing behavior).
**Suggested fix:** Check `vscode.window.tabGroups.activeTabGroup.activeTab` (a `TabInputWebview` whose `viewType` ends in the artboard view type) before the move.
**Resolution:** Lead only: first-run import window only, read from Cursor's bundled code, not reproduced. Marked `ponytail:` at the wait with that upgrade path. 2026-12-14 check (Sonnet 5.5 high, against main 782130a): still unverified: needs Cursor's first-run import with a new panel.

### F-77 [P3] closed - Close-out nits: timeout test bound, entry-point wording, V7 and D2 text

**File:** src/host/handleOpenArtboard.test.ts:171; blueprint/project-plan.md:68; blueprint/context/project-overview.md:83; blueprint/context/current-feature.md (D2, V7)
**Found:** 2026-12-06 by /audit close-out review (scope: current; lenses: quality, tests) (found by: both)
**Why it matters:** The 1 s test passed for any timeout up to 1000 ms; "Open in new window (sidebar or Command Palette)" used the button label for the palette command; V7 still named a D6 "fallback" that is now the design; one over-long D2 line.
**Suggested fix:** Advance 999 ms and assert no log, then 1 ms; name both entry points; reword V7; wrap D2.
**Resolution:** Fixed as suggested; handler tests 7/7. Not re-reviewed (Bombic: done after this round); does not block `/complete` (P3). 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: 999 ms / 1 ms bound (handleOpenArtboard.test.ts:175-177); both entry points named.

### F-225 [P3] closed - Architecture diagram cannot cite reloadFromDisk.ts until it is on main

**File:** docs/architecture/diagram.json (Commands component sources)
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The spec asked the Commands card to cite `src/commands/reloadFromDisk.ts`; `render-architecture.mjs` validates cited paths at the merge base with `origin/main`, so a new file fails the render until it lands. The sublabel names Reload; the source citation is a post-merge follow-up that would otherwise be lost when the spec is archived.
**Suggested fix:** After 13h is on `origin/main`: swap one Commands source for `src/commands/reloadFromDisk.ts` ("Reload from Disk"), `pnpm architecture:render`, review, `pnpm architecture:reviewed`.
**Resolution:** Still open after 13h landed on local main (2026-12-06): the render checks cited files against `origin/main`, which lacks the file until main is pushed. The Commands sublabel now reads "Open, Export, Reveal, Reload" (12f's "New window" stays on the `open, or open in a new window` edge; the longer sublabel failed the readability check). Fixed on fix/flaky-browser-tests (2026-12-07): the file is on `origin/main` (91dd221); the Commands card cites `src/commands/reloadFromDisk.ts` ("Reload from Disk") in place of `command ids`, rendered, gate green. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: diagram.json:104 cites reloadFromDisk.ts.

### F-229 [P3] closed - Chart labels and the spec test plan still read as before the repairs

**File:** blueprint/context/system-map.md (9e and 9i charts, the `adoptEditAnswer` lines); blueprint/context/current-feature.md (Testing, Step 2)
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Both charts said "no reload" right above the new conditional reload block, and the Step 2 test plan named `isDraftOutdated` / `blockedTargetCopy` as test surfaces after they went module-private.
**Suggested fix:** Reword both labels; point the plan line at `popoverStatus`.
**Resolution:** Labels now read "no reload unless a reload post rebuilt it (13h)"; the Step 2 line says the cases run through `popoverStatus`. Docs only. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: both charts read the 13h reload wording.

### F-253 [P2] unverified - `document.hasFocus()` with Cursor's out-of-process frames

**File:** src/webview/pageKeys.svelte.ts:229
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Every forwarded id needs `activeElement === iframe && document.hasFocus()`. If the chrome's `hasFocus()` is false while a cross-process frame holds focus, C, Esc and undo from frames stop working in Cursor, and rung 6 leaves a keyboard user stuck in an Interact design. Playwright runs frames in-process and cannot show it.
**Suggested fix:** Step 9 F5 check; on a fail, drop `hasFocus()` for non-history ids (spec change before `/complete`).
**Resolution:** Pending Bombic's F5 (step 9). The re-review adds: shipped 9f frame undo checked only `activeElement`, so step 9 must test undo from a focused Edit frame too, and that `focusStop`'s reveal (`:focus-visible` after a key in an out-of-process frame) pans in Cursor. 2026-12-14 check (Sonnet 5.5 high, against main 782130a): still unverified: needs F5 in Cursor (out-of-process frame focus).

### F-254 [P3] closed - The zoom select advertises keys it does not take while focused

**File:** src/webview/Toolbar.svelte (zoom `<select>`)
**Found:** 2026-12-06 by /audit (scope: current; lenses: quality) (found by: breaker)
**Why it matters:** Its `title` and `aria-keyshortcuts` list `+ / − / ⇧0` (the spec's control map), but a focused select is zone `overlay`, so those keys go to the select's type-ahead instead.
**Suggested fix:** None needed if `aria-keyshortcuts` is read as "keys that do this from the page"; otherwise drop the attribute from the select (spec change).
**Resolution:** Kept as the spec's control map requires; a lead for Bombic's F5 / screen-reader pass. 2026-12-14 check (Sonnet 5.5 high, against main 782130a): confirmed. A focused select is text entry (`isTextEntry`, commentPicker.svelte.ts:44-46), so zone overlay and `matchShortcut` returns undefined (shortcuts.ts:266): the zoom select's `aria-keyshortcuts` (Toolbar.svelte:56-61) advertises keys it never takes. keyboard.spec:631-665 pins the attribute. Fix: drop `aria-keyshortcuts` on that select (keep `title`) and relax the test row, or document the mismatch. 2026-12-15 fix/stale-frame-copy-error-and-zoom-keys: the zoom select keeps its `title` and drops `aria-keyshortcuts` (Toolbar.svelte), a deliberate change from the 13g1 control map; keyboard.spec 'every mapped control...' asserts it has none. P3, no re-review.

### F-255 [P3] closed - The focus fallback could jump to an unrelated, off-screen stop

**File:** src/webview/Stage.svelte:169
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** `focusViewport` (thread closed by an agent update, a pin that cannot take focus, the panel or inspector unmounting) moved focus to the stop label even when that frame was off-screen and unrelated, so the next arrow key could nudge it and write `frame:place`.
**Suggested fix:** Use the stop only when it is in view.
**Resolution:** `focusViewport` focuses the stop only when its label is inside the viewport, else the viewport. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: `focusViewport` focuses the stop only when its label is fully in view (Stage.svelte:228-241).

### F-256 [P3] closed - Edit mode reference still missed the new keys

**File:** docs/edit-mode.md:9
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: both)
**Why it matters:** It named only ↑ / ↓, not ← / → siblings or ↓ descending, nor Esc reverting a text box, nor the any-mode undo rule.
**Suggested fix:** One clause each.
**Resolution:** Lines 9, 22 and 44 updated; the system-map undo sequence and the Comment-mode `cd:key {escape}` were updated too (F-243 residual). 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: docs/edit-mode.md:9, :26, :58.

### F-257 [P3] invalid - Esc in an inspector colour swatch did nothing

**File:** src/webview/pageKeys.svelte.ts:216
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** The swatch is text entry (zone overlay) but carries no `data-cd-field`, so the field revert never ran on a control that previews into the same draft.
**Suggested fix:** Resolve the field through the Field wrapper.
**Resolution:** The revert finds the field via `[data-cd-inspector] .field` then its `[data-cd-field]` (Field.svelte untouched). 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): invalid: the native swatch was replaced by the themed ColorPicker (fe6fbb7), whose popover takes Escape itself (ColorPicker.svelte:17-19, :215-224); the path cannot occur.

### F-258 [P3] closed - Closing the sheet could return focus to a removed element

**File:** src/webview/pageKeys.svelte.ts:274
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** If what had focus was removed while the sheet was open, focus fell to body.
**Suggested fix:** Fall back to the stage when the element is gone.
**Resolution:** `closeSheet` focuses the saved element only when it is connected, else `focusViewport()`. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: `closeSheet` checks `isConnected` (pageKeys.svelte.ts:321-330).

### F-259 [P3] closed - Two tests asserted less than their titles

**File:** tests/browser/keyboard.spec.ts:265, src/webview/shortcuts.test.ts:89
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: tests) (found by: breaker)
**Why it matters:** "An Interact frame forwards only C and Escape" checked a label that a forwarded N could never focus; a unit test named an applies-when rule but proved code precedence.
**Suggested fix:** Assert the frame keeps focus; rename the unit test.
**Resolution:** The browser test asserts frame c keeps focus after `e` and `n`; the unit test is "a code row wins over a character row on the same key". 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: keyboard.spec:293-305; shortcuts.test renamed.

### F-260 [P3] closed - Minor drift: redundant width lookup and a misplaced comment

**File:** src/webview/Stage.svelte:293, src/webview/shortcuts.ts:51
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: quality) (found by: literalist)
**Why it matters:** Each label re-found its frame for a width the label already has; the capture-phase comment sat over the whole meta table.
**Suggested fix:** Use `label.width`; move the comment onto undo / redo.
**Resolution:** Done. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: labels use `label.width`; comment moved to undo/redo.

### F-261 [P3] closed - `revealFrame` centred the frame without its label and without a viewport guard

**File:** src/webview/canvasState.svelte.ts:370
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: both, as leads)
**Why it matters:** On a frame that just fits, N could leave the focused stop label (24 px above the frame) off-screen; an unmeasured viewport (0 px) would commit a view centred on nothing (`jumpView` guards this, `revealFrame` did not).
**Suggested fix:** Reveal the frame plus its label band; return on a 0 viewport.
**Resolution:** Both done (the label's top comes from `CanvasState.layout`, so the embedded stage geometry is unchanged); the N / Shift+N browser test now checks the frame-plus-label box is centred. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: `revealFrame` guards the viewport and centres frame plus label (canvasState.svelte.ts:541-563).

### F-262 [P3] unverified - Cmd/Ctrl+Z on a non-text control in an overlay in Edit now reaches the editor

**File:** src/webview/pageKeys.svelte.ts:170
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Shipped 9f took Cmd/Ctrl+Z in Edit everywhere outside text fields; now a focused Pages menu row, thread button or the sheet is zone overlay, so the key goes on to the workbench. It matches the spec's zone (a), but VS Code's own undo could then act on an editor.
**Suggested fix:** Check at F5 what the workbench does with it; if harmful, take undo / redo in capture before the overlay check in Edit.
**Resolution:** Lead for Bombic's F5 (step 9). 2026-12-14 check (Sonnet 5.5 high, against main 782130a): still unverified: the key does reach the workbench (shortcuts.ts:266, pageKeys.svelte.ts:200-203); whether its undo does harm needs F5.

### F-263 [P3] unverified - One stage.spec label-drag timeout in a full browser run

**File:** tests/browser/stage.spec.ts:441 ("a posted request names the page of the last canvas:updated")
**Found:** 2026-12-06 by /implement full browser run (13g1)
**Why it matters:** One 5 s timeout waiting for the drag's `frame:place` in one of three full `pnpm test:browser` runs; it passed 5/5 alone and in the next full run (302/302). Label pointerdown now also focuses the stop (`onStopFocus`); `revealFocused` skips non-`:focus-visible` focus, so no causal path is known.
**Suggested fix:** None yet; if it recurs, trace whether a stop-focus pan lands between pointerdown and the first move.
**Resolution:** Investigated on fix/flaky-browser-tests (2026-12-07), not reproduced: 0 failures in 80 (8 workers, 6 CPU burners) and 120 (10 workers, 10 burners) repeats, and the whole stage and picking specs x4 under load 204/204. The page-2 remount's fit view was already applied when the test reads the label (probe, 30/30 under load). It recurred once in the addendum's 1-worker x30 repeat (6th test of the run, no load; `frame:place` never posted), but 400 further instrumented runs (label box, hit element, layer transform, concealed count before and after the drag) never failed, so the miss could not be attributed. No race found in the waits; stays unverified. 2026-12-14 check (Sonnet 5.5 high, against main 782130a): still unverified: no code race found; needs repeated full runs under load.

### F-306 [P3] unverified - Get Started falls back only when the walkthrough command throws

**File:** src/commands/getStarted.ts
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** If Cursor's `workbench.action.openWalkthrough` resolves without showing anything, the user sees nothing and the README fallback never runs.
**Suggested fix:** The spec's Step 4 F5 check in Cursor decides; if it does not render, add the `vscode.cursor?.mcp` step 0 to go straight to the README.
**Resolution:** Pending Bombic's batched F5. 2026-12-14 check (Sonnet 5.5 high, against main 782130a): still unverified: needs F5 to see whether openWalkthrough resolves without showing anything.

### F-341 [P3] closed - One editMode.spec border-style select timeout in a full browser run

**File:** tests/browser/editMode.spec.ts:1420 ("an out-of-list value shows as an extra option and choosing it posts nothing")
**Found:** 2026-12-07 by /complete full browser run (13b, load average about 17)
**Why it matters:** `selectOption('none')` waited 30 s with "did not find some options" in one of three full `pnpm test:browser` runs; it passed 8/8 alone and in the next full run. 13b does not touch the inspector or edit mode, so no causal path is known.
**Suggested fix:** None yet; if it recurs, check whether the field rendered for an earlier pick when the select was read.
**Resolution:** Root cause (fix/flaky-browser-tests): a race in the test. Choosing `none` previews it, the frame re-posts the pick, `none` is now the computed value and the extra option drops (product behaviour). The second `selectOption(extra)` (not the `'none'` call) passed only when it ran before that re-post. A probe that waits for the re-post fails every time with the logged error. The test now chooses the extra option first (posts nothing), then `none` (one post). 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: editMode.spec:1443-1458 asserts no post, then one.

### F-295 [P3] closed - Moving every placed frame to the end reordered export and handoff group folders

**File:** src/disk/canvasLayout.ts (`placeCanvasFrame`)
**Found:** 2026-12-07 by fresh review (Opus medium), fix/starter-frame-and-codex-routing
**Why it matters:** The first F-294 build moved even a stored target to the end, so a label-only `place_frame` or an unmoved drag reordered `canvas.json`; export section order follows it and `assignGroupFolders` hands out `-2` suffixes in first-seen order, so two groups sharing a slug could swap folders between exports.
**Suggested fix:** Keep a stored target in its slot; append only a target with no stored entry.
**Resolution:** Fixed 2026-12-07: a stored target is updated in place; test "place keeps a stored target in its slot". 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: stored target replaced in its slot (canvasLayout.ts:146-151) with a test.

### F-296 [P3] closed - "Placed frame draws on top" holds only after the panel reloads

**File:** src/disk/canvasLayout.ts (comment), blueprint/context/current-feature.md, findings F-294
**Found:** 2026-12-07 by fresh review (Opus medium), fix/starter-frame-and-codex-routing
**Why it matters:** An open panel keeps first-seen frame order (`mergeCanvasFrames`, Stage.svelte), so the disk order F-294 writes changes z-order only on the next panel load; the records claimed more.
**Suggested fix:** Reword the records, or paint in posted order in the chrome (13f).
**Resolution:** Fixed 2026-12-07 in the records and comment; live z-order left to 13f. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: comment scopes draw-on-top to a page load (canvasLayout.ts:121-125).

### F-361 [P2] closed - Delete/rename in-flight guard has no Vitest case

**File:** src/webview/frameActions.svelte.ts (startRename, submitRename, deleteFrame, undoDelete)
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The spec puts the in-flight rule in the pure module with a Vitest no-op test and aims the probe there; shipped, the guard is one `request !== undefined` check per entry point in the runes class, proven only by the local browser spec.
**Suggested fix:** Move it to `frameActions.ts` with a test, or record the deviation and retarget the probe.
**Resolution:** Deviation recorded in the spec Notes (a one-line check per entry point is no rule module); the probe targets `frameActions.spec.ts` "Delete posts frame:delete with the hash…" (a second Delete posts nothing). 2026-12-14 re-review (Sonnet 5.5 high, against main 24ad83c): closed: one in-flight guard in startRename, submitRename, deleteFrame, undoDelete (frameActions.svelte.ts:103, 120, 162, 177); frameActions.spec:125-135 asserts one frame:delete.

### F-362 [P2] closed - Step 3 and Step 5 F5 checks not recorded

**File:** blueprint/context/current-feature.md
**Found:** 2026-12-07 by /audit (found by: literalist)
**Why it matters:** 13l-D3 depends on the native title menu showing in Cursor; nothing recorded it as checked or pending.
**Suggested fix:** Record the F5 list and its state.
**Resolution:** F5 list recorded in the spec Notes as pending Bombic's batched F5 (before `/complete`). 2026-12-14 re-review (Sonnet 5.5 high, against main 24ad83c): closed: the six-item F5 list is recorded (13l archive :214-221). The F5 run itself is still pending in Bombic's batched F5.

### F-363 [P3] closed - lastExport survival and the sorted next active id untested

**File:** src/disk/frameDelete.test.ts
**Found:** 2026-12-07 by /audit (found by: literalist)
**Why it matters:** Step 1 "Done when" names both; only two artboards were used and the manifest was blanked.
**Suggested fix:** Seed `lastExport` and more ids; assert both.
**Resolution:** New test: `beta` plus a directory `alpha.html`; deleting the active `hero` activates `beta` and keeps `lastExport` byte-equal. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: frameDelete.test.ts:142-160 (passes).

### F-364 [P3] closed - `isDeletedFrameName` not shipped

**File:** src/disk/layout.ts, src/disk/frameDelete.ts
**Found:** 2026-12-07 by /audit (found by: literalist)
**Why it matters:** Spec names the helper; restore uses `DELETED_FRAME_NAME_PATTERN.exec` for its groups.
**Suggested fix:** Record the deviation.
**Resolution:** Recorded in the spec Notes. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: deviation recorded in the 13l archive :206.

### F-365 [P3] closed - `framesChanged` takes no `ids`

**File:** src/webview/frameActions.svelte.ts
**Found:** 2026-12-07 by /audit (found by: literalist)
**Why it matters:** Spec signature drift; the class reads `canvas.frames` itself.
**Suggested fix:** Record the deviation.
**Resolution:** Recorded in the spec Notes. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: recorded in the 13l archive :205; `framesChanged()` takes no args.

### F-366 [P3] closed - `nextActiveId` could pick a non-file `.html` entry

**File:** src/disk/frameDelete.ts (nextActiveId)
**Found:** 2026-12-07 by /audit (found by: literalist)
**Why it matters:** A directory or symlink named `x.html` could become the active id; `scanArtboards` skips them.
**Suggested fix:** Filter on `layoutEntryKind === 'file'`.
**Resolution:** Filter added; covered by the F-363 test (a directory `alpha.html` is skipped). 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: `nextActiveId` takes only file entries (frameDelete.ts:85-101).

### F-367 [P3] closed - First-run state flashes between a last-frame restore and its snapshot

**File:** src/webview/DesignPage.svelte (stageEmpty)
**Found:** 2026-12-07 by /audit (found by: literalist)
**Why it matters:** The toast closes on the restore answer before the snapshot lists the frame.
**Suggested fix:** Keep the stage up while the restore settles.
**Resolution:** `FrameActions.restoreSettling` (true until the next snapshot) keeps `stageEmpty` false. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: `stageEmpty` waits for `restoreSettling` (DesignPage.svelte:359-363).

### F-368 [P3] closed - "Restoring…" button keeps the Undo accessible name

**File:** src/webview/DesignPage.svelte
**Found:** 2026-12-07 by /audit (found by: literalist)
**Why it matters:** A screen reader announced "Undo delete of X" on a button showing "Restoring…".
**Suggested fix:** Swap the aria label while restoring.
**Resolution:** `actionAriaLabel` is "Restoring…" while the restore is in flight. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: aria label is Restoring… in flight (DesignPage.svelte:636-638).

### F-369 [P3] closed - project-overview disk tree lacks the frame bundle

**File:** blueprint/context/project-overview.md
**Found:** 2026-12-07 by /audit (found by: literalist)
**Why it matters:** Agents reading the overview miss `deleted/frame-<pageId>-<stamp>-<id>/`.
**Suggested fix:** Add the line.
**Resolution:** Line added. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: overview disk tree lists the frame bundle (project-overview.md:52).

### F-372 [P3] closed - A failed Undo drops focus to body and can freeze the next toast's timer

**File:** src/webview/frameActions.svelte.ts (handleAnswer)
**Found:** 2026-12-07 by /audit (found by: breaker)
**Why it matters:** The focused Undo button unmounts with no `focusout`, so `#focused` stayed true and the next Undo toast never timed out.
**Suggested fix:** Reset the holds on every answer; move focus to Dismiss.
**Resolution:** Holds reset on every answer; focus that was in the toast goes to Dismiss when the toast stays. Browser assertion added. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: `handleAnswer` resets holds and moves focus to Dismiss (frameActions.svelte.ts:202-222).

### F-373 [P3] closed - Restore could unlink the restored HTML's own meta

**File:** src/disk/frameDelete.ts (restoreArtboard)
**Found:** 2026-12-07 by /audit (found by: breaker)
**Why it matters:** After a failed post-commit meta move, the meta left in `artboards/` belongs to the deleted HTML; restore deleted it and reset title and generation.
**Suggested fix:** Unlink only when its hash differs from the restored HTML.
**Resolution:** `metaMatchesHtml` keeps a matching meta; test covers keep and drop. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: unlinks meta only when it does not match (frameDelete.ts:104-115, :393-402).

### F-374 [P3] closed - A vanished bundle HTML answered "page not found"

**File:** src/disk/frameDelete.ts (restore copyFile)
**Found:** 2026-12-07 by /audit (found by: breaker)
**Why it matters:** `ENOENT` from the copy meant the bundle went, not the page (checked just before).
**Suggested fix:** Map to "can no longer be restored".
**Resolution:** Mapped to `notRestorable()`; restore first re-makes a missing `artboards/` (`makeLayoutDir`, symlink refusal), so ENOENT can only mean the bundle went (delta re-check). 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: re-makes artboards/ and maps ENOENT to not-restorable (frameDelete.ts:363-379).

### F-375 [P3] closed - Blur resent a refused rename

**File:** src/webview/frameActions.svelte.ts, src/webview/Stage.svelte
**Found:** 2026-12-07 by /audit (found by: breaker)
**Why it matters:** Each focus-and-blur sent the same invalid name again; the field never closed on blur.
**Suggested fix:** On blur, cancel a draft the host just refused.
**Resolution:** `blurRename`: an unchanged refused draft closes the field. Browser assertion added. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: `blurRename` cancels a refused draft (frameActions.svelte.ts:140-147).

### F-376 [P3] closed - A delete's pending focus move could fire much later

**File:** src/webview/frameActions.svelte.ts (framesChanged)
**Found:** 2026-12-07 by /audit (found by: breaker)
**Why it matters:** If the id came back before a snapshot dropped it, the move waited for any later removal.
**Suggested fix:** Expire it.
**Resolution:** A delete waits through at most one snapshot that still lists its frame. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: pending focus starts at `waits: 1` (frameActions.svelte.ts:231).

### F-381 [P3] closed - pages.spec clickTitle can click a remounted frame before it applies the mode

**File:** tests/browser/pages.spec.ts (`clickTitle`; "a new draft on B replaces A's slot, and B's request names B")
**Found:** 2026-12-07 by /fix stress repro (8 workers, 6 CPU burners)
**Why it matters:** A new frame document starts in Interact and picks only after the `cd:mode` chrome sends back on its `cd:ready`. `stagePage` waits for the reveal (height report), which does not prove the mode landed; under load the click is an Interact click, no `cd:pick` comes, and the pick poll times out.
**Suggested fix:** Before clicking, move the pointer over the title until the current document has posted a `cd:hover` (only posted outside Interact), as picking.spec's reload test does.
**Resolution:** Fixed as suggested (`hoveredSinceReady` in `clickTitle`). Superseded by the F-383 product fix: a new document starts in the carried mode, so `clickTitle` clicks after `stagePage`'s reveal again (the hover nudge is gone). 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: superseded by F-383; clickTitle clicks after the reveal (pages.spec:132-139).

### F-382 [P3] closed - pages.spec clicks pins and the thread before the frame's anchor answer moves them

**File:** tests/browser/pages.spec.ts (`openPageA`; "only the first page after a reload gets the saved thread back")
**Found:** 2026-12-07 by /fix stress repro (8 workers, 6 CPU burners)
**Why it matters:** Until the frame's `cd:anchor-rects` answer lands, a pin and a thread open on it sit at the stored rect, then jump. `openPageA` and the post-reload comment post did not wait for it, so `openThread`'s pin click or the thread's Close click could miss ("thread still visible", "thread not found"). The pins and comments-panel specs already wait for that answer.
**Suggested fix:** Wait for the staged page's anchor answer after posting its list.
**Resolution:** Fixed: `untilAnchorsAnswered` polls until the current document's latest answer (messages since its `cd:ready`) names exactly the posted ids. `openPageA` and the post-reload post wait through `postStagedComments`; the sibling "a reload that stages B restores B's thread" test (list posted before the stage) waits after `stagePage(B)`, as the /audit reviewer found. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: `untilAnchorsAnswered` / `postStagedComments` used on every path (pages.spec:105-130, :364, :393).

### F-383 [P3] closed - A frame can be revealed before it applies the carried mode

**File:** src/webview/frame/runtime.ts:164; src/webview/commentPick.ts (`applyPickMessage`, `cd:ready`)
**Found:** 2026-12-07 by /fix root-causing F-381
**Why it matters:** A remounted or reloaded frame posts `cd:ready` at script run, chrome answers with `cd:mode`, and the frame is revealed on its first height report (load + 100 ms). Only under heavy starvation can the reveal beat the mode; a user click in that window goes to the design as an Interact click. Not seen outside the stress repro.
**Suggested fix:** None proposed: the window needs starvation. If it ever matters, conceal until the frame echoes the mode, or carry the mode in the stamped document.
**Resolution:** Fixed on fix/flaky-browser-tests (2026-12-07) by carrying the mode: `stampArtboardHtml` puts the chrome's mode on the runtime script (`data-cd-mode`, read before any design script), so a new document starts in it; `Frame.svelte` stamps it untracked (a mode change never reloads). Covers reloads of a revealed frame too, which a reveal gate would not. Ceiling (`ponytail:`): a pick made before the `cd:ready` answer is forgotten by that answer while chrome keeps it. Test: picking.spec "a new frame starts in the current mode before any cd:mode reaches it". 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: mode stamped on the runtime script (stampArtboardHtml.ts:180, runtime.ts:155-160).

### F-384 [P3] unverified - stage.spec height-at-measured-width test failed once in a full run

**File:** tests/browser/stage.spec.ts ("a height is saved at the width the frame measured it at, not the stored width")
**Found:** 2026-12-07 by 13l full browser run (passed 3/3 alone); logged by fix/flaky-browser-tests
**Why it matters:** A flaky gate test makes `pnpm test:browser` untrustworthy at `/complete`.
**Suggested fix:** None yet: if it recurs, keep the failure log (which wait timed out) and trace from there.
**Resolution:** Investigated, not reproduced: 0 failures in 80 and 120 stress repeats (6-10 burners, 8-10 workers). The frame stored at 400.6 px reports width 401 at every stage zoom (probe at 10 scales), so no second report re-labels the saved width; every webview state writer reads the record fresh (no lost update). The test's only waits are the first report and the state save, both 5 s polls; likely load starvation. No 13l log survived to say which wait timed out. 2026-12-14 check (Sonnet 5.5 high, against main 782130a): still unverified: no deterministic race found; needs runs under load.

### F-385 [P2] closed - A new document starting in Comment or Edit blocked the design's own load-time scripted clicks

**File:** src/webview/frame/commentPicking.ts (`blockWhilePicking`)
**Found:** 2026-12-07 by /audit (scope: current, addendum; lenses: all) (found by: breaker)
**Why it matters:** With F-383 a document starts in the stamped mode, so a design's init `tab.click()` was swallowed in Comment and Edit (and in Edit every save reloads the frame), leaving it uninitialised until a reload in Interact.
**Suggested fix:** Return early for untrusted events.
**Resolution:** Fixed: `if (mode === 'interact' || !event.isTrusted) return;`; picking.spec "a design script still runs its own load-time click in Comment mode" (fails with the guard reverted). Fresh Opus re-review: no P0-P2; an untrusted event can no longer pick or step either. 2026-12-14 re-review (Sonnet 5.5 high, against main 24ad83c): closed: untrusted events pass through (commentPicking.ts:448, :505); picking.spec:478 covers a load-time scripted click.

### F-386 [P2] closed - Formatting gate and stale part-1 spec text after the addendum

**File:** src/webview/stampArtboardHtml.ts:1; src/webview/frame/commentTarget.roundtrip.test.ts:23; blueprint/context/current-feature.md (part 1); blueprint/context/current-feature-overview.md
**Found:** 2026-12-07 by /audit (scope: current, addendum) (found by: literalist)
**Why it matters:** `vp check` failed on two lines; the part-1 spec still said "test-only" and described the removed hover nudge.
**Suggested fix:** `vp check --fix`; mark the part-1 notes superseded by A1.
**Resolution:** Fixed as suggested. 2026-12-14 re-review (Sonnet 5.5 high, against main 24ad83c): closed: formatting gate passes; the part-1 text is marked superseded (flaky-browser-tests archive :39, :51).

### F-387 [P3] closed - Addendum nits: orphan comment, test name, figures, wording, catalog

**File:** tests/browser/pages.spec.ts (above `clickTitle`); src/webview/stampArtboardHtml.test.ts; selectorMatch.oracle.test.ts; blueprint/context/system-map.md (8d1); src/webview/frame/commentPicking.ts; .claude/rules/08-svelte-chrome.md; tests/browser/picking.spec.ts (init-script comment)
**Found:** 2026-12-07 by /audit and its re-review (found by: both)
**Why it matters:** Stale or overstated comments ("never acts", "never blocked", "140 MB" vs measured 95 MB), an F-383 assertion inside an unrelated test, the owner catalog missing the start mode.
**Suggested fix:** Reword and move as noted.
**Resolution:** Fixed: orphan line removed, own stamp test, 95 MB, wording narrowed (a toggle between stamp and load still waits for the answer; scripted clicks and pointer events pass, keys forwarded by the runtime still do not), ponytail names the hover too, rule 08 catalog lists `FRAME_MODE_ATTRIBUTE`, init-script comment notes it runs in frames too. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: all items present; the rule 08 catalog item no longer exists (removed in cebaf40).

### F-388 [P3] closed - Nothing fails if a handle key stops being prevented

**File:** src/webview/panelWidths.svelte.ts:64 (`handleKey`'s `event.preventDefault()`); tests/browser/sidePanels.spec.ts:156
**Found:** 2026-12-07 by /audit (scope: current; lens: all; 13k side panels)
**Why it matters:** The prevent is what makes the page dispatcher ignore a taken key. Without it, `←` / `→` on a focused inspector handle in Edit mode with a pick would resize the panel and also step the pick to its sibling (`pick-prev` / `pick-next` are `anywhere` bubble rows). Probe: deleting that line left "each handle: Tab reaches it..." and "E on a focused inspector handle leaves Edit" green, because the handle test runs in Edit mode with no pick.
**Suggested fix:** In the handle-keys test (or one small sibling) pick an element in Edit mode, press `ArrowLeft` on the inspector handle and assert the pick (inspector target text) is unchanged.
**Resolution:** Fixed: sidePanels.spec "an arrow on the inspector handle resizes it, is prevented and leaves the pick alone" (Edit mode, a pick, ArrowLeft on the inspector handle: the panel grows 8 px, the key reaches the window already prevented, the pick and its target text are unchanged); it fails with `event.preventDefault()` removed from `handleKey`. Note: in this tree plain-arrow sibling picks are `in-frame` rows, so a handle arrow never stepped the pick; the observable the prevent protects is `defaultPrevented` at the window (the dispatcher's only check), so the test asserts that. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: sidePanels.spec:203-230 asserts the prevent.

### F-389 [P3] closed - `HandleProps` retypes `ResizeHandle`'s props

**File:** src/webview/panelWidths.svelte.ts:14; src/webview/ui/ResizeHandle.svelte:8
**Found:** 2026-12-07 by /audit (scope: current; lens: quality)
**Why it matters:** The same nine fields (value, min, max, onkeydown, four drag callbacks, ondblclick) are declared twice, so a change to one compiles only until the spread mismatches; rule 05 treats a twin definition as a bug.
**Suggested fix:** Derive it: `Omit<ComponentProps<typeof ResizeHandle>, 'label'>` (or export the primitive's `Props` type and omit `label`). Nothing is lost.
**Resolution:** Fixed: `HandleProps` is declared once in `panelWidths.ts` and `ui/ResizeHandle.svelte` types its props as `HandleProps & { label: string }`; the suggested `ComponentProps<typeof ResizeHandle>` left the type-aware lint reading `any` from a `.ts` module. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: `HandleProps` declared once (panelWidths.ts:8).

### F-390 [P3] closed - Inspector's `target` snippet re-checks the condition its caller already gates on

**File:** src/webview/Inspector.svelte (`{#snippet target()}` and `context={view.kind === 'empty' ? undefined : target}`)
**Found:** 2026-12-07 by /audit (scope: current; lens: quality)
**Why it matters:** `PanelHeader` renders `context` only when given, and the caller passes `target` only when `view.kind !== 'empty'`, so the `{#if view.kind !== 'empty'}` inside the snippet is dead; two places must agree.
**Suggested fix:** Drop the `{#if}` inside the snippet (keep the caller's gate).
**Resolution:** Fixed: dropping the inner check alone failed svelte-check (it narrowed `view` for `view.target`), so a `targetName` derived (undefined for an empty view) now feeds both the caller's gate and the snippet; the snippet has no second condition. svelte-autofixer clean on Inspector.svelte and ResizeHandle.svelte. 2026-12-14 re-review (Opus 5.5 high, against main e9c3442): closed: `targetName` derived feeds the gate (Inspector.svelte:104, :274-289).

### F-397 [P3] unverified - `markHidden` assumes every show reloads the webview

**File:** src/panel/openArtboardPanel.ts:209
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** If an editor ever reports `visible = false` while the webview stays alive (group maximise, move to a new window), every snapshot and status is held until the next `artboard:ready`, so the panel would go stale. Without `retainContextWhenHidden` a hidden webview is destroyed, so this should hold; only F5 proves it.
**Suggested fix:** Add to the batched step-6 F5 list: hide/show the tab, maximise another group, move the panel to a new window; the panel still updates after an agent write.
**Resolution:** Added to step-6 F5 list. 2026-12-14 check (Sonnet 5.5 high, against main 782130a): still unverified: no `retainContextWhenHidden`, nothing re-sends on show; needs F5 (hide/show, maximise another group, move to a new window, then an agent write).

### F-398 [P3] closed - Flaky stage test: an early 0x0 height report

**File:** tests/browser/stage.spec.ts:828 ("a width change at the same height still reports, and re-labels the saved height")
**Found:** 2026-12-07 by /audit fix pass for 13g2 (found by: breaker)
**Why it matters:** Fails about 1 in 5 alone (`--repeat-each 5`): the frame sends an extra 0x0 `cd:frame-height` before layout. Outside the 13g2 diff (frame-height code untouched); it reddens full `pnpm test:browser` runs at random.
**Suggested fix:** `/fix` after 13g2: decide whether the runtime should skip a 0x0 report before first layout or the test should wait for the first non-zero report.
**Resolution:** 2026-12-14 fix/four-open-p3s: the runtime skips a height report at width 0 (not laid out yet; a frame is at least 120 px wide), the root of the early 0x0 report (runtime.ts `postHeight`). The test passed 40 of 40 before the change (no longer reproduced); no new test, a one-line guard. P3, no re-review.

### F-415 [P3] closed - A design script can forge cd:pick to mark its frame user-set

**File:** src/webview/commentPicker.svelte.ts:294-306
**Found:** 2026-12-08 by /audit re-review (scope: current; lenses: all) (found by: both)
**Why it matters:** In Edit or Comment mode a design's own script can post a non-repost `cd:pick`, writing `activeSetBy: "user"` for its frame (and two such frames could alternate, each turn a locked manifest write). Same posture as every other forged `cd:*`; `pickCounts` blocks Interact mode and an unchanged id writes nothing.
**Suggested fix:** None now; revisit if agents act on a forged "user" signal in practice (frame-side provenance is the upgrade path).
**Resolution:** 2026-12-14 check (Sonnet 5.5 high, against main 782130a): confirmed. A forged window cd:pick in Edit or Comment reaches `activateFrame` (commentPicker.svelte.ts:309-318) and the host stores `setBy: 'user'`; the F-448 port check gates only delete and move. No trivially safe fix: window and port copies have no ordering guarantee, so gating activation needs the chrome to act on port picks only. 2026-12-15 fix (fix/a-forged-cd-pick-marks-its-frame-user-set): the chrome acts only on the key port's `cd:pick`, released by its window twin (hostBridge.svelte.ts `pickTwins`), so a forged window pick changes no pick, inspector, draft, Undo target or active frame (editMode.spec "a forged cd:pick from another frame posts no frame:activate and keeps the inspector"; fails with window picks routed as before). Holds for a design that leaves the frame's built-ins alone: one that rewrites `MessagePort` / `Event` prototypes could capture the port (runtime.ts `ponytail:`). 2026-12-15 re-review (/audit current, single reviewer claude-sonnet-5-5 high, Bombic's choice): no P0-P2; closed. Its five P3s are F-566 to F-570.

### F-421 [P3] invalid - Frame-side pan jumps after the pointer leaves the frame without capture

**File:** src/webview/frame/middlePan.ts
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** when capture fails (out-of-process frame), leaving and re-entering the iframe with the button held sends one delta equal to the whole outside path.
**Suggested fix:** clear the stored point on leaving the document (`pointerout` with no `relatedTarget` / `pointerleave` on documentElement) and re-seed on the next move.
**Resolution:** Not fixed: could not reproduce. A browser test with `setPointerCapture` forced to throw, a middle press in the frame, one jump out to the empty stage and one back in, gave the same pan with and without a reseed-on-`pointerout` fix: Chromium keeps routing a held drag's moves to the frame where the press happened, so the frame sees the outside path and the pan is continuous, not a jump. Fix and test reverted. Needs F5 in Cursor (out-of-process frame) to confirm, or `invalid`. 2026-12-14 check (Sonnet 5.5 high, against main 782130a): invalid: the pan was redesigned (F-429). The chrome relays each outside move over the key port (canvasState.svelte.ts:198-215, `relayPanMove`), and the frame follows it with `PanMotion.cross` (stageZoom.ts:177-198; stageZoom.test.ts:248), so no single delta spans the outside path.


### F-448 [P2] closed - A forged cd:pick can retarget which element a real Backspace deletes

**File:** src/webview/editState.svelte.ts:161 (`handleDelete`: `deleteRefusal(pick)`, `pick.edit?.sourceNumber`, then `enqueueEdit({ key: { frameId, sourceNumber, documentVersion }, field: 'delete', tagName: pick.tagName })`)
**Found:** 2026-12-08 by the automated commit security review (security-guidance plugin), raised three times on 13m: once during the 13m rebase (on the uncommitted work), then twice on the merged commit 66df457 (titles "authorization / untrusted-frame input steering a disk write" and "untrusted-frame input reaches destructive write"). Not caught by the 13m dual audit or its four re-review rounds, which hardened only the delete key (F-430, F-443, F-447).
**Why it matters:** 13m proves the delete key is real: `element-delete` arrives only over the runtime's private MessagePort, taken for the armed blob URL, and only for trusted keys. The target is not proven: `handleDelete` deletes the chrome's current pick, and a design's script can still post a forged `cd:pick` over `window.postMessage` (Edit mode accepts it, same posture as F-415). So a design can swap the pick just before the user's real Backspace, and a different element is cut on disk. Limits: needs the user's own key press; the inspector shows the forged target; the toast names it; Undo restores it; the tag check refuses only a tag mismatch. Designs are agent-written.
**Suggested fix:** The runtime sends its own current pick (`sourceNumber` and `tagName`) with `element-delete` on the key port, and `handleDelete` refuses (not-removable copy) when they differ from the chrome's pick. Alternative: tag runtime-set picks with a sequence over the port and accept a delete only for a pick the runtime set after a trusted pointer or key event. One browser test: a design forges a pick for element B while the user picked A, a real Backspace deletes nothing (or A, by design choice), never B. Related: F-415 (forged cd:pick marks a frame user-set).
**Resolution:** Bombic 2026-12-08: recorded for later with full context; not fixed in 13m. 2026-12-08 /audit current (13n1, found by: breaker): the same gap now covers move too: a forged `cd:pick` followed by a real `Alt+↑/↓` or a click on Move earlier / later moves the forged target (same frame, same tag check). The fix above should carry the runtime's pick on the move keys as well; no code change in 13n1 (spec Data / contracts, Trust). 2026-12-14 fix/forged-pick-steers-edits: the runtime also posts each cd:pick on its key port (`commentPicking.ts`); the chrome records it (`isRuntimePick`, `hostBridge.svelte.ts`) and `EditState.#runtimePickOr` refuses a delete or move (key, stop or inspector button, and a drop) whose pick's sourceNumber and tagName differ, with the not-removable / not-movable copy. Test: deleteElement.spec 'a forged cd:pick never steers a real delete or move' (fails with the guard off). Re-reviewed 2026-12-14 by Breaker and Literalist (Sonnet 5.5 high, Bombic's call): no P0-P2; the delete, move, drop and re-pick paths hold. Their P3s: the stale port pick is F-564; the runtime.ts channel comment, the map row (key, button or drop) and the F-536 test title are fixed; a design that reloads itself keeping the dead port is a `ponytail:` at `portPicks`. Not taken: comparing `isPage` / `sharedNumber` too (the host refuses a page or shared-range edit itself; the label is capped text), and sending the port copy only in Edit (a small object per pick). 2026-12-15: superseded by F-415 (the chrome acts only on port picks; the compare is gone).

### F-461 [P3] closed - commentTarget deep-pages test times out at 5 s under load

**File:** src/disk/commentTarget.test.ts:123
**Found:** 2026-12-08 by /implement final gate (13n1; file not touched by 13n1)
**Why it matters:** One `pnpm verify` run failed it at 5.8 s right after a browser run; it passes alone (3 s file) and the next full `pnpm verify` was green. Same load-sensitive pattern as F-66's recurrence. Pre-existing, not caused by 13n1.
**Suggested fix:** Measure its time alone; if parsing 100-deep / wide documents is near the limit, shrink the fixture or give this one test an explicit timeout with a `ponytail:` note. A separate `/fix`.
**Resolution:** 2026-12-14 fix/four-open-p3s: about 80 ms alone; the test gets a 20 s timeout with a `ponytail:` note (commentTarget.test.ts). P3, no re-review.

### F-466 [P3] unverified - Typed `npx` install commands may meet the PowerShell execution policy on Windows

**File:** src/webview/sidebar/designSkills.ts (`installCommand`)
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** in a default Windows PowerShell terminal, `npx` resolves to `npx.ps1`, which a restricted execution policy blocks. The user runs the command themselves, and Connect's typed commands have the same exposure.
**Suggested fix:** confirm on Windows at F5. If it is blocked, say so in the README, or type `npx.cmd` on Windows.
**Resolution:** 2026-12-14 check (Sonnet 5.5 high, against main 782130a): still unverified: needs a default Windows PowerShell terminal.

### F-467 [P3] unverified - The long install info message may be cut short in the notification

**File:** src/commands/designSkills.ts:45-48
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** the message holds the instruction, credit, license and GitHub path. If VS Code truncates it, the credit or link could be hidden. The button still opens the repo, and the sidebar row shows the full credit.
**Suggested fix:** check at the batched F5 that the whole text is readable (expanded), or shorten it.
**Resolution:** 2026-12-14 check (Sonnet 5.5 high, against main 782130a): still unverified: the message is about 200-230 characters; needs F5 to see truncation.

### F-468 [P2] closed - patchArtboard keeps its own copy of the find/replace refusal mapping

**File:** src/disk/artboardEditFs.ts:223-233 (copy) vs :173-190 (`applyArtboardEdits`)
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** the spec says the mapping is extracted, not copied, and `patchArtboard` calls the helper (rule 05: a twin is a bug). `edit_artboard` and `set_artboard`'s `edits` now map refusals in two places and can drift. (The Literalist reported this as matching; the code disproves that.)
**Suggested fix:** `patchArtboard`'s rewrite becomes `({ html, artboardId: resolvedId }) => applyArtboardEdits({ artboardId: resolvedId, html, edits })`; delete the inline mapping.
**Resolution:** 2026-12-09: `patchArtboard` (src/disk/artboardEditFs.ts:223-224) now calls the module-local `applyArtboardEdits`; the inline mapping is gone; Bombic declined a re-review audit. 2026-12-14 re-review (Sonnet 5.5 high, against main 24ad83c): closed: patchArtboard calls the one applyArtboardEdits mapping (artboardEditFs.ts:182-237).

### F-469 [P2] closed - A bad `from` charset is INVALID_ARTBOARD_ID, not the spec's INVALID_ARGS naming `from`

**File:** src/mcp/artboardTools.ts:379-381; test row src/mcp/artboardTools.contract.test.ts:1299
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** spec step 2 and Data / contracts: "`from` through `parseArtboardId` (bad charset: `INVALID_ARGS`, as `after` does today)". `checkAfterArg` wraps `InvalidArtboardIdError` into `InvalidArgsError`; `from` calls `parseArtboardId` raw, so the agent gets the generic artboard-id message and cannot tell whether `artboardId`, `after` or `from` is wrong. The new test pins the deviation.
**Suggested fix:** wrap like `checkAfterArg`: catch `InvalidArtboardIdError` and throw `InvalidArgsError('from must be an artboard id (letters, digits, dot, underscore, hyphen). Fix args and retry.', { cause })`; the test row expects `INVALID_ARGS` and a message naming `from`.
**Resolution:** 2026-12-09: `set_artboard`'s `beforeResolve` (src/mcp/artboardTools.ts:379-392) wraps `parseArtboardId(from)` like `checkAfterArg`: `InvalidArtboardIdError` becomes `INVALID_ARGS` "from must be an artboard id ..." with `cause`; the contract row (artboardTools.contract.test.ts:1300) expects `INVALID_ARGS` and `/^from must be an artboard id/`; Bombic declined a re-review audit. 2026-12-14 re-review (Sonnet 5.5 high, against main 24ad83c): closed: a bad `from` is INVALID_ARGS naming `from` (artboardTools.ts:460-470; contract test :1570).

### F-470 [P2] closed - The Essentials create line omits the cross-page copy and the copy call shape

**File:** skills/vibeboard/SKILL.md:20
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** spec step 3 asks that a breakpoint, version or copy on another page "starts from `set_artboard({ artboardId, from, edits, width, after, title })`". The shipped line says only "Breakpoints and versions copy it: `from` (and `edits`), not `html`." "it" has no clear referent and the cross-page copy is missing from the part some clients keep. The 3,520-unit budget has 7 units spare.
**Suggested fix:** name the shape and the cross-page case, trimming elsewhere in Essentials (or in the new sentence) to fit; decide together with F-471.
**Resolution:** 2026-12-09: skills/vibeboard/SKILL.md:20, the create bullet now says a breakpoint, a version or a copy on another page (`fromPageId`) starts from `set_artboard({ artboardId, from, edits, width, after, title })`; Essentials tightened elsewhere to fit (end 3,513 of 3,520); Bombic declined a re-review audit. 2026-12-14 re-review (Sonnet 5.5 high, against main 24ad83c): closed: SKILL.md:20 names the copy shape and the cross-page case; agentSkill.test passes.

### F-479 [P3] closed - Deleting the source page mid-copy gives DISK_ERROR instead of a not-found code

**File:** src/disk/layoutFs.ts (`readExactArtboardHtml`, between `requireArtboardHtml` and `requireExactHtmlFileName`)
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** if `deletePage` moves the source folder between the read and the readdir, the agent sees `DISK_ERROR`. Nothing is written; `rewriteArtboard` had the same window before 14c.
**Suggested fix:** none now; map an ENOENT readdir to `ArtboardNotFoundError` if it is ever seen.
**Resolution:** 2026-12-14 check (Sonnet 5.5 high, against main 782130a): confirmed. `requireExactHtmlFileName` maps any readdir error through `throwDiskError` (layoutFs.ts:167-181), so a source page deleted between the read and the readdir answers DISK_ERROR. Fix: map ENOENT to `ArtboardNotFoundError` with `isErrno`. 2026-12-15 fix/stale-frame-copy-error-and-zoom-keys: `requireExactHtmlFileName` maps ENOENT to `ArtboardNotFoundError` (layoutFs.ts); artboardFs.test 'the exact-name check answers not found when the page folder is gone' (fails with the mapping removed). P3, no re-review.

### F-480 [P2] closed - The shared conflict message sends update_artboard to the agent's own read

**File:** src/disk/errors.ts:249 (thrown by `rewriteArtboard` and `updateArtboard`, src/disk/artboardFs.ts:347)
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** an `update_artboard` conflict now says "while this edit ran. Read it again (the file at path, or read_artboard)". D3 and the Essentials forbid basing `update_artboard` on the agent's own read (a natively read copy can be cut), so the error steers into that risk; "while this edit ran" is also wrong for a whole-document update. The text is D2's verbatim wording, so the fix changes the spec.
**Suggested fix:** word it for both tools, e.g. `... Read it again (read_artboard; for edit_artboard also the file at path), then redo your change against the new version.` Update D2 in the spec with it.
**Resolution:** 2026-12-10: src/disk/errors.ts and spec D2 now say `Read it again (read_artboard; for edit_artboard also the file at path)`; the skill's Errors `conflict` line matches; the contract test pins the message. Bombic declined a re-review. 2026-12-14 re-review (Sonnet 5.5 high, against main 24ad83c): closed: the conflict copy names read_artboard and the file at path (errors.ts:249; contract test :1187).

### F-481 [P2] closed - Runtime map Tools node still says edit_artboard takes baseHash only

**File:** blueprint/context/system-map.md:53
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** the node reads `edit_artboard (13e: exact find/replace, baseHash only)`, contradicting shipped behavior, the updated sequence chart and the "Last verified" line ("The Runtime map is unchanged"). `check-architecture.mjs` passes, so it will not catch the stale label.
**Suggested fix:** change it to `baseHash optional`, regenerate the diagram and record the review through `docs/architecture/README.md`; correct the "Last verified" sentence.
**Resolution:** 2026-12-10: system-map.md:53 says `14b: baseHash optional`; the Last verified line corrected; diagram.json makes no baseHash claim, so no render; `pnpm architecture:reviewed` recorded. Bombic declined a re-review. 2026-12-14 re-review (Sonnet 5.5 high, against main 24ad83c): closed: the Tools node reads baseHash optional (system-map.md:90); architecture check clean.

### F-482 [P2] closed - set_artboard's placementError branch has no path assertion

**File:** src/mcp/artboardTools.test.ts:408 (code: src/mcp/artboardTools.ts, the `placementError` return)
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** D1 requires `path` on `set_artboard` "also with `placementError` (the file exists)". Only the `frame` branch is tested; dropping `path` from the catch branch would pass.
**Suggested fix:** in the corrupt-canvas test, assert `body.path` equals the new artboard's file path and that file holds the posted HTML.
**Resolution:** 2026-12-10: src/mcp/artboardTools.test.ts corrupt-canvas test asserts `body.path` is the new artboard's file. Bombic declined a re-review. 2026-12-14 re-review (Sonnet 5.5 high, against main 24ad83c): closed: the placementError test asserts `path` (artboardTools.test.ts:436-437).

### F-483 [P2] closed - Grok denied calls use `spawnError`, not `permissionDenied`, so they count as native reads

**File:** src/bench/benchAgents.ts:523
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: reviewer, Sonnet 5.5 high)
**Why it matters:** Real Grok transcripts mark a denied call as `result.spawnError` ("Denied by permission policy"; 2026-12-10T09-59-41 changelog runs 1-2, obchod run 2) and never `permissionDenied`. A denied `shellToolCall` therefore stays `denied: false` and its result JSON is counted in `nativeResultChars`; the spec's "a denied call is other" fails on real data. The test passes on an invented `permissionDenied` fixture.
**Suggested fix:** `denied: 'spawnError' in result || 'permissionDenied' in result`; use a `spawnError` result shaped like the transcript in the test.
**Resolution:** 2026-12-10: benchAgents.ts `denied` = `'spawnError' in result || 'permissionDenied' in result`; the test uses the real `spawnError` shape from 2026-12-10T09-59-41 changelog run 1 on a `shellToolCall`. No re-review (Bombic: no new audit). 2026-12-14 re-review (Sonnet 5.5 high, against main 24ad83c): closed: Grok `spawnError` counts as denied (benchAgents.ts:525); test :470-507.

### F-484 [P2] closed - The other-metric clause of `benchVerdict` is untested

**File:** src/bench/benchReport.ts:269
**Found:** 2026-12-10 by /audit (scope: current; lens: tests) (found by: reviewer)
**Why it matters:** Deleting `otherOk` leaves every test green, yet this clause is what flipped the 14b follow-up Claude `fix-comment` verdict that benchmark.md explains.
**Suggested fix:** One case: output 500-530 wholly below, totalInput 11,000-11,200 (median above the reference's highest), expect `no clear win`.
**Resolution:** 2026-12-10: benchReport.test.ts "the other metric blocks a win" case (output wholly below, totalInput median above); probe dropping `otherOk` fails it. No re-review (Bombic: no new audit). 2026-12-14 re-review (Sonnet 5.5 high, against main 24ad83c): closed: benchReport.test.ts:368-378 covers the other-metric clause.

### F-488 [P3] closed - Picker small edges: teardown after a page discard, right-button drags, bound-key quantization, hand-built key context

**File:** src/webview/ui/ColorPicker.svelte:159
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: reviewer, Sonnet 5.5 high)
**Why it matters:** (1) Teardown after `discardDrafts` (a host-driven page switch while open) saves a new draft only when a drag preview is pending, else nothing: inconsistent with "page leaves, drafts end unsaved". (2) `drag` ignores `event.button`, so a right-click sets the colour. (3) A no-op key at a bound (ArrowUp at 100%) rounds a dragged fractional value and can nudge the hex. (4) `handleWindowKeydown` hand-builds a `MatchContext` that twins `PageKeys.#context`; it can drift. (5) Undo with focus on the swatch while open leaves the picker showing stale state (no double save).
**Suggested fix:** (1) drop `pending` at teardown when the draft is gone (or skip teardown commit after discard); (2) return unless `event.button === 0` on pointerdown; (3) skip `update` when the stepped display value equals the current one; (4) fold into the F-485 fix (key off the page's step result instead of re-matching); (5) also close on undo when focus is on the swatch.
**Resolution:** 2026-12-14 fix/four-open-p3s: (1) teardown drops a pending preview instead of sending it, so a page switch never reopens a draft; (2) only the primary button drags (browser test 'a right-click on the picker square changes nothing'); (3) a key at a bound returns no step, so nothing rounds; (4) the picker matches undo / redo with the new `historyShortcut` (shortcuts.ts, unit test), no hand-built MatchContext; (5) undo with focus on the swatch while open reverts and closes too (browser test). Both browser tests fail with their guard removed. P3, no re-review.

### F-489 [P3] closed - Test gaps: picker close paths and the green-max hue branch

**File:** tests/browser/editMode.spec.ts:1787
**Found:** 2026-12-10 by /audit (scope: current; lens: tests) (found by: reviewer, Sonnet 5.5 high)
**Why it matters:** No browser test covers close by undo / redo (F-485), outside click, swatch toggle, Tab focus-out or teardown; `colorMath.test.ts` never takes `rgbaToHsva`'s green-max branch, so a mutation there passes.
**Suggested fix:** Add `#00aa55` to the round-trip; add browser tests for undo in the picker (F-485) and an outside click closing with one save.
**Resolution:** 2026-12-14 fix/four-open-p3s: `#00aa55` added to the colorMath round-trip (the green-max branch); browser test 'a click outside the picker closes it and saves once'; the undo-in-picker test already existed (F-485's). P3, no re-review.

### F-490 [P3] invalid - A pick-change close may leave a draft open when `draftFate` keeps it

**File:** src/webview/ui/ColorPicker.svelte:154
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: re-audit reviewer, Sonnet 5.5 high)
**Why it matters:** The F-487 repair clears `changed` before the pick-change `hide()`, assuming `#settleDrafts` committed the old element's draft. `draftFate` returns `keep` for an undefined pick or another element's repost; then the picker closes without a commit and the draft waits for the next blur, pick or input. No reachable trigger found (Escape and focus-out commit first; a reload drops the draft).
**Suggested fix:** If a trigger is found: in the effect, call `oncommit()` when `changed` instead of clearing it (`handleFieldCommit` is a no-op without a draft).
**Resolution:** 2026-12-14 check (Sonnet 5.5 high, against main 782130a): invalid: every route that clears the pick closes the picker first with a commit (Escape stopped in the popover, the Inspector unmount's cleanup, an outside click); a frame reload is `drop`; a kept draft would still commit on the next blur, pick or input (`#settleDrafts`).

### F-500 [P3] closed - The old document stays live through the asset fetch

**File:** src/webview/Frame.svelte:86
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `iframe.src` used to change synchronously; now the previous document keeps posting (`cd:frame-height`, picks) until the new stamp resolves, and the chrome reads them as the new version's. Only matters on a cache miss; no wrong save shown yet.
**Suggested fix:** Note it in the effect comment, or set `about:blank` before the await on a re-run.
**Resolution:** 2026-12-11: kept unverified (no wrong save found); `Frame.svelte` now carries a `ponytail:` naming it and the upgrade path. 2026-12-14 check (Sonnet 5.5 high, against main 782130a): confirmed. While Frame.svelte awaits the stamp (an asset fetch, up to 30 s) the old document keeps its key port and its posts count for the new documentVersion and hash; a delete there sends the old sourceNumber (host tag check, undo and the narrow window limit it; the `ponytail:` names it). Fix: ignore the frame's posts from the bump until `armKeyPort`, or blank the iframe while the stamp is pending. 2026-12-15 fix/stale-frame-copy-error-and-zoom-keys: `Frame.svelte` calls `disarmKeyPort` before the stamp's await: the old port closes, its port pick clears, and the bridge drops that iframe's window posts until `armKeyPort`; the `ponytail:` is gone. deleteElement.spec 'the old document deletes nothing while the new one waits for an asset' (fails without the call). P3, no re-review.


### F-515 [P3] unverified - Webview `postMessage` with an ~85 MB string

**File:** blueprint/context/current-feature.md:39
**Found:** 2026-12-11 by /audit (scope: current; lens: performance) (found by: literalist, Sonnet 5.5 high)
**Why it matters:** The old path read the file inside the renderer. The new one posts the whole base64 copy over webview IPC, and its practical size limit is unknown.
**Suggested fix:** Run one F5 check with a 64 MB asset; lower the cap if it fails (see F-502).
**Resolution:** 2026-12-14 check (Sonnet 5.5 high, against main 782130a): still unverified: needs one F5 run with a 64 MB asset.

### F-534 [P3] closed - The refusal paths can still reject or post twice when a post throws

**File:** src/host/panelAssets.ts:61
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `cb2fc93`, Sonnet 5.5 high)
**Why it matters:** F-531 guarded only the success post. If `postAnswer` throws synchronously inside `refuse` (untrusted, no folder, malformed, or a refused read), the outer `catch` calls `refuse` again, and a second throw rejects `void answerAssetRequest(...)`. Rule 05: handlers never reject and answer once. Unreachable unless a post to a disposed webview throws synchronously (unverified in Cursor).
**Suggested fix:** One `answer` helper (`try { postAnswer } catch { log }`) for all three posts, plus a test where `postAnswer` throws on an untrusted request.
**Resolution:** 2026-12-14: one `answer` helper logs a throwing post for all paths; test 'a post that throws on a refusal is logged, not posted again, and never rejects'. P3, no re-review.

### F-535 [P3] closed - The cap test does not assert that repeats of a capped-in file are rewritten

**File:** src/webview/stampArtboardHtml.test.ts
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `cb2fc93`, Sonnet 5.5 high)
**Why it matters:** The code rewrites every repeat (`copies` is keyed by reference), but a filter that dropped repeats would still pass the test.
**Suggested fix:** Assert `data:0.png` for both `assets/0.png` and `./assets/0.png?v=2`.
**Resolution:** 2026-12-14: the cap test asserts both references to `0.png` become `data:0.png`. P3, no re-review.

### F-536 [P3] closed - `quoteAssetName` misses some format characters

**File:** src/disk/assets.ts:46
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `cb2fc93`, Sonnet 5.5 high)
**Why it matters:** U+061C, U+00AD, U+034F, U+180E and tag characters pass through unescaped. They spoof how a log line reads; they cannot break it.
**Suggested fix:** Escape `\p{Cf}` plus the C1 and separator ranges.
**Resolution:** 2026-12-14: escapes `\p{Cf}`, `\p{Zl}`, `\p{Zp}`, C1, U+034F and U+2060-206F per UTF-16 unit; assets.test 'quoteAssetName escapes every format character'. P3, no re-review.

### F-537 [P3] closed - The system map's message table does not state the asset cap

**File:** blueprint/context/system-map.md (`asset:read` row)
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `cb2fc93`, Sonnet 5.5 high)
**Why it matters:** The table is normative; rule 02, the skill and `docs/limits.md` name `MAX_FRAME_ASSETS`, the table does not.
**Suggested fix:** Add "a frame asks for at most `MAX_FRAME_ASSETS` distinct files" to the row, then `pnpm architecture:reviewed`.
**Resolution:** 2026-12-14: the `asset:read` row names the `MAX_FRAME_ASSETS` count cap. P3, no re-review.

### F-538 [P3] closed - No comment says the asset cap bounds count, not bytes

**File:** src/disk/layout.ts (`MAX_FRAME_ASSETS`)
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `cb2fc93`, Sonnet 5.5 high)
**Why it matters:** 256 files at 64 MB is about 16 GB of base64 in the chrome cache. `assetUrls.ts` already names the memory ceiling and an LRU upgrade path; the constant does not point at it.
**Suggested fix:** One line by the constant: bounds the count, not bytes; see the `assetUrls.ts` `ponytail:`.
**Resolution:** 2026-12-14: the `MAX_FRAME_ASSETS` comment says count, not bytes, and points at the `assetUrls.ts` ponytail. P3, no re-review.

### F-552 [P3] unverified - Browser specs flake under machine load; picking.spec Comment-mode Parent fails on main too

**File:** tests/browser/picking.spec.ts:253
**Found:** 2026-12-14 by /complete (fix: undo for frame moves and resizes)
**Why it matters:** At load average ~10, full `pnpm test:browser` runs each failed 1-4 unrelated tests (pages.spec:387, commentsPanel.spec:377, stage.spec:1336 and :1562, picking.spec:253), a different set each run; one run earlier in the session was fully green. picking.spec:253 then failed 3 of 3 alone with one worker on both this branch and `main` (415aff9), so it is not this fix.
**Suggested fix:** Rerun on a quiet machine; if picking.spec:253 still fails on `main`, `/fix` it (or tag the load-sensitive tests `@serial`).
**Note (2026-12-14, fix: pick polls give up before the first pick):** picking.spec:253 failed 2 of 3 alone with one worker on `main` (`e5b1de2`); it passes in CI. It is the next `/fix`, the first item under AGENTS.md **Before landing**. Polls over `(await frameOf(page, 'a')).title()` (deleteElement, dragMove, moveElement, keyboardOnly specs) can also throw during a frame reload and end the poll at once, like `lastPick` did; no CI failure traces to them yet.
**Note (2026-12-14, 18:51):** a full run on the fix branch at load average about 5 failed `commentsPanel.spec.ts:253` and `:935` (the Comment dialog / Copy for Agent never showed within 5 s). Each passed 5 of 5 alone on the branch and on `main` (clean worktree), so they are flakes under the parallel suite; neither spec uses the changed `lastPick`.
**Note (2026-12-14, 19:15, branch `fix/picking-parent-step-test`):** picking.spec:264 ('Comment mode: Parent, and ↑/↓ with focus in the popover, step the pick', :253 before the 15:xx insert): likely cause, `clickChrome` clicked the popover's Parent button before the compositor drew it, so Chromium routed the coordinate click to the out-of-process frame below (it picked `#status`). DOM hit-testing already showed the button. `clickChrome` now waits two animation frames first: 20 of 20 alone (1 of 5 before), full browser 489 passed. A `clickAt` into a frame right after a popover opens or closes has the same trap: wait two frames if one flakes.
**Note (2026-12-15, 15b branch `feature/no-workspace-on-a-fresh-connection`):** the full `pnpm test:browser` run failed only `stage.spec.ts:1176` (middle-button drag pans in Edit and Comment, a 30 s test timeout in `clickAt`'s `mouse.move`), so `serial` did not run. Alone with `--repeat-each=5`: branch 5 of 5 failed, `main` (`e5a052b`) 5 of 5 passed, then 4 of 5 failed on a rerun minutes later; at load average 17 to 29 a single pass takes 24 to 30 s on either tree. The branch changes no chrome or test code. Load, not the branch.
**Resolution:** 2026-12-14 check (Sonnet 5.5 high, against main 782130a): still unverified: the picking.spec part was fixed in 889bb16; the load flakes need runs under load.

### F-555 [P3] unverified - A keyboard-focused tooltip may return after an app switch

**File:** src/webview/ui/IconButton.svelte:46
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** Chromium fires `focus` again on return, and the button still matches `:focus-visible`, so the 500 ms timer may restart.
**Suggested fix:** None yet: check in F5 (Tab to Move later, switch app and back); likely acceptable.
**Resolution:** 2026-12-14 check (Sonnet 5.5 high, against main 782130a): still unverified: needs F5 or a real app switch.

### F-561 [P2] closed - clickChrome hangs under a paused Playwright clock

**File:** tests/browser/harness.ts:476
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** `clickChrome` now awaits `requestAnimationFrame`, which `page.clock.pauseAt` freezes, so a future caller under a paused clock waits until the test timeout. No caller does this today (the moveElement paused-clock tests use `clickAt`).
**Suggested fix:** Say it in the `clickChrome` comment: not under `page.clock.pauseAt`.
**Resolution:** closed 2026-12-14: the `clickChrome` comment now says not under `page.clock.pauseAt`. Comment-only, re-review skipped by Bombic's call.

### F-562 [P3] closed - The clickChrome comment states an inferred cause as fact

**File:** tests/browser/harness.ts:473
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** The compositor hit-test cause is inferred from the pass rate (1 of 5 before, 20 of 20 after), not traced.
**Suggested fix:** Word it as the likely cause, and name the two-frame settle Playwright's own click uses.
**Resolution:** closed 2026-12-14: the comment says likely cause, inferred from pass rates, and names Playwright's two-frame settle. P3, no re-review.

### F-563 [P3] closed - The F-552 note cites picking.spec:253, now line 264, and omits the clickAt trap

**File:** blueprint/context/findings.md (F-552 note, 19:15)
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** Line drift after the 15:xx test insert; and `clickAt` into a frame right after a popover opens or closes can hit the same stale hit-test.
**Suggested fix:** Cite the test name with :264, and add one line on `clickAt` (wait two frames if one flakes).
**Resolution:** closed 2026-12-14: the note cites the test name with :264 and adds the `clickAt` line. P3, no re-review.

### F-564 [P3] closed - The runtime's port pick outlived a mode switch

**File:** src/webview/hostBridge.svelte.ts (`postToFrame`, `portPicks`)
**Found:** 2026-12-14 by /audit re-review of F-448 (found by: both, Sonnet 5.5 high)
**Why it matters:** The runtime forgets its pick on every `cd:mode` (mode switch, Escape, a pick in another frame), but the chrome kept the port pick, so a forged copy of the element last picked in that document still passed `isRuntimePick` and a real Backspace deleted it.
**Suggested fix:** Clear `portPicks` when the chrome posts a `cd:mode` to the frame.
**Resolution:** 2026-12-14: `postToFrame` clears it on every `cd:mode`; deleteElement.spec 'a forged copy of a pick from before a mode switch steers no delete' (fails with the clear removed). P3, no re-review.

### F-565 [P3] closed - A forged copy of the real pick could flip a field the refusals read

**File:** src/webview/hostBridge.svelte.ts (`isRuntimePick`)
**Found:** 2026-12-14 by the automated commit security review (security-guidance plugin) on d7ad8e1; also raised as optional by the F-448 Breaker re-review (Sonnet 5.5 high)
**Why it matters:** The guard compared only `sourceNumber` and `tagName`. A forged copy of the user's own pick could flip `isPage` or `edit.sharedNumber` and skip the chrome's refusal: a script-cloned element's source (every rendered copy) was then deleted. Always the element the inspector shows; Undo restores it; the host still refuses html / head / body.
**Suggested fix:** Compare every field `deleteRefusal` / `moveRefusal` read.
**Resolution:** 2026-12-14: `refusalFields` keys the port pick by `tagName`, `isPage`, `edit.sourceNumber` and `edit.sharedNumber`; deleteElement.spec 'a forged copy that flips a refusal field steers no delete' (fails when the comparison is cut back to number and tag). P3, no re-review. 2026-12-15: superseded by F-415 (the chrome acts only on port picks; the compare is gone).

### F-566 [P3] closed - A real Delete or Move could act on the previous pick while a port pick waits for its twin

**File:** src/webview/hostBridge.svelte.ts
**Found:** 2026-12-15 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** A port pick waits for its window twin, but a port-only key or drop on the same port was routed at once, so it could act on the pick before it (on main the F-448 compare refused that case).
**Suggested fix:** Flush the waiting pick before routing any other port-only message.
**Resolution:** Fixed: the port handler hands on a waiting pick before a key or drop (same port, same order). P3, no re-review; checked by reading the changed lines and the deleteElement / dragMove / editMode specs green.

### F-567 [P3] closed - F-500 refusal had a gap between armKeyPort and the new cd:ready

**File:** src/webview/hostBridge.svelte.ts
**Found:** 2026-12-15 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** `armKeyPort` cleared the stale mark, but the chrome holds the old document's pick until the new `cd:ready`; a Delete or Move in that gap passed `#livePickOr`.
**Suggested fix:** Treat an armed iframe as stale until its cd:ready takes the port.
**Resolution:** Fixed: `isStaleDocument` is also true while the iframe is armed. P3, no re-review; "the old document deletes nothing while the new one waits for an asset" green.

### F-568 [P3] closed - System map and a commentPopover ponytail still said a forged cd:pick retargets the draft

**File:** blueprint/context/system-map.md, src/webview/commentPopover.ts
**Found:** 2026-12-15 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** Two statements became false with F-415.
**Suggested fix:** Reword the map bullets; delete the ponytail.
**Resolution:** Fixed: both map bullets reworded, the ponytail removed, architecture review recorded. P3, no re-review.

### F-569 [P3] closed - A leftover window twin can release a later equal real pick before its focus

**File:** src/webview/hostBridge.svelte.ts
**Found:** 2026-12-15 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** The window copy of a pick the next port pick already released stays as a twin; a later pick with identical JSON is released at port arrival.
**Suggested fix:** Name the case in the ponytail, or expire twins.
**Resolution:** Fixed: the `ponytail:` names both leftover cases (rare: `point` rarely repeats). P3, no re-review.

### F-570 [P3] closed - Forged-pick browser tests no longer prove pickCounts or the schema

**File:** tests/browser/picking.spec.ts, tests/browser/editMode.spec.ts
**Found:** 2026-12-15 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** A window pick is now ignored whole, so these tests pass without `pickCounts`; the twin bookkeeping has browser coverage only.
**Suggested fix:** Say so in the tests; a unit test of the twin logic needs it extracted from the $effect.
**Resolution:** Fixed: a comment on each points at the unit tests (commentPick.test.ts, frameMessageSchema.test.ts). Twin unit test not added (needs an extraction; browser specs cover real picks). P3, no re-review.

### F-571 [P3] unverified - A forged window cd:ready clears its own frame's pick and Edit drafts

**File:** src/webview/hostBridge.svelte.ts, src/webview/editState.svelte.ts
**Found:** 2026-12-15 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-sonnet-5-5 high)
**Why it matters:** A forged `cd:ready` is still routed (its port is ignored): it clears that frame's chrome pick, inspector and open Edit drafts (`handleFrameReady`). Own frame only, no activation; predates F-415.
**Suggested fix:** Route only the armed cd:ready (the one whose port was taken) to onFrameMessage.
**Resolution:** Lead from the F-415 audit; not reproduced.

### F-580 [P3] unverified - Cursor on Windows may send roots in a form the native-path rule refuses

**File:** src/mcp/resolveWorkspaceRoot.ts:31
**Found:** 2026-12-15 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** If Windows Cursor sends `uri.path`-style roots (`/c:/Users/x`) instead of `fsPath` (`c:\Users\x`), `absoluteFolder` refuses them (root `/` is one character) and every Cursor call on Windows is `NO_WORKSPACE`. The 2026-12-12 reproduction ran on macOS.
**Suggested fix:** One F5 check on Windows Cursor (stderr `workspace roots` line) before release; accept that form only if Cursor sends it.
**Resolution:** Lead only; needs a Windows machine.

### F-581 [P2] open - Two Cursor windows share one server, so an agent can write into the other window's project

**File:** src/mcp/registerVibeboardMcp.ts:34
**Found:** 2026-12-16 by live F5 check (15b; Cursor, Grok 4.6, installed 15b `.vsix`)
**Why it matters:** Cursor runs one vibeboard server for every window under one name. Opening or reloading a window re-registers it and restarts the server with that window's roots only. With `vibeboard` open first and `promo-stage` second, the agent in the `vibeboard` window listed and wrote into `promo-stage/.vibeboard/`. `main` leaks the same way through its env fallback.
**Suggested fix:** Its own `/fix`: try a per-window server (a registration name per workspace folder) in Cursor first, and check what every agent then sees in its tool list. 15b ships only a guard: the skill tells the agent to write nothing when `artboardsDir` is not its project, and the docs say to use one Cursor window at a time.
**Resolution:** Deferred to its own /fix by Bombic, 2026-12-16; mitigated in 15b by the skill guard and docs.

### F-582 [P3] open - The skill's artboardsDir guard is not scoped to Cursor

**File:** skills/vibeboard/SKILL.md:34
**Found:** 2026-12-16 by /audit independent review (scope: current; lenses: all)
**Why it matters:** The guard says "if `artboardsDir` is not inside the project you are working in, write nothing". Its remedy names Cursor windows, but the condition itself is general. A client without roots support whose user deliberately points `VIBEBOARD_WORKSPACE_ROOT(S)` at a designs folder outside the agent's own project (or an agent that picks a second root with `rootPath`) can read this as a reason to refuse every write. The README and the docs present the guard as Cursor-only.
**Suggested fix:** Scope the condition in the skill to Cursor, for example "In Cursor, if `artboardsDir` is not inside ...". This is a line below the Essentials, so the cap is unaffected. Then rerun `agentSkill.test.ts`.

### F-585 [P3] open - writeAsset can rename over a file created between its lstat and the rename

**File:** src/disk/assets.ts:212
**Found:** 2026-12-16 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** The missing-file branch checks with `lstat`, then `writeUtf8` renames the temp file over the name. A different file placed there in between (by hand or another tool) is replaced silently, against the contract "never over different bytes". The name is a 64-bit content hash, so the window is very unlikely to matter.
**Suggested fix:** For the missing case, `link(temp, filePath)` (fails with `EEXIST`) then unlink the temp, falling back to the compare path on `EEXIST`; or record the window as a `ponytail:`.
**Resolution:**

### F-589 [P3] open - attributeValueRange is a near-twin of readStyleAttribute

**File:** src/disk/assetReferences.ts:60
**Found:** 2026-12-16 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Both find the raw `=`, skip whitespace and take the quoted range from parse5's attribute span (`artboardEdit.ts:288`), with different edge handling (`readStyleAttribute` handles parse5's empty unquoted `style=>` span). Rules 03 and 05 call a twin helper a bug. The ASCII-whitespace pattern is also defined again in `assetReferences.ts`, `embeddedImages.ts` and `assetUrls.ts`.
**Suggested fix:** Build `readStyleAttribute`'s value range on `attributeValueRange` (keeping its empty-span case), and import one whitespace pattern.
**Resolution:**

### F-590 [P3] open - The too-large test does not prove the other images in that document still extract

**File:** src/disk/embeddedImages.test.ts:164
**Found:** 2026-12-16 by /audit (scope: current; lenses: tests) (found by: literalist)
**Why it matters:** Step 3's Done when asks for `too-large` "while the other images in the same document still extract", with no decode. The test checks `checkEmbeddedImageValue` alone (a 64 MiB document parses too slowly), so that clause has no proof.
**Suggested fix:** Record in the spec's Verify that it is proven at the value level, or stub `MAX_ASSET_MB` small enough to test a whole document.
**Resolution:**

### F-595 [P3] unverified - No user doc says a video in canvas.html stays a file reference that may not play

**File:** docs/site/reference/limits.md:63
**Found:** 2026-12-16 by /audit re-review of F-583 (scope: current; lenses: all) (found by: both)
**Why it matters:** The handoff guide says `canvas.html` shows the images; a `<video src="assets/...">` left as a reference in the sandboxed srcdoc is probably refused like a `file://` image, so the preview may show only its poster. Not checked in a browser.
**Suggested fix:** Check a video in `handoffPreview.spec.ts`; if refused, add one clause to limits.md's Handoff bullet ("videos stay file references in `canvas.html` and may not play; open the frame's `index.html`").
**Resolution:**

### F-600 [P3] unverified - Building canvas.html near the budget may exhaust the MCP heap

**File:** src/disk/handoffCanvasHtml.ts:207
**Found:** 2026-12-16 by /audit re-review of F-592 (scope: current; lenses: performance) (found by: both)
**Why it matters:** The budget bounds the longest string, not peak memory: the data URLs, the inlined frame HTML, five `replaceAll` copies in `escapeHtml`, the markup array and the join can be alive at once, plus every asset Buffer from `readFrameAssets` and the old `canvas.html` the reuse check reads back. A frame with a non-Latin-1 character stores two bytes per unit. Near 256 M units this could reach Node's heap limit and crash the MCP process instead of returning an error. Arithmetic only, not measured.
**Suggested fix:** Measure one export near the budget; if it crashes, lower `IMAGE_BUDGET_UNITS` or escape once in a single pass.
**Resolution:**

### F-611 [P3] open - The embedded-image warning's identity still changes when two or more lines of base64-like text follow an image (F-607 residual)

**File:** src/disk/embeddedImages.ts:30-33 (WARN_SCAN), :152-163 (identities)
**Found:** 2026-12-17 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: breaker)
**Why it matters:** The run continues across each line break into any word made of `[A-Za-z0-9+/=]`, unquoted attributes included. F-607's second identity drops only the last line, so with two or more such lines after the payload, editing any line but the last makes an image that was already there look new. Probe at HEAD: base `<img src=data:image/png;base64,<12000 A>\nalt=a\nwidth=10>`, `alt=a` changed to `alt=b` returns `embeddedImages` count 1, bytes 9009; changing only `width=10` returns no warning. False warning only; the write succeeds; rare trigger.
**Suggested fix:** Stop the run at a continuation line that cannot be a base64 line (`[A-Za-z0-9+/]+={0,2}` only), or widen the existing `ponytail:` to name multi-line unquoted attributes; add the reproduction to the F-601 test.
**Resolution:**

### F-612 [P3] open - The canvas preview copies and re-encodes a shared image once per frame

**File:** src/disk/handoffCanvasHtml.ts:81-91
**Found:** 2026-12-17 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: breaker)
**Why it matters:** `readAssetBytes` returns a `Buffer`; `Buffer.from(bytes)` copies it before `toString('base64')`, and `dataUrls` is local to `buildPreviewFrameHtml`, so every frame that uses the same asset encodes it again. The 256 M-unit budget bounds the total, but peak memory and CPU grow with the frame count on top of F-600. Output is correct.
**Suggested fix:** Encode without the copy (`Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)`) and cache the `data:` URL per name in `buildCanvasPreviewHtml` next to `budget`.
**Resolution:**

### F-613 [P3] open - rawTextRange returns an inverted range for an unclosed <style> or <script>, so its url() references and images are missed

**File:** src/disk/assetReferences.ts:106-113 (callers :156, src/disk/embeddedImages.ts:314)
**Found:** 2026-12-17 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: literalist)
**Why it matters:** With no end tag, parse5's `endOffset` is the start tag's start, so `endTag?.startOffset ?? endOffset` gives `{ start: 7, end: 0 }` and an empty slice. Probe at HEAD: `assetReferences('<style>body{background:url(assets/x.png)}')` returns `[]`; with `</style>` it returns `x.png`. The panel's DOMParser still loads that url(), but the export neither copies nor inlines it, and `extract_images` counts a `data:` image there as other-place (in an unclosed `<script>`, other-place instead of script). Contradicts the spec's "CSS_URL runs over the raw slice" and assetReferences' "equal the set the panel loads". Malformed files only.
**Suggested fix:** Without an `endTag`, end at the last child text node's `sourceCodeLocation.endOffset` (or `html.length`), clamped to `>= start`; add one `assetReferences` test for an unclosed `<style>` with `url(assets/x.png)`.
**Resolution:**

### F-614 [P3] open - The spec and two comments still say registering extract_images last keeps the cached tool-list prefix, which F-609 gave up

**File:** blueprint/context/current-feature.md:180; src/mcp/artboardTools.ts:438-441; src/mcp/toolSchemas.contract.test.ts:226
**Found:** 2026-12-17 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: literalist)
**Why it matters:** F-609 changed `export_artboard`'s description, which is registered before `extract_images`, so the cached prefix no longer holds. F-609's resolution concedes this, but no spec Decision records it (spec Goal: where the spec decides differently it says so under Decisions), and the step 5 text and two comments still give the old reason. Docs and rationale only.
**Suggested fix:** Add a Decision line for F-609's trade-off; reword the two comments to say the order is kept stable, not the cache.
**Resolution:**

### F-623 [P3] open - The gallery's resize-handle shots time out: the handles show only in Edit mode since 0.5.4

**File:** tests/browser/gallery/states/stage.ts:151 (`resize-handle-hover`, `drag-resize-mid`)
**Found:** 2026-12-18 by /implement (`pnpm gallery`; local only, not in Verify or CI)
**Why it matters:** Both states open the panel in Interact mode and wait 30 s for `[data-cd-frame-resize]`, which is not there, so four shots fail and `pnpm gallery` exits 1 for every run.
**Suggested fix:** Switch to Edit mode before the two shots.
**Resolution:** Not caused by the design skills fix; its own `/fix`.
