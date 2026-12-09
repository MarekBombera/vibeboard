# 14c Frame copies - Overview for review

Source of truth: `blueprint/history/features/14c-frame-copies.md`. This file is the steering summary, not the build spec.

## TL;DR

An agent now makes a breakpoint, a new version or a copy on another page by copying an existing frame on disk, with optional find/replace edits, instead of writing the whole HTML again. No new tool: `set_artboard` gained `from`. Measured against 0.5.2, output tokens fell 84% (Claude breakpoint), 90% (Claude new version), 70% (Grok breakpoint) and 26% (Grok new version).

## Key loop

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP
  participant D as Disk
  participant H as Host
  A->>M: set_artboard {artboardId, from, fromPageId?, edits?, width, after, title}
  M->>M: html or from, edits / fromPageId only with from (else INVALID_ARGS)
  M->>D: resolve target page (a copy never creates a project)
  M->>D: resolve fromPageId page when it differs (outside any lock)
  M->>D: read the source exactly (owned dirs, file, exact-case name), apply edits
  alt source missing, wrong case, or an edit misses or repeats
    M-->>A: ARTBOARD_NOT_FOUND / FIND_NOT_FOUND / FIND_AMBIGUOUS, nothing written
  end
  M->>D: createArtboard (new id, generation 1), then placeNewFrame
  M-->>A: same result as any set_artboard (frame or placementError, page)
  D-->>H: watcher shows the new frame (shipped path)
```

## What you will see

- "Make a 390 px mobile version of Landing": a new frame right of Landing, same design, phone width, in one short call.
- "Make a dark version": the same call with `edits` swapping colours; the original is untouched.
- A copy onto another page: `fromPageId` names the source, `pageId` the target; the panel stays where it is.
- A typo in an edit or a missing source: an error, and nothing appears.

## Architecture decisions

- **`set_artboard({ from })`, not a `duplicate_frame` tool:** same placement, result and panel behaviour; no extra tool for agents to learn, which suits 14e's slimmer surface.
- **One checked read:** the copy reads its source through `readExactArtboardHtml`, the same read `edit_artboard` and the panel's Edit mode use (extracted from `rewriteArtboard`).
- **One edit mapping:** `applyArtboardEdits` serves both `edit_artboard` and copy `edits`; find errors no longer name a tool.
- **All or nothing** up to the write; after it, a placement failure still returns `placementError`.

## Decisions locked

- Only the HTML is copied: title, width, group, comments and generation come from the call or defaults.
- `move_frame_to_page` not built: a move is a copy plus `delete_artboard` (Bombic, 2026-12-09).
- "A frame is a view of one document" not built (canvas schema bump, comments, Edit mode, export); revisit in 0.6.
- Skill Essentials stay within the 3,520-unit cut budget: some wording was tightened to fit the copy line.

## Out of scope

Batch copy, file-path writes, a posted-HTML cap, any panel, chrome, CSP or export change, 14b's absolute result paths.

## Glossary

| Term | Why it exists |
| --- | --- |
| Frame / artboard | One standalone HTML design on the canvas; a copy is a new one |
| `from` | The id of the frame to copy, instead of sending its HTML |
| `edits` | Exact find/replace pairs applied to the copy before it is written |
| Essentials | The first part of the agent guide, kept even when a client cuts the rest |

## Your actions

- Optional: try it in Cursor (F5) with an agent, see Done means.
- F-468 to F-470 (P2) are `fixed` without a re-review audit, by your call; F-479 stays an unverified lead.

## Done means

Ask your agent in Vibeboard for "a 390 px mobile version of this frame": it calls `set_artboard` with `from`, a new frame appears right of the original, and the original is unchanged. The 14c rerun in `blueprint/reference/0.5.3/benchmark.md` holds the numbers.
