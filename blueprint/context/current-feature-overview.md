# Fix: A forged cd:pick marks its frame user-set - Overview for review

Source of truth: `blueprint/history/fixes/a-forged-cd-pick-marks-its-frame-user-set.md`. This file is the steering summary, not the build spec.

## TL;DR

A design's own script can post a fake "the user picked this element" message. The chrome believes
it, marks that frame as the one the user selected, and the agent may then edit the wrong frame. The
fix: the chrome acts only on the copy of each pick sent over the frame's private channel, which design
scripts cannot reach. The window copy is only a signal that releases it, so a click's focus change
still lands first. The match-check added for F-448 and F-565
becomes redundant and is deleted.

## Flow

```mermaid
flowchart LR
  Runtime["Frame runtime<br/>(real click, step, re-pick)"] -->|"cd:pick on the key port<br/>(content used)"| Bridge["Chrome bridge<br/>hostBridge.svelte.ts"]
  Runtime -->|"cd:pick on the window<br/>(twin: releases the port pick)"| Bridge
  Design["Design script"] -.->|"window cd:pick<br/>no port twin: changes nothing"| Bridge
  Bridge --> Picker["CommentPicker<br/>pick, inspector, draft"]
  Picker -->|"frame:activate"| Host["Host<br/>setActiveArtboard setBy user"]
```

## What you will see

- No visible change for real picks: click, steps, re-pick after undo, the inspector and comments
  work as before.
- A design that fakes a pick changes nothing: no outline, no inspector change, no active-frame change.
- A real Backspace or Move acts on your real pick (before: refused when a fake pick was in the way).
- A design that reloads or replaces its own document (`location.reload()`, `document.open`) can no
  longer be picked until the panel reloads that frame (an agent write, Reload from Disk).

## In / out of scope

| In | Out |
| --- | --- |
| The chrome acts only on the key port's `cd:pick` | A document id on frame messages |
| Delete the F-448 / F-565 compare | Moving hover, height, anchor or drop-line messages to the port |
| Harness records port picks; new and rewritten browser tests | The load flakes (F-552, F-263, F-384) |
| Forged-document tests send their pick on their own port | Hardening against built-in tampering |

## Decisions locked

- A forged pick is dropped, not refused.
- A design that reloads or replaces its own document loses picking until a frame reload, recorded
  as a `ponytail:` (accepted 2026-12-15).
- A port pick waits for its window twin, because the popover and the Undo target read focus at
  the pick, and only the window copy arrives after the click's focus change (changed at implement).
- Safe against design scripts that leave the browser's built-ins alone; prototype tampering stays a
  known limit.

## Glossary

| Term | Why it exists |
| --- | --- |
| Key port | A private `MessagePort` the frame runtime hands the chrome before any design script runs |
| `cd:pick` | The frame's "this element is selected" message |
| `activeSetBy: "user"` | Tells the agent which frame the user means by "this one" |

## Done means

`pnpm verify` and the full browser suite are green, and a new test proves a forged pick no longer
activates a frame. The forged-document tests fail if the chrome takes the wrong port. Bombic's F5
pass (recommended) shows real picks in Edit and Comment mode still work in Cursor.
