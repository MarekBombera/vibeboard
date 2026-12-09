# Feature: Frame copies

**From build-plan:** feature 14c
**Build attempt:** 1
**Status:** verified (2026-12-09: steps 1-4 built; `pnpm verify` green; benchmark rerun recorded)
**Branch:** feature/frame-copies

## Goal

An agent makes a breakpoint, a new version or a copy on another page by copying an existing artboard on disk, optionally with `find` / `replace` edits, instead of posting the whole HTML again. A mobile breakpoint today costs Claude about 15k output tokens (14a, `blueprint/reference/0.5.3/benchmark.md`: Claude, `breakpoint`, baseline row, median 15510 output tokens); a copy costs the call plus its edits. No new tool: `set_artboard` gains `from`.

## In scope

- `set_artboard` takes `from` (an existing artboard id) instead of `html`, plus optional `fromPageId` (the source page) and optional `edits` (the `edit_artboard` find/replace shape, applied to the copy before anything is written).
- Same page or another page: `pageId` is where the copy goes (as today), `fromPageId` where it comes from (default: the same page as the copy).
- All or nothing for the copy: a bad argument, a missing source or a failed edit writes nothing, creates no project and changes no canvas. Placement keeps 13f1's contract (`placementError` when the artboard exists but was not placed).
- Placement, active artboard, `.ensure-panel`, result shape: exactly `set_artboard`'s today.
- Find/replace refusal copy becomes tool-neutral, so it reads right from both `edit_artboard` and `set_artboard`.
- Skill: the "Keep the copies identical" line is rewritten; the Essentials create line, the `set_artboard` Tools bullet, the Workflows "creates `.vibeboard/` on its own" line, the Layout section and the Errors section say when and how to copy. The tool description and the `html` field description say it too.
- The 14a benchmark reruns `breakpoint` and `new-version` (last step, needs Bombic's yes: it spends real agent tokens), with one harness counter for copy calls.

## Out of scope

- `move_frame_to_page` (see Open questions; recommended: not built).
- "A frame is a view of one document" (one document rendered at several widths). Judged here and not built: it needs a `canvas.json` schema version bump (a frame's `id` is its artboard id), changes comments' `frameId`, Edit mode and export, and the evidence is one project (`portfolio`). Revisit in 0.6 with design-system work.
- Copying meta: `title`, `viewport`, width, group, label, comments and the source's generation are not copied. Only the HTML is.
- A separate `duplicate_frame` tool, a batch copy of several frames in one call, file-path writes (`htmlPath`), a posted-HTML cap (`set_artboard` has none today).
- Any chrome, panel, message, CSP or export change. The panel shows the copy through the shipped watcher path like any new artboard.
- 14b's absolute paths in results. If 14b lands first, the copy's result carries its path like any `set_artboard` result; if this lands first, 14b adds it.
- A source-page hint inside `ARTBOARD_NOT_FOUND`'s message (its copy is shared by every tool); the skill's Errors line covers the cross-page case instead.

## Build loop

`workflow.stepReview` is `feature`: build all steps, then present the whole feature for review. `workflow.checkpointCommits` is `disabled`: no commit per step; `/complete` makes the one feature commit. After each step run the step's focused Vitest file(s) (`pnpm exec vp test <file>`; step 2 includes `src/mcp/toolSchemas.contract.test.ts`); run `pnpm verify` after the last code step and again before handing off. No browser tests: nothing in the chrome or frame changes.

## Build steps

- [x] **1. Copy source on disk.**
  - In `src/disk/layoutFs.ts`, extract the read prelude `rewriteArtboard` runs today into one exported `readExactArtboardHtml(page, artboardId)`: `parseArtboardId(artboardId)`, then `assertLayoutDirsOwned(page)`, then `requireArtboardHtml(page, id)`, then `requireExactHtmlFileName(page, id)` (read before the name check: a missing file or artboards dir is `ArtboardNotFoundError`, never a readdir `DiskError`; on a case-insensitive disk `HERO` reads `hero.html`, and the name check refuses it). Returns `{ artboardId: resolvedId, html }`. `rewriteArtboard` calls it (its `baseHash` check stays where it is; no behaviour change). One prelude, no twin (rule 05).
  - In `src/disk/artboardEditFs.ts`, extract the find/replace refusal mapping from `patchArtboard`'s rewrite closure into one module-local `applyArtboardEdits({ artboardId, html, edits })` (not exported: knip fails an unused export): returns the edited HTML or throws `FindNotFoundError` / `FindAmbiguousError`. `patchArtboard` calls it. One-line comment: it maps `applyFindReplaceEdits`' result (`patchEdits.ts`, node-free, imported by the chrome) to the typed disk errors.
  - In `src/disk/errors.ts`, make both find messages tool-neutral: drop the leading `edit_artboard ` so they start `edits[<i>].find was not found in artboard "<id>" ...` / `edits[<i>].find occurs more than once in artboard "<id>" ...`; the rest of each message stays. Update the existing tests that pin the old text.
  - In `src/disk/artboardEditFs.ts`, add `readCopySource({ page, artboardId, edits })`: `readExactArtboardHtml`, then `applyArtboardEdits` when `edits` is given. Lock-free, like `readArtboard` (torn reads cannot happen: `updateArtboard` writes through temp-plus-rename). Writes nothing. It sits here because it applies edits.
  - Done when: `artboardEditFs.test.ts` (or a colocated `copySource.test.ts` if that file is crowded) shows a copy with no edits returns the source string unchanged (`\r\n` line endings and non-ASCII text included), edits apply in order, a missing `find` throws `FIND_NOT_FOUND` with the edit index and the new message start, a repeated one `FIND_AMBIGUOUS`, a missing source `ARTBOARD_NOT_FOUND`, a case-variant id (`HERO` for `hero.html`) `ARTBOARD_NOT_FOUND` (through `requireExactHtmlFileName`'s readdir, so it holds on Linux), and nothing under the page folder changed in any case. The existing `patchArtboard` and `rewriteArtboard` tests pass (message-text assertions updated only).

- [x] **2. `set_artboard({ from })` in MCP.** In `src/mcp/artboardTools.ts` and `src/mcp/mcpToolResult.ts`:
  - Schema, keys in this order: `artboardId`, `html`, `from`, `fromPageId`, `edits`, then today's keys. `strictObject` stays.
    - `html` becomes optional. Its description: `Optional string. Full standalone HTML document for a new artboard. Empty string allowed. Pass exactly one of html or from. ${ARTBOARD_HTML_RULES}`.
    - `from`: string, `Optional string. Id of an existing artboard to copy instead of posting html (on fromPageId, or this page). Only its HTML is copied.`
    - `fromPageId`: in `mcpToolResult.ts` turn `pageIdArg` into a small factory `pageIdArgWith(message, description)` (same `PAGE_ID_PATTERN`; `pageIdArg = pageIdArgWith(PAGE_ID_MESSAGE, PAGE_ID_DESCRIPTION)`, unchanged for every tool). `fromPageId` uses it with message `fromPageId must be a page id such as page-2. Call list_pages for the page ids.` and description `Optional string. Page that holds the from artboard; default: the page the copy goes to. Only with from.`
    - `edits`: extract the `edits` array schema (`findReplaceEditSchema`, `editsError`, the 1 to `MAX_PATCH_EDITS` checks) out of `editArtboardInputSchema` into one `editsArg(description)` used by both tools. `edit_artboard` keeps its current description text. `set_artboard` wraps it in `z.optional` with `Optional array. Only with from: 1 to ${MAX_PATCH_EDITS} { find, replace } edits applied to the copy, as in edit_artboard; all or nothing.`
  - Tool description: replace the clause `html is required (empty string allowed)` with `pass html (empty string allowed) or from, not both`, and add one sentence: `To make a breakpoint, a version or a copy on another page, copy an existing artboard with from (and fromPageId for another page) plus optional edits instead of posting its HTML again; only the HTML is copied, so pass title, width and group as for any new frame.`
  - Rules the schema cannot express, in `beforeResolve` (so no fresh project is created first), each `INVALID_ARGS` with authored copy. Presence means `!== undefined` (`html: ""` counts as present):
    - exactly one of `html` / `from`: `set_artboard needs html or from, not both. Fix args and retry.`
    - `edits` only with `from`: `set_artboard edits needs from. Fix args and retry.`
    - `fromPageId` only with `from`: `set_artboard fromPageId needs from. Fix args and retry.`
    - `from` through `parseArtboardId` (bad charset: `INVALID_ARGS`, as `after` does today).
  - `runOnPage`'s `createIfFresh` becomes `boolean | ((parsed) => boolean)`; `set_artboard` passes `(parsed) => parsed.from === undefined`, so a copy in a never-used folder creates nothing and fails on the source.
  - Operation, in this order: resolve the source page (`fromPageId` omitted, or equal to the resolved target `page.pageId`: the target `PageLocation`; else `resolveRequestedPage({ workspaceRoot, pageId: fromPageId, createIfFresh: false })`, inside the op but outside any lock, an unknown id `PAGE_NOT_FOUND`); `readCopySource`; `requireAfterListed`; `createArtboard` with the copied HTML; `placeNewFrame` as today. `from` equal to `artboardId` on the same page reads the source and then fails `ARTBOARD_EXISTS` at `createArtboard` (no earlier rule). In an indexed project every refusal before `createArtboard` leaves disk untouched. (A legacy or lost-index folder is migrated or rebuilt by page resolution first, as for every tool today.)
  - Done when: `artboardTools.contract.test.ts` covers, through the real handler over an indexed temp workspace: a same-page copy is byte-equal to its source, placed with `after: <source>` at the passed `width`, active, with the source untouched; a copy with edits holds the edited bytes; a cross-page copy (`pageId` target, `fromPageId` source, neither open) lands on the target page and the panel marker is not written; failed edits (message starts `edits[0].find`), a missing source, a case-variant `from`, an unknown `fromPageId`, a malformed `fromPageId` (message names `fromPageId`), `html` plus `from` (including `html: ""`), neither, `edits` without `from`, `fromPageId` without `from` each return their code and leave the folder byte-for-byte as it was (no artboard, no canvas entry, no manifest change); an existing `artboardId` (and `from === artboardId`) is `ARTBOARD_EXISTS` with nothing changed. Fresh folder (no `.vibeboard/`): a copy with `pageId` omitted or `page-1` returns `ARTBOARD_NOT_FOUND`, with `pageId: 'page-2'` `PAGE_NOT_FOUND`, and none creates `.vibeboard/` (`assertLayoutDirsOwned` skips missing dirs). `toolSchemas.contract.test.ts`: `REQUIRED.set_artboard` becomes `['artboardId']`, `EVERY_FIELD_ARGS.set_artboard` gains `from`, `fromPageId` and `edits` (it still expects `NO_WORKSPACE`: roots resolve before `beforeResolve`). Every other existing `set_artboard` and `edit_artboard` test passes (find-message text updated only).

- [x] **3. Skill and docs.** In `skills/vibeboard/SKILL.md` (shipped; sent as `initialize` instructions):
  - Essentials create line: a breakpoint, version or copy on another page starts from `set_artboard({ artboardId, from, edits, width, after, title })` instead of new HTML.
  - Tools: the `set_artboard` bullet's argument list becomes `set_artboard({ artboardId, html, from, fromPageId, edits, title, viewport, width, group, after, pageId })` and it says: exactly one of `html` / `from`; `from` copies an existing artboard's HTML (`fromPageId` for another page); `edits` as in `edit_artboard`, all or nothing, nothing created on a miss; only the HTML is copied, so pass `title`, `width` and `group` (or `after`) as for any new frame.
  - Writing artboard HTML: replace "Keep the copies identical." with: copies diverge after they are made, so a change meant for every breakpoint is one `edit_artboard` per copy.
  - Workflows: "`set_artboard(...)` creates `.vibeboard/` on its own" gains "(with `html`; a copy with `from` needs an existing source)".
  - Layout: a breakpoint or version on the same page: `from` and `after` set to the same source id, plus `width` (and `edits` for a version). A copy on another page: `fromPageId` and `pageId`, with `group` or no `after` (`after` names a frame on the target page).
  - Errors: `FIND_NOT_FOUND` / `FIND_AMBIGUOUS` lines also cover `set_artboard`'s `edits`; `ARTBOARD_NOT_FOUND` on a copy from another page: call `list_artboards({ pageId: <fromPageId> })`.
  - `README.md` tool table: `set_artboard` "Create a new artboard from HTML, or copy one (`from`), and place its frame".
  - `.claude/rules/02-mcp-webview.md` MCP section: one line for `from` / `fromPageId` / `edits` (rules in `beforeResolve`), and that the source page resolve inside the op is a documented second resolve (like `createPage`); the Disk section's `createIfFresh` list says `set_artboard` (not with `from`).
  - Done when: `src/mcp/agentSkill.test.ts` passes, plus one new assertion (modelled on the `edit_artboard` bullet test) that the `set_artboard` bullet's argument names, compared as sorted sets, equal the schema's keys minus `rootPath`; `grep -n "Keep the copies identical" skills/vibeboard/SKILL.md` finds nothing; `pnpm verify` passes.

- [x] **4. Benchmark rerun (ask Bombic first).**
  - Harness (no tokens spent, part of this step's code): in `src/bench/benchAgents.ts`, the per-run parse gains `copyCalls`: the number of `vibeboard.set_artboard` calls whose args carry a `from` string. One assertion in the existing parser test. Nothing else in the harness changes.
  - Run: `pnpm compile`, then the 14a harness, `baseline` arm, flows `breakpoint` and `new-version`, Claude Code and Grok Build, 3 runs each (12 runs; Codex only if Bombic asks), prompts unchanged (a changed prompt is a new benchmark version). Report with `VIBEBOARD_BENCH_MODE=report` over the new session and the 14a sessions; judge each cell against the 14a baseline by `benchmark.md` § Win threshold, using the same success count the 14a row reports (raw on-disk checks), with any hand-corrected count shown beside it. If the report only judges arms within one commit, judge the 14c rows by hand from the per-run values and say so.
  - Confound: the rerun runs the skill and results at this commit. If 14b has landed first, say so in the subsection; the delta then covers both items.
  - Done when: `benchmark.md` has a "14c rerun" subsection under Results with the session ids, commit, the rows, each cell's verdict and size, `copyCalls` per run, and the 14b note if it applies; every run passes its on-disk checks or the failure is reported. The run is skipped only on Bombic's no, and then the spec and `/complete` say so (the harness counter still ships).

## Files / areas

- `src/disk/layoutFs.ts`: `readExactArtboardHtml`. `src/disk/artboardEditFs.ts` (+ test): `rewriteArtboard` uses it, `applyArtboardEdits` (module-local, knip), `readCopySource`. `src/disk/errors.ts`: tool-neutral find messages (+ the tests that pin them).
- `src/mcp/artboardTools.ts` (schema, `editsArg`, description, `beforeResolve`, op), `src/mcp/mcpToolResult.ts` (`pageIdArgWith`, `runOnPage` `createIfFresh`), `src/mcp/artboardTools.contract.test.ts`, `src/mcp/toolSchemas.contract.test.ts`.
- `skills/vibeboard/SKILL.md`, `src/mcp/agentSkill.test.ts`, `README.md`, `.claude/rules/02-mcp-webview.md`.
- `src/bench/benchAgents.ts` (+ its test), `blueprint/reference/0.5.3/benchmark.md` (step 4).
- `blueprint/context/system-map.md`: at `/complete`, the Agent tools text gains `from` (shipped flow only). No Runtime map node or edge changes (same MCP → disk edges), so `docs/architecture/` should not need a review; if `check-architecture` says otherwise, follow its fix.

## Data / contracts

`set_artboard` arguments (strict; unknown key `INVALID_ARGS`):

| Arg | Type | Rule |
| --- | --- | --- |
| `artboardId` | string, required | new id, as today |
| `html` | string, optional | exactly one of `html` / `from` (`""` counts as given) |
| `from` | string, optional | an artboard id on the source page, exact case |
| `fromPageId` | string, optional | page id pattern; only with `from`; default: the copy's page |
| `edits` | array, optional | 1 to `MAX_PATCH_EDITS` `{ find, replace }`, `edit_artboard`'s caps; only with `from` |
| `title`, `viewport`, `width`, `group`, `after`, `pageId`, `rootPath` | as today | defaults as today; nothing taken from the source |

- Copy semantics: the new artboard's HTML is the source's HTML as read (UTF-8 decoded) at call time, lock-free like `readArtboard`, with `edits` applied in order by `edit_artboard`'s rule (each `find` exactly once in the document the edits before it left; `replace` literal). New meta: generation 1, hash of the copied bytes, `title` / `viewport` from args or defaults. The source is never written.
- Refusals, all with nothing written in an indexed project: `INVALID_ARGS` (the XOR and only-with-`from` rules, bad `from` charset, schema, a malformed `fromPageId` naming `fromPageId`), `PAGE_NOT_FOUND` (`fromPageId` or `pageId`), `ARTBOARD_NOT_FOUND` (source missing or case-variant; today's message, naming the `from` id), `FIND_NOT_FOUND` / `FIND_AMBIGUOUS` (edit index, against the source id; tool-neutral copy starting `edits[<i>].find`), `after` not listed (`requireAfterListed`'s code as today), `ARTBOARD_EXISTS` (target id, `from === artboardId` included).
- After the create: `placementError` exactly as 13f1 (artboard exists, not placed).
- Result: unchanged shape (`artboardId`, `generation`, `hash`, `title`, `viewport`, `active`, `panelEnsured`, `frame` or `placementError`, `page`). No new field.
- Accepted race: a user edit to the source landing after the read is not in the copy (the copy is of the bytes read). Comments on the source stay on the source.

## Testing

- Vitest, colocated: step 1 disk test, step 2 contract tests through the real tool handler over a temp workspace (the existing `artboardTools.contract.test.ts` harness), step 3 skill test, step 4 parser assertion.
- Mutation probe (1 to 3, at the end): drop the edit application in `readCopySource`, drop `requireExactHtmlFileName` from `readExactArtboardHtml`, and swap the `createIfFresh` predicate; each must fail one named test.
- No browser test, no F5 check needed for the tool itself; the Cursor IDE manual pass deferred in 14a may run after this item if Bombic wants it (not a gate).
- Live: step 4's run only, with Bombic's yes.

## Notes for the AI

- Shape decision (this spec): `set_artboard({ from })`, not a new `duplicate_frame` tool. It reuses placement, active, panel and result contracts, adds no tool (prompt cache and 14e's slimmer surface), and agents already reach for `set_artboard` to add a frame. Record it in the Notion 0.5.3 page at `/complete`.
- Reuse, never twin (rule 05): `readExactArtboardHtml` (extracted from `rewriteArtboard`), `editsArg` (extracted from `edit_artboard`), `pageIdArgWith` (behind `pageIdArg`), the refusal mapping from `patchArtboard` (extracted, not copied), `createArtboard` and `placeNewFrame` unchanged. Do not add a second artboard-HTML reader.
- `resolveRequestedPage` for the source runs inside the op but outside any lock (it takes the lock only to settle a folder, already settled by `runOnPage`). Never call it inside `withWorkspaceLock`.
- 14b may run in parallel on another worktree. Skill edits land one at a time: rebase onto whichever lands first and re-run `agentSkill.test.ts`.
- `agentSkill.test.ts` guards names and numbers only; the prose in step 3 and the description strings in step 2 are on you.

## Open questions

1. **`move_frame_to_page`.** The plan line says "copy or move it to another page", and the 2026-12-09 decision names `move_frame_to_page`. Recommended: do not build it. A move is `set_artboard({ from, fromPageId, pageId })` then `delete_artboard` on the source, which the skill can say in one line. A real move tool would also have to move the frame's comments across pages (comments live per page with `frameId`), which is new disk work with no evidence of need (the research found copies, not moves). If Bombic wants the tool, it becomes step 3b with its own comment-move contract, and this spec is revised before `/implement`.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":20328,"specSha256":"f9ffcdfdb966840777e2747ad2407d89a061b926f1aad9fefa72a98350ad67a4","branch":"refs/heads/feature/frame-copies","head":"c691c440f94a149b4dcc0212d48c7f85bb79822d","baseRef":"refs/heads/main","baseCommit":"c691c440f94a149b4dcc0212d48c7f85bb79822d","sourceTree":"03630049202e0539eb49bccce6e67bfc307f3493","landing":"local-merge","absentOptional":[]} -->

## Findings

### 14c/F-471 [P3] closed - Unrequested Essentials cuts drop "Disk under .vibeboard/ is the source of truth"

**File:** skills/vibeboard/SKILL.md:18-19
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** to fit the budget the build removed that sentence, the word "complete" and reworded the version/state clause. The fact survives at line 33, but not in the truncation-safe part. The spec does not authorise the cuts; HEAD was at 3,517 of 3,520, so some cut was unavoidable.
**Suggested fix:** restore the SoT clause if F-470's rewrite leaves room; otherwise record the cuts as a spec decision (Bombic's call).
**Resolution:** 2026-12-09: restored "Disk under `.vibeboard/` is the source of truth." as the second sentence of the first Essentials bullet (SKILL.md:18); other Essentials wording tightened, every fact kept, the bench find text untouched; Essentials end at 3,513 of 3,520; agentSkill.test.ts and benchAgents.test.ts pass. P3, no re-review.

### 14c/F-472 [P3] closed - `html ?? ''` silently defaults on an unreachable path

**File:** src/mcp/artboardTools.ts:399
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `beforeResolve` guarantees `html` when `from` is undefined; if that check ever broke, the tool would create an empty artboard instead of failing (rule 04: never silently default).
**Suggested fix:** branch on `html !== undefined` first and keep `from` as the other branch, so no fallback value exists (or throw an invariant error).
**Resolution:** 2026-12-09: the `html ?? ''` fallback is gone: `html !== undefined ? html : await readCopySource(...)` (src/mcp/artboardTools.ts:407-410), no default value; `readExactArtboardHtml` parses the id, so an impossible missing `from` fails loudly; contract tests pass. P3, no re-review.

### 14c/F-473 [P3] closed - `applyArtboardEdits` is module-local; the spec says exported

**File:** src/disk/artboardEditFs.ts:173
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** spec drift only: knip fails an unused export, and nothing outside the module needs it.
**Suggested fix:** amend the spec (step 1, Files) to "module-local"; no code change.
**Resolution:** 2026-12-09: spec step 1 and Files (current-feature.md:40, :80) say `applyArtboardEdits` is module-local (knip fails an unused export); knip passed in `pnpm verify`. P3, no re-review.

### 14c/F-474 [P3] closed - Contract tests miss three spec'd refusals for a copy

**File:** src/mcp/artboardTools.contract.test.ts (the `set_artboard from` refusal table)
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** no row for an existing target id distinct from `from` (`ARTBOARD_EXISTS`), nor for `after` not listed with `from` (`requireAfterListed`); a reorder of `requireAfterListed` after `createArtboard` would pass.
**Suggested fix:** add `{ artboardId: 'hero', from: <other source> }` and `{ from: 'hero', after: 'nope' }` inside the byte-for-byte check.
**Resolution:** 2026-12-09: the `set_artboard from` refusal test seeds `side` and adds `{ artboardId: 'side', from: 'hero' }` → `ARTBOARD_EXISTS` and `{ from: 'hero', after: 'nope' }` → `INVALID_ARGS` (/^after names no artboard/) inside the byte-for-byte check (artboardTools.contract.test.ts:1282, 1301-1302); the contract test passes. P3, no re-review.

### 14c/F-475 [P3] closed - Rule 02 and the code comment call the source resolve "lock-free"; the re-resolve list misses it

**File:** .claude/rules/02-mcp-webview.md (MCP `set_artboard({ from ... })` line and the Disk "Every MCP handler" bullet); src/mcp/artboardTools.ts (comment above `sourcePage`)
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** `resolveRequestedPage` may take the lock briefly to settle a folder; the accurate claim is "outside any lock". The Disk bullet names only `createPage` and `openPage` as contract re-resolves.
**Suggested fix:** say "outside any lock" in both places; add `set_artboard`'s `fromPageId` to the re-resolve list.
**Resolution:** 2026-12-09: rule 02 (lines 18, 31) and the comment above `sourcePage` (artboardTools.ts:399) say "outside any lock"; the Disk bullet's re-resolve list names `set_artboard`'s `fromPageId` source page; check-agent-rules passed in `pnpm verify`. P3, no re-review.

### 14c/F-476 [P3] closed - The skill's PAGE_NOT_FOUND line does not mention `fromPageId`

**File:** skills/vibeboard/SKILL.md (Errors, `PAGE_NOT_FOUND`)
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** an unknown `fromPageId` returns `PAGE_NOT_FOUND`; the line names only `pageId`.
**Suggested fix:** "a `pageId` (or `fromPageId`) the page list does not hold".
**Resolution:** 2026-12-09: the skill's `PAGE_NOT_FOUND` line (SKILL.md:168) says "a `pageId` (or `fromPageId`) the page list does not hold"; agentSkill.test.ts passes. P3, no re-review.

### 14c/F-477 [P3] closed - docs/limits.md Edits line covers only edit_artboard

**File:** docs/limits.md:35
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** `set_artboard`'s copy `edits` share the same caps and the same no-posted-HTML-cap growth note.
**Suggested fix:** add "and `set_artboard`'s copy `edits`" to the line.
**Resolution:** 2026-12-09: docs/limits.md:35 Edits line covers `edit_artboard` and `set_artboard`'s copy `edits` (same caps, same growth note); agentSkill.test.ts passes. P3, no re-review.

### 14c/F-478 [P3] closed - 14c rerun judges two Grok cells despite null records, without naming the rule exception

**File:** blueprint/reference/0.5.3/benchmark.md (§ 14c rerun vs § Win threshold)
**Found:** 2026-12-09 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** the pre-registered rule says a metric with any `null` among a cell's runs is "not judged"; the provider `High Load` failures leave nulls in the merged Grok groups. The subsection explains the cause, and the arithmetic was rechecked and holds, but the exception is not named as one.
**Suggested fix:** one sentence in the subsection: a hand judgement over the 3 completed runs per Grok cell, because report mode would label these cells "not judged".
**Resolution:** 2026-12-09: § 14c rerun (benchmark.md:167) adds that the two Grok verdicts are a hand judgement over the 3 completed runs, an exception to § Win threshold's `null` rule, since report mode labels them "not judged"; doc-only, re-read. P3, no re-review.
