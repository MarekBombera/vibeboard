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

### F-37 [P3] fixed - Spec close-out note overclaimed which findings it closed

**File:** blueprint/context/current-feature.md (Implementation notes)
**Found:** 2026-11-29 by /audit re-review (Opus)
**Why it matters:** "F-30 to F-36 closed out" included unverified F-34 and then-unreviewed F-35/F-36.
**Suggested fix:** Name the IDs the note covers.
**Resolution:** The note names F-31–F-33, F-35, F-36 and F-30's test, and says F-34 stays unverified.
