# Fix: Pick polls give up before the first pick, and red browser runs still land

**Type:** Fix
**Status:** verified
**Branch:** `fix/pick-polls-give-up-before-the-first-pick`

## The problem

### 1. Pick polls fail at once when the pick is late

The CI `browser` job (`.github/workflows/verify.yml`) has failed on every push since
2026-12-11. The last green run was "fix: abort abandoned asset reads, log each refusal
once".

| CI run | Commit | Failing test |
| --- | --- | --- |
| 49326223995 | `e5b1de2` | `inlineEdit.spec.ts:289` "Edit text in the Inspector starts typing from the keyboard" |
| 49300808183, 49275180630, 48821280585, 48806735447 | earlier | `inlineEdit.spec.ts:307` "a double-click on a button's text only picks; mixed content keeps the hint" |

Both fail with `Error: No cd:pick was captured.` about 1.3 s into the test, well
under the 5 s `expect` timeout. In run 49326223995, 479 tests passed and the 8
`@serial` tests never ran: a failing `parallel` test skips the `serial` project.

Cause (verified in source, Playwright 1.65.1; both reviewers confirmed it):

- `lastPick` (`tests/browser/harness.ts:343`) throws when the frame has posted no
  `cd:pick` yet.
- `expect.poll` runs its callback before its `try`
  (`playwright/lib/matchers/expect.js`, `invokePollMatcher`). A failed match retries;
  a thrown error ends the poll and fails the test at once.
- So `await expect.poll(async () => (await lastPick(page, 'a')).edit?.textState)`
  right after a click fails whenever the first read runs before the frame's first
  pick arrives.

It does not reproduce on the M4: on `main` (2026-12-14, load average about 40),
`playwright test -c tests/browser inlineEdit.spec.ts --project=parallel --repeat-each=30 --workers=12`
passed 330 of 330. So the proof of the fix is the new deterministic test in Step 1,
not a repeat run.

All 16 polls that call `lastPick` share this trap, not only the two that failed in CI:

| File | Lines |
| --- | --- |
| `tests/browser/inlineEdit.spec.ts` | 221, 292, 313, 319 |
| `tests/browser/deleteElement.spec.ts` | 223, 570, 602 |
| `tests/browser/dragMove.spec.ts` | 206 |
| `tests/browser/moveElement.spec.ts` | 414 |
| `tests/browser/editMode.spec.ts` | 502, 517, 520, 1525, 1553, 1707, 1811 |

The `?.` in `(await lastPick(page, 'a'))?.` (`editMode.spec.ts`, 18 occurrences)
never helps: `lastPick` throws before it returns. No caller relies on `lastPick`
rejecting (no `rejects`, `toThrow` or `catch` on it in `tests/browser`).

Product impact: none. Only the test helper is wrong.

### 2. Nothing runs the browser suite before landing

`pnpm verify` (the pre-commit gate) does not run `pnpm test:browser`. `/complete`
requires `Verify` only (`.claude/skills/complete/SKILL.md`), so a red browser suite
lands, and only CI shows it after the push. That is how CI stayed red for three days.

Bombic chose (2026-12-14):

- `/complete` requires a green full `pnpm test:browser`. No git hook, and
  `pnpm verify` stays as it is.
- The strict rule starts at the next work item. `picking.spec.ts:253` fails on `main`
  (2 of 3 alone with one worker, 2026-12-14; F-552), and it would block every landing
  until it is fixed. The next `/fix` repairs it.

Baseline on `main`, 2026-12-14: the `serial` project (`--project=serial --no-deps`)
passed 8 of 8.

## The fix

### Part 1: test-only, nothing under `src/` changes

- `lastPick` waits for the frame's first pick instead of throwing at once:
  `await expect.poll(async () => (await picksOf(page, frameId)).length, { message: 'wait for a cd:pick' }).toBeGreaterThan(0)`,
  then it returns `(await picksOf(page, frameId)).at(-1)`. Keep the `undefined` throw
  after the wait so the return type stays `FramePickMessage`.
- One comment on `lastPick` says two things:
  - why it waits: a throw ends `expect.poll`, a failed match does not;
  - inside a caller's `expect.poll`, a pick that never comes usually fails as the
    caller's timeout.

  The message is also the step title in traces, so it reads as a wait, not a failure
  (F-556). The comment is two lines (F-560).
- No caller logic changes. Callers that run after a pick exists get it at once, as
  now. Polls that need a newer pick keep retrying on a mismatch, as now.
- Remove the dead `?.` after `(await lastPick(page, 'a'))` in `editMode.spec.ts`,
  all 18 occurrences (polls and plain `expect`s).
- Keep every assertion and timeout. No retries, no `@serial`, no wider waits.

Why not the alternatives:

- Rewriting the 16 polls to `(await picksOf(page, 'a')).at(-1)?.…` fixes them but
  leaves the trap in the helper for the next caller (rule 03: fix the shared function
  once).
- Returning `undefined` from `lastPick` would force about 35 non-poll callers to
  handle a case they never meet.
