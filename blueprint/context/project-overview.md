# vibeboard - Project Overview

<!-- blueprint:source-hash a09b32a821b57d6813ef988262a20cd3610138caae0f402c9fdab4a216ddeba1 -->

> Agent-driven live HTML artboards inside Cursor and VS Code, driven by any MCP-capable agent: WebviewPanel chrome, sandboxed blob iframes, local MCP, disk SoT under `.vibeboard/`. The extension never calls models.

This overview is a map, kept under about 8 KB. Contracts live in their owners; read the one you need:

- `blueprint/context/system-map.md` - processes, messages, disk flows, open-page resolver, locking, export
- `skills/vibeboard/SKILL.md` - every MCP tool, argument, limit and Agent-visible error code
- zod schemas in `src/disk/` (`parse.ts`, `canvasLayout.ts`, `commentsFile.ts`) - exact field rules of every `.vibeboard/` file
- `blueprint/history/build-plan-shipped.md` and `history/features/<id>-*.md` - what each shipped step did and why
- `blueprint/reference/` - release plans and decisions (0.3 comments, 0.5 pages D1-D13, 9i inspector, 11g zod)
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

**Shipped:** 1-5 v1 (panel, disk-to-pixels, MCP loop with `baseGeneration` conflicts, export + `handoff_status`, MIT); 6 0.2 multi-frame canvas; 7 0.2.1 Vite+ tooling and Verify CI; 8 0.3 Svelte chrome, frame drag/resize, comments for the Agent; 9 0.4 Edit-lite (text and inline styles saved straight to disk, undo/redo); 10 0.5 pages; 11 quality pass (smaller interfaces, zod at every trust boundary, Archify diagram gate); 12 0.5.1 front door (12a `design` / `handoff` MCP prompts; 12b and 12f Activity Bar sidebar, a webview view over the native Pages tree; 12c Open VSX publishing; 12d and 12e one-click Connect/Reconnect for Claude Code, Codex, Gemini CLI, Copilot CLI, Qwen Code, OpenCode and Grok Build CLI from a stable server copy at `~/.vibeboard/server/dist/mcp.cjs`, proven by the `agent-connect` workflow); 13 0.5.2 quality of life (agents always use Vibeboard, no focus stealing, `pageId` on tools, paged reads, `edit_artboard` patch edits, frame placement and targeting; one keyboard model with Go to; stale-artboard recovery; side panels; frame rename and delete; delete and reorder an element in Edit; first run, walkthrough and design skills; plan and D1-D26: `blueprint/reference/0.5.2-quality-of-life-plan.md`).

