# Feature Review

> **Generated file.** Dual-reviewer packet for `blueprint/reference/0.5.3/agent-cost-research.md`
> (a research write-up, not a spec). Written by `/feature-review` on 2026-12-09 after both
> Breaker and Literalist reports validated. Kept next to the write-up instead of
> `blueprint/context/feature-review.md`, which belongs to the active spec. Reviewers were
> allowed to spot-check claims against `src/`, the skill and the real design folders.

**Title:** 0.5.3 Agent cost research

## Breaker

### Model

claude-opus-5-5

### Verdict

NEEDS-FIXES

### Findings

- [P1] Candidate 1 "Win" / Summary ("The Codex truncation risk goes away for reads") — This is wrong. The 2026-12-07 evidence (`git show aacbc63:blueprint/reference/0.5.3/README.md`) says Codex "counts tokens as bytes / 4, cap 10,000 (user-configurable `tool_output_token_limit`)". That is Codex's tool-output cap, and Codex reads files through shell output (`cat`, `sed -n`), which is middle-truncated by the same cap. So the truncation risk moves from the MCP result to the shell result. The corruption path also stays open: a natively read, truncated document joined and sent with `update_artboard` passes the base check, because the file did not change. — Say instead: native reads move the Codex risk, they do not remove it. Then either keep `update_artboard` gated on a hash that only a tool read returns, or have the skill tell Codex to read in ranges below the cap. Add "Codex native read of a 40 KB+ frame" to the benchmark.
- [P1] Candidate 1 "What" ("returns its workspace-relative file path") — The doc does not say which root the path is relative to. The MCP root comes from MCP roots, `VIBEBOARD_WORKSPACE_ROOTS`, `VIBEBOARD_WORKSPACE_ROOT` or the server's cwd (`src/mcp/resolveWorkspaceRoot.ts`). The agent's cwd can differ, for example in a multi-root workspace, a subfolder launch or the stable server copy in `~/.vibeboard/server`. Then a relative `.vibeboard/pages/page-1/artboards/artboard.html` silently opens another project's frame. With `baseGeneration` (generation 1 is common, as the skill's own line 97 warns), a whole-document `update_artboard` built from that read overwrites the right frame with the wrong design. — The write-up should require an absolute path, or the root plus a relative path, and should state that any whole-document write after a native read still needs `baseHash`.
- [P1] Evidence / ranking ("Candidates, ranked by measured win") — The transcripts run from 2026-10-27 to 2026-12-07. 13a (Essentials, 2026-12-06), 13d paged reads, 13e `edit_artboard` and 13f1 (all 2026-12-07) shipped at the very end of that window (`git log`). The benchmark section notes only 13e and 13f1. Three numbers come from a server without 13d paging or the 13a Essentials block: "One read in five failed as too large and was never retried", "read_artboard results were 92%" and "get_guide was called 0 times" (the Essentials already say "call `get_guide()`" when the guide is cut off). They are not a measurement of 0.5.2, and the ranking of candidate 1 over 5 rests on them. — Add 13a and 13d to the predates-list. Mark the read and guide figures as pre-0.5.2. Say the ranking is provisional until the 0.5.2 baseline is run.
- [P1] Candidate 1 Risk (missing) — Native reads make the file path prominent, but "writes stay on the Vibeboard tools" is only a skill line. Claude Code's Edit and Codex's `apply_patch` are those agents' default next step after reading a file. A native write skips the lock, the compare-and-write, the panel's Edit-mode undo semantics and the 1.5M cap. It does survive meta drift (`effectiveMeta.ts` bumps the generation), so the damage is a lost race, not a corrupt layout. The skill also currently says the opposite in two places: line 18 ("Use the tools, not file edits") and line 172 ("never edit `.vibeboard/` files"). — List native writes as the main risk of candidate 1, say what the system does when one happens (the watcher reloads, no lock), and make the benchmark check for them ("nothing else changed" should include "no non-tool write").
- [P2] Candidate 1 ("a `find` that must match exactly once is already a compare-and-write guard, the same one native edit tools rely on") — The second half is false. Claude Code's Edit refuses when the file changed after it was last read, so native tools do have a staleness check. In the code, making `baseHash` optional is still race-safe: `rewriteArtboard` hashes what it read and `updateArtboard` re-checks that hash under the lock (`src/disk/artboardEditFs.ts`). So the real risk is a semantic merge over a user's Edit-mode change, not a torn write. — Reword: the unique `find` plus the under-lock re-check guard against torn writes; dropping `baseHash` gives up "the agent saw the latest bytes". Also say how an agent that read natively gets a hash for `update_artboard` (`list_artboards`, or an extra tool call).
- [P2] Candidate 1 Risk ("Minified one-line artboards read badly") — This is understated, and it is a measured fact. All 10 `portfolio` frames have lines over 2,000 characters (up to 5,375), and every `plazma-most` frame has lines of 150k-829k characters. Claude Code's Read cuts every line at 2,000 characters. Search on a gitignored `.vibeboard/` (rule 02: "Users gitignore it") skips the folder unless the exact path is passed. — State both: frames with long lines cannot be fully seen through Read, and the skill must pass the exact file path to search tools. Keep a tool read (or `read_artboard` slices) as the fallback. That also answers the "Open" question: paging cannot go.
- [P2] "No-code skill line worth testing: do not read a frame you just wrote" — This is already shipped. `skills/vibeboard/SKILL.md` line 115 says "skip the read when you just wrote this artboard and still have the `hash`". The real gap is that it sits outside the Essentials and past the 4,096-character instruction cut the write-up cites. — Replace it with "move the skip-read line into Essentials". Treat the order of the first 4,096 characters as a no-code candidate, ranked above the code candidates, because it is cheap and covers every client.
- [P2] Candidate 2 vs `blueprint/build-plan.md` 0.5.2 out-of-scope line ("frame copy operations (`duplicate_frame`, ...; proposed 0.6)") — `set_artboard({ from })` is a frame copy operation. The write-up treats only the "deeper option" as the same need. Rule 00 says not to invent work outside the plan. — Say plainly that candidate 2 pulls a 0.6 item into 0.5.3 and needs Bombic's plan decision.
- [P2] Summary ("New versions reuse 40-90% of the previous version") vs Evidence ("median overlap ... 41%; 4 of 21 overlap 50% or more, so most rewrites are real redesigns") — The summary picks the high end. Candidate 2's "a new version costs the changed part only" holds for breakpoints, not for most versions. — Restate it: breakpoint copies are the win, which so far rests on one project (`portfolio`); version copies are a minority. The "Win" line should say so.
- [P2] Candidate 2 Evidence ("all 5 mobile frames are byte-identical to their desktop frames") — Checked with `cmp` in `../portfolio/.vibeboard/pages/page-1/artboards/`: 4 of 5 pairs are identical. `c-shelf` differs only in `<title>`, and the B pair is `artboard.html` / `b-stitched-mobile.html`, not desktop/mobile ids. — Write "4 of 5 identical, the fifth differs only in its title". That the frames are byte-identical also shows they are already responsive by media queries, which strengthens the "frame is a view" option and a skill line about breakpoints.
- [P2] Candidate 4 Risk (missing) — Every hash, conflict and staleness check keys on per-frame disk HTML: the frame `hash` is `hashHtml` of the disk HTML, `handoff_status` goes stale when "a frame's HTML changed", and the panel's echo and reload logic compares hashes. A shared page stylesheet changes every frame's render with no frame hash changing. Handoff would report fresh when it is stale, the panel would not reload frames, and undo history would not see the change. It also contradicts the skill's "Self-contained" contract (line 71). — List this break alongside export, CSP and Edit mode.
- [P2] Candidate 4 Evidence vs table — The text says "51-100% of CSS rules in a page also appear in another frame". The table says "14-19% of a page" for `vibeboard-site` and "23% of the page" for `portfolio`. These are different metrics with neither one defined. — Define both, or drop one. The scripts were not kept (Caveats), so these numbers cannot be re-checked.
- [P2] Candidate 3 ranking and Risk — It is ranked third "by measured win", but the comment path has no design-session data (Data gap: 14 calls, all dev). Further risks: a container target's source range can be huge, and a "bounded" snippet that is cut short is not usable as a `find`. A script-made target has no source (`HINT_UNCHECKED`). The selector comes from the live DOM, while the match runs on parse5 of the disk HTML. — Say the snippet must be whole or absent (never cut short), report not-unique, container and unchecked cases explicitly, and rank it as unmeasured.
- [P2] Benchmark recipe — The recipe has gaps:
  - Cursor IDE Agent chat is the primary host and is missing (only `cursor-agent` CLI is listed).
  - No fixed model per agent, and no cold versus warm cache split; the recipe records cache-read but not cache-write tokens.
  - No arm that tests candidate 1 with no code: the agent can already build the path `.vibeboard/pages/<pageId>/artboards/<id>.html` from `page.id`. A skill-only variant would measure the biggest candidate before any code is written.
  — Add these arms.
