# Project Plan

Shipped code is the source of truth, then the plan (the Notion spec, distilled here), then chat: code > plan > chat (rule 00). This plan is the Blueprint-owned distill, not a second product spec. Do not invent features outside the plan.

Spec: https://app.notion.com/p/3d5500344e0881019a9fd659ccb7ffb4

## 1. Problem - What problem are we solving?

Cursor has no Claude Design-style live HTML artboard. Design talk stays in chat; the human cannot watch pixels change while the Agent iterates, then hand off implementable HTML into the real repo.

**vibeboard** is that canvas inside Cursor: describe, live artboard, iterate via Agent, export a handoff, implement. Runtime is the user's MCP-capable agent (Cursor Agent, Copilot, Claude Code, Codex, ...) + local MCP + this extension only. The extension never calls models.

## 2. Users - Who is this for?

- **People using Cursor** who want a live HTML artboard the Agent can iterate in the editor, then export into a real repo.
- **The user's agent** (Cursor Agent, Copilot, Claude Code, Codex, any MCP-capable agent) implementing and iterating artboards through MCP (or disk files if MCP is denied).
- **A second Agent session** implementing from the export handoff (`IMPLEMENT.md` + HTML/CSS/JS), not from screenshots.

Open-source (MIT). Not a multi-tenant SaaS. No accounts in v1.

## 3. Features - What does the MVP need?

**Shipped** (full write-ups: `blueprint/history/project-plan-shipped.md`): v1 phases 0-4 (panel, disk-to-pixels, MCP loop, export, MIT; demo: hero+CTA exported into a Vite + plain HTML sample); 0.2 multi-frame canvas; 0.2.1 tooling; 0.3 comments for the Agent; 0.4 Edit-lite; 0.5 projects + pages; quality pass. Shipped MCP surface: 14 tools (`set_artboard`, `update_artboard`, `read_artboard`, `list_artboards`, `set_active_artboard`, `place_frame`, `export_artboard`, `handoff_status`, `list_comments`, `get_comment`, `resolve_comment`, `list_pages`, `create_page`, `open_page`).

When a release ships, move its write-up from this section to that file and add it to the line above, so this plan and the overview stay small.

