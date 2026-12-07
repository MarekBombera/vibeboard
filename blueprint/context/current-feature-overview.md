# Fix: Starter frame and Codex routing - Overview for review

Source of truth: `blueprint/history/fixes/starter-frame-and-codex-routing.md`. This file is the steering summary, not the build spec.

## TL;DR

Two problems from the 13c-D4 live check, both fixed. **F-289:** placing a frame shoved the blank
starter frame (never stored in `canvas.json`) to the right; agents also treated the starter
differently. **F-290:** Codex lists a deferred MCP server only by the first line of its
instructions, which was `# vibeboard`, so one Codex session went to its PowerPoint tool.

## Flow

```mermaid
flowchart LR
  A[place_frame or panel drag] --> P[placeFrame: resolve frames under the lock]
  P --> C[placeCanvasFrame]
  C --> W["canvas.json: stored entries in place, then never-placed frames pinned where they stand, then a first-placed target last"]
```

## What you will see

- Placing or dragging a frame never moves another frame.
- A page holding only the blank starter: agents fill it (`update_artboard`, then `place_frame` with
  a label) instead of adding a frame beside it.
- Codex's tool list shows `mcp__vibeboard: # vibeboard: the design canvas in the user's editor. ...
  Not for slides, documents or the app's own code.`

## Decisions locked

- D1 keep the blank starter, tell agents to fill it. D2 placing pins every unplaced frame.
  D3 the first line excludes slides and documents. D4 Codex's literal "second version" copy is out
  of scope.
- Accepted until 13f: a frame dropped on the starter overlaps it (the newly placed one draws on
  top after the next panel load); a pinned frame's label stops following title changes.
- A stored frame keeps its slot when placed again, so export order and handoff folders stay put.

## Done means

- `pnpm verify` green; live re-run round 2: Claude Code 3/3, Codex 3/3.
- Findings F-289 to F-294 closed; F-295, F-296 (P3) fixed, awaiting a later `/audit`.

## Your actions

- Batched F5 on main: on a new blank page, have the agent `set_artboard` a second frame without
  `place_frame`, then drag it; the starter must not move.
