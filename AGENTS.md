# AGENTS.md

**vibeboard** is a Cursor/VS Code extension (WebviewPanel + local MCP), not a Next.js app. Brain = the user's agent over MCP (Cursor Agent, Copilot, Claude Code, Codex, ...); the extension never calls an LLM. Disk SoT = `.vibeboard/`.

**Notion:** hub (locks, MCP/disk, Interact vs Edit) https://app.notion.com/p/3d5500344e0881019a9fd659ccb7ffb4 . The active plan is named in `blueprint/build-plan.md`.

**After work:** run `pnpm verify`; never skip it.

**Before landing:** `/complete` creates the work commit only after a green full
`pnpm test:browser` on the tree it commits: every `parallel` test passed, and the
`serial` project ran and passed. A run from earlier in the session counts only if
no tracked file changed since, other than `*.md` files and files under `blueprint/` or
`docs/`. Work that changes only such files skips the run. Record the run (date,
passed count) in the spec's `Verify` section. A red run blocks the commit. Rerun
each failing test alone (`--repeat-each=5`) on the branch and on `main` (in a clean
worktree of `main`):

- fails on the branch only: the branch fixes it;
- fails on `main` too: record it as a finding, stop, and ask Bombic (a fix for
  it is its own `/fix` in its own worktree or clone);
- passes in both: a flake; record it under F-552 and rerun the full suite once.

After two red full runs in a row with no branch change between them, stop and ask
Bombic.

**Architecture diagram:** `docs/architecture/architecture.html` mirrors the Runtime map in `blueprint/context/system-map.md`. Verify's `scripts/check-architecture.mjs` fails when a watched map section changed without a recorded review, the diagram and the Runtime map differ in a node, edge or region, a cited file is gone, or the HTML is stale; each failure names its fix. Never edit the HTML or `stamp.json` by hand, and never record a review you did not do. Workflow: `docs/architecture/README.md`.

**Agent skill:** a change to an MCP tool or its args, an MCP prompt, an Agent-visible error code, an artboard runtime limit, the frame sandbox or either CSP updates `skills/vibeboard/SKILL.md` (shipped; the MCP server sends its body as `initialize` instructions, and in Cursor `syncAgentSkill` copies it to `~/.cursor/skills/` on activate) in the same change. `src/mcp/agentSkill.test.ts` guards the names, numbers and limits the skill quotes; the CSP and all other prose are on you.

**Website docs:** `docs/site/` holds the user docs published at getvibeboard.dev/docs/ (the site repo fetches them at build from a pinned commit on `main`, so a change shows only after the site bumps its pin). A change to install steps, commands, MCP tools, limits, Edit mode, comments, pages or handoff updates the matching `docs/site/` page in the same change. `src/mcp/siteDocs.test.ts` guards the tool list and count, palette commands, the asset, read and edit caps, the `.vsix` name and VS Code version, and that pages link images only from `media/` and carry no raw HTML, reference-style images or script and data links outside code; the prose is on you. The site's landing links `index.md`, `getting-started/install.md`, `getting-started/connect-your-agent.md`, `guides/how-it-works.md` and `reference/limits.md` (its fetch fails if one is gone), and its sidebar names `troubleshooting.md` and autogenerates from the `getting-started/`, `guides/` and `reference/` folders (an emptied folder leaves an empty group, with no error): never move or rename these without the site. Pages are written for Starlight (`:::` asides, `/docs/...` links), not for reading on GitHub.

Claude Code, Codex, and every other AI tool must not add AI attribution to
commits or pull requests, including AI `Co-Authored-By` trailers or generated-by
signatures. Preserve genuine human attribution. Tool settings:
[Commit and PR attribution](blueprint/context/ai-interaction.md#commit-and-pr-attribution).

## Agent files

One copy of everything; never copy files between adapter trees.

- **Rules:** author `.claude/rules/<name>.md` (`paths:`); `.cursor/rules/<name>.mdc` is a relative symlink to it (`globs:`, same patterns). Always-on: `00`, `03`; the rest load on matching files. Codex loads no rules: read `00`, `03` and the rule matching each file you edit.
- **Skills and agents:** author under `.cursor/{skills,agents}`; `.claude/{skills,agents}` and `.agents/skills` symlink into it.
- Verify's `scripts/check-agent-rules.mjs` fails on a plain `.mdc` (Cursor's "New rule" makes one), a broken link, or `globs:` / `paths:` drift.

