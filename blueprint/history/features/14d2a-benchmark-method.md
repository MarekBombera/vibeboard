# Feature: Benchmark method

**From build-plan:** feature 14d2a
**Build attempt:** 1
**Branch:** feature/benchmark-method
**Status:** verified

Base: `main` at `d8275eb` (14d merged). Local only: `src/bench/` and the benchmark write-up. No product, MCP, skill, disk, message, CSP or chrome change.

Revised 2026-12-10 after the dual spec review and an Opus 5.5 review of the benchmark as a whole (Bombic asked for real-world results at a controlled cost, then "update the specs based on feedback").

## Goal

Make the 0.5.3 benchmark give useful, real-world answers at a controlled cost, and judge them mechanically:

1. **Real prompts.** The comment flow gets a variant with the real Copy for Agent prompt (`singleCommentPrompt`), and the small change gets a vague variant that does not quote the exact text. Today's prompts stay, so old cells still compare.
2. **Stable judged metrics.** Verdicts judge `output` and `totalInput` (`inputUncached + cacheRead + cacheWrite`, which does not move with cache placement: Claude 94,107 cold vs 94,309 / 94,371 warm in § 14d rerun), plus Vibeboard calls on their own. Fresh input stays reported, not judged. At least 3 judged runs per side.
3. **Claude warm-up.** One discarded warm-up run per Claude model directly before its first measured run. Its extra cache write over the cell's judged median is the cold-start premium, reported for free. No position-based cold rule (it misfires: 14a's first runs were already warm from the dry runs).
4. **Free static checks.** A no-agent `static` mode measures, from the in-process server, the prefix every session pays (instructions and `tools/list` characters, per tool) and the ideal tool path of each edit flow (calls and result characters).
5. **`nativeResultChars` means reads**; everything else non-Vibeboard is `otherResultChars`.
6. **Verdicts in code**, against 14a and the previous candidate, plus a run recipe per candidate type so a rerun costs 9 to 30 runs, not 74.

The benchmark becomes version 3. No paid run is part of this item; the last step re-reports existing sessions for free.

## In scope

- `src/bench/benchFlows.ts`: variants `copy` (fix-comment) and `vague` (small-change), their prompts and checks; the seed keeps the comment.
- `src/bench/benchAgents.ts`: native vs other classification; `Cell`, `PlannedRun` and the Claude warm-up planner.
- `src/bench/bench.live.test.ts`: plan with warm-ups; record `otherResultChars`; report-mode env for the two references; `static` mode.
- `src/bench/benchReport.ts`: record roles (warm-up, no usage, judged); `totalInput`, `otherResultChars`, cold premium; verdicts; Verdicts section; the static report.
- Tests next to each (`benchFlows.test.ts`, `benchAgents.test.ts`, `benchReport.test.ts`).
- `blueprint/reference/0.5.3/benchmark.md`: Method (version 3), Win threshold amendment, run recipes, a § 14d2a re-judgement and the first static report.
- `AGENTS.md` Commands: new env vars and modes.

## Out of scope