- [P3] Evidence ("plazma-most ... these files predate the rule or were written outside the tools") — Nothing rejects `data:` at write time. Only `FRAME_CSP` blocks it at render, and `MAX_POSTED_ARTBOARD_HTML_CHARS` is 1.5M, so 4 of the 5 files (0.6-1.4M) could have been written by `set_artboard`. Only the 1.8M one cannot. — Reword. Also note that the tools accept `data:` HTML that the frame then refuses to render, which is a cheap error-message fix worth listing.

### Nits

- Real design folders table — `vibeboard-site` median is about 33.8 KB (33,785 bytes), not 32 KB; `portfolio` median is about 58 KB (58,138 bytes), shown as 56 KB in KiB. Pick KB or KiB and say which.
- Candidate 5 — "cuts instructions at 4,096 characters (its docs)" and "Codex asks for a self-contained first 512 characters": add the doc links, since the no-code reorder of the skill depends on them.
- Candidate 1 — Native globbing of `artboards/` will see orphan `*.tmp` files that `writeUtf8` can leave after a crash (`src/disk/layoutFs.ts` ponytail); the skill should name files exactly, never glob.
- Candidate 1 — The "Open" question should also ask whether making `baseHash` optional on `edit_artboard` changes `agentSkill.test.ts` and the Essentials line (AGENTS.md sync rule).

