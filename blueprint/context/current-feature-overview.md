# 15b. NO_WORKSPACE on a fresh connection - Overview for review

Source of truth: `blueprint/history/features/15b-no-workspace-on-a-fresh-connection.md`. This file is the steering summary, not the build spec.

## TL;DR

Cursor Agent got `NO_WORKSPACE` on every call because Cursor sends its folders (MCP roots) as plain absolute paths, and the SDK only accepted `file://` URIs. The server now accepts both, so a fresh Cursor Agent or CLI lists and edits in its project with no restart. Every refusal says what to fix, to retry `list_artboards` once, then to stop. Cursor still runs one server for all its windows (F-581): the agent skill makes the agent write nothing when the project it gets is not its own, and the docs say to use one Cursor window at a time.

## Key loop

```mermaid
sequenceDiagram
  title 15b. A fresh connection, as shipped
  participant A as Agent client
  participant M as Vibeboard MCP
  participant D as .vibeboard/ on disk
  A->>M: initialize, notifications/initialized
  alt Client declares roots (Cursor, Claude Code)
    M->>A: roots/list
    A-->>M: file:// URIs or native absolute paths
    Note over M: One bad entry refuses all. Empty, failed or timed out is NO_WORKSPACE, never cached.
  else No roots support
    M->>M: VIBEBOARD_WORKSPACE_ROOTS, then ROOT, then start folder (never home or /)
  end
  opt Folders change
    A->>M: notifications/roots/list_changed
    Note over M: Waiting calls are refused, not redirected.
  end
  A->>M: tools/call list_artboards or a write
  alt No usable folder or lookup superseded
    M-->>A: NO_WORKSPACE: cause + fix + retry once + never hand-edit .vibeboard/
  else Folder selected
    M->>D: read or write in that folder
    M-->>A: result with artboardsDir and path
    Note over A: Skill guard: artboardsDir not in my project, so write nothing.
  end
```

## What you will see

- A fresh Cursor Agent lists and edits in the open project, and the frame updates in the panel.
- A CLI agent uses its roots, or its env, or the folder it started in.
- A refusal names the fix (open the folder in the editor, start the agent in the project, or correct the env) and asks for one retry.
- With two Cursor windows, the agent in the stale window refuses to write and asks you to close the other window or reload this one.

## Decisions locked

- Native paths from roots are kept exactly as sent. Roots are not checked for existence.
- Cursor's launch sets `VIBEBOARD_WORKSPACE_ROOTS` to `[]`, so a Cursor connection never uses the start folder.
- A malformed env value refuses and never falls through; `[]` turns off every fallback.
- Per-window Cursor isolation is not fixed here: a guard plus docs now, a per-window server as its own `/fix` (F-581, Bombic 2026-12-16).

## Out of scope

- Refusing home as a client root (its own `/fix`; Claude Code started in home reports home).
- Windows Cursor root form (F-580, needs a Windows machine).

## Glossary

| Term | Why it exists |
|---|---|
| MCP roots | The folders an agent client says it works in; the server only writes inside them |
| `NO_WORKSPACE` | The refusal when no usable folder exists; it now says how to fix it |
| `artboardsDir` | The folder a tool result says it used; the skill guard compares it with the agent's project |

## Done means

`pnpm verify` (1,680 passed) and `pnpm test:browser` (495 passed) green; live Claude Code and Cursor (Grok 4.6) checks on the installed 15b build passed in one window; the two-window leak is recorded as F-581 with the guard verified live; independent review passed.
