# More agents (12e) - Overview for review

Source of truth: `blueprint/history/features/12e-more-agents.md`. This file is the steering summary, not the build spec.

## TL;DR

Five more agent CLIs get 12d's one-click Connect / Reconnect from the Vibeboard sidebar: **Gemini
CLI, Copilot CLI, Qwen Code, OpenCode and Grok Build CLI** (`grok`). None was dropped in the
probes (OpenCode kept on your call, D8). Same rules as 12d: the command is typed into a terminal, you press Enter, and
the extension never writes an agent config. One table (`AGENT_SPECS`) now holds every per-agent
fact for all seven agents. A permanent `agent-connect` GitHub Actions workflow runs each real
Connect command on Linux, macOS and Windows, on agent-connect changes and weekly with the newest
CLIs. Claude Code and Codex behave as in 12d.

## What you will see

- Under the Claude Code and Codex lines, one line per new agent, **only when its CLI is on PATH or
  it already has an entry**: "Gemini CLI found." with **Connect Gemini CLI**, "Gemini CLI: the
  Vibeboard entry is out of date." with **Reconnect Gemini CLI**, or "Gemini CLI: set up for
  Vibeboard." The same for Copilot CLI, Qwen Code, OpenCode and Grok Build CLI.
- Connect types that agent's own command, for example
  `gemini mcp add --scope user vibeboard node '/Users/you/.vibeboard/server/dist/mcp.cjs'`.
  Reconnect types `gemini mcp remove --scope user vibeboard; ` first. OpenCode has no remove: its
  add replaces the entry.
- Each agent also gets a palette command (**Vibeboard: Connect Gemini CLI**, ...), which works even
  when the sidebar shows no line.

## System map

```mermaid
flowchart LR
  User["User"]
  subgraph Host["Extension host"]
    Connect["Agent connect<br/>AGENT_SPECS: 7 agents, one Connect command each"]
    Readers["readEntry (agentEntries.ts)<br/>claude, toml, mcpServers JSONC, OpenCode JSONC"]
    Sidebar["Sidebar vibeboard.home lines"]
  end
  Configs[("user configs, read only<br/>~/.claude.json, ~/.codex/config.toml, ~/.grok/config.toml,<br/>~/.gemini/settings.json, ~/.copilot/mcp-config.json, ~/.qwen/settings.json,<br/>~/.config/opencode/opencode.json or .jsonc")]
  Term["Terminal in the first folder"]
  Copy[("~/.vibeboard/server/dist/mcp.cjs")]
  Agent["Agent CLI"]

  Connect -->|"read text per agent, stat-keyed cache"| Configs
  Connect -->|"format + text"| Readers
  Readers -->|"none, current, stale, or failed"| Connect
  Connect -->|"setContext: one Entry and one Cli key per agent"| Sidebar
  User -->|"clicks Connect or Reconnect"| Sidebar
  Sidebar -->|"vibeboard.connectGemini, ..."| Connect
  Connect -->|"sendText(remove, add, false): typed, not run"| Term
  User -->|"presses Enter"| Term
  Term -->|"the agent CLI writes its own config"| Configs
  Term -->|"end or close: refresh"| Connect
  Agent -->|"starts node on the stable copy"| Copy
```

## Key loop

```mermaid
sequenceDiagram
  actor U as User
  participant S as Sidebar
  participant H as Extension host
  participant T as Terminal
  participant G as Gemini CLI
  U->>S: click Connect Gemini CLI
  S->>H: vibeboard.connectGemini
  H->>H: sync ~/.vibeboard/server, readEntry on ~/.gemini/settings.json
  H->>T: open in folder, type "gemini mcp add --scope user vibeboard node ...mcp.cjs" (not run)
  U->>T: Enter
  T->>G: gemini mcp add
  G->>G: writes ~/.gemini/settings.json
  T-->>H: shell execution end
  H->>S: geminiEntry = current, "Gemini CLI: set up for Vibeboard."
```

