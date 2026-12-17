---
title: Connect your agent
description: 'Connect Grok Build (Cursor), VS Code with GitHub Copilot or a CLI agent such as Claude Code with the Connect button, then set up the agent rule and see how the server finds your workspace.'
sidebar:
  order: 2
---

This page shows how to connect your agent to Vibeboard, for every supported agent, and how the connection finds your workspace.

Any MCP-capable agent can drive the canvas. The panel itself runs in Grok Build (Cursor) or VS Code.

| Agent                                                                                                                                                                                           | Setup                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **[Grok Build agent](#grok-build-cursor)**                                                                                                                                                      | Automatic. Allowlist `vibeboard` in Settings → MCP.                                |
| **[VS Code](#vs-code-github-copilot)** (GitHub Copilot)                                                                                                                                         | Automatic. Start or trust the **Vibeboard** server when VS Code asks.              |
| **[Claude Code](#claude-code), [Codex](#codex-cli), [Gemini CLI](#gemini-cli), [Copilot CLI](#copilot-cli), [Qwen Code](#qwen-code), [OpenCode](#opencode), [Grok Build CLI](#grok-build-cli)** | Vibeboard sidebar → **Connect** (or the commands below).                           |
| **[Cline, others](#cline-and-other-mcp-clients)**                                                                                                                                               | Vibeboard sidebar → **Copy MCP setup**, then paste it into the agent's MCP config. |

For the CLI agents, **Connect** opens a terminal in your folder with the agent's `mcp add` command typed in. Read it and press Enter. Vibeboard never edits an agent's config itself.

:::caution
After a Connect, restart any session of that agent that was already running. A running agent does not load a new MCP server.
:::

## Grok Build (Cursor)

The Grok Build agent in the editor connects on its own. Allowlist `vibeboard` in Settings → MCP. For the terminal app, see [Grok Build CLI](#grok-build-cli).

If MCP settings show **0 tools** after an update, see [Troubleshooting](/docs/troubleshooting/#the-agent-still-uses-old-tools-or-grok-build-cursor-shows-0-tools).

## VS Code (GitHub Copilot)

VS Code connects on its own. Start or trust the **Vibeboard** server when VS Code asks.

## Claude Code

Click **Connect** on the Claude Code row in the sidebar, or run **Vibeboard: Connect Claude Code**. To add it yourself, run:

```bash title="macOS or Linux"
claude mcp add --scope user vibeboard node ~/.vibeboard/server/dist/mcp.cjs
```

```powershell title="Windows PowerShell"
claude mcp add --scope user vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

Claude Code tells the server your folder (MCP roots). A project-scope entry (`.mcp.json`) still wins over this user entry.

## Codex CLI

Click **Connect** on the Codex row in the sidebar, or run **Vibeboard: Connect Codex**. To add it yourself, run:

```bash title="macOS or Linux"
codex mcp add vibeboard node ~/.vibeboard/server/dist/mcp.cjs
```

```powershell title="Windows PowerShell"
codex mcp add vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

Or add it to `~/.codex/config.toml`. Use an absolute path there: Codex does not expand `~`.

```toml
[mcp_servers.vibeboard]
command = "node"
args = ["/Users/you/.vibeboard/server/dist/mcp.cjs"]
```

Start `codex` in your project folder: the server uses the folder it was started in.

## Gemini CLI

Click **Connect** on the Gemini CLI row in the sidebar, or run **Vibeboard: Connect Gemini CLI**. To add it yourself, run:

```bash title="macOS or Linux"
gemini mcp add --scope user vibeboard node ~/.vibeboard/server/dist/mcp.cjs
```

```powershell title="Windows PowerShell"
gemini mcp add --scope user vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

Gemini CLI runs MCP servers, user-level ones included, only in a folder you trusted in Gemini. Start `gemini` in your project folder: the server uses the folder it was started in.

## Copilot CLI

Click **Connect** on the Copilot CLI row in the sidebar, or run **Vibeboard: Connect Copilot CLI**. To add it yourself, run:

```bash title="macOS or Linux"
copilot mcp add vibeboard node ~/.vibeboard/server/dist/mcp.cjs
```

```powershell title="Windows PowerShell"
copilot mcp add vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

The add fails when a `vibeboard` entry exists: run `copilot mcp remove vibeboard` first. Start `copilot` in your project folder: the server uses the folder it was started in.

## Qwen Code

Click **Connect** on the Qwen Code row in the sidebar, or run **Vibeboard: Connect Qwen Code**. To add it yourself, run:

```bash title="macOS or Linux"
qwen mcp add --scope user vibeboard node ~/.vibeboard/server/dist/mcp.cjs
```

```powershell title="Windows PowerShell"
qwen mcp add --scope user vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

Qwen Code tells the server your folder (MCP roots).

## OpenCode

Click **Connect** on the OpenCode row in the sidebar, or run **Vibeboard: Connect OpenCode**. To add it yourself, run:

```bash title="macOS or Linux"
opencode mcp add vibeboard '--' node ~/.vibeboard/server/dist/mcp.cjs
```

```powershell title="Windows PowerShell"
opencode mcp add vibeboard '--' node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

Keep the `--`: without it OpenCode prints its help and adds nothing. OpenCode has no `mcp remove`: the add replaces an existing entry. OpenCode tells the server your folder (MCP roots).

## Grok Build CLI

Click **Connect** on the Grok Build CLI row in the sidebar, or run **Vibeboard: Connect Grok Build CLI**. To add it yourself, run:

```bash title="macOS or Linux"
grok mcp add vibeboard node ~/.vibeboard/server/dist/mcp.cjs
```

```powershell title="Windows PowerShell"
grok mcp add vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

Start `grok` in your project folder: the server uses the folder it was started in.

## Cline and other MCP clients

Click **Copy MCP setup** in the sidebar, or run **Vibeboard: Copy MCP Setup for Other Agents**. It copies the JSON MCP entry. Paste it into the agent's MCP config.

Vibeboard registers its server in Grok Build and in VS Code. An editor that supports neither way registers nothing: the panel shows MCP unavailable and still shows your designs from `.vibeboard/`. Add the server to your agent by hand, as above.

## Agent rule

Agents use Vibeboard when you ask for a mockup, a wireframe, a prototype or design variants, or say "the artboard", "the board" or "the canvas". To make that hold in every session of a repository, subagents included, paste the agent rule into `AGENTS.md` or `CLAUDE.md` at the root of the open folder.

- The sidebar's **Agent rule** row shows **Found** or **Not found**.
- **Copy rule** copies the text.
- Vibeboard only reads those two files. It never writes them.

With the rule but no server, an agent says Vibeboard is not connected instead of writing a scratch HTML file. With neither the server nor the rule, the only thing Vibeboard ships that can reach the agent is `.vibeboard/README.md`, and only if the agent reads that folder.

## Check it worked

Open the Vibeboard panel. An empty panel shows whether an agent can reach Vibeboard: see [Your first design](/docs/getting-started/first-design/#the-empty-panel). If the agent says Vibeboard is not connected, see [Troubleshooting](/docs/troubleshooting/#the-agent-says-vibeboard-is-not-connected-or-writes-a-scratch-html-file).

## Details

- The entry points at a stable copy of the server, `~/.vibeboard/server/dist/mcp.cjs`. Vibeboard refreshes it every time it starts, so the entry keeps working after updates. The copy exists once Vibeboard has run in Grok Build or VS Code.
- The commands need Node.js 20 or later on `PATH`.
- The sidebar reads `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GEMINI_CLI_HOME`, `COPILOT_HOME`, `QWEN_HOME`, `XDG_CONFIG_HOME` (OpenCode) and `GROK_HOME` from the editor's environment, not your shell's.
- Claude Code and Codex always get a row in the sidebar's **Connect your agent** card, with **Install** when their CLI is not found. Gemini CLI, Copilot CLI, Qwen Code, OpenCode and Grok Build CLI get a row only when their CLI is on the editor's `PATH` or the entry already exists. Otherwise run **Vibeboard: Connect …** from the Command Palette.

## How the server finds your workspace

- The server asks the connected client for its workspace folders (MCP roots). It accepts `file://` URIs and plain absolute paths, which the Grok Build agent sends. One unusable entry refuses the whole answer. The first folder is the default, and a `rootPath` argument must name one of the reported folders.
- Grok Build shares one server across windows, so Vibeboard turns off every fallback there. A Grok Build connection uses only its reported folders and never the start folder.
- That one server follows the Grok Build window opened or reloaded last. With two Grok Build windows open, an agent can see the other window's project, so use one Grok Build window at a time. The agent stops when the project it gets is not its own.
- For clients without roots support only, `VIBEBOARD_WORKSPACE_ROOTS` (a JSON array of absolute paths; the first is the default), then `VIBEBOARD_WORKSPACE_ROOT` (one absolute path) is the fallback. An unset or empty variable is skipped. A set value that is not valid returns `NO_WORKSPACE` instead of falling back, and `[]` turns off every fallback.
- A client without roots support and with neither variable set uses the folder the agent started the server in. If that is your home folder, a filesystem root or a deleted folder, it returns `NO_WORKSPACE`.
- GUI clients without roots support often start servers in their own install folder, where an app update would delete your designs. Give them `VIBEBOARD_WORKSPACE_ROOT`; **Copy MCP setup** includes it.
- A client that supports roots but reports no usable folder gets `NO_WORKSPACE`. The message says what to fix; see [Troubleshooting](/docs/troubleshooting/#no_workspace-or-designs-land-in-the-wrong-folder).

## Upgrading from a hand-added entry

An entry from an older README (a path into the versioned extension folder, or a pinned `VIBEBOARD_WORKSPACE_ROOT`) shows **Reconnect** in the sidebar. **Reconnect** replaces it.

To do it by hand, run `claude mcp remove --scope local vibeboard` from the project folder, and `codex mcp remove vibeboard`, then add the entry as above.

## Server instructions

When an agent connects, the server sends its agent skill ([`SKILL.md`](https://github.com/MarekBombera/vibeboard/blob/main/skills/vibeboard/SKILL.md)) as MCP instructions, so the agent learns the workflow. If your agent ignores server instructions, add that file to its instructions.

In Grok Build, Vibeboard also copies the skill to `~/.cursor/skills/vibeboard/` when it starts and the copy differs.

- In a remote window, that is the remote home, which Grok Build may not read.
- Two Vibeboard versions running at once overwrite each other's copy; the last window started wins.
- Uninstalling leaves the file, so a Grok Build agent asked for a mockup says Vibeboard is not connected until you remove `~/.cursor/skills/vibeboard/`.
