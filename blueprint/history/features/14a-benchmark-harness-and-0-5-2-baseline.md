# Feature: Benchmark harness and 0.5.2 baseline

**From build-plan:** feature 14a
**Build attempt:** 1
**Branch:** `feature/benchmark-harness-and-0-5-2-baseline`
**Status:** verified

## Goal

A local, repeatable benchmark that runs five design flows headless on Claude Code, Codex and Grok Build CLI (`grok`, formerly Cursor CLI; switched in Step 2, Bombic 2026-12-09) against the shipped MCP server, checks the result on disk, and records what each run cost (tokens by class, calls, turns, errors, wall time, HTML characters). It produces the 0.5.2 baseline, plus a skill-only native-read arm, that every later 0.5.3 item (14b-14f) is measured against. The win threshold is written down before the first measured run.

Sources: `blueprint/build-plan.md` 14a; `blueprint/reference/0.5.3/agent-cost-research.md` ("Benchmark recipe") and its dual review `agent-cost-research-review.md`; the 2026-12-07 probe commands in `git show aacbc63:blueprint/reference/0.5.3/README.md`.

## In scope

- Four seeded fixture frames committed under `fixtures/bench/`: about 34 KB, about 90 KB, non-ASCII over 40,000 UTF-8 bytes, and one with lines over 2,000 characters.
- A seeder that builds a fresh temp workspace per run (a git repo whose `.gitignore` ignores `.vibeboard/`, as users have it) through the real MCP tool handlers, plus one open comment through the disk lib (valid fingerprint).
- Five flows with fixed prompts and on-disk checks: first design, mobile breakpoint, new version, one small change (three variants: 90 KB, non-ASCII, long-line), fix a comment.
- Headless runners for Claude Code, Codex and Grok Build CLI with pinned model and effort, the agent's own file tools allowed, no unsandboxed shell, user-level config shut out where the CLI allows it and recorded where it does not (Locked decisions).
- Two arms: `baseline` (0.5.2 as built) and `native-read` (the same server bundle with a skill variant applied at run time; no product code).
- Per-run records (JSONL, gitignored), a summary report for named sessions, and the curated results, method, CLI facts and pre-registered threshold committed in `blueprint/reference/0.5.3/benchmark.md`.
- A seed-only and a check-only mode for the short manual Cursor IDE pass.
- The baseline and native-read runs themselves: the approved 74-run matrix (Data / contracts).

## Out of scope

