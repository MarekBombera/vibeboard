# Combining section frames, investigate only - Overview for review

Source of truth: `blueprint/history/features/15f-combining-section-frames-investigate-only.md`. This file is the steering summary, not the build spec.

## TL;DR

An agent merged section frames with its own script and the CSS broke. The report recommends both a
native combine and guidance, guidance first. Nothing was built.

Report: `blueprint/reference/0.5.4/15f-combine-frames.md`

## What you will see

| Option | Rough effort | What it is |
| --- | --- | --- |
| Guidance | 0.5 day | agents rebuild one new frame, never merge by script |
| Native combine (`@scope`) | 5-7 days | one new MCP tool, static sections only |
| Scripted sections | 5-10 days more | cheaper to refuse |

## Decisions locked

- Guidance is short: rebuild one new frame, no hand-merge rules.

## Out of scope

- Any code, skill or tool description change, and 15g / 15h.

## Your actions

- Choose guidance, native combine, or both, and in which release.

## Done means

- The report answers all three options with effort. Untested: the guidance wording with a real
  agent, and your real landing frames.
