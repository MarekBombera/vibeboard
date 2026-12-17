# Feature: Section reads by selector

**From build-plan:** feature 15g3
**Build attempt:** 1

**Branch:** feature/section-reads-by-selector

## Goal

An agent reads one element of a frame (a section, a card, a nav) in one `read_artboard` call by
CSS selector, instead of paging through the whole frame or searching it. The result is the
element's exact outer HTML from the file, its UTF-16 range in the document and how often that
text occurs, so an agent without file access can quote it as an `edit_artboard` `find` when it
occurs once.

Plan: `blueprint/reference/0.5.4/build-plan.md` § 15g3 (contract, approach, tests, F5), D8 and D11
(both accepted by Bombic 2026-12-13: 15g3 ships in 0.5.4, read only). Target note: 15g2 is the first
unchecked leaf, but D8 defers it to 0.6, so 15g3 is the next item in scope.

Acceptance check (plan § 15g3 F5, from the Notion 15g proposal 3): "Ask an agent to read the Agents
section of the desktop landing frame: one `read_artboard` call with a selector returns only that
section, within 22,528 units."

## In scope

- `read_artboard({ artboardId?, selector, pageId?, rootPath? })`: one match returns the element's
  outer HTML from source, `start`, `end`, `occurrences`; over `MAX_READ_UNITS` returns `tooLarge`
  with the range and a `next` step.
- Two new Agent-visible error codes: `SELECTOR_NOT_FOUND`, `SELECTOR_AMBIGUOUS`.
- `INVALID_ARGS` for an unsupported selector and for `selector` with `offset` or `limit`.
- One helper, moved out of `commentViews.ts`, that turns a parsed element into its exact source
  range, plus the occurrence count; `get_comment` keeps its leaf-only rule and
  `MAX_COMMENT_SOURCE_CHARS` at its own call site (14d unchanged).
- Docs in the same change: skill Tools line and Errors list (outside the Essentials), rule 02,
  `README.md` tool table, `docs/limits.md`, `docs/site/reference/mcp-tools.md` and
  `docs/site/reference/limits.md`, the system map's tools node, and the architecture review.

## Out of scope

- Scoped edits: replace by selector, or a `find` unique within a section (D11; QoL list).
- Any selector grammar beyond what `selectMatches` supports today (no `:not`, attribute operators
  other than `=`, pseudo-elements, `,` lists).
- Matching the live page: elements made by script are not in the source and are never found.
- Panel, chrome, webview or host changes; no new tool; no Essentials lines (release rule: only 15b
  adds Essentials lines).
- Extra fields on the MCP error body (`mcpErrorBody` stays as is).
- 15g2 and 15g4 (deferred, D8).
- `project-plan.md` / overview: they list tool names only, which do not change.

## Build loop

`workflow.stepReview` is `feature`: build all steps, then present one review at the end.
`workflow.checkpointCommits` is `disabled`: no commits during `/implement`; `/complete` makes the
one work commit. Per step: the step's Vitest file (`pnpm exec vp test <file>`), then `pnpm verify`
after steps 3 and 4. Browser: no new browser test (MCP and disk only); one full
`pnpm test:browser` at the end of step 4, because `/complete` requires it green (AGENTS.md
**Before landing**).

## Build steps

1. **Move the element-source helper out of `commentViews.ts`.**
   - New `src/disk/elementSource.ts` holds, moved unchanged in behaviour: `childrenFillTags`
     (private), and two exports:
     - `elementSourceRange({ html, element }): { start: number; end: number } | undefined`:
       `elementOwnRange` (`artboardEdit.ts`) and then `childrenFillTags`; `undefined` when either
       fails. Both ponytail comments on `childrenFillTags` move with it.
     - `sourceOccurrences({ html, text, start }): { count: number; occurrence: number }`: the
       current `occurrences` function, renamed (overlaps counted, as `edit_artboard` counts them).
   - `commentSource` in `commentViews.ts` calls them; its order stays: page, unconfirmed flags,
     frame read, match, container (`hasElementChildren`), range, `MAX_COMMENT_SOURCE_CHARS`, then
     occurrences. Its messages and result shape do not change.
   - **Done when:** `src/disk/commentViews.test.ts` passes with no edit to it;
     `src/exportNames.test.ts` passes; `pnpm exec vp check` has no new warning.

