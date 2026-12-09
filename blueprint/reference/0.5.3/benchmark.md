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
- **Arms.** `baseline` runs `dist/mcp.js` at the recorded commit. `native-read` runs a copy of the same bundle beside the shipped skill with three edits (spec § Native-read skill edits) that tell the agent to read and search artboard files with its own tools by exact path; writes stay on the tools. Records carry `mcpSha256` and `skillSha256`.
- **Tokens.** Reported by class, never priced: `inputUncached`, `cacheRead`, `cacheWrite`, `output` (normalization per agent in § CLI facts). `cacheRead` is reported, not judged. A class a CLI does not report is `null`, never estimated. `toolErrors` lists Vibeboard tool errors only (with their `code`); a native command's non-zero exit, such as `rg` finding nothing, is not one.

## Win threshold

Pre-registered 2026-12-09, before any Step 5 record.

**Win threshold** (Bombic, 2026-12-09: any real win counts, however small). Per cell, compare `output` and fresh input (`inputUncached + cacheWrite`, with `cacheWrite` counted as 0 for an agent whose § CLI facts say it never reports cache writes); `cacheRead` is reported, not judged. A candidate wins a cell when, on either metric, its highest run is below the baseline's lowest run (the ranges do not overlap), the other metric's median is not above the baseline's highest run, and its success count is not lower than the baseline's. The size of the drop (median against median, in %) is reported with every win, and there is no minimum size. Otherwise the cell is "no clear win", or "loss" when the same rule holds the other way round. A metric with any `null` among a cell's runs, and any contaminated cell, is "not judged". The "first run" row is never judged.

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

## Findings

- **Claude Code** searched the gitignored folder with `Grep` by exact path in both arms (one call in most edit runs) and never used `Read` on an artboard file. In native-read it found the line with `Grep` and edited through `edit_artboard` without `read_artboard` in every `small-change` run; in `fix-comment` it still called `read_artboard` once. Native search on `.vibeboard/` works when the path is named.
- **Grok Build** used `grep` with the `.vibeboard` path in both arms (it already did in baseline), plus one `readToolCall` in `fix-comment`. In native-read it dropped `read_artboard` in every edit run. In `changelog` runs 1 and 2 it also tried a shell command (denied) and then read the 20,877-character line through `Execute` (below); those two runs carry the cell's +68% fresh input.
- **Codex** made no native read or search in either arm: no shell command at all, only `list_artboards`, `read_artboard` and `edit_artboard`. The native-read edits did not change that. So whether Codex's native read of `obchod.html` and `catalog.html` arrives whole was not exercised. Its `read_artboard` reads were slices (`limit` 22000 to 22528); baseline `catalog` run 1 read the 86 KB frame twice over in eight slices, which drives that cell's spread.
- **Grok Build has an `Execute` tool** that runs JavaScript with `host.read` and `host.write`. It ran with no allow rule (only `Delete` was refused, under the Bash deny rule). It appeared in 6 Grok transcripts: `breakpoint` run 2, all three `new-version` runs, and native-read `changelog` runs 1 and 2. Every `host.write` went to a scratch file in the workspace root (`.vibeboard-landing-v2.html`, `.vibeboard-tmp-landing-v2.html`, `landing-mobile.html`), never under `.vibeboard/`, so no recorded result changes. The version 1 write check did not look at `Execute` or `Delete`; benchmark version 2 (§ Method) does. In the `new-version` runs Grok then posted with `set_artboard` `html: "$file:<path>"`, which its CLI expands to the file's contents, so `htmlCharsPosted` records the path (about 112 characters) and not the HTML (about 33k). Token counts are correct. Do not compare `htmlCharsPosted` across agents.
- **Notion** was called (and denied) in 8 Grok runs across both arms; each run went on. Removing the Notion server from the Cursor account would take those calls out.

## Cursor IDE

Deferred (Bombic, 2026-12-09). The manual pass is a sanity check, not data for any verdict: the baseline and the native-read verdicts come from the headless runs above. It would spend the same Cursor-account usage the Grok Build runs draw on, and it says more after a later 0.5.3 item changes the tools. Run it then with `VIBEBOARD_BENCH_MODE=seed` and `check` (`AGENTS.md` § Commands).
