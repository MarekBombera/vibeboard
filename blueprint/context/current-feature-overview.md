# Sidebar design (12f) - Overview for review

Source of truth: `blueprint/history/features/12f-sidebar-design.md`. This file is the steering summary, not the build spec.

## TL;DR

The **Vibeboard** view in the activity-bar sidebar is no longer plain welcome text. It is a designed
widget in the same spot: logo and wordmark, `v0.5.0` with a **Beta** badge, a muted full-width
**Open Vibeboard** button, a **Connect your agent** card (MCP status, one row per agent, an "Also
supported when installed" line, Copy MCP setup) and footer links with icons. Native views can't draw
that, so this one view became a **webview view** with its own small bundle and a strict CSP. The
**Pages** view below stays a native tree. Every button still runs an existing command; nothing new
happens on disk or over MCP.

## System map

```mermaid
flowchart LR
  subgraph Host[Extension host]
    Reads[Agent config reads + CLI lookup<br/>refreshAgentConnect]
    MCP[MCP registration result<br/>reportMcpAvailable]
    Store[Sidebar status store<br/>per-field merge]
    Rule[sidebarState rule<br/>rows, moreAgents, copySetup]
    View[sidebarHomeView<br/>post + actionCommand]
    Cmds[Existing commands<br/>Open, Connect, Copy setup]
  end
  subgraph Webview[Sidebar webview, strict CSP]
    UI[Sidebar.svelte + AgentCard]
  end
  Reads --> Store
  MCP --> Store
  Store --> Rule --> View
  View -- sidebar:state --> UI
  UI -- sidebar:ready / open / connect / copy-setup --> View
  View --> Cmds
  UI -. https link .-> Browser[Default browser]
```

## Key loop

```mermaid
sequenceDiagram
  autonumber
  participant U as User
  participant S as Sidebar webview
  participant H as Extension host
  participant C as Existing commands
  S->>H: sidebar:ready
  H->>S: sidebar:state (whole state)
  H->>H: refresh: read agent configs, look up CLIs (a failed read keeps the stored entry)
  H->>S: sidebar:state
  U->>S: click Connect (Claude Code)
  S->>H: sidebar:connect {agent}
  H->>C: that agent's Connect command (terminal, command typed, not run)
  C->>H: entry changed
  H->>S: sidebar:state (row turns "Set up")
  Note over H: An unknown agent or malformed message runs nothing and is logged (sidebar.message).
```

## What you will see

- **Header:** logo, "Vibeboard", `v0.5.0`, Beta badge.
- **Open Vibeboard** (full width, muted) and the hint "Also in the Command Palette: Vibeboard: Open Artboard".
- **Connect your agent:**
  - MCP server "Registered" with the Quick start hint, or "Not registered" with the add-by-hand link.
  - Claude Code and Codex always have a row once read: Set up, Out of date + Reconnect, Not connected + Connect, or CLI not found + Install + Connect anyway.
  - Gemini CLI, Copilot CLI, Qwen Code, OpenCode and Grok Build CLI get a row when their CLI is found or they are connected; otherwise one muted line names them: "Also supported when installed: …".
  - Other agents + **Copy MCP setup**.
  - No folder: no card. Untrusted folder: only the MCP row.
- **Footer:** Report an issue, Changelog, each with an icon.
- Follows the editor theme on whatever container you move the view to; fits from 170 px.

## Architecture decisions

- **D1** Webview view for this one view; Pages stays native; plan D14 (no canvas, preview or chat in the sidebar) holds.
- **D3** Own bundle `dist/sidebar/`, so the panel and sidebar builds never wipe each other.
- **D4** Links are plain `https` anchors; command URIs stay off (page script could run any command).
- **D5, D11** The host decides the rows and the "Also supported" names; the sidebar never names an agent.
- **D7** Every post is the whole state; `sidebar:ready` re-sends it (no outbox).
- **D12** Transparent body, so the view matches the container it sits in.

## Decisions locked

- **D2** Badge says "Beta". **D6** Logo is `media/logo.svg` as an image. **D8** Sidebar page rules live in `theme.css`.
- **D9** Copy MCP setup is a secondary button. **D10** `Link` draws its own focus ring; rejected posts are logged `sidebar.post`.
- One version constant `VIBEBOARD_VERSION` (`src/mcp/mcpIdentity.ts`) feeds the badge and the MCP server.

## Out of scope

Pages view redesign; new links or a docs page; canvas, preview or chat in the sidebar; changing what Connect or Open do; 0.5.2 items. "Open in new window" is the next `/fix`.

## Glossary

| Term | Why it exists |
| --- | --- |
| Webview view | A sidebar view drawn as a tiny web page, so it can have a logo, badges and a card |
| CSP | The page's allowlist; this one loads only its own script, style and logo |
| `sidebar:state` | The one message the host sends: everything the view shows, every time |
| Entry | An agent's saved Vibeboard MCP setting in its own config file |
| Converging bar | Re-review rule: full P0-P2 pass, P3s only on what changed since the last pass |

## Your actions

- F5 in Cursor and in VS Code (V1-V6, not run by agents): no CSP error in the webview devtools; theme switch restyles it; Open, Connect, Copy and both links work; hide and show keeps the state; a finished Connect turns the row "Set up"; moving the view to another container keeps it readable.

## Done means

- `pnpm verify` green (1120 unit tests); `pnpm test:browser` green (250, sidebar spec 10/10); gallery contrast clean.
- Independent review passed on the final commit. Every 12f finding closed (F-99 invalid), plus 12e's two carried-over ones: F-85 (Copilot V4 run offline, passed) and F-89 (a review-coverage note in the 12e archive).
