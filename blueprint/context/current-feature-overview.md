# 14e Slimmer surface - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/14e-slimmer-surface.md`. This file is the steering summary, not the build spec.

## Goal

Fewer tools and smaller results for every agent session. `list_artboards` becomes the one listing call (one frame list plus the pages), `export_artboard` reuses a fresh handoff, and `list_pages`, `handoff_status` and `viewport` go. The write tools stay as they are.

Gate passed (Bombic, 2026-12-10): Grok called `list_pages` beside `list_artboards` in 7 of 22 runs in the 14d2b + 14d2c rerun.

## What you will see

| Before | After |
| --- | --- |
| 17 tools | 15 tools |
| `list_artboards`: `artboards` + `frames` (each frame twice) | `frames` only, each entry with layout and file facts, plus `openPageId` and `pages` |
| `list_pages()` to find page ids | `list_artboards()` already has them |
| `handoff_status()` then `export_artboard()` | `export_artboard()` alone: returns the last export (`reused: true`) when nothing changed |
| `viewport` arg and result field | gone (disk meta keeps it) |

## Scope at a glance

- **In:** the four surface changes, the skill, prompts and `IMPLEMENT.md` text, error messages that named `list_pages`, docs and system map, the free static bench report.
- **Out:** merging the write tools, the panel's Export Handoff button (still always writes), disk schemas, layout-aware staleness, 14f.

## Data flow (14e)

```mermaid
sequenceDiagram
    participant A as Agent
    participant S as MCP server (dist/mcp.js)
    participant D as .vibeboard/ on disk
    A->>S: list_artboards({ pageId? })
    S->>D: read project.json, manifest, canvas.json, frame-heights.json, artboards/*.html + meta
    S-->>A: frames (one list), artboardsDir, openPageId, pages, page
    Note over A: page checked with list_artboards' page / pages before any write
    A->>S: export_artboard({ pageId })
    S->>D: scan artboards, canvas.json, tokens.json, manifest lastExport, read handoff/<exportId>/ files
    alt lastExport with frames, id shape ok, not stale, leaf holds byte for byte what a new export would write (14e, F-485)
        S-->>A: last export, reused: true (nothing written)
    else stale, never exported, legacy lastExport, bad id, or leaf gone
        S->>D: write handoff/<newId>/, refresh meta, manifest lastExport (under lock)
        S-->>A: new export, reused: false
    end
```

## Locked decisions

- Remove `list_pages` and `handoff_status`; no aliases for old agents (the skill's stale-server line covers old servers).
- Reuse needs the handoff folder to hold, byte for byte, every file a new export would write now, so a layout, `tokens.json` or page-title change writes a new export (audit F-485); the `ponytail:` names only the lock-free race.
- A legacy export (no `frames`), a malformed export id or a missing or symlinked handoff folder always writes a new export.
- Handoff checks the page with `list_artboards` first, then exports once with `pageId`; `IMPLEMENT.md` names its own `pageId`.
- The skill names neither removed tool, so its tool-name guards stay as they are.
- Page `updatedAt` leaves the Agent surface.
- Disk `listPages` stays for the host and sidebar.
- Paid 34-run benchmark ran with Bombic's yes (see Done means).

## Done means

- `pnpm verify` green (1,558 tests); audit F-485..F-491 closed.
- 15 tools; `tools/list` 17,527 characters (−911 against `418d716`).
- Paid run (2026-12-10): 34 of 34 runs passed. Median input against the previous run: Claude `fix-comment` 74k → 62k, `catalog` 56k → 47k, Opus `breakpoint` 109k → 95k; Grok mostly flat, `breakpoint` 212k → 364k (3 runs, to re-check). Grok made no `list_pages` call. Details: `benchmark.md` § 14e.
