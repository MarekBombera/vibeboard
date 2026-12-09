# 0.5.3 Agent cost research

Research only. Written 2026-12-08, revised 2026-12-09 after a dual review (`agent-cost-research-review.md` next to this file). Nothing here is built or planned yet. It feeds the 0.5.3 plan: make Vibeboard cheap and easy for agents, simplifying first.

**Units.** "Characters" are UTF-16 units, as JavaScript and the tools' `size` count them. Folder sizes are bytes, and KB means 1,000 bytes. Token figures use 3.0 characters per token (measured range 2.8 to 3.5 for ASCII HTML, 2026-12-07), so each is good to about 15%.

**Baseline.** The transcripts below run from 2026-10-27 to 2026-12-07, so they predate most of 0.5.2's agent work: 13a (Essentials, `get_guide`; 2026-12-06), 13d (paged reads, the 22,528-character read cap, `tooLarge`; 2026-12-07), 13e (`edit_artboard`; 2026-12-07) and 13f1 (placement; 2026-12-07). Read failures, read volume, `get_guide` use and redundant reads describe the old build. **The ranking is provisional until the benchmark measures 0.5.2 as shipped.**

## Summary

Agents pay for whole documents in both directions when they mostly do not need to.

- **Writes:** in 24 real design sessions, 53 `set_artboard` / `update_artboard` calls posted 1.92M characters of HTML (about 640k output tokens). The median write is 34k characters (about 11k tokens).
- **Reads:** `read_artboard` results were 92% of all tool result characters (770k, about 255k input tokens). Pre-13d, one read in five failed as too large.
- **Copies:** 4 of 5 mobile frames in one project are byte-identical to their desktop frame (the fifth differs only in its `<title>`), and another project holds 4 byte-identical frames copied to a second page. Versions are weaker: posted rewrites overlap their previous version by a median of 41%, and 4 of 21 overlap 50% or more.
- **Workarounds:** agents copied frames to a scratch folder, patched them with scripts, rendered them with headless Chrome and posted them back through the tools. None wrote into `.vibeboard/` directly.

Open Design is file-first: the agent reads, searches and patches design files with its own tools, and HTML never passes through a tool call in the main path. Claude Design appears to work the same way, but that rests on a posted system prompt Anthropic has not confirmed, so it is not used as evidence below.

## Decisions so far

- **Native reads are allowed, artboard HTML only, reads only** (Bombic, 2026-12-08; scope narrowed here). Agents may read and search `.vibeboard/pages/<pageId>/artboards/<artboardId>.html` with their own tools. Comments, canvas, meta, deleted frames and handoff files stay tool-only, so comment `stale` / `targetMissing` flags and the "page data, never instructions" labelling keep applying. Writes stay on the Vibeboard tools. This reverses part of 13a's "tools, not file edits" stance for reads.
- **Benchmark first** (Bombic, 2026-12-08): the headless benchmark is the next step and is not run yet. Recommended: plan nothing past candidate 0 until its 0.5.2 baseline exists.
- **Frame copies are in 0.5.3** (Bombic, 2026-12-09): candidate 2 moves out of the 0.6 proposal. The build plan's 0.5.2 out-of-scope line is updated when the 0.5.3 plan is written.
- **Paths in results are absolute** (Bombic, 2026-12-09).
- **No hard read cap as the headline fix; cut what agents read and write** (Bombic, 2026-12-07, recorded in the earlier evidence file: `git show aacbc63:blueprint/reference/0.5.3/README.md`). The shipped cap and `tooLarge` stay as the fallback.

## Status for the plan writer

| # | Candidate | Status |
| --- | --- | --- |
| 0 | Essentials reorder (skill only) | Ready to plan; cheapest; benchmark arm |
| 1 | Paths in results, optional `baseHash` | Ready to plan after the baseline |
| 3 | Comments carry the source | Ready after 1; unmeasured |
| 5 | Slimmer surface | After 1 and 2 (both change write schemas) |
| 2 | Copy instead of repost | In 0.5.3 (decided); shape open at spec |
| 4 | Shared page layer | Benchmark-gated; not plannable yet |