- `expect(...).toPass()` per caller is longer at every call site, and `toPass` has no
  timeout by default.

### Part 2: the browser suite gates `/complete` (docs only)

Do not edit `.claude/skills/complete/SKILL.md`: it is AI Blueprint overlay, and an
overlay update would overwrite it (AGENTS.md). The Verify command stays exactly
`pnpm verify`. The browser run is a separate, named precondition so no reader takes it
as part of Verify.

1. `AGENTS.md`: keep the **After work** line as it is. Add a new paragraph right
   after it, with this text:

   > **Before landing:** `/complete` creates the work commit only after a green full
   > `pnpm test:browser` on the tree it commits: every `parallel` test passed, and the
   > `serial` project ran and passed. A run from earlier in the session counts only if
   > no tracked file changed since, other than `*.md` files and files under `blueprint/` or
   > `docs/`. Work that changes only such files skips the run. Record the run (date,
   > passed count) in the spec's `Verify` section. A red run blocks the commit. Rerun
   > each failing test alone (`--repeat-each=5`) on the branch and on `main` (in a clean
   > worktree of `main`):
   > - fails on the branch only: the branch fixes it;
   > - fails on `main` too: record it as a finding, stop, and ask Bombic (a fix for
   >   it is its own `/fix` in its own worktree or clone);
   > - passes in both: a flake; record it under F-552 and rerun the full suite once.
   >
   > After two red full runs in a row with no branch change between them, stop and
   > ask Bombic.

2. `AGENTS.md` **Commands**, the `pnpm test:browser` bullet: replace "is not in
   Verify; CI runs it as the `browser` job in `verify.yml`" with "is not in Verify;
   `/complete` requires it green (**Before landing**), and CI runs it as the `browser`
   job in `verify.yml`".
3. `blueprint/context/coding-standards.md` **Browser Verification**: replace the
   paragraph with "No app server: `pnpm test:browser` proves chrome and iframe
   behavior, and a green full run gates `/complete` (`AGENTS.md` **Before landing**;
   CI runs it too). F5 covers Cursor-only checks. How to write them:
   `.claude/rules/09-tests.md`." This also fixes the stale pointer to a "`Browser
   tests`" section that AGENTS.md does not have.
4. `tests/browser/playwright.config.ts`, the comment line "Not in Verify; CI runs it
   (verify.yml `browser` job)." becomes "Not in Verify; `/complete` requires it green
   (AGENTS.md Before landing), and CI runs it (verify.yml `browser` job)."

The new paragraph applies from the next work item (Bombic, 2026-12-14). This item's
own landing rule is in Step 2.

## Build steps

- [x] **Step 1: `lastPick` waits for the first pick.** 2026-12-14, M4 10 cores: new
      test 5 of 5; with the old `lastPick` it failed with `Error: No cd:pick was
      captured.` (harness.ts throw), then the fix was restored; inlineEdit 330 of 330
      (load average 8 to 41); the four other specs 655 of 655 with `--repeat-each=5`,
      no other failures; nothing under `src/` changed.
      Done when:
      - `tests/browser/picking.spec.ts` has one new test in Comment mode, steps in this
        order: `openPickingStage(page)`, `toggleComment(page, true)`,
        `revealChangeButton(page, stage)`, then
        `expect(await picksOf(page, 'a')).toHaveLength(0)`, then
        `const pending = lastPick(page, 'a')`, then `clickAt(page, centerOf(button))`,
        then `expect((await pending).tagName).toBe('button')`. Setup comes before
        `pending` starts, so the wait covers only the click.
      - With the old `lastPick` restored, that test fails, with any error (likely
        `No cd:pick was captured.` or an unhandled rejection). Record the error in
        this step's notes, then restore the fix.
      - Smoke check, not proof: after `vp build -c vite.webview.config.ts` and
        `vp build -c vite.sidebar.config.ts`, the 330-run command in The problem
        passes all 330. Record the load average.
      - `deleteElement.spec.ts dragMove.spec.ts moveElement.spec.ts editMode.spec.ts`
        with `--project=parallel --repeat-each=5` shows no `No cd:pick was captured.`
        failure. Record other failures; do not fix them here (F-552).
      - `git status` shows no change under `src/`.
- [x] **Step 2: the browser suite gates `/complete`.** 2026-12-14: the four edits
      are in; `pnpm verify` passed; full `pnpm test:browser` green (see Verify), so the
      `--no-deps` serial run was not needed. Also noted picking.spec:253 and the
      `frameOf` polls under F-552.
      Done when:
      - the four edits in Part 2 are in, with the quoted text as written;
      - `pnpm verify` passes;
      - a full `pnpm test:browser` on the branch fails no `parallel` test other than
        `picking.spec.ts:253`. If `:253` fails, the `serial` project has been skipped,
        so run `playwright test -c tests/browser --project=serial --no-deps`, and it
        passes. Any other failure follows the **Before landing** rerun rules. Record
        both runs in `Verify`.

