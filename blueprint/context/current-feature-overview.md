# Go to and palette commands (13g2) - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13g2-go-to-and-palette-commands.md`. This file is the steering summary, not the build spec.

## TL;DR

Shipped 2026-12-07 (LT-7, part 2), rebased onto 13k. **Vibeboard: Go to...** opens a native QuickPick: pages first, then every frame as `Pricing v3 · Marketing`. Picking a frame opens its page if needed, pans to it, flashes it and makes it the stage's stop. `G` in the panel and Cmd/Ctrl+Shift+O while the panel has focus open it. The toolbar's actions (Fit All, the three modes, Toggle Comments, Copy Open Comments, Keyboard Shortcuts) become palette commands, visible only while the panel is active. Open Page shows in the palette and lists pages. Also fixed on the way: anything sent to a panel whose tab is in the background now waits until the tab is shown again, instead of being lost.

## What you will see

- Cmd/Ctrl+Shift+O in the panel (or `G`): a list of pages, then frames. Type to filter, Enter to jump.
- The jumped-to frame pans into view and flashes, like the Agent chip's Show.
- Cmd/Ctrl+Shift+P → "Vibeboard: Fit All", "Vibeboard: Edit Mode", ... while the panel is the active editor; gone when it is not. A command that cannot act (Fit All on an empty page) does nothing, as its key does.
- "Copy Open Comments for Agent" from the palette opens the comments panel, so you see "Copied".
- No pages yet: an info message instead of an empty list.
- In a text editor, Cmd/Ctrl+Shift+O is still Go to Symbol.

## Scope at a glance

- In: Go to QuickPick, `G` and the chord, frame reveal from the host, seven palette commands, Open Page in the palette, the hidden-panel outbox fix, README.
- Out: Reload from Disk (13h has it), an in-panel palette, Rename/Delete Frame in the palette, MCP, disk writes, skill, CSP.

## Data flow (built, 13g2)

```mermaid
flowchart LR
  User((User))
  Frame["Frame in Edit / Comment<br/>(runtime)"]
  Chrome["Chrome<br/>App + DesignPage"]
  Host["Extension host<br/>runGoTo, outbox"]
  Disk[(".vibeboard/<br/>read only")]

  User -->|"G (chrome keydown)"| Chrome
  User -->|"G or Cmd/Ctrl+Shift+O"| Frame
  Frame -->|"cd:key go-to (only from the focused frame)"| Chrome
  Chrome -->|"panel:go-to (new)"| Host
  User -->|"Cmd/Ctrl+Shift+O keybinding, palette Go to, Open Page"| Host
  Host -->|"readSidebarPages, readCanvasView per page"| Disk
  Host -->|"QuickPick, or info / error message"| User
  Host -->|"openPageFromSidebar: openPage, then refreshPanel + open panel"| Disk
  Host -->|"canvas:updated (shipped), then panel:reveal-frame (new; held while not ready or hidden; skipped when the open failed)"| Chrome
  Chrome -->|"page staged and view committed: revealFrame, flashFrame, setStop, focusStop if focused; other page staged: dropped"| Chrome
  User -->|"palette Fit All, modes, Toggle Comments, Copy Open Comments, Shortcuts (panel active)"| Host
  Host -->|"panel:command (new; only while ready, else dropped)"| Chrome
  Chrome -->|"runCommand: key rule holds → action; else nothing; '' page → dropped"| Chrome
```

## Locked decisions

- D25: Cmd/Ctrl+Shift+O is the panel's Go to, scoped by `activeWebviewPanelId == 'vibeboard.artboard' && !inputFocus && !terminalFocus`; F5 confirms.
- D30: Reload from Disk stays 13h's.
- Inside an Edit or Comment frame the frame forwards the chord (the editor never sees that keydown). In the chrome only `G` posts, so the chord never opens two QuickPicks. The `?` sheet shows only `G`.
- Go to reads pages the way the sidebar does and reads every page's frames before the list shows (`ponytail:`; upgrade to a title-only scan if it gets slow).
- A frame jump reveals only when the page actually opened.
- Bombic decided (F-395): a palette mode command sets its mode; in that mode already, nothing. Its key still toggles.
- Defaults Bombic may override: palette Copy Open Comments opens the comments panel; no pages → info message; a second Go to replaces an open one; the reveal focuses the frame only while the panel has focus.

## Your actions

- F5 (batched on main, step 6 of the spec): chord from the chrome and from an Edit frame, not from chat or terminal; Go to Symbol in a text editor; the chord in a chrome text field (record it); focus back after the QuickPick; a jump to a frame on another page; a jump with the panel tab in the background; F-397: hide/show the tab, maximise another group, move the panel to a new window, then check the panel still updates after an agent write.
- Notion 0.5.2 page: add the 13g2 deviations (no copy-open-comments key row, no resolver use, palette mode commands set).

## Done means

`goTo.test.ts`, the outbox, guard and key-table Vitests and the `keyboard.spec.ts` Go to, reveal and `panel:command` cases pass; `pnpm verify` green (1335 passed); full `pnpm test:browser` green (364 passed).