**Now: 14. 0.5.3 Agent efficiency** (research and dual review: `blueprint/reference/0.5.3/agent-cost-research.md` and `agent-cost-research-review.md`, read before `/feature`; Notion: https://app.notion.com/p/431500344e088109996bf856c376acb5) - agents stop paying for whole documents. 14a benchmark harness and 0.5.2 baseline (five flows, headless on Claude Code, Codex and Cursor CLI, checks on disk; local only); 14b native reads (absolute artboard path in results, agents read and search artboard HTML with their own tools, writes stay on the tools, `baseHash` optional on MCP `edit_artboard` only, paged reads stay as fallback); 14c frame copies (copy an artboard, with edits or a new width, or to another page; was proposed 0.6); 14d comments carry the target's source; 14e slimmer tool surface and 14f shared page layer, both gated on 14a's numbers. 14a first; never cut 14a or 14b.

Out of scope (0.5.3): file-path writes, a render or screenshot tool (0.7 or later), tweaks inside a frame, outline reads, design-system work (0.6), moving an element into another container and a layers panel (0.8).

**Non-goals:** in-panel chat; `vscode.lm` model / chat / tool APIs (its MCP server registration is allowed) or model keys; Next.js / TanStack Start / SvelteKit / Chrome extension; gallery UI; MCP writing production app source.

## Data model

No database. Gitignored workspace folder `.vibeboard/`; one page is open at a time and every MCP tool but the page tools and `get_guide`, and the panel, act on it.

```txt
.vibeboard/
  project.json              # { version: 1, openPageId, pages: [{ id: "page-<n>", title }] }, 1-100 pages, ids never reused
  pages/<pageId>/
    manifest.json           # activeArtboardId, activeSetBy ("user" | "agent", 13f2), workspaceFolder, updatedAt, lastExport { exportId, frames: [{ artboardId, artboardHash }] }; a user's title click rewrites it (updatedAt) only when the active frame or setter changes
    canvas.json             # { version: 1, frames: [{ id, label, x, y, width, group? }] }
    comments.json           # { version: 1, comments }, at most 500, UUID ids
    artboards/<id>.html     # full HTML document (the pixels) + optional <id>.meta.json { generation, hash, ... }
  artboards                 # tombstone FILE so a stale pre-pages server fails; never a directory, never delete
  deleted/<pageId>-<stamp>/ # deleted pages
  deleted/frame-<pageId>-<stamp>-<id>/ # deleted frames (Undo restores them)
  handoff/<exportId>/       # IMPLEMENT.md, canvas.html, <group>/<frame-id>/index.html, tokens.json
  tokens.json  assets/  .lock  .ensure-panel
```

Invariants (flows in `system-map.md`):

- **Frames:** one artboard file = one frame at a fixed width (default 1280, 120-3840), full content height (never in `canvas.json`; the panel's last measured height is a placement hint in the page's `frame-heights.json`, never a conflict base), its own sandboxed iframe; `set_artboard` places each new frame under the lock (after its source, at the end of its group's row, or in a new row 160 px below every frame; 13f1); a frame missing from `canvas.json` is placed right of the last with a 24px gap, until the next `place_frame` on its page pins it there (placing a frame never moves another).
- **Open page:** `resolveOpenPage` runs once per call; it migrates an old root layout into `pages/page-1` once, rebuilds a lost `project.json`, and creates nothing on a read. The artboard tools and `list_comments` take an optional `pageId` (13c; resolved by `resolveRequestedPage`, never moving the panel); `get_comment` / `resolve_comment` act on the page holding the comment; success results carry `page`.
- **Writes:** one cross-process lock `.vibeboard/.lock`. `update_artboard` needs `baseGeneration` (or `baseHash`); a mismatch is a conflict. The panel's Edit mode is a second writer through the same compare-and-write; undo lives in host memory per page and frame.
- **Pristine:** disk and every exported `index.html` stay byte-equal to what the Agent or Edit mode wrote; canvas code (`data-cd-*`, runtime, source tags) exists only in the frame copy, asserted at export.
- **Handoff:** exports the open page, or the page `pageId` names; stale when a frame changed, was added or removed since that page's export; old handoffs are never deleted.

## Tech stack

- **Host** - TypeScript Cursor/VS Code extension, `pnpm`, `vp pack` -> `dist/extension.js`, `dist/mcp.js`. MCP registers on activate: `vscode.cursor.mcp.registerServer` in Cursor, else `vscode.lm.registerMcpServerDefinitionProvider`, never both; other agents add the stdio server by hand.
- **Chrome** - Svelte 5 + Vite under `src/webview/`; host shell `src/panel/artboardChromeHtml.ts`; theme tokens `--cd-*` in `src/webview/ui/theme.css`, the only file reading `var(--vscode-*)`.
- **Frames** - blob iframes, `sandbox="allow-scripts"`, CSP nonce, inline-only frame CSP; the parent never `eval`s artboard HTML.
- **MCP** - `@modelcontextprotocol/server` v2 (not `@modelcontextprotocol/sdk`, whatever Notion says); server `vibeboard`, 17 tools, `design` and `handoff` prompts; the skill body is sent as `instructions`. Workspace from MCP roots, else `VIBEBOARD_WORKSPACE_ROOT(S)`, else the folder the server was started in (never home or a filesystem root).
- **Tooling** - Vite+ (`vp check`, `vp test`, `vp pack`), `svelte-check`; `pnpm verify` locally and in GitHub CI; `pnpm test:browser` and gallery local only; F5 for Cursor-only checks.

## Monetization

Not in v1. MIT open-source core; paid kits only if traction.

## UI/UX

Chat stays in the agent. Artboard HTML is user/Agent content, not chrome-themed.

- **Sidebar** (Activity Bar) - a webview view (logo header with version and Beta badge, Open Vibeboard, Open in new window, Get started (the native walkthrough; 13p), the MCP status and agent connect card, footer links; 12f) above the native Pages tree. No canvas, frame preview or chat (D14).
- **Panel** - an editor tab or, with the sidebar's Open in new window button or the Open Artboard in New Window command, its own window; stage with labeled frames and group headings, error tile per broken frame, no frame list. Pinch / ctrl+wheel zooms at the cursor, wheel and empty-stage drag pan; frames are dragged by label and resized by the right handle.
- **Toolbar** - page button and Pages menu, the active frame's label (generation in its tooltip), handoff-stale badge, Interact (default) / Edit / Comment, zoom presets, fit-all, Comments panel; an MCP-unavailable banner still renders disk.
- **Modes** - Comment (`C`): pins, comments panel, Copy prompt. Edit: inspector with sections by selection, Reset, Add border, Undo, Redo.
- **Pages** - a switch (or the Agent's `open_page` / `create_page`) remounts the stage and fits all; nothing carries over between pages.
- **Commands** - Open Artboard, Open Artboard in New Window, Reveal Design Folder, Export Handoff. Keyboard-only and both editor themes.

## Deployment

VS Code/Cursor extension, not a web host. No start command, health path, database or model keys.

- Develop: `pnpm compile` or `pnpm watch`, then **F5**.
- Package: `pnpm vsix`; the same `.vsix` goes to Open VSX (`bombic`), every publish needs a separate yes.
- After an update Cursor keeps the old MCP process until a full quit and reopen (F-135).
