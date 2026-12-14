# Fix: Middle-pan tests overshoot under load

**Type:** Fix
**Status:** verified
**Branch:** `fix/middle-pan-tests-overshoot-under-load`

## The problem

The CI `browser` job (`verify.yml`) fails on the push of `3d004a1`: three held
middle drags in `tests/browser/stage.spec.ts` move the stage further than the
mouse. All three are in the `parallel` project.

| Test | Moved | Expected |
| --- | --- | --- |
| `a middle drag over a frame at 25 % moves the stage by the hand's move` | 100 | 80 |
| `middle pan crosses a frame edge before release at 200 %` | 70 | 60 |
| `a middle-button drag pans over an element that captures the pointer, and the design never sees the press` | 90 | 80 |

It is not Linux-only. It reproduces on macOS (Apple M4, 10 cores) under load:

```sh
pnpm exec vp build -c vite.webview.config.ts
pnpm exec playwright test -c tests/browser stage.spec.ts \
  --grep "middle drag over a frame at|middle pan crosses a frame edge before release at|pans over an element that captures" \
  --repeat-each=40 --workers=12
```

Observed with temporary instrumentation:

- The extra distance is already in the frame's own `cd:pan` deltas. No
  `cd:pan-move` relay or chrome `pointermove` happens.
- The frame reads `screenX - clientX` differently after each pan, so here
  `screenX` follows the frame's position.

Inferred cause: the next mouse move is sent before the panned frame has moved, so
`screenX` and `clientX` describe two different positions and the applied pan is
counted twice.

Product impact: none expected. The 15e capture in real Cursor showed `screenX`
independent of the frame. The fixed build's own F5 pan check was never run.

## The fix

Test-only. Nothing under `src/` changes.

- Add `moveHeld({ page, from, to, steps })` in `tests/browser/stage.spec.ts`,
  next to `middleDrag` (only this spec needs it). For `i` from 1 to `steps` it
  moves to `from + (to - from) * i / steps` (Playwright's own linear steps), then
  awaits the harness `nextAnimationFrame(page)` twice. That waits on the chrome
  page, which applies the pan.
- Every held-middle `page.mouse.move` goes through it, single moves included:
  - the move in `middleDrag`;
  - the drag back at the end of each mode in the pan-across-modes test;
  - all three moves in the edge-crossing test (out to `target`, back to `start`,
    then 60 px left);
  - both moves in `a middle release delivered to the chrome ends the frame drag
    at that point, over any frame`.
- The page-scale test already polls after each held move. Leave it.
- A `ponytail:` comment on the helper says why it waits and what it gives up:
  these tests no longer send a move before the frame has moved.
- Keep every assertion and tolerance. No retries, skips or wider `toBeCloseTo`.

Why this wait:

- A per-step state wait does not work: at 25% and 200% the frame holds its first
  moves to calibrate, so a step can change nothing observable.
- `@serial` would leave the race in place and only make load rarer, and a failing
  `parallel` test skips the `serial` project.

In a probe, a stepped `middleDrag` passed 120 of 120 runs under the same load
(frame drag and capturing element). The edge-crossing tests were not tried.

## Build steps

- [x] **Step the held middle drags.** 2026-12-14, M4 10 cores: 199 of 200 under
      load plus one Chromium launch timeout, then that test 40 of 40; with the
      correction removed all four 25% and 200% tests failed on distance;
      `test:browser` 488 passed (8 serial), `verify` 1651 passed.
      Done when:
      - the command above passes all 40 repeats of every matched test on the
        same machine;
      - with the `(zoom - 1) * event.client*` terms removed from `screenPoint`
        (`src/webview/frame/stageZoom.ts`) and the webview rebuilt, at least one
        25% or 200% test fails on a box distance in an unloaded run (record
        which);
      - after restoring and rebuilding, `git status` shows no change under
        `src/`, and `pnpm test:browser` and `pnpm verify` pass.

      If an edge-crossing test still fails with stepping, stop, report it and
      land nothing.

## Verify

- The CI `browser` job passes after landing and pushing (the push needs its own
  yes). Its `serial` project has not run there since 15e, so it can show new
  failures. Those are a separate item.
- Optional, F5 (not a gate for a test-only change): middle-drag fast inside a
  frame while the machine is busy. The stage follows the mouse without running
  ahead. If it runs ahead, that is a product `/fix`.

## Out of scope

- The `inlineEdit.spec.ts` double-click test that failed once in an earlier run.
- The other flaky specs in F-552.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":4669,"specSha256":"7dae66532f3542e8b81e0b3531c043616778e9e32d9e20db5c1b40b3369bc8c1","branch":"refs/heads/fix/middle-pan-tests-overshoot-under-load","head":"3d004a193b8109d051715700a2c187e5c0d82a5c","baseRef":"refs/heads/main","baseCommit":"3d004a193b8109d051715700a2c187e5c0d82a5c","sourceTree":"69d36da652d14b8805af12464efeef152344392c","landing":"local-merge","absentOptional":[]} -->