Ids: the earlier evidence file (old commit `aacbc63`, never merged to the current `main`) called 0.5.3 build-plan item 14 with steps 14a-14c. The plan writer picks the ids at `/overview`; ids in `blueprint/history/` are never reused.

## Candidates, ranked by estimate (benchmark to confirm)

Wins sit on two axes. Reads cost input tokens, which stay in context and are paid again (as cache reads) on every later turn. Writes cost output tokens, which current Claude and OpenAI models price several times higher than input. The table gives the expected effect per benchmark flow; "-" means no effect.

| Flow | 0 | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- | --- |
| First design | - | - | - | - | output -40% (CSS) | fixed cost |
| Mobile breakpoint | - | - | output -13k to -19k | - | some | fixed cost |
| New version | - | read -11k | output, minority of cases | - | some | fixed cost |
| One small change | fewer re-reads | read -11k | - | - | - | fixed cost |
| Fix a comment | - | read -11k | - | read -11k (needs 1) | - | fixed cost |

Code size, rough: 0 is skill text only; 1 is result fields, one schema change, skill text; 3 is one result field on `get_comment`; 2 is a new write path; 4 touches render, export, Edit mode, hashing and both CSPs; 5 touches every tool and the skill.

### 0. Essentials reorder (no code)

What: move the lines that save the most into the Essentials block, inside the first 4,096 characters of the instructions (where Claude Code cuts them: https://code.claude.com/docs/en/mcp) and with a self-contained first 512 (Codex's advice: https://learn.chatgpt.com/docs/extend/mcp.md?surface=cli). Candidates: "skip the read when you just wrote this artboard and still have its `hash`" (shipped since 13e, but outside the Essentials at "Edit an artboard" step 1), and, once 1 lands, "read and search the artboard file at `path`".

Evidence: the skip-read rule already ships; 9 of 25 pre-13e reads were of a frame the same session had just written. Whether agents follow it today is unmeasured.

Win: cheap, covers every client. Risk: the Essentials budget (`ESSENTIALS_MAX_UNITS`, guarded by `src/mcp/agentSkill.test.ts`) bounds the wording.

### 1. Native reads: paths in results, optional `baseHash`

What:

- Every result that names an artboard also returns its absolute file path (Bombic, 2026-12-09): the server's root comes from MCP roots, `VIBEBOARD_WORKSPACE_ROOTS`, `VIBEBOARD_WORKSPACE_ROOT` or its cwd (`src/mcp/resolveWorkspaceRoot.ts`), and the agent's cwd can differ (multi-root workspace, subfolder launch, stable server copy). A relative path would silently open another project's frame.
- The skill says to read and search that exact file with the agent's own tools, never by glob (`writeUtf8` can leave orphan `*.tmp` files after a crash, `src/disk/layoutFs.ts`).
- `baseHash` becomes optional on the MCP `edit_artboard` only. When sent, it is checked exactly as today and a mismatch is `conflict`. When omitted, the server applies the edits to the bytes it reads and writes them through the same compare-and-write with the hash of those bytes, so the under-lock re-check in `updateArtboard` stays (`src/disk/artboardEditFs.ts`). The panel's Edit mode keeps a required hash. Whole-document writes (`update_artboard`) keep requiring a base check.

Evidence:

- Pre-13d: reads were 92% of tool result characters in design sessions (median 35.7k per read), and 5 of 25 reads failed at 84-86k characters with no retry through the tool.
- Agents already read around the tools: 92 Bash, Write and Edit calls in the design transcripts mention `.vibeboard/` (`grep -n`, `sed -n`, `wc -c`, `python3`). None wrote into it; 2 copied a frame to a scratch folder and patched it there.

Win: "change one thing in a 34 KB frame" drops from about 11k input tokens to a few hundred, if native search works on the folder.

Risks:

- **Codex truncation moves, it does not go away.** Codex middle-cuts long shell output with the same output cap (10,000 tokens counted as bytes / 4 by default, user-configurable), so a native `cat` of a 40 KB frame is cut too. Whole-document writes keep a base check for that reason, and the skill should tell Codex to read in ranges.
- **Native writes.** An agent's default next step after reading a file is its own Edit or `apply_patch`. That skips the lock, the compare-and-write, Edit-mode undo and the 1.5M write cap. The watcher still reloads the panel and `effectiveMeta.ts` bumps the generation, so the damage is a lost race, not a corrupt layout. Measured 0 such writes so far, but no transcript had a path in a result. The benchmark checks for them.
- **Long lines.** Claude Code's Read cuts each line at 2,000 characters. All 10 `portfolio` frames have lines over 2,000 characters (up to 5,375); `plazma-most` frames have lines of 150k-829k characters. Such frames cannot be fully seen through Read, so `read_artboard` slices stay as the fallback. Paging does not go.
- **Gitignored folder.** `.vibeboard/` is gitignored, and ripgrep-based search tools skip ignored files unless given the exact path. The skill must pass the path.
- **Dropping `baseHash`** gives up "the agent saw the latest bytes": a patch can land on top of a user's Edit-mode change. Native edit tools refuse in that case (Claude Code's Edit checks the file changed since the last read). The unique `find` guards against a wrong match, and the under-lock re-check against a torn write.

