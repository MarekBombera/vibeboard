# Findings

> **Generated file.** The findings ledger: review findings raised by `/audit`
> against the work in progress, each with a durable ID, severity (P0-P3), and
> status. `/implement` marks repaired findings `fixed`, a later `/audit` pass
> moves them to `closed`, and `/complete` refuses to land while any P0 or P1
> finding is `open` or `fixed`, then archives resolved findings with the work
> and resets this file.

### F-34 [P3] unverified - One picking.spec hover timeout under a 4x parallel repeat

**File:** tests/browser/picking.spec.ts:167 ("Comment mode: both frames hover…")
**Found:** 2026-11-29 by /implement parallel repeat run
**Why it matters:** A single 5 s timeout waiting for a `cd:hover` message, once in about 2,800 branch runs (passes 30/30 alone, 1,896/1,896 in two later 4x repeats); `main` passed 924/924 in one 4x repeat. The test opens via `openPickingStage`, which already waits for both frames to reveal; no causal path from this change is known.
**Suggested fix:** None yet: watch for a recurrence; if it repeats, trace whether the hover is posted before `cd:mode` reaches the frame under load.
**Resolution:** Dual re-review (Opus) traced the hover path: no causal link from this diff (concealed class and pointer-events drop in the same style recalc as the report; no width change or reload in that test; cd:mode and hover routing untouched). Stays unverified.

### F-64 [P3] unverified - Windows subst drive may realpath to a UNC path Claude does not key

**File:** src/host/agentConnectView.ts:118
**Found:** 2026-12-01 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** If Node's `realpath` maps a `subst` drive to a UNC path while Claude Code keys local entries by its own cwd form, a local entry is not found and reads as `none`; Reconnect would then not remove it and `claude mcp add` would still succeed at user scope (local wins).
**Suggested fix:** Probe Claude Code on Windows with a subst drive (spec Facts recipe); follow its keying.
**Resolution:** Lead only; needs a Windows machine.

### F-66 [P3] unverified - Oracle property test timed out once in a full `pnpm verify`

**File:** src/webview/frame/selectorMatch.oracle.test.ts:142
**Found:** 2026-12-02 by /audit independent review (scope: current; lenses: all; outside the 12d delta)
**Why it matters:** The first `pnpm verify` of this review failed on `selectMatches agrees with happy-dom on random simple trees` with Vitest's default 5 s timeout (84 worker files in parallel); it passed alone in about 1 s and on the immediate full rerun (1072/1072). The 12d delta does not touch this file or `selectorMatch.ts`. A recurrence would make the Verify gate flaky at `/complete` and in CI.
**Suggested fix:** None yet: watch for a recurrence; if it repeats, give this property test an explicit timeout or a fixed `numRuns`.
**Resolution:** Lead only.

### F-76 [P3] unverified - Cursor can drop a new panel, and the move would take the active code file

**File:** src/host/handleOpenArtboard.ts:17
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Cursor's `$createWebviewPanel` returns early while `shouldBlockNewPanelsFromPoppingUpIfTimeIsLessThan` is set (up to 10 minutes during its first-run import of VS Code settings, plus 20 s). The extension still holds a panel that reports active, so **Open in new window** in that window would move the user's active code file. Plain Open already leaves an invisible panel there (existing behavior).
**Suggested fix:** Check `vscode.window.tabGroups.activeTabGroup.activeTab` (a `TabInputWebview` whose `viewType` ends in the artboard view type) before the move.
**Resolution:** Lead only: first-run import window only, read from Cursor's bundled code, not reproduced. Marked `ponytail:` at the wait with that upgrade path.

### F-77 [P3] fixed - Close-out nits: timeout test bound, entry-point wording, V7 and D2 text

**File:** src/host/handleOpenArtboard.test.ts:171; blueprint/project-plan.md:68; blueprint/context/project-overview.md:83; blueprint/context/current-feature.md (D2, V7)
**Found:** 2026-12-06 by /audit close-out review (scope: current; lenses: quality, tests) (found by: both)
**Why it matters:** The 1 s test passed for any timeout up to 1000 ms; "Open in new window (sidebar or Command Palette)" used the button label for the palette command; V7 still named a D6 "fallback" that is now the design; one over-long D2 line.
**Suggested fix:** Advance 999 ms and assert no log, then 1 ms; name both entry points; reword V7; wrap D2.
**Resolution:** Fixed as suggested; handler tests 7/7. Not re-reviewed (Bombic: done after this round); does not block `/complete` (P3).

### F-225 [P3] open - Architecture diagram cannot cite reloadFromDisk.ts until it is on main

