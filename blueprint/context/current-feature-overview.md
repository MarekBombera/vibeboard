# Keyboard model in the panel (13g1) - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13g1-keyboard-model-in-the-panel.md`. Shipped 2026-12-06 as 13g1 (webview only); the F5 checks (step 9) are pending, batched on main. This file is the steering summary, not the build spec.

## TL;DR

The panel becomes keyboard-first with **one key table**. That table drives the key handler, what a frame forwards to the chrome, every tooltip ("Edit (E)"), `aria-keyshortcuts` and a new `?` shortcut sheet. Keys act by **focus zone**, **Escape** steps back one level per press, the stage is **one tab stop** with `N` / `Shift+N` between frames, and **Enter** on a frame enters it (Interact) or selects its first element (Edit, Comment), so Edit works with no mouse. A native **Go to...** QuickPick and palette commands cover pages, frames and the toolbar.

**Split (S1, approved 2026-12-06):** 13g1 = the panel keyboard model (webview only, steps 1-9, shipped here); 13g2 = Go to and palette commands (host, steps 10-14), a later build-plan item. The Go to and palette lines below are 13g2.

## What you will see

- `V` Interact, `E` Edit, `C` Comment; `Shift+C` comments panel; `Shift+1` fit all, `Shift+2` zoom to the selection (it can zoom in, up to 200%), `Shift+0` 100%, `+` / `-` zoom through the presets; `N` / `Shift+N` next / previous frame with the view following; `?` the shortcut sheet.
- Cmd/Ctrl+Z works from the stage in any mode when your last change was your own edit (Edit keeps today's rule).
- Tab reaches the stage once (then the comment pins, then out); frames' designs are no longer Tab stops. Arrows nudge the focused frame, `Alt+←/→` change its width, Enter goes in. Resize handles stay for the mouse only.
- In Edit with a selection: `↑` / `↓` parent / child (`↓` also goes into the first child), `←` / `→` siblings, `Esc` deselects; the stage hint says so.
- Esc ladder: close a menu or popover, revert a field, cancel a drag, deselect, leave the mode, leave the frame. An open comment draft is never thrown away by a mode key.
- Typing in any field or open menu never triggers a shortcut.
- 13g2: Go to... (`G` in the panel, Cmd/Ctrl+Shift+O while the panel has focus) lists pages, then frames as "Pricing v3 · Marketing"; picking a frame switches page if needed, pans to it and flashes it. Palette: Fit All, the three modes, Toggle Comments Panel, Copy Open Comments for Agent, Keyboard Shortcuts, Open Page.

## In / out at a glance

| In | Out |
|---|---|
| Key table, zones, Escape ladder, mode / zoom / navigation / panel / sheet keys | Delete (13m), Move (13n), rename F2 (13l), panel resize (13k), middle-mouse pan (13j) |
| Roving stage focus, Enter to enter or pick, width keys, Edit sibling keys | Keyboard-only audit of every surface (13o); sibling keys from the comment popover |
| Tooltips and `aria-keyshortcuts` from the table, `?` sheet | Reload from disk (13h owns it) |
| 13g2: Go to QuickPick, palette commands, Cmd/Ctrl+Shift+O | Rebindable single keys, any restyle, any MCP / disk / skill change, `Field.svelte` (13i) |

## Data flow (13g, planned)

```mermaid
sequenceDiagram
  participant U as User
  participant S as Chrome Stage (frame-stop label)
  participant C as Chrome (DesignPage dispatcher)
  participant F as Frame runtime
  participant H as Host
  participant D as Disk
  alt key with chrome focus (not text entry, no open overlay)
    U->>C: keydown (capture for Cmd/Ctrl+Z, bubble for the rest)
    C->>C: endSinkGesture, matchShortcut(zone, mode, popover), dispatch map
  else key on a frame stop
    U->>S: arrows, Alt+arrows, Enter, Esc
    S->>S: matchShortcut(frame-stop) - nudge or width via StageGestures, Esc prevented only if a nudge was running
    S->>C: onFrameEnter(id), or the unmatched key bubbles
  else key with focus in an Edit or Comment frame
    U->>F: keydown (non-editable origin)
    F->>F: frameForwardId(mode), forwarded keys blocked from the design
    F->>C: cd:key {key: row id}
    C->>C: acted on only if the sender holds focus, document.hasFocus() and the mode forwards it, ignored while the popover is open
  else key with focus in an Interact frame
    U->>F: C or Esc (never prevented)
    F->>C: cd:key {key: mode-comment or escape}
    C->>C: Esc rung 6 - focus back to that frame's stop
  end
  opt Esc with the add-comment popover open, focus elsewhere
    C->>C: escapeStep cancel-draft, picker.handleCancel (refused while a create is pending)
    C->>F: cd:mode {comment} (pick cleared)
  end
  U->>S: Enter on a frame stop (Edit or Comment)
  C->>F: iframe.focus() then cd:pick-first
  F->>C: cd:pick {repost: false, edit in Edit mode}
  U->>F: left or right arrow (Edit, pick held)
  F->>C: cd:pick (sibling)
  U->>C: Esc in an inspector text field
  C->>F: cd:edit-apply (revert preview), then focus the frame, pick kept
  Note over C,H: 13g2 below
  alt G in the panel, or Cmd/Ctrl+Shift+O forwarded from an Edit or Comment frame
    C->>H: panel:go-to
  else Cmd/Ctrl+Shift+O, panel focused (keybinding)
    U->>H: vibeboard.goTo
  end
  H->>D: resolveRequestedPage and readCanvasView per page (read only)
  H->>U: QuickPick (pages, then frames)
  U->>H: choose a frame on another page
  H->>D: openPage
  H->>C: canvas:updated (new pageId, page remounts)
  H->>C: panel:reveal-frame {pageId, frameId} (held by the outbox until ready)
  C->>C: held until that page shows the frame and has its first view, then revealFrame, flash, focus its stop
  U->>H: palette command (panel active)
  H->>C: panel:command {command}
  C->>C: same dispatch map as the key
```

## Locked decisions

None yet: every decision is a proposal for Bombic (below).

## Open questions (Bombic)

- **S1** split into 13g1 / 13g2. Recommend yes.
- **D7** 13g is the keyboard scope, 13o only adds gaps. Recommend approve.
- **D22** three zones, refined: open overlays count with text entry; stage rows are `anywhere`, `frame-stop` or `in-frame`. Recommend approve.
- **D23** Escape ladder; Esc deselects before leaving a mode; Esc in an inspector field reverts; an open comment draft survives mode keys. Recommend approve.
- **D24** the key map; `V` for Interact; `=` also zooms in; zoom steps beyond the presets by ×1.25 / ×0.8; `Shift+2` caps at 200%; Edit sibling keys and `↓` descend. Recommend approve.
- **D25** (wording changed) Cmd/Ctrl+Shift+O for Go to while the panel has focus (`activeWebviewPanelId` plus not in an input or terminal, F5 confirms), also from Edit / Comment frames; `G` in the panel. Recommend approve.
- **D27** undo from the stage in Interact / Comment only when there is something to undo. Recommend approve.
- **D28** Enter in Comment picks the first element and opens the popover. Recommend approve.
- **D29** macOS symbols on macOS, words elsewhere. Recommend approve.
- **D30** Reload from disk stays in 13h. Recommend approve.
- **D31** only if F5 shows `Alt+←/→` also navigates the editor: width moves to `[` / `]`. Recommend that fallback.

## Try it (after build)

- `pnpm test:browser` runs `keyboard.spec.ts`, one check per table row, from chrome and from inside a frame.
- F5 (13g1): single keys and `Alt+←/→` reach the panel without editor side effects; Enter and Esc move focus into and out of Cursor's out-of-process frames.
- F5 (13g2): Cmd/Ctrl+Shift+O opens Go to from the panel and from inside a frame, not from the agent chat, and still opens Go to Symbol in a text editor.

## Merge notes

- 13i: no `Field.svelte` change; small shared edits in `editState.svelte.ts` and `Inspector.svelte`.
- 13h: shares `commentPicker.svelte.ts`; any step that adds a message also touches `system-map.md`, `frameMessages.test.ts` and `docs/architecture/`. 13g2 also shares `package.json`, `commandIds.ts`, `extension.ts`, the host ↔ chrome schemas, the outbox and README. Land 13h before 13g2.