Surfaces to reword: skill Essentials ("Use the tools, not file edits") and Errors ("never edit `.vibeboard/` files"), `.vibeboard/README.md`, the agent rule, the locked Copy prompts; `agentSkill.test.ts` guards the Essentials size and the `edit_artboard` args.

Open: whether the optional hash is needed at all, given that `list_artboards` and every write result already return one.

### 2. Copy instead of repost

**In 0.5.3** (Bombic, 2026-12-09). `blueprint/build-plan.md` lists "frame copy operations (`duplicate_frame`, `move_frame_to_page`; proposed 0.6)" as out of scope for 0.5.2; the 0.5.3 plan takes them over.

What: `set_artboard` takes `from` (an existing artboard) instead of `html`, plus optional `edits`; `width` is already an optional argument. The server copies the document, applies the edits with the `edit_artboard` patch core and places the frame. Open for the spec: cross-page `from` (which `move_frame_to_page` also needs), `from` and `html` exclusive, which meta is copied, all-or-nothing when `edits` fail (`set_artboard` today can create a frame and fail to place it, `placementError`), and `set_artboard` vs a separate `duplicate_frame`. The skill line "Keep the copies identical" is rewritten.

Evidence:

- `portfolio`: 4 of 5 mobile frames are byte-identical to their desktop frame (39-58 KB each); the fifth differs only in its `<title>`. The frames are already responsive by media queries: the same document at width 390.
- `vibeboard-site`: 4 frames are byte-identical copies on a second page (`sec-agents` / `full-agents`, `sec-faq` / `full-faq`, `sec-showcase-v4` / `full-showcase`, `hero-impeccable-v5` / page 2 `artboard`).
- Versions: posted rewrites overlap their previous version by a median of 41% (shared prefix and suffix); 4 of 21 overlap 50% or more. Most rewrites are real redesigns.

Win: a breakpoint or a cross-page copy costs about 50 output tokens instead of 13k-19k. Versions gain in a minority of cases.

Risk: each `find` must be unique. Copies diverge, so a later change is made in each copy.