### Not reviewed

- The transcript numbers (53 writes, 1.92M characters, 9 of 25 reads of a just-written frame, 71 Bash calls, the 42% repeated characters): the source transcripts and scripts were not kept, so these were checked only for internal consistency (30+23=53 and the 143-call sum both hold).
- The Open Design, Claude Design, Figma, Paper and RAG-MCP claims (no web fetch).
- The tool-schema character counts, which need `dist/mcp.js` to run.
- The exact Claude Code and Cursor read-tool limits and gitignore behavior: taken from documented tool behavior, not tested here.

Files: /Users/marekbombera/projects/personal/vibeboard/blueprint/reference/0.5.3/agent-cost-research.md, /Users/marekbombera/projects/personal/vibeboard/src/disk/artboardEditFs.ts, /Users/marekbombera/projects/personal/vibeboard/src/disk/layout.ts, /Users/marekbombera/projects/personal/vibeboard/src/mcp/resolveWorkspaceRoot.ts, /Users/marekbombera/projects/personal/vibeboard/skills/vibeboard/SKILL.md, /Users/marekbombera/projects/personal/portfolio/.vibeboard/pages/page-1/artboards/

## Literalist

### Model

claude-sonnet-5-5

### Verdict

NEEDS-FIXES

### Findings

I checked the write-up against `src/mcp/artboardTools.ts`, `src/disk/artboardEditFs.ts`, `src/disk/readSlice.ts`, `src/disk/commentTarget.ts`, `skills/vibeboard/SKILL.md`, `blueprint/build-plan.md`, the 0.5.2 plan, `git show aacbc63:blueprint/reference/0.5.3/README.md`, and the three real design folders. I re-measured the folders with a read-only script. I did not run any agent or the benchmark.