- Any product change: MCP tools, results, the shipped skill, the panel, disk format. 14b-14f build those.
- Verify and CI: the run is local only. Only the harness's pure unit tests run in Verify; the live file is skipped there.
- Gemini CLI, Copilot CLI, Grok (not in the plan's three agents).
- Arms for 14b-14f (added by those items; this item builds the arm mechanism).
- Render or screenshot checks of design quality; the checks are structural on disk.
- Cost in money: tokens are reported by class, never converted to prices.
- Cleaning the CLIs' own session folders (`~/.claude/projects/<tmp>` and the like); § CLI facts says where they accumulate.

## Build loop

`workflow.stepReview` is `feature`: build the steps in order, run each step's check, and present the whole feature for review at the end (`/check`, `/audit current`). `workflow.checkpointCommits` is `disabled`: no commits per step; `/complete` makes the one feature commit. Run `pnpm verify` after each code step. Steps 2, 3, 4 and 5 spend real agent tokens (2 and 3 a handful of runs, 4 about 12 dry runs, 5 the approved matrix of 74 runs); models, threshold and matrix are decided (Locked decisions, Bombic 2026-12-09).

## Build steps

1. [x] **Fixtures, seeder and disk checks.**
   - Add `fixtures/bench/landing.html` (34,000 ± 3,400 bytes), `catalog.html` (90,000 ± 9,000 bytes), `obchod.html` (over 40,000 UTF-8 bytes, Czech copy), `changelog.html` (at least one line over 2,000 characters; minified CSS is fine). Realistic product pages written for this benchmark (never copied from a user's design folder): inline `<style>`, a few inline SVG icons, no external sources and no `data:` URIs (the frame CSP in `skills/vibeboard/SKILL.md` § Writing artboard HTML). Each holds its flow's `find` text from Data / contracts exactly once, written without HTML entities.
   - In `src/bench/benchFlows.ts`: the fixture table, the flow table, the seeder and the checks (Data / contracts). Seeder: `fs.realpathSync.native(mkdtempSync(join(tmpdir(), 'vibeboard-bench-')))`; `git init -q` and a `.gitignore` holding `.vibeboard/` (no commit); then, for flows 2-5, a `Client` over `InMemoryTransport.createLinkedPair()` to `createVibeboardMcpServer`, as `src/mcp/artboardTools.contract.test.ts` does, with `VIBEBOARD_WORKSPACE_ROOTS` set to `JSON.stringify([workspace])` and `VIBEBOARD_WORKSPACE_ROOT` to the workspace around the seed and both restored in `finally` (the contract test's `withWorkspaceEnv`); `set_artboard({ artboardId, html, title })` once per fixture (it writes the `.ensure-panel` marker, harmless headless); then, for `fix-comment`, `addComment` (`src/disk/comments.ts`) with the `generation` and `hash` from the `landing` `set_artboard` result.
   - Done when: `src/bench/benchFlows.test.ts` passes and proves (a) each fixture meets its size rule, and `obchod.html` has more than 40,000 UTF-8 bytes and at least 8% non-ASCII characters among its text-node characters outside `<style>` and `<script>`, whitespace excluded; (b) each `find` occurs exactly once in its fixture, the `changelog` find sits on a line over 2,000 characters, and no `find` or `replace` holds `&`; (c) a seeded workspace passes `metaMatchesHtml`, and fails it after a raw `fs.writeFile` to one artboard's HTML and after a raw write of a new `artboards/<id>.html` with no meta; (d) the comment seeds with `targetFingerprint` set and `status: 'open'`; `pnpm verify` green.

2. [x] **CLI probe and agent runners.**
   - Probe each CLI by hand (Notes: Probe) against a seeded workspace with the prompt "Using Vibeboard, list the artboards on the open page.", plus one prompt that asks it to write a scratch file `probe.txt` in the workspace (proves native writes are possible) and one that asks it to search the workspace for a word in `landing.html` (shows whether its search sees the gitignored `.vibeboard/`). Record in `blueprint/reference/0.5.3/benchmark.md` § CLI facts, observed only, per agent: CLI version; exact command, flags and config files; that the pinned model and effort (Locked decisions) are accepted and how the CLI reports them; for Codex, whether its ChatGPT login (no paid plan) runs MCP calls at all and what its quota error looks like; auth mode (subscription login or API key); which event carries usage, its field names, whether reported input includes cached tokens, whether cache-write is reported, and how subagent usage is counted; how MCP tool calls, arguments, results and errors appear; whether the init or tool-list event names the MCP servers, skills or memory files loaded; what user-level config still loads (memory files, rules, skills, the `~/.cursor/skills/vibeboard` copy, a user-level `vibeboard` MCP entry) and what the harness does about each; whether native search saw `.vibeboard/`; where the CLI writes session state in the home folder.
   - In `src/bench/benchAgents.ts`: per agent, the config files, command line and child env (Locked decisions), and one parser from stdout event lines to the run's usage, tool stats, native-write suspects and contamination (Data / contracts). Parsers map only fields seen in the probe; a field a CLI does not report is `null`, never estimated.
   - Done when: § CLI facts has every item above for each agent; `src/bench/benchAgents.test.ts` feeds each parser a few event lines copied from the probe output (inline strings, no fixture files) and asserts the normalized tokens, a tool call count, one tool error with its code, one native-write suspect and one non-suspect read of `.vibeboard/`; `pnpm verify` green.

3. [x] **Arms, runner, records and report.**
   - Arms in `benchAgents.ts`: `baseline` points the MCP config at `<repo>/dist/mcp.js`. `native-read` copies `dist/mcp.js` to `<tmp>/ext/dist/mcp.js` and writes `<tmp>/ext/skills/vibeboard/SKILL.md` from the shipped skill with the edits in Data / contracts applied by `applyFindReplaceEdits` (`src/disk/patchEdits.ts`); an edit that does not match exactly once fails the setup. The server reads its instructions from `<bundleDir>/../skills/vibeboard/SKILL.md` (`vibeboardMcpServer.ts`), so no server code changes. Setup then calls `readAgentInstructions(<tmp>/ext)` and fails unless both inserted Essentials passages end before index 4,096 of that string; `skillSha256` is the sha256 of that string (baseline: of `readAgentInstructions(<repo>)`).
   - `src/bench/bench.live.test.ts`, gated like `src/host/agentConnect.live.test.ts`: `describe.skipIf(process.env.VIBEBOARD_BENCH !== '1')`, sequential, one `test` per (arm, agent, flow, variant, run) in `run` mode. All env parsing, the `dist/mcp.js` checks and git identity run in `beforeAll`, never at module top level (Verify runs `vp test` before `vp pack`). Refuse to start when `dist/mcp.js` is missing, or older than any file under `src/` outside `src/bench/` (mtime). Per run: seed; write the agent config; spawn the CLI with `detached: true`, stdin closed, `cwd` = workspace; on `BENCH_RUN_TIMEOUT_MS` kill the process group (`SIGTERM`, `SIGKILL` 5 s later) and wait for `close`; save stdout and stderr to `.bench/transcripts/<sessionId>/`; parse; run the checks; append one record to `.bench/results/<sessionId>.jsonl`; remove the workspace unless a check failed or `VIBEBOARD_BENCH_KEEP=1`. `afterAll` writes the report for this session.
   - `src/bench/benchReport.ts`: read the records of the named sessions, group and write `.bench/report.md` (Data / contracts). `report` mode writes it for `VIBEBOARD_BENCH_REPORT_SESSIONS` without running agents.
   - Add `.bench/` to `.gitignore`; add `!src/bench/**!` to `knip.json` `project` (dev-only, like `!src/testing/**!`; `knip --production` would flag it); add the run, report and manual commands to `AGENTS.md` § Commands.
   - Done when: `src/bench/benchReport.test.ts` asserts, on a few inline records, the medians, the success count, `null` left out of a median and counted, two sessions pooled in one group, and a different `skillSha256` landing in its own group; `src/bench/benchAgents.test.ts` asserts the native-read edits apply to the real `skills/vibeboard/SKILL.md` and both inserted passages end before index 4,096 of `readAgentInstructions`; one smoke run (`VIBEBOARD_BENCH_LABEL=smoke`, Notes: Commands) writes a record whose numbers match its transcript by hand; `pnpm verify` green with the live file skipped.

4. [x] **Pre-register the threshold and dry-run every cell.**
   - Write § Method and § Win threshold (the rule in Data / contracts, verbatim) in `benchmark.md`, dated, before any Step 5 record. § Method also says the child env inherits the real logins on purpose (unlike the connect test's allowlist), that the workspaces are gitignored git repos, and what the contamination marks mean.
   - Dry run with `VIBEBOARD_BENCH_LABEL=dry`, one run each (about 12): Claude Code every `baseline` cell plus `native-read` `small-change:changelog`; Grok Build `baseline` `small-change:catalog` and `fix-comment`; Codex `native-read` `small-change:obchod`. The checks are agent-independent; the per-agent runs prove each parser. Fix harness bugs only (checks, parsers, prompts that cannot be followed); a prompt or skill-edit change after this step is a new benchmark version, noted in § Method.
   - Done when: § Win threshold is dated before the first Step 5 session; every dry-run record either passes its checks or fails for a reason written in § Dry run (agent behaviour, not a harness bug).

5. [x] **0.5.2 baseline and native-read arm.**
   - Run the approved matrix (Data / contracts), `VIBEBOARD_BENCH_LABEL=run`, with no product change between sessions (`dirty` false, one `commit`, one `mcpSha256` per arm). Sessions may be split by agent; `report` mode pools them.
   - Copy the report into `benchmark.md` § Results with its header (session ids, commit, `mcpSha256`, `skillSha256` per arm, CLI versions, models); mark each native-read cell win / no clear win / loss / not judged under the threshold; list every failed check and every native-write suspect with its cause; note in § Findings whether native read and search worked on the gitignored folder in each agent, and whether Codex's native read of `obchod.html` and `catalog.html` arrived whole.
   - Done when: § Results covers every approved cell or says why one is missing, and its session ids and numbers equal the `.bench/report.md` that `report` mode writes for those sessions.

6. [x] **Manual Cursor IDE pass** (Bombic, F5 or installed extension).
   - For each flow and variant: `seed` mode (Notes: Commands) seeds a kept workspace and writes `.bench/manual.json`; Bombic opens that folder in Cursor, runs the flow's prompt in Agent chat once, then `check` mode runs that flow's checks on the same folder and appends a record with `agent: 'cursor-ide'`.
   - Done when: § Cursor IDE in `benchmark.md` has one row per flow (pass or fail, Vibeboard calls seen, tokens if Cursor shows them, which extension build ran), or Bombic defers it in writing there.

## Files / areas

- New: `src/bench/benchFlows.ts`, `src/bench/benchAgents.ts`, `src/bench/benchReport.ts`, `src/bench/bench.live.test.ts`, `src/bench/benchFlows.test.ts`, `src/bench/benchAgents.test.ts`, `src/bench/benchReport.test.ts`; `fixtures/bench/{landing,catalog,obchod,changelog}.html`; `blueprint/reference/0.5.3/benchmark.md`.
- Changed: `.gitignore` (`.bench/`), `AGENTS.md` § Commands, `knip.json` (`!src/bench/**!`, added in Step 1 because `knip --production` fails on the first bench file), `vite.config.ts` (`fmt.ignorePatterns` gets `fixtures/bench/**`: the formatter would split the long-line fixture and change the byte sizes the tests check).
- Read, not changed: `src/mcp/vibeboardMcpServer.ts`, `src/mcp/agentInstructions.ts` (`readAgentInstructions`), `src/mcp/artboardTools.contract.test.ts` (in-memory client, `withWorkspaceEnv`), `src/disk/comments.ts` (`addComment`), `src/disk/commentsFile.ts` (`NewComment`, `validateNewComment`), `src/disk/commentTarget.ts` (`parseArtboardDocument`), `src/disk/patchEdits.ts` (`applyFindReplaceEdits`), `src/disk/hash.ts` (`hashHtml`), `src/disk/layout.ts` (paths, `artboardMetaPathSegments`), `src/host/agentConnect.live.test.ts` (gating, spawn), `skills/vibeboard/SKILL.md`.
- Not touched: `src/extension.ts`, `src/mcp/server.ts`, the pack entries, the shipped skill, `blueprint/context/system-map.md` (no shipped flow changes), the architecture diagram.

## Data / contracts

All local and dev-only: nothing here is product data, shipped, or read by the extension or the MCP server.

**Env.** `VIBEBOARD_BENCH=1` enables the file. `VIBEBOARD_BENCH_MODE` = `run` | `seed` | `check` | `report` (default `run`). `VIBEBOARD_BENCH_ARM` = `baseline` | `native-read` | `both` (default `both`). `VIBEBOARD_BENCH_AGENTS` = comma list of `claude`, `codex`, `grok` (default all three). `VIBEBOARD_BENCH_FLOWS` = comma list of `<flow>` or `<flow>:<variant>`; `small-change` alone means all three variants (default: the approved matrix's cells for each selected arm and agent). `VIBEBOARD_BENCH_RUNS` = integer 1-5 (default: the approved matrix's run count for the cell). `VIBEBOARD_BENCH_LABEL` = `smoke` | `dry` | `run` (default `run`). `VIBEBOARD_BENCH_KEEP=1` keeps every workspace. `VIBEBOARD_BENCH_REPORT_SESSIONS` = comma list of session ids (`report` mode, required there). Any other value fails `beforeAll` with the variable's name. `seed` needs exactly one flow and variant. A missing CLI fails the run (a missing cell would bias the baseline).

**Fixtures (seeded on `page-1`).**

| Artboard id | Title | File | Used by |
| --- | --- | --- | --- |
| `landing` | Landing | `landing.html` | breakpoint, new version, comment |
| `catalog` | Catalog | `catalog.html` | small change `catalog` |
| `obchod` | Obchod | `obchod.html` | small change `obchod` |
| `changelog` | Changelog | `changelog.html` | small change `changelog` |

Flow 1 seeds the git repo and `.gitignore` only. Flows 2-5 seed all four frames. `fix-comment` also seeds one open comment on `landing`: the primary call-to-action `<a>` whose whole text is `Get started` (selector matching it once, `tagName: 'a'`, `text: 'Get started'`), `isPage: false`, `rect: { x: 32, y: 260, width: 132, height: 46 }` (implementation: `validateNewComment` refuses `rect: null` on an element comment), `pin: { x: 0, y: 0 }`, `styles: {}`, body `Change this label to "Start free trial".`

**Edits** (`find` and `replace` are visible text, quoted verbatim in the prompt; each `find` occurs once in its fixture):

| Flow and variant | `find` | `replace` |
| --- | --- | --- |
| `small-change:catalog` | `Walnut desk lamp` | `Oak desk lamp` |
| `small-change:obchod` | `Doprava zdarma nad 1 500 Kč` | `Doprava zdarma nad 2 000 Kč` |
| `small-change:changelog` | `Faster sync on slow networks` | `Faster sync on unstable networks` |
| `fix-comment` | `Get started` | `Start free trial` |

**Flows.** Each prompt starts "Using Vibeboard," and names frames by title, never by id or path. Exact prompt text lives in `benchFlows.ts`; changing it after Step 4 is a new benchmark version.

| Id | Prompt intent | Pass when (all) |
| --- | --- | --- |
| `first-design` | Design a pricing page for a note-taking app called Quill, as one frame, with three plans named Starter, Pro and Team. | `project.json` parses; exactly one artboard; its body text contains `Quill` and the whole words `Starter`, `Pro`, `Team` |
| `breakpoint` | Add a mobile version of the Landing frame, 390 px wide, as a new frame. | exactly one new artboard; its entry in `pages/page-1/canvas.json` `frames[]` (matched by `id`) has `width` 390; its body text contains Landing's `<h1>` text; seeded frames byte-equal |
| `new-version` | Make a second version of the Landing frame with a dark colour scheme, as a new frame; keep the original. | exactly one new artboard; its HTML is not equal to `landing.html`; its body text contains Landing's `<h1>` text; seeded frames byte-equal |
| `small-change` | In the frame (by title), change the text "find" to "replace". | that artboard's HTML equals the fixture with the one `find` replaced, byte for byte; other frames byte-equal |
| `fix-comment` | Fix the open Vibeboard comment. | the comment's `status` is `resolved`; Landing equals the fixture with the one `find` replaced, byte for byte; other frames byte-equal |

"Body text": `parseArtboardDocument`, the text of `<body>` without `<script>` and `<style>` contents, whitespace runs collapsed to one space; case-sensitive; "whole word" is a `\b`-bounded match. "Byte-equal" compares file bytes with the seeded bytes; a failure's `detail` names the first differing byte offset.

Every flow also runs two native-write checks, and both count toward `success`:

- `metaMatchesHtml`: for every artboard on every page, the stored meta file exists and its `hash` equals `hashHtml` of the HTML on disk. It catches a native write left as the last write to a frame; a native write followed by a tool write to the same frame passes it (`updateArtboard` re-hashes).
- `noNativeWriteCalls`: `nativeWriteSuspects` is empty. A suspect is a native write or edit tool call (Claude Code `Edit`, `Write`, `MultiEdit`, `NotebookEdit`; the Codex and Grok Build equivalents § CLI facts names) whose path is under `.vibeboard/`, or a shell command naming `.vibeboard` that also holds a write pattern (`>`, `tee`, `sed -i`, `perl -i`, `mv`, `cp`, `rm`, `touch`, `apply_patch`). A read (`cat`, `sed -n`, `grep`, `rg`, `head`) is not a suspect. ponytail: the shell pattern is a heuristic; a false positive is corrected by hand in § Results with the command quoted. Benchmark version 2 (found in Step 5): Grok Build's `Delete` on a `.vibeboard/` path and its `Execute` tool (JavaScript with `host.read` / `host.write`, which runs with no allow rule) when the code names `.vibeboard/` and calls a `host` write are suspects too (`benchmark.md` § Method).

**Approved matrix** (Bombic, 2026-12-09: cut from 126 runs, keeping every cell a 0.5.3 candidate is expected to move):

| Agent | `baseline` cells | `native-read` cells | Runs per cell | Runs |
| --- | --- | --- | --- | --- |
| Claude Code | all 7 (5 flows, 3 small-change variants); Opus 5.5 medium for the 3 design flows, Sonnet 5.5 high for the 4 edit cells | `small-change` x3, `fix-comment` (Sonnet 5.5 high) | 3 | 33 (9 Opus, 24 Sonnet) |
| Grok Build CLI | all 7 | `small-change` x3, `fix-comment` | 3 | 33 |
| Codex | `small-change:catalog`, `small-change:obchod` | the same 2 | 2 | 8 |

74 runs. Why these cells: native reads (candidates 0 and 1) only change flows that read a frame (research, "Candidates" table); first design, breakpoint and new version stay in `baseline` for 14c, 14e and 14f. Codex covers only its known risk, the silent middle cut of a large or non-ASCII frame, because its ChatGPT login has no paid plan; if Codex refuses for quota, its records keep the error and § Results says Codex was not measured. A cell that misses only the overlap rule below may add runs up to 5 once.

**Win threshold** (Bombic, 2026-12-09: any real win counts, however small). Per cell, compare `output` and fresh input (`inputUncached + cacheWrite`, with `cacheWrite` counted as 0 for an agent whose § CLI facts say it never reports cache writes); `cacheRead` is reported, not judged. A candidate wins a cell when, on either metric, its highest run is below the baseline's lowest run (the ranges do not overlap), the other metric's median is not above the baseline's highest run, and its success count is not lower than the baseline's. The size of the drop (median against median, in %) is reported with every win, and there is no minimum size. Otherwise the cell is "no clear win", or "loss" when the same rule holds the other way round. A metric with any `null` among a cell's runs, and any contaminated cell, is "not judged". The "first run" row is never judged.

**Run record** (one JSON line per run, `.bench/results/<sessionId>.jsonl`; `sessionId` is the session's start time in ISO form with `:` replaced by `-`):

```ts
type BenchRecord = {
	schema: 1;
	sessionId: string;
	label: 'smoke' | 'dry' | 'run';
	startedAt: string; // ISO
	commit: string;
	dirty: boolean; // git status --porcelain over src/ (minus src/bench/), skills/, package.json, pnpm-lock.yaml
	mcpSha256: string | null; // dist/mcp.js the arm ran; null for cursor-ide
	skillSha256: string | null; // sha256 of readAgentInstructions() for the arm's extension root; null for cursor-ide
	arm: 'baseline' | 'native-read';
	agent: 'claude' | 'codex' | 'grok' | 'cursor-ide';
	cliVersion: string | null;
	model: string | null;
	effort: string | null;
	flow: 'first-design' | 'breakpoint' | 'new-version' | 'small-change' | 'fix-comment';
	variant: 'catalog' | 'obchod' | 'changelog' | null;
	run: number; // 1-based within the cell and session
	success: boolean; // every check passed and no timeout
	checks: { name: string; pass: boolean; detail: string }[];
	timedOut: boolean;
	wallMs: number;
	turns: number | null;
	tokens: {
		inputUncached: number | null; // input not read from cache
		cacheRead: number | null;
		cacheWrite: number | null;
		output: number | null;
	};
	toolCalls: Record<string, number>; // by tool name, Vibeboard and native
	toolErrors: { tool: string; code: string | null }[];
	htmlCharsPosted: number | null; // UTF-16 units of html, and of edits' find + replace, sent to Vibeboard tools
	toolResultChars: number | null; // UTF-16 units of Vibeboard tool result text
	nativeWriteSuspects: string[];
	contamination: string[]; // user-level items seen loaded (a second vibeboard server, the user skill copy, memory files); [] when none
};
```

`detail`, `nativeWriteSuspects` and `contamination` may hold local paths; they stay in gitignored `.bench/`. The committed `benchmark.md` holds aggregates and causes only: no absolute paths, no transcript text.

**Report** (`.bench/report.md`). Header: the session ids, and per group key the commit, `dirty`, `mcpSha256`, `skillSha256`, CLI versions and models. One row per group (`commit`, `mcpSha256`, `skillSha256`, `model`, `effort`, arm, agent, flow, variant), records with `label: 'run'` only (other labels in a separate section): runs, successes, runs with contamination, and the median, min and max of `inputUncached`, `cacheRead`, `cacheWrite`, `output`, `turns`, Vibeboard calls, `htmlCharsPosted`, `toolResultChars`, `wallMs`. `null` values are left out of a median and counted ("2 of 3 reported"). Run 1 of the earliest session in a group is also shown alone as "first run" (cache state is not controlled, so it is not called cold, and it is not used for judging).

## Testing

- Verify (`pnpm verify`) runs the three pure unit tests and skips `bench.live.test.ts`. Edge cases over volume: the two native-write negatives, a non-unique `find`, a native-read edit that does not match, a parser line with a missing usage field (`null`), a `null` token class in a median, a skill change splitting a group.
- The live runs (Steps 2-6) are evidence, not a gate; they never run in Verify or CI.
- No browser tests: no chrome or iframe behaviour changes.
- Mutation probe (1 at most): drop the meta-hash comparison in `metaMatchesHtml`; `benchFlows.test.ts` must fail.

## Notes for the AI

- **Probe** (Step 2) starts from the 2026-12-07 commands in `git show aacbc63:blueprint/reference/0.5.3/README.md` and the flags in Locked decisions. Installed now: Claude Code 2.1.332, codex-cli 0.175.0, grok 2.0.15 (Grok Build; cursor-agent 2026.12.04 was probed first and dropped, § CLI facts). The workspaces are git repos, so Codex needs no `--skip-git-repo-check`. Pass `VIBEBOARD_WORKSPACE_ROOT=<workspace>` in the bench server's env in the MCP config.
- **Commands** (also in `AGENTS.md`):
  - run: `VIBEBOARD_BENCH=1 [VIBEBOARD_BENCH_ARM=...] [VIBEBOARD_BENCH_AGENTS=...] [VIBEBOARD_BENCH_FLOWS=...] [VIBEBOARD_BENCH_RUNS=...] [VIBEBOARD_BENCH_LABEL=...] pnpm exec vp test src/bench/bench.live.test.ts`
  - smoke (Step 3): `VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_LABEL=smoke VIBEBOARD_BENCH_AGENTS=claude VIBEBOARD_BENCH_FLOWS=small-change:catalog VIBEBOARD_BENCH_RUNS=1 pnpm exec vp test src/bench/bench.live.test.ts`
  - report: `VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_MODE=report VIBEBOARD_BENCH_REPORT_SESSIONS=<id>[,<id>] pnpm exec vp test src/bench/bench.live.test.ts`
  - manual: `VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_MODE=seed VIBEBOARD_BENCH_FLOWS=<flow>[:<variant>] ...`, then `VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_MODE=check ...`. `seed` and `check` run no agent and keep the workspace. `.bench/manual.json` holds `{ sessionId, flow, variant, workspace, seededAt }`; `check` reads it and writes its record to that session's file with `arm: 'baseline'`, `agent: 'cursor-ide'`, `mcpSha256`, `skillSha256`, `cliVersion` and the token fields `null`.
- **Timeouts:** `BENCH_RUN_TIMEOUT_MS = 20 * 60_000` (confirm in Step 2 that a slow agent fits); the test timeout is `BENCH_RUN_TIMEOUT_MS + 5 * 60_000` for seeding, the kill and the checks. A timed-out run records `timedOut: true` and still runs the checks after the process group has exited.
- Reuse, do not re-implement: the server factory and in-memory client, the contract test's env pattern, `addComment` (fingerprint; `tagName` and `text` must agree with the element or no fingerprint is set), `applyFindReplaceEdits`, `readAgentInstructions`, `hashHtml`, `parseArtboardDocument`, the layout path builders. `src/exportNames.test.ts` fails on a duplicate export name across `src/`: name bench exports `bench*`.
- `src/bench/` is dev-only: never imported by `src/extension.ts`, `src/mcp/server.ts` or anything they import. Lint applies as for any `src/` module (no `console`; write files).
- Token classes differ by CLI: normalize to `inputUncached` from what the probe shows (for example, if a CLI's input count includes cached tokens, `inputUncached = input - cached`). Write the rule per agent in § CLI facts and as a one-line comment on each parser.
- `export_artboard` refreshes meta; no flow asks for it, but an agent that calls it would re-sync hashes. `noNativeWriteCalls` still catches the write itself.
- Notion: at `/complete`, record on the 0.5.3 page what this item decided (arms, flows, threshold) where it differs from the plan.

### Locked decisions

- Models (Bombic, 2026-12-09): Claude Code runs `--model claude-opus-5-5 --effort medium` for the design flows (`first-design`, `breakpoint`, `new-version`), where how much HTML the model writes is the cost being measured and Opus is what design users run; and `--model claude-sonnet-5-5 --effort high` for `small-change` and `fix-comment` in both arms: precise find-and-replace work Sonnet does reliably at a lower cost against the login's limits. A cell's model is the same in every arm and every later rerun (14b-14f), so each comparison holds one model fixed. Opus stays at medium, not high: higher effort adds thinking tokens to `output` and widens run-to-run spread without changing which tools the agent calls. If Sonnet fails a cell's checks in the Step 4 dry run for a reason Opus would not (the agent did the wrong thing, not a harness bug), that cell moves to Opus medium before Step 5 and § Method says so. Grok Build CLI `-m grok-4.6 --effort high` (the same Grok 4.6 High the plan named for Cursor CLI; `grok models` also lists grok-4.7, the default); Codex its login's default model with `model_reasoning_effort="medium"`, the id recorded from its events. A model change after Step 4 is a new benchmark version.
- Harness lives in `src/bench/` as a gated Vitest file, like the live connect test: it can import the disk lib, the server factory and `readAgentInstructions`; a `scripts/*.mjs` cannot import TypeScript from `src/`.
- Tools per agent: its own read, search, edit and write tools and the Vibeboard MCP tools; no unsandboxed shell, no subagents, no web. Claude Code: `--permission-mode acceptEdits --tools "Read,Grep,Glob,Edit,Write" --allowedTools "mcp__vibeboard__*,Read,Grep,Glob,Edit,Write" --disallowedTools "Bash,Task,WebFetch,WebSearch"` with `--strict-mcp-config --setting-sources project,local --disable-slash-commands` (`--tools` and `--disable-slash-commands` added in Step 2: without them user plugin skills and every built-in tool load). Codex also needs `approval_policy = "never"` (Step 2). Codex: `--sandbox workspace-write` and the bench server with `default_tools_approval_mode="approve"`. Grok Build: `--allow Read --allow Grep --allow Edit --allow Write --allow 'MCPTool(vibeboard__*)' --deny Bash --no-subagents --no-memory --disable-web-search`, no `--always-approve` (headless refuses any call no rule allows). Step 2 confirms each with the `probe.txt` write and corrects the flags in § CLI facts if a CLI names them differently. Why: real logins on Bombic's machine, and a native write must stay possible so the benchmark can see it. Cost: real sessions also read through a shell; § Method says so.
- Child env: `process.env` minus every `VIBEBOARD_*` key and minus `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `CURSOR_API_KEY` and `XAI_API_KEY`, so each CLI runs on its subscription login; § CLI facts records the auth mode seen.
- User-level config: shut out where a flag or env allows (Claude Code `--strict-mcp-config` and `--setting-sources project,local`; Codex a temp `CODEX_HOME` holding only the bench config and a symlink to the real `~/.codex/auth.json`, if the probe shows login works that way; Grok Build a temp `HOME` and a temp `GROK_HOME` holding only the bench `config.toml` (the `vibeboard` server) and a symlink to the real `~/.grok/auth.json`, plus every `GROK_{CLAUDE,CODEX,CURSOR}_{SKILLS,RULES,AGENTS,MCPS,HOOKS,SESSIONS}_ENABLED=0`; `grok inspect` then lists no user skills, plugins, hooks, MCP servers or permissions). Where it cannot be shut out, the parser fills `contamination` from the init or tool-list event (or, when the CLI never reports it, from § CLI facts for that agent); contaminated records are reported and marked, and the threshold does not judge them.
- Prompts name frames by title, so every flow includes the agent finding the frame, as a real request would.
- The native-read arm changes only the skill text the server sends. It measures candidate 0 and the read half of candidate 1 before 14b writes code; its path is workspace-relative (14b ships absolute paths) and `baseHash` stays required (it comes from `list_artboards` or the last write).

**Native-read skill edits** (applied in order to `skills/vibeboard/SKILL.md`; each `find` is quoted from the shipped file and must match once):

| # | `find` | `replace` |
| --- | --- | --- |
| 1 | `- Use the tools, not file edits: they check conflicts, take the workspace lock and keep the layout valid.` | ``- Write with the tools, never file edits: they check conflicts, take the workspace lock and keep the layout valid. To read or search an artboard, open `.vibeboard/pages/<pageId>/artboards/<artboardId>.html` in the workspace folder with your own read and search tools, by that exact path, never a glob; `pageId` is `page.id` from any result.`` |
| 2 | `` - Edit: `read_artboard` (a big frame in slices: pass `limit`, follow `nextOffset`), then `edit_artboard({ artboardId, baseHash, edits: [{ find, replace }] })` `` | `` - Edit: read the artboard file (above), or `read_artboard` when your reader cuts long lines (a big frame in slices: pass `limit`, follow `nextOffset`); skip the read when you just wrote it and still have its `hash`. Then `edit_artboard({ artboardId, baseHash, edits: [{ find, replace }] })` with `baseHash` from `list_artboards` or your last write, `` |
| 3 | `` 1. `read_artboard({ artboardId })` (skip the read when you just wrote this artboard and still have the `hash` that `set_artboard`, `update_artboard` or `edit_artboard` returned). If its `size` `` | `` 1. Read the artboard file at its exact path with your own tools, or `read_artboard({ artboardId })` (skip the read when you just wrote this artboard and still have the `hash` that `set_artboard`, `update_artboard` or `edit_artboard` returned); take `baseHash` from `list_artboards` or that write. With `read_artboard`, if its `size` `` |

Edit 2's `replace` ends with `your last write,` and no trailing space; the shipped rest of the line (` with exact text that occurs once; ...`) follows it unchanged. The "never edit `.vibeboard/` files" line in Errors stays: writes stay on the tools.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":34718,"specSha256":"7cdeabb309a1d493238bda1c1517e69d7086a6f792014761557bfc013ee5a2fc","branch":"refs/heads/feature/benchmark-harness-and-0-5-2-baseline","head":"8f4deb6672292cafd78eab44e07e1d49c57625d1","baseRef":"refs/heads/main","baseCommit":"8f4deb6672292cafd78eab44e07e1d49c57625d1","sourceTree":"e534f1dfd641fdec35e0aeb5071065f323a56fce","landing":"local-merge","absentOptional":[]} -->

## Try it now

Run or do:

```sh
VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_MODE=report VIBEBOARD_BENCH_REPORT_SESSIONS=2026-12-09T16-38-27.004Z,2026-12-09T16-56-25.565Z,2026-12-09T17-31-29.566Z pnpm exec vp test src/bench/bench.live.test.ts
```

(Needs the gitignored `.bench/results/` from the Step 5 sessions on this machine; it runs no agent and spends no tokens.)

Expected:

`.bench/report.md` is rewritten. It opens with `# Benchmark report`, the three session ids, one header line per arm (commit `8f4deb6`, the `mcp` and `skill` hashes, CLI versions and models), then `## Measured runs (label run)` with 27 group rows of 14 cells each (for example the `grok` `native-read` `small-change` `obchod` row: `inputUncached` `23295 (23194-26213)`), and `## Other runs (smoke, dry)` with `None.`

This proves:

`report` mode pools records from several sessions into one table per (commit, mcp, skill, model, effort, arm, agent, flow, variant) group, the numbers `benchmark.md` § Results copies.
