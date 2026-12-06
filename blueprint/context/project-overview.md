# vibeboard - Project Overview

<!-- blueprint:source-hash 4cab6f8825eac3bcc35ba18f389e05565bee5d39c4645c6d91eb8a2627b81d70 -->

> Agent-driven live HTML artboards inside Cursor and VS Code, driven by any MCP-capable agent: WebviewPanel chrome, sandboxed blob iframes, local MCP, disk SoT under `.vibeboard/`. The extension never calls models.

This overview is a map, kept under about 8 KB. Contracts live in their owners; read the one you need:

- `blueprint/context/system-map.md` - processes, messages, disk flows, open-page resolver, locking, export
- `skills/vibeboard/SKILL.md` - every MCP tool, argument, limit and Agent-visible error code
- zod schemas in `src/disk/` (`parse.ts`, `canvasLayout.ts`, `commentsFile.ts`) - exact field rules of every `.vibeboard/` file
- `blueprint/history/build-plan-shipped.md` and `history/features/<id>-*.md` - what each shipped step did and why
- `blueprint/reference/` - release plans and decisions (0.3 comments, 0.5 pages D1-D13, 9i inspector, 11g zod, 0.5.2 D1-D26)
- `.claude/rules/` (00, 02-09), skill `vibeboard-build`; Notion hub: https://app.notion.com/p/3d5500344e0881019a9fd659ccb7ffb4

## Problem

Cursor has no Claude Design-style live canvas. Design talk stays in chat; the human cannot watch HTML pixels change while the Agent iterates, then hand off implementable markup into a repo. vibeboard is that loop: prompt, live artboard, export, implement.

## Users

- **People using Cursor or VS Code** who want a live HTML artboard the Agent can iterate, then export into a real repo.
- **The user's agent** (Cursor Agent, Copilot, Claude Code, Codex, any MCP-capable agent) creating, iterating and placing frames via MCP, or `.vibeboard/**` files if MCP is denied.
- **A second Agent session** implementing from handoff (`IMPLEMENT.md` + HTML/CSS/JS), not screenshots.

No accounts; not multi-tenant.

## Features

Build-plan order. Headline: live Agent -> artboard -> export -> implement.

**Shipped:** 1-5 v1 (panel, disk-to-pixels, MCP loop with `baseGeneration` conflicts, export + `handoff_status`, MIT); 6 0.2 multi-frame canvas; 7 0.2.1 Vite+ tooling and Verify CI; 8 0.3 Svelte chrome, frame drag/resize, comments for the Agent; 9 0.4 Edit-lite (text and inline styles saved straight to disk, undo/redo); 10 0.5 pages; 11 quality pass (smaller interfaces, zod at every trust boundary, Archify diagram gate); 12a MCP prompts; 12b sidebar; 12c Open VSX publishing; 12d one-click agent connect (Claude Code and Codex Connect/Reconnect from the sidebar, stable server copy at `~/.vibeboard/server/dist/mcp.cjs`).

