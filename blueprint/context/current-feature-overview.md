# Stage: middle-mouse pan, frame titles, one vocabulary (13j) - Overview for review

Source of truth: `blueprint/history/features/13j-stage-middle-mouse-pan-frame-titles-one-vocabulary.md`. This file is the steering summary, not the build spec.

## TL;DR

Hold the middle mouse button and drag: the canvas pans in every mode, over anything, frames included. Frame titles are larger and full contrast, show the grip only on hover or keyboard focus, and long titles keep their endings. Everything a person reads says Vibeboard, canvas and frame, error banners included; "artboard" stays in the agent's tool names and messages.

## What you will see

- Middle-drag over a frame, a title, a resize handle, a pin or the empty stage: the canvas follows the pointer in Interact, Edit and Comment. No pick, no frame move, no title click, no autoscroll, no Linux paste. A design that grabs the pointer cannot steal the drag, and never sees the middle button at all. Middle-click in the rename field or the comment composer still pastes on Linux.
- Titles at the editor font size (`--cd-fs-md`), full contrast, bold when active, no icon at rest. "Pricing page with a long name v3" and "... v4" truncate in the middle, so both endings stay. The size text stays, smaller and muted. On a narrow frame the start of the title gives way first, then the size text.
- The tab reads `Vibeboard · Marketing` and follows page switches and renames. The palette says **Vibeboard: Open** and **Vibeboard: Open in New Window** (same command ids, keybindings keep working). The empty state says "No frames yet"; a new untitled frame is "Frame" and the blank starter says "Empty frame.". Disk errors in the panel get plain copy without tool names; the agent's messages are unchanged.

## Key loop

The middle drag, as shipped (system map, Stage pan section and Message contract):

```mermaid
sequenceDiagram
  actor U as User
  participant F as Frame (middlePan.ts)
  participant D as Design script
  participant C as Chrome (Stage)
  alt press inside a frame (any mode)
    U->>F: middle pointerdown (window capture, before picking)
    F->>F: stop every trusted middle event, capture the pointer
    Note over D: never sees a trusted middle-button event
    loop each move while the middle button is held
      F->>C: cd:pan {deltaX, deltaY} (screen px)
      C->>C: handleDragPan, the canvas moves
    end
    opt Chromium hands the release to the chrome
      C->>F: cd:pan-release {screenX, screenY} (to the frame that last posted cd:pan)
      F->>C: cd:pan to the release point, drag ends
    end
  else press on a title, handle, pin or empty stage
    U->>C: middle pointerdown reaches the viewport
    C->>C: startDrag (one pointer), block this press's paste and autoscroll
    loop each move
      C->>C: handleDragPan
    end
  end
```

## System map

```mermaid
flowchart LR
  Frames["Frames (sandboxed iframes)"] -->|cd:pan| Chrome["Chrome (webview)"]
  Chrome -->|cd:pan-release| Frames
  Frames -->|cd:pan| Viewer["Exported canvas.html"]
  Viewer -->|cd:pan-release| Frames
  Host["Extension host"] -->|"canvas:updated (unchanged); tab title Vibeboard · page"| Chrome
  Disk[".vibeboard/ errors"] -->|"toPanelErrorMessage: panel copy by code"| Host
  Disk -->|"VibeboardError.message (unchanged)"| Agent["Agent over MCP"]
```

## Decisions locked

- The frame owns the middle button: designs never see it, in Interact too. `cd:pan` carries deltas only; the chrome keeps no pan state beyond which frame posted last, so nothing can get stuck. Like `cd:frame-wheel`, a design could forge it, and it can only move the view.
- A release Chromium delivers to the chrome (or the export viewer) goes back to the panning frame as `cd:pan-release`, so the last move is never lost.
- Titles: `--cd-fs-md`, `--cd-fg`, band stays 24 px; middle truncation with a fixed 8-grapheme tail. Approved by Bombic in the gallery, both themes.
- Vocabulary covers what a person reads; what an agent reads keeps "artboard". Command ids, view type and `when` clauses stay. Existing frames keep a stored "Artboard" title and existing starters keep "Empty artboard." (the skill recognises both).
- Pan deltas are screen px; at a non-default Cursor zoom the pan could run at that ratio (`ponytail:` in `middlePan.ts`, checked at F5).

## Out of scope

Tool names, arguments and results, the skill's tool prose and the agent rule, Copy for Agent prompts, disk layout, the agent's error messages, already-written `.vibeboard/README.md` files, constant-size titles at any zoom, a grab cursor during a frame-started pan, Space+drag pan, key table or CSP changes.

## Glossary

| Term | Why it exists |
|---|---|
| `cd:pan` | The frame telling the canvas how far a middle drag moved |
| `cd:pan-release` | The canvas handing a misdelivered release back to the panning frame |
| Panel copy | Error text for a person, chosen by error code; the agent keeps its own text |
| Middle truncation | Cuts the middle of a long title so "v3" and "v4" stay readable |

## Your actions (F5, batched)

1. Middle-drag over a frame in each mode, and out of the frame and back (F-421 confirms or turns `invalid`).
2. Cursor zoom at +1 and -1: the canvas tracks the pointer 1:1.
3. Linux: no middle-click paste on the stage; Windows: no autoscroll.
4. Switch and rename a page: the tab title follows.

## Done means

`pnpm verify` green (107 files, 1390 tests), full `pnpm test:browser` green, gallery approved, dual audit plus fresh re-review with no open P0-P2 findings, architecture review recorded, and the F5 checks above passing in Cursor.
