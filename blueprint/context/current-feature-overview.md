# Fix: Open in new window sidebar button - Overview for review

Source of truth: `blueprint/history/fixes/open-in-new-window-sidebar-button.md`. This file is the steering summary, not the build spec.

## TL;DR

The Vibeboard sidebar has a second button, **Open in new window**, under **Open Vibeboard**. It
opens (or reveals) the panel the same way, waits until the panel is the active editor, then runs
VS Code's built-in **Move Editor into New Window**, so the panel lands in its own OS window. The
Command Palette has it too: **Vibeboard: Open Artboard in New Window**. The sacred panel-only rule
is gone from the rules, plans, overview and Notion.

## Key loop

```mermaid
sequenceDiagram
  participant UI as Sidebar webview (Sidebar.svelte)
  participant View as sidebarHomeView (host)
  participant Open as handleOpenArtboard(newWindow)
  participant Panel as openArtboardPanel
  participant WB as Workbench
  UI->>View: sidebar:open-window (no fields)
  Note over View: parseSidebarAction, strict. Extra key: dropped, log sidebar.message
  View->>Open: vibeboard.openInNewWindow (actionCommand)
  alt no workspace folder
    Open->>WB: showErrorMessage(no folder), then the panel as a tab, no move
  else a move is already pending
    Open->>Open: log panel.newWindow, nothing else runs
  else folder open
    Open->>Open: await refreshPanel(initialize)
    Open->>Panel: openArtboardPanel, reveal with focus
    Open->>Open: ensureArtboardWatcher
    Open->>Panel: wait for panel.active (view-state event, 1 s)
    alt never active
      Open->>Open: log panel.newWindow, not moved
    else active
      Open->>WB: await workbench.action.moveEditorToNewWindow
      alt move rejected
        Open->>Open: log panel.newWindow, panel stays a tab
      else moved
        WB-->>Panel: webview reloads in the new window
        Panel->>Open: chrome ready, host re-posts the page (existing path)
      end
    end
    Open->>Open: finally release the one-move guard
  end
```

## What you will see

- Sidebar: **Open Vibeboard**, then **Open in new window** right under it, both full width.
- Click it: the panel appears alone in a new OS window, same page, zoom and pan.
- Click it again while it is already in its own window: it moves to a fresh window (a brief flash).
- Double-click: one move only. No folder open: the usual error and the panel as a tab.

## Decisions locked

- One new command; `handleOpenArtboard` takes a `newWindow` flag. No setting, no new module.
- Order: refresh, reveal, watcher, wait for active, move. Only the move is in try/catch.
- One move at a time, taken after the no-folder check; a dropped press is logged.
- A revealed panel waits for its active view-state (1 s); a new panel reports active at creation.
- New strict sidebar action `sidebar:open-window`; a new `window` icon.
- The panel-only rule (rule 00 item 6, plan non-goals) is removed; history files untouched.

## Out of scope

- A setting to always open in a new window; remembering the window across reloads.
- CustomTextEditor (now allowed, not built).

## Glossary

| Term | Why it exists |
|------|---------------|
| Aux window | VS Code's name for an extra OS window that holds editor tabs |
| Active editor | The tab the built-in move command acts on; the panel must be it |

## Your actions

- Run the F5 live check V1-V7 in Cursor, then VS Code (the agent rig is broken).
- Open lead F-76: Cursor can drop a new panel during its first-run settings import.

## Done means

- Shipped on local `main`: `pnpm verify` and `pnpm test:browser` green, dual audit closed.
- Pending: live check V1-V7.
