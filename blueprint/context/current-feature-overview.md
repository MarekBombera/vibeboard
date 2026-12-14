# Feature 15e: Middle-mouse pan from inside a frame - Overview for review

Source of truth: `blueprint/history/features/15e-middle-mouse-pan-from-inside-a-frame.md`. This file is the steering summary, not the build spec.

## TL;DR

A middle-drag that started inside a frame slid and sped up: 3 px left and 19 px up moved the frame
946 px right and 1,032 px down. The frame now converts pointer movement correctly and tracks across
frame edges. **Not yet tried in Cursor (F5).**

## System map

```mermaid
flowchart LR
  P[Pointer] --> R[Chrome measures screen ratio]
  R -->|cd:zoom zoom, ratio, calibrated| F[Frame runtime]
  P -->|middle drag| F
  P -->|moves outside the frame| C[Chrome]
  C -->|cd:pan-move, cd:pan-release| F
  F -->|cd:pan in CSS px, cd:pan-capture| C
```

## Key loop

```mermaid
sequenceDiagram
  participant F as Frame
  participant C as Chrome
  F->>C: cd:pan-capture active
  F->>C: cd:pan deltas
  C->>F: cd:pan-move when the pointer leaves the frame
  F->>C: cd:pan deltas
  F->>C: cd:pan-capture inactive on release
```

## What you will see

- The canvas stays under the pointer and stops on release.
- Right after a Cursor zoom change, speed may be off until the pointer crosses about 300 px of
  toolbar or empty stage.

## Decisions locked

- Neither path relies on `movementX/Y`; two coordinate conventions (Cursor, Chromium) are handled.
- The ratio lives in webview state, never in `.vibeboard/`.

## Out of scope

Empty-stage pan, wheel, keys, resize, selection, MCP, disk formats, CSP, handoff viewer.

## Your actions

Run the Step 6 F5 checks in the archive.

## Done means

A middle-drag from inside a frame tracks 1:1 at any Cursor zoom and stage zoom.

## Glossary

| Term | Why it exists |
| --- | --- |
| Screen ratio | Screen pixels per panel pixel; changes with Cursor zoom. |
| Capture | The frame keeps receiving the drag after the pointer leaves it. |