**0.5.1 Front door** (Notion roadmap proposal v5, D13, D14: https://app.notion.com/p/427500344e08819cb6c8d57c00068af9): Vibeboard is easy to find, open and connect, and an agent knows when to use it. The MCP server registers `design` and `handoff` prompts that clients show as slash commands; they point to the skill and never repeat it. An Activity Bar icon opens a sidebar (view container; a webview view for the header, Open button and agent connect card per 12f-D1, and a native Pages tree; no canvas, frame preview or chat): Open Vibeboard, agent connection status, the page list, issue and changelog links. The same `.vsix` is published to Open VSX under `bombic` (each publish needs a separate yes). Connect buttons for the Claude Code and Codex CLIs open a terminal with the `mcp add` command for a stable server copy at `~/.vibeboard/mcp.js`; the extension never edits an agent's config silently. Out of scope: an agent screenshot tool (parked).

**0.5.2 Quality of life** (Notion: https://app.notion.com/p/42d500344e0881879742ed643095002a; plan and decisions D1-D26: `blueprint/reference/0.5.2-quality-of-life-plan.md`): fix what live testing found (LT-1 to LT-16) before the first publish, to a bar of feeling like Notion or better. Agents: an agent told to use Vibeboard, the artboard, board or canvas, or asked for a mockup, uses the tools and never a scratch file; an agent's write never takes the user's tab or focus, and a chip shows where new work went; every artboard tool takes an optional `pageId`; `read_artboard` pages and fails closed on large documents; `edit_artboard` changes an artboard by exact find and replace; `set_artboard` places every frame by layout rules (one group per row, fixed gaps, nothing moved), and the user's click sets which frame "this one" means. Panel: one keyboard model with a shortcut sheet and a Go to picker; a panel behind disk recovers in place; inspector values copy and paste; the middle button always pans; frame titles are easier to read and the UI says frame, not artboard; the comments panel and the inspector close and resize; frames can be renamed and deleted. Edit: delete the selected element and reorder it among its siblings, both undoable (this changes 0.4's rule that an edit never adds, removes or moves tags). Onboarding: a keyboard-only audit, a first-run empty state and walkthrough, and a list of open-source design skills with full credit to their creators. Out of scope: file-path writes and frame copy operations (0.6), an agent screenshot tool (0.7 or later), moving an element into another container (0.8).

**v1 non-goals:** in-extension chat, `vscode.lm` model / chat / tool APIs (its MCP server registration is allowed) / external model keys, Next.js / TanStack Start / SvelteKit / Chrome extension, CustomTextEditor, OS auxiliary window, gallery UI, Grok Build messaging, MCP auto-writing production app source.

## 4. Data - What are we storing?

No database. User-workspace disk under `.vibeboard/` (gitignored by default):

- `project.json` (0.5, 10a) - `{ version: 1, openPageId, pages: [{ id, title }] }`. Page ids are `page-<n>` (1 to 100 pages); array order is menu order. It names the open page every tool and the panel work on.
- `pages/<pageId>/` (0.5, 10a) - one page's design files, schemas unchanged from 0.4:
  - `manifest.json` - `version`, `activeArtboardId`, `workspaceFolder`, `updatedAt`, `lastExport` (0.2 adds `lastExport.frames: [{ artboardId, artboardHash }]`, additive, manifest stays version 1)
  - `artboards/<id>.html` - full HTML document
  - optional `artboards/<id>.meta.json` - `id`, `title`, `generation`, `hash`, `viewport`, `updatedAt`
  - `canvas.json` (0.2) - `{ version: 1, frames: [{ id, label, x, y, width, group? }] }`. `id` matches `artboards/<id>.html`; width default 1280, clamped 120–3840 by `place_frame`; height is never stored (it comes from rendered content). A frame missing from `canvas.json` is auto-placed right of the last frame with a 24px gap. Stage view (zoom, pan) is chrome state, not design data.
  - `comments.json` (0.3) - `{ version: 1, comments }`, at most 500.
- `artboards` (0.5, 10a) - a tombstone text FILE where 0.4 kept its artboards folder, so a stale server that still expects that folder fails instead of writing there (cursor-design 0.4 itself only uses `.cursor-design/`). Never a directory.
- Root, shared by every page: `assets/`, stub `tokens.json`, `.lock`, `.ensure-panel`, `handoff/<exportId>/` including `IMPLEMENT.md`. 0.2 layout: `IMPLEMENT.md` (index of groups and frames), `canvas.html` (view-only layout preview), `<group-slug>/<frame-id>/index.html` per frame (`ungrouped/` when no group; colliding slugs get a numeric suffix), `tokens.json`

0.5 (10a): the first call or panel open moves a 0.4 root layout into `pages/page-1/` ("Page 1") once, resumable and never overwriting; an entry in both places stops with `MIGRATION_CONFLICT`. A lost `project.json` is rebuilt from the page folders.

Multi-artboard, one active. No gallery. MCP runs every tool through one process-wide queue (`enqueueDiskOp`, `src/mcp/mcpQueue.ts`).

0.4: the panel becomes a second writer of `artboards/<id>.html` (Edit-lite), through `updateArtboard`'s compare-and-write, checked by content hash; 0.4 puts that compare-and-write under the workspace lock for both writers. Undo snapshots live in extension memory for the panel session only, never on disk.

## 5. Tech - What stack are we using?

- **Product:** Cursor/VS Code extension (WebviewPanel + local MCP stdio). Not a Next.js app, not SvelteKit, not a Chrome extension.
- **Host:** TypeScript, `pnpm`. Bundler esbuild through 0.2; from 0.2.1 Vite+ (`vp check` / `vp test` on Vitest / `vp pack` on tsdown). `vscode.cursor.mcp.registerServer` (stdio) in Cursor, else `vscode.lm.registerMcpServerDefinitionProvider` in VS Code, never both; other agents add the stdio server by hand.
- **Chrome:** Svelte 5 + Vite under `src/webview/` from 0.3 (8b); shell in `src/panel/artboardChromeHtml.ts`. Through 0.2 it was a TS template-string document (decided 2026-10-13). Theme tokens: `--cd-*` in `src/webview/ui/theme.css`, the one place that maps `var(--vscode-*)`.
- **Artboard:** nested sandboxed HTML iframe (`sandbox="allow-scripts"`). Scripts allowed; parent never `eval`s artboard HTML.
- **MCP:** `@modelcontextprotocol/server` (v2), not `@modelcontextprotocol/sdk`, server name `vibeboard`, 14 tools. Two `vp pack` outputs: `dist/extension.js` and `dist/mcp.js`. The server takes its workspace folders from the client's MCP roots, else `VIBEBOARD_WORKSPACE_ROOT(S)`.
- **Brain:** the user's agent over MCP; the extension never calls an LLM. Disk is SoT. Brand: `vibeboard`.
- **Verify:** `pnpm verify` (check, the agent rules check, the architecture gate, knip and `knip --production`, svelte-check, the webview-tests typecheck, test, pack, chrome build) run locally and by GitHub CI on push/PR; `pnpm test:browser` (Playwright over the built chrome, local only); F5 Extension Development Host (`fixtures/dev-workspace`) for Cursor-only checks.
- **Coding SoT:** `.claude/rules/` (00, 02-09), skills `vibeboard-build` (repo) and the shipped Agent skill `vibeboard` (`skills/vibeboard/SKILL.md`).

## 6. Monetize - How will this make money?

Not in v1. MIT open-source core. Paid kits only if traction, later.

## 7. UI/UX - How should this look and feel?

Panel-only MVP. No in-panel chat (chat stays in the agent).

Chrome toolbar: the page button (Pages menu, 0.5), active artboard id and generation, handoff-stale badge, the Interact / Edit / Comment mode switch, zoom presets and fit-all, and the Comments panel toggle. An MCP-unavailable banner still shows the disk artboards. Commands: Open Artboard, Reveal Design Folder, Export Handoff.

Artboard HTML is user/Agent content, not themed as chrome. No gallery. Variants are new ids + `set_active_artboard`.

0.2: default mode is Interact (no Edit chrome). The panel is a stage: frames at their own positions and fixed widths, full page height, with a chrome label above each and one heading per `group`. Toolbar has zoom presets and fit-all. No frame list or sidebar. A broken frame shows an error tile and never breaks the stage.

0.5: switching pages remounts the stage for that page and fits all; no frame, comment, pin, inspector state or Undo target carries over, and each page keeps its own undo history. The Pages menu is keyboard-usable (arrows, Home, End, Escape), and the Agent's `open_page` / `create_page` move the panel the same way.

## 8. Deployment - Where and how will this ship?

This is a VS Code/Cursor extension, not a Vercel/Render web app.

- Develop: `pnpm compile` or `pnpm watch`, then **F5** (Extension Development Host opens `fixtures/dev-workspace`). F5 runs `compile` first (`.vscode/launch.json` `preLaunchTask`); check `dist/mcp.js` only if compile failed.
- Package: `pnpm vsix` -> `.vsix`. From 0.5.1 the same `.vsix` is also published to Open VSX (Cursor and Windsurf install from there); every publish needs a separate yes.
- No app start command, no health check path, no database, no env API keys.
- `/release` Render/Vercel is not the v1 ship path.