**File:** docs/architecture/diagram.json (Commands component sources)
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The spec asked the Commands card to cite `src/commands/reloadFromDisk.ts`; `render-architecture.mjs` validates cited paths at the merge base with `origin/main`, so a new file fails the render until it lands. The sublabel names Reload; the source citation is a post-merge follow-up that would otherwise be lost when the spec is archived.
**Suggested fix:** After 13h is on `origin/main`: swap one Commands source for `src/commands/reloadFromDisk.ts` ("Reload from Disk"), `pnpm architecture:render`, review, `pnpm architecture:reviewed`.
**Resolution:** Still open after 13h landed on local main (2026-12-06): the render checks cited files against `origin/main`, which lacks the file until main is pushed. The Commands sublabel now reads "Open, Export, Reveal, Reload" (12f's "New window" stays on the `open, or open in a new window` edge; the longer sublabel failed the readability check).

### F-229 [P3] fixed - Chart labels and the spec test plan still read as before the repairs

**File:** blueprint/context/system-map.md (9e and 9i charts, the `adoptEditAnswer` lines); blueprint/context/current-feature.md (Testing, Step 2)
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Both charts said "no reload" right above the new conditional reload block, and the Step 2 test plan named `isDraftOutdated` / `blockedTargetCopy` as test surfaces after they went module-private.
**Suggested fix:** Reword both labels; point the plan line at `popoverStatus`.
**Resolution:** Labels now read "no reload unless a reload post rebuilt it (13h)"; the Step 2 line says the cases run through `popoverStatus`. Docs only.

### F-253 [P2] unverified - `document.hasFocus()` with Cursor's out-of-process frames

**File:** src/webview/pageKeys.svelte.ts:229
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Every forwarded id needs `activeElement === iframe && document.hasFocus()`. If the chrome's `hasFocus()` is false while a cross-process frame holds focus, C, Esc and undo from frames stop working in Cursor, and rung 6 leaves a keyboard user stuck in an Interact design. Playwright runs frames in-process and cannot show it.
**Suggested fix:** Step 9 F5 check; on a fail, drop `hasFocus()` for non-history ids (spec change before `/complete`).
**Resolution:** Pending Bombic's F5 (step 9). The re-review adds: shipped 9f frame undo checked only `activeElement`, so step 9 must test undo from a focused Edit frame too, and that `focusStop`'s reveal (`:focus-visible` after a key in an out-of-process frame) pans in Cursor.

### F-254 [P3] unverified - The zoom select advertises keys it does not take while focused

**File:** src/webview/Toolbar.svelte (zoom `<select>`)
**Found:** 2026-12-06 by /audit (scope: current; lenses: quality) (found by: breaker)
**Why it matters:** Its `title` and `aria-keyshortcuts` list `+ / − / ⇧0` (the spec's control map), but a focused select is zone `overlay`, so those keys go to the select's type-ahead instead.
**Suggested fix:** None needed if `aria-keyshortcuts` is read as "keys that do this from the page"; otherwise drop the attribute from the select (spec change).
**Resolution:** Kept as the spec's control map requires; a lead for Bombic's F5 / screen-reader pass.

### F-255 [P3] fixed - The focus fallback could jump to an unrelated, off-screen stop

**File:** src/webview/Stage.svelte:169
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** `focusViewport` (thread closed by an agent update, a pin that cannot take focus, the panel or inspector unmounting) moved focus to the stop label even when that frame was off-screen and unrelated, so the next arrow key could nudge it and write `frame:place`.
**Suggested fix:** Use the stop only when it is in view.
**Resolution:** `focusViewport` focuses the stop only when its label is inside the viewport, else the viewport.

### F-256 [P3] fixed - Edit mode reference still missed the new keys

**File:** docs/edit-mode.md:9
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: both)
**Why it matters:** It named only ↑ / ↓, not ← / → siblings or ↓ descending, nor Esc reverting a text box, nor the any-mode undo rule.
**Suggested fix:** One clause each.
**Resolution:** Lines 9, 22 and 44 updated; the system-map undo sequence and the Comment-mode `cd:key {escape}` were updated too (F-243 residual).

### F-257 [P3] fixed - Esc in an inspector colour swatch did nothing

**File:** src/webview/pageKeys.svelte.ts:216
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** The swatch is text entry (zone overlay) but carries no `data-cd-field`, so the field revert never ran on a control that previews into the same draft.
**Suggested fix:** Resolve the field through the Field wrapper.
**Resolution:** The revert finds the field via `[data-cd-inspector] .field` then its `[data-cd-field]` (Field.svelte untouched).

### F-258 [P3] fixed - Closing the sheet could return focus to a removed element

**File:** src/webview/pageKeys.svelte.ts:274
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** If what had focus was removed while the sheet was open, focus fell to body.
**Suggested fix:** Fall back to the stage when the element is gone.
**Resolution:** `closeSheet` focuses the saved element only when it is connected, else `focusViewport()`.

### F-259 [P3] fixed - Two tests asserted less than their titles

**File:** tests/browser/keyboard.spec.ts:265, src/webview/shortcuts.test.ts:89
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: tests) (found by: breaker)
**Why it matters:** "An Interact frame forwards only C and Escape" checked a label that a forwarded N could never focus; a unit test named an applies-when rule but proved code precedence.
**Suggested fix:** Assert the frame keeps focus; rename the unit test.
**Resolution:** The browser test asserts frame c keeps focus after `e` and `n`; the unit test is "a code row wins over a character row on the same key".