2. **Pure selector read and the two errors.**
   - `src/disk/errors.ts`: `SelectorNotFoundError` (`code = 'SELECTOR_NOT_FOUND'`, fields
     `artboardId`, `selector`, `reason: 'no-match' | 'no-range'`) and `SelectorAmbiguousError`
     (`code = 'SELECTOR_AMBIGUOUS'`, fields `artboardId`, `selector`, `count`). `reason` and
     `count` are for tests and logs; the wire body is what `mcpErrorBody` sends today (Data /
     contracts). Messages: see Data / contracts.
   - `src/disk/readSlice.ts`: `selectArtboardRead({ read, document, selector })`, where `read` is
     a `ReadArtboardResult` and `document` is parse5's parse of exactly `read.html` with locations.
     Its result type is unexported, like `PagedArtboardRead`. Steps: `selectMatches(document,
     selector)`; `null` → `InvalidArgsError` (grammar message); 0 → `SelectorNotFoundError`
     (`no-match`); more than 1 → `SelectorAmbiguousError` with the count; 1 →
     `elementSourceRange`, `undefined` → `SelectorNotFoundError` (`no-range`); length
     `end - start` over `MAX_READ_UNITS` → the `tooLarge` shape; else the `html` shape with
     `sourceOccurrences(...).count` as `occurrences`. It puts `selector` (as sent) in the result;
     the handler adds only `path`. The meta (everything of `read` but `html`, `hash` through
     `normalizeHash`, `size` = whole document length) is built by one private helper that
     `pageArtboardRead` uses too, so both shapes carry identical meta.
   - Tests in `src/disk/readSlice.test.ts` (new `describe('selectArtboardRead')`), each on a small
     inline document parsed with `parseArtboardDocument`:
     - A `section.agents` with nested children on several lines (a heading, a list with items, an
       inline `<b>`) returns `html === read.html.slice(start, end)`, that text equals the
       section's exact source from `<section` to `</section>`, and `occurrences` is 1.
     - Occurrences 2: two byte-identical `<section class="s">…</section>` texts, one under
       `<div id="a">` and one under `<div id="b">`; selector `#a > section` returns the first
       with `occurrences` 2.
     - No match: `SELECTOR_NOT_FOUND`, `reason` `no-match`, message names the source-not-live rule.
     - Two matches: `SELECTOR_AMBIGUOUS`, `count` 2.
     - An element with an implied end tag (`<ul><li id="a">one<li>two</ul>`, selector `#a`):
       `SELECTOR_NOT_FOUND`, `reason` `no-range`.
     - Selector `body` on a normal multi-line document (`<!doctype html>\n<html>\n<head>…</head>\n
       <body>\n…\n</body>\n</html>\n`): `SELECTOR_NOT_FOUND`, `reason` `no-range` (parse5 moves
       the text after `</body>` into body's last text node).
     - Unsupported syntax (`div:hover`, `a, b`) and a selector with a trailing space
       (`"section "`, never trimmed): `INVALID_ARGS`, message names the grammar.
     - An element over `MAX_READ_UNITS` (one `div` with a text child of `MAX_READ_UNITS + 1`
       units): no `html`, no `occurrences`, `tooLarge: true`, `start` / `end` exact, and `next`
       equals the Data / contracts text with those numbers filled in.
     - A non-ASCII document (an emoji before the element): `start` / `end` are UTF-16 offsets
       (`read.html.slice(start, end)` is the element).
     - Meta: `size`, normalized `hash`, `generation` and `activeSetBy` equal `pageArtboardRead`'s.
   - One mutation probe (counts toward AGENTS.md's 1-3): change the "more than 1" check to
     "more than 2"; the two-matches test must fail (it returns `html` instead of
     `SELECTOR_AMBIGUOUS`). Record the result.
   - **Done when:** `pnpm exec vp test src/disk/readSlice.test.ts` is green with the cases above,
     and the probe was caught.

3. **`read_artboard` takes `selector`.**
   - `src/mcp/artboardTools.ts` `readArtboardInputSchema`: `selector` optional string,
     `minLength(1)`, `maxLength(MAX_SELECTOR_CHARS)`, the error text built from
     `MAX_SELECTOR_CHARS.toLocaleString('en-US')` (Data / contracts), and the description in
     Data / contracts. Not trimmed.
   - Handler: when `selector !== undefined` and `offset !== undefined` or `limit !== undefined`,
     throw `InvalidArgsError` before `readArtboard`. Else read with `readArtboard` as today, parse
     with `cachedArtboardDocument({ workspaceRoot: page.workspaceRoot, pageId: page.pageId,
     frameId: read.artboardId, html: read.html })` (`commentViews.ts`; shares the parse cache
     with comment flags), call `selectArtboardRead`, and add `path` as the other shapes do.
     Without `selector` the handler is unchanged.
   - `commentViews.ts`: the `MAX_PARSED_DOCUMENTS` ponytail comment names selector reads as a
     second way in (any frame read by selector enters the cache, not only frames with
     fingerprinted comments); ceiling and upgrade path unchanged.
   - Tool description: append the exact sentence in Data / contracts. No other tool changes.
   - Tests in `src/mcp/artboardTools.contract.test.ts` (through the MCP client, as the existing
     read tests do):
     - Selector read on the active artboard with no `artboardId`, on a multi-line section:
       `html`, `start`, `end`, `occurrences`, `selector`, `path` and `page`. Then paged reads
       from `offset: start` with `limit` 22,528 along `nextOffset`, joined, cut to
       `end - start` units, equal `html`.
     - Selector read with `pageId` of a page not open in the panel reads that page.
     - `selector` with `offset: 0`, and `selector` with `limit`: `INVALID_ARGS`.
     - A 1,001-unit selector and an empty one: `INVALID_ARGS` from the schema.
     - `SELECTOR_NOT_FOUND` and `SELECTOR_AMBIGUOUS` arrive with `isError: true` and the body
       `{ code, message, artboardId }`.
   - **Done when:** the contract tests above pass and `pnpm verify` is green.

4. **Docs, map and the full browser run.**
   - `skills/vibeboard/SKILL.md`: the `read_artboard` Tools line and one Errors bullet, worded as
     in Data / contracts. No change above `## Background` (Essentials).
     `src/mcp/agentSkill.test.ts` derives error codes from `errors.ts`, so it fails until the
     bullet lands; no edit to the test is planned unless a quoted number needs a guard.
   - `.claude/rules/02-mcp-webview.md` line on `read_artboard`: add the selector shape and its two
     codes.
   - `README.md` and `docs/site/reference/mcp-tools.md` tool tables: the `read_artboard` row adds
     "or one element by `selector`"; the site page's Errors list gets one bullet for both codes
     (F-615).
   - `docs/limits.md` and `docs/site/reference/limits.md` **Reads** bullet: a selector read
     returns one element up to 22,528 units, else `tooLarge` with its range; it searches the
     file's source, not the live page.
   - `blueprint/context/system-map.md`: the tools node names `read_artboard (15g3: selector)`
     and a one-line note that a selector read parses through the shared comment-flags parse cache
     and runs `selectMatches` (no new process, message or write); then the architecture review per
     `docs/architecture/README.md` (`node scripts/check-architecture.mjs` green; never edit the
     HTML or `stamp.json` by hand).
   - **Done when:** `pnpm verify` is green (agentSkill, siteDocs and architecture checks
     included) and a full `pnpm test:browser` is green (`parallel` all passed and `serial` ran
     and passed), recorded with date and passed count in a `## Verify` section of this spec.

5. **F5 (manual, recorded in this spec's Verify).** In Cursor's Extension Development Host, on a
   copy of the Landing — Final page, ask the agent: "Use read_artboard with a selector to read the
   Agents section of the desktop frame." Pass: one `read_artboard` call with a selector returns
   only that section, within 22,528 units (`html` present, not `tooLarge`). What the agent did
   before that call is recorded as an observation, not a pass condition. If the section is over
   the cap, record its size: the result must be `tooLarge` with the range, and the acceptance
   check is reported as not met to Bombic. Untested is recorded with the reason.
   - **Done when:** the result (passed, failed with the size, or untested with the reason) is in
     the spec's Verify section.

## Files / areas

- New: `src/disk/elementSource.ts`.
- Changed: `src/disk/commentViews.ts` (helper moves out, ponytail note), `src/disk/readSlice.ts`,
  `src/disk/readSlice.test.ts`, `src/disk/errors.ts`, `src/mcp/artboardTools.ts`,
  `src/mcp/artboardTools.contract.test.ts`; guard registrations `src/mcp/toolSchemas.contract.test.ts`
  (every-field call) and `src/host/panelRequestCopy.test.ts` (MCP-only errors).
- Docs: `skills/vibeboard/SKILL.md`, `.claude/rules/02-mcp-webview.md`, `README.md`,
  `docs/limits.md`, `docs/site/reference/mcp-tools.md`, `docs/site/reference/limits.md`,
  `blueprint/context/system-map.md`, `docs/architecture/` (its workflow only).
- Read, unchanged: `src/disk/selectorMatch.ts` (`selectMatches`), `src/disk/artboardEdit.ts`
  (`elementOwnRange`), `src/disk/commentTarget.ts` (`parseArtboardDocument`),
  `src/disk/layout.ts` (`MAX_READ_UNITS`, `MAX_SELECTOR_CHARS`), `src/mcp/mcpToolResult.ts`
  (`runOnPage`, `mcpErrorBody`).

## Data / contracts

**Input** (`readArtboardInputSchema`, strict as today):

- `artboardId?`: as today (default the active artboard).
- `selector?`: string, 1 to `MAX_SELECTOR_CHARS` (1,000) UTF-16 units, used as sent (never
  trimmed) and echoed unchanged. Schema error:
  `selector must be 1 to 1,000 UTF-16 units. Fix args and retry.` (number from
  `MAX_SELECTOR_CHARS`). Description:
  `One element by CSS selector: tag, #id, .class, [attr="value"], :nth-child(n), :nth-of-type(n), joined by " " or " > ". Returns its outer HTML from the file. Not with offset / limit.`
- `offset?`, `limit?`, `pageId?`, `rootPath?`: as today.
- `selector !== undefined` with `offset !== undefined` or `limit !== undefined` → `INVALID_ARGS`
  before `readArtboard`:
  `read_artboard takes selector without offset and limit. Drop offset and limit, or drop selector, and retry.`

**Tool description**: the current text, then this sentence appended (with `MAX_READ_TEXT`):
`With selector (not with offset / limit): one element's outer HTML from the file, its start and end (UTF-16 offsets in the document) and occurrences (quote html as edit_artboard find when it is 1); over 22,528 units, tooLarge with start, end and next.`

**Result, one match within the cap** (`isError: false`):

```ts
{
  artboardId: string; title: string; generation: number; hash: string; // normalized
  updatedAt: string; active: boolean; activeSetBy: 'user' | 'agent' | null;
  size: number;        // whole document, UTF-16 units
  selector: string;    // echoed as sent
  html: string;        // read.html.slice(start, end): the element's outer HTML from the file
  start: number;       // UTF-16 offset of '<' of its start tag in the whole document
  end: number;         // UTF-16 offset just past its end tag (or start tag for a void element)
  occurrences: number; // times html occurs in the document, overlaps counted (>= 1)
  path: string;        // artboardFilePath, absolute
  // plus page, added by runOnPage for every tool result today
}
```

While `hash` is unchanged, paged reads from `offset: start` along `nextOffset` cover the element:
joined and cut at `end - start` units they equal `html` (a slice may end early at a newline, so
one `limit` of `end - start` is not enough). `occurrences === 1` means `html` is a valid single
`edit_artboard` `find`.

**Result, one match over `MAX_READ_UNITS`** (`end - start > 22,528`): the same meta and `selector`,
`start`, `end`, `path`, plus `tooLarge: true` and `next`, no `html` and no `occurrences` (an over-cap
text cannot be a `find`: its cap is the same). `next`:
`The element matched by selector is <end - start> UTF-16 units, over the read cap of 22,528. Read it in slices: read_artboard with the same artboardId and pageId, no selector, offset <start> and limit (at most 22,528), then each nextOffset until a slice reaches offset <end>; text past <end> is not part of the element. If hash changes between slices, read the selector again.`

**Errors** (`isError: true`; wire body `{ code, message, artboardId }` from `mcpErrorBody`
unchanged; `reason` and `count` stay on the error object, the count is in the message):

- `INVALID_ARGS` (`selectMatches` returns `null`):
  `selector <JSON-quoted selector> is outside the supported grammar (tag, #id, .class, [attr="value"], :nth-child(n), :nth-of-type(n), joined by " " or " > ") or too costly to match in artboard "<id>". Use a simpler selector, or read_artboard without selector.`
  (ponytail: one message for every `null` cause: outside the grammar, a NUL or lone surrogate, or
  past `MAX_MATCH_WORK`; upgrade path: a parse-only export from `selectorMatch.ts` if agents trip
  the work cap.)
- `SELECTOR_NOT_FOUND`, `reason: 'no-match'`:
  `No element in artboard "<id>" matches selector <JSON-quoted>. The file's source is searched, not the live page: an element a script adds is never found. Check the selector against the file at path, or read_artboard without selector.`
- `SELECTOR_NOT_FOUND`, `reason: 'no-range'` (one match, but `elementSourceRange` is
  `undefined`):
  `Selector <JSON-quoted> matches one element in artboard "<id>", but its markup has no exact range in the file (an implied tag such as tbody, an implied end tag, a misnested tag, or text the parser moved, as around body and html). Search the file at path, or read_artboard without selector.`
- `SELECTOR_AMBIGUOUS`:
  `Selector <JSON-quoted> matches <count> elements in artboard "<id>". Make it match one (add an #id, a class or :nth-of-type(n)) and retry.`
- Existing read errors (`ARTBOARD_NOT_FOUND`, `PAGE_NOT_FOUND`, `NO_WORKSPACE`, `DISK_ERROR`, ...)
  unchanged.

**Matching rules.** The match runs on parse5's parse of the file's HTML (`selectMatches`, the
finder grammar with Chromium's no-quirks rules, document order, template content excluded), the
same matcher comment flags use. Any element can match, but `html` and `body` usually give
`no-range` (parse5 drops the newline after `<html>` and moves the text after `</body>` into body),
so whole-document reads stay with the plain read. No lock is taken (a read, as today); `hash`
names the bytes the range is in.

**Skill lines** (outside the Essentials):

- Tools: `` `read_artboard({ artboardId, selector, offset, limit, pageId })`: `selector` reads one element's source with `start`, `end` and `occurrences` (quote it as `find` when 1), never with `offset` / `limit`. Without it, only when your reader cuts the file: `limit` at most 22,528 units, along `nextOffset`. ``
- Errors: `` `SELECTOR_NOT_FOUND`: no element in the file's source matches (script-made elements never do) or its markup has no exact range; search the file or read without `selector`. `SELECTOR_AMBIGUOUS`: make the selector match one element. ``

**Decisions** (Tech unless marked; for `/complete` and the Notion item report):

- **Selector cap 1,000, not the plan's 512.** `MAX_SELECTOR_CHARS` (1,000) is already the cap on
  stored comment selectors and on `selectMatches` itself; a selector copied from `get_comment` /
  `list_comments` must not be refused. One cap, no new constant. Code > plan: record in the 0.5.4
  plan's 15g3 section at `/complete`.
- **No exact range is `SELECTOR_NOT_FOUND` (`reason: 'no-range'`), not a third code.** The
  agent's next step is the same (search the file or read without selector); the message says which.
- **One `INVALID_ARGS` message for every `selectMatches` `null`** (ponytail above).
- **Error body unchanged**: `{ code, message, artboardId }`; the count travels in the message.
- **Selector used as sent**, never trimmed: a stray space is `INVALID_ARGS`, not a silent fix.
- **Meta matches the plain read** (title, updatedAt, active included) rather than the plan's
  shorter field list, so both shapes come from one helper.
- **Parse through `cachedArtboardDocument`**, so a selector read of a frame whose comments were
  just checked costs no second parse. The cache's existing ponytail ceiling (32 trees, about 34 MB
  each for a 1.5M-char frame) now covers selector reads too; its comment says so.

## Testing

- Vitest: `src/disk/readSlice.test.ts` (step 2), `src/mcp/artboardTools.contract.test.ts`
  (step 3); `src/disk/commentViews.test.ts` unchanged and green (step 1);
  `src/mcp/agentSkill.test.ts` and `src/mcp/siteDocs.test.ts` green after step 4.
- One mutation probe on the match-count rule (step 2).
- Browser: no new spec; full `pnpm test:browser` once at the end (step 4).
- Manual: F5 (step 5). Not claimed until run.

## Verify

**Status:** verified for steps 1-4; step 5 (F5) untested, and Bombic chose to complete without it (2026-12-17). **Date:** 2026-12-17.

- Step 1: `pnpm exec vp test src/disk/commentViews.test.ts src/exportNames.test.ts` green (17 tests),
  `commentViews.test.ts` unedited; `pnpm exec vp check` no warnings.
- Step 2: `pnpm exec vp test src/disk/readSlice.test.ts` green (27 tests, 12 in
  `selectArtboardRead`).
- Mutation probe (by hand, reverted): `matches.length > 1` changed to `> 2`; caught: "two matches:
  SELECTOR_AMBIGUOUS with the count" failed (1 failed, 26 passed). Restored; 27 passed.
- Step 3: `pnpm exec vp test src/mcp/artboardTools.contract.test.ts` green (49 tests, 3 new).
- Step 4: `src/mcp/agentSkill.test.ts` green (25 tests); `node scripts/check-architecture.mjs` green
  after reviewing `diagram.json` against the changed Runtime map (MCP tools is one component with no
  per-tool names; the selector read adds no process, edge, write or lock, so the diagram still
  matches; no render) and `pnpm architecture:reviewed`.
- Guard tests that list every tool field and every disk error also needed the new names
  (`src/mcp/toolSchemas.contract.test.ts`: `selector` in the every-field call;
  `src/host/panelRequestCopy.test.ts`: the two Selector errors join the MCP-only unmapped list).
- `pnpm verify`: green, Vitest 1,749 passed, 37 skipped (133 files passed, 2 skipped).
- `pnpm test:browser` (full): green, 506 passed, 288 skipped (gallery and showcase, local only);
  `parallel` all passed, `serial` ran and passed.
- Step 5 (F5): untested. Reason: it needs Cursor's Extension Development Host and a live agent,
  which the implementing agent cannot run; Bombic runs it before `/complete`.
- Audit (2026-12-17, dual: Breaker and Literalist, Opus 5.5 medium): no P0/P1; F-615 [P2] fixed and
  closed after a fresh re-review; F-616 to F-621 [P3] fixed and closed on the fixer's checks (F-616
  probe `>` to `>=` caught by the new inclusive-cap test); F-622 [P3] (pre-existing on `main`) open.
- Final gates on the fixed tree (2026-12-17): `pnpm verify` green, Vitest 1,751 passed, 37 skipped
  (133 files passed, 2 skipped); `pnpm test:browser` (full) green, 506 passed, 288 skipped,
  `parallel` all passed and `serial` ran and passed.

## Notes for the AI

- Reuse, never twin: `selectMatches`, `elementOwnRange`, `parseArtboardDocument`,
  `cachedArtboardDocument`, `normalizeHash`, `InvalidArgsError`, `MAX_READ_TEXT`. The only new
  module is `elementSource.ts`, and it holds moved code.
- `selectMatches` never throws (property-tested); do not wrap it in a catch.
- Offsets: parse5 location offsets index the JS string, the same UTF-16 units `read.html.length`
  and the slice rule use; the edit core already relies on this.
- Do not compute `occurrences` for the `tooLarge` shape.
- `sliceEnd` snaps to newlines; never change the slice rule to make a round-trip test pass.
- The skill's Essentials must not change (`ESSENTIALS_MAX_UNITS`); everything goes in Tools and
  Errors.
- `get_comment` tests are the 14d regression guard: if one needs an edit, the move changed
  behaviour; fix the move instead.
- Notion version page (0.5.4) gets the item report at `/complete` (core rule).


<!-- blueprint:completion {"schemaVersion":2,"specBytes":24095,"specSha256":"5830bc3bd708d4af1562c345435aad4b06d365dd7e67036be1371fd2c43df889","branch":"refs/heads/feature/section-reads-by-selector","head":"139275c775aeb8faaf0300d4928acf29aa5c66b3","baseRef":"refs/heads/main","baseCommit":"139275c775aeb8faaf0300d4928acf29aa5c66b3","sourceTree":"3db57d39ef397ee870aae4cbbc043f9efd986e23","landing":"local-merge","absentOptional":[]} -->

## Findings

### 15g3/F-615 [P2] closed - The website Errors list leaves out SELECTOR_NOT_FOUND and SELECTOR_AMBIGUOUS

**File:** docs/site/reference/mcp-tools.md:48-61
**Found:** 2026-12-17 by /audit (scope: current; lenses: quality, security, performance, tests) (found by: literalist)
**Why it matters:** The page's `## Errors` section explains every Agent-visible code for the user, and AGENTS.md (Website docs) asks for the matching `docs/site/` page to change with MCP tools and codes. The spec named only the tool table, so the two 15g3 codes are missing; `siteDocs.test.ts` does not guard codes, so Verify stayed green.
**Suggested fix:** Add one bullet for both codes (selector matched nothing in the file's source, or one element without an exact range, or several; the agent searches the file or narrows the selector), and name the page's Errors list in the spec's step 4.
**Resolution:** 2026-12-17: bullet for both codes added to the site page's Errors list (docs/site/reference/mcp-tools.md:53); spec step 4 names it. Fresh re-review (Opus 5.5, 2026-12-17): defect gone, wording matches errors.ts and selectArtboardRead, no new defect; siteDocs.test.ts 7/7.

### 15g3/F-616 [P3] closed - The read cap test does not pin the boundary of the selector read

**File:** src/disk/readSlice.ts:140 (`end - start > MAX_READ_UNITS`), src/disk/readSlice.test.ts:285
**Found:** 2026-12-17 by /audit (scope: current; lenses: quality, security, performance, tests) (found by: breaker)
**Why it matters:** The only cap test uses an element of `MAX_READ_UNITS + 1` text plus its tags, so `>` changed to `>=` or to `> MAX_READ_UNITS + 10` still passes; an off-by-one would return `html` over the cap or `tooLarge` exactly at it.
**Suggested fix:** One element whose outer HTML is exactly `MAX_READ_UNITS` units returns `html`; one at `MAX_READ_UNITS + 1` returns `tooLarge`.
**Resolution:** 2026-12-17: test 'the cap is inclusive' (exactly MAX_READ_UNITS → html, +1 → tooLarge); probe `>` → `>=` fails it. P3, no re-review.

### 15g3/F-617 [P3] closed - The no-range message gives the wrong cause for a table without tbody

**File:** src/disk/errors.ts (SelectorNotFoundError no-range message), src/disk/elementSource.ts (childrenFillTags)
**Found:** 2026-12-17 by /audit (scope: current; lenses: quality, security, performance, tests) (found by: both)
**Why it matters:** `<table id="t"><tr><td>x</td></tr></table>` with `#t` gives `no-range`: parse5's implied `<tbody>` has no source location. Foster-parented children do the same. The message names "an implied end tag, a misnested tag, or text the parser moved", not an implied start tag, and tables without `tbody` are common in agent HTML. The fallback the message gives is still right.
**Suggested fix:** Name implied tags in the message ("an implied tag such as tbody or an end tag"), in the spec's quoted text and the skill if quoted there, and add a ponytail next to the `pre` one in `elementSource.ts`; one test for the table case.
**Resolution:** 2026-12-17: message names "an implied tag such as tbody" (errors.ts and the spec's quoted text; the skill does not quote causes), ponytail in elementSource.ts, test 'a table without tbody' green. P3, no re-review.

### 15g3/F-618 [P3] closed - panelRequestCopy.ts's comment lists only the old unmapped codes

**File:** src/host/panelRequestCopy.ts:35-37
**Found:** 2026-12-17 by /audit (scope: current; lenses: quality, security, performance, tests) (found by: literalist)
**Why it matters:** The comment says conflict, FIND_NOT_FOUND and FIND_AMBIGUOUS stay unmapped; the test comment was updated for the two SELECTOR codes, the source comment was not.
**Suggested fix:** Add "and SELECTOR_NOT_FOUND / SELECTOR_AMBIGUOUS (only read_artboard raises them)".
**Resolution:** 2026-12-17: comment names the two Selector codes (read of the changed lines). P3, no re-review.

### 15g3/F-619 [P3] closed - elementOwnRange's comment no longer names every caller

**File:** src/disk/artboardEdit.ts:533
**Found:** 2026-12-17 by /audit (scope: current; lenses: quality, security, performance, tests) (found by: literalist)
**Why it matters:** "The one own-range rule of delete, move and comment source" leaves out read_artboard's selector read, which now uses it through `elementSourceRange`.
**Suggested fix:** Add "and read_artboard's selector read" (rewrap to the file's width).
**Resolution:** 2026-12-17: comment names read_artboard's selector read, rewrapped (read of the changed lines). P3, no re-review.

### 15g3/F-620 [P3] closed - The paged round-trip contract test never joins two slices

**File:** src/mcp/artboardTools.contract.test.ts:1030-1071
**Found:** 2026-12-17 by /audit (scope: current; lenses: quality, security, performance, tests) (found by: literalist)
**Why it matters:** The section is far smaller than one 22,528-unit slice, so the first slice already holds the whole element; the documented join-and-cut along `nextOffset` is never exercised across a slice boundary.
**Suggested fix:** Read the slices with a `limit` below the section's length (or make the section longer than one slice), so at least two slices are joined.
**Resolution:** 2026-12-17: readSlices takes a limit; the test reads with a third of the section's length and asserts at least two slices before end, joined and cut equal html; green. P3, no re-review.

### 15g3/F-621 [P3] closed - A rewrapped ponytail comment line runs to 119 characters

**File:** src/disk/commentViews.ts:31
**Found:** 2026-12-17 by /audit (scope: current; lenses: quality, security, performance, tests) (found by: literalist)
**Why it matters:** The `MAX_PARSED_DOCUMENTS` comment wraps at about 100 characters except this line; cosmetic drift.
**Suggested fix:** Rewrap to the surrounding width.
**Resolution:** 2026-12-17: rewrapped to the surrounding width; vp check clean. P3, no re-review.

### 15g3/F-622 [P3] invalid - The website Errors list leaves out FRAME_MOVED, PICK_OUTDATED, EDIT_REFUSED and ASSET_REFUSED

**File:** docs/site/reference/mcp-tools.md:48-62
**Found:** 2026-12-17 by /audit re-review of F-615 (scope: current; lens: quality); pre-existing on `main`, not from 15g3
**Why it matters:** The page says it explains each code; four codes defined in `src/disk/errors.ts` are not listed. Some may be panel-only (`HOST_ONLY_CODES` in `agentSkill.test.ts`), in which case the gap is smaller than four.
**Suggested fix:** Check which of the four an MCP tool can return; add a bullet for those, in the page's voice. A `/fix` of its own, outside 15g3.
**Resolution:** 2026-12-17: invalid. All four are in `HOST_ONLY_CODES` (`src/mcp/agentSkill.test.ts:96`): panel-only, no MCP tool returns them, so the page's Agent-facing Errors list is right to leave them out.
