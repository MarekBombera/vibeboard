# Feature: Patch edits

**From build-plan:** feature 13e
**Build attempt:** 1
**Branch:** feature/patch-edits
**Status:** verified

## Goal

A small change to an artboard of any size is one small call (LT-13 #1, LT-15 #1). A new MCP tool `edit_artboard({ artboardId, baseHash, edits: [{ find, replace }], pageId })` applies exact find-and-replace edits in order, all or nothing, spliced by offset, through the one compare-and-write the panel's Edit mode already uses (`artboardEditFs.ts` → `updateArtboard({ baseHash })`). The result carries the new `generation` and `hash`, never the document. The skill's edit workflow and the copied comment prompts lead with it.

Source: build-plan line 13e; `blueprint/reference/0.5.2-quality-of-life-plan.md` § 13e, D20, Essentials budget, Order (13d before 13e, 13f after 13e) and Review (13e gets the dual audit). 13d (paged reads) is on `main` (`256121b`): an agent can read the exact text of a large frame in slices before it patches.

## In scope

- MCP tool `edit_artboard` (the 17th tool) in `artboardTools.ts`, with `pageId` and `rootPath`, through `runOnPage` (`createIfFresh: false`).
- A pure splice rule `applyFindReplaceEdits` (new `src/disk/patchEdits.ts`) and its Vitest.
- One compare-and-write shell in `artboardEditFs.ts`, shared by the panel's `editArtboard` and the new `patchArtboard`; the panel's posted-HTML cap moves into the panel's own rewrite, so it does not apply to `edit_artboard` (as it does not to `update_artboard`).
- Two new Agent-visible error codes, `FIND_NOT_FOUND` and `FIND_AMBIGUOUS` (`errors.ts`, the skill).
- `ConflictError`'s Agent copy becomes tool-neutral (it named `update_artboard` and `baseGeneration` only).
- Copied comment prompts (Copy prompt, Copy all open prompts) switch from `update_artboard` to `edit_artboard` and gain D20's opening line (approved).
- `get_comment` / `resolve_comment` descriptions name `edit_artboard`.
- Skill, guards and docs in the same change (AGENTS.md "Agent skill" rule): Essentials edit line, Tools bullet, Edit and Act-on-comments workflows, Errors, old-server note; a guard for the edit-count cap; README tool count, badge and table.

## Out of scope

- Any change to `update_artboard`, `set_artboard`, `read_artboard`, `list_artboards`. `update_artboard` stays the way to replace a whole document (and to fill the blank starter `artboard`).
- `baseGeneration` on `edit_artboard` (decision A below).
- Regex, fuzzy, whitespace- or line-ending-insensitive matching, line-number edits, `replaceAll`.
- The frame `label` in the result (decision E).
- `toMcpToolError` (`mcpToolResult.ts`): the new errors' `index` and `offsets` live in the message only.
- Panel, chrome, webview messages, CSP, the watcher, the frame reload path. The plan's "no white flash between reloads, inner scroll kept" is observed at the live check only; a failure there is logged as a finding against the shared reload path (it is the same for `update_artboard`), not fixed here.
- Frame placement, layout rules and targeting (13f); file-path writes (`htmlPath`, 0.6); 0.5.3 item 14's cost analysis (the old main's `aacbc63` plan; Bombic chose 13e on the current main, 2026-12-07).

## Build loop