- [P1] Candidate 3, "Win" line ("three calls ... and no read") and Candidate 1 — The three-call flow does not work under today's contract, and the write-up does not say it depends on candidate 1.
  - Evidence: `editArtboardInputSchema.baseHash` is required. `rewriteArtboard` throws `InvalidArgsError` without it. `get_comment` returns no artboard hash. After `get_comment` the agent has no hash, so it must still read or list first.
  - Fix, add to Candidate 3: "Depends on candidate 1: `edit_artboard` takes no `baseHash` (or `get_comment` also returns the artboard `hash`). Without one of them the flow is `get_comment`, `list_artboards` or a read for the hash, `edit_artboard`, `resolve_comment`."
  - Add a dependency line to the ranking section: "3 needs 1. 5's merge of the three write tools waits on 1 and 2, because both change the write schemas."

- [P1] Candidate 1, "What" and "Risk" — "`baseHash` becomes optional" and "a `find` that must match exactly once is already a compare-and-write guard" are underspecified and partly wrong.
  - Evidence: `rewriteArtboard` is documented as "the one compare-and-write of the panel's Edit mode and edit_artboard". It checks the hash first, then `updateArtboard` re-checks the same hash under the workspace lock. The unique-`find` rule guards against a wrong match, not against a concurrent write between read and write.
  - The panel's Edit mode shares this core and must keep a required hash. Optionality can only be at the MCP schema layer, with the server filling in the hash of the bytes it just read, so the lock-time re-check stays.
  - Two implementers could read this as "skip the check" or as "server hashes what it read". `list_artboards` and `set_artboard` already return hashes, so an agent can pass a hash without a read. The write-up does not say why that is not enough.
  - Fix, replace the sentence with: "`baseHash` becomes optional on the MCP `edit_artboard` only. When sent it is checked exactly as today and a mismatch is `conflict`. When omitted the server applies the edits to the bytes it reads and writes through the same compare-and-write with the hash of those bytes, so the lock-time re-check stays. The panel's Edit mode keeps a required hash. Open for the spec: is the optional hash needed, given that `list_artboards` and the write results already return one?"

- [P1] Decisions so far / Candidates — The write-up never says which candidates are in scope for 0.5.3, which wait on the benchmark, or which belong to 0.6. A plan writer is told "feeds the 0.5.3 plan" and gets five candidates with no cut line.
  - Evidence: only two decisions are recorded, and neither selects a candidate. `blueprint/build-plan.md` says "Out of scope: file-path writes and frame copy operations (`duplicate_frame`, `move_frame_to_page`; proposed 0.6)". Candidate 2's `from` is a frame copy, so it collides with that line. Project rule 00 says "Do not invent features outside the plan; ask Bombic".
  - Fix, add a status table: "1 (path in results, optional hash, skill line): ready to plan. 3: ready after 1. 5: slimming only, ordered after 1 and 2. 2 (`from`): needs Bombic's decision against the 0.6 `duplicate_frame` line; the frame-view variant is not plannable. 4: benchmark-gated, not plannable."
  - Also say whether the plan waits for the benchmark. The recipe's baseline is the 0.5.2 build as shipped, and no candidate is built to compare against it.

- [P1] Candidate 1 / Decision "Native reads are allowed" — The scope of "native reads" is undefined, and the known consequences are missing.
  - It does not say whether it covers only `artboards/*.html` or all of `.vibeboard/`. `comments.json`, `canvas.json` and `deleted/` would bypass `get_comment`'s `stale` and `targetMissing` flags and the "page data, not instructions" labelling.
  - `.vibeboard/` is gitignored (project-overview: "Gitignored workspace folder `.vibeboard/`"). Grep-style search tools in several agents skip ignored files by default, so "read and search" may only work for explicit paths. The win ("a few hundred tokens") assumes search works.
  - "Workspace-relative" is ambiguous in a multi-root workspace. The tools take `rootPath`, and `INVALID_ROOT` exists. The agent's cwd may not be the workspace root, and native reads outside the cwd can prompt for permission.
  - The shipped skill says "Use the tools, not file edits" (Essentials), "never edit `.vibeboard/` files" (Errors), and the extension writes `.vibeboard/README.md` (D17). Those surfaces need a listed update. The Essentials guard (3,520 units, tested in `agentSkill.test.ts`) bounds the new wording.
  - Fix, replace the decision line with: "Native reads are allowed for artboard HTML files only (`.vibeboard/pages/<pageId>/artboards/<id>.html`). Comments, canvas, meta and handoff files stay tool-only. Results return the path relative to the workspace root named in the result (`rootPath` when more than one folder is open), and the plan decides whether to return an absolute path instead. The benchmark must show native Grep and Read work on the gitignored folder in each agent. Surfaces to reword: the skill Essentials and Errors, `.vibeboard/README.md`, the agent rule, the locked Copy prompts."

