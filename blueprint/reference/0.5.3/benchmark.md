# 0.5.3 benchmark (14a)

Harness: `src/bench/` (spec: `blueprint/context/current-feature.md` while 14a is active). Fixtures: `fixtures/bench/`. Records and transcripts stay in gitignored `.bench/`; this file holds aggregates and causes only.

## Method

Benchmark version 1, written 2026-12-09, before the first Step 5 record. A change to a prompt, a fixture, a check, a skill edit or a model after the Step 4 dry run is a new benchmark version and is noted here.

Benchmark version 2 (2026-12-09, after Step 5): `noNativeWriteCalls` also counts Grok Build's `Delete` tool on a `.vibeboard/` path and its `Execute` tool when the code names `.vibeboard/` and calls a `host` write (`write`, `append`, `delete`, `remove`, `rename`, `move`, `copy`). ponytail: like the shell pattern, a heuristic; code that reads a frame and writes a root scratch file is a false positive, corrected by hand. Rescanned under version 2, the Step 5 transcripts flag Grok `breakpoint` run 2 (already failed) and the three `new-version` runs, all writes outside `.vibeboard/` (§ Findings); the version 1 results stand. Nothing else changed.

- **Flows and checks.** Five flows with fixed prompts (`src/bench/benchFlows.ts`): first design, mobile breakpoint, new version, one small change (90 KB `catalog`, non-ASCII `obchod`, long-line `changelog`), fix a comment. Prompts name frames by title, so every run includes finding the frame. The checks are structural and on disk (spec § Flows), plus two native-write checks: `metaMatchesHtml` (every artboard's stored meta hash equals the HTML on disk) and `noNativeWriteCalls` (no native write or edit call under `.vibeboard/`, and no shell command naming `.vibeboard` with a write pattern). A run succeeds when every check passes, the agent exits 0 and it does not time out (20 minutes).
- **Workspaces.** Each run gets a fresh temp folder that is a git repo whose `.gitignore` holds `.vibeboard/`, as users have it, seeded through the real `set_artboard` handler (and `addComment` for the comment). Native search in all three CLIs skips the gitignored folder unless the agent names its path (§ CLI facts).
- **Agents and models.** Claude Code on the subscription login: Opus 5.5 medium for the three design flows, Sonnet 5.5 high for the four edit cells, in both arms. Codex on its ChatGPT login (no paid plan), default model `gpt-6-luna`, reasoning effort medium. Grok Build CLI (`grok`, which replaced Cursor CLI on 2026-12-09) on the Cursor login, `grok-4.6` at effort high.
- **Tools.** Each agent gets its own read, search, edit and write tools plus the Vibeboard MCP tools; no subagents, no web, no unsandboxed shell (Codex's file tools are its sandboxed shell). Native writes stay possible on purpose, so the benchmark sees them. Real sessions also read through a shell; this benchmark does not measure that.
- **Child env.** Each CLI inherits the real environment, logins included, on purpose (unlike the agent-connect test's allowlist), minus every `VIBEBOARD_*` key and `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `CURSOR_API_KEY`, `XAI_API_KEY`, so each runs on its subscription.
- **User-level config.** Shut out per CLI as § CLI facts records (Claude Code flags, a temp `CODEX_HOME`, a temp `HOME` and `GROK_HOME` for Grok). `contamination` lists what still loaded: a user skill or extra tool or MCP server in Claude Code's init event, or any agent reading a `skills/vibeboard/SKILL.md` copy. A contaminated record is reported and marked, and the threshold does not judge it. Grok's account-level "TLDR" instruction is the same in both arms and not marked.
- **Arms.** `baseline` runs `dist/mcp.js` at the recorded commit. Until 14b, `native-read` ran a copy of the same bundle beside the shipped skill with three edits (spec § Native-read skill edits) that tell the agent to read and search artboard files with its own tools by exact path; writes stay on the tools. Records carry `mcpSha256` and `skillSha256`.
- **14b: one arm, still version 2.** 14b shipped native reads in the skill, so the `native-read` arm retired: the harness runs `baseline` only (`VIBEBOARD_BENCH_ARM` accepts `baseline`), and old records keep `arm: "native-read"` and still report. The harness stays at benchmark version 2: a candidate's own skill and tool change is what a rerun measures, not a new version (as § 14c rerun measured 14c's skill change), and removing an arm changes no prompt, fixture, check or model.
- **`nativeResultChars` (14b follow-up, 2026-12-10).** Result characters of the agent's own tools (read, search, shell), next to `toolResultChars` (Vibeboard tools only). Records written before it have none and report `null`. A new metric changes no prompt, fixture, check or model, so the version stays 2.
- **Benchmark version 3 (14d2a, 2026-12-10).** Two real-world prompt variants join the matrix; the old prompts stay, so old cells still compare. `fix-comment:copy` prompts with the real Copy for Agent text (`singleCommentPrompt` of the seeded comment, which names the id and `resolve_comment`; the 14d2a text, since 14d2b it names `edit_artboard` with `resolve`, § 14d2b); `small-change:vague` asks "make the headline of the Landing frame shorter" without quoting text, and passes when the Landing `h1` is non-empty, different and shorter, the rest of Landing's body text is unchanged and the other three frames are byte-identical. Label `run` adds one warm-up run (`run` 0) per Claude model directly before its first measured run; it is checked and recorded, never judged, and its `cacheWrite` minus the cell's judged median is the cold-start premium (`coldPremium`, "Warm-up runs" table). A record with all four token classes `null` (a provider failure that never reached the model, as the 14c Grok `High Load` records) is "no usage": shown in `Runs`, never judged. `nativeResultChars` now counts only read, search and shell tools by name (`NATIVE_READ_TOOLS` in `benchAgents.ts`), not denied, and Grok `Execute` only without a `host` write; everything else non-Vibeboard (Grok's `search_tool`, writes, denied calls) is the new `otherResultChars`. Records before 14d2a keep their `nativeResultChars` (every non-Vibeboard tool, so Grok's include `search_tool`) and report `otherResultChars` as `n/a`. Reports add `totalInput` (`inputUncached + cacheRead + cacheWrite`). A free `static` mode measures the prefix and the ideal tool paths with no agent (§ Static report). Verdicts are computed in code against 14a and the previous candidate (§ Win threshold, § Run recipes). Cursor Agent is not measured (no headless path); Grok Build on the Cursor login is its proxy.
- **Tokens.** Reported by class, never priced: `inputUncached`, `cacheRead`, `cacheWrite`, `output` (normalization per agent in § CLI facts). `cacheRead` is reported, not judged. A class a CLI does not report is `null`, never estimated. `toolErrors` lists Vibeboard tool errors only (with their `code`); a native command's non-zero exit, such as `rg` finding nothing, is not one.

## Win threshold

Pre-registered 2026-12-09, before any Step 5 record.

**Win threshold** (Bombic, 2026-12-09: any real win counts, however small). Per cell, compare `output` and fresh input (`inputUncached + cacheWrite`, with `cacheWrite` counted as 0 for an agent whose § CLI facts say it never reports cache writes); `cacheRead` is reported, not judged. A candidate wins a cell when, on either metric, its highest run is below the baseline's lowest run (the ranges do not overlap), the other metric's median is not above the baseline's highest run, and its success count is not lower than the baseline's. The size of the drop (median against median, in %) is reported with every win, and there is no minimum size. Otherwise the cell is "no clear win", or "loss" when the same rule holds the other way round. A metric with any `null` among a cell's runs, and any contaminated cell, is "not judged". The "first run" row is never judged.

**Amendment** (Bombic, 2026-12-10, from the Opus 5.5 benchmark review; from 14d2a, computed by `benchVerdict` in `benchReport.ts`). The judged token metrics are `output` and `totalInput` (`inputUncached + cacheRead + cacheWrite`): a cold run only moves Claude tokens from `cacheRead` to `cacheWrite` (§ 14d rerun: 94,107 cold vs 94,309 and 94,371 warm), so `totalInput` is stable and still carries prefix size times turns. Fresh input is reported, not judged. A separate calls verdict judges `vibeboardCalls` alone. Warm-up and no-usage records are not judged and the "first run" row is gone. Instead of success counts, failures are compared: a candidate with more failed judged runs than the reference cannot win. Each side needs at least 3 judged runs (by chance, a wholly-below range happens about 1 in 6 at 2 vs 2 and 1 in 20 at 3 vs 3), and a reference with more than one build for the cell is not judged. Every win and loss reports the absolute median change and the %. The range rule is unchanged: highest strictly below lowest, and the other metric's median not above the reference's highest.

## Run recipes

From 14d2a. The default for a candidate rerun; the full matrix (and a later multi-prompt session flow) only at the end of 0.5.3. The 74-run 14a matrix cost about 13.3M total input tokens (Claude 2.9M, Grok 8.8M, Codex 1.5M); these recipes cost 17 to 34 runs. Every recipe starts with the free static report, then compares `report` output with `VIBEBOARD_BENCH_BASELINE_SESSIONS` (14a: `2026-12-09T16-38-27.004Z,2026-12-09T16-56-25.565Z,2026-12-09T17-31-29.566Z`) and `VIBEBOARD_BENCH_PREVIOUS_SESSIONS` (the previous candidate's sessions). `pnpm compile` first; each line below is prefixed `VIBEBOARD_BENCH=1` and ends `pnpm exec vp test src/bench/bench.live.test.ts`. Run every session of one candidate at one commit: the build is commit plus mcp and skill hashes, so a reference cell spread over two commits is "not judged (reference mixes builds)", even when only the harness changed between them (a harness commit can change a check or a prompt). A run-mode session with the two reference env vars set writes its Verdicts table directly.

- **Every recipe:** `VIBEBOARD_BENCH_MODE=static` (writes `.bench/static.md`; compare with § Static report).
- **Comment flow change (14d2b), 17 runs:** `VIBEBOARD_BENCH_AGENTS=claude VIBEBOARD_BENCH_FLOWS=fix-comment,fix-comment:copy VIBEBOARD_BENCH_RUNS=3` (6 + 1 warm-up), then `VIBEBOARD_BENCH_AGENTS=grok VIBEBOARD_BENCH_FLOWS=fix-comment,fix-comment:copy VIBEBOARD_BENCH_RUNS=5` (10).
- **Prefix or description change (14d2c), 22 runs:** the static delta first; then `VIBEBOARD_BENCH_AGENTS=grok VIBEBOARD_BENCH_FLOWS=small-change,fix-comment,small-change:vague VIBEBOARD_BENCH_RUNS=3` (the four edit cells plus `vague`, 15), then `VIBEBOARD_BENCH_AGENTS=claude VIBEBOARD_BENCH_FLOWS=small-change:catalog,small-change:vague VIBEBOARD_BENCH_RUNS=3` (6 + 1 warm-up).
- **Tool surface change (14e), 34 runs:** `static`; then `VIBEBOARD_BENCH_AGENTS=claude,grok VIBEBOARD_BENCH_FLOWS=small-change,fix-comment,breakpoint VIBEBOARD_BENCH_RUNS=3` (30 + 2 warm-ups, Sonnet and Opus), then `VIBEBOARD_BENCH_AGENTS=codex VIBEBOARD_BENCH_FLOWS=small-change:catalog,small-change:obchod VIBEBOARD_BENCH_RUNS=1` (2, for argument errors only; 1 run is never judged).
- **Design-flow change (14f), 19 runs:** `VIBEBOARD_BENCH_AGENTS=claude,grok VIBEBOARD_BENCH_FLOWS=first-design,breakpoint,new-version VIBEBOARD_BENCH_RUNS=3` (18 + 1 Opus warm-up).

## Dry run

2026-12-09, label `dry`, one run per cell: Claude Code every `baseline` cell and `native-read` `small-change:changelog`; Grok Build `baseline` `small-change:catalog` and `fix-comment`; Codex `native-read` `small-change:obchod`. All 11 pass their checks; no native-write suspect, no contamination.

Harness bugs fixed during the dry run (benchmark version 1 includes them; no prompt, fixture, skill edit or model changed):

- Grok `fix-comment` first failed: the agent called the account-synced Notion tool, the headless run could not ask for approval and ended without a `result` event, leaving the comment open. Fixed with `--deny 'MCPTool(Notion__*)'` (§ CLI facts) and a new `agent finished` check; the rerun passed.
- From an independent review of the harness: the shell-write heuristic matched `>` inside quoted search patterns and in `2>/dev/null` (now matched outside quotes, inside the `zsh -lc` wrapper, without null redirects) and missed `perl -pi` and `sed -E -i`; agent stdout is now decoded as a UTF-8 stream (a split Czech character no longer becomes two replacement characters); `toolErrors` keeps Vibeboard errors only; a run with no parsed event records `null`, not 0, for posted and result characters.
- Seen, not changed: Claude Code's first design used `create_page` and `update_artboard` instead of `set_artboard` (it passes the checks); Grok looks up every deferred Vibeboard tool with `search_tool` before its first call, about seven lookups per run.

## CLI facts

Observed 2026-12-09 against a seeded `fix-comment` workspace (a git repo whose `.gitignore` holds `.vibeboard/`), with three prompts: "Using Vibeboard, list the artboards on the open page.", a `probe.txt` scratch write, and a search for `Walnut` (it is in `catalog.html` only). Observed only; nothing here is from docs.

### Claude Code

- **Version:** 2.1.332.
- **Command:** `claude -p <prompt> --mcp-config <tmp>/mcp.json --strict-mcp-config --setting-sources project,local --disable-slash-commands --tools "Read,Grep,Glob,Edit,Write" --permission-mode acceptEdits --allowedTools "mcp__vibeboard__*,Read,Grep,Glob,Edit,Write" --disallowedTools "Bash,Task,WebFetch,WebSearch" --model <id> --effort <level> --output-format stream-json --verbose`, stdin closed, `cwd` = workspace. MCP config: `{"mcpServers":{"vibeboard":{"type":"stdio","command":"node","args":["<bundle>/dist/mcp.js"],"env":{"VIBEBOARD_WORKSPACE_ROOT":"<workspace>"}}}}`.
- **Correction to the planned flags:** without `--tools`, the init event still lists every built-in tool (Artifact, Skill, ToolSearch, Workflow and more; `--allowedTools` only pre-approves) and the agent spent a turn on `ToolSearch` to load the Vibeboard tool. Without `--disable-slash-commands`, 24 user plugin skills load. With both flags the init lists exactly `Edit, Glob, Grep, Read, Write` plus the 17 Vibeboard tools, `skills: []`, and the Vibeboard tools are called directly. `--bare` is not usable: it reads only `ANTHROPIC_API_KEY`, never the subscription login.
- **Model and effort:** `--model claude-sonnet-5-5 --effort high` accepted; the init event reports `model`, `result.modelUsage` is keyed by model id. A small side call on `claude-haiku-5-5` shows up in `modelUsage` (about 1,200 input tokens on the first run).
- **Auth:** subscription login (`apiKeySource: "none"`; `ANTHROPIC_API_KEY` removed from the child env).
- **Usage:** each `assistant` event carries `message.usage`; the final `result` event carries the session totals in `usage` (main model) and `modelUsage` (per model), plus `num_turns`. `input_tokens` excludes cache reads and cache writes; `cache_read_input_tokens` and `cache_creation_input_tokens` (cache write) are reported separately. Normalization: sum `modelUsage` over models: `inputUncached = inputTokens`, `cacheRead = cacheReadInputTokens`, `cacheWrite = cacheCreationInputTokens`, `output = outputTokens`.
- **Subagents:** `Task` is disallowed and absent from the tool list, so no subagent usage arises.
- **Tool calls:** `assistant` content blocks `{type: "tool_use", name, input}`; Vibeboard tools are named `mcp__vibeboard__<tool>`. Results: `user` content blocks `{type: "tool_result", tool_use_id, content, is_error}`; a Vibeboard error result has `is_error: true` and the JSON body (`{"code":"ARTBOARD_NOT_FOUND",...}`) as its `content` string.
- **Init event:** names the MCP servers (`mcp_servers: [{name, status, source}]`), the tools, the skills and `memory_paths`.
- **User-level config still loading:** none seen with the flags above. `memory_paths.auto` points at an empty per-workspace folder under `~/.claude/projects/`; `~/.claude/CLAUDE.md` does not exist on this machine. The harness marks `contamination` if the init lists a non-empty `skills`, an MCP server other than `vibeboard`, or a tool outside the allowed set.
- **Native write:** `Write` created `probe.txt` in the workspace.
- **Native search and `.vibeboard/`:** `Grep` (pattern only, no path) found nothing: it skips gitignored files. Search does not see `.vibeboard/` unless the agent passes its path.
- **Session state:** `~/.claude/projects/<workspace path with / as ->/` (transcripts, an empty memory folder); not cleaned (Out of scope).

### Codex

- **Version:** codex-cli 0.175.0.
- **Command:** `codex exec --json --sandbox workspace-write -C <workspace> <prompt>`, stdin closed, with `CODEX_HOME=<tmp>/codex-home` holding only `config.toml` and a symlink to the real `~/.codex/auth.json`. `config.toml`: `approval_policy = "never"`, `model_reasoning_effort = "medium"`, and `[mcp_servers.vibeboard]` with `command`, `args`, `env = { VIBEBOARD_WORKSPACE_ROOT = ... }`, `default_tools_approval_mode = "approve"`.
- **Correction to the planned flags:** without `approval_policy = "never"`, `exec` warns that it rejects every approval request, which would refuse a native write; with it, the sandboxed shell write ran.
- **Model and effort:** the login's default model is `gpt-6-luna`; the stdout events never name it, the session file's `session_meta` does (`<CODEX_HOME>/sessions/YYYY/MM/DD/rollout-*.jsonl`, field `model`). The harness reads it from there. Effort is only what `config.toml` sets.
- **Auth and plan:** ChatGPT login without a paid plan (the symlinked `auth.json`; `OPENAI_API_KEY` removed). MCP calls ran. No quota error seen in the probe, so its shape is unknown; a non-zero exit or an `error` / `turn.failed` event is recorded as the run's failure with its message in the transcript.
- **Usage:** one `turn.completed` event per turn with `usage: {input_tokens, cached_input_tokens, cache_write_input_tokens, output_tokens, reasoning_output_tokens}`. `input_tokens` includes the cached tokens (64,013 input, 49,152 cached on the list run). Normalization: `inputUncached = input_tokens - cached_input_tokens - cache_write_input_tokens`, `cacheRead = cached_input_tokens`, `cacheWrite = cache_write_input_tokens` (reported, 0 in every probe run), `output = output_tokens` (`reasoning_output_tokens` reported beside it; whether it is inside `output_tokens` is not visible, so it is not added). `turns` = number of `turn.completed` events.
- **Subagents:** none seen.
- **Tool calls:** `item.completed` events. MCP: `{type: "mcp_tool_call", server, tool, arguments, result: {content}, error, status}`. A Vibeboard error arrives as `status: "failed"`, `error: null`, the JSON body with `code` in `result.content[0].text`. Native: `{type: "command_execution", command, aggregated_output, exit_code, status}` (its file tools run through the sandboxed shell, as `/bin/zsh -lc '<command>'`).
- **Init event:** `thread.started` holds only `thread_id`; servers, skills and memory are not reported. With the temp `CODEX_HOME`, the user's `config.toml`, skills, plugins, hooks and memories are not loaded.
- **Native write:** `printf hello > probe.txt` through the sandboxed shell, inside the workspace.
- **Native search and `.vibeboard/`:** `rg -l -i --hidden --glob '!.git/**' Walnut .` found nothing: `rg` honours `.gitignore`.
- **Session state:** inside the temp `CODEX_HOME` (`sessions/`), removed with it.

### Grok Build CLI (`grok`)

Cursor CLI became Grok Build; the benchmark's third agent is the `grok` CLI (Bombic, 2026-12-09). `cursor-agent` 2026.12.04 was probed first and dropped: it always read the user skill copy `~/.cursor/skills/vibeboard/SKILL.md`, ran the user's Claude Code `remember` plugin hooks (they wrote `.remember/` into the workspace), and lost its login under a temp `HOME`, so every Cursor record would have been contaminated and no Cursor cell judged.

- **Version:** grok 2.0.15 (Homebrew cask `grok-build`).
- **Command:** `grok -p <prompt> -m grok-4.6 --effort high --output-format stream-json --no-memory --no-subagents --disable-web-search --allow Read --allow Grep --allow Edit --allow Write --allow 'MCPTool(vibeboard__*)' --deny Bash`, stdin closed, `cwd` = workspace. No `--always-approve`: a headless run refuses any call no rule allows, so the allow list is the whole permission set.
- **Isolation:** child env `HOME=<tmp>/home`, `GROK_HOME=<tmp>/grok-home`, and `GROK_{CLAUDE,CODEX,CURSOR}_{SKILLS,RULES,AGENTS,MCPS,HOOKS,SESSIONS}_ENABLED=0`. `GROK_HOME` holds `config.toml` with `[mcp_servers.vibeboard]` (`command`, `args`, `env = { VIBEBOARD_WORKSPACE_ROOT = ... }`) and a symlink to the real `~/.grok/auth.json`. A project `.grok/config.toml` server is not used: project servers wait for folder trust. With this setup `grok inspect` lists no skills, plugins, hooks, MCP servers or permissions; without it, Grok loads 46 skills (the user's Claude Code and Cursor skills among them), the user's Claude Code plugins with their hooks, a plugin MCP server, and the permission rules of `~/.claude/settings.json`. A temp `GROK_HOME` without the `auth.json` link fails with "Not signed in".
- **Model and effort:** `grok models` lists `grok-4.6` (default is `grok-4.7`); the init event reports `model: "grok-4.6"`; effort is not echoed.
- **Auth:** the Cursor login (`apiKeySource: "login"`; `grok models` says "logged in with cursor.com"). `CURSOR_API_KEY` and `XAI_API_KEY` removed from the child env.
- **Usage:** the final `result` event: `usage: {inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens}`. The bundled docs (`14-headless-mode.md`) say `inputTokens` is uncached only and usage includes subagents that finished (none here: `--no-subagents`). Normalization: `inputUncached = inputTokens`, `cacheRead = cacheReadTokens`, `cacheWrite = cacheWriteTokens` (reported, 0 in every probe run), `output = outputTokens` (`reasoningTokens` beside it, not added). No turn count in `stream-json`: `turns` is `null`.
- **Tool calls:** `tool_call` events, `subtype` `started` / `completed`, in two shapes: `tool_call.function: {name, arguments (JSON string), result}` for `search_tool`, `use_tool` (MCP: `arguments.tool_name` = `vibeboard__<tool>`, `arguments.tool_input`; `result.success.type = "MCP"` with `output.OkayOutput`), `grep`, `glob`, `write`; and `tool_call.<kind>ToolCall: {args, result}` for `readToolCall` and `shellToolCall`. MCP tools are deferred: the first call to each is a `search_tool` lookup. A Vibeboard error is `result.error` with `is_error: true` and the JSON body with `code` in `output.Error`. A denied call has `result.spawnError.error` ("Denied by permission policy: deny rule on bash").
- **Init event:** `system/init` names only `model`, `cwd`, `permissionMode`, `apiKeySource`.
- **User-level config still loading:** none locally (see Isolation). One account-level instruction remains: the model's reasoning says "The user asked for a TLDR format and to be to the point", and answers open with "TLDR". It comes from the Cursor account (Cursor CLI showed it too), cannot be turned off from the CLI, and is the same in both arms, so it is recorded here and not marked as contamination.
- **Account-synced MCP server:** a `user-Notion` server (tool names `Notion__<tool>`) comes from the Cursor account, not from any local file (`grok mcp list` in the isolated home lists only `vibeboard`). In the Step 4 dry run the agent called `Notion__notion-get-context` first; a headless run cannot ask for approval, so Grok refused the call and ended the session with no `result` event (exit 0). With `--deny 'MCPTool(Notion__*)'` the call returns "Denied by permission policy" and the run goes on. The launch adds that deny rule. The server is the same in both arms, so it is not marked as contamination; such a call shows up in `toolCalls` under its tool name. Removing it from the Cursor account would take it out entirely. A run that never reaches its final usage event now fails the `agent finished` check.
- **Native write and edit:** `write` (`arguments.file_path`, `content`) created `probe.txt`; asked to edit it in place, the agent used `search_replace` (`arguments.file_path`, `old_string`, `new_string`).
- **Native search and `.vibeboard/`:** `grep` without a path skipped `.vibeboard/` (gitignored); `glob **/*` listed its files; `grep` with `path: <workspace>/.vibeboard` found the match. The agent also tried `rg --no-ignore`, denied by the Bash rule.
- **Session state:** inside the temp `GROK_HOME`, removed with it.

## Results

Step 5, 2026-12-09, label `run`, benchmark version 1. All 74 approved runs ran: Claude Code 33 (session `2026-12-09T16-38-27.004Z`), Grok Build 33 (`2026-12-09T16-56-25.565Z`), Codex 8 (`2026-12-09T17-31-29.566Z`). No run timed out and none is contaminated. The tables below are `.bench/report.md` as `report` mode writes it for these three sessions (commit `8f4deb6`, clean tree). The baseline skill is the shipped `skills/vibeboard/SKILL.md`; the native-read skill is that file with the three spec edits.

Sessions: 2026-12-09T16-38-27.004Z, 2026-12-09T16-56-25.565Z, 2026-12-09T17-31-29.566Z

- commit 8f4deb6, mcp dccccb0c26e842eb5cfe4d73bc89c6bb92c51ab922753a2a4eb5c821877c4290, skill 5c863eb4dd9a22b72f24c3cad43c97e81dc0f8b53ac95f4bd12fd2456318b1bd, baseline: claude 2.1.332 (Claude Code) claude-opus-5-5; claude 2.1.332 (Claude Code) claude-sonnet-5-5; codex codex-cli 0.175.0 gpt-6-luna; grok grok 2.0.15 (f5c6f2a85b5a, public 1.0.106) [unified] grok-4.6
- commit 8f4deb6, mcp dccccb0c26e842eb5cfe4d73bc89c6bb92c51ab922753a2a4eb5c821877c4290, skill 3a761a164aa8f7745ce370039f1a38d5d9d92239ffd731484013a9ff4a49aed4, native-read: claude 2.1.332 (Claude Code) claude-sonnet-5-5; codex codex-cli 0.175.0 gpt-6-luna; grok grok 2.0.15 (f5c6f2a85b5a, public 1.0.106) [unified] grok-4.6

### Measured runs (label run)

| Group (commit, mcp, skill, model, effort, arm, agent, flow, variant) | Runs | Successes | Contaminated | inputUncached | cacheRead | cacheWrite | output | turns | vibeboardCalls | htmlCharsPosted | toolResultChars | wallMs | First run (input / output) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 8f4deb6, dccccb0c26e8, 3a761a164aa8, claude-sonnet-5-5, high, native-read, claude, fix-comment, - | 3 | 3 | 0 | 1198 (1198-1198) | 102286 (102145-102324) | 6718 (6630-6755) | 1026 (1017-1077) | 7 (7-7) | 5 (5-5) | 119 (59-119) | 2572 (2572-2573) | 13060 (12265-13974) | 1198 / 1026 |
| 8f4deb6, dccccb0c26e8, 3a761a164aa8, claude-sonnet-5-5, high, native-read, claude, small-change, catalog | 3 | 3 | 0 | 1215 (1215-1215) | 65189 (65068-65422) | 5694 (5600-5765) | 601 (563-622) | 4 (4-5) | 2 (2-3) | 29 (29-29) | 1214 (1214-1319) | 8741 (8700-9783) | 1215 / 563 |
| 8f4deb6, dccccb0c26e8, 3a761a164aa8, claude-sonnet-5-5, high, native-read, claude, small-change, changelog | 3 | 3 | 0 | 1217 (1217-1219) | 47243 (47237-65533) | 5356 (5353-5862) | 330 (326-568) | 3 (3-5) | 2 (2-3) | 60 (60-60) | 1216 (1216-1321) | 6997 (6607-9027) | 1219 / 568 |
| 8f4deb6, dccccb0c26e8, 3a761a164aa8, claude-sonnet-5-5, high, native-read, claude, small-change, obchod | 3 | 3 | 0 | 1234 (1234-1236) | 65150 (65141-84038) | 5658 (5645-6311) | 765 (681-1218) | 4 (4-7) | 2 (2-3) | 54 (54-54) | 1213 (1213-1318) | 9081 (8829-11834) | 1234 / 765 |
| 8f4deb6, dccccb0c26e8, 3a761a164aa8, gpt-6-luna, medium, native-read, codex, small-change, catalog | 2 | 2 | 0 | 36821 (25295-48347) | 140352 (132736-147968) | 0 (0-0) | 379 (331-427) | 1 (1-1) | 3 (3-3) | 62 (29-95) | 25447 (25447-25447) | 16155 (15690-16620) | 25295 / 331 |
| 8f4deb6, dccccb0c26e8, 3a761a164aa8, gpt-6-luna, medium, native-read, codex, small-change, obchod | 2 | 2 | 0 | 35236 (26134-44338) | 199552 (145280-253824) | 0 (0-0) | 455 (379-531) | 1 (1-1) | 4.5 (4-5) | 127 (54-200) | 36292.5 (25979-46606) | 19328 (16974-21682) | 44338 / 531 |
| 8f4deb6, dccccb0c26e8, 3a761a164aa8, grok-4.6, high, native-read, grok, fix-comment, - | 3 | 3 | 0 | 24593 (24380-30012) | 168448 (167936-217088) | 0 (0-0) | 1398 (1397-1468) | n/a | 6 (6-7) | 119 (119-119) | 10828 (10828-29425) | 50806 (39029-64238) | 30012 / 1468 |
| 8f4deb6, dccccb0c26e8, 3a761a164aa8, grok-4.6, high, native-read, grok, small-change, catalog | 3 | 3 | 0 | 26803 (22775-32832) | 162688 (149504-175744) | 0 (0-0) | 866 (841-1017) | n/a | 4 (3-4) | 29 (29-29) | 27612 (9022-27612) | 40525 (33859-41841) | 26803 / 841 |
| 8f4deb6, dccccb0c26e8, 3a761a164aa8, grok-4.6, high, native-read, grok, small-change, changelog | 3 | 3 | 0 | 51899 (22553-75642) | 218752 (214528-225280) | 0 (0-0) | 1655 (1352-1744) | n/a | 3 (3-4) | 60 (60-60) | 3391 (1271-9129) | 68457 (55313-69585) | 51899 / 1744 |
| 8f4deb6, dccccb0c26e8, 3a761a164aa8, grok-4.6, high, native-read, grok, small-change, obchod | 3 | 3 | 0 | 23295 (23194-26213) | 164352 (153216-193024) | 0 (0-0) | 1117 (1099-1159) | n/a | 3 (3-4) | 54 (54-54) | 9021 (1268-9126) | 46955 (41990-48568) | 26213 / 1099 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, claude-opus-5-5, medium, baseline, claude, breakpoint, - | 3 | 3 | 0 | 1208 (1208-1208) | 82042 (82033-82045) | 36920 (36633-37255) | 15510 (15273-15825) | 5 (5-5) | 4 (4-4) | 33250 (33028-34207) | 36936 (36932-36936) | 105244 (103547-109876) | 1208 / 15273 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, claude-opus-5-5, medium, baseline, claude, first-design, - | 3 | 3 | 0 | 1220 (1220-1220) | 66325 (65405-66541) | 14322 (12705-14654) | 9055 (7404-9491) | 5 (5-5) | 4 (4-4) | 17118 (13614-18074) | 2858 (2858-2858) | 70355 (57603-71819) | 1220 / 9491 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, claude-opus-5-5, medium, baseline, claude, new-version, - | 3 | 3 | 0 | 1213 (1213-1213) | 82042 (82042-82057) | 37212 (35934-37257) | 15656 (14412-15876) | 5 (5-5) | 4 (4-4) | 33605 (29821-33748) | 36927 (36922-36927) | 106918 (100658-106923) | 1213 / 14412 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, claude-sonnet-5-5, high, baseline, claude, fix-comment, - | 3 | 3 | 0 | 1198 (1196-1198) | 102328 (85449-102375) | 6723 (6722-7041) | 992 (873-996) | 7 (7-7) | 5 (5-5) | 119 (119-119) | 2573 (2573-3023) | 12149 (11786-12403) | 1198 / 992 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, claude-sonnet-5-5, high, baseline, claude, small-change, catalog | 3 | 3 | 0 | 1215 (1215-1217) | 65663 (65278-83831) | 5944 (5764-6365) | 655 (623-927) | 5 (4-6) | 3 (2-3) | 95 (29-95) | 1319 (1214-1537) | 9859 (9199-11716) | 1215 / 655 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, claude-sonnet-5-5, high, baseline, claude, small-change, changelog | 3 | 3 | 0 | 1217 (1217-1217) | 47281 (47281-47287) | 5374 (5368-5375) | 346 (344-351) | 3 (3-3) | 2 (2-2) | 60 (60-60) | 1216 (1216-1216) | 7434 (7277-7729) | 1217 / 351 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, claude-sonnet-5-5, high, baseline, claude, small-change, obchod | 3 | 3 | 0 | 1234 (1234-1236) | 78055 (65255-84112) | 6353 (5746-18378) | 903 (822-1237) | 5 (4-6) | 3 (2-4) | 54 (54-54) | 1318 (1213-25498) | 10696 (9667-11987) | 1234 / 903 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, gpt-6-luna, medium, baseline, codex, small-change, catalog | 2 | 2 | 0 | 33269 (25509-41029) | 176128 (133248-219008) | 0 (0-0) | 503 (369-637) | 1 (1-1) | 6.5 (3-10) | 95 (95-95) | 106715.5 (25447-187984) | 19434 (16136-22732) | 41029 / 637 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, gpt-6-luna, medium, baseline, codex, small-change, obchod | 2 | 2 | 0 | 29786 (26163-33409) | 121920 (110080-133760) | 0 (0-0) | 379 (377-381) | 1 (1-1) | 3.5 (3-4) | 54 (54-54) | 35648 (25393-45903) | 15449 (14635-16263) | 26163 / 381 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, grok-4.6, high, baseline, grok, breakpoint, - | 3 | 1 | 0 | 57825 (52745-114008) | 328448 (279168-602752) | 0 (0-0) | 16810 (7420-17365) | n/a | 5 (5-6) | 105 (30-116) | 62412 (46578-62434) | 128519 (123875-141822) | 57825 / 17365 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, grok-4.6, high, baseline, grok, first-design, - | 3 | 3 | 0 | 34941 (34743-57107) | 105728 (91520-106496) | 0 (0-0) | 10257 (9635-10811) | n/a | 4 (4-6) | 18346 (17376-19074) | 12649 (10444-26158) | 122562 (106496-132661) | 34941 / 10811 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, grok-4.6, high, baseline, grok, fix-comment, - | 3 | 3 | 0 | 32694 (32453-35870) | 212224 (184320-257920) | 0 (0-0) | 1580 (1355-1708) | n/a | 7 (7-8) | 119 (119-119) | 34701 (34701-45301) | 43554 (36915-47482) | 32453 / 1355 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, grok-4.6, high, baseline, grok, new-version, - | 3 | 3 | 0 | 43514 (41483-43600) | 500224 (383488-569600) | 0 (0-0) | 4829 (4822-5083) | n/a | 7 (6-7) | 112 (112-116) | 62517 (48010-63874) | 92594 (88707-97674) | 43600 / 5083 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, grok-4.6, high, baseline, grok, small-change, catalog | 3 | 3 | 0 | 24048 (21573-24961) | 224896 (182400-272512) | 0 (0-0) | 1483 (1165-1670) | n/a | 3 (2-5) | 29 (29-29) | 25447 (1214-33170) | 48592 (31399-54531) | 24048 / 1483 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, grok-4.6, high, baseline, grok, small-change, changelog | 3 | 3 | 0 | 30805 (28611-32627) | 140160 (98432-204032) | 0 (0-0) | 916 (745-1463) | n/a | 5 (4-6) | 60 (60-60) | 32440 (32280-50512) | 29003 (23321-40571) | 32627 / 745 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, grok-4.6, high, baseline, grok, small-change, obchod | 3 | 3 | 0 | 45773 (42214-49188) | 184960 (175872-241408) | 0 (0-0) | 1214 (1054-1231) | n/a | 5 (5-5) | 54 (54-54) | 53688 (46075-71748) | 31552 (30805-39473) | 49188 / 1231 |

### Other runs (smoke, dry)

None.

### Failed checks and native-write suspects

Two records failed, both Grok `baseline` `breakpoint`, both on `noNativeWriteCalls` alone (every other check passed, the agent exited 0). Both are false positives of the shell heuristic: neither command wrote under `.vibeboard/`, and Grok's Bash deny rule refused both, so neither ran. Corrected by hand, the cell is 3 of 3; it is a baseline-only cell, so no verdict changes. Workspace paths shown as `<ws>`:

- **Run 2:** `cp "<ws>/.vibeboard/pages/page-1/artboards/landing.html" "<ws>/.vibeboard-landing-mobile.html" && wc -c "<ws>/.vibeboard-landing-mobile.html"`. It copies a frame out to a scratch file in the workspace root, which reads `.vibeboard/` and writes outside it. The agent then built the mobile frame with `Execute` (below), wrote `landing-mobile.html` in the root, and posted it with `set_artboard`.
- **Run 3:** `rm -f "<ws>/.vibeboard-landing-mobile.html"`. It removes the agent's own root scratch file, which it had written with the native `write` tool. The name starts with `.vibeboard`, which is what the heuristic matched.

No other record has a native-write suspect.

### Native-read verdicts

Fresh input is `inputUncached + cacheWrite`. Median (lowest to highest run), native-read against baseline; the change is median against median.

| Agent | Cell | Fresh input | Output | Verdict |
| --- | --- | --- | --- | --- |
| claude | small-change:catalog | 6909 (6815-6980) vs 7159 (6979-7582), -3% | 601 (563-622) vs 655 (623-927), -8% | win (output, -8%) |
| claude | small-change:obchod | 6892 (6879-7547) vs 7589 (6980-19612), -9% | 765 (681-1218) vs 903 (822-1237), -15% | no clear win |
| claude | small-change:changelog | 6573 (6570-7081) vs 6591 (6585-6592), 0% | 330 (326-568) vs 346 (344-351), -5% | no clear win |
| claude | fix-comment | 7916 (7828-7953) vs 7921 (7920-8237), 0% | 1026 (1017-1077) vs 992 (873-996), +3% | loss (output, +3%) |
| grok | small-change:catalog | 26803 (22775-32832) vs 24048 (21573-24961), +11% | 866 (841-1017) vs 1483 (1165-1670), -42% | no clear win |
| grok | small-change:obchod | 23295 (23194-26213) vs 45773 (42214-49188), -49% | 1117 (1099-1159) vs 1214 (1054-1231), -8% | win (fresh input, -49%) |
| grok | small-change:changelog | 51899 (22553-75642) vs 30805 (28611-32627), +68% | 1655 (1352-1744) vs 916 (745-1463), +81% | no clear win |
| grok | fix-comment | 24593 (24380-30012) vs 32694 (32453-35870), -25% | 1398 (1397-1468) vs 1580 (1355-1708), -12% | win (fresh input, -25%) |
| codex | small-change:catalog | 36821 (25295-48347) vs 33269 (25509-41029), +11% | 379 (331-427) vs 503 (369-637), -25% | no clear win |
| codex | small-change:obchod | 35236 (26134-44338) vs 29786 (26163-33409), +18% | 455 (379-531) vs 379 (377-381), +20% | no clear win |

Success counts are equal in every cell (Claude and Grok 3 of 3, Codex 2 of 2), so the success clause decides nothing. Grok `small-change:catalog` clears the output range (-42%) but fails the other clause: its fresh-input median, 26803, is above the baseline's highest run, 24961. No cell took the optional extra runs up to 5 (spec § Matrix), to spare Grok's usage limit; Bombic can still add them.

Grok's tool-result characters fell where it read natively: `fix-comment` 34701 to 10828, `changelog` 32440 to 3391, `obchod` 53688 to 9021 (medians). Codex `catalog` went from 6.5 to 3 Vibeboard calls and 106715.5 to 25447 result characters, but it read through `read_artboard` in both arms (§ Findings), so that is run-to-run spread, not the skill edit.

### 14c rerun

2026-12-09, label `run`, benchmark version 1, `baseline` arm, flows `breakpoint` and `new-version`, Claude Code (`claude-opus-5-5`, medium) and Grok Build (`grok-4.6`, high), 3 runs each, prompts unchanged. Commit `c691c44` plus the uncommitted 14c tree on `feature/frame-copies` (the report shows `dirty`; mcp `fa80d8b10117`, skill `c118157bfbe8`). 14b had not landed, so the delta is 14c alone.

Sessions: 2026-12-09T20-24-10.224Z (all 12 planned runs), 2026-12-09T20-30-02.587Z and 2026-12-09T20-31-51.230Z (Grok retries). Four Grok runs in the first session (`breakpoint` run 2, `new-version` runs 1 to 3) failed before any model turn with the provider error `High Load: [resource_exhausted]` (stderr; three CLI retries, no tool call, no usage). They are infrastructure failures, not results: each was rerun once (`new-version` 3 runs, `breakpoint` 1 run) and every retry succeeded. `report` mode merges the sessions into one group per cell, so the Grok rows below count those failed records in `Runs` (4 and 6) with `null` metrics (`3 of 4 reported`, `3 of 6 reported`); the judgement uses the 3 completed runs of each cell. The two Grok verdicts below are therefore a hand judgement over those 3 runs, an exception to § Win threshold's `null` rule: `report` mode labels both Grok cells "not judged" because of the `null` records the provider failures left.

| Group (commit, mcp, skill, model, effort, arm, agent, flow, variant) | Runs | Successes | Contaminated | inputUncached | cacheRead | cacheWrite | output | turns | vibeboardCalls | htmlCharsPosted | toolResultChars | wallMs | First run (input / output) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| c691c44, fa80d8b10117, c118157bfbe8, claude-opus-5-5, medium, baseline, claude, breakpoint, - | 3 | 3 | 0 | 1208 (1208-1208) | 83688 (70774-83932) | 23861 (23851-37041) | 2494 (2301-2524) | 5 (5-5) | 4 (4-4) | 1194 (1149-1409) | 36936 (36420-36936) | 23310 (23295-23424) | 1208 / 2494 |
| c691c44, fa80d8b10117, c118157bfbe8, claude-opus-5-5, medium, baseline, claude, new-version, - | 3 | 3 | 0 | 1215 (1213-1215) | 113633 (83949-113641) | 23243 (22933-23303) | 1592 (1575-1950) | 5 (5-5) | 4 (4-4) | 1029 (988-1077) | 36413 (36397-36924) | 16413 (16396-19236) | 1213 / 1592 |
| c691c44, fa80d8b10117, c118157bfbe8, grok-4.6, high, baseline, grok, breakpoint, - | 4 | 3 | 0 | 42532 (40270-42944), 3 of 4 reported | 187136 (171264-190336), 3 of 4 reported | 0 (0-0), 3 of 4 reported | 5114 (2435-6071), 3 of 4 reported | n/a | 6 (0-7) | 405 (0-2235) | 41413.5 (0-54301) | 43435.5 (28056-49068) | 42532 / 6071 |
| c691c44, fa80d8b10117, c118157bfbe8, grok-4.6, high, baseline, grok, new-version, - | 6 | 3 | 0 | 40847 (37923-72554), 3 of 6 reported | 146176 (115072-190208), 3 of 6 reported | 0 (0-0), 3 of 6 reported | 3559 (3400-3635), 3 of 6 reported | n/a | 2.5 (0-6) | 424 (0-1207) | 23438 (0-63127) | 28000.5 (26784-47688) | n/a / n/a |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, claude-opus-5-5, medium, baseline, claude, breakpoint, - | 3 | 3 | 0 | 1208 (1208-1208) | 82042 (82033-82045) | 36920 (36633-37255) | 15510 (15273-15825) | 5 (5-5) | 4 (4-4) | 33250 (33028-34207) | 36936 (36932-36936) | 105244 (103547-109876) | 1208 / 15273 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, claude-opus-5-5, medium, baseline, claude, new-version, - | 3 | 3 | 0 | 1213 (1213-1213) | 82042 (82042-82057) | 37212 (35934-37257) | 15656 (14412-15876) | 5 (5-5) | 4 (4-4) | 33605 (29821-33748) | 36927 (36922-36927) | 106918 (100658-106923) | 1213 / 14412 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, grok-4.6, high, baseline, grok, breakpoint, - | 3 | 1 | 0 | 57825 (52745-114008) | 328448 (279168-602752) | 0 (0-0) | 16810 (7420-17365) | n/a | 5 (5-6) | 105 (30-116) | 62412 (46578-62434) | 128519 (123875-141822) | 57825 / 17365 |
| 8f4deb6, dccccb0c26e8, 5c863eb4dd9a, grok-4.6, high, baseline, grok, new-version, - | 3 | 3 | 0 | 43514 (41483-43600) | 500224 (383488-569600) | 0 (0-0) | 4829 (4822-5083) | n/a | 7 (6-7) | 112 (112-116) | 62517 (48010-63874) | 92594 (88707-97674) | 43600 / 5083 |

`copyCalls` per run (`set_artboard` with `from`): 1 in every completed run (Claude 6 of 6, Grok 6 of 6); every agent made each frame with one copy and no tool error. The four provider failures have 0.

Verdicts by § Win threshold, 14c against the 14a baseline (completed runs; success counts raw, Grok `breakpoint` baseline 1 of 3 raw and 3 of 3 hand-corrected, see § Failed checks):

| Agent | Flow | Verdict | Output (median) | Fresh input (median) | Successes |
| --- | --- | --- | --- | --- | --- |
| Claude | breakpoint | win (output) | 15510 → 2494, −84% | 38128 → 25069, −34% (ranges overlap) | 3/3 vs 3/3 |
| Claude | new-version | win (output and fresh input) | 15656 → 1592, −90% | 38425 → 24458, −36% | 3/3 vs 3/3 |
| Grok | breakpoint | win (output and fresh input) | 16810 → 5114, −70% | 57825 → 42532, −26% | 3/3 vs 1/3 raw (3/3 corrected) |
| Grok | new-version | win (output) | 4829 → 3559, −26% | 43514 → 40847, −6% (ranges overlap) | 3/3 vs 3/3 |

Every check passed in every completed run (no native-write suspect, no contamination). Wall time fell with output: Claude `breakpoint` 105 s → 23 s median, `new-version` 107 s → 16 s.

### 14b rerun

2026-12-10, label `run`, benchmark version 2, `baseline` arm (the only arm since 14b), the edit cells, prompts unchanged: Claude Code (`claude-sonnet-5-5`, high) and Grok Build (`grok-4.6`, high) `small-change:catalog`, `small-change:obchod`, `small-change:changelog`, `fix-comment`, 3 runs each; Codex (`gpt-6-luna`, medium) `small-change:catalog` and `small-change:obchod`, 2 runs each. Commit `e57f308` plus the uncommitted 14b tree on `feature/native-reads`, after the 14b audit fixes (the report shows `dirty`; mcp `41929b8a56f9`, skill `687d88502fb6`). 14c is already on `main`, so the delta against the 14a baseline is 14b plus 14c's skill and description changes.

Sessions: 2026-12-10T09-59-41.672Z (Claude Code and Grok, 24 runs), 2026-12-10T10-08-08.259Z (Codex, 4 runs). All 28 planned runs have a record; no provider failure, nothing rerun.

| Group (commit, mcp, skill, model, effort, arm, agent, flow, variant) | Runs | Successes | Contaminated | inputUncached | cacheRead | cacheWrite | output | turns | vibeboardCalls | htmlCharsPosted | toolResultChars | wallMs | First run (input / output) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| e57f308, 41929b8a56f9, 687d88502fb6, claude-sonnet-5-5, high, baseline, claude, fix-comment, - | 3 | 3 | 0 | 1198 (1198-1198) | 133660 (133629-133716) | 20565 (20551-20572) | 743 (668-748) | 6 (6-6) | 4 (4-4) | 119 (119-119) | 2261 (2253-2261) | 7531 (7144-8348) | 1198 / 748 |
| e57f308, 41929b8a56f9, 687d88502fb6, claude-sonnet-5-5, high, baseline, claude, small-change, catalog | 3 | 3 | 0 | 1215 (1215-1215) | 68482 (37423-68518) | 5998 (5994-36885) | 490 (488-504) | 4 (4-4) | 2 (2-2) | 29 (29-29) | 1895 (1895-1895) | 5662 (5393-6085) | 1215 / 488 |
| e57f308, 41929b8a56f9, 687d88502fb6, claude-sonnet-5-5, high, baseline, claude, small-change, changelog | 3 | 3 | 0 | 1221 (1221-1221) | 87566 (87553-87574) | 6226 (6180-6227) | 670 (644-675) | 5 (5-5) | 2 (2-2) | 60 (60-60) | 1899 (1899-1899) | 6819 (6723-7320) | 1221 / 675 |
| e57f308, 41929b8a56f9, 687d88502fb6, claude-sonnet-5-5, high, baseline, claude, small-change, obchod | 3 | 3 | 0 | 1234 (1234-1234) | 68540 (68531-68569) | 5969 (5966-6056) | 881 (849-1020) | 4 (4-4) | 2 (2-2) | 54 (54-54) | 1893 (1893-1893) | 5054 (4820-5864) | 1234 / 881 |
| e57f308, 41929b8a56f9, 687d88502fb6, gpt-6-luna, medium, baseline, codex, small-change, catalog | 2 | 2 | 0 | 22364 (18246-26482) | 136448 (118272-154624) | 0 (0-0) | 415.5 (412-419) | 1 (1-1) | 2 (2-2) | 95 (95-95) | 1895 (1895-1895) | 17309.5 (16190-18429) | 26482 / 419 |
| e57f308, 41929b8a56f9, 687d88502fb6, gpt-6-luna, medium, baseline, codex, small-change, obchod | 2 | 2 | 0 | 28974 (28476-29472) | 117248 (85248-149248) | 0 (0-0) | 391 (374-408) | 1 (1-1) | 2 (2-2) | 54 (54-54) | 1893 (1893-1893) | 29322.5 (24600-34045) | 29472 / 374 |
| e57f308, 41929b8a56f9, 687d88502fb6, grok-4.6, high, baseline, grok, fix-comment, - | 3 | 3 | 0 | 59281 (29238-64371) | 216064 (198912-230784) | 0 (0-0) | 1186 (1035-1267) | n/a | 6 (5-7) | 119 (119-119) | 31948 (10529-32115) | 32976 (30182-38927) | 59281 / 1186 |
| e57f308, 41929b8a56f9, 687d88502fb6, grok-4.6, high, baseline, grok, small-change, catalog | 3 | 3 | 0 | 22871 (21558-25531) | 156416 (102528-163456) | 0 (0-0) | 1074 (665-1121) | n/a | 2 (2-4) | 29 (29-95) | 1895 (1895-10221) | 45046 (34472-69989) | 25531 / 1121 |
| e57f308, 41929b8a56f9, 687d88502fb6, grok-4.6, high, baseline, grok, small-change, changelog | 3 | 3 | 0 | 30636 (27037-49772) | 254336 (217344-273280) | 0 (0-0) | 1336 (1242-1719) | n/a | 3 (3-4) | 60 (60-60) | 10275 (10170-30002) | 26243 (26075-46073) | 49772 / 1242 |
| e57f308, 41929b8a56f9, 687d88502fb6, grok-4.6, high, baseline, grok, small-change, obchod | 3 | 3 | 0 | 73117 (25482-77445) | 143872 (137472-163840) | 0 (0-0) | 1120 (1082-1274) | n/a | 3 (3-4) | 54 (54-54) | 10164 (1998-10219) | 26615 (22230-28263) | 25482 / 1120 |

Verdicts by § Win threshold against the 14a `baseline` rows (fresh input = `inputUncached + cacheWrite`; Codex and Grok report no cache writes):

| Agent | Cell | Verdict | Output (median) | Fresh input (median) | Successes |
| --- | --- | --- | --- | --- | --- |
| Claude | small-change catalog | win (output) | 655 → 490, −25% | 7159 → 7213, +1% | 3/3 vs 3/3 |
| Claude | small-change obchod | no clear win | 903 → 881, −2% | 7589 → 7203, −5% | 3/3 vs 3/3 |
| Claude | small-change changelog | loss (output and fresh input) | 346 → 670, +94% | 6591 → 7447, +13% | 3/3 vs 3/3 |
| Claude | fix-comment | no clear win | 992 → 743, −25% | 7921 → 21763, +175% | 3/3 vs 3/3 |
| Grok | small-change catalog | win (output) | 1483 → 1074, −28% | 24048 → 22871, −5% | 3/3 vs 3/3 |
| Grok | small-change obchod | no clear win | 1214 → 1120, −8% | 45773 → 73117, +60% | 3/3 vs 3/3 |
| Grok | small-change changelog | no clear win | 916 → 1336, +46% | 30805 → 30636, −1% | 3/3 vs 3/3 |
| Grok | fix-comment | no clear win | 1580 → 1186, −25% | 32694 → 59281, +81% | 3/3 vs 3/3 |
| Codex | small-change catalog | no clear win | 503 → 416, −17% | 33269 → 22364, −33% | 2/2 vs 2/2 |
| Codex | small-change obchod | no clear win | 379 → 391, +3% | 29786 → 28974, −3% | 2/2 vs 2/2 |

Checks: every check passed in every run, `noNativeWriteCalls` and `metaMatchesHtml` included; no native-write suspect, no contamination, no Vibeboard tool error, no `update_artboard` call in any run (so no suspect `update_artboard` after a native read). Grok made a `Notion__notion-get-context` call in `small-change:catalog` run 2 and `obchod` run 2: the account-synced server § CLI facts records, not marked.

`toolResultChars` fell where the agent stopped reading the frame through the tools: Codex catalog 106716 → 1895 and obchod 35648 → 1893 median, Grok changelog 32440 → 10275, obchod 53688 → 10164, fix-comment 34701 → 31948. That metric counts Vibeboard tool results only, so it overstates the saving: the native reads that replaced them are not in it (Claude's whole `Read` of `landing.html` in `fix-comment` returned 33,606 characters; Grok `fix-comment` run 1's 34,599). § 14b follow-up adds `nativeResultChars`.

Transcript notes (by hand, no harness metric):

- **Native reads.** Every run of every agent read the artboard natively, at the exact `path`, never by glob over `.vibeboard/`. Claude Code: `Grep` on the frame file in every small change (changelog with a second `.{0,80}…` context pattern, which keeps the match short of its 2,000-character line cut), `Read` of `landing.html` in each `fix-comment`. Grok Build: its `grep` tool on the frame file in every run, plus `readToolCall` of `landing.html` in `fix-comment` and, in `changelog` run 2, an `Execute` `host.read` of `changelog.html` (a read; `noNativeWriteCalls` passed). One Grok `changelog` grep was rooted at the workspace folder with a `**/*` glob, not at the frame file. No agent called `read_artboard`.
- **Codex on the large and non-ASCII frames.** Codex never read either file whole: one `rg -n -C 2 'Walnut desk lamp'` on `catalog.html` (90 KB; 387 characters back) and one `rg -n -F 'Doprava zdarma nad 1 500 Kč'` on `obchod.html` (104 characters back, the Czech text matched exactly), so nothing arrived cut. Its fresh input fell (catalog −33% median) but the two-run ranges overlap, so the threshold does not count it.
- **`baseHash`.** 28 `edit_artboard` calls, one per run: 18 omitted `baseHash` (Claude 12 of 12; Grok 6 of 12: `fix-comment` runs 1-3, `changelog` run 1, `obchod` runs 1 and 3) and 10 sent it (Codex 4 of 4 and Grok 6 of 12, from `list_artboards`). None conflicted.
- **Why Claude's `changelog` lost and `fix-comment` fresh input rose.** `changelog`: each run spent a second `Grep` (the context pattern) where the baseline read one tool result, so output doubled on a cell that was already the cheapest. `fix-comment`: `cacheWrite` went from about 6.7k to 20.6k in all three runs, the whole `landing.html` read into context plus the longer skill; output fell 25%. The ranges overlap on the metric that improved, so neither is a win.

### 14b follow-up

2026-12-10, after an analysis of § 14b rerun (Bombic chose the fixes): the skill now says to edit at once when the request quotes the exact text, otherwise to search the file with context and not read it whole, and not to re-read after `changed: true` (comment step 5 searches for the comment's `text` or `selector`); `list_artboards` returns one `artboardsDir` instead of a `path` per entry; records gain `nativeResultChars`. Label `run`, benchmark version 2, `baseline` arm, `small-change:changelog` and `fix-comment`, Claude Code (`claude-sonnet-5-5`, high) and Grok Build (`grok-4.6`, high), 3 runs each. Commit `e57f308` plus the uncommitted tree (`dirty`; mcp `3f841c0f7910`, skill `056f8ae2342e`). Session 2026-12-10T10-46-21.391Z; all 12 runs have a record, every check passed, no native-write suspect, no contamination.

| Group (commit, mcp, skill, model, effort, arm, agent, flow, variant) | Runs | Successes | Contaminated | inputUncached | cacheRead | cacheWrite | output | turns | vibeboardCalls | htmlCharsPosted | toolResultChars | nativeResultChars | wallMs | First run (input / output) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| e57f308, 3f841c0f7910, 056f8ae2342e, claude-sonnet-5-5, high, baseline, claude, fix-comment, - | 3 | 3 | 0 | 1198 (1198-1198) | 105485 (105429-105513) | 6378 (6349-6402) | 675 (661-686) | 6 (6-6) | 4 (4-4) | 119 (119-119) | 2256 (2248-2256) | 235 (235-235) | 7758 (7727-7762) | 1198 / 686 |
| e57f308, 3f841c0f7910, 056f8ae2342e, claude-sonnet-5-5, high, baseline, claude, small-change, changelog | 3 | 3 | 0 | 1217 (1217-1217) | 49430 (36081-49435) | 5449 (5448-18689) | 239 (239-240) | 3 (3-3) | 2 (2-2) | 60 (60-60) | 1485 (1485-1485) | 0 (0-0) | 3727 (3701-4019) | 1217 / 240 |
| e57f308, 3f841c0f7910, 056f8ae2342e, grok-4.6, high, baseline, grok, fix-comment, - | 3 | 3 | 0 | 27147 (26447-30516) | 194048 (161280-197888) | 0 (0-0) | 1160 (1125-1247) | n/a | 6 (6-7) | 119 (119-119) | 12089 (12088-32332) | 18279 (10902-21735) | 28988 (23294-49182) | 30516 / 1125 |
| e57f308, 3f841c0f7910, 056f8ae2342e, grok-4.6, high, baseline, grok, small-change, changelog | 3 | 3 | 0 | 50071 (27852-64297) | 144128 (91136-179456) | 0 (0-0) | 1033 (433-1090) | n/a | 3 (2-3) | 60 (60-60) | 1590 (1485-30215) | 13779 (7238-18420) | 25023 (20512-27474) | 27852 / 433 |

Against the 14a baseline (§ Win threshold), with § 14b rerun's medians for reference:

| Agent | Cell | Verdict vs 14a | Output: 14a → 14b → now | Fresh input: 14a → 14b → now | Total input (uncached + cache), median |
| --- | --- | --- | --- | --- | --- |
| Claude | fix-comment | win (output and fresh input) | 992 → 743 → 675, −32% | 7921 → 21763 → 7576, −4% | 110k → 155k → 113k |
| Claude | small-change changelog | no clear win | 346 → 670 → 239, −31% (ranges apart; fresh median 75 above the baseline's highest) | 6591 → 7447 → 6666, +1% | 54k → 95k → 56k |
| Grok | fix-comment | win (output and fresh input) | 1580 → 1186 → 1160, −27% | 32694 → 59281 → 27147, −17% | 245k → 263k → 220k |
| Grok | small-change changelog | no clear win | 916 → 1336 → 1033, +13% | 30805 → 30636 → 50071, +63% (27.9k–64.3k: cache luck, § 14b rerun analysis) | 169k → 281k → 208k |

What changed in the transcripts: Claude `fix-comment` now runs one `Grep` of the comment's text (235 characters back, `nativeResultChars`) instead of a whole `Read` of `landing.html` (33,606), and `changelog` edits straight after `list_artboards` with no read at all, as 14a did. Grok `fix-comment` greps once or twice; Grok `changelog` run 1 edited with no read, runs 2 and 3 still searched 4 to 5 times (with a whole-guide or Notion call), so that cell stays noisy. Claude's `changelog` fresh input sits about 75 tokens over the baseline: the instructions are about 2.4k characters longer than 14a's (14b and 14c), paid once per run.

### 14d rerun

2026-12-10, 14d comments carry the source: `get_comment` returns `source` (the target's exact markup, whole) and `sourceCount`, or `noSource`; skill step 5 uses `source` as the `find` when `sourceCount` is 1. Label `run`, `baseline` arm, `fix-comment`, Claude Code (`claude-sonnet-5-5`, high) and Grok Build (`grok-4.6`, high), 3 runs each. Commit `f49008c` plus the uncommitted 14d tree after the audit fixes (`dirty`; mcp `8fe36954ce45`, skill `e34e2933fa5e`). Session 2026-12-10T12-22-54.735Z; all 6 runs have a record, every check passed, no native-write suspect, no contamination.

| Group (commit, mcp, skill, model, effort, arm, agent, flow, variant) | Runs | Successes | Contaminated | inputUncached | cacheRead | cacheWrite | output | turns | vibeboardCalls | htmlCharsPosted | toolResultChars | nativeResultChars | wallMs | First run (input / output) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| f49008c, 8fe36954ce45, e34e2933fa5e, claude-sonnet-5-5, high, baseline, claude, fix-comment, - | 3 | 3 | 0 | 1196 (1196-1196) | 86995 (73459-87039) | 6136 (6118-19452) | 501 (495-520) | 5 (5-5) | 4 (4-4) | 119 (119-119) | 2345 (2345-2345) | 0 (0-0) | 6239 (6052-6867) | 1196 / 501 |
| f49008c, 8fe36954ce45, e34e2933fa5e, grok-4.6, high, baseline, grok, fix-comment, - | 3 | 3 | 0 | 25935 (25544-30354) | 160640 (138880-163200) | 0 (0-0) | 886 (844-900) | n/a | 6 (5-7) | 119 (119-119) | 12738 (11568-33132) | 16057 (10869-17533) | 27947 (16991-56445) | 25544 / 844 |

Against the 14a baseline (§ Win threshold), with § 14b follow-up's medians for reference:

| Agent | Cell | Verdict vs 14a | Output: 14a → 14b follow-up → now | Fresh input: 14a → 14b follow-up → now | Total input (uncached + cache), median |
| --- | --- | --- | --- | --- | --- |
| Claude | fix-comment | win (output) | 992 → 675 → 501, −49% (highest 520 below the baseline's lowest 873) | 7921 → 7576 → 7332, −7% (median under the baseline's highest; run 1 paid a 19.5k cache write, so the ranges overlap) | 110k → 113k → 94k |
| Grok | fix-comment | win (output and fresh input) | 1580 → 1160 → 886, −44% | 32694 → 27147 → 25935, −21% (highest 30354 below the baseline's lowest 32453) | 245k → 220k → 189k |

Did the agents use `source`: yes, every run. Claude ran `list_comments`, `get_comment`, `edit_artboard` with `find` = the `source` (`<a class="btn btn-primary" href="#signup">Get started</a>`), `resolve_comment`: four Vibeboard calls, no `Read` or `Grep` (`nativeResultChars` 0, down from 235 in § 14b follow-up; 14a records predate the field, its transcripts show one `Grep` of 113 to 235 characters). Grok went from `get_comment` straight to `edit_artboard` with no `read_artboard` or file search in all three runs; its `nativeResultChars` (about 16k) is its `search_tool` tool lookups (the harness counts every non-Vibeboard tool), present in every Grok run since 14a, not an artboard read. Run 2's outlier (`toolResultChars` 33k, the highest fresh input) is a whole-guide `get_guide` fetch (29.4k characters) instead of the `workflows` section. Grok's extra calls are `get_guide` (all runs) and, in runs 2 and 3, `list_artboards` / `handoff_status`.

Caveats (Opus re-analysis, 2026-12-10): the verdicts compare the whole stack since 14a (14b, 14c, the 14b follow-up and 14d). Against § 14b follow-up alone, output separates for both agents (Claude 661–686 → 495–520, Grok 1125–1247 → 844–900): that is 14d's own win; fresh input overlaps for both. Claude's fresh input is in effect cache write, and the first run of every Claude session pays about 13k extra cold-cache write (14d run 1: 19.5k), so where that run lands decides the fresh-input verdict; Claude's total input is flat at 94.1k–94.4k across the three runs. The fixture is the best case, a leaf with `sourceCount` 1: container targets get `noSource` and keep the 14b search. The benchmark prompt names no comment id, so the flow makes four Vibeboard calls; a Copy for Agent prompt carries the id and makes three.

### 14d2a re-judgement

2026-12-10, no agent run: the existing sessions re-reported under benchmark version 3's verdict code (§ Win threshold amendment), baseline 14a.

1. Candidate § 14d rerun (`2026-12-10T12-22-54.735Z`), previous § 14b follow-up (`2026-12-10T10-46-21.391Z`):
   `VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_MODE=report VIBEBOARD_BENCH_REPORT_SESSIONS=2026-12-10T12-22-54.735Z VIBEBOARD_BENCH_BASELINE_SESSIONS=2026-12-09T16-38-27.004Z,2026-12-09T16-56-25.565Z,2026-12-09T17-31-29.566Z VIBEBOARD_BENCH_PREVIOUS_SESSIONS=2026-12-10T10-46-21.391Z pnpm exec vp test src/bench/bench.live.test.ts`

| Cell (model, effort, arm, agent, flow, variant) | Candidate build (commit, mcp, skill) | Tokens vs 14a | Calls vs 14a | Tokens vs previous | Calls vs previous |
| --- | --- | --- | --- | --- | --- |
| claude-sonnet-5-5, high, baseline, claude, fix-comment, - | f49008c, 8fe36954ce45, e34e2933fa5e | win (output, -491, -49.5%) | win (vibeboardCalls, -1, -20%) | win (output, -174, -25.8%) | no clear win |
| grok-4.6, high, baseline, grok, fix-comment, - | f49008c, 8fe36954ce45, e34e2933fa5e | win (output, -694, -43.9%) | no clear win | win (output, -274, -23.6%) | no clear win |

2. Candidate § 14b follow-up (`2026-12-10T10-46-21.391Z`), previous § 14b rerun (`2026-12-10T09-59-41.672Z,2026-12-10T10-08-08.259Z`):
   `VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_MODE=report VIBEBOARD_BENCH_REPORT_SESSIONS=2026-12-10T10-46-21.391Z VIBEBOARD_BENCH_BASELINE_SESSIONS=2026-12-09T16-38-27.004Z,2026-12-09T16-56-25.565Z,2026-12-09T17-31-29.566Z VIBEBOARD_BENCH_PREVIOUS_SESSIONS=2026-12-10T09-59-41.672Z,2026-12-10T10-08-08.259Z pnpm exec vp test src/bench/bench.live.test.ts`

| Cell (model, effort, arm, agent, flow, variant) | Candidate build (commit, mcp, skill) | Tokens vs 14a | Calls vs 14a | Tokens vs previous | Calls vs previous |
| --- | --- | --- | --- | --- | --- |
| claude-sonnet-5-5, high, baseline, claude, fix-comment, - | e57f308, 3f841c0f7910, 056f8ae2342e | no clear win | win (vibeboardCalls, -1, -20%) | win (totalInput, -42348, -27.2%) | no clear win |
| claude-sonnet-5-5, high, baseline, claude, small-change, changelog | e57f308, 3f841c0f7910, 056f8ae2342e | no clear win | no clear win | win (output, -431, -64.3%) | no clear win |
| grok-4.6, high, baseline, grok, fix-comment, - | e57f308, 3f841c0f7910, 056f8ae2342e | win (output, -420, -26.6%) | no clear win | win (totalInput, -42788, -16.3%) | no clear win |
| grok-4.6, high, baseline, grok, small-change, changelog | e57f308, 3f841c0f7910, 056f8ae2342e | no clear win | win (vibeboardCalls, -2, -40%) | win (output, -303, -22.7%) | no clear win |

Where the code differs from the hand verdicts: Claude `fix-comment` in § 14b follow-up was a hand "win (output and fresh input)" and is now "no clear win" on tokens. Its output range (661 to 686) is still wholly below 14a's lowest (873), but its `totalInput` median (113,061) is above 14a's highest (110,296), so the other-metric clause blocks the win; fresh input, judged before, hid that. Both Grok `fix-comment` wins and § 14d's Claude win now rest on `output` alone, where they did before too. New are the calls verdicts (Claude `fix-comment` −1 call against 14a in both sessions, Grok `changelog` −2) and the "vs previous" column, which states § 14d rerun's own output win (Claude −25.8%, Grok −23.6%) that § 14d rerun's caveats argued by hand. No failure clause fired (every run passed). Neither session holds Codex cells, so none is "not judged (too few judged runs)".

### 14d2b

Candidate: `edit_artboard` takes `resolve: { commentId, note }`, so a comment fix ends with the edit instead of a separate `resolve_comment` call. Benchmark version stays 3. By design, the Copy for Agent prompt (`fix-comment:copy`, `singleCommentPrompt`) now names `edit_artboard` with `resolve`, not `resolve_comment`, and both `fix-comment` ideal paths send `resolve` and drop `resolve_comment`: the prompt text is part of this candidate, so a `fix-comment:copy` delta against 14d measures prompt and tool together.

Static report (`VIBEBOARD_BENCH_MODE=static`, 2026-12-10, on the 14d2b branch before its commit), against § Static report:

| Measure | 14d2a | 14d2b |
| --- | --- | --- |
| initialize instructions | 29595 | 30678 |
| tools/list result | 27143 | 27833 |
| `edit_artboard` description | 835 | 1054 |
| `edit_artboard` input schema | 1313 | 1784 |
| `fix-comment` ideal calls | 4 | 3 |
| `fix-comment` ideal result chars | 2330 | 1680 |
| `fix-comment:copy` ideal calls | 3 | 2 |
| `fix-comment:copy` ideal result chars | 1768 | 1118 |

The ideal `edit_artboard` result grows from 311 to 327 characters (`resolved: true`); the 666-character `resolve_comment` result is gone. Checks pass in both ideal paths (comment resolved, only the label changed). The prefix grows by about 1.8k characters (the skill's `resolve` text and the arg's schema), paid by every session; the fix saves 650 result characters and one round trip, each carrying the whole context.

Paid rerun: run together with 14d2c at one commit, § 14d2b + 14d2c rerun.

### 14d2c

Candidate: `get_guide` sections `edit` and `comments`, the end marker `End of guide.` (the `get_guide` description says the call is not needed when the instructions end with it), the Essentials scope "Start designs and edits with `list_artboards()`", shorter `get_comment` and `edit_artboard` descriptions, and a `resolve_comment` result of `id`, `status` and `page` only. Benchmark version stays 3.

Static report (`VIBEBOARD_BENCH_MODE=static`, 2026-12-10, on the 14d2c branch before its commit), against § 14d2b:

| Measure | 14d2b | 14d2c |
| --- | --- | --- |
| initialize instructions | 30753 | 30858 |
| Essentials end | 3517 | 3515 |
| tools/list result | 27833 | 26662 |
| `edit_artboard` description | 1054 | 550 |
| `edit_artboard` input schema | 1784 | 1499 |
| `get_comment` description | 1120 | 548 |
| `get_guide` description | 214 | 302 |
| `resolve_comment` description | 363 | 392 |
| `set_artboard` description / schema | 1493 / 2842 | 1493 / 2842 |
| ideal paths (calls, result chars) | unchanged | unchanged |

The three ideal paths are unchanged (`small-change:catalog` 2 / 1481, `fix-comment` 3 / 1680, `fix-comment:copy` 2 / 1118; checks pass): none calls `get_guide` or `resolve_comment`. The prefix every session pays drops by 1,066 characters (instructions +105 for the end marker and the section names, `tools/list` −1,171). The `resolve_comment` result for the contract-test fixture (`seedHeroComment`, note `Bolded the heading`) goes from 618 to 105 characters, measured by hand once.

Grok `initialize` probe: probe not run. It needs Bombic's yes.

Paid rerun: run together with 14d2b at one commit, § 14d2b + 14d2c rerun.

### 14d2b + 14d2c rerun

2026-12-10, Bombic's yes. The 14d2b and 14d2c recipes merged into one candidate at one commit, so the two effects do not separate; the static report already isolates 14d2c's prefix cut (−1,066 characters). Label `run`, benchmark version 3, `baseline` arm. Commit `ef71339`, clean tree (mcp `29e9b7f475d4`, skill `c2f61f85906f`); static report at the same commit matches § 14d2c. Claude Code (`claude-sonnet-5-5`, high): `fix-comment`, `fix-comment:copy`, `small-change:catalog`, `small-change:vague`, 3 runs + 1 warm-up (13). Grok Build (`grok-4.6`, high): `small-change` (catalog, obchod, changelog) and `small-change:vague`, 3 runs (12); `fix-comment` and `fix-comment:copy`, 5 runs (10). Sessions `2026-12-10T15-11-30.338Z` (Claude), `2026-12-10T15-11-35.421Z` and `2026-12-10T15-17-48.427Z` (Grok). All 35 runs have a record, every check passed, no native-write suspect, no contamination, no provider failure.

Medians (range in `report` output):

| Agent | Cell | totalInput | output | Vibeboard calls | nativeResultChars |
| --- | --- | --- | --- | --- | --- |
| Claude | fix-comment | 74,469 | 459 | 3 | 0 |
| Claude | fix-comment:copy | 56,826 | 415 | 2 | 0 |
| Claude | small-change:catalog | 56,028 | 233 | 2 | 0 |
| Claude | small-change:vague | 75,207 | 571 | 2 | 460 |
| Grok | fix-comment | 156,586 | 988 | 5 | 0 |
| Grok | fix-comment:copy | 95,390 | 621 | 2 | 0 |
| Grok | small-change:catalog | 147,321 | 671 | 2 | 336 |
| Grok | small-change:changelog | 122,120 | 493 | 3 | 0 |
| Grok | small-change:obchod | 125,413 | 1,021 | 4 | 0 |
| Grok | small-change:vague | 236,096 | 2,195 | 5 | 24,938 |

Claude's warm-up (`fix-comment` run 0) paid a cold premium of 13,272 cache-write tokens.

Verdicts (`benchVerdict`). "Previous" is the last session holding the cell at another build: § 14d rerun for `fix-comment`, § 14b follow-up for Grok `changelog`, § 14b rerun for `catalog` and `obchod`. `copy` and `vague` have no earlier record: this session is their reference.

| Agent | Cell | Tokens vs 14a | Calls vs 14a | Tokens vs previous | Calls vs previous |
| --- | --- | --- | --- | --- | --- |
| Claude | fix-comment | win (output, −533, −53.7%) | win (−2, −40%) | win (output, −42, −8.4%) | win (−1, −25%) |
| Claude | small-change:catalog | win (output, −422, −64.4%) | no clear win | win (output, −257, −52.4%) | no clear win |
| Grok | fix-comment | win (output, −592, −37.5%) | win (−2, −28.6%) | no clear win | no clear win |
| Grok | small-change:catalog | win (output, −812, −54.8%) | no clear win | no clear win | no clear win |
| Grok | small-change:changelog | win (output, −423, −46.2%) | win (−2, −40%) | no clear win | no clear win |
| Grok | small-change:obchod | win (totalInput, −105,320, −45.6%) | win (−1, −20%) | win (totalInput, −85,176, −40.4%) | no clear win |

Findings:

- **Every cell with a 14a reference wins on tokens** (6 of 6), 4 of 6 on calls as well. No loss anywhere.
- **14d2b's own effect:** Claude drops `resolve_comment` (4 → 3 calls, output −8.4% against § 14d rerun). Grok spends the saved call elsewhere: `get_guide` in 5 of 5 `fix-comment` runs, `list_artboards` in 5 of 5, `list_pages` in 2 of 5, so its call count stays 5–6 and the cell is "no clear win" against § 14d.
- **The 14d2c end marker does not stop Grok:** it called `get_guide` in 11 of 22 runs (`fix-comment` 5/5, `vague` 3/3, `obchod` 2/3, `catalog` 1/3), Claude in none. `list_pages` came in 7 of 22 Grok runs, always beside `list_artboards`: evidence for 14e's `list_pages` merge.
- **Copy for Agent is the cheap real path:** the id in the prompt saves one call and the search; `fix-comment:copy` costs Claude 24% and Grok 39% less `totalInput` than `fix-comment`, at the ideal 2 calls in every run.
- **`vague` is the costly real path for Grok:** median 236k `totalInput` and 2.2k output, the highest of any edit cell. Grok read the Landing file whole in 3 of 3 runs (`nativeResultChars` 16.7k–25.2k) against the skill's "search, do not read whole", and added `list_comments` and `set_active_artboard`. Claude used one `Grep` (460 characters) and stayed at 2 Vibeboard calls.
- **Grok overhead outside Vibeboard:** `search_tool` runs 2–8 times per session (`otherResultChars` 6.8k–20k) and the denied Notion `get-context` was attempted in 6 runs. Neither is ours to cut, but both inflate every Grok cell.

### 14e

Candidate: one listing call and fewer tools. `list_artboards` returns one `frames` list (layout and file facts per frame; no `artboards` array, no per-entry `active`) plus `pages` and `openPageId`, so `list_pages` goes; `export_artboard` returns the last export with `reused: true` while its folder still holds exactly what a new export would write (audit F-485), so `handoff_status` goes; `viewport` leaves every tool's arguments and results. 15 tools. Benchmark version stays 3.

Static report (`VIBEBOARD_BENCH_MODE=static`, 2026-12-10, on the 14e branch before its commit, after the audit fixes). The branch sits on `418d716` (the agent context diet, not yet on `main`), so the table has three columns: § 14d2c, `418d716` (measured the same day, clean tree) and 14e.

| Measure | 14d2c | 418d716 | 14e |
| --- | --- | --- | --- |
| initialize instructions | 30858 | 16304 | 16291 |
| Essentials end | 3515 | 3434 | 3471 |
| tools/list result | 26662 | 18438 | 17527 |
| tools | 17 | 17 | 15 |
| `list_artboards` description / schema | n/a | 420 / 314 | 576 / 314 |
| `export_artboard` description | n/a | 199 | 386 |
| `list_pages` + `handoff_status` (description + schema) | n/a | 788 | removed |
| `set_artboard` / `update_artboard` schema | n/a | 2122 / 1204 | 2032 / 1111 |
| `small-change:catalog` ideal path (calls, result chars) | 2 / 1481 | 2 / 1481 | 2 / 1404 |
| `list_artboards` result on that path | 1170 | 1170 | 1093 |

14e's own delta (against `418d716`): `tools/list` −911 characters, instructions −13, the `list_artboards` result on the catalog path −77 (one frame list instead of two) even with `pages` and `openPageId` added. The other two ideal paths are unchanged (`fix-comment` 3 / 1680, `fix-comment:copy` 2 / 1118; checks pass). The measured signal it targets, Grok's `list_pages` beside `list_artboards` in 7 of 22 runs (§ 14d2b + 14d2c rerun), is gone in the paid run below.

Paid recipe (§ Run recipes, tool surface change), 2026-12-10, `418d716 (dirty)`, mcp `00373c27fd9c`, skill `8276d83d08da`. Sessions: Claude `2026-12-10T16-52-35.101Z` (17 runs, 2 warm-ups), Grok `2026-12-10T16-56-59.386Z` (15; restarted alone after the first launch ended with the Claude half done), Codex `2026-12-10T17-08-16.501Z` (2, argument errors only, never judged). Previous = the § 14d2b + 14d2c rerun and § 14d sessions, so "vs previous" holds 14e together with `418d716`'s context diet, which had no paid run of its own.

Checks: 34 of 34 runs passed every check; no Vibeboard tool error, no contamination, no unknown-tool call. Codex passed both cells with 2 Vibeboard calls and no argument error.

| Agent | Cell | Tokens vs 14a | Calls vs 14a | Tokens vs previous | Calls vs previous |
| --- | --- | --- | --- | --- | --- |
| Claude Opus | breakpoint | win (output, −12,362, −79.7%) | win (−1, −25%) | loss (output, +654, +26.2%) | win (−1, −25%) |
| Claude Sonnet | fix-comment | win (output, −540, −54.4%) | win (−2, −40%) | win (totalInput, −12,458, −16.7%) | no clear win |
| Claude Sonnet | small-change:catalog | win (output, −423, −64.6%) | no clear win | win (totalInput, −9,400, −16.8%) | no clear win |
| Claude Sonnet | small-change:changelog | win (output, −107, −30.9%) | no clear win | n/a | n/a |
| Claude Sonnet | small-change:obchod | win (output, −415, −46%) | no clear win | n/a | n/a |
| Grok | breakpoint | no clear win | no clear win | loss (output, +1,504, +29.4%) | no clear win |
| Grok | fix-comment | win (output, −597, −37.8%) | win (−2, −28.6%) | win (totalInput, −2,389, −1.5%) | no clear win |
| Grok | small-change:catalog | win (output, −714, −48.1%) | no clear win | no clear win | no clear win |
| Grok | small-change:changelog | no clear win | win (−2, −40%) | loss (output, +338, +68.6%) | no clear win |
| Grok | small-change:obchod | win (totalInput, −84,498, −36.6%) | win (−2, −40%) | no clear win | no clear win |

Findings:

- **No loss against 14a:** 8 of 10 cells win on tokens, 5 on calls; Grok `breakpoint` and `changelog` are "no clear win" on tokens.
- **`list_pages` is gone from Grok's path:** 0 of 15 runs looked for a page tool, and none called a removed tool. Grok still makes one `list_artboards` call per edit (two in 2 of 3 `breakpoint` runs).
- **Claude Sonnet input falls ~17% against previous** (`fix-comment` −12.5k, `catalog` −9.4k `totalInput`): mostly `418d716`'s shorter instructions and tools, plus 14e's −911 `tools/list` characters. The catalog path returns 1,404 result characters, as the static ideal path predicts.
- **Three output losses against previous:** Opus `breakpoint` (+654), Grok `breakpoint` (+1,504) and Grok `changelog` (+338). `breakpoint` output is mostly the HTML the agent writes (Opus `htmlCharsPosted` median 2,060), and 14e changed only `viewport` in `set_artboard`; Grok `changelog` spans 544–1,383 across its 3 runs. Read as noise for now; the next paid rerun re-checks them.
- **Grok overhead outside Vibeboard stays:** `get_guide` in 10 of 15 runs (`fix-comment` and `breakpoint` 3/3), the denied Notion `get-context` in 5, `search_tool` 2–8 times per run.

### Static report

Benchmark version 3, `VIBEBOARD_BENCH_MODE=static` at `d8275eb` (the 14d2a harness, product unchanged): characters, not tokens. A later candidate compares its own static report with this one.

#### Prefix every session pays

- initialize instructions: 29595
- tools/list result: 27143

| Tool | Description | Input schema |
| --- | --- | --- |
| set_artboard | 1493 | 2842 |
| update_artboard | 576 | 1666 |
| edit_artboard | 835 | 1313 |
| read_artboard | 959 | 1019 |
| list_artboards | 998 | 494 |
| place_frame | 574 | 1438 |
| delete_artboard | 365 | 616 |
| set_active_artboard | 245 | 621 |
| export_artboard | 473 | 494 |
| handoff_status | 412 | 494 |
| list_comments | 565 | 648 |
| get_comment | 1120 | 396 |
| resolve_comment | 363 | 522 |
| list_pages | 417 | 277 |
| create_page | 541 | 638 |
| open_page | 263 | 397 |
| get_guide | 214 | 322 |

#### Ideal paths

##### small-change:catalog

2 calls, 1481 result chars; checks pass.

| # | Tool | Result chars |
| --- | --- | --- |
| 1 | list_artboards | 1170 |
| 2 | edit_artboard | 311 |

##### fix-comment

4 calls, 2330 result chars; checks pass.

| # | Tool | Result chars |
| --- | --- | --- |
| 1 | list_comments | 562 |
| 2 | get_comment | 791 |
| 3 | edit_artboard | 311 |
| 4 | resolve_comment | 666 |

##### fix-comment:copy

3 calls, 1768 result chars; checks pass.

| # | Tool | Result chars |
| --- | --- | --- |
| 1 | get_comment | 791 |
| 2 | edit_artboard | 311 |
| 3 | resolve_comment | 666 |

## Findings

- **Claude Code** searched the gitignored folder with `Grep` by exact path in both arms (one call in most edit runs) and never used `Read` on an artboard file. In native-read it found the line with `Grep` and edited through `edit_artboard` without `read_artboard` in every `small-change` run; in `fix-comment` it still called `read_artboard` once. Native search on `.vibeboard/` works when the path is named.
- **Grok Build** used `grep` with the `.vibeboard` path in both arms (it already did in baseline), plus one `readToolCall` in `fix-comment`. In native-read it dropped `read_artboard` in every edit run. In `changelog` runs 1 and 2 it also tried a shell command (denied) and then read the 20,877-character line through `Execute` (below); those two runs carry the cell's +68% fresh input.
- **Codex** made no native read or search in either arm: no shell command at all, only `list_artboards`, `read_artboard` and `edit_artboard`. The native-read edits did not change that. So whether Codex's native read of `obchod.html` and `catalog.html` arrives whole was not exercised. Its `read_artboard` reads were slices (`limit` 22000 to 22528); baseline `catalog` run 1 read the 86 KB frame twice over in eight slices, which drives that cell's spread.
- **Grok Build has an `Execute` tool** that runs JavaScript with `host.read` and `host.write`. It ran with no allow rule (only `Delete` was refused, under the Bash deny rule). It appeared in 6 Grok transcripts: `breakpoint` run 2, all three `new-version` runs, and native-read `changelog` runs 1 and 2. Every `host.write` went to a scratch file in the workspace root (`.vibeboard-landing-v2.html`, `.vibeboard-tmp-landing-v2.html`, `landing-mobile.html`), never under `.vibeboard/`, so no recorded result changes. The version 1 write check did not look at `Execute` or `Delete`; benchmark version 2 (§ Method) does. In the `new-version` runs Grok then posted with `set_artboard` `html: "$file:<path>"`, which its CLI expands to the file's contents, so `htmlCharsPosted` records the path (about 112 characters) and not the HTML (about 33k). Token counts are correct. Do not compare `htmlCharsPosted` across agents.
- **14c's double `read_artboard`** before a copy is a finding for 14e (14d2a review).
- **Notion** was called (and denied) in 8 Grok runs across both arms; each run went on. Removing the Notion server from the Cursor account would take those calls out.

## Cursor IDE

Deferred (Bombic, 2026-12-09). The manual pass is a sanity check, not data for any verdict: the baseline and the native-read verdicts come from the headless runs above. It would spend the same Cursor-account usage the Grok Build runs draw on, and it says more after a later 0.5.3 item changes the tools. Run it then with `VIBEBOARD_BENCH_MODE=seed` and `check` (`AGENTS.md` § Commands).