[AI Blueprint](https://github.com/aiblueprinthq/ai-blueprint) 1.16.1 is the workflow
overlay, not the product stack. Never run a framework scaffolder here. Its updater
refuses the symlinked adapter trees: updates are a manual three-way merge.

## Read these when relevant

- `blueprint/config.json` - workflow policy (gates, `git.landing`); if invalid, run `/blueprint-doctor`. It never grants permission to commit, merge, push, deploy, publish, delete data, waive a failing check, or accept a finding.
- `blueprint/context/project-overview.md` - product context
- `blueprint/context/system-map.md` - processes, messages, disk; read before changing a cross-process flow
- `blueprint/context/coding-standards.md` - stack, testing, writing
- `blueprint/context/current-feature.md` - the active spec

## Workflow

One feature or fix at a time:
`/feature` (or `/fix`) -> `/feature-review` -> `/feature-review-fix` -> `/implement` -> `/check` -> `/audit current` -> `/complete`

Approve the spec `/feature-review-fix` rewrote before Implement. Open P0/P1 findings
in `blueprint/context/findings.md` block `/complete`. `/explore`, `/brief`,
`/blueprint-status`, `/blueprint-doctor` and `/check guide` are read-only. Remove a
shipped feature with `/fix`. Skills are chat commands (`$feature` in Codex, `/feature`
elsewhere).

Approval boundaries:

- `autopilot` and `continuous` are explicit-only. Autopilot stops before
  `/complete`; Continuous works locally and never pushes, deploys, or publishes.
- `/complete` follows `git.landing` (`local-merge`): squash merge needs an
  explicit yes, pushing a separate yes.
- The product ships as a `.vsix`; never deploy, publish, or push without a separate yes in the current chat.
- Parallel work: one Git worktree or clone per work item, each on its own branch.
  Never replace another worker's active spec.

**Dashboard activity:** tracked commands (plus `feature-review`, `feature-review-fix`) write `blueprint/.state/run.json` only via `node .cursor/skills/blueprint-doctor/scripts/run-state.mjs`, never by hand (contract: `blueprint/workflow.md`).

**Automatic verification:** `.github/workflows/verify.yml` runs `pnpm verify` and, as a separate `browser` job, `pnpm test:browser` on pull requests and pushes to `main` (`contents: read`); `/ci` owns it. `.github/workflows/agent-connect.yml` runs the live agent connect test on Ubuntu, macOS and Windows when an agent-connect file changes (push to `main`, pull requests), by hand, and weekly with the newest CLIs; a red weekly run is a `/fix` finding.

## Commands

`package.json` scripts are the command list. Not obvious from it:

- `pnpm verify` is the gate (CI runs it); `pnpm run check` is its lint, agent-rules and architecture part; `pnpm exec vp check --fix` fixes lint.
- `pnpm test:browser` (Playwright Chromium over `tests/browser/`: chrome, sidebar and frame behavior) is not in Verify; `/complete` requires it green (**Before landing**), and CI runs it as the `browser` job in `verify.yml`; first local run needs `pnpm exec playwright install chromium`. Projects `parallel` (5 workers, `CD_BROWSER_WORKERS=n`) then `serial` (`@serial` tests, skipped when a parallel test fails). `pnpm gallery` (every chrome state, both themes, WCAG contrast) and `pnpm showcase` are local only.
- No Electron suite (plain VS Code lacks the Cursor API). **F5** opens `fixtures/dev-workspace` in the Extension Development Host for Cursor-only checks (CSP, MCP registration, webview hide/show, focus); it runs `compile` first, so check `dist/mcp.js` only if compile failed.
- `pnpm mutation`: incremental Stryker over `src/disk` and `src/mcp` (local only; the first run takes about an hour, later runs only retest changed code and tests; report in `.stryker/report.html`). A test that instrumentation breaks (time or size budget, embedded runtime bytes) uses `test.skipIf(process.env.STRYKER_MUTATOR_WORKER !== undefined)`.
- Live agent connect test: `VIBEBOARD_LIVE_AGENTS=1 pnpm exec vp test src/host/agentConnect.live.test.ts` (`VIBEBOARD_LIVE_REQUIRE_ALL=1` fails on a missing CLI).
- 0.5.3 benchmark (`src/bench/`, local only, spends real agent tokens; results in gitignored `.bench/`, method in `blueprint/reference/0.5.3/benchmark.md`): run `VIBEBOARD_BENCH=1 [VIBEBOARD_BENCH_AGENTS=claude,codex,grok] [VIBEBOARD_BENCH_FLOWS=<flow>[:<variant>],...] [VIBEBOARD_BENCH_RUNS=1-5] [VIBEBOARD_BENCH_LABEL=smoke|dry|run] [VIBEBOARD_BENCH_KEEP=1] pnpm exec vp test src/bench/bench.live.test.ts` (defaults: the approved matrix); report `VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_MODE=report VIBEBOARD_BENCH_REPORT_SESSIONS=<id>[,<id>] [VIBEBOARD_BENCH_BASELINE_SESSIONS=<id>,...] [VIBEBOARD_BENCH_PREVIOUS_SESSIONS=<id>,...] ...` (verdicts vs 14a and the previous candidate; a run session with these set writes them too); free prefix and ideal-path report `VIBEBOARD_BENCH_MODE=static` (`.bench/static.md`, no agent); label `run` adds a warm-up run (`run` 0) per Claude model; per-candidate commands in benchmark.md § Run recipes; manual IDE pass `VIBEBOARD_BENCH_MODE=seed VIBEBOARD_BENCH_FLOWS=<one cell>`, run the prompt in the IDE, then `VIBEBOARD_BENCH_MODE=check`. Needs a fresh `dist/mcp.js` (`pnpm compile`).
- `pnpm publish:openvsx`: Bombic only, a separate yes each time (`CONTRIBUTING.md`).

Lint (`vite.config.ts`) enforces the mechanical conventions. Fix the code, not the rule.

Agent test runs (keep cycles short):

- Iterate on one spec or one test (`vp build -c vite.webview.config.ts`, or `vp build -c vite.sidebar.config.ts` for the sidebar, then `playwright test -c tests/browser <file> --grep "<test>"`); run the full `pnpm test:browser` once per round, at the end.
- Mutation probes target the one test meant to catch them; prefer probes on pure `.ts` rule modules (Vitest). At most 1-3 probes per item, on its core logic.
- `pnpm gallery` only when the chrome's look changed.
- Reviewers reuse the last green full run on the same commit and only run probes. Test- or config-only work gets one reviewer.
- Parallel agents never share one tree's `dist/`: one browser-running agent per tree, probes in a scratch copy.
- Before delegating, read `blueprint/context/model-policy.md`. Select the active model provider’s column and pass the assigned model and effort explicitly. Stop if a required assignment is unavailable.
