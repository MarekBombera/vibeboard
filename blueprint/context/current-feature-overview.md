# Feature 13p: First run and tutorial - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13p-first-run-and-tutorial.md`. This file is the steering summary, not the build spec.

Shipped on local main 2026-12-07 (after 13c). `pnpm verify` green; one full `pnpm test:browser` green (312 passed). The F5 checks below are pending: batched F5 on main.

## TL;DR

A new user is shown the loop where they already are. The empty panel becomes the tutorial's first screen: whether an agent can reach Vibeboard (and a button that takes you to Connect), a starter prompt that names Vibeboard with **Copy prompt**, "press C to comment" and "press ? for every shortcut". A native walkthrough (six steps: open, connect, first design, comment, edit, hand off) opens from the sidebar's new **Get started**, the empty state's **Take the tour** and **Vibeboard: Get Started**.

## What you will see

- Empty panel before the host reports, or in an untrusted or folder-less window: no status line, Connect and Copy prompt both secondary.
- Nothing set up: `No agent connected yet.`, **Connect an agent** is the primary button.
- Only the editor's MCP registration: `Registered in Cursor. If its agent does not see Vibeboard, allow vibeboard in Cursor's MCP settings.`, **Copy prompt** primary.
- A CLI agent set up: `Connected: Claude Code. Also registered in Cursor.`, **Copy prompt** primary.
- Connect an agent reveals the sidebar's Connect your agent card (the one Connect UI).
- Copy prompt copies `Use Vibeboard to design a pricing page with three plans.` and confirms with a notification.
- Sidebar: a **Get started** button at the end of the Open group.
- Palette: **Vibeboard: Get Started**, **Vibeboard: Copy Starter Prompt**.

## Scope at a glance

In: the status-aware empty state, an `agentStatus` field on `ui:status` from the sidebar's status store (kept across panel close), one new panel message `start:action`, one new sidebar message `sidebar:get-started`, two commands, the walkthrough with a README Quick start fallback, README entry points.

Out: Connect rows inside the panel, auto-opening the walkthrough or any "seen" flag, 13a's agent-rule status in the panel, the shortcut sheet (13g1), UI vocabulary (13j), a website docs page, any MCP, skill, disk or CSP change.

Step 4 (the walkthrough) shipped; it was not cut.

## Data flow (shipped, 13p)

```mermaid
flowchart LR
  User["User"]
  subgraph Host["Extension host"]
    Store["sidebar status store (sidebarHomeView.ts)<br/>setSidebarMcpStatus, setSidebarAgents, publishStatus"]
    Panel["openArtboardPanel<br/>panelOutbox (keeps agentStatus across reset)"]
    Cmds["commands: vibeboard.copyStarterPrompt,<br/>vibeboard.getStarted (13p),<br/>vibeboard.home.focus (built-in)"]
    SidebarView["vibeboard.home webview view"]
  end
  subgraph Webview["Panel webview"]
    Chrome["App, DesignPage, FirstRun (13p)"]
  end
  Sidebar["Sidebar bundle (Sidebar.svelte)"]
  Walk["walkthrough getStarted of bombic.vibeboard<br/>(workbench.action.openWalkthrough)"]
  Readme["README Quick start (openExternal fallback)"]
  Clip[("system clipboard")]

  Store -->|"onAgentStatus: panelAgentStatus, then postUiStatusToPanel"| Panel
  Panel -->|"ui:status with agentStatus (null, or editor and connected), replayed on artboard:ready"| Chrome
  User -->|"clicks Connect, Copy prompt, Take the tour"| Chrome
  Chrome -->|"start:action (connect, copy-prompt, tour)"| Panel
  Panel -->|"onStartAction: executeCommand(START_ACTION_COMMANDS)"| Cmds
  User -->|"clicks Get started"| Sidebar
  Sidebar -->|"sidebar:get-started"| SidebarView
  SidebarView -->|"actionCommand: vibeboard.getStarted"| Cmds
  Cmds -->|"copyStarterPrompt: writeClipboard(STARTER_PROMPT)"| Clip
  Cmds -->|"getStarted: openWalkthrough"| Walk
  Cmds -->|"getStarted when openWalkthrough rejects, or in Cursor if F5 says so"| Readme
  Cmds -->|"vibeboard.home.focus"| SidebarView
  Walk -->|"step links: openArtboard, home.focus, copyStarterPrompt, exportHandoff"| Cmds
```

## Decisions locked (approved as recommended, Bombic 2026-12-06)

- D8: status-aware empty state plus a native walkthrough in 0.5.2; the README fallback is a runtime fallback to the Quick start.
- 13p-D2: Connect in the panel focuses the sidebar card; no second agent list.
- 13p-D3: only a CLI agent with a current entry is "connected"; the editor's MCP registration is "registered", never connected; out-of-date is not connected.
- 13p-D4: the tutorial empty state shows on every empty page.
- 13p-D5: the walkthrough never opens by itself.

## Your actions (F5, pending — batched F5 on main)

- Cursor and VS Code: Get started (sidebar and palette) opens the six-step walkthrough (or, in Cursor, the README if the Step 4 check found the walkthrough does not render); each step link works.
- Empty panel: Connect focuses the sidebar card (also from a panel in its own window); Copy prompt copies the exact prompt; Take the tour does what Get Started does.
- Status line: `Registered in Cursor. ...`; after connecting Claude Code, `Connected: Claude Code. Also registered in Cursor.` without reopening the panel; close and reopen the panel, the line is back at once; untrusted folder: no line.
- Settles F-306 [P3]: if Cursor's Get Started resolves but shows nothing usable, file a `/fix` for the `vscode.cursor?.mcp` README fallback.
