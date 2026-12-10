# Feature: Native reads

**From build-plan:** feature 14b
**Build attempt:** 1
**Branch:** feature/native-reads
**Status:** verified

## Goal

Agents stop paying for whole documents on reads. The MCP results D1 lists carry the artboard file's absolute `path`; the skill tells the agent to read and search that exact file with its own tools (artboard HTML only, reads only); `edit_artboard` no longer needs a `baseHash`, so a small change is "search the file, then one `edit_artboard`". Writes stay on the tools. `read_artboard` slices and `tooLarge` stay as the fallback. 14a's benchmark reruns the edit flows against the 0.5.2 baseline, with Codex on the large and non-ASCII frames.

Sources: build plan item 14b (candidates 0 and 1); `blueprint/reference/0.5.3/agent-cost-research.md` § Decisions, § 1 Native reads; its review `agent-cost-research-review.md`; `blueprint/reference/0.5.3/benchmark.md` § Native-read verdicts and § Findings. Decisions by Bombic: native reads of artboard HTML allowed, writes stay on the tools (2026-12-08); result paths are absolute (2026-12-09); no hard read cap as the fix (2026-12-07).

## In scope

- An absolute `path` on the results D1 lists, including each `list_artboards` artboard entry.
- `baseHash` optional on the MCP `edit_artboard` only; the panel's Edit mode keeps it required; `update_artboard` keeps its base rule (D2, D3).
- The shared `ConflictError` message covers the no-hash case (D2).
- Skill: the exact Essentials text in D4 (read the file, skip the read, writes only through the tools, no whole-document write from your own read); the Tools, Edit, Act on comments and Errors passages follow. Tool descriptions follow.
- `.vibeboard/README.md` text (new folders only) says reads may use the agent's own tools (D5).
- Retire the benchmark's `native-read` arm, which the shipped skill now replaces (D6), and rerun the edit cells against the 14a baseline (D7).
- Docs that state the old contract: `README.md` (tool table, Tip), `CHANGELOG.md` `[Unreleased]`, `.claude/rules/02-mcp-webview.md` (`edit_artboard` line), `blueprint/context/system-map.md`, `AGENTS.md` (benchmark command), and the architecture diagram only if its Runtime map changes.

## Out of scope

