# Frame placement and layout rules (13f1) - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13f1-frame-placement-and-layout-rules.md`. This file is the steering summary, not the build spec.

## TL;DR

An agent never computes a coordinate again. `set_artboard` places every new frame itself: at the end of its source's row, at the end of its group's row, or in a new row below everything. Nothing existing moves, and nothing overlaps by the heights the panel measured (1200 px when unmeasured). The panel saves measured frame heights to a small hint file so rows stack without collisions. The skill teaches the agent what a group, a version and a state are, and when to pass `width`. Targeting (who set the active frame, Copy frame reference) is 13f2.

## What you will see

- Ask for "three variants": they land in one row, 24 px apart, at the end of the source's row.
- Ask for "a new idea" or a flow: a new row starts at the left, 160 px below every frame.
- A frame you placed by hand never moves. A tall frame from another row is skipped, not overlapped.
- The agent says where it put the frame ("Added Pricing v4 right of v3, page Marketing").
- If placement fails (busy lock, broken `canvas.json`), the frame still exists and the agent is told how to pin it or to ask you to repair the file.
- An agent on an older MCP server that refuses `after`, `group` or `width` is told to ask you to restart it.

## Scope at a glance

- **In:** `set_artboard({ width, group, after })` places; `place_frame({ after })` and `overlaps`; `frame-heights.json` hint per page; `list_artboards` frames carry `height`; skill Layout rules replacing the old "pin with x/y" text; README and rule 02 updated.
- **Out:** 13f2 targeting; moving existing frames; inserting mid-row; the starter frame; 13l restore overlap; gitignore (users gitignore `.vibeboard/`); copy tools (0.6).

## Data flow (as built)

```mermaid
flowchart LR
  A[Agent] -->|"set_artboard { html, width?, group?, after? }"| M[MCP server]
  M -->|"1. createArtboard (no lock)"| D[(artboards/*.html, meta, manifest)]
  M -->|"2. placeNewFrame under workspace lock:<br/>id+title scan (no HTML), canvas.json, frame-heights.json,<br/>computePlacement, write canvas.json"| C[(canvas.json)]
  M -->|"frame or placementError"| A
  A -->|"place_frame { id, after | x,y }"| M
  M -->|"same lock: place + overlaps"| C
  D -.->|watcher refresh| P[Panel]
  C -.->|watcher refresh| P
  P -->|"frame:heights (first settle, then on change, 500 ms)"| H[Extension host]
  H -->|"scan ids on the page, merge, write if bytes differ (no lock, no refresh)"| F[(frame-heights.json)]
  F -.->|"ignored by the watcher"| H
  F -->|"height hint"| M
```

## Locked decisions

- D11: tool-side placement; existing frames never move. D21: measured heights in a page cache file, 1200 px when unmeasured.
- 13f split in two (Bombic, 2026-12-07).
- A failed placement after a successful create returns the artboard plus `placementError`, never an error (a retry would hit `ARTBOARD_EXISTS`).
- `place_frame` with `after` keeps the frame's group, label and width unless given.
- No gitignore for the hint file: `.vibeboard/` is gitignored by users.
- A reused id is a new frame: its old height hint is dropped when it is placed.

## Glossary

| Term | Why it exists |
|---|---|
| Row | One group's frames side by side, 24 px apart; rows stack 160 px apart |
| Height hint | The panel's last measured frame height, saved so placement knows how tall frames are |
| `after` | Names the frame whose row the new one joins (at the row's end) |
| `overlaps` | Ids a `place_frame` result lands on top of, so the agent can say so |

## Your actions

- Live agent check with the panel open and visible: three variants at desktop and mobile, then a four-step flow; no `x`/`y` sent, one row per group, Fit all legible, nothing overlaps.
- F5 in Cursor: open a page with frames, confirm `frame-heights.json` appears in the page folder and nothing refreshes in a loop.

## Done means

- Shipped 2026-12-07: `pnpm verify` (1365 tests) and `pnpm test:browser` (365 passed) green; dual audit plus dual re-review, findings 13f1/F-399 to 13f1/F-412 closed.
