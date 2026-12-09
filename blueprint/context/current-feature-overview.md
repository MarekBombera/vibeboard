# Drag to reorder (13n2) - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13n2-drag-to-reorder.md`. This file is the steering summary, not the build spec. Shipped 2026-12-09 on top of 13q (`ca3d94a`).

## TL;DR

In Edit mode, drag the selected element to a new place among its siblings. A line shows where it will land; releasing moves it in the file, Undo restores it, and the element stays selected. Where CSS makes the visual order differ from the source order, the drag is refused and points at Move earlier / Move later (13n1). This closes LT-4 and 13n.

## What you will see

- Press on the selected element and move more than 4 screen px (at any zoom): a thin accent line appears at the edge of the sibling it would land next to and follows the pointer. Rows (row flex, inline elements, table cells, multi-column grids) get a vertical line; stacks get a horizontal one.
- Release: the frame reloads in the new order, the element is selected again, and the screen reader hears "Moved p#intro." (the element's label).
- A short press still just selects, even at 25 % zoom. Escape mid-drag cancels; other keys do nothing while dragging. Releasing outside the frame, or over another frame, ends the drag with no move.
- The line never offers a place across visible text or an unnumbered element (a `<script>`).
- Refused with "This element's place is set by its CSS, so it cannot be dragged. Use Move earlier or Move later.": a reversed flex row or column, `wrap-reverse`, a dense, column-flow or explicitly placed grid, `order` in a flex or grid parent, floats outside flex and grid, absolute or fixed siblings, a right-to-left row.

## Key loop

```mermaid
sequenceDiagram
  actor U as User
  participant F as Frame runtime
  participant C as Chrome
  participant H as Host
  participant D as Disk
  U->>F: press on the picked element, move over 4 screen px
  alt order set by CSS
    F->>C: cd:drop-indicator {rect: null, refused: true} (window)
    C->>C: inspector shows the refusal copy, pick kept
  else plain flow
    loop each move whose slot changed
      F->>C: cd:drop-indicator {rect} (window, geometry only)
      C->>C: Overlay draws the line (Edit mode only)
    end
    alt release outside the frame, or another frame reports a hover
      C->>F: cd:drop-release (the drag ends, no drop)
    else release on a slot
      F->>C: cd:drop {sourceNumber, targetNumber, position} (key port only)
      C->>H: artboard:edit {field: 'move', tagName, targetNumber, position}
      H->>D: hash check, rotate the sibling run (gaps stay), re-parse check, write
      H->>C: artboard:edited {movedTo}
      C->>F: reload, then cd:pick-source {movedTo} re-picks it
    end
  end
```

An Agent write during a drag reloads the frame: the drag dies with the document and nothing is sent. Undo (Cmd/Ctrl+Z) is 13n1's path unchanged.

## Architecture decisions

- **Same move core as 13n1.** `moveElement` rotates the run of siblings between the element and the target; 13n1's swap is the two-element case. Whitespace and comments between them keep their slots.
- **Trust split.** The line (`cd:drop-indicator`) is untrusted geometry on the window: a forged one can only draw a line or show the refusal. The drop (`cd:drop`) rides the frame's trusted key port, like Delete and Alt+↑/↓.
- **Stage zoom reaches the frame** (Step 7). Chromium reports pointer coordinates inside the scaled iframe in frame px, so the chrome sends `cd:zoom` (trusted, clamped) and the frame converts to screen px. This also fixed 13j's middle pan speed at non-100 % zoom.
- **The chrome ends drags the frame cannot see** (audit F-480, F-481): a release delivered to the chrome, or a hover from another frame, sends `cd:drop-release`.

## Decisions locked

- Only the current Edit pick drags; dragging any element under the pointer is 0.8.
- Siblings only; never into another parent (0.8).
- Refused, not mirrored, where CSS decouples order; the keyboard path (Move earlier / later) is the WCAG 2.5.7 alternative.
- A design script that reorders its own DOM can make the write differ from the line (inside the accepted F-439 ceiling; Undo restores).

## Out of scope

Moving into another parent, multi-select, a layers panel, autoscroll while dragging, a grab cursor, dragging in Interact or Comment, any MCP, skill, CSP or sandbox change.

## Glossary

| Term | Why it exists |
|------|---------------|
| Pick | The element selected in Edit mode; only it can be dragged |
| Run | The siblings between the element's old and new place; they shift one slot |
| Key port | A private channel from the frame to the chrome that design scripts cannot post on |
| Decoupled order | CSS that shows siblings in a different order than the file holds them |

## Your actions

Batched F5 checks in Cursor: drag in a column and in a row flex at 25 % and 100 % zoom; a tiny press at 25 % still picks; release outside the frame clears the line; Cmd+Z restores; the file differs only by the moved run.

## Done means

`pnpm verify` green (1478 tests), the full browser suite green (427), dual audit plus re-reviews closed F-468 to F-496, and LT-4's drag check passes at F5.
