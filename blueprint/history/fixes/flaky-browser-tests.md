# Fix: Flaky browser tests

**Type:** Fix
**Status:** verified, addendum included (see Addendum evidence); part 1 verified: repeat 30 on 1 worker 90/90 + 90/90; 5 workers x10 40/40; full pnpm test:browser 322 passed; pnpm verify exit 0; /audit current: 1 Sonnet reviewer, P2 + 3 P3 fixed. Rebased onto 91ab0ae (13l). F-263 and F-384 stay open (unverified) by Bombic's decision; landing does not wait on them.
**Branch:** fix/flaky-browser-tests
**Fixes:** F-341, F-381, F-382; addendum: F-383, F-34, F-66, F-225 (F-263, F-384 investigated)

## The problem

Three browser tests fail now and then, on unchanged `main` too, mostly under CPU load:

1. `pages.spec.ts` "a new draft on B replaces A's slot, and B's request names B".
2. `pages.spec.ts` "only the first page after a reload gets the saved thread back".
3. `editMode.spec.ts` "an out-of-list value shows as an extra option and choosing it posts
   nothing" (F-341: `selectOption` timed out with "did not find some options").

All three are races in the tests' own waits. Reproduced with `--repeat-each=40`, 8 workers and
6 CPU burners (3/80 fail on `main`; 12/80 with 12 burners, most of those plain starvation).

