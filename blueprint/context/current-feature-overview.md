# 14a Benchmark harness and 0.5.2 baseline - Overview for review

Source of truth: `blueprint/history/features/14a-benchmark-harness-and-0-5-2-baseline.md`. This file is the steering summary, not the build spec. Results: `blueprint/reference/0.5.3/benchmark.md`.

## TL;DR

A local benchmark runs real agents (Claude Code, Grok Build, Codex) headless on five design tasks against shipped Vibeboard, checks the result on disk, and records what each run cost in tokens. 74 measured runs give the 0.5.2 baseline every 0.5.3 item is judged against. A skill-only "native-read" arm (agents read frame files with their own tools) won 3 of 10 cells: Claude catalog output -8%, Grok obchod fresh input -49%, Grok fix-comment fresh input -25%. Codex never read files natively, so that arm did not move it.

## Flow

| Flow | Asks the agent to |
| --- | --- |
| First design | design a Quill pricing page as one frame |
| Mobile breakpoint | add a 390 px version of the 34 KB Landing frame |
| New version | make a dark version of Landing, keep the original |
| One small change | change one quoted text in the 90 KB, Czech, or long-line frame |
| Fix a comment | fix the one open comment ("Get started" to "Start free trial") |

## Key loop

```mermaid
sequenceDiagram
    autonumber
    participant Runner as bench.live.test.ts
    participant Disk as temp workspace (git repo, .vibeboard/ ignored)
    participant CLI as Agent CLI (claude, codex, grok)
    participant Server as dist/mcp.js (shipped)

    Runner->>Disk: git init, seed frames via real set_artboard (and addComment)
    Runner->>CLI: spawn with prompt, isolated config, MCP config
    CLI->>Server: Vibeboard tool calls
    Server->>Disk: reads and writes under the lock
    opt native-read arm, or agent choice
        CLI->>Disk: native read or search of a frame file
    end
    CLI-->>Runner: stdout events (usage, tool calls), exit
    Runner->>Disk: checks (exact change, other frames byte-equal, meta hash)
    Runner->>Runner: scan for native writes, contamination; append record, write report
```

## What you will see

- `VIBEBOARD_BENCH=1 pnpm exec vp test src/bench/bench.live.test.ts` (filters and modes in `AGENTS.md` § Commands). Records and transcripts go to gitignored `.bench/`.
- `.bench/report.md`: one row per (commit, server, skill, model, arm, agent, flow) group with token classes, calls, turns, wall time and HTML characters.
- `benchmark.md`: method, CLI facts, the pre-registered win threshold, results, findings.

## Architecture decisions

- A gated Vitest file in `src/bench/`, not Verify or CI; it reuses the server factory, disk lib and skill reader. No product code changed.
- Arms swap only the skill text beside a copy of the same server bundle; the records carry both hashes.
- Each CLI is isolated from user-level config (flags, temp `CODEX_HOME`, temp `HOME` and `GROK_HOME`); what still loads is marked contamination and not judged.

## Decisions locked

- Grok Build CLI replaced Cursor CLI (Cursor CLI always loaded the user skill copy and hooks).
- Models: Claude Opus 5.5 medium for design flows, Sonnet 5.5 high for edits; Grok 4.6 high; Codex default at medium.
- Win threshold (any real win counts): the candidate's worst run beats the baseline's best on output or fresh input, the other metric is not worse, success not lower.
- Benchmark version 2: the write check also covers Grok's `Execute` and `Delete` tools (found after the runs; no recorded result changed).
- The manual Cursor IDE pass is deferred to after a later 0.5.3 item.

## Out of scope

Product changes, Verify and CI, design-quality scoring, money cost, arms for 14b-14f.

## Glossary

| Term | Why it exists |
| --- | --- |
| Arm | One variant under test: `baseline` (as shipped) or `native-read` (skill edit only) |
| Cell | One agent, flow and variant; the unit a verdict is given for |
| Fresh input | Uncached input plus cache writes: the input the agent pays for in full |
| Contamination | User-level config that leaked into a run; such runs are not judged |
| Native-write suspect | A file write under `.vibeboard/` outside the Vibeboard tools; fails the run |

## Your actions

- Run the deferred Cursor IDE pass after a later 0.5.3 item (`seed` and `check` modes).
- Optional: remove the Notion server from your Cursor account; Grok calls it in some runs (denied).

## Done means

The harness, 4 fixtures and tests are in `src/bench/` and `fixtures/bench/`; `benchmark.md` holds the dated threshold, all 74 runs' results with verdicts, and findings; `pnpm verify` passes.