- Any paid agent run (the next one is 14d2b's rerun, by its recipe).
- A multi-prompt session flow (several prompts in one conversation): proposed as its own build-plan item for the end of 0.5.3, pending Bombic's yes.
- Measuring Cursor Agent (no headless path; Grok Build stays the proxy, said in benchmark.md).
- Per-client prefix modelling (how each CLI truncates instructions or defers schemas): the static report gives raw sizes; client behaviour stays in § CLI facts as observed.
- Recomputing `nativeResultChars` for old records; rewriting §§ 14a to 14d verdicts; re-judging 14b rerun and 14c rerun in code.
- Changing the default `MATRIX` (it stays the full matrix, for the end of 0.5.3).
- 14c's double `read_artboard` before a copy (a finding for 14e, noted in benchmark.md).

## Build loop

`workflow.stepReview` is `feature`: build every step, then present one review at the end. `workflow.checkpointCommits` is `disabled`: no commits per step; `/complete` makes the feature commit. After each step run `pnpm exec vp test src/bench`; run `pnpm verify` at the end.

## Build steps

- [x] **Step 1. Native vs other result characters.**
  In `benchParseEvents`, a non-Vibeboard tool's result text counts toward `nativeResultChars` when the tool is in `NATIVE_READ_TOOLS` and the call was not denied; every other non-Vibeboard result counts toward a new `otherResultChars`. Classification is by tool name, never by `isError`: a Codex `command_execution` that exits non-zero stays native (benchmark.md § Method: a non-zero exit is not an error).
  - `NATIVE_READ_TOOLS` (one `Set`, next to `SHELL_TOOLS`), from the names the parsers emit (observed in `.bench/transcripts`, 2026-12-09 to 12-10): Claude `Read`, `Grep`, `Glob`; Codex `command_execution`; Grok `readToolCall`, `grep`, `glob`, `shellToolCall`, `Execute`.
  - Exceptions: a Grok `Execute` whose `code` matches `HOST_WRITE` is other; a denied call is other. `ToolEvent` gains `denied: boolean` (default false), set in `scanGrok` from `'permissionDenied' in result` (both the `function` and the `*ToolCall` shapes); Claude and Codex never set it.
  - `ponytail:` a shell command that writes still counts as native; the ceiling is a mis-sized `nativeResultChars`, not a missed write (`noNativeWriteCalls` still catches it).
  - `BenchParsed.otherResultChars: number | null` and `BenchRecord.otherResultChars?: number | null` (absent before 14d2a), `null` when no event parsed. Both record literals in `bench.live.test.ts` set it (run mode `parsed.otherResultChars`, `check` mode `null`).
  Done when: `benchAgents.test.ts` shows, per agent, a read and a search counted as native; a Codex non-zero-exit search native; Grok `search_tool`, a Grok denied call and a Grok `Execute` with `host.write` counted as other; Vibeboard results in neither.

- [x] **Step 2. Real-world prompt variants.**
  `BenchVariant` gains `'copy'` and `'vague'`. Existing cells and prompts are unchanged (variant `null` for fix-comment, the three quoted small changes).
  - `fix-comment:copy`: the prompt is `singleCommentPrompt(comment)` from `src/host/commentPrompt.ts`, the locked Copy for Agent text, built from the seeded comment. `BenchSeed` gains `comment: Comment | null` (the `addComment` result; `commentId` stays). `benchPrompt` takes the seed: `benchPrompt({ flow, variant, seed })`. Checks: today's fix-comment checks.
  - `small-change:vague`: prompt `Using Vibeboard, make the headline of the Landing frame shorter.` Checks: the Landing `h1` text differs from the seeded `Plan together, ship sooner` and is shorter; Landing's body text outside the `h1` is unchanged (`benchBodyText` with the `h1` removed); the other three frames are byte-identical; plus the shared native-write and meta checks. A variant `null` small change still throws.
  - `ALL_CELLS` gains both cells (so the full matrix includes them); `CODEX_CELLS` is unchanged.
  Done when: `benchFlows.test.ts` shows the copy prompt equals `singleCommentPrompt` of the seeded comment, and the vague check passes a shortened headline, fails an unchanged one, fails a change outside the `h1` and fails a change to another frame.

- [x] **Step 3. Claude warm-up.**
  Move `Cell` and `PlannedRun` from `bench.live.test.ts` to `benchAgents.ts` (exported). Add a pure `benchWithWarmups(runs: readonly PlannedRun[]): PlannedRun[]` that returns the full ordered plan with one `{ ...first, run: 0 }` inserted directly before the first run of each distinct `(arm, model)` of agent `claude` (model from `benchModelFor`). Grok and Codex get none: their records show no first-run effect (Grok's noise is mid-session cache luck; Codex reports no cache writes). `plan()` calls it when `mode === 'run'` and `label === 'run'`.
  A warm-up runs, is checked and recorded like a measured run (transcript stem `...-0`), never judged. A failed warm-up needs no code: each run is its own Vitest test. `run: 0` is the only marker; document it on `BenchRecord.run`.
  `ponytail:` the warm-up helps only while the model's runs stay inside the provider cache lifetime (14a's dry runs kept the cache warm for at least 25 minutes); today's plan runs each model's cells back to back.
  Done when: a `benchAgents.test.ts` case plans a Claude design cell, two Claude edit cells and a Grok cell and gets two warm-ups (Opus, Sonnet), each directly before its model's first measured run on that cell, none for Grok, and no other order change.

- [x] **Step 4. Record roles and report columns.**
  In `benchReport.ts`, export a pure `benchRecordRoles(records: readonly BenchRecord[]): Map<BenchRecord, BenchRecordRole>` with `BenchRecordRole = 'warm-up' | 'no-usage' | 'judged'`:
  - `no-usage`: all four token classes `null` (a provider failure that never reached the model, as the 14c Grok `High Load` records). Shown in `Runs`, never judged.
  - `warm-up`: `run === 0` and not no-usage.
  - `judged`: everything else (all labels, `cursor-ide` included).
  - Implementation decision (14d2a): a `cursor-ide` record reports no tokens by design, so it never counts as no-usage and stays judged.
  - Audit decision (F-488): `run === 0` is a warm-up even with no usage, checked before no-usage, so a failed warm-up never lands in a measured table.
  `benchGroupRecords(records, roles)` groups as today; each group keeps `runs` (all members), adds `judged` (count), computes `successes` and `stats` over judged members only, and drops `firstRun`. Table columns: `Runs`, a new `Judged`, `Successes` (of judged), the metrics; the "First run" column goes.
  `METRICS` gains `totalInput` after `cacheWrite` (`null` when any of the three classes is `null`) and `otherResultChars` after `nativeResultChars` (`?? null`).
  `benchReportMarkdown`: measured = label `run`, role not `warm-up`; warm-ups go in a "Warm-up runs" table with one extra column, `coldPremium` = the warm-up's `cacheWrite` minus the judged median `cacheWrite` of its cell in the same report (`n/a` when either is missing); smoke and dry stay in "Other runs".
  Done when: `benchReport.test.ts` shows a warm-up kept out of the measured table and its `coldPremium`; a no-usage record counted in `Runs` but not in `Judged`, stats or successes; `totalInput` the sum or `null`; the existing pooled-groups test updated to the new names.

- [x] **Step 5. Verdicts against two references.**
  `benchVerdict({ candidate, reference }: { candidate: BenchGroup; reference: BenchGroup }): BenchVerdict` in `benchReport.ts`, over judged records:
  - Not judged (`reason`): a judged record with `contamination` on either side (`contaminated`); fewer than 3 judged runs on either side (`too few judged runs`); the reference holds more than one build for the cell (`reference mixes builds`; build = `commit`, `mcpSha256`, `skillSha256`; `dirty` is not part of it). A `null` on one metric makes only that metric not judged.
  - **Tokens** verdict on `output` and `totalInput`: win when on either metric the candidate's highest is strictly below the reference's lowest, the other metric's candidate median is not above the reference's highest, and the candidate has no more failed judged runs (`judged - successes`) than the reference; loss the same with the groups swapped; else no clear win.
  - **Calls** verdict on `vibeboardCalls` alone: win when the candidate's highest is strictly below the reference's lowest and failures are not more; loss swapped; else no clear win.
  - `BenchVerdict = { tokens: MetricVerdict; calls: MetricVerdict; reason: string | null }`, `MetricVerdict = { verdict: 'win' | 'loss' | 'no clear win' | 'not judged'; metric: 'output' | 'totalInput' | 'vibeboardCalls' | null; changePercent: number | null; change: number | null }`. For win and loss: `metric` (output first when both qualify), `change = candidateMedian - referenceMedian`, `changePercent = round1(change / referenceMedian * 100)` (`null` when the reference median is 0).
  - Cell strings: `win (output, -175, -25.3%)`, `loss (totalInput, +11200, +12.0%)`, `no clear win`, `not judged (too few judged runs)`, `n/a` (no such cell in the reference).
  Report wiring: `benchReportMarkdown(records, sessionIds, references?: { baseline?: readonly BenchRecord[]; previous?: readonly BenchRecord[] })`. Report mode reads `VIBEBOARD_BENCH_BASELINE_SESSIONS` (14a) and `VIBEBOARD_BENCH_PREVIOUS_SESSIONS` (previous candidate), comma-separated; unset or empty = not given; an id in both the candidate list and a reference list fails with `fail(...)`. Each reference set is classified with `benchRecordRoles` on its own and only its label-`run` non-warm-up records are grouped; reference records feed only the verdicts (the header names the reference sessions). Cells match on `(arm, agent, model, effort, flow, variant)`. A "Verdicts" table appears when at least one reference is given: cell, candidate build, then tokens and calls verdicts for "vs 14a" and "vs previous" (`n/a` for a reference not given).
  Done when: `benchReport.test.ts` covers win on output; win on `totalInput`; loss; no clear win on overlap; touching ranges (candidate highest equals reference lowest) is no clear win, and the same for loss; one more failed judged run blocks a win; a calls win with tokens no clear win; contamination, 2 judged runs and a two-build reference each give not judged with their reason; a `null` output leaves `totalInput` judged; `changePercent` `null` on a zero median; the Verdicts table only when a reference is given, `n/a` for the missing one.

- [x] **Step 6. Static mode (free, no agent).**
  `VIBEBOARD_BENCH_MODE=static` (fourth mode beside `run`, `seed`, `check`, `report`) writes `.bench/static.md` and spends no agent tokens. Through the in-process server (`createVibeboardMcpServer` + `InMemoryTransport`, as `benchSeedWorkspace` does):
  - **Prefix:** the `initialize` instructions length, the `JSON.stringify` length of the `tools/list` result, and per tool the description and input-schema lengths. Characters, not tokens (no tokenizer dependency).
  - **Ideal path:** for `small-change:catalog`, `fix-comment` and `fix-comment:copy`, a scripted shortest correct call sequence on a seeded workspace, with the call count, each call's result characters and the total, and the flow's checks run afterwards (they must pass). Small change: `list_artboards`, then `edit_artboard` with the known `find`. Comment: `list_comments` (not in `copy`), `get_comment`, `edit_artboard` with `source` as `find`, `resolve_comment`. When a candidate changes the shortest path (14d2b), it updates the script in its own item.
  Pure parts (formatting the static report) live in `benchReport.ts` and get one test; the scripted path lives in `benchFlows.ts` beside the seeder.
  Done when: `VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_MODE=static` writes `.bench/static.md` with the prefix table and three ideal paths whose checks pass; a `benchReport.test.ts` case covers the static formatter.

- [x] **Step 7. Docs, recipes and the free re-judgement.**
  - `benchmark.md` § Method: a "Benchmark version 3 (14d2a, 2026-12-10)" bullet: the two variants (old prompts kept), Claude warm-ups and `coldPremium`, no-usage records, `nativeResultChars` narrowed and `otherResultChars`, `totalInput`, `static` mode, verdicts in code against 14a and the previous candidate. Old records keep their `nativeResultChars` (every non-Vibeboard tool; Grok's include `search_tool`); say so. Say Cursor Agent is not measured and Grok Build is its proxy.
  - § Win threshold: one dated amendment (Bombic, 2026-12-10, from the Opus benchmark review): judged metrics `output` and `totalInput` (fresh input reported, not judged), plus a calls verdict; warm-ups and no-usage records not judged; failures compared instead of success counts; at least 3 judged runs per side; every win reports the absolute change and the %. The range rule is unchanged.
  - New § Run recipes (default for a candidate rerun; the full matrix and the session flow only at the end of 0.5.3), each as an exact command with `VIBEBOARD_BENCH_AGENTS`, `VIBEBOARD_BENCH_FLOWS` and `VIBEBOARD_BENCH_RUNS`, run `static` first every time:
    - Comment flow change (14d2b): `fix-comment` and `fix-comment:copy`, Claude 3 runs (+ warm-up), Grok 5 runs. About 17 runs.
    - Prefix or description change (14d2c): `static` delta first; then the four quoted small changes plus `vague`, Grok 3 runs; `small-change:catalog` and `vague`, Claude 3 runs (+ warm-up). About 22 runs.
    - Tool surface change (14e): `static`; Claude and Grok on the edit cells and `breakpoint`, 3 runs; Codex 1 run on 2 cells for argument errors only (not judged). About 30 runs.
    - Design-flow change (14f): the three design flows, Claude Opus and Grok, 3 runs. About 19 runs.
    Note the measured cost of the full 74-run matrix (about 13.3M total input, Grok 8.8M of it) so the recipes' savings are visible.
  - New § 14d2a re-judgement, two `report` invocations (baseline 14a = `2026-12-09T16-38-27.004Z,2026-12-09T16-56-25.565Z,2026-12-09T17-31-29.566Z`):
    1. Candidate § 14d rerun `2026-12-10T12-22-54.735Z`, previous § 14b follow-up `2026-12-10T10-46-21.391Z`.
    2. Candidate § 14b follow-up `2026-12-10T10-46-21.391Z`, previous § 14b rerun `2026-12-10T09-59-41.672Z,2026-12-10T10-08-08.259Z`.
    Paste both Verdicts tables and one short paragraph on which verdicts differ from the hand verdicts and why (judged on `totalInput`, failure clause). Codex cells (2 runs) are expected "not judged (too few judged runs)".
  - `benchmark.md` gets the first `.bench/static.md` output (prefix and ideal paths at this commit).
  - `AGENTS.md` Commands: add `static` to the modes, `[VIBEBOARD_BENCH_BASELINE_SESSIONS=<id>,...] [VIBEBOARD_BENCH_PREVIOUS_SESSIONS=<id>,...]` to the report line, "label `run` adds a warm-up run (`run` 0) per Claude model", and a pointer to § Run recipes.
  Done when: the re-judgement, static output and recipes are in benchmark.md with real output; `pnpm verify` passes.

## Files / areas

- `src/bench/benchFlows.ts`, `src/bench/benchFlows.test.ts`
- `src/bench/benchAgents.ts`, `src/bench/benchAgents.test.ts`
- `src/bench/benchReport.ts`, `src/bench/benchReport.test.ts`
- `src/bench/bench.live.test.ts` (types moved out, cells, plan, record fields, report env, static mode)
- `blueprint/reference/0.5.3/benchmark.md`
- `AGENTS.md` (Commands, benchmark line)

## Data / contracts

Local, gitignored `.bench/`, our own format (`schema: 1`, unchanged: every addition is optional on read).

- `BenchRecord.run`: `0` = warm-up (Claude only), `1..n` measured.
- `BenchRecord.variant`: adds `'copy'` (fix-comment) and `'vague'` (small-change).
- `BenchRecord.otherResultChars?: number | null`: new; absent before 14d2a (reported `n/a`).
- `BenchRecord.nativeResultChars`: from 14d2a, read / search / shell tools by name, not denied, Grok `Execute` without `host` writes; before, every non-Vibeboard result. Not recomputed.
- Env: `VIBEBOARD_BENCH_MODE` adds `static`; `VIBEBOARD_BENCH_BASELINE_SESSIONS`, `VIBEBOARD_BENCH_PREVIOUS_SESSIONS` (optional; unset or empty = not given; overlap with the candidate list fails; a missing results file fails like today).
- `report.md`: a `Judged` column, no "First run" column, `totalInput` and `otherResultChars` columns, a "Warm-up runs" table with `coldPremium` and, with a reference, "Verdicts". `static.md`: prefix table and ideal paths.

## Testing

- Vitest, colocated: Steps 1 to 6 each add cases (named in their Done when). `pnpm exec vp test src/bench` per step; `pnpm verify` at the end.
- One mutation probe on `benchVerdict` (flip `<` to `<=` on the range check) must fail the touching-ranges test.
- No paid run. `static` and `report` over existing `.bench/results` are the only live uses (free).

## Notes for the AI

- Ponytail: no new files; extend the three `bench*.ts` modules. Keep `benchStat` as is.
- Why `totalInput` and not fresh input: a cold run only moves Claude tokens from `cacheRead` to `cacheWrite` (§ 14d rerun: 94,107 vs 94,309 / 94,371), so `totalInput` is stable and still carries prefix size times turns. Fresh input stays in the tables for cost.
- Why 3 judged runs: with no real change, "candidate range wholly below the reference" happens by chance about 1 in 6 at 2 vs 2 runs and 1 in 20 at 3 vs 3, per metric and direction.
- `fix-comment:copy` matters most for 14d2b: the real prompt names the id and `resolve_comment`, so a change judged only on the bench prompt can win there and not for users.
- Tool names in `NATIVE_READ_TOOLS` come from the transcripts; add another only with a transcript citation.
- Record the decisions in benchmark.md; update the Notion 0.5.3 page at `/complete`.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":20602,"specSha256":"419fb293a7ffb7e6861ad4a1643deba3ba9ff1fbfd1a4fa7d0ea767888157a91","branch":"refs/heads/feature/benchmark-method","head":"d8275eb670a87fac5d8544ce26f0be9e2ae14661","baseRef":"refs/heads/main","baseCommit":"d8275eb670a87fac5d8544ce26f0be9e2ae14661","sourceTree":"c02a97ca153025accdfb02b9dfdfc7a29ef317bc","landing":"local-merge","absentOptional":[]} -->

## Findings

### 14d2a/F-485 [P3] closed - Done-when verdict cases missing: calls win with tokens no clear win, calls loss, reference contamination, cell matching

**File:** src/bench/benchReport.test.ts
**Found:** 2026-12-10 by /audit (scope: current; lens: tests) (found by: reviewer)
**Why it matters:** Step 5's Done-when names "a calls win with tokens no clear win"; no case has it. Reference-side contamination, reference warm-up/no-usage exclusion and matching on variant/model are also untested.
**Suggested fix:** Add the calls-only win case and one reference-side contamination case; one Verdicts-table case where a different variant gets `n/a`.
**Resolution:** 2026-12-10: added calls-only win, calls loss, reference contamination, a variant with no reference cell (`n/a`) and reference warm-up exclusion (probe: grouping reference warm-ups fails it). P3, no re-review.

### 14d2a/F-486 [P3] closed - Static mode leaks a temp workspace when a scripted call fails

**File:** src/bench/benchFlows.ts (benchStaticPrefix, benchIdealPath)
**Found:** 2026-12-10 by /audit (scope: current; lens: quality) (found by: reviewer)
**Why it matters:** `rm(seed.workspace)` runs only on success; `toolBody` throws on `isError`.
**Suggested fix:** `try/finally` around the client work.
**Resolution:** 2026-12-10: benchStaticPrefix and benchIdealPath remove the seed in `finally`. P3, no re-review.

### 14d2a/F-487 [P3] closed - No free unit test runs the ideal paths

**File:** src/bench/benchFlows.test.ts
**Found:** 2026-12-10 by /audit (scope: current; lens: tests) (found by: reviewer)
**Why it matters:** `benchIdealPath` runs only under `VIBEBOARD_BENCH=1` static mode, so a 14d2b/14e tool change breaks the scripts silently until someone runs `static`.
**Suggested fix:** One Vitest case looping the three cells, asserting every check passes.
**Resolution:** 2026-12-10: benchFlows.test.ts runs all three ideal paths (2, 4, 3 calls), every check passing. P3, no re-review.

### 14d2a/F-488 [P3] closed - A Claude warm-up with no usage lands in the measured table

**File:** src/bench/benchReport.ts (benchRecordRoles)
**Found:** 2026-12-10 by /audit (scope: current; lens: quality) (found by: reviewer)
**Why it matters:** A `run: 0` record with all token classes null gets role `no-usage`, so it is counted in the measured group's `Runs` and missing from the Warm-up table.
**Suggested fix:** Test `run === 0` before the no-usage test (a warm-up is never judged either way).
**Resolution:** 2026-12-10: benchRecordRoles checks `run === 0` first; test: a no-usage run-0 record is a warm-up. Spec notes the decision. P3, no re-review.

### 14d2a/F-489 [P3] closed - `seed` mode cannot give the `fix-comment:copy` prompt for a manual IDE pass

**File:** src/bench/bench.live.test.ts (seed mode, manual.json)
**Found:** 2026-12-10 by /audit (scope: current; lens: quality) (found by: reviewer)
**Why it matters:** The copy prompt embeds the seeded comment id; `manual.json` stores no prompt, so the IDE pass has nothing to paste.
**Suggested fix:** Write `prompt: benchPrompt({ flow, variant, seed })` into `manual.json`.
**Resolution:** 2026-12-10: seed mode writes `prompt` (benchPrompt of the seed) into manual.json. P3, no re-review.

### 14d2a/F-490 [P3] closed - The re-judgement section omits its report commands

**File:** blueprint/reference/0.5.3/benchmark.md (§ 14d2a re-judgement)
**Found:** 2026-12-10 by /audit (scope: current; lens: quality) (found by: reviewer)
**Why it matters:** Step 7 asks for the two `report` invocations; the section shows only their tables. AGENTS.md does not say a run-mode session also writes Verdicts when the reference env vars are set.
**Suggested fix:** Add both commands; add a few words to the AGENTS.md line.
**Resolution:** 2026-12-10: § 14d2a re-judgement lists both report commands; AGENTS.md says a run session with the reference env vars writes Verdicts too. P3, no re-review.

### 14d2a/F-491 [P3] closed - A harness-only commit between sessions makes a reference "mix builds"

**File:** src/bench/benchReport.ts (buildKey)
**Found:** 2026-12-10 by /audit (scope: current; lens: quality) (found by: reviewer)
**Why it matters:** Build = commit + mcp + skill (per spec), so two sessions of one candidate on different commits but identical `mcpSha256`/`skillSha256` are "reference mixes builds", not judged. Recipes run Claude and Grok as separate invocations, but per-agent cells differ, so this bites only if a commit lands between sessions of the same cell.
**Suggested fix:** Note in § Run recipes: run a candidate's sessions on one commit. Or drop `commit` from the build key if Bombic agrees (spec change).
**Resolution:** 2026-12-10: kept `commit` in the build key (a harness commit can change a check or prompt); § Run recipes now says to run one candidate's sessions at one commit and why. P3, no re-review.

## Try it now

```
pnpm compile && VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_MODE=static pnpm exec vp test src/bench/bench.live.test.ts
```

Expected: 1 test passes and `.bench/static.md` shows the initialize instructions (29,595 characters at `d8275eb`), the `tools/list` result (27,143) and three ideal paths with "checks pass": `small-change:catalog` 2 calls, `fix-comment` 4, `fix-comment:copy` 3. No agent runs and no tokens are spent.
