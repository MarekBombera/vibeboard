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
- [x] 12. **0.5.1 Front door** (12a-12f) - MCP `design` and `handoff` prompts, an Activity Bar sidebar (webview header and agent card, native Pages tree), Open VSX publishing, one-click Connect for seven agent CLIs from a stable server copy. Notion: https://app.notion.com/p/427500344e08819cb6c8d57c00068af9
- [x] 13. **0.5.2 Quality of life** (13a-13q) - live-testing fixes before the first publish: agents always use Vibeboard, page-aware paged reads and patch edits, frame placement and targeting, no focus stealing; one keyboard model with Go to; delete and reorder in Edit; first run, walkthrough and design skills. Notion: https://app.notion.com/p/42d500344e0881879742ed643095002a; plan and D1-D26: `blueprint/reference/0.5.2-quality-of-life-plan.md`
- [x] 14. **0.5.3 Agent efficiency** (14a-14e; 14f cut) - agents read and search frames with their own tools, copy frames instead of reposting, fix comments without reading the frame, slimmer tool surface; a benchmark proves each win against 0.5.2. Research: `blueprint/reference/0.5.3/agent-cost-research.md`; method: `benchmark.md`
- [x] 15. **0.5.4 Quality of life fixes** (15a-15g; 15g2 and 15g4 deferred) - agents reach the tools on a fresh connection, frames resize only in Edit, text copies out of a frame, middle-mouse panning tracks the pointer from inside a frame, reorder buttons get delayed tooltips, `extract_images` moves embedded images into assets, `read_artboard({ selector })` reads one section, and a report on combining section frames. Notion: https://app.notion.com/p/435500344e08816ebd38df330ca52420; plan and D1-D11: `blueprint/reference/0.5.4/build-plan.md`