`workflow.stepReview` = `feature`: build every step, run the narrow check per step and `pnpm verify` once after all steps, then present the whole feature for review once. `workflow.checkpointCommits` = `disabled`: no step commits; `/complete` makes the one feature commit. Dual audit at `/audit current` (MCP, disk and lock item, per the reference plan's Review line).

## Build steps

- [x] **Step 1 - The splice rule (pure)** - New `src/disk/patchEdits.ts`, node-free, exporting `applyFindReplaceEdits(html, edits)` → `{ ok: true, html } | { ok: false, refusal: 'not-found', index } | { ok: false, refusal: 'ambiguous', index, offsets: [first, second] }` (Data / contracts → Splice rule). No I/O, no zod, no parse5, no errors thrown. New `src/disk/patchEdits.test.ts`:
  - (a) one edit replaces exactly the matched range; the rest of the document is byte-identical;
  - (b) edits apply in order, each against the result of the ones before it (edit 1 may match text edit 0 inserted, and text edit 0 removed is gone for edit 1);
  - (c) a `find` with no match → `not-found` with its index; a later valid edit does not run;
  - (d) two occurrences → `ambiguous` with both offsets; overlapping occurrences count (`find: 'aa'` in `'aaa'` → `ambiguous`, offsets `[0, 1]`); an ambiguous edit at index 1 reports offsets in the document after edit 0 (edit 0 changes the length before them, and the expected offsets are written as literals);
  - (e) `replace` values `'$&'`, `'$1'`, `"$$"`, `"$'"` and `` '$`' `` land literally;
  - (f) `replace: ''` deletes the match; `find === replace` returns the same string;
  - (g) a document and edits with emoji (surrogate pairs) next to the match: the output joins exactly as written;
  - (h) a `find` with `\n` does not match the same text written with `\r\n` (`not-found`): line endings count.
  Mutation probe: replace the splice with `String.prototype.replace` → (e) fails. Narrow check: `pnpm exec vp test src/disk/patchEdits.test.ts`.
  *Done when:* (a)-(h) pass and the probe fails them.
- [x] **Step 2 - One compare-and-write shell, and `patchArtboard`** - In `src/disk/artboardEditFs.ts`, a private `rewriteArtboard` (Data / contracts → Compare-and-write) holds today's `editArtboard` body: id parse, hash format, `assertLayoutDirsOwned`, `requireArtboardHtml`, `requireExactHtmlFileName`, hash compare, the rewrite call, the same-bytes no-write, `updateArtboard({ baseHash })`. `editArtboard`'s rewrite = the `MAX_POSTED_ARTBOARD_HTML_CHARS` input check, `editArtboardHtml` with `cachedArtboardDocument`, the output check (each `EditRefusedError`); it maps the shell result to `EditArtboardResult`, whose type and every `panelEdit.ts` caller stay unchanged. The input cap check therefore now runs after the hash compare. New exported `patchArtboard({ page, artboardId, baseHash, edits })` → `PatchArtboardResult` (Data / contracts → Result); its rewrite calls `applyFindReplaceEdits` and throws `FindNotFoundError` / `FindAmbiguousError` (new in `errors.ts`, Data / contracts → Errors). `patchArtboard` uses no parse5 path (`cachedArtboardDocument`, `editArtboardHtml`). `ConflictError`'s message becomes the tool-neutral copy; update any test that pins the old string. Tests in `src/disk/artboardEditFs.test.ts`:
  - stale `baseHash` → `ConflictError`; HTML and meta bytes unchanged;
  - stale `baseHash` and a `find` absent from the current file → `ConflictError`, not `FindNotFoundError` (the hash compare runs first);
  - `FIND_AMBIGUOUS`, and `FIND_NOT_FOUND` on the second of two edits → HTML and meta bytes unchanged, no meta file created;
  - same bytes (`find === replace`) → no write: file mtime and stored meta unchanged, `changed: false`, generation as before;
  - a change → generation + 1, `changed: true`, `hash === hashHtml(file on disk)`;
  - an artboard over `MAX_POSTED_ARTBOARD_HTML_CHARS` patches (no `too-large`);
  - the existing `editArtboard` tests pass; the one allowed change is order: a stale `baseHash` on an over-cap artboard now reports `conflict` before `too-large`. If a test pins the old order, update it and say so in the review.
  Narrow check: `pnpm exec vp test src/disk/artboardEditFs.test.ts src/host/panelEdit.test.ts`.
  *Done when:* those tests pass and `artboardEditFs.ts` holds exactly one hash compare and one `updateArtboard` call, both in `rewriteArtboard` (grep).
- [x] **Step 3 - The MCP tool** - `EDIT_ARTBOARD_TOOL = 'edit_artboard'` in `toolNames.ts`; `MAX_PATCH_EDITS` in `layout.ts`. In `artboardTools.ts`: `editArtboardInputSchema` (Data / contracts → Args), its entry `[EDIT_ARTBOARD_TOOL]: editArtboardInputSchema` in the exported `artboardToolInputSchemas` map (the skill guards read it), and `registerTool` (description in Data / contracts → Tool text; annotations `{ destructiveHint: true, openWorldHint: false }`, as `update_artboard`); the operation calls `patchArtboard`. `toolSchemas.contract.test.ts`: `EVERY_FIELD_ARGS.edit_artboard` and its `REQUIRED` entry; assert that `edit_artboard`'s advertised `find` and `replace` carry no `pattern`. `commentTools.contract.test.ts`: `TOOL_NAMES` gains `edit_artboard` and the test title becomes "10 artboard, 3 comment, 3 page and 1 guide". Contract tests in `artboardTools.contract.test.ts` through the real server over `InMemoryTransport` (rule 09):
  - a 150,000-unit artboard (built in the test) with one CSS value changed by one call: the file equals the original with that one value spliced; result `generation` = before + 1, `hash` = `hashHtml` of the file, `changed: true`; no `html` key in the result; `page` present;
  - a stale `baseHash` → `isError`, `conflict`; an ambiguous `find` → `FIND_AMBIGUOUS` with `artboardId` in the body, file unchanged; a `replace` of `$&` lands literally;
  - `INVALID_ARGS` with the authored message (Data / contracts → Args) for: missing `edits`, `edits: []`, `MAX_PATCH_EDITS + 1` edits, `edits: ['x']`, `edits: [null]`, `find: ''`, a `find` or `replace` over `MAX_READ_UNITS`, a lone surrogate in `find` or `replace`, a malformed `baseHash`; an unknown key inside an edit (`replaceAll`) → `edit_artboard does not take replaceAll. Fix args and retry.`;
  - `pageId` of a page that is not open: the edit lands there, `project.json`'s `openPageId` unchanged and no `.ensure-panel` written.
  Narrow check: `pnpm exec vp test src/mcp/artboardTools.contract.test.ts src/mcp/toolSchemas.contract.test.ts src/mcp/commentTools.contract.test.ts`.
  *Done when:* those pass; `tools/list` holds 17 tools.
- [x] **Step 4 - Comment prompts and comment tool text** - `commentPrompt.ts`: both prompts per Data / contracts → Prompts. `commentPrompt.test.ts` pins the new text word for word; every line index it reads shifts by one (`[2]` → `[3]`, `[3]` → `[4]`, `[4]` → `[5]`) and the single prompt has 8 lines, not 7. `src/host/panelComments.test.ts` (the `clipboard.startsWith('Handle vibeboard comment …')` assertion, about line 397) checks the second line, or that the clipboard starts with the opener line followed by the `Handle vibeboard comment <id> only.` line. `commentTools.ts`: the `get_comment` and `resolve_comment` descriptions say `edit_artboard` where they say `update_artboard`. Narrow check: `pnpm exec vp test src/host/commentPrompt.test.ts src/host/panelComments.test.ts`.
  *Done when:* the prompt test pins the new lines, the forged-line test still passes, and the panel copy test passes.
- [x] **Step 5 - Skill, guards and docs** - `skills/vibeboard/SKILL.md` per Data / contracts → Skill text. `agentSkill.test.ts`, reusing the read-cap guard's way of reading `layout.ts`: the `edit_artboard` Tools bullet states `MAX_PATCH_EDITS` and lists `artboardId`, `baseHash`, `edits` and `pageId`, and `docs/limits.md`'s Edits line states it too. The existing guards (every registered tool named, every error code named, the tool-bullet count from `artboardToolInputSchemas`, Essentials end within `ESSENTIALS_MAX_UNITS`) cover the rest. `AGENTS.md` "Agent skill" paragraph names the edit cap among the guarded limits. `.claude/rules/02-mcp-webview.md`: an `edit_artboard` bullet (exact, once, in order, all or nothing, `baseHash` only, no posted-HTML cap) and `patchArtboard` in the non-re-entrant list. `.claude/rules/05-single-job.md`: `patchEdits.ts` → `applyFindReplaceEdits`, the one splice rule; `artboardEditFs.ts` → `editArtboard`, `patchArtboard`, one compare-and-write shell `rewriteArtboard`. `docs/limits.md`: a new **Edits** line (at most 50 edits, `find` 1 and `replace` 0 up to 22,528 UTF-16 units each, exact match, line endings count) and the Lock line names `edit_artboard`. `README.md`: the badge (line 14, `MCP-17%20tools`, alt `17 MCP tools`), "16 tools" → "17 tools" (line 342), an `edit_artboard` tool table row, the comment-flow line (111) and the direct-edits line (403: "an `update_artboard` or `edit_artboard` can overwrite it"). `CHANGELOG.md` `[Unreleased]`: one line for `edit_artboard`.
  *Done when:* `pnpm exec vp test src/mcp/agentSkill.test.ts` passes, the measured Essentials end is recorded in Notes, and `pnpm verify` is green.

## Files / areas

- New: `src/disk/patchEdits.ts`, `src/disk/patchEdits.test.ts`.
- `src/disk/artboardEditFs.ts` (+ test), `src/disk/errors.ts`, `src/disk/layout.ts` (`MAX_PATCH_EDITS`).
- `src/mcp/toolNames.ts`, `src/mcp/artboardTools.ts` (schema, `artboardToolInputSchemas` entry, tool), `src/mcp/commentTools.ts`; tests `artboardTools.contract.test.ts`, `toolSchemas.contract.test.ts`, `commentTools.contract.test.ts`, `agentSkill.test.ts`.
- `src/host/commentPrompt.ts` (+ test), `src/host/panelComments.test.ts`. `src/host/panelEdit.ts` unchanged (same `editArtboard` signature and result).
- `skills/vibeboard/SKILL.md`, `AGENTS.md`, `.claude/rules/02-mcp-webview.md`, `.claude/rules/05-single-job.md`, `docs/limits.md`, `README.md`, `CHANGELOG.md`.
- Unchanged: `mcpToolResult.ts` (`toMcpToolError`; `NEWER_SERVER_ARGS`: `edit_artboard` is a new tool, not a new argument; an old server answers it as an unknown tool, see Skill text), `updateArtboard`, `readSlice.ts`, the webview.
- Done at `/implement` (the `frameMessages.test.ts` Tools-node guard fails Verify without it): the system-map Tools node, lock edge, both runtime counts and the edit sequence; `diagram.json`'s two lock/edit labels; render and recorded review. Still at `/complete`: Notion and the plan's "15 tools".
- Originally at `/complete` only (shipped flows; the Runtime map is watched, so `pnpm architecture:render` and `pnpm architecture:reviewed` after): `blueprint/context/system-map.md` Runtime map Tools node, the 10a "Entry points" chart ("the other 11 tools" → 12), the 10c "other 12" count (→ 13), the "Agent edit to live frame" sequence (an `edit_artboard` branch); `docs/architecture/diagram.json`'s "Edits and undo go through the same checked write as the Agent's update_artboard" (two Agent writers now) through the render; the reference plan's and build-plan's stale "15 tools" in 13e's done-when (→ 17).

## Data / contracts

**Args** (`editArtboardInputSchema`, `z.strictObject`, authored messages on every check, rule 02):

- `artboardId`: required string (`stringArg`), `Required string. Existing artboard id.`; id rules run in the shell (`parseArtboardId`).
- `baseHash`: required string, `isArtboardHash` refine, message `baseHash must be sha256: plus 64 hex characters. Fix args and retry.`, described `Required string. The hash from read_artboard, list_artboards, set_artboard, update_artboard or a previous edit_artboard.`
- `edits`: required array, `1..MAX_PATCH_EDITS` entries (`MAX_PATCH_EDITS = 50`, `layout.ts`). The array type, its min check and its max check all carry `edits must be an array of 1 to 50 { find, replace } objects. Fix args and retry.` Described `Required array of 1 to 50 { find, replace } objects, applied in order; all or nothing.`
- Each entry: `z.strictObject({ find, replace })` whose type error is `Each edits entry must be an object { find, replace }. Fix args and retry.` An unknown key inside an entry reaches the shipped unknown-key message without the `edits[i]` path (`edit_artboard does not take replaceAll. Fix args and retry.`); accepted as is.
  - `find`: string, `1..MAX_READ_UNITS` UTF-16 units, no lone surrogate, checked by `z.refine((value) => !/\p{Cs}/u.test(value))` (a refine advertises no `pattern`, and the regex runs on every Node the stdio server may meet, unlike `isWellFormed`). The type, length and refine checks all carry `edits[].find must be 1 to 22,528 UTF-16 units of exact text with no lone surrogate. Fix args and retry.` Described `Exact text that occurs once in the document as it stands after the edits before it.`
  - `replace`: string, `0..MAX_READ_UNITS` units, the same refine. Every check carries `edits[].replace must be at most 22,528 UTF-16 units with no lone surrogate. Fix args and retry.` Described `Literal replacement text; may be empty.`
  - `22,528` / `50` in every message and description come from the constants (`MAX_READ_TEXT`, `MAX_PATCH_EDITS`), never typed.
- `pageId` (`pageIdArg`), `rootPath` (`rootPathArg`).

**Splice rule** (`applyFindReplaceEdits`): `current = html`; for each edit at index `i`, in order: `first = current.indexOf(find)`; `-1` → `{ ok: false, refusal: 'not-found', index: i }`; `second = current.indexOf(find, first + 1)` (so overlapping occurrences count); `second !== -1` → `{ ok: false, refusal: 'ambiguous', index: i, offsets: [first, second] }` (offsets in `current`, the document after the edits before `i`); else `current = current.slice(0, first) + replace + current.slice(first + find.length)`. Return `{ ok: true, html: current }`. Never `String.prototype.replace` / `replaceAll` (they expand `$&`, `$1`). A well-formed `find` cannot match half a surrogate pair of a well-formed document, and the decoded disk HTML is well-formed, so the schema's lone-surrogate refusal is the only surrogate rule. No line-ending or whitespace normalization.

**Compare-and-write.** `rewriteArtboard({ page, artboardId, baseHash, rewrite })`, private to `artboardEditFs.ts`, where `rewrite: ({ html, artboardId }) => string` gets the read HTML and the resolved id and may throw a `VibeboardError`. Order: `parseArtboardId`, `baseHash` format (`InvalidArgsError`), `assertLayoutDirsOwned`, `requireArtboardHtml`, `requireExactHtmlFileName`, hash compare against `normalizeHash(baseHash)` (else `ConflictError`), `rewrite`, then same bytes → no write (generation from `effectiveArtboardMeta` over the stored meta), else `updateArtboard({ page, artboardId, html, baseHash })`, which re-checks the hash under `withWorkspaceLock`. Returns `{ artboardId, generation, hash, html, baseHtml, baseHash, changed }` (`html` the new disk HTML, `baseHtml` the read one, `baseHash` the normalized base). `editArtboard` maps it to `EditArtboardResult` (drops `changed`); `patchArtboard` to `PatchArtboardResult`. Every refusal (args, not found, conflict, `FIND_*`, `too-large`) throws before any write. A crash between `updateArtboard`'s HTML and meta writes stays the existing no-journal limit (`docs/limits.md` Failures). One call = at most one write = one watcher reload, however many edits. Never called inside `withWorkspaceLock` (the lock is not re-entrant). No posted-HTML cap on the patch path (decision B).

**Result** (`PatchArtboardResult`, success; `runOnPage` adds `page`): `{ artboardId, generation, hash, changed }`. `hash` is the lowercase `hashHtml` of the HTML now on disk; `changed: false` when the edits produced the same bytes (no write, generation as before). Never `html`.

**Errors** (new `VibeboardError` subclasses in `errors.ts`, Agent copy with no HTML and no `find` text in it; the index is 0-based like the array). Both take one object and expose `readonly artboardId` (so `toMcpToolError` puts `artboardId` in the body, as for `conflict`); `index` and `offsets` are fields on the error for tests and appear in the body only through the message.

- `new FindNotFoundError({ artboardId, index })`, code `FIND_NOT_FOUND`: `edit_artboard edits[<i>].find was not found in artboard "<id>" (each find is matched against the document after the edits before it). Nothing was written. Read the artboard again and copy the text exactly: whitespace and line endings (\r\n or \n) count.`
- `new FindAmbiguousError({ artboardId, index, offsets })`, code `FIND_AMBIGUOUS`: `edit_artboard edits[<i>].find occurs more than once in artboard "<id>" (at offsets <a> and <b> of the document after the edits before it). Nothing was written. Add surrounding text so it occurs exactly once.`
- `ConflictError` (all callers): `Artboard "<id>" changed since your base. Call read_artboard, then redo your change against the new version.` `panelRequestCopy.ts` never shows it (panel copy is its own), so only Agent text changes.
- Unchanged: `ARTBOARD_NOT_FOUND`, `INVALID_ARTBOARD_ID`, `WORKSPACE_BUSY`, `PAGE_NOT_FOUND`, `INVALID_ARGS`, `DISK_ERROR`.

**Tool text.** `edit_artboard` description: `Vibeboard design canvas: change part of a design frame's HTML without sending the whole document; the user sees the change live. edits: 1 to 50 { find, replace }, applied in order; each find is exact text (whitespace and line endings count) that must occur exactly once in the document as it stands after the edits before it (overlaps count). Any miss (FIND_NOT_FOUND) or repeat (FIND_AMBIGUOUS) writes nothing. replace is literal ($ has no meaning). Requires baseHash; a mismatch returns conflict without writing. Returns generation and hash, never the HTML. Read exact text first with read_artboard (slices for a big frame). WORKSPACE_BUSY: retry.` (`50` from the constant.)

**Prompts** (`commentPrompt.ts`, locked word for word):

- Both prompt arrays gain a new first element, D20's line; the old first line becomes the second. As a TS string: ``'This is a comment from Vibeboard, the design canvas in my editor. Use the `vibeboard` MCP tools; if you do not have them, stop and tell me Vibeboard is not connected.'`` (single quotes, so the backticks need no escape; in a test template literal they are `` \` ``).
- Single prompt's last line: `Make the change with edit_artboard, then call resolve_comment("<id>", note) with a one-line note of what you changed.`
- All-open prompt's last line: `Otherwise make the change with edit_artboard, then call resolve_comment("{id}", note) with a one-line note of what you changed.`
- Every other line unchanged.
- Known limit: a prompt copied from this extension and pasted into an agent whose stdio server is still older names a tool that server lacks; the old skill has no old-server note for it. The agent gets an unknown-tool error and the D20 line's "stop and tell me" covers it only loosely. Accepted: the user restarts once after an update (the same limit 13c's `pageId` has).

