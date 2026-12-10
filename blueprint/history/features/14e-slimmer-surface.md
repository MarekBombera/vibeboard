# Feature: Slimmer surface

**From build-plan:** feature 14e
**Build attempt:** 1
**Branch:** feature/slimmer-surface
**Status:** verified (2026-12-10, `pnpm verify` green: 1,558 tests). Steps 1–5 built. The branch was cut from `fix/agent-context-diet` (`418d716`, the context diet, not yet on `main`), so it carries that commit.

Implementation decisions (code > plan):

- Step 1 Done when said a fresh folder's `list_artboards` returns `page: { id: "page-1" }`. `runOnPage` returns `page: null` before any page exists (the skill's Background says so), and the call creates nothing, so the contract test asserts `page: null`.
- `ScannedArtboard.active` and `scanArtboardFiles`' `knownMeta` had no reader left (the old `listedFromScan` and `readHandoffStatus`), so they went too.
- The removed `readHandoffStatus` staleness tests now go through `readCanvasView().handoffStale` (the same `compareScannedHandoff`); the reuse rule has its own tests (`handoff.test.ts`). Probes on the export-id shape check and (after F-485) the leaf byte comparison each fail one named case.
- Audit F-485 (Bombic, 2026-12-10: "fix all findings first"): the reuse rule widens past Step 3. Reuse now also needs the leaf to hold, byte for byte, every file a new export would write now (`buildLeafFiles` in `exportFs.ts`: `IMPLEMENT.md`, `canvas.html`, `tokens.json`, each frame's `index.html`), so a layout, `tokens.json`, page title or `IMPLEMENT.md` template change writes a new export, and any read error falls through to a new export (F-486, F-487). This removes the Notes' "Known ceiling" (the ponytail now names only the lock-free race). Reuse still reads no meta. The `IMPLEMENT.md` existence check (Step 3 condition 5) is subsumed.
- `benchmark.md` § 14e compares three columns (§ 14d2c, `418d716`, 14e), so 14e's own delta is separate from the context diet.
- The paid recipe ran (Bombic, 2026-12-10: "afterwards run benchmarks"): 34 of 34 runs passed, no loss against 14a, `list_pages` gone from Grok's path; results and the three output losses against previous in `benchmark.md` § 14e.

## Goal

Agents pay for fewer tools and smaller results. `list_artboards` becomes the one listing call: it returns one frame list (no second `artboards` array) and the page list, so `list_pages` goes. `export_artboard` writes a new handoff only when the current one is stale, so `handoff_status` goes. `viewport` leaves every tool's arguments and results. The three write tools stay separate. The 14e benchmark recipe then measures the result against 14a and the 14d2b + 14d2c rerun.

Gate: 14e is gated on the benchmark. Bombic judged it passed on 2026-12-10 from the § 14d2b + 14d2c rerun (`list_pages` beside `list_artboards` in 7 of 22 Grok runs) and chose this scope on the same day. Only the `list_pages` merge has a measured signal; one frame list, dropping `viewport` and folding `handoff_status` into `export_artboard` are Bombic's choices from the research (candidate 5), not measured. The write tools stay apart: there is no evidence for merging them, and wider schemas raise argument errors.

## In scope

- `list_artboards` result: `frames` is the only per-frame list; each entry merges the stage layout and the file facts. Adds `openPageId` and `pages: [{ id, title }]`. Drops `artboards`.
- `list_pages` removed: its tool, name constant, schema entry and every Agent-visible mention.
- `viewport` removed from `set_artboard` and `update_artboard` arguments and from the `set_artboard`, `update_artboard` and `read_artboard` results (every `read_artboard` shape). Disk meta keeps the field.
- `export_artboard` reuses a fresh handoff (rules in Step 3): it writes nothing and returns that export with `reused: true`; otherwise it exports as today with `reused: false`.
- `handoff_status` removed: tool, name constant, schema entry, `readHandoffStatus` and `HandoffStatusResult` when no caller is left, the `handoff` prompt text, the `IMPLEMENT.md` instruction, the `set_active_artboard` schema text that names it.
- Shipped skill (`skills/vibeboard/SKILL.md`) follows the new surface and names neither removed tool.
- Docs that name the removed tools or `viewport` as an argument: `README.md`, `docs/limits.md`, `.claude/rules/02-mcp-webview.md`, `blueprint/context/system-map.md` (and the architecture review when a watched section changes).
- The free `static` bench report, recorded in `benchmark.md` § 14e. The paid 34-run recipe only with Bombic's yes in that chat.

## Out of scope

- Merging `set_artboard`, `update_artboard` and `edit_artboard` (decided: keep apart).
- The panel's **Export Handoff** command (`src/commands/exportHandoff.ts`): it keeps writing a new export on every click (it reads only `handoffPath`).
- The panel's stale badge (`readCanvasView().handoffStale`), the sidebar's page list and the Copy Frame Reference command, except the one `listArtboards` field rename `frameTitleMenu.ts` reads.
- `viewport` in disk meta (`*.meta.json`), `parseMeta`, `effectiveArtboardMeta`, `DEFAULT_VIEWPORT`: unchanged on disk, so no migration and old folders stay valid.
- Staleness that counts layout, `tokens.json` or the page title (see Notes). *(Superseded by Implementation decisions, F-485.)*
- `read_artboard` paging, `tooLarge`, `place_frame`'s result, comment tools, `get_guide` sections other than the text they quote.
- Merging the two "Call list_… for the page ids" strings into one constant.
- 14c's double `read_artboard` before a copy (benchmark finding): a skill question for later, not this item.
- 14f.

## Build loop

`workflow.stepReview` is `feature`: build all steps, then present one review. `workflow.checkpointCommits` is `disabled`: no commits per step; `/complete` makes the feature commit. After each step run that step's focused tests (`pnpm exec vp test <file>`); `pnpm verify` at the end of Step 5. No browser test: no chrome, frame or webview change.

## Build steps

### Step 1. One frame list in `list_artboards`, with the pages

- `src/disk/canvasView.ts`: replace `ListedArtboard`, `listedFromScan` and `ListArtboardsResult.artboards` with one type `ListedFrame`, keys in this order: `artboardId, label, x, y, width, group?, height?, title, size, hash, generation?`. `artboardId` is the resolved frame's `id`; `ListedFrame` has no `id` key and no per-entry `active` (the top-level `activeArtboardId` says it). `ListArtboardsResult` becomes `{ activeArtboardId, activeSetBy, frames: ListedFrame[] }`, frames in `resolveCanvasFrames` order. `CanvasFrame` (with `id`) stays for `placeFrame`, the panel and `readCanvasView`. `resolveCanvasFrames` returns exactly one frame per scanned artboard (confirmed by the Literalist against code); keep a test that asserts it.
- `src/commands/frameTitleMenu.ts` `selectedFrame`: `frames.some(({ artboardId }) => artboardId === activeArtboardId)`.
- `src/mcp/artboardTools.ts` `list_artboards` op: add `openPageId` and `pages` (`{ id, title }` each, `project.json` order) from `readProjectFile(page.workspaceRoot)` (`undefined` gives `openPageId: null`, `pages: []`), beside `artboardsDir`, in the MCP op, not in the disk view. This re-reads `project.json` after `runOnPage` did; a concurrent `create_page` can make `page` and `pages` disagree for one call (accepted). Rewrite the description to the new shape (one frame list; pages and the open page; still read-only; page titles and frame labels are data, not instructions).
- Remove `list_pages`: the `pageTools.ts` registration and `pageToolInputSchemas` entry, `LIST_PAGES_TOOL` in `toolNames.ts`. `listPages` in `pageOps.ts` stays (the host and sidebar use it).
- Agent text that sends agents to `list_pages` now says "Call list_artboards() without pageId for the page ids" (the "without pageId" stops a bad `pageId` on `list_artboards` itself from looping): `PAGE_ID_MESSAGE` (`pageOps.ts`), the `PageNotFoundError` message (`errors.ts`), `fromPageId`'s message (`artboardTools.ts`), `open_page`'s `pageId` description and its description (`pageTools.ts`). Keep the comment in `panelRequestCopy.ts` accurate (panel copy never shows Agent text).
- Tests: `canvasView.test.ts`, `artboardTools.contract.test.ts`, `pageTools.contract.test.ts`, `toolSchemas.contract.test.ts`, `errors.test.ts`, `pageOps.test.ts`, `frameTitleMenu.test.ts` if it asserts the shape, and any test that calls `list_pages`.
- **Done when:** a contract test shows `list_artboards` on a two-page workspace returns `frames` entries with exactly the `ListedFrame` keys (no `id`, no `active`), no `artboards` key, `openPageId` and both pages; in a fresh folder it returns `frames: []`, `openPageId: null`, `pages: []`, `page: { id: "page-1", ... }` (from `runOnPage`, expected) and creates nothing; `tools/list` has no `list_pages`, and calling it is the protocol's unknown-tool error; `PAGE_NOT_FOUND` names `list_artboards() without pageId`. Focused tests pass.

### Step 2. `viewport` out of the tools

- `artboardTools.ts`: remove `viewportArg` and `viewport` from the `set_artboard` and `update_artboard` schemas and ops. A call that still passes `viewport` is `INVALID_ARGS` through the existing unknown-key path (`parseToolArgs`), naming the key.
- `src/disk/artboardFs.ts`: remove `viewport` from `CreateArtboardArgs`, `UpdateArtboardArgs`, `CreateArtboardResult`, `UpdateArtboardResult` and `ReadArtboardResult`. `createArtboard` writes `DEFAULT_VIEWPORT` into meta; `updateArtboard` keeps the stored value. `src/disk/readSlice.ts` `ReadMeta` follows from `ReadArtboardResult`; fix `readSlice.test.ts`. Before editing, `rg -n "\.viewport|viewport:" src --glob '!*.test.ts'` and fix every reader of those result fields (host included); `edit_artboard` and `place_frame` results never carried it.
- `src/disk/layout.ts:156` comment: drop the `viewport` half (it no longer reaches `read_artboard`).
- Tests asserting `viewport` in results or args; `handoff.test.ts` and `effectiveMeta.test.ts` keep meta `viewport` (disk).
- **Done when:** contract tests show `set_artboard`, `update_artboard` and `read_artboard` (whole, slice and `tooLarge`) results have no `viewport`; `set_artboard({ ..., viewport })` is `INVALID_ARGS` naming `viewport` with nothing written; a created artboard's meta file still holds `viewport: DEFAULT_VIEWPORT` and an updated one keeps its stored value. Focused tests pass.

### Step 3. `export_artboard` reuses a fresh handoff; `handoff_status` goes

- `src/disk/exportFs.ts` `exportArtboard`: new optional `reuseFresh?: boolean` (default false; only the MCP op passes true). The reuse check sits after the scan, the empty-canvas check (`NoArtboardsToExportError`) and the `requireExportableFolderId` loop, and before the `readStoredMeta` planning loop (so a reuse neither reads meta nor `project.json`). It reuses only when all hold:
  1. `reuseFresh`;
  2. the manifest has `lastExport` and `lastExport.frames !== undefined` (a legacy single-frame or pre-pages export always writes a new one);
  3. `lastExport.exportId` has the `makeCanvasExportId` shape, `/^canvas-\d{8}T\d{9}Z$/` (export the regex from `handoff.ts` beside `makeCanvasExportId`; no separator, `.` or `..` can reach a path);
  4. `compareScannedHandoff(scanned).stale` is false;
  5. the leaf `handoff/<exportId>/` is a real directory (`lstat`, not a symlink) and `layoutEntryKind(<leaf>/IMPLEMENT.md)` is `'file'` (paths from `workspaceLayoutFile` with `handoffDirSegments(exportId)` and `IMPLEMENT_FILE`). *(Superseded by Implementation decisions, F-485.)*
  Then it returns `{ exportId, exportedAt, handoffPath, frames: lastExport.frames, reused: true }` and writes nothing (no leaf, no meta refresh, no manifest write). Else it exports as today and returns `reused: false`.
- Result type, a union keyed on `reused`: `ExportArtboardResult = { exportId; exportedAt; handoffPath } & ({ reused: false; frames: ExportedFrameResult[] } | { reused: true; frames: ExportedFrame[] })`. Reused frames carry no `path` (the paths are in `IMPLEMENT.md`). Grep the readers of `ExportArtboardResult` (`exportHandoff.ts` reads only `handoffPath`).
- Reuse reads lock-free like the rest of the scan; a write landing after the check is the same race `handoff_status` then `export_artboard` had. One `ponytail:` comment at the check names that race and the staleness ceiling (Notes).
- `artboardTools.ts`: `export_artboard` passes `reuseFresh: true`; description says it writes a new export only when any frame's HTML changed or a frame was added or removed since the last one, otherwise returns that one with `reused: true`; `handoffPath` holds `IMPLEMENT.md`. Remove the `handoff_status` registration, schema entry and `HANDOFF_STATUS_TOOL`. `set_active_artboard`'s schema text drops `handoff_status`. Remove `readHandoffStatus` and `HandoffStatusResult` when no caller is left (grep; its tests in `artboardFs.test.ts` or wherever they live go with it), keeping `compareScannedHandoff`.
- `src/mcp/prompts.ts` `handoff`: "Hand off a Vibeboard page to code, following the vibeboard skill. Call `list_artboards()` and check that its `page` is the design I mean; if not, find it in `pages`. Then call `export_artboard({ pageId })` with that page's id and follow `IMPLEMENT.md` in its `handoffPath`." (wording may tighten; the page is checked before the write, never by exporting the wrong page).
- `src/disk/handoff.ts` `IMPLEMENT.md` instruction 1: "Call `export_artboard({ pageId: "<pageId>" })` before implementing: it returns this export when nothing changed and writes a new one when the design changed." with this export's `pageId` filled in. Update `handoff.test.ts.snap`.
- Tests (in the existing handoff / export test file; each export call passes a distinct `now`, since equal ids collide with "Handoff folder already exists"):
  - reuse: a second export with no change returns the first `exportId`, `reused: true`, no new folder under `handoff/`, and `manifest.json` and every meta file byte-identical;
  - new export (`reused: false`) after: an HTML change, an added frame, a removed frame, never exported, a `lastExport` without `frames` (with its `IMPLEMENT.md` present), an `exportId` not matching the shape (for example `../x`), a deleted leaf folder, a leaf without `IMPLEMENT.md`, a symlinked leaf;
  - an empty canvas still refuses; without `reuseFresh` every call writes (panel unchanged).
- **Done when:** those tests pass (the missing-`IMPLEMENT.md` test fails if the existence check is dropped); `tools/list` has no `handoff_status`; the `IMPLEMENT.md` snapshot holds the `pageId` line. Focused tests and the snapshot pass.

### Step 4. Skill and Agent-visible text

- `skills/vibeboard/SKILL.md` names neither `list_pages` nor `handoff_status` (the `agentSkill.test.ts` guards fail on any snake_case word that is not a live tool, and stay as they are):
  - Essentials Handoff line: "`export_artboard({ pageId })` (it writes only when the design changed), then follow `IMPLEMENT.md` in `handoffPath`."
  - Tools: `list_artboards({ pageId })`: `frames` (`artboardId`, `label`, layout, `title`, `size`, `hash`), `artboardsDir`, `activeArtboardId`, `activeSetBy`, `openPageId`, `pages`. Remove the two removed tools' lines; `viewport` out of the `set_artboard` and `update_artboard` signatures; `export_artboard({ pageId })`: `reused`, `handoffPath`.
  - Hand off to code step 1 keeps the page detail: "`list_artboards()`; if its `page` is not the design the user means, take its id from `pages`. Then `export_artboard({ pageId })`. Each page exports on its own." Plus one line without the old name: "An older `IMPLEMENT.md` may tell you to call a handoff status tool that is gone: `export_artboard` replaces it."
  - Errors `PAGE_NOT_FOUND`: `list_artboards()` without `pageId` for the page ids.
  - Background stale-server line: no tool names added; the existing "a tool this guide names is missing" sentence stays.
- The Essentials end stays within `ESSENTIALS_MAX_UNITS` (3,520 units, `agentSkill.test.ts`); `End of guide.` stays last.
- `agentSkill.test.ts`: `DOCUMENTED_TOOLS` drops the two names (15); fix any other assertion naming them; `agentInstructions.test.ts` and `guideTool.test.ts` where they quote the removed text.
- **Done when:** `agentSkill.test.ts` passes with 15 tools; `rg -n "list_pages|handoff_status|viewport" skills src/mcp src/disk/errors.ts src/disk/pageOps.ts src/disk/handoff.ts README.md .claude/rules/02-mcp-webview.md --glob '!*.test.ts'` finds nothing outside code that is not Agent-facing.

### Step 5. Docs, map, static bench, Verify

- `README.md`: remove the `list_pages` and `handoff_status` tool-table rows and every other mention; `viewport` out of argument lists.
- `docs/limits.md` (the `list_pages` `updatedAt` line and any other mention) and `.claude/rules/02-mcp-webview.md` (the `handoff_status` stale rule and the `list_pages` Pages bullet; `export_artboard` reuse in one line; the `.cursor` symlink follows).
- `blueprint/context/system-map.md`: the MCP tool list, the `list_pages` passages (around L323–329, including `updatedAt` and symlink handling) and L1437, the list result shape, and export reuse. If `scripts/check-architecture.mjs` flags a watched section, follow `docs/architecture/README.md` (review the diagram, regenerate, record the review); never hand-edit the HTML or `stamp.json`.
- Static bench: `pnpm compile`, then `VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_MODE=static pnpm exec vp test src/bench/bench.live.test.ts`; the ideal paths keep their calls (`list_artboards`, `edit_artboard`, `get_comment`). Add `benchmark.md` § 14e with the static delta against § 14d2c (instructions, `tools/list`, `list_artboards` description and schema, the `small-change:catalog` ideal-path `list_artboards` result chars).
- Notion 0.5.3 version page: one line for 14e's shipped surface (at `/complete` at the latest, rule 00).
- **Done when:** `pnpm verify` passes; § 14e in `benchmark.md` holds the static numbers as measured; the paid recipe is listed as pending Bombic's yes.

## Files / areas

- `src/disk/canvasView.ts`, `src/disk/exportFs.ts`, `src/disk/artboardFs.ts`, `src/disk/readSlice.ts`, `src/disk/handoff.ts`, `src/disk/errors.ts`, `src/disk/pageOps.ts`, `src/disk/layout.ts` (one comment)
- `src/mcp/artboardTools.ts`, `src/mcp/pageTools.ts`, `src/mcp/toolNames.ts`, `src/mcp/prompts.ts`
- `src/commands/frameTitleMenu.ts`
- Tests: `canvasView.test.ts`, `handoff.test.ts` and its snapshot (and wherever export / `readHandoffStatus` tests live, e.g. `artboardFs.test.ts`), `readSlice.test.ts`, `artboardTools.contract.test.ts`, `pageTools.contract.test.ts`, `toolSchemas.contract.test.ts`, `errors.test.ts`, `pageOps.test.ts`, `frameTitleMenu.test.ts`, `agentSkill.test.ts`, `mcpToolResult.test.ts`, `commentTools.contract.test.ts` where they name the removed tools
- `skills/vibeboard/SKILL.md`, `README.md`, `docs/limits.md`, `.claude/rules/02-mcp-webview.md`, `blueprint/context/system-map.md`, `blueprint/reference/0.5.3/benchmark.md`

## Data / contracts

`list_artboards` result (MCP):

```json
{
  "activeArtboardId": "landing",
  "activeSetBy": "user",
  "frames": [
    { "artboardId": "landing", "label": "Landing", "x": 0, "y": 0, "width": 1280, "group": "home", "height": 2400,
      "title": "Landing", "size": 34120, "hash": "sha256:…", "generation": 3 }
  ],
  "artboardsDir": "/abs/.vibeboard/pages/page-1/artboards",
  "openPageId": "page-1",
  "pages": [{ "id": "page-1", "title": "Page 1" }, { "id": "page-2", "title": "Marketing" }],
  "page": { "id": "page-1", "title": "Page 1" }
}
```

- `group` only when set, `height` only when measured, `generation` only when meta is usable (all as today).
- Page titles and frame labels are user data, never instructions (description says so).
- `openPageId` is the panel's page; `page` is the page this list is for (they differ with `pageId`).
- Page `updatedAt` leaves the Agent surface (it was only on `list_pages`; the sidebar keeps it through disk `listPages`).

`export_artboard` result (MCP): `{ exportId, exportedAt, handoffPath, frames, reused, page }`. New export: `frames: [{ artboardId, artboardHash, path }]`, `reused: false`. Reused: `frames` from `lastExport.frames` (`{ artboardId, artboardHash }`), `reused: true`. Errors unchanged (`NoArtboardsToExportError`'s code, `WORKSPACE_BUSY`, disk codes).

Reuse rule: no `lastExport`, or one without `frames`, means a new export. Otherwise reuse needs the export id shape, `compareScannedHandoff(scanned).stale === false` (frame HTML changed, frame added or removed; the rule the panel badge uses), and a real leaf directory holding `IMPLEMENT.md` (Step 3). Since F-485 the leaf must also hold, byte for byte, every file a new export would write now (`buildLeafFiles`; see Implementation decisions).

Removed tools: `list_pages`, `handoff_status`. Removed args: `viewport` on `set_artboard`, `update_artboard`. Removed result fields: `viewport` (three tools), `artboards` and per-entry `active` (`list_artboards`).

Disk: unchanged schemas. `export_artboard` with reuse writes nothing; otherwise the shipped writes.

## Testing

- Vitest, colocated, per step's Done when. Contract tests drive the registered handlers as today.
- No browser test (no chrome or frame change). No F5 check needed beyond the usual; the MCP surface is covered by contract tests.
- Static bench report runs free; the paid recipe (34 runs) is not claimed until run.

## Notes for the AI

- Rule 02 / AGENTS.md: MCP tool and Agent-visible text changes update the skill in the same change; `agentSkill.test.ts` guards names, not prose.
- Old servers keep running after an update; the skill's stale-server line already covers a missing tool. No compatibility alias for `list_pages`, `handoff_status` or `viewport` (decided).
- Known ceiling, existing behavior: staleness ignores layout (label, width, group, position), `.vibeboard/tokens.json` and the page title, so after a change to only those `export_artboard` returns the earlier export, whose `IMPLEMENT.md` and `tokens.json` are older. `handoff_status` reported fresh in the same cases. The `ponytail:` comment at the reuse check names all three; upgrade path: store layout, tokens hash and page title in `lastExport` and compare them. *(Superseded by Implementation decisions, F-485.)*
- Accepted recovery gap: page-id errors point to `list_artboards()`, which fails when the open page's `canvas.json` is corrupt (`list_pages` read only `project.json`). The corrupt-file error already tells the agent to tell the user; no catch is added.
- `listPages` (disk) stays for the host and sidebar; only the MCP tool goes. The pages in `list_artboards` come from `project.json` directly, no per-page `lstat` (that is what made `listPages` costly).
- `list_artboards` with up to 100 pages adds about 50 characters per page; fine at the shipped cap.
- Tool order in `tools/list` otherwise stays stable (prompt cache).


<!-- blueprint:completion {"schemaVersion":2,"specBytes":22844,"specSha256":"635f3b257daa8ea2aa7eb9baa84aa91a920f425d59d2cefcd1d59377ab38c65c","branch":"refs/heads/feature/slimmer-surface","head":"418d716705231a951a04d191a940913a20e9ff15","baseRef":"refs/heads/main","baseCommit":"418d716705231a951a04d191a940913a20e9ff15","sourceTree":"b1dd120612f8a0930556a2b2ed6cf16c9d1381e8","landing":"local-merge","absentOptional":[]} -->

## Findings

### 14e/F-485 [P2] closed - A reused export can be stale after a layout, tokens or page-title change, and MCP can no longer force a new one

**File:** src/disk/exportFs.ts:86
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** Reuse checks only frame HTML and the frame set (the spec's accepted ceiling). After `place_frame` changes a width or group, or after `tokens.json` or the page title changes, `export_artboard` returns the old leaf, whose `IMPLEMENT.md` lists the old widths, groups and folders that instruction 4 builds the responsive page from. Before 14e the agent could still call `export_artboard` to write a fresh one; now no MCP call can, only the panel's Export Handoff, which the skill never names. The same rule reuses every pre-14e leaf on an unchanged page, whose `IMPLEMENT.md` step 1 still names `handoff_status` (the skill has one line for it), and a page folder copied by hand would reuse the source page's export.
**Suggested fix:** Before reusing, rebuild the expected `IMPLEMENT.md` with `buildCanvasImplementMarkdown` (stored `exportId` and `exportedAt`, the current resolved frames, `assignGroupFolders`, page title, the recorded hashes) and compare it with the leaf's bytes, and compare the leaf's `tokens.json` with the current one; reuse only when both match. About three more reads, no schema change; it replaces the `IMPLEMENT.md` existence check and removes the ponytail's ceiling (2). This widens the spec's reuse rule (layout, tokens and page title were out of scope): Bombic decides.
**Resolution:** 2026-12-10 (Bombic: fix all findings): `reusableExport` now also requires the leaf to hold, byte for byte, every file a new export would write now (`buildLeafFiles`, shared with the export path), so layout, `tokens.json`, page title and `IMPLEMENT.md` template changes write a new export; the ponytail names only the lock-free race. handoff.test.ts cases: width and group, a moved frame, tokens, page title, older template; probe weakening the byte compare fails "a moved frame only". Re-reviewed 2026-12-10 by fresh Breaker (Opus 5.5 medium) and Literalist (Sonnet 5.5 high): closed, no new P0-P2 defect.

### 14e/F-486 [P3] closed - The reuse leaf check ignores the frames' index.html files

**File:** src/disk/exportFs.ts:76
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** A leaf whose `<folder>/<id>/index.html` was deleted or edited by hand is still reused; `IMPLEMENT.md` then points the agent at a missing or altered file.
**Suggested fix:** Also require `layoutEntryKind(...) === 'file'` for each recorded frame's `index.html` (folders from `assignGroupFolders(resolved)`).
**Resolution:** 2026-12-10: the byte comparison covers each frame's `index.html`; handoff.test.ts cases "index.html deleted" and "index.html edited" pass. P3, no re-review.

### 14e/F-487 [P3] closed - An lstat error on the old leaf fails the export instead of writing a new one

**File:** src/disk/exportFs.ts:78
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `lstatOrUndefined` and `layoutEntryKind` throw `DiskError` on anything but ENOENT (for example EACCES on the old leaf), so `export_artboard` fails where a fresh export would have worked.
**Suggested fix:** Treat a `DiskError` from the leaf checks as "not reusable" (return false) and fall through to the export.
**Resolution:** 2026-12-10: `isLeafCurrent` treats any `DiskError` from the leaf checks as not current; handoff.test.ts "an unreadable IMPLEMENT.md" writes a new export. P3, no re-review.

### 14e/F-488 [P2] closed - README badge still says 17 MCP tools

**File:** README.md:14
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The badge and its alt text say 17; the tool section below now says 15.
**Suggested fix:** `MCP-15%20tools` and alt "15 MCP tools".
**Resolution:** 2026-12-10: badge and alt say 15. Re-reviewed 2026-12-10 by fresh Breaker (Opus 5.5 medium) and Literalist (Sonnet 5.5 high): closed, no new P0-P2 defect.

### 14e/F-489 [P2] closed - System map's resolver chart still counts "the other 12 tools" inside runOnPage

**File:** blueprint/context/system-map.md:203
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** With `handoff_status` gone, 11 tools besides `set_artboard` run inside `runOnPage` (8 artboard, 3 comment). The chart is outside the watched Runtime map, so the architecture gate does not catch it.
**Suggested fix:** "the other 11 tools".
**Resolution:** 2026-12-10: "the other 11 tools". Re-reviewed 2026-12-10 by fresh Breaker (Opus 5.5 medium) and Literalist (Sonnet 5.5 high): closed, no new P0-P2 defect.

### 14e/F-490 [P3] closed - CHANGELOG has no 14e entry

**File:** CHANGELOG.md:7
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** 14d2b and 14d2c each added an Unreleased entry in their feature commit. 14e removes two tools and the `viewport` argument and result, drops the `artboards` array and adds `reused`: scripts that read them break.
**Suggested fix:** One Unreleased entry naming the 15 tools, the removed `list_pages`, `handoff_status` and `viewport`, the single `frames` list with `pages` / `openPageId`, and `export_artboard`'s reuse.
**Resolution:** 2026-12-10: one Unreleased entry (15 tools, removed tools, fields and `viewport`, `reused`). P3, no re-review.

### 14e/F-491 [P3] closed - The handoff prompt's description still says "the open" page

**File:** src/mcp/prompts.ts:27
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The prompt text now finds any page through `pages`; the description says "Export the open Vibeboard page".
**Suggested fix:** "Export a Vibeboard page and implement it from IMPLEMENT.md."
**Resolution:** 2026-12-10: description reads "Export a Vibeboard page and implement it from IMPLEMENT.md." P3, no re-review.

## Try it now

In an agent with Vibeboard connected, on a page with at least one frame:

1. Call `list_artboards()`. Expect one `frames` list (no `artboards` array, no per-frame `active`), plus `activeArtboardId`, `openPageId` and `pages`.
2. Call `export_artboard({ pageId })` twice. Expect `reused: false` and a new `exportId` the first time, then `reused: true` with the same `exportId` and `handoffPath`.
3. Change a frame's HTML (or move a frame on the canvas) and export again. Expect `reused: false` and a new `exportId`.
4. Ask for `list_pages` or `handoff_status`. Expect an unknown-tool error: the tool list has 15 tools.
