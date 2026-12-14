# Feature 15c: Resize frames only in Edit - Overview for review

Source of truth: `blueprint/history/features/15c-resize-frames-only-in-edit.md`. This file is the steering summary, not the build spec.

## TL;DR

A frame's width changes by hand only in Edit mode. In Interact and Comment there is no resize
handle, and Alt+←/→ goes to the editor. Leaving Edit in the middle of a resize puts the frame back
and saves nothing. Moves and agent width changes work in every mode.

## Flow

```mermaid
flowchart LR
  P[Press on right edge / Alt+←/→] --> M{Mode}
  M -->|Edit| R[Preview width]
  M -->|Interact / Comment| F[Press reaches the frame, key reaches the editor]
  R -->|release / last arrow up| W[frame:place, saved to canvas.json]
  R -->|Escape or leave Edit| X[Start width back, nothing saved]
```

## Key loop

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome
  participant H as Host
  U->>C: drag the handle (Edit)
  C->>C: preview the width
  U->>C: V (leave Edit)
  C->>C: handles removed, the drag is cancelled
  U->>C: release
  Note over C,H: no frame:place is posted
```

## What you will see

- Interact and Comment: no resize cursor on the right edge; a press there reaches the design.
- Edit: the edge handle and Alt+←/→ (Shift: 64 px) resize as before.
- V, C, Escape's leave-Edit step or the palette during a resize: the frame snaps back.
- The shortcut sheet says "Frame width 8 px (Shift: 64 px) (Edit)".

## Architecture decisions

- The revert hangs off the handle's removal, not off a key, so every way out of Edit reverts.
- A focus change (toolbar click, palette) during a held Alt+arrow still commits first, as today.

## Decisions locked

- Handles are hidden, not disabled (D3).
- Width keys are Edit only (D4).

## Out of scope

Frame moves, MCP and disk widths, messages, the frame runtime, the agent skill, side-panel
handles. Undo for frame moves and resizes is a separate `/fix` (Bombic, 2026-12-14).

## Glossary

| Term | Why it exists |
| --- | --- |
| Handle | The thin strip on a frame's right edge you drag to change its width |
| `frame:place` | The one message that saves a frame's position and width to disk |
| Hold | Alt+arrow kept pressed: the width previews until the last arrow is released |

## Your actions

- F5 in Cursor: try the edge and Alt+→ in each mode; in Edit, drag and press V.

## Done means

Only Edit resizes by hand, leaving Edit mid-resize saves nothing, and agent widths still apply.
