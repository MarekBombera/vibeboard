# Feature: Paged reads

**From build-plan:** feature 13d
**Build attempt:** 1
**Branch:** feature/paged-reads
**Status:** verified

## Goal

Any artboard can be read without overflowing an agent's tool result, and nothing is ever silently truncated (LT-13 #2, LT-15 #3). `read_artboard` takes `offset` and `limit` and returns one slice plus the whole document's `size`, `generation` and `hash`; a read without `limit` of a document over the cap returns no HTML at all (fail closed, D10); slices never split a surrogate pair; `list_artboards` reports each artboard's `size` and `hash` so the agent decides before reading; the agent detects a change between slices by `hash`, not generation.

Source: build-plan line 13d; `blueprint/reference/0.5.2-quality-of-life-plan.md` § 13d, D10, Essentials budget, Order (13c before 13d before 13e) and Review (13d gets the dual audit).

## In scope

- `read_artboard({ artboardId, offset, limit, pageId, rootPath })`: optional `offset` and `limit`; every result with `html` also carries `size`, `offset` and `nextOffset`.
- Fail closed (D10): no `limit` and `size` over `MAX_READ_UNITS` returns a success result with no `html` key, `tooLarge: true` and a `next` step.
- Slice boundaries: never between the two halves of a surrogate pair; prefer a newline near the limit.
- `list_artboards`: every listed artboard carries `size` and `hash`.
- One hash form: `read_artboard`'s and `list_artboards`' `hash` are both the lowercase `hashHtml` of the disk HTML, so they compare with `===`.
- Skill, guards and docs in the same change (AGENTS.md "Agent skill" rule): the Essentials edit line (paged read, `baseHash` as the base), the `read_artboard` / `list_artboards` Tools bullets, the Edit workflow, a read-cap guard in `agentSkill.test.ts`.
- Measuring the Claude Code tool-result cap live that sets `MAX_READ_UNITS` (Step 1; Bombic approved the live runs on his quota, 2026-12-07).

## Out of scope

- `edit_artboard` patch edits, new "not found" / "ambiguous" codes, the copied comment prompts (13e). Until 13e, an agent that changes a document over the cap still sends the whole document through `update_artboard`; 13d only makes the read safe. The skill names no `edit_artboard` yet (the skill guard fails an unknown tool name).
- Frame placement, layout rules, targeting (13f); file-path writes (`htmlPath`, 0.6).
- Any change to `update_artboard`, `set_artboard`, the panel, the chrome, the host or any webview message. The panel's `MAX_POSTED_ARTBOARD_HTML_CHARS` is unrelated and unchanged.
- Generation semantics (`effectiveArtboardMeta`) stay as shipped; the skill only stops leaning on generation for change detection. `baseGeneration` stays valid on `update_artboard`.
- Error copy in `src/disk/errors.ts` (`StaleArtboardError`, "retry update_artboard with the current baseGeneration") stays as is: `baseGeneration` remains a valid base, so the advice is not wrong. A known leftover; 13e may revise it.
- Live measurement of Codex, Gemini CLI and Copilot CLI (not installed in the build environment; rows say so).

## Build loop

