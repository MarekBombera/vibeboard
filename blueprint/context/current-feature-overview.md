# Agents always use Vibeboard (13a) - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13a-agents-always-use-vibeboard.md`. Shipped 2026-12-06; the audit's wording changes (spec Deviations) were accepted at landing. This file is the steering summary, not the build spec.

## TL;DR

Live testing (LT-16) caught agents answering "put it on the artboard" with a scratch HTML file. Claude Code keeps only the first ~4 KB of the server instructions and lists the tools by name only, and inside that cut the guide said "ignore this skill" when tools seem missing. 13a makes the first lines say, in the user's words, when to use Vibeboard and never to fall back silently; removes every "edit the files directly" path; gives the rest of the guide a tool (`get_guide`); puts "Vibeboard design canvas" at the front of the key tool descriptions; drops a README into `.vibeboard/`; and lets the repo carry a short agent rule that the sidebar can see.

## What you will see

- **Agent:** the instructions open with a ~660-character trigger paragraph (Vibeboard, mockup, wireframe, prototype, variant, design version; "the artboard / board / canvas / a frame" in a design request), which says code with its own canvas, frame or board is not a Vibeboard request. Essentials end with "if your copy stops before Errors, call `get_guide()`". A missing tool means "say Vibeboard is not connected and stop", never a scratch file.
- **New tool:** `get_guide({ section })` returns the whole guide, or one of `background`, `tools`, `html`, `workflows`, `errors`, as markdown.
- **`.vibeboard/README.md`:** written by Vibeboard when missing (never overwritten, never fails a call), tells any agent listing the folder to use the tools.
- **Sidebar, Connect your agent card:** a new **Agent rule** row: Found, or Not found with **Copy rule**. Paste the rule into `AGENTS.md` or `CLAUDE.md`; saving the file flips the row.
- **After Connect:** a one-time notification, only in the window that started the Connect: "Claude Code is connected to Vibeboard. Restart any Claude Code session that is already running…".

## Scope at a glance

- **In:** instruction-cap measurement, skill rewrite and guards, `get_guide`, tool description prefixes, `.vibeboard/README.md`, agent rule row and copy, restart hint, docs and map.
- **Out:** `pageId` (13c), paged reads (13d), `edit_artboard` (13e), placement (13f), delete (13l), the comment Copy prompts (13e), a Claude Code plugin, writing any agent file, the webview chrome.

## Data flow (13a, as built)

```mermaid
flowchart LR
  Agent["Agent (Claude Code, Codex, Cursor, ...)"]
  subgraph MCP["MCP process"]
    Init["initialize: instructions = SKILL.md body<br/>(trigger paragraph first)"]
    Guide["get_guide (section?)<br/>same string, no disk"]
    Tools["set_artboard, list_artboards, update_artboard, ...<br/>descriptions start Vibeboard design canvas"]
  end
  subgraph Host["Extension host"]
    Connect["Agent connect refresh<br/>reads AGENTS.md, CLAUDE.md (read only)"]
    Store["sidebar status store<br/>agentRule, newlyConnectedAgents (connectStarted)"]
    CopyRule["vibeboard.copyAgentRule (palette-hidden)"]
  end
  subgraph Side["Sidebar webview"]
    Card["Connect card: Agent rule row"]
  end
  Disk[(".vibeboard/<br/>README.md written wx by resolveOpenPage")]
  Repo[("repo root: AGENTS.md, CLAUDE.md")]
  Clip[("clipboard")]
  User["User"]

  Init --> Agent
  Agent -->|"get_guide()"| Guide
  Guide -->|"markdown text"| Agent
  Agent -->|"tool calls"| Tools
  Tools -->|"resolveOpenPage: README.md wx if missing, failure logged once"| Disk
  Connect -->|"readConfigText per file, own catch, never writes"| Repo
  Connect -->|"setSidebarAgentRule, setSidebarAgents"| Store
  Store -->|"sidebar:state (agentRule)"| Card
  Card -->|"sidebar:copy-rule"| CopyRule
  CopyRule -->|"AGENT_RULE_TEXT"| Clip
  Clip -->|"user pastes into AGENTS.md or CLAUDE.md, saves"| Repo
  Repo -->|"onDidSaveTextDocument: refreshAgentConnect"| Connect
  Store -->|"entry none or stale to current, Connect started here: restart notification"| User
```

Arrows not drawn: the panel's own `resolveOpenPage` also writes the README (same function); window focus and view-shown refreshes (unchanged triggers).

## Decisions (all approved as recommended, 2026-12-06 15:34)

1. D12: instructions, descriptions, agent rule + sidebar status, restart hint in 0.5.2; no Claude Code plugin. Recommend yes.
2. Rule copied from its own sidebar row (palette-hidden command), not bundled into Copy MCP setup's JSON.
3. Restart hint as a one-time notification, only in the window that started the Connect.
4. Trigger scope: board / canvas / frame count only in a design request; code with its own canvas is not Vibeboard.
5. Accept that a stale Cursor skill copy after uninstall makes the agent say "not connected" (it still writes a file if the user then asks).
6. `get_guide` sections follow the skill's `##` headings; markdown, not JSON.
7. Rule files: `AGENTS.md` and `CLAUDE.md` at the open folder's root only.
8. Essentials guard = floor((smallest measured cap − 512) / 64) × 64 (provisional 3,520); stop if under 2,400.
9. One yes for the agent quota that Step 1 and the live check spend (~100 sessions).

## Your actions (F5 and live — pending, batched on main)

- F5: sidebar shows Agent rule Not found → Copy rule → paste into `AGENTS.md`, save → Found. Connect Claude Code, run the typed command → one restart notification.
- Live (at `/check`): five prompts × 3 fresh sessions × Claude Code, Codex, Gemini CLI, Copilot CLI, Cursor, with tools and file writes allowed per run (real login, no user config written), Figma connected where possible; plus a negative check with the server off and the rule present (Gemini expected to miss it: it reads `GEMINI.md`).