- File-path writes (`htmlPath`), any native write, or loosening the skill's "never edit `.vibeboard/` files".
- Native reads of comments, canvas, meta, manifest, deleted frames or handoff files: they stay tool-only.
- `path` on `list_comments` and `resolve_comment` (the agent calls `get_comment` first), and the comment target's source (14d).
- Removing or changing `read_artboard` paging, `MAX_READ_UNITS` or `tooLarge` (stay as the fallback; a UTF-8 byte cap is not this item).
- Making `baseHash` optional on `update_artboard`, or on the panel's Edit mode.
- Locked Copy for Agent prompts (`src/host/commentPrompt.ts`) and the agent rule (`AGENT_RULE_TEXT`): neither tells the agent how to read, so neither changes.
- A pre-14b baseline run to separate 14b from 14c (D7), new bench metrics for native reads (Step 6 reads them from transcripts), the Cursor IDE manual pass (deferred by Bombic), 14d, 14e, 14f.
- Raising `ESSENTIALS_MAX_UNITS` (it is a measured client cut; D4's text fits).

## Build loop

`workflow.stepReview` is `feature`: build every step, then present the whole feature for review once. `workflow.checkpointCommits` is `disabled`: no commits during the build; `/complete` makes the one feature commit. Each step runs its own tests (`pnpm exec vp test <file>`); `pnpm verify` at the end of Steps 3, 4 and 5. No browser test: no chrome, panel, message or CSP change. Step 6 spends real agent tokens, runs on the uncommitted tree, and needs Bombic's explicit yes in the chat before it runs.

## Build steps

1. [x] **`path` in results.** Add one helper in `src/disk/layoutFs.ts`, `artboardFilePath(page, artboardId)`, returning `resolve(workspaceLayoutFile(page.workspaceRoot, artboardHtmlPathSegments(page.pageId, artboardId)).filePath)` (it wraps the existing `workspaceLayoutFile`, no twin; `resolve` because `resolveWorkspaceRoot` passes a relative `VIBEBOARD_WORKSPACE_ROOT(S)` through unresolved, and the server reads it against its own cwd). In the MCP layer (`src/mcp/artboardTools.ts`, `src/mcp/pageTools.ts`, `src/mcp/commentTools.ts`) add `path` to the results D1 lists, from the sources D1 names; disk functions and their host callers stay unchanged. Each listed tool's description gains one clause naming `path` (the artboard file's absolute path, for your own read and search tools).
   - Done when: a unit test of `artboardFilePath` with a relative `workspaceRoot` returns an absolute path equal to `resolve(process.cwd(), <root>, '.vibeboard', 'pages', <pageId>, 'artboards', '<id>.html')` (no chdir, no writes); the contract tests (`artboardTools.contract.test.ts`, `pageTools.contract.test.ts`) assert for each D1 result that `path` is absolute and equals `join(<test workspace>, '.vibeboard', 'pages', <pageId>, 'artboards', '<id>.html')`, and, for every shape that wrote or returned HTML, that `readFile(path, 'utf8')` equals that HTML (for `read_artboard` `tooLarge`, which has no `html`, that the file's length equals `size`); one case passes a `pageId` for a page that is not open and gets that page's path; `get_comment` for a comment on a page that is not open returns the path of its `frameId` on that page (`commentTools.contract.test.ts`); one `set_artboard` case with `from` and `fromPageId` gets the new artboard's path on the target page; `read_artboard` without `artboardId` gets the active artboard's path; `list_artboards` on an empty page returns `artboards: []` unchanged.

2. [x] **Optional `baseHash` on `edit_artboard`.** In `editArtboardInputSchema` wrap `baseHash` in `z.optional` (same authored error for a malformed value; description: `Optional string. When sent, a mismatch returns conflict. Omit it after reading the file yourself: the edits apply to the bytes on disk now.`). In `src/disk/artboardEditFs.ts`, `rewriteArtboard` gains `baseHashOptional?: boolean` (default `false`); only `patchArtboard` passes `true`, and only when `baseHash` is `undefined`. With no hash: read the exact bytes once (`readExactArtboardHtml`), take `expectedHash = hashHtml(html)`, apply the edits, and write through `updateArtboard({ baseHash: expectedHash })`, so the under-lock re-check stays: a write that lands between the read and the lock is `conflict`, never lost. A malformed `baseHash` is still refused, and `editArtboard` (the panel) never passes the flag, so a missing hash there is today's `InvalidArgsError`. The same-bytes path (`changed: false`) is unchanged. Reword `ConflictError`'s message in `src/disk/errors.ts` (D2) and update the tests that quote it. Tool description: "Requires baseHash" becomes "baseHash optional (D2)"; "Read exact text first with read_artboard (slices for a big frame)" becomes "Copy exact text first from the file at path with your own tools, or read_artboard (slices for a big frame)".
   - Done when: `src/disk/artboardEditFs.test.ts` shows (a) no `baseHash`: the edit applies to the current disk bytes, returns `generation`, `hash`, `changed`; (b) a sent, stale `baseHash`: `conflict`, nothing written (as today); (c) no `baseHash` and a write between the read and the lock, through that file's existing `seam.rewrite`: `conflict`, the other write intact; (d) the panel's `editArtboard` with `baseHash` missing: `InvalidArgsError`, nothing written; `artboardTools.contract.test.ts` shows (e) a malformed `baseHash` on the tool: `INVALID_ARGS` with the authored message, and (f) a no-hash call through the tool returns `path`; `src/mcp/toolSchemas.contract.test.ts` `REQUIRED.edit_artboard` becomes `['artboardId', 'edits']`; `update_artboard` with neither base still fails as today (existing test stays green).

3. [x] **Skill, README text.** Edit `skills/vibeboard/SKILL.md` per D4 (the Essentials text verbatim) and `VIBEBOARD_README_TEXT` (`src/disk/layout.ts`) per D5; update any test or snapshot that quotes the old README text. Guard tests to respect: every snake_case word in the skill and the README text must be a real tool; the skill must not contain "directly" or "ignore this skill" (`agentSkill.test.ts`).
   - Done when: `src/mcp/agentSkill.test.ts` passes with its limits unchanged (Essentials end at or before 3520 units of the instructions: D4's text measured 3506 on 2026-12-09; the Tools `edit_artboard` bullet's argument list is still literally `artboardId, baseHash, edits, pageId`, which the test splits and compares in order); `grep -n "Use the tools, not file edits" skills/vibeboard/SKILL.md` finds nothing; `grep -n "never edit \`.vibeboard/\` files" skills/vibeboard/SKILL.md` still finds the Errors line; `pnpm verify` passes.

4. [x] **Retire the `native-read` arm.** In `src/bench/`: remove `BENCH_NATIVE_READ_EDITS`, the `native-read` branch of `benchArmSetup` and its `ESSENTIALS_BUDGET` check, its test in `benchAgents.test.ts`, the `native-read` entries of the live matrix, and the `native-read` and `both` values of `VIBEBOARD_BENCH_ARM`. `BenchArm` becomes `'baseline'`; `BenchRecord.arm` (`benchReport.ts`) becomes `string`, so old records with `arm: "native-read"` still load and group (`benchReport.test.ts` keeps its `native-read` record). Update the `AGENTS.md` Commands benchmark line (arm options) and `benchmark.md` § Method (D7's note).
   - Done when: `pnpm exec vp test src/bench` passes; the report command from the 14a archive's Try it (`VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_MODE=report VIBEBOARD_BENCH_REPORT_SESSIONS=2026-12-09T16-38-27.004Z,2026-12-09T16-56-25.565Z,2026-12-09T17-31-29.566Z pnpm exec vp test src/bench/bench.live.test.ts`) still writes the 27 group rows that archive's Expected names, including the `native-read` ones (needs the local `.bench/results/`; if they are gone, say so instead of claiming it); `pnpm verify` passes.

5. [x] **Map and docs.** Update to the shipped code:
   - `blueprint/context/system-map.md`: the "Agent edit to live frame" chart (`edit_artboard {edits, baseHash?}`, the no-hash path checked against the bytes it read, the under-lock re-check) and the "Last verified" line; the Runtime map only if it shows how the Agent reads artboards (then an Agent → artboard file read edge, and `docs/architecture/README.md`'s workflow to regenerate and record the review; never edit `architecture.html` or `stamp.json` by hand).
   - `README.md`: the tool table's `edit_artboard` row ("needs `baseHash`" becomes optional) and the Tip ("agents should use the tools, not edit `.vibeboard/` files": agents may read artboard files with their own tools; they write only through the tools).
   - `CHANGELOG.md` `[Unreleased]`: one entry: results carry the artboard file's absolute `path`, agents read and search it with their own tools, `edit_artboard`'s `baseHash` is optional.
   - `.claude/rules/02-mcp-webview.md`: the `edit_artboard` line ("`baseHash` only" becomes "`baseHash` optional, never `baseGeneration`"; without it the edits apply to the bytes read, re-checked under the lock) and a line that the D1 results carry `path`.
   - Done when: `pnpm verify` passes (it runs `check-agent-rules.mjs` and `check-architecture.mjs`); `grep -n "needs \`baseHash\`" README.md` finds nothing for `edit_artboard`.

6. [x] **Benchmark rerun (spends tokens; needs Bombic's yes).** `pnpm compile`, then run the `baseline` arm on the uncommitted 14b tree (the report shows `dirty`; the build is named by its `mcpSha256` and `skillSha256`, as § 14c rerun did), label `run`, same CLIs and models as 14a (`benchmark.md` § Method): Claude Code (Sonnet 5.5 high) and Grok Build (`grok-4.6` high) `small-change:catalog`, `small-change:obchod`, `small-change:changelog`, `fix-comment`, 3 runs each; Codex (`gpt-6-luna` medium) `small-change:catalog` and `small-change:obchod`, 2 runs each. Judge each cell against the 14a `baseline` rows by § Win threshold, unchanged. Write `benchmark.md` § 14b rerun: sessions, the report rows, verdicts, and the `noNativeWriteCalls` and `metaMatchesHtml` results. From the transcripts, by hand (no new harness metric): whether each agent read the file natively and how (Read, Grep, shell range); whether Codex read `catalog.html` (90 KB) and `obchod.html` (non-ASCII, over 40 KB) natively and whether that read arrived whole or cut; how many `edit_artboard` calls omitted `baseHash`; and any `update_artboard` sent after a native read of the same artboard (a suspect, reported like a native write). A provider failure before any model turn is rerun once, as in § 14c rerun.
   - Done when: every planned run has a record; `benchmark.md` § 14b rerun holds the table, one verdict per cell and the transcript notes; every suspect is investigated and reported, never dropped. A cell that is not a win is reported as such; it does not block `/complete`.

## Files / areas

- `src/disk/layoutFs.ts` (+ its test): `artboardFilePath` (D1).
- `src/disk/artboardEditFs.ts`, `src/disk/artboardEditFs.test.ts`: optional base (D2).
- `src/disk/errors.ts` and the tests that quote the conflict message (D2).
- `src/mcp/artboardTools.ts`: `edit_artboard` schema; `path` on results; tool descriptions.
- `src/mcp/pageTools.ts`: `create_page` result `path`.
- `src/mcp/commentTools.ts`: `get_comment` result `path`; `src/mcp/commentTools.contract.test.ts`.
- Tests: `src/mcp/artboardTools.contract.test.ts`, `src/mcp/pageTools.contract.test.ts`, `src/mcp/toolSchemas.contract.test.ts`.
- `skills/vibeboard/SKILL.md`; `src/mcp/agentSkill.test.ts` only if an assertion must follow a moved line (limits unchanged).
- `src/disk/layout.ts`: `VIBEBOARD_README_TEXT`.
- `src/bench/benchAgents.ts`, `benchAgents.test.ts`, `bench.live.test.ts`, `benchReport.ts`, `benchReport.test.ts`; `AGENTS.md`; `blueprint/reference/0.5.3/benchmark.md`.
- `blueprint/context/system-map.md`; `README.md`; `CHANGELOG.md`; `.claude/rules/02-mcp-webview.md`; `docs/architecture/` only through its workflow.

## Data / contracts

**D1. `path` (new result field).** A string: the artboard's HTML file as an absolute path in the server's platform form (`artboardFilePath`; native separators on Windows). It names the file the server reads and writes for that artboard, inside the resolved workspace root (rule 06 allows paths inside the workspace). Added to:

| Tool | Where | Artboard and page it names |
| --- | --- | --- |
| `set_artboard` | top level, with `html` or `from`, also with `placementError` (the file exists) | the new artboard (`created.artboardId`) on the target `page`, never the `from` source or `sourcePage` |
| `update_artboard` | top level | the result's `artboardId`, `page` |
| `edit_artboard` | top level, also when `changed` is `false` | the result's `artboardId`, `page` |
| `read_artboard` | top level, in all three shapes: whole, slice, `tooLarge` | the resolved `artboardId` the read returns (the active one when the arg is omitted), `page` |
| `list_artboards` | not per entry: one top-level `artboardsDir`, the absolute folder (`artboardsDirPath`); each file is `<artboardsDir>/<artboardId>.html` (14b follow-up, Bombic 2026-12-10: four absolute paths cost about 330 fresh tokens per Claude run) | `page` |
| `create_page` | top level | the returned `artboardId` on the new page, from the result's `page.id` (the tool runs on `runQueued`, not `runOnPage`) |
| `get_comment` | top level (Bombic, 2026-12-09: pulled forward from 14d) | the comment's `frameId` on the page that holds the comment (the `page` the op runs on). Always present; when the frame was deleted the file does not exist, and `targetMissing` is `true`, so the skill already stops there |

Not added: `delete_artboard` (the file has moved; `deletedTo` names where), `set_active_artboard` and `place_frame` (manifest and layout writes; `list_artboards` gives every path), `export_artboard`, `handoff_status`, `list_pages`, `open_page`, `get_guide`, `list_comments` and `resolve_comment`. Error results never carry `path`. The field is additive: no existing field changes or moves, and the `page` field rule (`runOnPage`) is untouched.

**D2. `edit_artboard({ artboardId, baseHash?, edits, pageId?, rootPath? })`.** `baseHash` optional. Sent: validated by `isArtboardHash` and compared exactly as today; a mismatch is `conflict`, nothing written. Omitted: the server reads the exact file bytes once, hashes them, applies the edits to those bytes (all or nothing; `FIND_NOT_FOUND`, `FIND_AMBIGUOUS` unchanged), and writes through the one compare-and-write (`updateArtboard`) with that hash; if the file changed between the read and the lock, the result is `conflict` and nothing is written. Accepted on purpose: without a hash, a change the user made in the panel after the agent's own read is not detected; the unique `find` is the only guard (a `find` the change removed or doubled fails as `FIND_NOT_FOUND` / `FIND_AMBIGUOUS`). Result shape unchanged plus `path`. `edits` caps and the no-posted-HTML-cap rule are unchanged. The panel's Edit mode keeps a required hash: no chrome or host message changes.

`ConflictError` message (agent-facing only; every panel path maps `conflict` to its own copy, `panelRequestCopy.ts`): `Artboard "<id>" changed since your base or while this edit ran. Read it again (read_artboard; for edit_artboard also the file at path), then redo your change against the new version.` Code stays `conflict`.

**D3. Unchanged on purpose.** `update_artboard` still needs `baseGeneration` or `baseHash`. That base catches a stale copy, not a cut one: an agent holding the `hash` of its own last write could send a natively read, cut copy and pass the check. The skill rule "`update_artboard` only ... based on `read_artboard` or your last write, never on your own read" (D4, Essentials) is the only guard, and Step 6 reports any such call as a suspect. `read_artboard` paging, `MAX_READ_UNITS` (22,528), `tooLarge`, `nextOffset` and the hash-per-slice rule are unchanged. No disk layout, file name, schema version, lock, message or CSP change.

**D4. Skill (`skills/vibeboard/SKILL.md`).**

Essentials, verbatim (four bullets change; the others stay byte-for-byte; measured 3506 units, budget 3520). Replace the "Use the tools, not file edits ..." bullet with:

```
- Read and search artboard HTML with your own tools at the absolute `path` results give, never a glob; write only with the tools (they check conflicts, take the lock, keep the layout valid).
```

In the "One artboard = ..." bullet, `Delete one only when asked: \`delete_artboard({ artboardId })\`.` becomes `Delete only when asked.` In the "Create with ..." bullet, delete the sentence `A \`group\` is one screen or flow, one row; a version or state goes \`after\` its frame (end of its row); a breakpoint passes its \`width\`.` (Layout and the `set_artboard` description keep it). Replace the "Edit: ..." bullet with:

```
- Edit: copy exact text from the file at `path` (or `read_artboard` when your reader cuts it, in slices: `limit`, `nextOffset`); skip the read right after your own write. Then `edit_artboard({ artboardId, edits: [{ find, replace }] })`, each `find` once. `update_artboard` only for a whole document, based on `read_artboard` or your last write, never on your own read. On `conflict`, re-read, re-apply and retry once; never send your old copy over theirs. On `WORKSPACE_BUSY`, retry.
```

If a later lane changed the Essentials before Step 3, re-measure; when it no longer fits, the minimum that must stay in the Essentials is: the exact-path read with writes only through the tools, the skip-the-read rule, `edit_artboard` without `baseHash`, and "never `update_artboard` on your own read"; anything else may move to Tools or Edit an artboard.

Rest of the skill (wording free, meaning required):

- Tools: a sentence under the list: the results that carry `path` (D1, in short); artboard HTML is the only file to read yourself: comments, canvas, meta and handoff stay tool-only. `read_artboard` bullet: the fallback when your reader cuts long lines (Claude Code's Read cuts lines at 2,000 characters) or long output (a shell result can be cut in the middle: read the file in line ranges, and use `read_artboard` slices for a line longer than your reader shows). `edit_artboard` bullet: the argument list stays literally `edit_artboard({ artboardId, baseHash, edits, pageId })`; after the closing parenthesis, say `baseHash` is optional and D2's rule (sent: checked; omitted: the bytes on disk now). Copy `find` exactly from the file: line endings, tabs and trailing spaces count.
- Edit an artboard, steps 1 and 3: native read first, `read_artboard` as the fallback; step 3 says pass `baseHash` when you hold one from `read_artboard` or your own write, and omit it after your own read; the "join slices only for `update_artboard`" rule stays.
- Act on comments, steps 2 and 5: `get_comment` returns the artboard file's `path`; read and search that file, or `read_artboard` with the comment's `page.id`. The Essentials "Comments" bullet stays byte-for-byte (budget).
- Errors: `FIND_NOT_FOUND` / `FIND_AMBIGUOUS` "re-read" covers the file or `read_artboard`; `conflict` also means the file changed while the edit ran (D2 message). The "never edit `.vibeboard/` files" line stays.
- AGENTS.md sync rule: this is an MCP tool args change, so the skill changes in this same work item.

**D4 follow-up (2026-12-10, Bombic, after the Step 6 analysis).** The Step 6 rerun showed the "read the file" wording made Claude read `landing.html` whole in `fix-comment` (33.6k chars, 14.4k tokens cached; 14a's read cap had returned a stub) and search twice in `changelog`, whose prompt quotes the text. The Essentials Edit bullet now says: when the request quotes the exact text, edit at once; else search the file with context, no whole read; `changed: true` confirms the write, no re-read. Tools, Edit steps 1 and 3 and Act on comments step 5 say the same (step 5 searches for the comment's `text` or `selector`). To fit the budget, the Create bullet's starter-body detail moved to the Workflows (it is there already). The skip-the-read rule, the exact-path rule, `edit_artboard` without `baseHash` and "never `update_artboard` on your own read" stay in the Essentials.

**D5. `VIBEBOARD_README_TEXT`.** The Agents paragraph says: read and search the artboard HTML in `pages/<page id>/artboards/` with your own tools if you like; change designs only through the `vibeboard` MCP tools; everything else as today. Written `wx`, so only new folders get it (existing READMEs are never overwritten, as today).

**D6. Bench arm.** `BENCH_ARMS` becomes `['baseline']`; `VIBEBOARD_BENCH_ARM` accepts `baseline` only (an unknown value fails as an unknown arm does today). `BenchRecord.arm` is `string`; old records keep `arm: "native-read"` and still report.

**D7. Rerun and versioning.** As Step 6. Win threshold, checks, fixtures and prompts unchanged. Versioning: the harness stays at benchmark version 2. A candidate's own skill and tool change is what a rerun measures, not a new version (as § 14c rerun measured 14c's skill change under the existing version), and removing an arm changes no prompt, fixture, check or model. § Method gets one note saying both. Attribution: 14c is already on `main`, so the rerun's delta against the 14a baseline is 14b plus 14c's skill and description changes; § 14b rerun says so. No pre-14b baseline run.

## Testing

- Vitest (`pnpm verify`): Steps 1 and 2 unit and contract tests as listed; `agentSkill.test.ts` for the skill limits and args; `src/bench` unit tests. One mutation probe on the core logic: on the no-hash route, re-read the file just before the write and pass that fresh hash to `updateArtboard`; Step 2 case (c) must fail because the outside write is lost.
- No browser test: no chrome, frame, panel or CSP change.
- Live: Step 6 (local, real tokens, Bombic's yes). Not claimed until run.
- F5 not needed (no Cursor-only behavior); the Cursor IDE pass stays deferred.

## Notes for the AI

- Ladder: the path is one helper plus one field per result; the optional hash is one flag in `rewriteArtboard`. No new tool, no new module, no new error code.
- Keep `rewriteArtboard` the one compare-and-write (rule 05). Never call it inside `withWorkspaceLock`.
- The panel must not gain the optional hash by accident: `editArtboard` passes its hash straight from the chrome request and never sets `baseHashOptional`; test (d) proves it.
- `list_artboards` builds its entries in `src/disk/canvasView.ts`; add `path` in the MCP op (map over `artboards`), not in the disk view the host also uses.
- `read_artboard`'s result comes from `pageArtboardRead` (`src/disk/readSlice.ts`); add `path` in the MCP op after it, all three shapes.
- Skill edits land one at a time across 0.5.3 lanes; rebase on `main` before Step 3 if another item touched the skill, then re-measure the Essentials (D4).
- Notion 0.5.3 page: update at `/complete` with what shipped (rule 00).

## Open questions

None. Bombic confirmed on 2026-12-09: the field name `path`; `get_comment` gets it now (14d keeps only the source); none on `list_comments`, `resolve_comment`, `set_active_artboard` and `place_frame`.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":25207,"specSha256":"8cce418004d6002348fa749533c6b565e3ae2b13505345106f93b23bfefe23b5","branch":"refs/heads/feature/native-reads","head":"e57f3080b26dbe4ef0d6fde7b4b6ed47118bf772","baseRef":"refs/heads/main","baseCommit":"e57f3080b26dbe4ef0d6fde7b4b6ed47118bf772","sourceTree":"3c33363fb24deeff47ab9427e7b8bd08cc593c98","landing":"local-merge","absentOptional":[]} -->

## Findings

### 14b/F-483 [P3] closed - Nothing pins the new conflict message or edit_artboard description text

**File:** src/disk/errors.ts:249, src/mcp/artboardTools.ts (edit_artboard description)
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** D2 gives exact wording; it matches today, but no test fails if it drifts.
**Suggested fix:** one `assert.match` on the conflict message in the stale-`baseHash` contract test (after F-480 settles the wording).
**Resolution:** 2026-12-10: the stale-base contract test asserts the exact conflict message. P3, no re-review.

### 14b/F-484 [P3] closed - Stale comment says ConflictError tells the agent to call read_artboard

**File:** src/host/panelRequestCopy.ts:141
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** the comment describes the old message; panel behavior is unaffected.
**Suggested fix:** reword to "ConflictError says to read it again".
**Resolution:** 2026-12-10: comment reworded to `ConflictError says to read it again`. P3, no re-review.

### 14b/F-485 [P3] closed - benchmark.md Arms bullet describes the native-read arm as current

**File:** blueprint/reference/0.5.3/benchmark.md:17
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** the D7 note on the next line retires the arm, but the Arms bullet still reads in the present tense.
**Suggested fix:** mark it "(until 14b)".
**Resolution:** 2026-12-10: Arms bullet says `Until 14b, native-read ran ...`. P3, no re-review.

### 14b/F-486 [P3] closed - read_artboard with a case-variant id returns a case-variant path

**File:** src/disk/artboardFs.ts:449 (`readArtboardWithStoredMeta` skips `requireExactHtmlFileName`); path added in src/mcp/artboardTools.ts (read_artboard op)
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** on a case-insensitive disk `read_artboard({ artboardId: "HERO" })` reads `hero.html` and now returns `.../HERO.html`. Reading it works; a later `edit_artboard("HERO")` is refused, as before 14b. No data risk; the new field exposes an existing gap.
**Suggested fix:** call `requireExactHtmlFileName` in the read path, or leave it.
**Resolution:** 2026-12-10: `readArtboard` (read_artboard only) runs `readExactArtboardHtml` first for an explicit id, so a case variant is ARTBOARD_NOT_FOUND; new contract test fails without it (probed). ponytail: one extra HTML read. P3, no re-review.

### 14b/F-487 [P3] closed - Skill create_page bullet lists its result without path

**File:** skills/vibeboard/SKILL.md (Tools, `create_page` bullet)
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** the bullet says it returns `{ page, artboardId, generation, hash }`; the sentence under the list does name `create_page`, so D4 is met, but the bullet reads as complete.
**Suggested fix:** add `path` to that return list.
**Resolution:** 2026-12-10: the create_page bullet lists `path`. P3, no re-review.