**Skill text** (`skills/vibeboard/SKILL.md`; code spans as the skill writes them):

- Essentials edit line: `Edit: read_artboard (a big frame in slices: pass limit, follow nextOffset), then edit_artboard({ artboardId, baseHash, edits: [{ find, replace }] }) with exact text that occurs once; update_artboard only to replace the whole document. On conflict, re-read, re-apply and retry once; never send your old copy over theirs. On WORKSPACE_BUSY, retry.` Budget: at most +120 units over the 13d end (3,125), so Essentials end at most 3,245 (guard 3,520; the rest is 13f's).
- Tools: new bullet after `update_artboard`: `edit_artboard({ artboardId, baseHash, edits, pageId })`: `edits` is 1 to 50 `{ find, replace }`, applied in order, all or nothing; each `find` is exact text (whitespace and line endings included) that occurs exactly once in the document as it stands after the edits before it; `replace` is literal and may be empty. Returns `generation`, `hash` and `changed`, never the HTML. Takes `baseHash` only. `update_artboard` bullet adds: use it to replace the whole document.
- Edit an artboard workflow: step 1 keeps the read (slices for a big frame); its skip clause says "when you just wrote this artboard and still have the `hash` that `set_artboard`, `update_artboard` or `edit_artboard` returned". Step 3 becomes `edit_artboard({ artboardId, baseHash, edits })` with the `hash` from step 1, each `find` long enough to occur once; `update_artboard` (with `baseHash`, or `baseGeneration` when you only have a `generation`) only when most of the document changes, and then the whole document; never a shortened one. After `FIND_NOT_FOUND` or `FIND_AMBIGUOUS`, re-read the region and retry with exact, longer text. Step 4 (conflict) unchanged in meaning.
- Act on comments: step 2 says `read_artboard` and `edit_artboard`; step 6 says `edit_artboard`.
- Errors: `FIND_NOT_FOUND` (re-read, copy the text exactly; the document may use `\r\n` line endings), `FIND_AMBIGUOUS` (add surrounding text, retry; the offsets are in the document after the edits before it).
- Background, old-server note: if `edit_artboard` is not listed while this guide names it, the server is older than the extension: tell the user once to restart the agent or editor, and use `update_artboard` with the whole document meanwhile.

**Decisions** (recorded here; the reversible ones need no answer):

- A. `baseHash` only, not `baseGeneration`: generation repeats across two hand edits (reference plan, Repo facts "Writes and reads"); every read, list and write already returns `hash`. Follows the build-plan line; narrows the reference plan's `baseHash | baseGeneration` (approved).
- B. No posted-HTML cap on `edit_artboard`: the cap exists because the panel cannot number a frame over it, which does not matter to a text splice; `update_artboard` has none either.
- C. Codes `FIND_NOT_FOUND`, `FIND_AMBIGUOUS` (the plan left the names to the spec).
- D. Caps: 50 edits; `find` 1 and `replace` 0 up to `MAX_READ_UNITS` units each (an agent copies `find` from a read slice). The advertised JSON Schema `maxLength` counts code points while the parse counts UTF-16 units; the server's parse wins. Reversible.
- E. No frame `label` in the result (the plan listed it): an edit never changes the label and reading it costs a `canvas.json` read per call.

## Testing

- Narrow check per step (named in the step); `pnpm verify` once after all steps. Observed at `/feature` on `main` `256121b`: green, exit 0; Vitest 103 files passed, 1 skipped; 1,284 tests passed, 36 skipped.
- Vitest only: `patchEdits.test.ts` (pure), `artboardEditFs.test.ts` (temp-dir disk), contract tests over `InMemoryTransport` (rule 09), `commentPrompt.test.ts`, `panelComments.test.ts`, `agentSkill.test.ts`. Test documents are built in the test (no fixtures).
- Mutation probes (at most three): `String.prototype.replace` for the splice (Step 1 (e) fails); non-overlapping count (`indexOf(find, first + find.length)`, Step 1 (d) fails); write after each edit instead of once at the end (Step 2's "`FIND_NOT_FOUND` on the second of two edits leaves the file unchanged" fails).
- No browser or gallery run: no chrome, panel or webview change.
- Live check at `/check` (read-only; recorded here): the built `dist/mcp.js` of this branch in a temp folder holding a 150 KB artboard (implementing agent, Claude Code, as 13d's live check). Prompt in 3 fresh sessions: "make the primary button in <id> green". Pass: the agent calls `edit_artboard` (after a sliced or targeted read), never `update_artboard` with the whole document, and the file differs from the original only in the changed value. Cursor at Bombic's batched F5: ten `edit_artboard` calls in a row on a scrolled frame; observe whether the frame flashes white or loses its inner scroll (record only; a failure is a finding, see Out of scope).

## Notes for the AI

- Read rules 00, 03, 02, 05, 06 and 09 before coding. The shell refactor must keep `editArtboard`'s exported signature and `EditArtboardResult` (`panelEdit.ts` undo history uses `baseHtml` / `baseHash`).
- `set_artboard` returns `hash` (`CreateArtboardResult`), so a create followed by an edit needs no read.
- The splice is pure and ordered: never pre-compute all offsets against the original document (edit 1 must see edit 0's result).
- Agent copy names the artboard id, indices and offsets only, never HTML or the `find` text (rule 06).
- Essentials budget: record the measured end here at Step 5 (`node` over the transformed skill as `readAgentInstructions` does). Measured at Step 5 (2026-12-07): the Essentials end at 3,172 UTF-16 units (13d: 3,125; +47, within the 3,245 budget and the 3,520 guard).
- Corrected at `/feature`: `system-map.md` "Entry points" chart said "the other 10 tools" inside `runOnPage`; the code has 11 (12 `runOnPage` tools minus `set_artboard`).
- `main` was swapped before this spec: the old main (with `aacbc63`, which moved 13d/13e to 0.5.3 item 14) is branch `321321main`; the current main has 13d built. Bombic chose 13e on the current main (2026-12-07). Do not merge or delete `321321main` here.
- At `/complete`: Notion 0.5.2 release page (rule 00): `edit_artboard`, decisions A-E, the two codes, D20's prompt text; the system-map, diagram and plan edits in Files / areas.

## Decided

Bombic, 2026-12-07 (after `/feature-review-fix`):

1. D20 approved: both copied prompts get D20's opening line and name `edit_artboard`, as Data / contracts → Prompts says.
2. Decision A approved: `edit_artboard` takes `baseHash` only. `baseGeneration` stays on `update_artboard` (removing it there is not this feature).


<!-- blueprint:completion {"schemaVersion":2,"specBytes":28690,"specSha256":"965e90879f70d569b5193780f90527fd75e089eadc93209fb0ca5e15d1875ab5","branch":"refs/heads/feature/patch-edits","head":"256121b3a066ec9a45f11a7c41a23deda346f178","baseRef":"refs/heads/main","baseCommit":"256121b3a066ec9a45f11a7c41a23deda346f178","sourceTree":"235634e125738c4760d55c5c37abe2d65f55604f","landing":"local-merge","absentOptional":[]} -->

## Findings

The ledger's other entries (P2/P3 `fixed` and `unverified` findings from earlier work) stay in the live ledger until a later `/audit` closes them.

### 13e/F-388 [P2] closed - `edit_artboard` can grow a frame past the panel cap with no warning

**File:** src/disk/artboardEditFs.ts (patchArtboard); docs/limits.md
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** One call can add ~50 × 22,528 units; nothing tells the agent or the reader that a frame pushed over `MAX_POSTED_ARTBOARD_HTML_CHARS` becomes a tile Edit mode can't use (decision B keeps no cap).
**Suggested fix:** State it in `docs/limits.md` Edits line (and the skill's Tools bullet if budget allows); no code cap (decision B).
**Resolution:** `docs/limits.md` Edits line states that repeated edits can grow a frame past `MAX_POSTED_ARTBOARD_HTML_CHARS` (1,500,000) and the panel then shows a tile Edit mode cannot use; no code cap (decision B); `agentSkill.test.ts` passed. Re-reviewed 2026-12-07: closed.

### 13e/F-389 [P3] closed - A patch rewrites undecodable bytes it never touched

**File:** src/disk/layoutFs.ts:166 (readUtf8IfExists) via rewriteArtboard
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** A non-UTF-8 hand-saved file decodes to U+FFFD and any successful patch writes the whole decoded string back; pre-existing for update_artboard and panel edits.
**Suggested fix:** Document under Failures in `docs/limits.md`.
**Resolution:** `docs/limits.md` Failures line notes a non-UTF-8 hand-saved file reads with U+FFFD and any successful write saves those back; `agentSkill.test.ts` passed. P3, no re-review.

### 13e/F-390 [P3] closed - No accepted-boundary test for `find`/`replace` at exactly `MAX_READ_UNITS`

**File:** src/mcp/artboardTools.contract.test.ts:1112
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** Only `MAX_READ_UNITS + 1` is tested; an off-by-one `max(MAX_READ_UNITS - 1)` would pass.
**Suggested fix:** Add an accepted case with `'x'.repeat(MAX_READ_UNITS)`.
**Resolution:** Contract test `edit_artboard accepts a find and a replace of exactly MAX_READ_UNITS` added; passed. P3, no re-review.

### 13e/F-391 [P3] closed - Read-to-lock race tested for the panel path only

**File:** src/disk/artboardEditFs.test.ts:263
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** The between-pre-read-and-lock conflict test runs only through `editArtboard`; `patchArtboard` is covered by structure only.
**Suggested fix:** Run the same case through `patchArtboard`.
**Resolution:** `artboardEditFs.test.ts` mocks `applyFindReplaceEdits` as a second seam and adds `patch: a write between the pre-read and the lock is a conflict and keeps the outside bytes`; 52 tests passed. P3, no re-review.

### 13e/F-392 [P3] closed - System-map panel edit line shows the old check order

**File:** blueprint/context/system-map.md:669
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** Says size cap before hash check; code runs the hash compare first, then the cap inside the rewrite.
**Suggested fix:** Reorder to `hash check, size cap, cached parse`; `pnpm architecture:reviewed`.
**Resolution:** `system-map.md` panel edit line now reads `hash check, size cap, cached parse`; `pnpm architecture:reviewed` recorded, `check-architecture.mjs` exit 0. P3, no re-review.

### 13e/F-393 [P3] closed - Agent-edit sequence order wrong for `edit_artboard`

**File:** blueprint/context/system-map.md:598-612
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** `WORKSPACE_BUSY` precedes the `FIND_*` branch, and the stale-base branch says 'under withWorkspaceLock', but `edit_artboard` refuses conflict and FIND_* before the lock.
**Suggested fix:** Put FIND_* (and edit_artboard's pre-lock conflict) above WORKSPACE_BUSY; `pnpm architecture:reviewed`.
**Resolution:** `system-map.md` agent-edit sequence: edit_artboard's stale base and FIND_* branch sits above WORKSPACE_BUSY, the stale-base branch under the lock is labelled `update_artboard`; `diagram.json` has no such text, `pnpm architecture:reviewed` recorded, gate exit 0. P3, no re-review.

### 13e/F-394 [P3] closed - Skill `update_artboard` bullet repeats itself

**File:** skills/vibeboard/SKILL.md:47
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** 'replaces the whole document … Use it to replace the whole document.'
**Suggested fix:** 'Use it only when you replace the whole document.'
**Resolution:** Skill `update_artboard` bullet now says `Use it only when you replace the whole document.`; `agentSkill.test.ts` 20 passed. P3, no re-review.

### 13e/F-395 [P3] closed - Edit step 1 lost the join instruction for the whole-document path

**File:** skills/vibeboard/SKILL.md:110
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** Step 3 still allows `update_artboard` with the whole document on a big frame, but no step says to join the slices.
**Suggested fix:** Add '; join them only when you will send the whole document with `update_artboard`'.
**Resolution:** Skill Edit step 1 adds `join them only when you will send the whole document with update_artboard`; `agentSkill.test.ts` 20 passed. P3, no re-review.

### 13e/F-396 [P3] closed - project-overview says 15 tools

**File:** blueprint/context/project-overview.md:72
**Found:** 2026-12-07 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** Stale since before 13e; now 17.
**Suggested fix:** Change to 17 tools.
**Resolution:** `project-overview.md` says 17 tools. P3, no re-review.
