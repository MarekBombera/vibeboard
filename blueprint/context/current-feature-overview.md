# Fix: Flaky browser tests and frame start mode - Overview for review

Source of truth: `blueprint/history/fixes/flaky-browser-tests.md`. This file is the steering summary, not the build spec.

## TL;DR

Five browser tests and one Vitest property flaked under load. Four were races in the tests' own
waits; one exposed a small product window (F-383): a new frame document started in Interact and
took the real mode only from the chrome's answer to its `cd:ready`, so a click in that moment
acted on the design. Now the mode is stamped into the document. No timeouts raised, no retries.

## What changed

- **F-383 (product):** `stampArtboardHtml` puts the chrome's mode on the runtime script
  (`data-cd-mode`); the runtime starts in it before any design script runs. `Frame.svelte` stamps
  it untracked, so a mode change never reloads a frame. Covers first loads, remounts and reloads
  after an Agent write. The exported `canvas.html` still starts in Interact.
- **F-385 (product):** `blockWhilePicking` lets untrusted events through, so a design's own
  load-time `tab.click()` still runs when a frame starts in Comment or Edit.
- **F-341 (test):** editMode "out-of-list value" chooses the extra option first, then `none`
  (choosing `none` re-posts the pick and drops the extra option).
- **F-381, F-382 (test):** pages.spec clicks after the reveal again (F-383 closed its window) and
  waits for the frame's anchor answer before clicking pins or the thread.
- **F-34 (test):** the hover test nudges the pointer until a hover posts.
- **F-66 (test):** the oracle property yields one macrotask per run; V8 kept every happy-dom
  document of the synchronous loop alive (about 95 MB).
- **F-225 (docs):** the architecture diagram cites `reloadFromDisk.ts`.

## Decisions locked

- No message, schema, CSP or sandbox change; the Agent skill is unchanged.
- Ceiling (`ponytail:`): a pick made before the `cd:ready` answer is forgotten by that answer.
- F-263 and F-384 (stage.spec, not reproduced in 600+ stress runs) stay open (unverified) by
  Bombic's decision.

## Your actions

F5 in Cursor, batched on main: a Comment or Edit click right after an Agent update picks; a
design that clicks a tab on load still shows it (Try it now in the archive).

## Done means

`pnpm verify` green; one full `pnpm test:browser` 332 passed with F-341's test passing.