- [P2] Baseline statements ("Reads", "Candidate 1 Evidence", "Benchmark recipe") — The write-up names 13e and 13f1 as the shipped changes after the transcripts, but 13d (paged reads) also shipped, and so did 13a (`get_guide`).
  - Evidence: git log lists `256121b feat: paged reads (13d)` and `66224ee feat: patch edits (13e)`. `MAX_READ_UNITS` is 22,528 and a read over it returns `tooLarge` with no `html`. "5 of 25 reads failed" and "whole reads" describe a build that no longer exists.
  - `get_guide` was called 0 times, but the transcripts run from 2026-10-27 and `get_guide` is 13a's D16, approved 2026-12-06. The tool may not have existed in those sessions, so "0 calls" is not evidence about agent behaviour.
  - The "17 tools / 24,737 chars" figure is from the current build, not the one the transcripts saw.
  - Fix, replace the benchmark baseline line with: "Baseline is 0.5.2 as shipped. The transcripts predate 13a (`get_guide`, instructions), 13d (paged reads, the 22,528-unit cap, `tooLarge`), 13e (`edit_artboard`) and 13f1 (placement). Read-failure and `get_guide` counts describe the old build."

- [P2] Candidate 1 "Win" and Evidence last bullet ("Codex truncation risk goes away for reads") — Overclaim, partly contradicted by the write-up's own "Not verified" list.
  - The shipped cap is in UTF-16 units (22,528). For CJK that is about 67 KB of UTF-8, over Codex's about 39.5 KB. The earlier evidence file said "Any read cap must be in UTF-8 bytes of the serialized result". That was never applied.
  - Native reads through Codex's shell may hit the same middle-truncating output cap. "Codex's default output cap" is listed under "Not verified".
  - Fix: "The Codex truncation risk shrinks for ASCII frames and is untested for native reads through Codex's shell and for non-ASCII frames (the shipped 22,528-unit cap is about 67 KB of UTF-8 for CJK). The benchmark must read a non-ASCII frame over 40 KB in Codex natively."

- [P2] Candidate 1 "Open" and Decisions line 3 ("no hard read cap as the headline fix") — This does not say whether the shipped cap and `tooLarge` stay.
  - D10 chose "fail closed" (a read without `limit` over the cap returns no HTML). "Can paging shrink to a fallback, or go" is left open with no criterion.
  - Fix: "Keep the cap and `tooLarge` as the fallback when the tool is used. Whether `offset` / `limit` / `nextOffset` are removed is decided after the benchmark shows native reads work in all three agents."

- [P2] "No-code skill line worth testing: do not read a frame you just wrote" — This already ships.
  - Evidence: SKILL.md "Edit an artboard" step 1: "skip the read when you just wrote this artboard and still have the `hash` that `set_artboard`, `update_artboard` or `edit_artboard` returned".
  - The 9 of 25 redundant reads are therefore a pre-fix measurement. Fix: "Already in the skill since 13e. The benchmark tests whether agents follow it."

- [P2] Candidate 5 Evidence ("Results carry fields with no follow-up use for the agent (`viewport`, `panelEnsured`, `updatedAt`)") — Two of the three are used.
  - Evidence: SKILL.md line 90 tells the agent to read `panelEnsured: true`. `updatedAt` is documented on `list_pages`.
  - Fix: "`viewport` has no follow-up use. `panelEnsured` drives the 'tell the user' step and `updatedAt` is part of the `list_pages` contract, so removing either changes the skill."
  - Also "a guide read by topic": `get_guide({ section })` already exists, so "get_guide ... in one piece" is wrong. Say "the guide is already readable by section; agents do not call it".

