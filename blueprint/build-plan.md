# Build Plan

Ordered MVP phases from Notion section 12. Details belong in `/feature`. Do not add items outside that spec.

## Shipped

One line per shipped release. The full entries (every step, order, out of scope, review notes) are in `blueprint/history/build-plan-shipped.md`; each step's spec is in `blueprint/history/features/<id>-*.md`. Step ids there are taken: never reuse them.

When a release's last item ships, fold it: move its section word for word to `build-plan-shipped.md` (and its `project-plan.md` section 3 write-up to `project-plan-shipped.md`), leave one checked line here, then run `/overview`. The overview stays a map under about 8 KB: shipped releases are one line, contracts stay in `system-map.md`, the Agent skill and the disk schemas.

- [x] 1. **Phase 0 Bootstrap** - F5 Extension Host, empty Artboard panel, `registerServer` on activate, no CSP errors
- [x] 2. **Phase 1 Disk to pixels** - `.vibeboard/` HTML save refreshes the nested iframe (~200ms); generation bumps
- [x] 3. **Phase 2 MCP loop** - `set_artboard` / `update_artboard` / `read_artboard` / `list_artboards` / `set_active_artboard`; `baseGeneration` conflicts; MCP-offline banner
- [x] 4. **Phase 3 Export** - `export_artboard` + `handoff_status` stale mark; `IMPLEMENT.md` usable for Vite + plain HTML sample
- [x] 5. **Phase 4 Release polish** - MIT, honest limits
- [x] 6. **0.2 Multi-frame canvas** (6a-6f) - Figma-style stage in the panel holding many fixed-width, full-height frames; Interact is the default; disk and export HTML stay pristine. Notion: https://app.notion.com/p/3da500344e0881c5a245e9b912559b8e
- [x] 7. **0.2.1 Tooling** (7a-7h) - repo moves onto Vite+, replaced tools removed, quality checks added, one Verify command + GitHub CI; F5 behavior unchanged. Review: `blueprint/reference/0.2.1-tooling-review.md`
- [x] 8. **0.3 Comments for Agent** (8a-8i) - Svelte chrome, frame drag/resize, precise element picking, comments on disk as Agent references with copy-prompt handoff. Plan, D1-D4: `blueprint/reference/0.3-comments-plan.md`
- [x] 9. **0.4 Edit-lite** (9a-9i) - Edit mode: click an element, change text and inline styles in an in-house inspector; the save changes only that spot of the artboard HTML on disk; undo/redo; the Agent's next update keeps the edits. Notion (Decisions win): https://app.notion.com/p/3fd500344e0881afac07f81f6d53c17d; inspector: `blueprint/reference/9i-inspector-notes.md`
- [x] 10. **0.5 Projects + pages** (10a-10e) - several designs per workspace, each a page with its own frames, layout and comments; a Pages menu switches the stage; the Agent lists, creates and opens pages; existing folders migrate to page one. Plan, D1-D13: `blueprint/reference/0.5-pages-plan.md`
- [x] 11. **Quality pass** (11a-11h) - one way to do each job, smaller interfaces, the panel refresh race fixed, host and chrome state testable without module mocks, zod at every trust boundary, Archify architecture diagram with a Verify gate. Reports: `blueprint/reference/11f-test-review.md`, `11e-comments-review.md`, `11g-zod-boundaries.md`

## 0.5.1 Front door

From the Notion roadmap proposal v5, section "0.5.1 Front door" (D13, D14): https://app.notion.com/p/427500344e08819cb6c8d57c00068af9. Order: 12a, 12b, 12c, 12d, 12e, 12f; items do not depend on each other. 12d may slip to 0.5.2. Out of scope: FD5 agent screenshot (parked), any canvas, frame preview or chat in the sidebar (D14), 0.6.

