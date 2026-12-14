# Fix: Pick polls give up before the first pick, and red browser runs still land - Overview for review

Source of truth: `blueprint/history/fixes/pick-polls-give-up-before-the-first-pick.md`. This file is the steering summary, not the build spec.

## TL;DR

CI's browser job has been red since 2026-12-11. A test helper throws when no pick has arrived yet,
and Playwright's `expect.poll` gives up on a throw instead of retrying. The helper now waits for the
first pick. Separately, `/complete` will require a green browser suite, so red runs stop landing.

## What you will see

- One helper change removes the trap from 16 polls in 5 spec files.
- A new picking test proves the wait. The race does not reproduce on the M4 (330 of 330 passed under load).
- AGENTS.md gets a **Before landing** rule: no `/complete` without a green full `pnpm test:browser`
  (docs-only work skips it), with bounded rerun steps for a red run.
- No product code changes.

## In / out of scope

| In | Out |
| --- | --- |
| `lastPick` waits for the first pick | Fixing `picking.spec.ts:253` (next `/fix`) |
| One test that proves the wait | `frameOf(...).title()` polls (noted under F-552) |
| AGENTS.md, coding-standards, Playwright config wording | Git hooks, CI retries, browser suite inside `pnpm verify` |

## Decisions locked

- Fix the shared helper, not the 16 callers.
- The gate lives in `/complete` via AGENTS.md (Bombic, 2026-12-14). The overlay skill file is not edited.
- The strict gate starts at the next item. `picking.spec.ts:253` fails on `main` locally, so this item
  may land with that one failure. The next `/fix` repairs it.
- A red run: rerun the failing test alone on the branch and on `main`. A branch-only failure is the
  branch's bug. A `main` failure stops for Bombic. A flake gets one full rerun. A second red run stops for Bombic.

## What happened

| Check | Result |
| --- | --- |
| New picking test | passes; fails with the old helper |
| inlineEdit under load (30 repeats) | 330 of 330 |
| Other `lastPick` specs (5 repeats) | 655 of 655 |
| Full `pnpm test:browser` | 489 passed, 8 serial included (one earlier run hit 2 commentsPanel flakes, logged under F-552) |
| `pnpm verify` | 1651 tests passed |
| Audit (Opus 5.5 medium) | no P0 to P2; 5 P3 wording fixes, all closed |

## Your actions

- Push `main` (its own yes), then watch the CI browser job go green.
- Next: `/fix` for `picking.spec.ts:253` (F-552), the first item under **Before landing**.
