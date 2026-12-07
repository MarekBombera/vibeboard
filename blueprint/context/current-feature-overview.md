# Paged reads (13d) - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13d-paged-reads.md`. This file is the steering summary, not the build spec.

## TL;DR

An agent can read any design frame, however big, without its tool result overflowing, and it never works from a silently cut copy. `read_artboard` reads in slices (`offset`, `limit`, `nextOffset`); reading a frame over 22,528 characters without `limit` returns no HTML at all, just its size, hash and how to read it in slices. `list_artboards` shows every frame's `size` and `hash` up front.

## Key loop

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP server
  participant D as .vibeboard/pages/<pageId>/artboards
  A->>M: list_artboards({ pageId? })
  M->>D: read every frame's HTML
  M-->>A: artboards[]: size, hash (13d), title, generation…
  A->>M: read_artboard({ artboardId }) no limit
  alt size <= 22,528
    M-->>A: whole html, nextOffset null, hash
  else size > 22,528 (fail closed)
    M-->>A: no html: tooLarge, size, hash, next step
  end
  loop until nextOffset is null
    A->>M: read_artboard({ artboardId, pageId, offset, limit })
    M-->>A: html slice (never splits an emoji), nextOffset, hash
    A->>A: hash changed? start again at offset 0
  end
```

Reads take no lock and write nothing; a read with `pageId` of a page that is not open never moves the panel (13c).

## What you will see

- Nothing in the panel changes.
- An agent asked about a big frame reads it in slices instead of failing or truncating. To change one, it still joins the slices and sends the whole document with `baseHash` (patch edits arrive in 13e); if it can't send the whole document, the skill tells it to stop and say so.

## Decisions locked

- Sizes and offsets count UTF-16 units (JavaScript string length).
- The oversized whole read is a success with no `html` key, not an error: it still reports size, generation and hash.
- `offset` needs `limit` (even `offset: 0`); an `offset` past the end or inside an emoji is refused with "the artboard may have changed: read again from offset 0".
- A slice ends after the last line break in its second half when there is one; `limit: 1` on an emoji returns both halves.
- `read_artboard` and `list_artboards` return the same lowercase SHA-256 hash; agents detect change by hash, not generation.
- **Read cap 22,528** (accepted by Bombic 2026-12-07): Claude Code 2.1.337 spilled every 200,000-character probe to a file; it always inlines results up to 50,000 characters, so the plain-HTML probe gives C = 47,815 units and `floor((C − 2,048) / 2 / 1,024) × 1,024` = 22,528. Known ceilings (`ponytail:`): a very long frame title or a C0 control character eats into the margin.

## Out of scope

- `edit_artboard` patch edits (13e), placement and layout (13f), any panel, chrome, message or `update_artboard` change.
- Measuring Codex, Gemini CLI and Copilot CLI (not installed in the build environment).

## Glossary

| Term | Why it exists |
| ---- | ------------- |
| Slice | One piece of a frame's HTML, so a big frame fits in an agent's tool result |
| `MAX_READ_UNITS` | The largest slice; set so the result always stays inline in Claude Code |
| Fail closed | Over the cap without `limit`, the agent gets no HTML at all rather than a cut copy |
| Surrogate pair | The two halves of an emoji in JavaScript strings; a slice never splits them |

## Your actions

- At the next batched F5 in Cursor: measure Cursor's tool-result cap with the 13d probe; if it is lower, the cap is lowered in a `/fix`.
- Optional live check: ask an agent to quote the footer of a frame three times the cap; it should page and answer correctly.

## Done means

All five steps built; `pnpm verify` green; dual audit (Breaker and Literalist) found no P0 or P1; F-388 to F-397 closed or invalid; skill, guards, rules and docs state the cap and the slice args.