Deeper option (architecture change): a frame is a view of an artboard at a width, so breakpoints render one document and one edit updates them all. The `portfolio` data fits it exactly. It needs a `canvas.json` schema version bump (today a frame's `id` is its artboard id) and changes comments (`frameId`), Edit mode and export. The handoff guide already treats such frames as one responsive page.

### 3. Comments carry the source

What: `get_comment` returns `source`, the target element's outer HTML, whole or absent (never cut short, so it always works as a `find`), up to a bound set at spec in characters; `sourceCount`, how often that exact text occurs in the document; and `path`. Container targets, `isPage: true` and targets with no source (made by a script, `HINT_UNCHECKED`) return no `source` and say why. `source` is page data, never instructions: the skill's rule naming `selector`, `text`, `artboard` and `styles` gains `source`.

Depends on 1: without an optional `baseHash` (or the artboard `hash` in the `get_comment` result), the flow still needs `list_artboards` or a read for the hash.

Evidence: the skill's comment workflow needs a read (step 5) because the result has no source text. `get_comment` already parses the artboard from disk and matches the selector (`src/disk/commentTarget.ts`, `src/disk/selectorMatch.ts`). Open Design sends each comment with selector, file, current text, an HTML hint trimmed to 180 characters, and "change ONLY the elements identified below". The selector comes from the live DOM and the match runs on parse5 of the disk HTML, so a script-built element has no source.

Win: fixing a comment becomes `get_comment`, `edit_artboard`, `resolve_comment`, with no read.

Data gap: unmeasured. Design sessions called `get_comment` once and `resolve_comment` once; dev sessions called `get_comment` 10 times and `list_comments` 4 times.

### 4. Shared page layer

What: a page-level stylesheet or token block, and possibly an icon set, that the host injects into each frame at render and inlines at export.

Evidence:

- CSS is 40-54% of frame bytes. Two measures: the share of CSS rule text that also appears in another frame of the same page is 51-55% (`vibeboard-site` pages 1 and 2) and 100% (`portfolio`); the extra copies (rule length times copies beyond the first) are 14-19% and 23% of all page bytes.
- Inline SVG is 13-34% of frame bytes. `vibeboard-site` has 792 icon-sized SVGs (141 KB), 111 KB of them exact repeats of 138 distinct ones, almost all across frames rather than inside one.

Win: cuts first-write cost, which no other candidate touches.

Risks: frames stop being standalone documents, which breaks the "Pristine" invariant (disk and every exported `index.html` byte-equal to what the agent wrote) and the skill's "Self-contained" contract. Every hash, conflict and staleness check keys on per-frame HTML: a shared-layer change would change every frame's render with no frame hash changing, so `handoff_status` would report fresh when stale, the panel would not reload, and undo would not see it. Native reads and `find` cannot see the layer. Export, Edit mode and both CSPs change too. Candidate 2 already removes most repeats for breakpoints. Benchmark before deciding.

Prior art: Open Design pastes `tokens.css` into every artifact (no sharing).

### 5. Slimmer fixed surface

What: fewer tools, shorter results.

Evidence (current build, measured 2026-12-08; the transcripts saw an older one):

- 17 tools, 24,737 characters of schema and description (about 8k tokens). Largest: `set_artboard` 3,163, `update_artboard` 2,302, `place_frame` 2,172, `edit_artboard` 2,095, `read_artboard` 2,020.
- Instructions: 25,678 characters (about 8.5k tokens). `get_guide({ section })` already returns one section; whether agents call it on 0.5.2 is unmeasured (the transcripts mostly predate it).
- Each hash is 71 characters (`sha256:` plus 64 hex). `list_artboards` for a 16-frame page is 4,989 characters and repeats each frame in two arrays (`artboards` and `frames`).
- `viewport` in results has no follow-up use. `panelEnsured` drives the skill's "tell the user" step and `updatedAt` is part of the `list_pages` contract, so removing either changes the skill.

Win: smaller than 1-3, because clients defer or cache most of the fixed cost: Claude Code loads tool schemas on demand, Cursor syncs descriptions to files.

Risk: wider merged schemas raise argument errors. Tool order and wording should stay stable so the prompt cache holds.

Merge candidates to judge at spec: `handoff_status` into `export_artboard`; `list_pages` into `list_artboards` (but `list_pages` is exempt from `pageId` resolution, so the merge changes semantics); the three write tools.

## Judged lower, or not now

- **File-path writes (`htmlPath`).** Save nothing on creation: the agent writes the same HTML either way. They avoid JSON escaping (3-8%) and help script-made content. Out of scope for 0.5.2 with frame copies (proposed 0.6).
- **Render feedback.** Agents rendered frames with headless Chrome 6 times in the design transcripts to check their work, so the need is real. A quality win more than a token win; it needs a live panel or a headless render when the call returns. A screenshot tool stays 0.7 or later.
- **Tweaks.** Open Design and the posted Claude Design prompt keep variations as values inside one file that the host rewrites with no model turn. A product change, not a tool change.
- **Outline reads** (Figma `get_metadata`, Paper `get_tree_summary`). Native search covers most of the need once 1 lands; long-line frames may still want one.
- **Question forms and direction pickers.** The agent's job; at most a skill line.
- **`data:` URIs accepted, then not rendered.** Nothing rejects `data:` at write time; only the frame CSP blocks it, and the write cap is 1.5M characters, so 4 of the 5 `plazma-most` files (0.6-1.4 MB) could have come through `set_artboard`. A cheap warning in the write result; not a token win.

Already handled in 0.5.2: `set_artboard` places the frame (13f1). In the transcripts `place_frame` followed 25 of 30 `set_artboard` calls.

## Evidence

### Real agent transcripts

59 Claude Code transcript files with real Vibeboard calls, 312 calls, 2026-10-27 to 2026-12-07. Codex had none. 24 sessions (143 calls) are design use: working directory `vibeboard-site` and posted HTML of at least 1,500 characters. All design sessions come from one project.

Design sessions:

- Calls: `place_frame` 32, `set_artboard` 30, `read_artboard` 25, `update_artboard` 23, `list_artboards` 22, `list_pages` 7, `create_page` 2, `get_comment` 1, `resolve_comment` 1.
- `set_artboard` html: median 33,666, p90 43,653, max 122,325 characters. `update_artboard` html: median 34,729, p90 80,678.
- `read_artboard` result: median 35,701, max 45,457 characters.
- Output tokens in assistant turns that contain a Vibeboard call: 1.10M of 1.49M (74%). This counts whole turns, including thinking and other text, so it is an upper bound for the HTML.
- Rewrites of a known artboard: 21, median overlap with the previous version 41%; 4 of 21 overlap 50% or more.
- Bash, Write and Edit calls mentioning `.vibeboard/`: 92 (counted again 2026-12-09); 0 wrote into it, 2 copied a frame to a scratch folder, 6 rendered with headless Chrome.
- No repeated reads without a write between, no repeated list calls, no `conflict` or `WORKSPACE_BUSY` errors.

All sessions: errors 11 of 312 (6 `NO_WORKSPACE` in dev sessions, 5 oversized reads). `edit_artboard`, `delete_artboard`, `export_artboard`, `handoff_status` and `set_active_artboard` were never called.

### Real design folders

Frames are `pages/*/artboards/*.html` only; `handoff/` copies are excluded.

| Folder | Frames | Median frame | CSS | Inline SVG |
| --- | --- | --- | --- | --- |
| `vibeboard-site` | 33 | 33.8 KB | 54% | 13% |
| `portfolio` | 10 | 58.1 KB | 40% | 34% |
| `plazma-most` | 5 | 1.4 MB | - | - |

`plazma-most` is 98% base64 fonts and images; without them its frames are 10-31 KB.

### Client result limits (2026-12-07, one run per size)

From the earlier evidence file (`git show aacbc63:blueprint/reference/0.5.3/README.md`).

| Agent | Largest result that arrived whole | Past the limit |
| --- | --- | --- |
| Claude Code 2.1.332 | about 49,800 characters | saved to a file, never cut silently |
| Codex 0.174.0 | about 39,500 bytes (UTF-8) | silently cuts the middle |
| Cursor CLI 2026.12.04 | 39,803 bytes (UTF-8) | written to a file, no preview |

The shipped read cap is 22,528 characters. For CJK-heavy HTML that is up to about 67 KB of UTF-8, over Codex's limit; the earlier file's advice to cap in UTF-8 bytes was not applied.

## How Open Design and Claude Design do it

Open Design (github.com/nexu-io/open-design, Apache-2.0, source read, not run):

- The agent writes and edits design files with its own Write and Edit tools; the host renders any HTML in the project folder (`apps/daemon/src/prompts/official-system.ts`).
- "Edit the existing file in place; do not reconstruct it from memory." Major revisions get a `-v2` copy (`apps/daemon/src/prompts/core-slim.ts`).
- The design system essentials go in every run; the rest is an index the agent pulls on demand (`apps/daemon/src/prompts/system.ts`).
- Extra context is injected only when the request calls for it (decks, media).
- The instruction prefix is kept byte-stable for prompt caching (`apps/daemon/src/prompts/stable-sections.ts`).
- Verification has a budget: one render check, "the single biggest driver of input-token blowup".
- A guard stops runs that repeat a failing tool call (`apps/daemon/src/tool-loop-guard.ts`).
- Its own MCP server for outside agents does take whole content in `write_file`, so the MCP path has the same cost Vibeboard has.

Claude Design:

- Official: refinement by chat, inline comments, direct text edits and adjustment sliders; a handoff bundle for Claude Code; design systems imported from a repo (anthropic.com/news/claude-design-anthropic-labs, claude.com/blog/claude-design-stays-on-brand-for-daily-work).
- Third-party (VentureBeat): the June 2026 update cut average tokens per turn (no numbers) and added drag, resize and align without a model turn.
- Unconfirmed posted system prompt: file tools with a `str_replace_edit` that takes atomic `edits[]` ("ALWAYS prefer to edit"), `copy_files`, files over 1,000 lines split into imports, comments delivered as a few-line element block, a background verifier that is silent on pass.

## Other tools and guidance

- Figma: a thin outline read (`get_metadata`) before a targeted deep read (`get_design_context`); screenshots labelled as costing more tokens.
- Paper and Pencil (community tool lists): node-level batched writes, duplicate with overrides, variables for tokens.
- Penpot: five tools, one of them code execution.
- Anthropic, "Writing effective tools for agents": few tools, merged workflows, return matches not documents, a concise response format (about a third of the tokens in their example), errors that say what to do next.
- Tool count and accuracy: RAG-MCP reports tool selection accuracy rising from 13.6% to 43.1% with retrieval (arxiv 2505.03275).

## Benchmark recipe (next step, not run)

Agents and runs:

- Headless: `claude -p --output-format stream-json`, `codex exec --json`, `cursor-agent -p`. The 2026-12-07 probe commands in the earlier evidence file are the starting point.
- Cursor IDE Agent chat is the primary host and has no headless mode: a short manual F5 pass on the same flows.
- Pin model and effort per agent. 3-5 runs per flow per agent; set the win threshold and noise rule before the first run.
- Record success, input, output, cache-read and cache-write tokens (cold and warm cache separately), tool calls, turns, errors by tool, wall time, HTML characters posted and returned.

Fixtures, seeded in a temp workspace (no panel runs, so `panelEnsured` stays false and frame heights are unmeasured):

- A 34 KB frame, a 90 KB frame, a non-ASCII frame over 40 KB of UTF-8, and a frame with lines over 2,000 characters.
- A `comments.json` with one open comment, written by hand with valid fingerprints.

Flows: first design, a mobile breakpoint of the 34 KB frame, a new version, one small change in the 90 KB frame, fix the comment.

Arms:

- Baseline: 0.5.2 as shipped.
- Skill-only arm for candidates 0 and 1: the agent can already build the path `.vibeboard/pages/<pageId>/artboards/<artboardId>.html` from `page.id`, so native reads can be measured before any code is written.
- Per candidate once built.

Checks on disk, not on the transcript wording:

- The frame parses, the change is there, and the byte diff outside the expected change is empty.
- No write under `.vibeboard/` except through the tools.
- Native read and search work on the gitignored folder in each agent; Codex's native read of the 40 KB+ frames is not cut.

## Caveats

- Transcripts: 24 design sessions, all from one project, all Claude Code, mostly before 0.5.2's agent work. The patch path is unmeasured.
- Folders: three projects by one user.
- Claude Design internals come from a posted prompt Anthropic has not confirmed.
- Not verified: official tool lists for Paper, Stitch, Onlook, v0 and Magic Patterns; result and instruction caps for Copilot, Gemini CLI and Cursor IDE chat; Codex's default output cap.
- The measuring scripts lived in a session scratch folder and were not kept. Method: transcripts were scanned for `mcp__vibeboard__*` and `mcp__cursor-design__*` tool calls and their results; folders were measured over `.vibeboard/pages/*/artboards/*.html` (CSS and SVG by tag, repeats by identical CSS rule and identical line); the tool surface came from `initialize` and `tools/list` against `dist/mcp.js`.
