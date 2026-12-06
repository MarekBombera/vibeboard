# Feature 13c: Page id on tools - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13c-page-id-on-tools.md`. This file is the steering summary, not the build spec.

## TL;DR

An Agent can work on any page without moving your panel. The artboard tools and `list_comments`
take an optional `pageId`; leaving it out works exactly as today (the open page). Comment tools
find the comment's own page and say which it is. `create_page({ title, open: false })` makes a
page without switching to it. Shipped on local main 2026-12-07 on top of 13a; the F5 and the
13c-D4 live check are pending (batched F5 on main, live check after landing).

## What you will see

- The panel stays where you are while the Agent writes to another page, and nothing opens if the
  panel is closed. Switch to that page and the work is there. Your undo on the page you are on is
  untouched.
- An Agent asked about a comment on another page works on it there, instead of asking to switch
  pages, and edits that page's frame.
- A hand-off for another page exports that page, not the one you have open.
- If an old Vibeboard server is still running after an update, the Agent asks you to restart it
  instead of quietly writing to the page you have open.

## In / out at a glance

- **In:** `pageId` on 9 tools; comment tools follow the comment; `create_page({ open })`; no
  panel open or switch for another page's write; a restart hint for `pageId`, `offset`, `limit`;
  skill, `handoff` prompt, tool descriptions, README, CHANGELOG; rules 02 and 05, system map,
  overview and architecture diagram.
- **Out:** 13b's chip, dots and badge; 13d paged reads; 13e `edit_artboard`; 13f placement; 13a's
  instruction work; any panel, chrome or host change.

## Data flow

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP process
  participant D as .vibeboard/
  participant H as Extension host
  participant C as Panel chrome (shows page-1)
  A->>M: set_artboard({ artboardId, html, pageId: "page-2" })
  M->>M: parseToolArgs (malformed pageId is INVALID_ARGS, no disk)
  M->>D: resolveRequestedPage (page-2 listed with a folder, else PAGE_NOT_FOUND)
  M->>D: read project.json once (page title, is page-2 the open page)
  M->>D: write pages/page-2 artboard + meta + manifest (no .ensure-panel, openPageId unchanged)
  M-->>A: { artboardId, generation, panelEnsured: false, page: { id: "page-2", title } }
  D-->>H: fs event (watcher, 200ms)
  H->>D: refreshPanel reads the open page-1
  H->>C: canvas:updated { pageId: "page-1" } (same page, undo history kept)
  A->>M: get_comment({ id }) for a comment on page-2
  M->>D: open page comments.json misses, findCommentPage finds page-2
  M->>D: read page-2 comment and its artboard (stale flags)
  M-->>A: { ...comment, page: { id: "page-2", title } }
  A->>M: update_artboard({ artboardId, html, baseGeneration, pageId: "page-2" })
  M->>D: under .lock write page-2 html + meta (no .ensure-panel)
  A->>M: resolve_comment({ id, note })
  M->>D: under .lock write pages/page-2/comments.json
  A->>M: create_page({ title, open: false })
  M->>D: claim page-n, default artboard, under .lock append (openPageId unchanged), no .ensure-panel
  M-->>A: { page, artboardId, generation, hash }
```

Writes without `pageId`, or with the open page's id, are unchanged: `set_artboard` still writes
`.ensure-panel` and the watcher opens the panel. Every MCP write fires the watcher as above; the
panel only re-reads the page it shows.

## Decisions locked (Bombic, 2026-12-06, all as recommended)

- **D14:** another page's write never opens or moves the panel, even when no panel is open.
- **D19:** `create_page({ open })`, default `true`.
- **13c-D1:** malformed `pageId` is `INVALID_ARGS`, unknown is `PAGE_NOT_FOUND`, as `open_page`
  does (overrides the plan's "one code").
- **13c-D2:** comment tools take no `pageId`, act on the comment's page and name it.
- **13c-D3:** the restart hint on an unknown `pageId` / `offset` / `limit`, and the skill line
  scoped to tools that list `pageId`.
- **13c-D4:** one recorded live check (Claude Code, Codex, 3 of 3) for a `pageId` write; the
  old-server case stays test-only. Pending: live check after landing.

## Your actions

- F5 (pending — batched F5 on main): open the panel on page 1, ask the Agent to put a frame on
  page 2 with `pageId`: the panel stays on page 1; open page 2 from the Pages menu and the frame
  is there; undo on page 1 still works.
- 13c-D4 live check (pending — live check after landing): Claude Code and Codex, 3 fresh sessions
  each, "put a second version of that frame on page 2, I'm staying on page 1"; pass when every
  call carries `pageId: "page-2"` and the panel never moves.

## Done means

`pnpm verify` green (94 test files, 1193 tests passed); audit F-281 to F-288 closed or invalid;
the two manual checks above pass or become a `/fix`.
