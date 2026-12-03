# More agents (12e)

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

## Goal

12d's one-click Connect for five more agent CLIs: **Gemini CLI, Copilot CLI, Qwen Code, OpenCode
and Grok Build CLI** (`grok`). Same rules: the command is typed into a terminal, you press Enter,
and the extension never writes an agent config. Also check that Vibeboard still registers in
**Grok Build desktop** (Cursor, renamed on 2026-11-30); that check is yours (V6).

## What you will see

- Under the Claude Code and Codex lines, a line for each new agent **only when its CLI is
  installed or it already has an entry**: "Gemini CLI found." with **Connect Gemini CLI**, "out of
  date" with **Reconnect**, or "set up for Vibeboard."
- Connect types that agent's own command, for example
  `gemini mcp add --scope user vibeboard node '/Users/you/.vibeboard/server/dist/mcp.cjs'`
  (exact forms come from Step 1's probes).
- Claude Code and Codex: unchanged.

## Scope at a glance

- **In:** probes of the five CLIs in a sealed scratch setup; one agent table; readers for their
  config files (JSON, JSON with comments, TOML) in a new `agentEntries.ts`; commands and sidebar
  lines for every kept agent; README, CHANGELOG, rules.
- **Out:** writing any config; logging in to a CLI during the probes; agents without an `mcp add`
  (Amp, Kiro, Zed, Windsurf, Roo, Cline keep **Copy MCP setup**); project-scope entries of the new
  agents; Gemini Code Assist; code for Grok Build desktop; the sidebar's look (12f).

## Steps

1. **Probe** each CLI (pinned npm version, or Grok's official installer read first) under `env -i`
   with a scratch `HOME` and XDG folders; real config files are checked for changes after each.
   Records the exact add / remove, written file, env override, comment tolerance, and what the
   CLI answers to MCP `roots/list` plus the server's start folder. An agent is dropped when it has
   no non-interactive add or starts the server in the wrong folder.
2. **One table** (`AGENT_SPECS`) for Claude Code and Codex, readers moved to `agentEntries.ts`, no
   behavior change. Can run before Step 1.
3. **New readers**: `mcpServers` JSON / JSONC, OpenCode JSONC, Grok through the Codex TOML reader.
4. **New agents wired**: records, commands, sidebar lines, README, CHANGELOG.
5. **Proven on Linux, macOS and Windows**: a live test runs each agent's real Connect command
   (bash, zsh, PowerShell 7 and 5.1) and reads the result back; a permanent `agent-connect`
   GitHub Actions workflow runs it on all three OSes on agent-connect changes and weekly. Linux
   also runs locally in Docker. The first Actions run needs your yes to push.

## Data flow (planned, 12e)

```mermaid
flowchart LR
  User["User"]
  subgraph Host["Extension host"]
    Connect["Agent connect<br/>AGENT_SPECS: Claude Code, Codex + kept new agents (12e)"]
    Readers["agentEntries readers (12e)<br/>claude, toml, mcpServers JSON(C), opencode JSONC"]
    Sidebar["Sidebar vibeboard.home lines"]
    Output["Output panel: Vibeboard"]
  end
  Configs[("agent user configs (read only)<br/>~/.claude.json, ~/.codex/config.toml,<br/>~/.gemini/settings.json, ~/.copilot/mcp-config.json,<br/>~/.qwen/settings.json, OpenCode global file, ~/.grok/config.toml")]
  Term["Terminal in the first folder"]
  Copy[("~/.vibeboard/server/dist/mcp.cjs")]
  Agent["Agent CLI"]
  Server["MCP server"]

  Connect -->|"refreshOnce: read text per agent, cached by stamp"| Configs
  Connect -->|"text, home"| Readers
  Readers -->|"none / current / stale, or failed"| Connect
  Connect -->|"failed: configReadFailedLine (reason only); key unchanged"| Output
  Connect -->|"setContext vibeboard.&lt;id&gt;Entry / Cli"| Sidebar
  User -->|"clicks Connect or Reconnect"| Sidebar
  Sidebar -->|"vibeboard.connect&lt;Agent&gt;"| Connect
  Connect -->|"refusal: no trusted folder, unsafe path, server missing, config read failed"| User
  Connect -->|"sendText(remove; add, false): typed, not run"| Term
  User -->|"presses Enter"| Term
  Term -->|"the agent's CLI writes its own config"| Configs
  Term -->|"end or close: refresh"| Connect
  Agent -->|"starts node on the stable copy"| Copy
  Copy --> Server
  Server -->|"roots/list if the client answers, else env, else start folder (home: NO_WORKSPACE)"| Agent
```

## Locked decisions

- **D1** One table owns every per-agent fact; a test fails when `package.json` drifts from it.
- **D2** New agents show no "CLI not found" line; the Command Palette still has Connect.
- **D3** Project-scope entries of the new agents are not read (a stale one in the repo still wins).
- **D4** JSON with comments via a small in-house stripper (also drops a BOM); no new dependency.
- **D5** No `--` when the CLI accepts it without; otherwise a quoted `'--'` (safe in PowerShell).
- **D6** OpenCode: the one global file its `mcp add` writes is the one read.
- **D7** All three OSes are proven by the `agent-connect` workflow against the real CLIs; only the
  sidebar clicks stay a macOS hand check.
- An entry with a `cwd` or a folder env reads "out of date" (it pins one folder).

## Open questions

- None blocking. Step 1 does no logins; where roots can't be seen without one, V4 uses your own
  logged-in CLI at `/check`. Say so if you'd rather allow a login in the scratch `HOME`.

## Try it

After the build: with a CLI installed, the sidebar shows its Connect line; Connect types its
command; Enter turns the line to "set up". Started in a project folder, the agent's
`list_artboards` works and `.vibeboard/` appears there. In Grok Build desktop: the connection line
reads "registered" and the Agent sees the `vibeboard` tools.