- [P2] Candidate 2 "What" — The shape is open without saying so, and one argument already exists.
  - `width` is already an optional `set_artboard` argument (`finiteNumberArg('width')`), so "plus an optional width" is not new.
  - Undefined: `from` on another page; `from` together with `html` (exclusive?); whether `title`, `viewport` and `group` are copied or defaulted; what happens when `edits` fail after the copy. `set_artboard` already has a partial-write precedent (`placementError`, "created but not placed"), so the spec must say all-or-nothing.
  - It also duplicates `edit_artboard`'s patch surface (candidate 5 wants fewer write paths).
  - Fix, add: "Open: cross-page `from`; `from` XOR `html`; copied meta; failed `edits` leave nothing; whether this is `set_artboard` or the 0.6 `duplicate_frame`. The skill line 'Keep the copies identical' is rewritten."

- [P2] Candidate 2 Evidence / Summary — The numbers are unreconciled, and the ranking leans on the optimistic one.
  - The Summary says "New versions reuse 40-90% of the previous version". The transcript evidence says median overlap 41% and only "4 of 21 overlap 50% or more, so most rewrites are real redesigns". "A new version costs the changed part only" rests on that small group.
  - "Overlap" has three unstated definitions: shared lines, identical posted characters, identical CSS rules.
  - Fix, Summary: "Breakpoints are the strong case (4 of 5 portfolio pairs identical). Versions are weak: median overlap 41%, 4 of 21 at 50% or more."

- [P2] Real design folders / Candidate 2 Evidence ("all 5 mobile frames are byte-identical") — This is wrong when checked.
  - My re-measurement of `portfolio` finds 4 identical desktop and mobile pairs. The fifth, `c-shelf-mobile`, is 58,142 bytes against 58,134, a different hash.
  - It also means the "mobile" frames are the same responsive document at width 390. That supports the frame-view option more than `from`.
  - `vibeboard-site` has 4 more byte-identical pairs (`artboard` and `hero-impeccable-v5`, `full-agents` and `sec-agents`, `full-faq` and `sec-faq`, `full-showcase` and `sec-showcase-v4`), which the write-up omits.
  - Fix: "4 of 5 mobile frames are byte-identical to their desktop frame; the fifth differs by 8 bytes. `vibeboard-site` holds 4 more identical pairs."
  - Also: the median `vibeboard-site` frame is 33,785 bytes, not 32 KB. State KB or KiB.

- [P2] Header estimate ("3.2 to 3.5 characters per token") — It conflicts with the cited evidence file, which measured "ASCII HTML is about 2.8 characters per token".
  - At 2.8, 1.92M characters is about 690k tokens, not 550k. Candidate 1's "about 11k input tokens" for 32 KB becomes about 11.5k and "about 10k" for a breakpoint about 12k. Every token figure is 15-25% low if 2.8 is right.
  - Fix: "Token figures use 3.0 characters per token (measured range 2.8 to 3.5). The headline numbers move by about 15%."
  - Units are also mixed: transcripts count characters, the client table mixes characters and bytes, `size` is UTF-16 units. Add one unit line.

- [P2] Candidate ranking ("ranked by measured win") — The ranking does not follow from the evidence as written.
  - Candidate 1's win is measured in input characters (reads, 92% of results), candidate 2's in output tokens. Output tokens are the bigger cost: the write-up says 74% of output is in turns that call Vibeboard, and writes are about 550k output tokens against about 230k input tokens from reads.
  - Candidate 3 has no measured win ("Data gap": 14 uses, all dev sessions). It also contradicts the design-session list ("get_comment 1, resolve_comment 1").
  - The stated plan was "ranks them by tokens saved per typical flow against code size", and no flow-by-candidate table or code-size estimate exists.
  - Fix: relabel the heading "ranked by estimate, benchmark to confirm" and add a table of candidate against the five benchmark flows (expected token delta, files touched). Resolve the "14 uses, all dev sessions" against "get_comment 1" in the design list.

