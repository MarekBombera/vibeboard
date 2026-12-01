# Sidebar (12b) - Overview for review

Source of truth: `blueprint/history/features/12b-sidebar.md`. This file is the steering summary, not
the build spec.

## TL;DR

Vibeboard now has an Activity Bar icon and a native sidebar: a launcher next to the panel, never a
second canvas (D14). One click opens the panel, a line says whether the MCP server is registered in
this editor, the Pages list opens any page in the panel, and two links go to issues and the
changelog. No webview, no new message, no new dependency; `pnpm verify` green (1036 tests), one
audit finding (F-35, P2 test gap) fixed and closed.

## System map

```mermaid
flowchart LR
  User --> Sidebar
  Sidebar -->|Open Vibeboard| OpenArtboard[vibeboard.openArtboard]
  Sidebar -->|page click: vibeboard.openPage| OpenPage[openPage on disk]
  OpenPage --> OpenArtboard
  OpenArtboard --> Panel
  Sidebar -->|readSidebarPages: project.json only| Disk[.vibeboard/]
  Watcher[.vibeboard watcher settle] -->|refreshSidebarPages| Sidebar
  Register[MCP registration] -->|vibeboard.mcpStatus| Sidebar
```

## Key loop

```mermaid
sequenceDiagram
  participant U as User
  participant S as Sidebar
  participant H as Host
  participant D as Disk
  participant C as Panel
  U->>S: Enter or click on a page row
  S->>H: vibeboard.openPage with pageId
  H->>D: openPage writes openPageId under the lock
  alt unlisted page, missing folder, busy, disk error
    H-->>U: error message (Pages menu copy), panel not opened
  else written
    H->>C: open or reveal the panel, canvas:updated with the new page
  end
  D-->>H: watcher settle
  H->>S: refreshSidebarPages, list re-read while visible
```

## What you will see

- **Activity Bar icon:** a one-colour Vibeboard mark that follows the theme.
- **Vibeboard section:** **Open Vibeboard**; then, with a folder open, the connection line
  (registered, or not registered with a link to manual setup); then **Report an issue · Changelog**.
- **Pages section:** pages in `project.json` order, the open one marked `open`. Empty states for no
  folder, untrusted, and nothing listed yet; one error row for a broken or symlinked `.vibeboard`.
- The list follows the panel's Pages menu and the Agent's page tools within about a second.

## Decisions locked

- **Two views:** welcome content shows only on an empty tree, so the launcher is its own always-empty
  view and Pages is a real tree.
- **Connection line = registration only:** string context key `vibeboard.mcpStatus`, set with the
  panel's `mcpAvailable`; hidden without a folder; it never claims the agent is connected.
- **Same switch as the Pages menu:** `openPage` and its error copy, then the Open Vibeboard path.
- **Read-only, guarded list:** `project.json` only, after the symlink guard; never migrates,
  rebuilds the index, locks or creates `.vibeboard/`.
- Recorded in Notion under roadmap v5, FD1 ("Built (12b, 2026-11-30)").

## Out of scope

Connect / Reconnect / Copy setup (12d), Open VSX (12c), any canvas or preview in the sidebar (D14),
new / rename / delete from the sidebar, folders other than the first.

## Glossary

| Term | Why it exists |
|------|---------------|
| View container | The Activity Bar icon's sidebar that holds the two views |
| Welcome content | VS Code's text and buttons shown when a view has no rows |
| Context key | A named value `when` clauses read; `vibeboard.mcpStatus` picks the connection line |
| Watcher settle | The debounced `.vibeboard/**` change that already refreshes the panel |

## Your actions

Run the F5 list in the archive's "Try it now", in Cursor and VS Code (icon, themes, keyboard,
page switch, list follows page ops).

## Done means

The icon opens the sidebar, Open Vibeboard opens the panel in one click, a page click opens that
page, the list follows page changes, and it all works by keyboard in light and dark themes.
