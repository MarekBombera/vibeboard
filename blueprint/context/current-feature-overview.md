# 14d2a Benchmark method - Overview for review

Source of truth: `blueprint/history/features/14d2a-benchmark-method.md`. This file is the steering summary, not the build spec.

## TL;DR

The 0.5.3 benchmark (local only, `src/bench/`) now gives real-world answers at a controlled cost and judges them in code. Two real prompts join the matrix, Claude gets a warm-up run, verdicts compare `output`, `totalInput` and Vibeboard calls against 14a and the previous candidate, and a free `static` mode measures the prefix and ideal tool paths with no agent. No product, skill or MCP change; no paid run.

## Flow

```mermaid
flowchart LR
  S[static mode<br/>free] --> R[candidate rerun<br/>by recipe, 17-34 runs]
  R --> P[report mode<br/>+ baseline + previous sessions]
  P --> V[Verdicts table<br/>tokens + calls]
```

## What you will see

- **Real prompts:** `fix-comment:copy` uses the real Copy for Agent text; `small-change:vague` says "make the headline of the Landing frame shorter". Old prompts stay.
- **Verdicts in code:** win, loss, no clear win or not judged per cell, on `output` and `totalInput` plus a calls verdict; each win shows the change and %. At least 3 judged runs per side.
- **Claude warm-up:** run 0 per Claude model, never judged; its extra cache write is the `coldPremium` column.
- **`static` mode:** `.bench/static.md`, the instructions (29.6k chars), the tool list (27.1k) and the ideal path per edit flow (2, 4 and 3 calls).
- **Cleaner native metric:** `nativeResultChars` = reads, searches, shell; Grok tool lookups, writes and denied calls go to `otherResultChars`.

## Decisions locked

- Judged: `output`, `totalInput`, calls; fresh input reported only.
- At least 3 judged runs per side; failures compared, not success counts.
- Warm-up for Claude only; a run-0 record is always a warm-up, even with no usage.
- A `cursor-ide` record stays judged (it has no tokens by design).
- Build = commit + mcp + skill: run one candidate's sessions at one commit.
- Benchmark version 3; old records keep their `nativeResultChars`.

## Re-judgement result (free, existing sessions)

One hand verdict changed: Claude `fix-comment` in the 14b follow-up is now "no clear win" (its `totalInput` median 113,061 is above 14a's highest 110,296). § 14d's own output win holds against the previous candidate (Claude −25.8%, Grok −23.6%).

## Out of scope

Paid runs (next: 14d2b by its recipe), the multi-prompt session flow (own item, pending yes), Cursor Agent measurement (Grok Build is the proxy), recomputing old records.

## Glossary

| Term | Why it exists |
| --- | --- |
| `totalInput` | All input tokens; does not swing with cache placement, so verdicts stay stable |
| Warm-up (run 0) | Absorbs Claude's cold-cache cost so measured runs compare fairly |
| Reference | The sessions a candidate is judged against: 14a and the previous candidate |
| Static report | Free size and call-path numbers, checked before any paid rerun |

## Done means

`pnpm verify` green (1,548 tests); re-judgement, recipes and first static report in `benchmark.md`; audit findings F-483 to F-491 handled (P2s fixed, P3s closed).