### F-260 [P3] fixed - Minor drift: redundant width lookup and a misplaced comment

**File:** src/webview/Stage.svelte:293, src/webview/shortcuts.ts:51
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: quality) (found by: literalist)
**Why it matters:** Each label re-found its frame for a width the label already has; the capture-phase comment sat over the whole meta table.
**Suggested fix:** Use `label.width`; move the comment onto undo / redo.
**Resolution:** Done.

### F-261 [P3] fixed - `revealFrame` centred the frame without its label and without a viewport guard

**File:** src/webview/canvasState.svelte.ts:370
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: both, as leads)
**Why it matters:** On a frame that just fits, N could leave the focused stop label (24 px above the frame) off-screen; an unmeasured viewport (0 px) would commit a view centred on nothing (`jumpView` guards this, `revealFrame` did not).
**Suggested fix:** Reveal the frame plus its label band; return on a 0 viewport.
**Resolution:** Both done (the label's top comes from `CanvasState.layout`, so the embedded stage geometry is unchanged); the N / Shift+N browser test now checks the frame-plus-label box is centred.

### F-262 [P3] unverified - Cmd/Ctrl+Z on a non-text control in an overlay in Edit now reaches the editor

**File:** src/webview/pageKeys.svelte.ts:170
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Shipped 9f took Cmd/Ctrl+Z in Edit everywhere outside text fields; now a focused Pages menu row, thread button or the sheet is zone overlay, so the key goes on to the workbench. It matches the spec's zone (a), but VS Code's own undo could then act on an editor.
**Suggested fix:** Check at F5 what the workbench does with it; if harmful, take undo / redo in capture before the overlay check in Edit.
**Resolution:** Lead for Bombic's F5 (step 9).

### F-263 [P3] unverified - One stage.spec label-drag timeout in a full browser run

**File:** tests/browser/stage.spec.ts:441 ("a posted request names the page of the last canvas:updated")
**Found:** 2026-12-06 by /implement full browser run (13g1)
**Why it matters:** One 5 s timeout waiting for the drag's `frame:place` in one of three full `pnpm test:browser` runs; it passed 5/5 alone and in the next full run (302/302). Label pointerdown now also focuses the stop (`onStopFocus`); `revealFocused` skips non-`:focus-visible` focus, so no causal path is known.
**Suggested fix:** None yet; if it recurs, trace whether a stop-focus pan lands between pointerdown and the first move.
**Resolution:**

### F-306 [P3] unverified - Get Started falls back only when the walkthrough command throws

**File:** src/commands/getStarted.ts
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** If Cursor's `workbench.action.openWalkthrough` resolves without showing anything, the user sees nothing and the README fallback never runs.
**Suggested fix:** The spec's Step 4 F5 check in Cursor decides; if it does not render, add the `vscode.cursor?.mcp` step 0 to go straight to the README.
**Resolution:** Pending Bombic's batched F5.

### F-341 [P3] unverified - One editMode.spec border-style select timeout in a full browser run

**File:** tests/browser/editMode.spec.ts:1420 ("an out-of-list value shows as an extra option and choosing it posts nothing")
**Found:** 2026-12-07 by /complete full browser run (13b, load average about 17)
**Why it matters:** `selectOption('none')` waited 30 s with "did not find some options" in one of three full `pnpm test:browser` runs; it passed 8/8 alone and in the next full run. 13b does not touch the inspector or edit mode, so no causal path is known.
**Suggested fix:** None yet; if it recurs, check whether the field rendered for an earlier pick when the select was read.
**Resolution:**

### F-295 [P3] fixed - Moving every placed frame to the end reordered export and handoff group folders

**File:** src/disk/canvasLayout.ts (`placeCanvasFrame`)
**Found:** 2026-12-07 by fresh review (Opus medium), fix/starter-frame-and-codex-routing
**Why it matters:** The first F-294 build moved even a stored target to the end, so a label-only `place_frame` or an unmoved drag reordered `canvas.json`; export section order follows it and `assignGroupFolders` hands out `-2` suffixes in first-seen order, so two groups sharing a slug could swap folders between exports.
**Suggested fix:** Keep a stored target in its slot; append only a target with no stored entry.
**Resolution:** Fixed 2026-12-07: a stored target is updated in place; test "place keeps a stored target in its slot".

### F-296 [P3] fixed - "Placed frame draws on top" holds only after the panel reloads

**File:** src/disk/canvasLayout.ts (comment), blueprint/context/current-feature.md, findings F-294
**Found:** 2026-12-07 by fresh review (Opus medium), fix/starter-frame-and-codex-routing
**Why it matters:** An open panel keeps first-seen frame order (`mergeCanvasFrames`, Stage.svelte), so the disk order F-294 writes changes z-order only on the next panel load; the records claimed more.
**Suggested fix:** Reword the records, or paint in posted order in the chrome (13f).
**Resolution:** Fixed 2026-12-07 in the records and comment; live z-order left to 13f.