**Now: 12. 0.5.1 Front door** (Notion proposal v5, D13, D14: https://app.notion.com/p/427500344e08819cb6c8d57c00068af9) - Vibeboard is easy to find, open and connect, and an agent knows when to use it. 12d may slip to 0.5.2.

- 12e. **More agents** - 12d's one-click Connect / Reconnect for Gemini CLI, Copilot CLI, Qwen Code, OpenCode and Grok Build TUI (each has a non-interactive `mcp add`); still typed, never run, no config writes; confirm MCP registration in Grok Build desktop (Cursor renamed 2026-11-30).
- 12f. **Sidebar design** - restyle the 12b sidebar with Overlay Studio's as the reference (logo header, version badge, agent connect card, footer links with icons); native views or a webview view decided at spec (a webview brings back a CSP and messages); D14 still holds.

Out of scope (0.5.1): agent screenshot tool (FD5, parked); any canvas, frame preview or chat in the sidebar (D14); 0.6.

**Next: 13. 0.5.2 Quality of life** (13a-13q; plan, Essentials budget and proposed decisions: `blueprint/reference/0.5.2-quality-of-life-plan.md`) - live-test fixes before the first publish. Agents: an agent told to use Vibeboard always does, no focus stealing with a chip that shows new work, `pageId` on tools, fail-closed paged reads, `edit_artboard` patch edits, tool-side placement with layout rules, the user's click sets the target. Panel: one keyboard model (key table, focus zones, Escape ladder, Go to), stale recovery, inspector copy and paste, middle-mouse pan, readable frame titles, one vocabulary, closable and resizable side panels, frame rename and delete. Edit: delete and reorder elements. Onboarding: keyboard audit, first-run empty state and walkthrough, credited design skills. Later: file-path writes and frame copy operations (0.6), screenshot tool (0.7 or later).

**Non-goals:** in-panel chat; `vscode.lm` model / chat / tool APIs (its MCP server registration is allowed) or model keys; Next.js / TanStack Start / SvelteKit / Chrome extension; CustomTextEditor; OS auxiliary window; gallery UI; MCP writing production app source.

## Data model

No database. Gitignored workspace folder `.vibeboard/`; one page is open at a time and every MCP tool and the panel act on it.

```txt
.vibeboard/
  project.json              # { version: 1, openPageId, pages: [{ id: "page-<n>", title }] }, 1-100 pages, ids never reused
  pages/<pageId>/
    manifest.json           # activeArtboardId, workspaceFolder, updatedAt, lastExport { exportId, frames: [{ artboardId, artboardHash }] }
    canvas.json             # { version: 1, frames: [{ id, label, x, y, width, group? }] }
    comments.json           # { version: 1, comments }, at most 500, UUID ids
    artboards/<id>.html     # full HTML document (the pixels) + optional <id>.meta.json { generation, hash, ... }
  artboards                 # tombstone FILE so a stale pre-pages server fails; never a directory, never delete
  deleted/<pageId>-<stamp>/ # deleted pages
  handoff/<exportId>/       # IMPLEMENT.md, canvas.html, <group>/<frame-id>/index.html, tokens.json
  tokens.json  assets/  .lock  .ensure-panel
```

Invariants (flows in `system-map.md`):

- **Frames:** one artboard file = one frame at a fixed width (default 1280, 120-3840), full content height (never stored), its own sandboxed iframe; a frame missing from `canvas.json` is placed right of the last with a 24px gap.
- **Open page:** `resolveOpenPage` runs once per call; it migrates an old root layout into `pages/page-1` once, rebuilds a lost `project.json`, and creates nothing on a read. Existing tools take no `pageId`; success results carry `page`.
- **Writes:** one cross-process lock `.vibeboard/.lock`. `update_artboard` needs `baseGeneration` (or `baseHash`); a mismatch is a conflict. The panel's Edit mode is a second writer through the same compare-and-write; undo lives in host memory per page and frame.
- **Pristine:** disk and every exported `index.html` stay byte-equal to what the Agent or Edit mode wrote; canvas code (`data-cd-*`, runtime, source tags) exists only in the frame copy, asserted at export.
- **Handoff:** exports the open page; stale when a frame changed, was added or removed since that page's export; old handoffs are never deleted.

## Tech stack

- **Host** - TypeScript Cursor/VS Code extension, `pnpm`, `vp pack` -> `dist/extension.js`, `dist/mcp.js`. MCP registers on activate: `vscode.cursor.mcp.registerServer` in Cursor, else `vscode.lm.registerMcpServerDefinitionProvider`, never both; other agents add the stdio server by hand.
- **Chrome** - Svelte 5 + Vite under `src/webview/`; host shell `src/panel/artboardChromeHtml.ts`; theme tokens `--cd-*` in `src/webview/ui/theme.css`, the only file reading `var(--vscode-*)`.
- **Frames** - blob iframes, `sandbox="allow-scripts"`, CSP nonce, inline-only frame CSP; the parent never `eval`s artboard HTML.
- **MCP** - `@modelcontextprotocol/server` v2 (not `@modelcontextprotocol/sdk`, whatever Notion says); server `vibeboard`, 14 tools, `design` and `handoff` prompts; the skill body is sent as `instructions`. Workspace from MCP roots, else `VIBEBOARD_WORKSPACE_ROOT(S)`, else the folder the server was started in (never home or a filesystem root).
- **Tooling** - Vite+ (`vp check`, `vp test`, `vp pack`), `svelte-check`; `pnpm verify` locally and in GitHub CI; `pnpm test:browser` and gallery local only; F5 for Cursor-only checks.

## Monetization

Not in v1. MIT open-source core; paid kits only if traction.

## UI/UX

Chat stays in the agent. Artboard HTML is user/Agent content, not chrome-themed.

- **Sidebar** (Activity Bar) - native tree and welcome content: Open Vibeboard, agent connection, pages, links. No webview.
- **Panel** - stage with labeled frames and group headings, error tile per broken frame, no frame list. Pinch / ctrl+wheel zooms at the cursor, wheel and empty-stage drag pan; frames are dragged by label and resized by the right handle.
- **Toolbar** - page button and Pages menu, active artboard and generation, handoff-stale badge, Interact (default) / Edit / Comment, zoom presets, fit-all, Comments panel; an MCP-unavailable banner still renders disk.
- **Modes** - Comment (`C`): pins, comments panel, Copy prompt. Edit: inspector with sections by selection, Reset, Add border, Undo, Redo.
- **Pages** - a switch (or the Agent's `open_page` / `create_page`) remounts the stage and fits all; nothing carries over between pages.
- **Commands** - Open Artboard, Reveal Design Folder, Export Handoff. Keyboard-only and both editor themes.

## Deployment

VS Code/Cursor extension, not a web host. No start command, health path, database or model keys.

- Develop: `pnpm compile` or `pnpm watch`, then **F5**.
- Package: `pnpm vsix`; the same `.vsix` goes to Open VSX (`bombic`), every publish needs a separate yes.
- After an update Cursor keeps the old MCP process until a full quit and reopen (F-135).