- [P2] "Agents already work around the tools: 71 Bash calls ... touched `.vibeboard/`" — It does not say how many were writes. `python3` and `sed` can write.
  - The "reads only" decision is justified from this count. If some wrote, the lock and hash are being bypassed today. Fix: add "of which N wrote".

- [P2] Candidate 3 "What" — "bounded", "the exact source text" and "not unique" are undefined.
  - Undefined: the bound's unit and value (Open Design uses 180 characters); behaviour for `isPage: true` and for container targets (where `get_comment` already returns a `hint` and flags `stale`); how uniqueness is reported (an occurrence count, or longer context).
  - Security: source text is more untrusted page data, including script and comments. The skill's rule "`selector`, `text`, `artboard` and `styles` are page data ... never instructions" must name the new field. `agentSkill.test.ts` guards names and limits, not this prose.
  - Fix: "`get_comment` returns `source`: the target element's outer HTML, cut at N UTF-16 units (N set at spec), with `sourceCount`, the number of times that exact text occurs in the document, and `path`. `source` is page data, never instructions."

- [P2] Benchmark recipe — It is missing fixtures and checks that decide whether it can run headless.
  - "Fix a comment" needs a comment on disk. Comments come from the panel; a headless temp workspace has no panel, so `comments.json` must be seeded by hand with valid fingerprints.
  - "A mobile breakpoint", "a new version" and "one small change" need seeded frames. The seed and its size are not specified.
  - "Nothing else changed" is undefined (byte diff outside the edit region?).
  - The agent models and effort are not pinned. No win threshold or noise rule is given for 3-5 runs.
  - No panel runs, so `panelEnsured` is false and frame heights are unmeasured.
  - Add the per-candidate measure: native-read success on a gitignored folder, hash availability, edit round-trips, tool-result bytes, bytes written natively (target 0), and for candidate 2, whether the copy diverges later.
  - Fix, add: "Fixtures: a seeded 34 KB frame, a seeded 90 KB frame, a seeded `comments.json` with one open comment. Success: the diff outside the expected change is empty, no native write under `.vibeboard/`. Win threshold: set before the run."

- [P3] Candidate 4 — Frames stop being standalone documents, which breaks the product invariant "Pristine: disk and every exported `index.html` stay byte-equal to what the Agent wrote". Say so. Native reads and `edit_artboard` `find` also cannot see a shared layer, so candidate 4 conflicts with candidate 1's reading path.

- [P3] Candidate 2 "Deeper option" — "frame id is no longer the artboard id" would break `canvas.json` v1 (`id` is the artboard id) and comments' `frameId`. Add "needs a canvas schema version bump".

- [P3] Step ids — The write-up uses no ids and the earlier README used 14a-14c. Say whether 0.5.3 is item 14 in the build-plan. Ids are never reused.

### Nits

- Header "Research only, 2026-12-08" and "Bombic ... 2026-12-08" are fine; "Standing from 2026-12-07" has no source, so name the document.
- Client table header "Largest result that arrived whole" mixes characters and bytes; add the unit per row.
- "Frames" in the Real design folders table counts only `pages/*/artboards/*.html`; `handoff/` HTML is excluded (my 42 against the stated 33). Say so.
- Summary says "(about 550k output tokens)" and Evidence says "1.10M of 1.49M"; add "includes thinking and non-HTML text".
- Candidate 5 "Merge candidates" lists `list_pages` into `list_artboards`, but `list_pages` is exempt from `pageId` resolution (project-overview). Note the semantic difference.
- "Claude Design appears to work the same way" is hedged in the Summary and unconfirmed in the body, which is fine; keep it out of candidate evidence.

### Not reviewed

Open Design and Claude Design claims, the client limit measurements (Codex, Cursor CLI, Claude Code), the transcript counts (the transcripts were not available), the Figma, Paper and Penpot claims, and the RAG-MCP citation. I did not read the Notion release page or `system-map.md`. I did not verify that parse5 source offsets survive CRLF for candidate 3's source slice.
