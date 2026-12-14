# Fix: Undo for frame moves and resizes - Overview for review

Source of truth: `blueprint/history/fixes/undo-for-frame-moves-and-resizes.md`. This file is the steering summary, not the build spec.

## TL;DR

Cmd/Ctrl+Z (and the inspector's Undo) now takes back a frame move or resize. Moves and resizes share one per-frame list with text edits, newest first, 20 steps in all. An undo never jumps a frame the agent has moved since.

## What you will see

- Move a frame in any mode, then press Cmd+Z: it goes back. Shift+Cmd+Z moves it again, with no iframe reload.
- In Edit, change a text, then resize: Undo restores the width first, then the text.
- Undo acts on the frame you last changed: after moving frame B, Undo is B's.
- If the agent moved the frame since, its move undo is gone; its text undo stays.
- With nothing to undo in Interact or Comment, Cmd+Z still goes to the editor.
- Moving a frame closes its "Deleted …" toast, so the toast's Undo can never undo the move instead.

## Key loop

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome
  participant H as Host
  participant D as canvas.json
  U->>C: drag title (release)
  C->>C: history frame = this frame; close its delete toast
  C->>H: frame:place {base, x, y, width}
  H->>D: placeFrame (base checked, width clamped)
  H->>H: recordPlace(base -> stored placement)
  H->>C: canvas:updated (canUndo: true)
  U->>C: Cmd+Z
  C->>H: artboard:history {step: undo}
  H->>D: placeFrame(before, base = current)
  H->>C: artboard:placed {canUndo, canRedo}
  H->>C: canvas:updated (frame back in place)
```

## Rule logic

```mermaid
flowchart TD
  Post["canvas:updated from disk"] --> Hash{"hash differs from<br/>the history's text?"}
  Hash -- yes --> ForgetText["forget text steps"]
  Hash -- no --> Place
  ForgetText --> Place{"placement differs from<br/>the history's placement?"}
  Place -- yes --> ForgetPlace["forget move / resize steps"]
  Place -- no --> Keep["keep the rest"]
  ForgetPlace --> Keep
```

## Decisions locked

- An agent move forgets only placement undo; an agent HTML write forgets only text undo. A deleted frame forgets both.
- New host → chrome answer `artboard:placed` (flags only); `artboard:edited` is unchanged.
- Undo follows the last change: a move retargets it to the moved frame, in any mode.
- A move recorded while a text undo is writing drops only that undone text step (audit F-540).

## Out of scope

Label, group, rename, delete, page ops, Agent changes, MCP tools, disk format, agent skill.

## Glossary

| Term | Why it exists |
|------|---------------|
| Axis | One kind of change in the shared list: text (HTML) or placement (x, y, width). Each is forgotten on its own. |
| Base check | `placeFrame` refuses when the frame is no longer where the history thinks it is, so undo never moves an agent's placement. |
| History frame | The frame Undo / Redo act on: your last Edit pick or move. |

## Done means

`pnpm verify` passes; the new browser and unit tests pass; Bombic's F5 checks in Cursor pass; the audit's 13 findings are closed.