- **Test 3 (F-341):** it chooses `none` and then the extra option. Choosing `none` previews it in
  the frame, the frame re-posts the pick, and the computed value is now in the list, so the extra
  option is gone (product behaviour, as the select test above it asserts: "the re-post moves the
  select"). The test passes only when `selectOption(extra)` runs before that re-post lands. A
  probe that waits for the re-post (5 options) fails every time with the logged error. F-341 named
  the `'none'` call; the failing call is the second one.
- **Test 1, `clickTitle` on a remounted page:** a new document starts in Interact and only picks
  after the `cd:mode` that chrome sends back on its `cd:ready`. `stagePage` waits for the reveal
  (height report), which does not prove the frame applied the mode, so under load the click lands
  in Interact, no `cd:pick` comes, and the pick poll times out. (Root cause fixed in the product by
  the addendum's A1, F-383.)
- **Test 2, pins and the thread move:** `openPageA` (and the post-reload comment post) does not
  wait for the frame's `cd:anchor-rects` answer. Until it lands the pin and a thread open on it
  sit at the stored rect, then jump, so a click aimed before the jump misses (the pin in
  `openThread`, or the thread's Close button: "thread still visible"). The other specs' stage
  helpers (pins, commentsPanel) already wait for that answer.

## The fix

Test-only; no product code changes. (The addendum adds product code: A1 and its A1a guard.)

- `editMode.spec.ts`: choose the extra option first (asserting nothing posts), then `none`
  (asserting one post). Same coverage, no race.
- `pages.spec.ts`:
  - `untilAnchorsAnswered(page, comments)`: polls until the current document's latest
    `cd:anchor-rects` answer (messages since its `cd:ready`) names exactly those comment ids.
    `postStagedComments` posts a staged page's list and waits on it; `openPageA` and the
    post-reload post use it. The sibling "a reload that stages B restores B's thread" test,
    which posts B's list before staging B, waits on it after `stagePage(B)`.
  - `clickTitle`: before the click, moves the pointer over the title (1 px nudges) until the
    current document (messages since its latest `cd:ready`) has posted a `cd:hover`, which the
    frame posts only outside Interact. Same proof as `picking.spec.ts`'s reload test. Superseded
    by A1: the remounted document starts in the carried mode, so `clickTitle` clicks after the
    reveal again.
- No raised timeouts, retries or sleeps.

The remaining stress failures (load average above 50) are starvation, not races: a diagnostic
that kept waiting saw every missing `cd:ready` and height report arrive 7 to 23 s late.

The product window behind test 1 (a frame revealed before its `cd:mode` lands) is real but needs
load starvation (the reveal waits for load + 100 ms, the mode is sent at load); logged as P3
F-383, then fixed by the addendum's A1.

## Build steps

- [x] 1. Apply the two spec changes.

**Done when:** each of the three tests passes `--repeat-each=30` on 1 worker and once under 5
workers; the stress recipe above (8 workers, 6 burners, 60 repeats) shows no failure of the two
pages tests; one full `pnpm test:browser` passes; `pnpm verify` is green.

## Verify

- `CD_BROWSER_WORKERS=1 pnpm exec playwright test -c tests/browser <spec> --grep "<test>" --repeat-each=30`
- The full `pnpm test:browser`, then `pnpm verify`.

## Addendum: every fixable open finding (2026-12-07)

Bombic: fix every fixable open finding on this branch before landing. Out of scope (need F5 or
another OS): F-64, F-76, F-253, F-254, F-262, F-306.

### A1. F-383 [P3]: a new frame document starts in Interact (product)

**Root cause.** Every frame document's runtime started in Interact and took the real mode only from
the `cd:mode` chrome sends back on its `cd:ready`. A first load or remount is revealed on its first
height report (load + 100 ms); an Agent write, undo / redo or Reload from Disk reloads a frame that
stays revealed. Either way, a click before that answer lands acts on the design.

**Fix: carry the mode in the document.** `stampArtboardHtml` takes `mode` and sets it on the
runtime script (`FRAME_MODE_ATTRIBUTE`, `data-cd-mode`); the runtime reads
`document.currentScript` before any design script runs and starts `installCommentPicking` in it
(`isFrameMode`, else Interact). A mode toggled between the stamp and the runtime's first run is
posted to the old window and lost; the `cd:ready` answer corrects it, so that much smaller window
remains. `Frame.svelte` stamps with `untrack(() => mode)` (Stage passes its
`mode`), so a mode change never reloads a frame; `cd:mode` still carries it. The `cd:ready` answer
is unchanged. The exported `canvas.html` has no attribute and starts in Interact (its snapshot
changes only by the runtime source).

Rejected: holding the height report (and so the reveal) until the first `cd:mode`. It needs a
panel-only flag (the export never sends a mode) and does not cover a reload of a revealed frame.

Known ceiling (`ponytail:` in `commentPicking.ts`): a pick made in that round trip is forgotten by
the `cd:mode` answer while chrome keeps it (steps and scroll re-posts do nothing until the next
pick); a hover outline likewise stays until the next pointer move.

**A1a (audit, Breaker P2).** Starting in Comment or Edit, the frame would now block a design's own
load-time scripted events (an init `tab.click()`), which before always ran in Interact; in Edit,
every save reloads the frame. `blockWhilePicking` lets untrusted events through (blocking them
protects nothing: the script can change its own DOM). Test: picking.spec "a design script still
runs its own load-time click in Comment mode".

No message, schema, CSP or sandbox change: `skills/vibeboard/SKILL.md` unchanged. System map:
the 8d1 picking notes and the live-frame chart line.

With the window closed, `pages.spec` `clickTitle` (F-381) no longer needs the hover nudge: it
clicks after `stagePage`'s reveal again.

**Test.** `picking.spec` "a new frame starts in the current mode before any cd:mode reaches it":
an init script hides frame A's `cd:ready` from the chrome, so no `cd:mode` ever reaches it; in
Comment mode a new frame A still posts `cd:hover`. Unit: the stamped runtime carries the mode.

### A2. F-34 [P3]: picking.spec hover timeout

**Root cause (test).** The test moved the pointer once and waited for `cd:hover`. A hover needs the
frame to see a move outside Interact, and every `cd:mode` cancels a pending hover (`setMode`), so
one move that lands before the toggle's `cd:mode`, or whose hover frame a `cd:mode` cancels, never
posts. **Fix:** `hoverUntilPosted` nudges the pointer by 1 px until a new hover posts; the reload
and F-383 tests use it too.

### A3. F-263 and F-384 [P3]: stage.spec timeouts (investigated)

- F-263 "a posted request names the page of the last canvas:updated" (label drag) and F-384 "a
  height is saved at the width the frame measured it at" (failed once in 13l's full run).
- Not reproduced: both tests 0 failures in 80 (8 workers, 6 burners, 40 repeats) and 120 (10
  workers, 10 burners, 60 repeats); the full stage and picking specs x4 under 6 burners 204/204.
- Traced: F-263's page-2 remount applies its fit view on the new stage's first viewport measure;
  a probe read the saved view right after the post and found it already applied 30/30 under load.
  F-384's iframe width (400.6 px) reports 401 at every zoom (probe at 10 scales), and every state
  writer reads the record fresh (no lost update). No race found in either test's waits.
- F-263 recurred once in the addendum's 1-worker x30 repeat (6th test, no load: no `frame:place`).
  400 further runs with diagnostics around the drag never failed, so it is not attributed.
- Left unverified with this evidence; no speculative change (no root cause, no fix).

### A4. F-66 [P3]: oracle property test timeout

**Root cause.** V8 keeps every `WeakRef` target made during a job alive until the job ends
(`weak_refs_keep_during_job`, found by heap snapshot), and happy-dom makes WeakRefs for each parsed
document. The 500 synchronous runs held all 500 documents: about 95 MB retained (190 KB a run),
the GC slower as it grows. **Fix:** an `asyncProperty` that yields one macrotask
(`node:timers/promises` `setImmediate`) per run: peak heap 38 MB, 123 ms instead of 225-370 ms.
Same 500 runs; no timeout change. A 30,000-case search found no counterexample, so no shrink
explains it.

### A5. F-225 [P3]: diagram cites reloadFromDisk.ts

`reloadFromDisk.ts` is on `origin/main` (91dd221). `diagram.json` Commands sources: `command ids`
swapped for `src/commands/reloadFromDisk.ts` ("Reload from Disk"); `pnpm architecture:render`;
the architecture gate passes (no watched section changed).

### Addendum done when

- Each touched flaky test passes `--repeat-each=30` on 1 worker and 10 repeats at 5 workers.
- One mutation probe on A1 fails the new picking test (done: dropping the stamped attribute fails
  it on the hover poll).
- One full `pnpm test:browser`; `pnpm verify` green.
- /audit current (scope: the addendum): Opus 5.5 medium Breaker + Sonnet 5.5 high Literalist; every
  finding fixed; fresh re-review only after P0-P2 fixes.

### Addendum evidence

- Repeats: the touched flaky tests 30x on 1 worker (210/210 bar the one F-263 recurrence in A3;
  a further 320/320 mixed run) and 10x at 5 workers (70/70, plus "a new draft on B" 10/10); the
  new A1a test with the F-383 test 60/60 on 1 worker and 20/20 at 5 workers.
- Probes: dropping the stamped attribute fails the F-383 test; reverting the `isTrusted` guard
  fails the A1a test.
- Full `pnpm test:browser`: 323 passed before A1a, 324 passed after it. `pnpm verify` exit 0.
- /audit: Opus 5.5 medium Breaker + Sonnet 5.5 high Literalist (F-385, F-386 P2; F-387 P3, all
  fixed); fresh Opus 5.5 medium re-review of the delta: no P0-P2, two P3 wording items fixed.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":11141,"specSha256":"577ca9b09d031ae52fb97041da9811d533fb631cbd69cf6801a8d06afe856954","branch":"refs/heads/fix/flaky-browser-tests","head":"91ab0ae1cd6751f649bda1e092f56367b07f3c28","baseRef":"refs/heads/main","baseCommit":"91ab0ae1cd6751f649bda1e092f56367b07f3c28","sourceTree":"32392375a205f2daae8d51134cb3f50efdf16c88","landing":"local-merge","absentOptional":[]} -->

## Landing record (2026-12-07)

- Rebased onto main 91ab0ae (8ad8cad starter frame and Codex routing, 91ab0ae 13l frame rename
  and delete). Product and test code merged without conflicts (`Frame.svelte`, `Stage.svelte`
  auto-merged); conflicts only in `findings.md` (both sides kept), `current-feature-overview.md`
  (this fix's) and `docs/architecture/stamp.json` (main's stamp and HTML, merged `diagram.json`
  re-rendered, review recorded). 13l's `frameActions.spec.ts` and `keyboard.spec.ts` rely on
  neither the removed hover nudge nor an Interact-first frame start. No hand code merge, so no
  extra reviewer.
- Gates on the rebased tree: `pnpm verify` exit 0 (1264 Vitest passed); one full
  `pnpm test:browser` 332 passed, 0 failed, including F-341's editMode "an out-of-list value
  shows as an extra option and choosing it posts nothing" (failed twice on main without this fix).
- F-263 and F-384 stay open (unverified) by Bombic's decision; landing does not wait on them.

## Try it now

F5 checks (Cursor), pending — batched F5 on main:

- **F-383, Comment or Edit click right after an Agent update.** Switch the panel to Comment (or
  Edit), have the agent `update_artboard` a frame, and click an element in it as soon as it
  reloads. Expected: the click picks (comment draft, or the inspector in Edit); the design does not
  react. Wrong: the click acts on the design (a link or button fires) and nothing is picked.
- **F-385, a design that clicks a tab on load.** An artboard whose script runs `tab.click()` at
  load (to show its first tab) is opened or reloaded while the panel is in Comment or Edit.
  Expected: the design still shows that tab. Wrong: the frame stays uninitialised until a reload in
  Interact.