`workflow.stepReview` = `feature`: build every step, run the narrow check per step and `pnpm verify` once after all steps, then present the whole feature for review once. `workflow.checkpointCommits` = `disabled`: no step commits; `/complete` makes the one feature commit. Dual audit at `/audit current` (MCP and disk item, per the reference plan's Review line).

Steps 2-5 may run before Step 1 finishes against a provisional `MAX_READ_UNITS = 16_384`; every test derives its sizes from the constant, so freezing the measured value at the end of Step 1 changes no test.

## Build steps

- [x] **Step 1 - Measure the Claude Code tool-result cap (live) and freeze `MAX_READ_UNITS`** - Reuse 13a Step 1's method (archive `blueprint/history/features/13a-agents-always-use-vibeboard.md`): a probe stdio MCP server in the session scratchpad (never committed) on the installed `@modelcontextprotocol/server`, one tool `probe_read({ units, kind })` returning JSON text `{ "html": "<body>" }` where the `html` string is about `units` UTF-16 units. Two `kind`s, both built deterministically from a seed so a run can be checked:
  - `html`: repeated `<div class="row-N"><p>Lorem ipsum dolor sit amet NNNN</p></div>\n` blocks (N the block index);
  - `dense`: alternating 512-unit runs of base64 characters (`A-Za-z0-9+/` from a seeded generator) and of CJK characters (U+4E00..U+9FFF from the same generator), one `\n` per run.
  Each kind carries one random 6-letter uppercase token (e.g. `QZXWVK`) at the start of every 1,024-unit slot; the offset table stays in a separate scratch file. Ask Claude Code (the only CLI installed in the build environment), in a fresh session in an empty temp folder, to call `probe_read` with each kind at 200,000 units and quote the last token it can see and whether the result came inline, cut, or as a file reference. Per-run setup as 13a (`claude -p --mcp-config <tmp.json> --strict-mcp-config --setting-sources project,local`; real login, no user config written, no credential copied).
  - **Cap per run:** the offset (in UTF-16 units of the `html` string) of the last token quoted correctly. A result moved to a file reference counts as cut at the size the client inlines (the spill threshold is the cap; a file reference is not an inline read). A result that comes back whole at 200,000 is a lower bound: rerun at 800,000; still whole → cap = 800,000.
  - **Runs:** two per kind, take the lower. A wrong token voids a run; a voided run gets one third run; still voided → the kind's row says "unmeasured". Both kinds unmeasured → stop and ask Bombic.
  - **Value:** `C` = the lowest cap over both kinds. `MAX_READ_UNITS = floor((C − 2,048) / 2 / 1,024) * 1,024` (see Data / contracts), floored at 4,096 (below that, stop and ask Bombic). Record per kind: version, date, cap, how it cuts, flags, run by, in the Testing table, and the computation under it.
  - Codex, Gemini CLI, Copilot CLI: a row "not installed in the build environment, not measured". Cursor: a pending row for Bombic's batched F5 (see Testing → Live check).
  *Done when:* both Claude Code kind rows are filled (or marked unmeasured with Bombic asked), the computed value is recorded in the Testing section and written into `layout.ts`, and Bombic has been shown the value in the final review packet. No product code changes in this step other than the constant's value.
- [x] **Step 2 - The slice rule (pure)** - `MAX_READ_UNITS` in `src/disk/layout.ts` (owner of caps; JSDoc names the measured caps, the date and the formula; a `ponytail:` note names the two ceilings in Data / contracts). New `src/disk/readSlice.ts` with one exported function `pageArtboardRead` (`{ read, offset, limit }` → the `read_artboard` result shape in Data / contracts including `hash: normalizeHash(read.hash)`, or a throw of `InvalidArgsError`) and the `next` text; its result type is not exported unless a caller outside the file names it (knip). `src/disk/readSlice.test.ts`. No I/O, no MCP. *Done when:* Vitest proves, with documents built in the test relative to the constant (`3 * MAX_READ_UNITS + 17` units for "over the cap"):
  - (a) for each `limit` in `1, 2, 3, 1_000, MAX_READ_UNITS`, a document with an emoji (surrogate pair) at every index `k * limit - 1` and lines of varied length, read from `offset: 0` along `nextOffset` until `null`, joins exactly to the input, and every slice is at most `limit` units except a `limit: 1` slice at a pair (2 units);
  - (b) no slice ends with a high surrogate or starts with a low surrogate;
  - (c) on handcrafted documents (expected `end` written as literals, not recomputed): a slice that is not the last ends just after the last `\n` in `[offset + ceil(limit / 2), end)`; a `\n` exactly at `end - 1` ends the slice at the window end; no `\n` in that half ends at the window end, minus one unit when that splits a pair;
  - (d) `limit: 1` at a high surrogate returns the whole pair (2 units), never an empty slice;
  - (e) no `limit`, `size <= MAX_READ_UNITS`: whole `html`, `offset: 0`, `nextOffset: null`;
  - (f) no `limit`, `size > MAX_READ_UNITS`: `'html' in result` is false, `tooLarge: true`, `next` present and naming the artboard id;
  - (g) `offset` sent without `limit` (including `offset: 0`), `offset > size`, and `offset` on a low surrogate each throw `InvalidArgsError` with the authored message;
  - (h) `offset === size` returns `html: ''`, `nextOffset: null`; `limit` larger than `size - offset` is allowed and returns the rest;
  - (i) an upper-case `read.hash` comes back lowercase.
  One mutation probe: drop the surrogate back-off; (b) fails. Narrow check: `pnpm exec vp test src/disk/readSlice.test.ts`.
- [x] **Step 3 - `read_artboard` takes `offset` and `limit`** - `readArtboardInputSchema` gains `offset` and `limit` (Data / contracts → Args), each with `z.describe(...)`; the operation calls `readArtboard` then `pageArtboardRead`. `src/mcp/toolSchemas.contract.test.ts`: add `offset` and `limit` to `EVERY_FIELD_ARGS.read_artboard`. The tool description says what Data / contracts → Tool text says. *Done when:* contract tests through the real server over `InMemoryTransport` (rule 09) in `artboardTools.contract.test.ts`: a `3 * MAX_READ_UNITS + 17`-unit artboard with an emoji on a cut is read in slices that join exactly to the file's text; the same artboard read without `limit` returns a body with no `html` key and `tooLarge: true`; an `update_artboard` between two slices makes the second slice's `hash` differ from the first's; a slice read with `pageId` of a page that is not open returns that page's bytes and `page`, and writes no `.ensure-panel` (13c contract); `limit: 0`, `limit` over the cap, a negative or non-integer `offset`, and `offset` (including `0`) without `limit` are each `INVALID_ARGS` naming the field; an unknown `artboardId` with `offset` and no `limit` reports not-found (the offset rule runs after the read); a stored meta hash in upper case reads back lowercase; `toolSchemas.contract.test.ts` passes. Narrow check: those two test files.
- [x] **Step 4 - `list_artboards` reports `size` and `hash`** - `ListedArtboard` gains `size` and `hash` (`listedFromScan` in `canvasView.ts`: `html.length` and `hashHtml(html)`; `listArtboards` scans with `tolerateHtmlDiskError: false`, so every listed artboard has its HTML). Use `hashHtml` directly; do not reuse or extend `scannedHashes` (it returns `undefined` for unreadable entries). `ListedArtboard` stays unexported; tests use `Awaited<ReturnType<typeof listArtboards>>`. The description says so. *Done when:* tests: every listed artboard carries `size` and `hash`; for readable artboards each equals `read_artboard`'s `size` and `hash` for the same id, including with a stored meta hash in upper case; for an artboard with unreadable or id-mismatched meta (still no `generation`) `size` equals its HTML length and `hash` equals `hashHtml` of its HTML; existing `list_artboards` and `place_frame` tests still pass.
- [x] **Step 5 - Skill, guards and docs** - Edit `skills/vibeboard/SKILL.md` as Data / contracts → Skill text says. `agentSkill.test.ts` gains a test that the skill states `MAX_READ_UNITS.toLocaleString('en-US')` (the frame-limits test reads `layout.ts` the same way) and that the `read_artboard` Tools bullet lists `offset` and `limit`. Same step: `AGENTS.md` "Agent skill" paragraph names the read cap among the guarded limits; `.claude/rules/02-mcp-webview.md` MCP tools bullet "`read_artboard` defaults to the active artboard" adds "takes `offset` / `limit` (a slice; over `MAX_READ_UNITS` without `limit`: no `html`, `tooLarge`)"; `.claude/rules/05-single-job.md` Disk catalog names `readSlice.ts` → `pageArtboardRead`, the one slice rule; `docs/limits.md` gains a read line (cap, fail closed, units are UTF-16); `README.md` tools table row for `read_artboard` mentions slices. *Done when:* every `agentSkill.test.ts` guard passes; the Essentials end (the test's `indexOf('The sections below give every tool')` over the instructions) is at most 3,160 units (3,040 measured at `/feature`), recorded in Notes; `pnpm verify` green (the one full run after all steps).

## Files / areas

- `src/disk/layout.ts` (`MAX_READ_UNITS`), new `src/disk/readSlice.ts` + `readSlice.test.ts`.
- `src/mcp/artboardTools.ts` (`readArtboardInputSchema`, `read_artboard` and `list_artboards` handlers and descriptions).
- `src/disk/canvasView.ts` (`ListedArtboard`, `listedFromScan`).
- Tests: `src/mcp/artboardTools.contract.test.ts`, `src/mcp/toolSchemas.contract.test.ts` (`EVERY_FIELD_ARGS.read_artboard`), `src/mcp/artboardTools.test.ts` and/or `src/disk/artboardFs.test.ts` (list), `src/mcp/agentSkill.test.ts`.
- `skills/vibeboard/SKILL.md`, `AGENTS.md`, `.claude/rules/02-mcp-webview.md`, `.claude/rules/05-single-job.md`, `docs/limits.md`, `README.md`.
- Unchanged: `src/mcp/mcpToolResult.ts` (`NEWER_SERVER_ARGS` already holds `offset` and `limit`, 13c), `src/disk/errors.ts` (no new code, copy unchanged), `readArtboard` / `readArtboardWithStoredMeta` (comments and the host keep calling them whole).

## Data / contracts

**Units.** `size`, `offset`, `limit` and `nextOffset` count UTF-16 code units of the HTML as read (`readUtf8IfExists`, utf8 decode), i.e. JavaScript string indexes. `size` is `html.length`. The skill and the descriptions say "UTF-16 units".

**`MAX_READ_UNITS`.** One constant in `layout.ts`. Value = `floor((C − 2,048) / 2 / 1,024) * 1,024`, floored at 4,096, where `C` is the lowest Claude Code tool-result cap measured in Step 1 over the `html` and `dense` probe kinds (UTF-16 units of the `html` string; a file-reference spill counts as cut at its threshold). The `dense` kind (base64 + CJK) is the token-density margin: a client that caps by tokens is measured at worst density, separately from escaping. The 2,048 covers the other result fields and `page`; the `/ 2` covers `JSON.stringify` doubling `"`, `\` and newlines. `ponytail:` ceilings, named in the JSDoc: (1) a C0 control character other than tab, newline or CR escapes to 6 units; HTML seldom holds one; upgrade path: cap the escaped length; (2) artboard `title` and `viewport` have no length cap, so a frame with a title of thousands of units eats into the 2,048 margin; upgrade path: subtract the escaped length of the non-`html` fields from the effective `limit`. Frozen at `22_528` by Step 1 (2026-12-07; the provisional build value was `16_384`). If Cursor's cap measured at Bombic's F5 (Testing → Live check) is lower than `C`, the constant is recomputed with Cursor's cap before `/complete` and the Testing table records it.

**Args** (`readArtboardInputSchema`, `z.strictObject`, authored messages, rule 02):

- `offset`: optional integer `>= 0`. Message `offset must be an integer >= 0. Fix args and retry.`
- `limit`: optional integer `1..MAX_READ_UNITS`. Message `limit must be an integer from 1 to <MAX>. Fix args and retry.`
- `<MAX>` in every message, description and skill line is `MAX_READ_UNITS.toLocaleString('en-US')` (e.g. `22,528`).
- `artboardId`, `pageId`, `rootPath` unchanged (`pageIdArg`, 13c: a slice of a page that is not open never moves the panel).
- Rules after the read (in `pageArtboardRead`, `InvalidArgsError`, Agent copy with no HTML in it). They run after `readArtboard`, so an unknown `artboardId` reports not-found first:
  - `offset !== undefined && limit === undefined` (including `offset: 0`): `read_artboard takes offset only with limit. Add limit (at most <MAX>) and retry.`
  - `offset > size`: `offset <offset> is past the end of artboard "<id>" (size <size>). If you were paging, the artboard may have changed: read again from offset 0.`
  - `offset` lands on the low half of a surrogate pair (`offset > 0`, unit at `offset - 1` is a high surrogate and unit at `offset` a low one): `offset <offset> splits a character in artboard "<id>". If you were paging, the artboard may have changed: read again from offset 0.`
- `limit` larger than `size - offset` is allowed (the slice is the rest).

**Result** (success, JSON text as every tool; `runOnPage` adds `page`). Always: `artboardId`, `title`, `generation`, `hash`, `viewport`, `updatedAt`, `active` (as today) and `size`. `hash` is `normalizeHash` of the effective meta hash (done inside `pageArtboardRead`), which equals `hashHtml(html)`.

- With `html` (a `limit` was sent, or `size <= MAX_READ_UNITS`): `html` (the slice), `offset` (echo, `0` when omitted), `nextOffset` (number, or `null` when the slice reaches the end). No `limit` and `size <= MAX`: the whole document, `nextOffset: null` (today's read plus three fields).
- Without `html` (no `limit` and `size > MAX_READ_UNITS`, D10): `tooLarge: true` and `next`: `Artboard "<id>" is <size> UTF-16 units, over the read cap of <MAX>. Read it in slices: read_artboard with the same artboardId and pageId, offset 0 and limit (at most <MAX>), then each nextOffset until it is null. If hash changes between slices, start again from offset 0.` No `html`, `offset` or `nextOffset` key. It is a success, not `isError`: D10 asks for size, generation and hash back, and the error body has no slot for them; the missing `html` key is what fails closed (the agent has nothing it could send to `update_artboard`).

**Slice rule** (`pageArtboardRead`, with `limit` sent): `end = min(offset + limit, size)`. If `end < size`: when a `\n` sits in `[offset + ceil(limit / 2), end)`, `end` = one past the last such `\n`; else if the unit at `end - 1` is a high surrogate, `end -= 1`, and if that makes the slice empty (only `limit: 1`), `end = offset + 2`. `html = text.slice(offset, end)`, `nextOffset = end < size ? end : null`. A newline is never half of a pair, so the newline cut never splits one. Every slice from a valid offset with `offset < size` is non-empty, so a loop along `nextOffset` always ends.

**`list_artboards`.** Each `artboards[]` entry: `artboardId`, `title`, `active`, `generation?` (as today), plus `size` (`html.length`) and `hash` (`hashHtml(html)`, lowercase). An artboard whose meta is unreadable still lists `size` and `hash` (its HTML was read). `frames` unchanged.

**Change detection.** A change between slices shows as a different `hash` (the whole document's) on the next slice. The skill says to compare `hash`, not `generation` (generation can repeat across two different hand edits: reference plan, Repo facts "Writes and reads").

**Tool text.** `read_artboard` description: `Vibeboard design canvas: read a design frame's HTML and meta. artboardId optional (defaults to active). size is the HTML length in UTF-16 units. With limit (at most <MAX>), returns the slice from offset (default 0) and nextOffset (null at the end); a slice never splits a surrogate pair. offset needs limit. Without limit, a frame over <MAX> units returns no html, only tooLarge, size, generation, hash and the next step. Pass the same artboardId and pageId on every slice and compare hash between slices to catch a change. Does not bump generation.` plus the shipped settle sentence. `list_artboards` description adds `Each artboard carries size (UTF-16 units) and hash, as read_artboard returns them.`

**Skill text** (`skills/vibeboard/SKILL.md`):

- Essentials edit line: `Edit: read_artboard, change only what was asked, then update_artboard({ artboardId, html, baseHash }). A big frame reads in slices: pass limit, follow nextOffset; restart if hash changes.` (then the shipped `conflict` / `WORKSPACE_BUSY` sentences). Code spans as the skill writes them. Essentials end at most 3,160 units.
- Tools: `list_artboards({ pageId })` bullet adds `size` and `hash` per artboard. `read_artboard({ artboardId, offset, limit, pageId })` bullet: returns `html`, `size`, `offset`, `nextOffset`, `generation` and `hash`; `limit` at most `<MAX>`; over `<MAX>` without `limit` there is no `html`, only `tooLarge` and `next`; `offset` needs `limit`; pass the same `artboardId` and `pageId` on every slice.
- Edit an artboard workflow, exact rewrite of steps 1 and 3 (step 2 unchanged):
  - Step 1: `read_artboard({ artboardId })` (skip the read when you just wrote this artboard and still have the hash or generation that set_artboard or update_artboard returned). If its size (from list_artboards or the read) is over <MAX>, read slices: read_artboard({ artboardId, offset, limit, pageId }) from offset 0 along nextOffset until it is null, check every slice's hash equals the first, and join them. Never send a slice as html: update_artboard replaces the whole document. (code spans as the skill writes them; the skip clause keeps whatever `set_artboard` / `update_artboard` actually return.)
  - Step 3: `update_artboard({ artboardId, html, baseHash })` with the `hash` from step 1, or `baseGeneration` when you only have a `generation`. If you cannot send the complete document in one call, tell the user and stop; never send a shortened document.
- Errors: `INVALID_ARGS` line unchanged (the authored message names the fix).

## Testing

- Narrow check per step (named in the step); `pnpm verify` once after all steps (Vitest, lint, knip, agent rules, architecture gate). Observed at `/feature` on this checkout (after `pnpm install`): green, exit 0; Vitest 102 files passed, 1 skipped; 1,258 tests passed, 42 skipped.
- Vitest: `readSlice.test.ts` (pure, Step 2); contract tests through the real server over `InMemoryTransport`, never hand-built JSON-RPC (rule 09); `agentSkill.test.ts` guards. Test data is built in the test relative to `MAX_READ_UNITS` (no fixtures).
- Mutation probes (at most three, on the core rule): drop the surrogate back-off (Step 2 (b) fails); emit `html` on the oversized path (Step 2 (f) and Step 3 fail); hash the stored meta without `normalizeHash` (Step 2 (i) fails).
- No browser or gallery run: no chrome, panel or webview change.
- Live check at `/check` (read-only; recorded here; implementing agent with Claude Code, Cursor by Bombic at the batched F5): the built `dist/mcp.js` of this branch added per run as in 13a's Live check, in a temp folder holding one artboard of `3 * MAX_READ_UNITS` units (with a known footer text and a known count of `<section>` elements) and a small one. Prompts, 3 fresh sessions: "quote the footer text of <id>" and "how many `<section>` elements does <id> have?". Pass: the agent reads with `limit` (or the oversized whole read shows `tooLarge` and the agent switches to slices), never reports truncated HTML, and answers both correctly. The edit round-trip on a big frame is 13e's live check. At the same F5 Bombic measures Cursor's tool-result cap with the Step 1 probe; a lower value recomputes the constant before `/complete`. Agents restarted after every build (F-135).

### Measured tool-result caps (Step 1 fills this)

| Agent / kind | Version | Date | Cap (UTF-16 units of `html`) | How it cuts | Flags | Run by |
| ------------ | ------- | ---- | ---------------------------- | ----------- | ----- | ------ |
| Claude Code / `html` | 2.1.337 (claude-opus-5-5, default) | 2026-12-07 | at least 47,815 (lower bound: the client's always-inline floor of 50,000 result characters; its token-counted cap above that was not reached by a valid run) | both 200,000-unit runs: file reference ("result (208,963 characters across 1 line) exceeds maximum allowed tokens. Output has been saved to …"); no token visible inline, the agent quoted none | `claude -p <prompt> --mcp-config <probe.json> --strict-mcp-config --setting-sources project,local --allowedTools mcp__probe__probe_read --output-format stream-json --verbose`, empty temp folder, real login | implementing agent |
| Claude Code / `dense` | 2.1.337 (claude-opus-5-5, default) | 2026-12-07 | 49,892 (the spill threshold: 50,000 characters of result text = `{"html":"…"}` around 49,892 units; dense text over it exceeds 25,000 tokens) | both 200,000-unit runs: file reference (200,392 characters); no token inline | same | implementing agent |
| Codex | - | - | not installed in the build environment, not measured | - | - | - |
| Gemini CLI | - | - | not installed in the build environment, not measured | - | - | - |
| Copilot CLI | - | - | not installed in the build environment, not measured | - | - | - |
| Cursor (Agent chat) | - | - | pending (batched F5, Bombic) | - | - | Bombic |

`MAX_READ_UNITS` = floor((47,815 − 2,048) / 2 / 1,024) × 1,024 = floor(22.35) × 1,024 = **22,528** (C = 47,815, the `html` row, the lowest cap over both kinds; above the 4,096 floor). Check: a 22,528-unit slice that escapes every unit is 45,056 characters, plus at most 2,048 for the other fields, so 47,104 ≤ 50,000: always inline, whatever its token density.

How Claude Code 2.1.337 cuts (read from the installed client, since every 200,000 run spilled and gave no inline token): an MCP result whose text is at most `0.5 × L × 4` = 50,000 characters always stays inline; over `4 × L × 4` = 400,000 it always goes to a file reference; between, the API token count decides against `L`. `L` = `MAX_MCP_OUTPUT_TOKENS`, else the remote flag `tengu_velvet_ibis.mcp_tool` (cached as `{}` on this machine), else 25,000 tokens. A file reference is never an inline read (spec: the spill threshold is the cap). Deviation: the spec expected a truncation the agent could quote; the spill made every 200,000 run a "file reference" run with no token, so the threshold comes from the client's code, not a quoted token. Three runs at the threshold (dense 49,800 and 50,200, html 49,800) to confirm it live were not run: the session's permission check refused them as over the spec's run budget. Bombic accepted 22,528 without those runs (2026-12-07, chat).

## Notes for the AI

- Read rules 00, 03, 02, 05, 06 and 09 before coding. Keep slicing out of `readArtboard`: comments (`readArtboardWithStoredMeta`) and the host read whole documents and must not change.
- `NEWER_SERVER_ARGS` already lists `offset` and `limit` (13c), so an old server refusing them already names the restart; do not touch it.
- `list_artboards` now hashes every artboard's HTML (one SHA-256 per frame per call; the panel's `readCanvasView` already does the same). `placeFrame` (`artboardFs.ts`) also calls `listArtboards` to check the id exists, so every `place_frame` and panel drag commit pays the same hashing; SHA-256 over a page of frames is well under a millisecond per 100 KB, so no change, and no `ponytail:` unless a test shows it matters.
- A file that is not valid UTF-8 decodes with U+FFFD, so its slices join to the decoded text, not the raw bytes; same as today's whole read. Not fixed here.
- Essentials budget: 3,040 units at `/feature` against the 3,520 guard (`ESSENTIALS_MAX_UNITS`); 13d may add at most 120, leaving about 360 for 13e and 13f. Record the measured end here at Step 5. Measured at Step 5 (2026-12-07): **3,125** units (`node` over the transformed skill as `readAgentInstructions` does; 3,040 before, +85).
- At `/complete`: update the Notion 0.5.2 release page (rule 00) with the `MAX_READ_UNITS` value and the measured caps, the success-not-error shape of the oversized read, and the `offset`-needs-`limit` rule; update `blueprint/context/system-map.md`'s "Last verified" line (no flow or watched section changes: tool names and messages are unchanged). This spec corrected one stale map line at `/feature`: "Agent page tools (10c)" said 11 tools run through `runOnPage`; the code has 12 (13l added `delete_artboard`).
- Error copy is Agent copy: it names the artboard id and numbers only, never HTML (rule 06).
- Decision 2026-12-07 (Bombic, `/feature-review-fix`): measure Claude Code live on his quota, html and dense probes, lower result; other CLIs unmeasured; Cursor at F5 can only lower the value.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":27735,"specSha256":"69319fcecfe464ed05585baad6befb450428a6a45c7c78e331ba8bde1054dbcb","branch":"refs/heads/feature/paged-reads","head":"00a1437deb8e7da4c9859e427c8d9177a0c6b69b","baseRef":"refs/heads/main","baseCommit":"01d336ac6bf930856eeca793dc6bc987f0dc9d98","sourceTree":"3149f45ebc9cfa5908481cd8110f00594912adec","landing":"local-merge","absentOptional":[]} -->

## Findings

### 13d/F-388 [P2] closed - MAX_READ_UNITS is not derived by the spec's own rule (C must be the lower kind)

**File:** src/disk/layout.ts:140-150; blueprint/context/current-feature.md (Testing, cap table and computation line); docs/limits.md
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The spec says `C` is the lowest cap over both probe kinds. The `html` row is 47,815 units (the html probe's escaping means 50,000 result characters hold fewer `html` units) and the `dense` row is 49,892, yet the computation picks 49,892 and calls it "the lower". By the rule, `MAX_READ_UNITS` = floor((47,815 − 2,048) / 2 / 1,024) × 1,024 = 22,528, not 23,552. 23,552 is still inline-safe by the escape check, but the recorded derivation is wrong and the value disagrees with the approved rule.
**Suggested fix:** Use C = 47,815, set `MAX_READ_UNITS = 22_528`, and fix the JSDoc, the computation line and every doc stating the number.
**Resolution:** Fixed: C = 47,815 (the `html` row), `MAX_READ_UNITS = 22_528` with its JSDoc; the spec's computation line, check and Bombic line name 22,528; `SKILL.md` (both lines) and `docs/limits.md` updated. Tests derive from the constant. Re-reviewed 2026-12-07 (fresh Sonnet reviewer): closed.

### 13d/F-389 [P3] closed - docs/limits.md states the read cap with no guard

**File:** docs/limits.md:34; src/mcp/agentSkill.test.ts
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The number is hard-coded; when the Cursor measurement lowers the constant, the doc goes stale silently.
**Suggested fix:** Assert `MAX_READ_UNITS.toLocaleString('en-US')` in `docs/limits.md` in the same test as the skill.
**Resolution:** Fixed: `agentSkill.test.ts` read-cap test also asserts the `docs/limits.md` Reads line states only `MAX_READ_TEXT`. Re-reviewed 2026-12-07 (fresh Sonnet reviewer): closed.

### 13d/F-390 [P3] closed - Skill read-cap guard checks only one of its two mentions

**File:** src/mcp/agentSkill.test.ts (read cap test); skills/vibeboard/SKILL.md:45, 108
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The skill states the cap in the `read_artboard` bullet and in Edit step 1; a stale copy in one still passes.
**Suggested fix:** Assert the value on both lines (or that every number next to "at most" in those lines equals it).
**Resolution:** Fixed: the guard checks every grouped number on the `read_artboard` bullet and on Edit step 1 equals the cap (probe: a stale 23,552 on step 1 fails). Re-reviewed 2026-12-07 (fresh Sonnet reviewer): closed.

### 13d/F-391 [P3] closed - readSlice tests match the authored INVALID_ARGS messages only by prefix

**File:** src/disk/readSlice.test.ts
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The spec's done-when (g) asks for the authored message; the "past the end" and "splits a character" messages (with the restart hint) are never asserted in full anywhere.
**Suggested fix:** Assert the full strings.
**Resolution:** Fixed: the four INVALID_ARGS cases assert the full authored message (with the cap and the restart hint) via `toThrow(new InvalidArgsError(message))`. Re-reviewed 2026-12-07 (fresh Sonnet reviewer): closed.

### 13d/F-392 [P3] closed - list_artboards size/hash untested for a corrupt meta

**File:** src/mcp/artboardTools.contract.test.ts (list test)
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** Step 4's done-when names unreadable or id-mismatched meta; only the id-mismatched case is covered.
**Suggested fix:** Add one artboard with corrupt-JSON meta and assert its `size` and `hash`.
**Resolution:** Fixed: the list contract test adds a corrupt-JSON meta artboard; its `size`, `hash` and `generation` (1, defaults) equal `read_artboard`'s. Re-reviewed 2026-12-07 (fresh Sonnet reviewer): closed.

### 13d/F-393 [P3] closed - The cap's display text is computed twice

**File:** src/disk/readSlice.ts:18; src/mcp/artboardTools.ts (~107)
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** `MAX_READ_UNITS.toLocaleString('en-US')` lives as `MAX_TEXT` and `MAX_READ_TEXT`, a twin against rule 05.
**Suggested fix:** Export one from `readSlice.ts` and import it in `artboardTools.ts`.
**Resolution:** Fixed: `readSlice.ts` exports the one `MAX_READ_TEXT`; `artboardTools.ts` and `agentSkill.test.ts` import it; rule 05 catalog names it. Re-reviewed 2026-12-07 (fresh Sonnet reviewer): closed.

### 13d/F-394 [P3] invalid - Spec status "verified" runs ahead of the work

**File:** blueprint/context/current-feature.md (Status line)
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The reviewer read "verified" as covering the live check and Bombic's confirmation of the cap.
**Suggested fix:** Keep the status in progress.
**Resolution:** Invalid: `/implement` sets `verified` once every step passes and `pnpm verify` is green (the implementer's run exited 0: 103 files, 1,278 tests). The live check belongs to `/check`, and the cap confirmation is recorded as an open decision for Bombic under the Testing table. The status does not claim either.

### 13d/F-395 [P3] closed - Test (a) never reaches the surrogate back-off at limit 1,000 or MAX_READ_UNITS

**File:** src/disk/readSlice.test.ts:33-48, 63-79
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `documentFor` puts a newline every 7-20 units, so the newline cut always wins at large limits (replayed: limit 1,000 has 0 back-offs, limit 23,552 has 0). The comment claims an emoji at every `k * limit - 1`, which holds only for the first window. Covered elsewhere by (c) and the contract test, hence P3.
**Suggested fix:** Keep the back half of every window newline-free for the large limits so the back-off runs, and assert it ran.
**Resolution:** Fixed: limits 3, 1,000 and `MAX_READ_UNITS` use `backOffDocument` (newlines only in each window's front half, a pair across every window end) and assert every slice but the last backed off; limits 1 and 2 keep the aligned document with exact counts (0, 1). Probe: disabling the back-off fails all five. Re-reviewed 2026-12-07 (fresh Sonnet reviewer): closed.

### 13d/F-396 [P3] closed - list_artboards and placeFrame hash every frame twice

**File:** src/disk/canvasView.ts:102
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `scanArtboardFiles` already computes `hashHtml(html)` via `effectiveArtboardMeta`; `listedFromScan` hashes the same text again on every `list_artboards`, `place_frame` and drag commit (about 1.1 ms per 1.5 MB frame).
**Suggested fix:** Reuse the hash the scan already computed, if it is the `hashHtml` of the same text; otherwise leave it.
**Resolution:** Left as is: the scan never carries a hash. Unreadable or id-mismatched meta (`pushUnreadableMeta`) and unreadable HTML skip `effectiveArtboardMeta`, and when the stored hash matches it returns the stored meta as written (an upper-case hash stays upper case), so there is no `hashHtml` of the same text to reuse for every entry. Re-reviewed 2026-12-07 (fresh Sonnet reviewer): closed.

### 13d/F-397 [P3] closed - Stale provisional cap 16,384 left in the spec and overview

**File:** blueprint/context/current-feature.md:78, 84; blueprint/context/current-feature-overview.md:73
**Found:** 2026-12-07 by /audit re-review (scope: current; lens: all) (found by: re-review)
**Why it matters:** The cap is frozen at 22,528, but the spec's example and the overview still read as provisional 16,384.
**Suggested fix:** Name 22,528 and how it was measured.
**Resolution:** Fixed as suggested. P3, no re-review.
