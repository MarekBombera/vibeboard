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
