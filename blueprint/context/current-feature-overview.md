# Fix: Middle-pan tests overshoot under load - Overview for review

Source of truth: `blueprint/history/fixes/middle-pan-tests-overshoot-under-load.md`. This file is the steering summary, not the build spec.

## TL;DR

The CI browser job failed because three pan tests overshot on a busy machine. The tests now wait for
the screen to update after each held mouse move. No product code changed.

## What you will see

| Check | Result |
| --- | --- |
| Pan tests under load | 199 of 200, plus one browser launch timeout; that test then 40 of 40 |
| With the zoom correction removed | all four zoom tests fail |
| `pnpm test:browser` | 488 passed (8 serial); gallery and showcase skipped |

## Decisions locked

- Fix the tests, not the product. Real Cursor reports screen coordinates that do not follow the frame
  (15e capture).
- These tests no longer send a move before the frame has moved.

## Your actions

- Optional, F5: middle-drag fast inside a frame while the machine is busy. The stage should not run
  ahead of the mouse.

## Done means

- The CI browser job passes after the push.
