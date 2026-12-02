# One-click agent connect (12d) - Overview for review

Source of truth: `blueprint/history/features/12d-one-click-agent-connect.md`. This file is the steering summary, not the build spec.

## TL;DR

Claude Code and Codex users connect their agent to Vibeboard from the sidebar in one click, and the
entry keeps working after every extension update. Connect types the `mcp add` command into a
terminal; the user presses Enter. The extension never edits an agent's config itself. Other agents
get **Copy MCP setup**. Cursor and VS Code Copilot are unchanged.

## What you will see

- In the Vibeboard sidebar, under the connection line, one line per agent: "Claude Code found."
  with **Connect Claude Code**, "Claude Code CLI not found." with Install and "connect anyway",
  "Claude Code: the Vibeboard entry is out of date." with **Reconnect Claude Code**, or "Claude
  Code: set up for Vibeboard." The same for Codex, then **Copy MCP setup**.
- Connect opens a terminal in your folder with, for example,
  `claude mcp add --scope user vibeboard node '/Users/you/.vibeboard/server/dist/mcp.cjs'` typed in.
  Press Enter and the line turns to "set up" (at once with shell integration, else when the
  terminal closes or the window regains focus).
- Reconnect types the `mcp remove` commands for the old hand-added entry first, then the add.
- After an extension update nothing needs redoing: every activate refreshes `~/.vibeboard/server/`.
- Codex has no MCP roots, so its server uses the folder Codex started in; started in your home
  folder it gets `NO_WORKSPACE` with a hint.

## System map

```mermaid
flowchart LR
  User["User"]
  subgraph Host["Extension host"]
    Connect["Agent connect<br/>installStableServer, refreshAgentConnect,<br/>Connect / Reconnect / Copy MCP setup"]
    Sidebar["Sidebar vibeboard.home lines"]
  end
  Copy[("~/.vibeboard/server/<br/>dist/mcp.cjs, skills/, version")]
  Configs[("~/.claude.json<br/>~/.codex/config.toml")]
  Term["Terminal (user's shell)"]
  Agent["Claude Code / Codex"]
  Server["MCP server (node mcp.cjs)"]
  Clip[("clipboard")]

  Connect -->|"activate, trust, folder change: copy, version last;<br/>never through a symlink, never over a newer version"| Copy
  Connect -->|"read only"| Configs
  Connect -->|"4 context keys: entry none / current / stale, CLI found / missing"| Sidebar
  User -->|"clicks Connect or Reconnect"| Sidebar
  Sidebar --> Connect
  Connect -->|"sendText(command, false): typed, not run"| Term
  User -->|"presses Enter"| Term
  Term -->|"the CLI writes its own config"| Configs
  Term -->|"end or close: refresh"| Connect
  Connect -->|"Copy MCP setup: JSON snippet"| Clip
  Agent -->|"starts node on the stable copy"| Server
  Server -->|"roots (Claude Code), else env, else its working folder, never home"| Agent
```

## Key loop

```mermaid
sequenceDiagram
  actor U as User
  participant S as Sidebar
  participant H as Extension host
  participant T as Terminal
  participant C as Claude Code CLI
  U->>S: click Connect Claude Code
  S->>H: vibeboard.connectClaudeCode
  H->>H: sync ~/.vibeboard/server, re-read ~/.claude.json
  H->>T: open in folder, type "claude mcp add ... mcp.cjs" (not run)
  U->>T: Enter
  T->>C: claude mcp add
  C->>C: writes ~/.claude.json
  T-->>H: shell execution end
  H->>S: claudeCodeEntry = current: "set up for Vibeboard."
```

## Architecture decisions

- **D1** The copy lives in `~/.vibeboard/server/` and mirrors the extension (`dist/mcp.cjs`,
  `skills/`), so the server's skill lookup is unchanged; `.cjs` stays CommonJS under any parent
  `package.json`.
- **D2** Never overwrite a newer copy: Cursor and VS Code can run different Vibeboard versions.
- **D3** CLI detection is a PATH lookup, no process run. A miss never blocks ("connect anyway").
- **D4** Entry status comes from the config files, not from running the CLIs.
- **D5** `node` on PATH runs the copy (Node 20+), not the editor's Electron binary.
- **D6** The working-folder fallback refuses home and filesystem roots.

## Decisions locked

- The only variable text typed into the terminal is the home-derived server path, single-quoted and
  refused if it holds a quote or control character. The folder is the terminal's `cwd`, never typed.
- Claude Code local entries are read under Claude's own project key (git root, main repo root for a
  worktree, else the folder).
- Config read errors never log file contents (`~/.claude.json` holds account data).
- No new dependency (no TOML parser).

## Out of scope

The sidebar's new look (12e); detecting CLI or `node` versions; writing any agent config; one-click
for other agents; Claude project scope (`.mcp.json`); a release.

## Glossary

| Term | Why it exists |
| --- | --- |
| Stable server copy | An entry path that survives extension updates (the extension folder is versioned). |
| MCP roots | How Claude Code tells the server which folder it works in, so the entry names no folder. |
| Stale entry | A hand-added entry with a versioned path or a pinned folder; Reconnect replaces it. |
| Shell integration | Lets the editor see a terminal command finish, so the line updates at once. |

## Your actions

- Live checks V1-V11 (spec Testing) were not run: they need a Cursor restart. Install the `.vsix`,
  reload the window, and walk Connect / Reconnect once when convenient.
- F-64 (Windows `subst` drive keying) stays an open lead until someone probes on Windows.

## Done means

`pnpm verify` green (84 files, 1072 tests); independent review passed (fresh Opus subagent,
2026-12-02, no new defects); build-plan 12d checked; system map and architecture diagram updated.
