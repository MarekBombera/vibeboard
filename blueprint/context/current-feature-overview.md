# 13e Patch edits - Overview for review

Source of truth: `blueprint/history/features/13e-patch-edits.md`. This file is the steering summary, not the build spec.

## TL;DR

A small change to an artboard of any size is now one small call. The new MCP tool `edit_artboard({ artboardId, baseHash, edits: [{ find, replace }], pageId })` (the 17th tool) applies exact find-and-replace edits in order, all or nothing, and writes once. The agent sends only the text it changes, never the whole 150 KB document, and gets back `generation`, `hash` and `changed`, never the HTML. The skill and the copied comment prompts lead with it.

## Flow

1. The agent reads the exact text (`read_artboard`, in slices for a big frame) and keeps its `hash`.
2. It calls `edit_artboard` with that `hash` as `baseHash` and 1 to 50 `{ find, replace }` pairs.
3. The server checks the hash first (stale → `conflict`), then applies each edit to the result of the ones before it. Any `find` missing or repeated → nothing written.
4. One write, one frame reload, however many edits.

## System map

```mermaid
flowchart LR
  Agent -->|edit_artboard| Tool["artboardTools.ts<br/>runOnPage"]
  Panel["Panel Edit mode<br/>artboard:edit"] --> EA[editArtboard]
  Tool --> PA[patchArtboard]
  PA -->|splice| Rule["applyFindReplaceEdits<br/>patchEdits.ts (pure)"]
  PA --> Shell["rewriteArtboard<br/>one compare-and-write"]
  EA --> Shell
  Shell -->|"updateArtboard({ baseHash })<br/>under withWorkspaceLock"| Disk[".vibeboard/pages/&lt;id&gt;/artboards/"]
  Disk -->|watcher| Host --> Chrome["frame reloads once"]
```

## Key loop

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP
  participant D as Disk
  A->>M: edit_artboard {artboardId, baseHash, edits, pageId?}
  alt bad args (empty find, over 50 edits, lone surrogate, bad hash)
    M-->>A: INVALID_ARGS (nothing read)
  else args ok
    M->>D: read html, exact-case name (no lock)
    alt missing artboard
      M-->>A: ARTBOARD_NOT_FOUND
    else hash differs from baseHash
      M-->>A: conflict (nothing written)
    else a find is missing or occurs twice
      M-->>A: FIND_NOT_FOUND or FIND_AMBIGUOUS + artboardId (nothing written)
    else same bytes after the edits
      M-->>A: generation, hash, changed false (no write)
    else changed
      M->>D: updateArtboard under withWorkspaceLock (re-checks hash)
      alt lock held past 2 s
        M-->>A: WORKSPACE_BUSY (nothing written)
      else
        M-->>A: generation + 1, hash, changed true, page
      end
    end
  end
```

## What you will see

- Agents change one colour or one line with `edit_artboard` instead of re-sending the whole document.
- The frame reloads once per call.
- Copy prompt and Copy all open prompts start with: "This is a comment from Vibeboard, the design canvas in my editor. Use the `vibeboard` MCP tools; if you do not have them, stop and tell me Vibeboard is not connected." and end by telling the agent to use `edit_artboard`, then `resolve_comment`.
- README: 17 tools, a new table row; `docs/limits.md` gains an Edits line.

## Data flow

Agent → MCP `edit_artboard` → `patchArtboard` → shared `rewriteArtboard` (read, hash compare, splice) → `updateArtboard` writes HTML + meta under the lock → watcher → host `canvas:updated` → frame reloads. The panel's Edit mode now runs through the same shell, with its own 1.5M-character refusal checked after the hash compare.

## Decisions locked

- **A.** `baseHash` only (no `baseGeneration`): generation can repeat after hand edits; every tool already returns `hash`.
- **B.** No posted-HTML cap on `edit_artboard` (as `update_artboard`). `docs/limits.md` notes that repeated edits can grow a frame past 1.5M characters, where Edit mode shows a tile.
- **C.** New Agent-visible codes `FIND_NOT_FOUND`, `FIND_AMBIGUOUS` (index and offsets in the message, never HTML or `find` text).
- **D.** At most 50 edits; `find` 1 and `replace` 0 up to 22,528 UTF-16 units each; a lone surrogate is refused; exact match, whitespace and line endings count; `replace` is literal (`$&` has no meaning).
- **E.** No frame label in the result.
- **Order.** The hash is checked before any edit, so a stale base always says `conflict`, never a find error. `ConflictError`'s Agent text is now tool-neutral.

## Out of scope

Regex, fuzzy or whitespace-insensitive matching, replace-all, line-number edits; any change to `update_artboard` or `read_artboard`; panel, chrome, webview or CSP; frame placement (13f).

## Glossary

| Term | Why it exists |
| --- | --- |
| `baseHash` | The hash the agent last read; a mismatch means someone else changed the frame, so nothing is written. |
| Compare-and-write | Read, check the hash, write under the lock: no edit can silently overwrite another. |
| `find` / `replace` | Exact text that must occur once, and its literal replacement. |
| Splice by offset | The text is cut at the match position, so `$&`-style patterns land as written. |
| D20 | The plan decision that copied comment prompts name Vibeboard and `edit_artboard`. |

## Your actions

- Cursor F5 (batched): ten `edit_artboard` calls in a row on a scrolled frame; note any white flash or lost inner scroll (a finding against the shared reload path, not fixed here).

## Done means

One CSS value changes in a 150,000-unit artboard with one call and the right generation and hash; a stale base is `conflict`; an ambiguous `find` writes nothing; a replacement containing `$&` lands literally; `tools/list` holds 17 tools; `pnpm verify` green. Audit findings 13e/F-388 to F-396 all closed.