## Rule logic

```mermaid
flowchart TD
  A["config text"] --> B{"file missing?"}
  B -->|yes| N["none"]
  B -->|no| C{"parses after BOM and comment strip? (JSON formats)"}
  C -->|no| F["failed: key unchanged, Connect refuses, reason logged"]
  C -->|yes| D{"vibeboard entry present?"}
  D -->|no| N
  D -->|yes| E{"one arg = stable path, no folder env, no cwd?"}
  E -->|yes| CUR["current: set up"]
  E -->|no| S["stale: Reconnect"]
```

## Architecture decisions

- **D1** One table, `AGENT_SPECS`, owns every per-agent fact; a test fails when `package.json`
  drifts from it. One reader dispatch, `readEntry`, serves the sidebar and the live test.
- **D4** JSON with comments goes through a small in-house stripper (two linear passes, also drops a
  BOM); no new dependency. Single quotes or unquoted keys read `failed`.
- **D6** OpenCode reads the one global file its `mcp add` writes: `opencode.json` if it exists,
  else `opencode.jsonc`; the check is an async `stat`, no sync fs on the host thread.
- **D7** All three OSes are proven by the `agent-connect` workflow against the real CLIs (run
  47564626246 green on Ubuntu, macOS and Windows); a red weekly run becomes a `/fix`.

## Decisions locked

- **D2** New agents show no "CLI not found" line, so seven agents do not bury the sidebar.
- **D3** Project-scope entries of the new agents (`.gemini/settings.json` in a repo, ...) are not
  read or removed; a stale one there still wins over the user entry Connect adds.
- **D5** No `--` unless the CLI needs it; OpenCode needs it and gets a quoted `'--'` (safe in
  PowerShell).
- **D8** OpenCode's command is the add alone for every status.
- Still from 12d: typed, never run; the folder is the terminal `cwd`, never typed; config contents
  never logged; a PATH lookup, never a CLI run.

## Out of scope

Writing any config; agents without a non-interactive `mcp add` (Amp, Kiro, Kilo, Zed, Windsurf,
Roo Code, Cline keep **Copy MCP setup**); logins in probes or CI; `cmd.exe` as the connect
terminal; Gemini Code Assist; code for Grok Build desktop; the sidebar's look (12f); a release.

## Glossary

| Term | Why it exists |
| --- | --- |
| `AGENT_SPECS` | The one table per agent (label, CLI, config path, keys, command), so adding an agent is one record. |
| JSONC | JSON with comments and trailing commas; Gemini, Qwen, Copilot and OpenCode configs may hold them. |
| `agent-connect` workflow | CI that runs each real CLI's Connect command on three OSes and weekly, so CLI drift shows up within a week. |
| MCP roots | How an agent tells the server its folder. Claude Code, Qwen Code and OpenCode send them; Codex, Gemini CLI and Grok Build CLI use the folder they start in. |
| Grok Build CLI | The `grok` terminal agent. Grok Build desktop is Cursor renamed and uses the editor registration (V6 checks it). |

## Your actions

- Live V-rows were not run (Check not required): sidebar clicks with a new CLI installed (V1, V2,
  V5); Copilot CLI's start folder with your logged-in CLI (V4: its roots are `unknown`; you chose
  on 2026-12-06 to ship Copilot and run V4 later, and a wrong folder becomes a `/fix`); and
  **Grok Build desktop** (V6: the connection line reads "registered" and the Agent sees the
  `vibeboard` tools). A failure becomes a `/fix`.
- Watch the first weekly `agent-connect` run (`@latest` CLIs, unpinned Grok).
- Notion FD2: add the "Built (12e)" note (no agent dropped).

## Done means

`pnpm verify` green (85 files, 1084 tests); independent review passed (fresh Opus subagent, 2026-12-05, F-82..F-84
closed); `agent-connect` run 47564626246 green on Ubuntu, macOS and Windows; build-plan 12e
checked; system map and architecture diagram name all seven agents.
