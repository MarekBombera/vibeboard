# Move earlier / later (13n1) - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13n1-move-earlier-later.md`. This file is the steering summary, not the build spec. Shipped 2026-12-08 on top of 13m (`cd44d1a`).

## TL;DR

In Edit mode the selected element moves one place earlier or later among its siblings: `Alt+↑` / `Alt+↓` (Option on macOS) in the stage zone, or the inspector's Move earlier / Move later buttons. The element's source range and its adjacent sibling's range swap in the frame's HTML through the same checked write as every other Edit change, so nothing else in the file changes and Undo puts it back. The moved element stays selected and focus stays put, so the key can be pressed again.

This widens the 0.4 own-edit rule again: Edit may now **move one whole element past its adjacent element sibling**. It still never adds tags and never moves an element into another parent (0.8). The drag with a drop indicator is 13n2, on this move core. The Notion 0.4 page carries the new rule (patched at `/complete`).

## System map

```mermaid
flowchart LR
  K[Alt+Up / Alt+Down in a frame] -->|cd:key over the key port| C
  S[Alt+Up / Alt+Down on a frame stop] --> C
  B[Inspector Move buttons] --> C
  C[Chrome: pageKeys, editState, elementMove] -->|artboard:edit field move| H[Host: panelEdit]
  H -->|editArtboard, moveElement, compare-and-write| D[(.vibeboard artboard HTML)]
  H -->|artboard:edited + movedTo| C
  C -->|reload, cd:pick-source movedTo| F[Frame runtime]
```

## Key loop

```mermaid
sequenceDiagram
  actor U as User
  participant F as Frame runtime
  participant C as Chrome (EditState)
  participant H as Host (panelEdit)
  U->>F: Alt+Down (trusted key, Edit mode)
  F->>C: cd:key element-move-later (key port only; a window message is dropped)
  C->>H: artboard:edit {field: move, sourceNumber, tagName, direction, hash}
  alt written
    H-->>C: artboard:edited {hash, movedTo}
    C->>F: reload the frame, then cd:pick-source {movedTo}; announce "Moved p#intro later."
  else twin siblings (same bytes, no write)
    H-->>C: artboard:edited {same hash, movedTo}
    C->>F: cd:pick-source {movedTo}, no reload
  else refused
    H-->>C: ui:error (copy shown in the inspector, pick kept)
  end
  U->>C: Cmd/Ctrl+Z: one undo step, the pick returns to the old number
```

## What you will see

- Pick an element in Edit, press `Alt+↓`, or click Move later in the inspector: the frame reloads in the new order, the same element is selected again (the stage pans to it when it went off-screen) and the screen reader line says "Moved p#intro later."
- The inspector's header actions (Undo, Redo, select parent / child, then Move earlier, Move later, Delete, in dividered groups) now sit on their own row under the title (F-451: the two new buttons cut the title to "IN…" on one row).
- At the first or last sibling: "There is no element to move past in that direction." The selection stays. A press while the last move is still on its way is ignored; holding the key moves once.
- Two identical siblings (`<li>a</li><li>a</li>`): the file is unchanged, but the selection follows to the second, so the next press moves on (F-450).
- After a move, delete or undo, a pick of another element in the same frame is cleared, so no stale number is sent against the new document (F-449, F-458).
- Cmd/Ctrl+Z puts the element back and selects it where it was; redo flashes the frame.

## Architecture decisions

- One move = swap the element's own source range with its adjacent element sibling's; whitespace and comments between them stay. Delete and move share one range rule (`targetRange`).
- `artboard:edit` gets a fourth strict variant `field: 'move'`; `artboard:edited` gains optional `movedTo`; `cd:key` gains `element-move-earlier` / `element-move-later`, port-only like `element-delete` (13m's key port).
- Refused (`not-movable`, `no-sibling`): visible text between them, a script, style or SVG text neighbour, an element without its own end tag, `html` / `head` / `body`, overlapping ranges, any swap the parser would re-nest.

## Decisions locked

- Keys and buttons first; no toast (the selection staying put is the feedback); the live region names the element by tag plus id.
- No CSS visual-order check: the keyboard move is defined on source order. 13n2's drag owns that refusal.
- A move writes no comment; a positional-selector comment may now point at the neighbour (the shipped `stale` flag, or a recorded limit for byte-identical twins, as in 13m).
- Known ceilings: a CSS-hidden sibling still counts (a move past it looks like nothing happened); scripts inside the moved ranges run in the new order after the reload; F-448 (open): a forged `cd:pick` plus a real move key or button moves the forged target, same frame and same tag check, as for delete.

## Out of scope

The drag and drop indicator (13n2), moving into another parent or a layers panel (0.8), multi-select, Comment or Interact mode, any MCP tool, Agent-visible error code, runtime limit, sandbox or CSP change (`skills/vibeboard/SKILL.md` unchanged).

## Glossary

| Term | Why it exists |
| --- | --- |
| Sibling | The adjacent element with the same parent; the only thing an element can swap with |
| Key port | The private channel the chrome hands the frame, so a design's script cannot fake a move key |
| `movedTo` | The moved element's new source number, so the chrome re-selects it after the reload |
| Twin siblings | Two byte-identical siblings; swapping them changes nothing on disk |

## Your actions (F5, batched)

1. In Cursor, Edit mode: `Option+↑` / `Option+↓` from inside a frame reaches the frame (not taken by Cursor) and a second press works after the reload; also from a frame stop and the inspector buttons.
2. Cmd+Z restores the order; the file on disk differs only by the swapped ranges.
3. Diff the artboard file after a move; the swap is the only change.

## Done means

`pnpm verify` green (109 files, 1434 passed, 36 skipped), full `pnpm test:browser` green (409 passed), gallery reviewed, dual audit and re-review closed F-449 to F-460 with no open P0 or P1 finding (F-448, P2, and F-461, P3, stay open, recorded), and the F5 checks above.
