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

- [ ] 12. **0.5.1 Front door** - Vibeboard is easy to find, open and connect, and an agent knows when to use it
  - [x] 12a. **MCP prompts** - the server registers `design` and `handoff` prompts (slash commands where clients support prompts); short, point to the skill, never repeat it; the skill names both; `agentSkill.test.ts` fails when a registered prompt is not named in the skill
  - [x] 12b. **Sidebar** - Activity Bar icon; native view container, tree view and welcome content (no webview): Open Vibeboard, agent connection status, page list that opens a page through the panel's switcher path, issue and changelog links
  - [x] 12c. **Open VSX publishing** - claim the `bombic` namespace and add a publish script for the same `.vsix`; every publish needs a separate yes
  - [x] 12d. **One-click agent connect** - Connect for the Claude Code and Codex CLIs opens a terminal with the `mcp add` command; stable server copy at `~/.vibeboard/server/dist/mcp.cjs` refreshed on activate; MCP roots instead of a folder in the entry; Reconnect for stale entries; Copy setup for other agents
  - [ ] 12e. **More agents** - the 12d one-click Connect / Reconnect for more agent CLIs that have a non-interactive `mcp add`: Gemini CLI, GitHub Copilot CLI, Qwen Code, OpenCode, Grok Build TUI (`grok`); same rules as 12d (command typed, never run; the extension never writes an agent config; status read from each agent's config file); also confirm the extension still registers its MCP server in Grok Build desktop (Cursor renamed 2026-11-30)
  - [ ] 12f. **Sidebar design** - redesign the 12b sidebar's look, with Overlay Studio's sidebar as the reference (logo header, version badge, agent connect card with status, footer links with icons); decide native views vs a webview view at spec time (a webview brings back a CSP and messages); D14 still holds
