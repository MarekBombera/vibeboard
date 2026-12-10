# 14b Native reads - Overview for review

Source of truth: `blueprint/history/features/14b-native-reads.md`. This file is the steering summary, not the build spec.

## TL;DR

Agents now find and copy design text with their own search tools instead of pulling whole documents through `read_artboard`. Tool results name the artboard file's absolute `path` (`list_artboards` names the folder once), the skill says "search, don't read whole; if the request quotes the text, edit at once", and `edit_artboard` no longer needs a `baseHash`. Every write still goes through the tools. Measured against 0.5.2: 4 clear wins (Claude and Grok on the 90 KB catalog and on comment fixes), no losses.

## Flow

```mermaid
flowchart LR
  A[Agent] -->|list_artboards / get_comment| M[MCP]
  M -->|path or artboardsDir| A
  A -->|own Grep / rg, a few lines of context| F[".vibeboard/pages/&lt;page&gt;/artboards/&lt;id&gt;.html"]
  A -->|edit_artboard edits, no baseHash| M
  M -->|hash of bytes read, re-checked under the lock| F
```

## Key loop

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP
  participant D as Disk
  A->>M: list_artboards()
  M-->>A: artboards, artboardsDir
  A->>D: search <artboardsDir>/<id>.html for the text (own tool)
  A->>M: edit_artboard { artboardId, edits }
  M->>D: read bytes, hash them, apply edits
  M->>D: write under the lock if the hash still matches
  alt someone wrote meanwhile
    M-->>A: conflict (nothing written)
  else
    M-->>A: generation, hash, changed, path
  end
```

## What you will see

- In agent transcripts: a `Grep` / `rg` on the artboard file, then one `edit_artboard`; no `read_artboard` on the common path, and no re-read after `changed: true`.
- Results of `set_artboard`, `update_artboard`, `edit_artboard`, `read_artboard`, `create_page` and `get_comment` carry `path`; `list_artboards` carries `artboardsDir`.
- The panel looks and behaves the same; Edit mode still requires a hash.

## Decisions locked

- Native reads of artboard HTML only; comments, canvas, meta and handoff stay tool-only; no native writes.
- `baseHash` optional on MCP `edit_artboard` only; without it the server hashes what it read and re-checks under the lock, so an outside write is a `conflict`, never lost.
- `update_artboard` still needs a base, and never from the agent's own read (a native read can be cut).
- The conflict message: "Read it again (read_artboard; for edit_artboard also the file at path)".
- `list_artboards` gives one `artboardsDir`, not a path per entry (cheaper; follow-up after the first rerun).
- The bench keeps one `baseline` arm and gains `nativeResultChars`.

## Out of scope

File-path writes, native reads of non-HTML files, `get_comment` returning the target's source (14d), changing `read_artboard` paging or its cap, Grok's extra verification searches.

## Glossary

| Term | Why it exists |
| --- | --- |
| Native read | The agent's own Read / Grep / `rg` on the file, instead of an MCP tool |
| `baseHash` | Hash of the version the agent edited from; a mismatch means someone changed it |
| Fresh input | Input tokens the model had to process uncached: the cost the benchmark judges |
| Essentials | The first part of the skill, short enough that clients that cut long instructions keep it |

## Your actions

- Open findings F-480 to F-482 (P2, fixed, re-review declined) stay in the ledger for a later `/audit`.
- Grok's extra searches on `changelog` remain; worth a look with 14e.

## Done means

Verify green, all six steps checked, audit fixes in, and `blueprint/reference/0.5.3/benchmark.md` § 14b rerun and § 14b follow-up recorded.
