# 14d2b Comment fix resolves on edit - Overview for review

Source of truth: `blueprint/history/features/14d2b-comment-fix-resolves-on-edit.md`. This file is the steering summary, not the build spec.

## TL;DR

Shipped 2026-12-10. `edit_artboard` takes an optional `resolve: { commentId, note }`: every comment check runs before the edit writes, and the comment is resolved right after it. The Copy for Agent fix is now `get_comment`, then `edit_artboard`: 2 Vibeboard calls, not 3 (static report: 1,118 result characters, was 1,768). The paid agent rerun was not run.

## Goal

Fixing a comment costs the agent one call fewer. `edit_artboard` takes an optional `resolve: { commentId, note }` and resolves the comment right after its edit writes. The fix becomes `get_comment` then `edit_artboard`: two calls, not three.

## What you will see

- In the panel: the edit lands and the comment moves to Resolved with the agent's note, as today, but from one agent call.
- Copy for Agent prompts tell the agent to pass `resolve` on the edit instead of calling `resolve_comment`.
- `resolve_comment` still exists: for a fix on another frame, a comment an edit already fixed, an older server, or when the edit reports it could not resolve.

## Scope at a glance

| In | Out |
|----|-----|
| `edit_artboard` `resolve` arg | `list_comments` (unchanged) |
| Checks before any write | Panel Edit mode |
| Copy for Agent prompts | Resolving several comments at once |
| Skill, README, CHANGELOG | 14d2c guide and description trims |
| Bench ideal paths, free static report | Paid rerun without a separate yes |

## Data flow (14d2b)

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP server
  participant D as Disk (.vibeboard/pages/id)
  participant H as Extension host
  participant C as Panel chrome
  A->>M: get_comment {id} (shipped, unchanged)
  M-->>A: comment, source, page, path
  A->>M: edit_artboard {artboardId, pageId, edits, resolve: {commentId, note}} (14d2b)
  M->>D: lock-free read comments.json: note valid, comment open, thread not full, on this frame
  alt comment not on this page
    M->>D: findCommentPage: lock-free read of the other pages' comments.json
    M-->>A: isError INVALID_ARGS "pass pageId <page>" (or COMMENT_NOT_FOUND), nothing written
  else another check fails
    M-->>A: isError (COMMENT_RESOLVED, INVALID_ARGS, ...), nothing written
  else checks pass
    M->>D: patchArtboard: withWorkspaceLock, write artboards/id.html + meta (shipped)
    alt edits changed nothing
      M-->>A: success + resolveError NOTHING_CHANGED (comment stays open)
    else written
      M->>D: resolveComment: withWorkspaceLock, re-read comments.json, resolved + agent reply, write (shipped)
      alt resolve fails (user resolved or deleted it meanwhile, thread full, busy, disk)
        M-->>A: success + resolveError {code, message + what to do; never "retry the edit"}
      else ok
        M-->>A: success + resolved: true
      end
    end
  end
  D-->>H: watcher: artboard html changed, then comments.json changed (shipped)
  H->>C: canvas:updated, then comments:updated (shipped)
```

## Locked decisions

- The comment must be on the frame being edited, on the edit's page; otherwise use `resolve_comment`.
- Checks run before the write; a failed check writes nothing.
- Edit first, resolve second (two lock holds): a crash between leaves the comment open, never resolved without its fix.
- No write (`changed: false`) means no resolve: `resolveError` `NOTHING_CHANGED`.
- A resolve failure after the write is reported in `resolveError`, not as a tool error, with a next step per code (nothing to do, tell the user, or call `resolve_comment`).
- A comment on another page gets a message naming that page's id.
- Copy all open prompts keep a `resolve_comment` fallback for a comment an earlier edit already fixed.
- Benchmark stays version 3; the prompt change is part of this candidate. Paid rerun only on a separate yes.

## Glossary

| Term | Why it exists |
|------|---------------|
| `resolveError` | The edit call succeeded but the comment was not resolved; says what to do next without repeating the edit. |
| `NOTHING_CHANGED` | The edits left the frame as it was: nothing written, comment stays open. |
| Static report | Free benchmark mode: measures the fixed prefix and the shortest tool paths, no agent. |

## Your actions

- Optional: approve the 17-run paid benchmark rerun (benchmark.md § Run recipes) to measure real agents on the new path.
- Run `/overview` so `project-overview.md` mentions `resolve`.
- Update the Notion 0.5.3 version page (done at `/complete`).

## Done means

- Open a design with a comment, Copy for Agent, paste into an agent: two Vibeboard calls (`get_comment`, `edit_artboard`) and the comment under Resolved with the agent's note.
- `pnpm verify` green (1,553 tests); audit findings F-485 to F-488 closed.