- [x] 12. **0.5.1 Front door** - Vibeboard is easy to find, open and connect, and an agent knows when to use it
  - [x] 12a. **MCP prompts** - the server registers `design` and `handoff` prompts (slash commands where clients support prompts); short, point to the skill, never repeat it; the skill names both; `agentSkill.test.ts` fails when a registered prompt is not named in the skill
  - [x] 12b. **Sidebar** - Activity Bar icon; native view container, tree view and welcome content (no webview): Open Vibeboard, agent connection status, page list that opens a page through the panel's switcher path, issue and changelog links
  - [x] 12c. **Open VSX publishing** - claim the `bombic` namespace and add a publish script for the same `.vsix`; every publish needs a separate yes
  - [x] 12d. **One-click agent connect** - Connect for the Claude Code and Codex CLIs opens a terminal with the `mcp add` command; stable server copy at `~/.vibeboard/server/dist/mcp.cjs` refreshed on activate; MCP roots instead of a folder in the entry; Reconnect for stale entries; Copy setup for other agents
  - [x] 12e. **More agents** - the 12d one-click Connect / Reconnect for more agent CLIs that have a non-interactive `mcp add`: Gemini CLI, GitHub Copilot CLI, Qwen Code, OpenCode, Grok Build CLI (`grok`); same rules as 12d (command typed, never run; the extension never writes an agent config; status read from each agent's config file); a permanent `agent-connect` GitHub Actions workflow runs every agent's real Connect command on Linux, macOS and Windows (on agent-connect changes and weekly); also confirm the extension still registers its MCP server in Grok Build desktop (Cursor renamed 2026-11-30)
  - [x] 12f. **Sidebar design** - redesign the 12b sidebar's look, with Overlay Studio's sidebar as the reference (logo header, version badge, agent connect card with status, footer links with icons); a webview view (12f-D1, with its own CSP and messages); the Pages tree stays native; D14 still holds

## 0.5.2 Quality of life

From the Notion release page https://app.notion.com/p/42d500344e0881879742ed643095002a and its spec, items LT-1 to LT-16 (https://app.notion.com/p/42d500344e088114a9f6eaabc677aabc). Features, repo facts, done-when, the Essentials budget and decisions D1-D26 (proposed, Bombic approves): `blueprint/reference/0.5.2-quality-of-life-plan.md`; read it before `/feature`. Starts after 0.5.1, before the first publish. Order: 13a-13f, 13g-13l, 13m-13n, 13o-13q. 13a first; 13c before 13d, 13d before 13e, 13f after 13c and 13e; 13g first in wave 2; 13m before 13n; 13o after 13g-13n; 13q after 12f. Cut order if it runs long: 13q, the 13n drag, the 13p walkthrough; never 13a or 13g. Out of scope: file-path writes and frame copy operations (`duplicate_frame`, `move_frame_to_page`; proposed 0.6), `screenshot_artboard` (0.7 or later), moving an element into another container and a layers panel (0.8 Edit-pro).

- [ ] 13. **0.5.2 Quality of life** - what live testing found is fixed before the first publish: an agent told to use Vibeboard always does, edits and reads large artboards cheaply on any page, places frames organised and close together and never takes the user's focus; the panel is keyboard-first with one key model; Edit can delete and reorder; a new user is shown the way in
  - [ ] 13a. **Agents always use Vibeboard** (LT-16) - measure each agent's instruction cap; instructions open with a trigger paragraph in the user's words and forbid scratch-file fallbacks; the "ignore this skill" and hand-edit escape hatches go; tool descriptions lead with "Vibeboard design canvas"; agent rule in Copy setup with sidebar status; Vitest on the instruction prefix plus a recorded live check per agent
  - [ ] 13b. **No focus stealing** (LT-14) - an agent-triggered open never reveals an existing panel; a stage chip, title dot, page dot and sidebar badge show where agent work went without taking focus; the view never moves by itself
  - [ ] 13c. **`pageId` on tools** (LT-13, LT-15) - artboard tools and `list_comments` take an optional `pageId`; comment tools act on the comment's own page; a write to a page that is not open never moves the panel; `create_page({ open: false })`; never retry without a refused `pageId`
  - [ ] 13d. **Paged reads** (LT-13, LT-15) - `read_artboard` takes `offset` and `limit`; a large read without `limit` returns no HTML (fail closed); slices never split a surrogate pair; `list_artboards` reports size and hash; changes are detected by hash
  - [ ] 13e. **Patch edits** (LT-13, LT-15) - `edit_artboard({ artboardId, baseHash, edits: [{ find, replace }] })`: exact, non-empty, each `find` once, all or nothing, spliced by offset, reuses the `editArtboard` compare-and-write; copied comment prompts switch to it
  - [ ] 13f. **Frame placement, layout rules and targeting** (LT-12) - `set_artboard` always places (`after`, `group`, gap constants, nothing moves); one group = one row; measured heights persisted as a hint; the user's click or pick sets the active artboard; Copy frame reference; labels follow titles
  - [ ] 13g. **Keyboard model** (LT-7) - one key table (handler, frame forward list, tooltips, `?` sheet); focus zones; Escape ladder; mode, zoom and navigation keys; roving stage focus with Enter to pick; native `Vibeboard: Go to...` for pages and frames; palette commands for the toolbar
  - [ ] 13h. **Stale artboard recovery** (LT-3) - `/debug` the missed refresh and fix it; `addComment` compares hash; `PICK_OUTDATED` refreshes and keeps the text; Reload from disk as a command and in the stale message
  - [ ] 13i. **Inspector copy and paste** (LT-2) - `/debug` first; select, copy and paste work in every inspector text field (fix in the shared `Field`); commit stays Enter or blur
  - [ ] 13j. **Stage: middle-mouse pan, frame titles, one vocabulary** (LT-9, LT-10) - middle button pans in every mode, over frames too; titles larger and full contrast, grip only on hover; the UI says Vibeboard, canvas and frame, tab `Vibeboard · <page>`
  - [ ] 13k. **Side panels** (LT-5, LT-6) - labelled Comments toggle; same header and close on comments and inspector; keyboard-usable resize handles; stage floor 320 px; widths remembered per user
  - [ ] 13l. **Frame rename and delete** (review) - rename on `F2` or double-click, delete to `.vibeboard/deleted/` with an Undo toast; agent `delete_artboard`
  - [ ] 13m. **Delete element** (LT-1) - Backspace or Delete in the stage zone removes the selected element's source range through the edit compare-and-write; Undo toast; sibling comment retargeting handled; changes the 0.4 own-edit rule (spec and Notion record it)
  - [ ] 13n. **Reorder element** (LT-4) - Move earlier / later and `Alt+Up/Down` first, then the drag with a drop indicator, on one move core; siblings only; the drag may slip to 0.8 (LT-4 then stays open)
  - [ ] 13o. **Keyboard-only audit** (LT-7) - a keyboard-only pass over every surface verifies 13g's table and fixes gaps, proven in the browser tests
  - [ ] 13p. **First run and tutorial** (LT-8) - status-aware empty state with Connect and a copyable prompt that names Vibeboard; a native walkthrough linked from the sidebar (README fallback if Cursor hides walkthroughs)
  - [ ] 13q. **Design skills** (LT-11) - a shipped list of open-source design skills (they own design quality inside a frame; the Vibeboard skill covers canvas, tools and layout), each with creators, maintainers, GitHub link and license shown wherever it is offered or installed; Install types the skill's own command into a terminal and never runs it; nothing is bundled
