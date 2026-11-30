# MCP prompts (12a) - Overview for review

Source of truth: `blueprint/history/features/12a-mcp-prompts.md`. This file is the steering summary, not the build spec.

## TL;DR

Shipped. The vibeboard MCP server now offers two prompts, `design` and `handoff`, which clients
with MCP prompt support show as slash commands (Claude Code: `/vibeboard:design`,
`/vibeboard:handoff`). Each is a short fixed text that sends the agent to the vibeboard skill. Tests
fail if a prompt is missing from the skill, names a tool or result field that does not exist, or
grows past 600 characters. First item of 0.5.1 Front door.

## What you will see

- Typing `/` in a client with MCP prompts lists a vibeboard **design** and **handoff** command.
- **design**: design in Vibeboard by the skill, start with `list_artboards()`, ask what to design
  if you have not said.
- **handoff**: run `handoff_status()`; if the open page is the wrong one, `open_page` first; export
  when stale (never exported counts as stale); then open `IMPLEMENT.md` in the export's folder:
  `handoffPath` from the export, else `.vibeboard/handoff/<lastExport.exportId>/`.
- The skill's hand-off section now names both folders too (audit F-35).

## Key loop

```mermaid
sequenceDiagram
  participant U as User
  participant A as Agent client
  participant M as MCP process (dist/mcp.js)
  A->>M: initialize
  M-->>A: capabilities incl. prompts, instructions = skill body
  A->>M: prompts/list
  M-->>A: design, handoff (title, description)
  U->>A: runs the handoff slash command
  A->>M: prompts/get handoff
  M-->>A: one fixed user message, no disk read
  A->>M: tools/call handoff_status
  M-->>A: stale, lastExport, page
  alt stale
    A->>M: tools/call export_artboard
    M-->>A: handoffPath
  else not stale
    Note over A: folder is .vibeboard/handoff/lastExport.exportId
  end
  Note over A: opens IMPLEMENT.md there and follows it
```

Prompts never touch disk, roots or the workspace lock. An unknown prompt name is a protocol error
(`-32602`). A server started before the update lists no prompts until it restarts.

## Decisions locked

- **No arguments.** You type the request in chat; `design` asks if it is missing.
- **No client-specific syntax** in the skill or README.
- **System map:** the Tools node lists the prompts above "serialized by enqueueDiskOp"; the
  architecture diagram is unchanged (reviewed, not re-rendered).

## Out of scope

Prompt arguments, `get_design_system` (0.6a), MCP resources, sidebar / connect / Open VSX
(12b–12d), any tool or error-code change.

## Done means

- `pnpm verify` green (1016 tests); stdio probe of `dist/mcp.js` returns the exact texts.
- Audit: F-35 to F-40 (all P3) fixed and closed by fresh review.
- Bombic saw `/vibeboard:design (MCP)` and `/vibeboard:handoff (MCP)` in Claude Code.