- [x] **Step 3: audit P3s F-556 to F-560.** 2026-12-14: neutral poll message and a
      two-line comment in `harness.ts`; **Before landing** says "tracked file", "a clean
      worktree of `main`" and "two red full runs in a row with no branch change between
      them".
      Done when: the new picking test and `inlineEdit.spec.ts` pass, `pnpm verify`
      passes, and a full `pnpm test:browser` passes.

## Verify

- `pnpm verify` and the Step 2 browser runs pass on the branch. Record the date and
  passed counts here.
  - 2026-12-14, 18:40: full `pnpm test:browser` 489 passed (481 `parallel`, 8
    `serial`), 0 failed, 288 skipped (local-only gallery and showcase); load average
    about 15. `picking.spec.ts:253` passed in this run.
  - 2026-12-14: `pnpm verify` passed (1651 tests).
  - 2026-12-14, after Step 3: `pnpm verify` passed (1651 tests). Full `pnpm test:browser`
    at 18:51 (load about 5) failed `commentsPanel.spec.ts:253` and `:935`; each passed
    5 of 5 alone on the branch and on `main` (clean worktree), so flakes, logged under
    F-552. The one rerun at 18:54 (load about 8): 489 passed (481 `parallel`, 8
    `serial`), 0 failed, 288 skipped.
- After landing and pushing (each needs its own yes), the CI `browser` job passes.
  `:253` passes in CI today; if CI shows a new failure, that is a separate item.
- Next item: the `/fix` for `picking.spec.ts:253` (F-552), the first under the strict
  rule.

## Out of scope

- Fixing `picking.spec.ts:253` (the next `/fix`).
- Polls over `(await frameOf(page, 'a')).title()` (`deleteElement.spec.ts`,
  `dragMove.spec.ts`, `moveElement.spec.ts`, `keyboardOnly.spec.ts`). They can throw
  during a frame reload, but no CI failure traces to them. Note them under F-552.
- The other flaky specs in F-552.
- A git hook, CI retries, or adding the browser suite to `pnpm verify`.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":11697,"specSha256":"05b6cc2e721c6af83a62987915f9655b76d77234422b70ccb89e55612c26bdb6","branch":"refs/heads/fix/pick-polls-give-up-before-the-first-pick","head":"e5b1de2d43bd96919b7518bc8be7ac06ebc9de5f","baseRef":"refs/heads/main","baseCommit":"e5b1de2d43bd96919b7518bc8be7ac06ebc9de5f","sourceTree":"36869623ac4d3a4991875375b6783e6a004e5a34","landing":"local-merge","absentOptional":[]} -->

## Findings

### pick-polls-give-up-before-the-first-pick/F-556 [P3] closed - Every passing lastPick logs a step titled "No cd:pick was captured."

**File:** tests/browser/harness.ts:347
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** Playwright 1.65.1 uses an `expect.poll` custom message as the step title (`expect.js:13341`), so traces and the HTML report show a green step that reads like a failure at about 50 call sites and every caller-poll iteration.
**Suggested fix:** Use a neutral message such as `'a cd:pick was captured'`, or drop the message and rely on the `undefined` throw.
**Resolution:** P3, no re-review. Message is now `'wait for a cd:pick'` (harness.ts:349); new picking test and the two inlineEdit tests 9 of 9, full browser 489 passed.

### pick-polls-give-up-before-the-first-pick/F-557 [P3] closed - Before landing does not say where to rerun a failing test on main

**File:** AGENTS.md:15
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** At `/complete` the branch work is uncommitted, so checking out `main` carries it over or refuses; AGENTS.md also forbids sharing one tree's `dist/` between parallel agents.
**Suggested fix:** Say "on `main` in a clean worktree" (the rerun rebuilds `dist/` there).
**Resolution:** P3, no re-review. AGENTS.md Before landing now says "in a clean worktree of `main`"; read of the changed lines.

### pick-polls-give-up-before-the-first-pick/F-558 [P3] closed - "A second red full run" does not say whether a branch fix resets the count

**File:** AGENTS.md:22
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** After "the branch fixes it", the next full run could count as the second red run and stop work that is making progress.
**Suggested fix:** "After two red full runs in a row with no branch change between them, stop and ask Bombic."
**Resolution:** P3, no re-review. Now "After two red full runs in a row with no branch change between them"; read of the changed lines.

### pick-polls-give-up-before-the-first-pick/F-559 [P3] closed - "No file changed since" can be read as including dist/

**File:** AGENTS.md:11
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** `pnpm verify` and `pnpm test:browser` rebuild `dist/`, so a literal reader treats any later Verify as voiding the green run.
**Suggested fix:** "no tracked file changed since".
**Resolution:** P3, no re-review. Now "no tracked file changed since"; read of the changed lines.

### pick-polls-give-up-before-the-first-pick/F-560 [P3] closed - The lastPick comment runs to three lines

**File:** tests/browser/harness.ts:343
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** Rule 04 allows exported helpers at most a one-line purpose doc; the spec asked for both points, which are a real why and a gotcha.
**Suggested fix:** Tighten to two lines, keeping both points.
**Resolution:** P3, no re-review. Comment is two lines, both points kept (harness.ts:343-344); `pnpm verify` passed.
