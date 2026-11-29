# Feature: Disk schemas

**From build-plan:** feature 11g4
**Build attempt:** 1
**Branch:** feature/disk-schemas
**Status:** verified

## Goal

The last 11g slice: `canvas.json` is parsed by one `zod/mini` schema with `CanvasFrame` /
`CanvasLayout` inferred from it (no hand type beside a hand guard), `Comment` is inferred from the
`comments.json` schema that already exists, and the two deliberate silent paths on disk reads (a
corrupt manifest read as missing, a corrupt or unreadable meta read as missing) log the file and
the reason before they swallow. Research change 6 of `blueprint/reference/11g-zod-boundaries.md`;
D3 (`comments.json` reads stay lenient) holds. Every error code, message and on-disk byte stays the
same. The observable changes are the new stderr lines, and every `logStderr` line (and every
`logDiskError` cause line) now being one safe line: whitespace, control and format characters
collapse to one space, trimmed (Audit fixes).

## In scope

1. **`canvas.json` schema.** `src/disk/canvasLayout.ts` replaces `parseFrameId`, `parseFrameGroup`
   and `parseCanvasFrame` with three module-private `zod/mini` schemas, `frameFieldsSchema`,
   `canvasFrameSchema` and `canvasLayoutSchema` (Data / contracts). `parseCanvasLayout(value,
   pageId)` keeps its signature and its version dispatch before the schema, then `safeParse`s; a
   failure throws `CorruptCanvasError({ pageId }, { cause: parsed.error })`. Import delta: add
   `import * as z from 'zod/mini'` and `artboardIdString` (from `./parse`); drop `isFiniteNumber`
   (its last host / disk importer, so rule 05 drops it from "Chrome reused by host or disk"),
   `parseArtboardId` and `InvalidArtboardIdError`; keep `isJsonRecord` (version dispatch),
   `CorruptCanvasError`, `UnsupportedCanvasVersionError` and the `layout.ts` constants.
2. **Canvas types inferred.** `CanvasFrame = z.output<typeof frameFieldsSchema>`,
   `CanvasLayout = z.output<typeof canvasLayoutSchema>`; the hand types go. `buildFrame` stays,
   typed `(frame: CanvasFrame): CanvasFrame` (no cycle: `CanvasFrame` comes from
   `frameFieldsSchema`, not from the piped schema that calls `buildFrame`). `serializeCanvasLayout`,
   `resolveCanvasFrames` and `placeCanvasFrame` keep calling it unchanged. `CanvasPlacement` stays
   hand-typed (it is `placeFrame`'s typed input, not a disk read).
3. **One artboard-id schema.** `src/disk/parse.ts` exports its existing private `artboardIdString`
   (unchanged); `canvasLayout.ts` uses it for the frame `id`. No second id pattern anywhere.
   Audit fix F-18: `metaSchema.id` uses it too, and `parseMeta` attaches the zod error as `cause`
   to every failure (same authored error, code and message as before).
4. **`Comment` inferred.** In `src/disk/commentsFile.ts`, `export type Comment = z.output<typeof
   commentSchema>`; the hand `Comment` and `CommentReply` types go (`CommentReply` has no other
   user, so it is not re-declared), and so do the then-unused `type CommentStatus` and
   `type ReplyAuthor` imports. `ReplyAuthor` then has no user anywhere, so `src/disk/layout.ts`
   drops it (knip) and rule 05's `layout.ts` line names only `CommentStatus`. `target.styles` becomes `commentStylesSchema` (from
   `commentFields.ts`) instead of `z.record(z.string(), z.string())`, so the inferred `styles` stays
   `CommentStyles`. D3 leniency is unchanged: `preparedTarget` still drops unknown or unsafe style
   entries and clamps the pin before the schema runs, for reads and for `validateNewComment`.
   `NewComment` stays hand-typed (typed disk-lib input, not a parse). The research's "drop the
   redundant `finiteNumber` refine" is already done (none left in `commentFields.ts` /
   `commentsFile.ts`).
5. **Corrupt manifest read logs.** `readManifestFileLenient` (`src/disk/layoutFs.ts`) logs (Log
   lines) before returning `undefined` for a `CorruptManifestError`, for every caller
   (`createArtboard`, `setActiveArtboard`, `readArtboard` with an explicit id). `setActiveArtboard`
   (`src/disk/artboardFs.ts`) drops its own try/catch and calls `readManifestFileLenient` (same
   result, now logged); remove the `CorruptManifestError` import from `artboardFs.ts` if nothing
   else there uses it. Its `ponytail:` comment moves onto `readManifestFileLenient`, reworded:
   "a corrupt manifest reads as missing; callers that write (createArtboard, setActiveArtboard)
   then overwrite it and drop its lastExport (git can restore it). Logs on every such read.
   Upgrade path: keep a .bak copy before overwriting; log once per path and mtime."
6. **Corrupt meta read logs.** `readStoredMeta` (`src/disk/layoutFs.ts`), on the tolerant branch
   only (an `isBenignMetaParseError`: `SyntaxError`, `CorruptMetaError` or
   `InvalidArtboardIdError` from `parseMeta`, with `rejectUnparsable` false), logs (Log lines)
   before returning `undefined`. The strict branch (`rejectUnparsable: true`) adds no line: it
   throws, and the caller's boundary logs it. An `id` mismatch (`meta.id !== artboardId`) is not
   the tolerant branch: it throws in both modes, unchanged, and is logged by item 7 when the list
   swallows it. Add `// ponytail: logs on every read of a corrupt meta (each list, refresh or
   read); upgrade path: log once per path and mtime.` next to this log.
7. **Unreadable meta in the list logs.** `scanArtboardFiles` (`src/disk/canvasView.ts`), in its
   existing `DiskError` / `CorruptMetaError` catch, logs (Log lines) before `pushUnreadableMeta`.
   It covers what `readStoredMeta` throws in tolerant mode (an `id` mismatch, a symlinked or
   unreadable meta). A corrupt-JSON meta is logged by item 6 and returns `undefined`, so no line is
   printed twice for one read. `exportArtboard` runs this scan before its strict read, so export
   over a corrupt meta prints item 6's line once, then throws `CORRUPT_META` as today.
8. **Docs.** Rule 05 catalog: `parse.ts` also exports the one artboard-id schema `artboardIdString`;
   `canvasLayout.ts` → "`canvas.json` schema (zod/mini, types inferred), parse and frame
   placement"; `layout.ts` drops `ReplyAuthor` (item 4); "Chrome reused by host or disk" drops
   `isFiniteNumber` (item 1); `artboardFs.ts` names `readArtboard` / `readArtboardWithStoredMeta`
   (Audit fixes). Rule 04's parser list already names `canvasLayout.ts`: no change.

## Out of scope

- Any change to error codes, messages, the error classes, or the serialized bytes of
  `canvas.json`, `comments.json`, manifests or metas.
- Rejecting unknown keys in `canvas.json` frames or `comments.json` (D1 is wire-only; disk stays
  `z.object`, which strips them, as today).
- Changing `logStderr` beyond one safe line per call (F-14, F-20, F-23, F-28), or `logDiskError`
  beyond its one-line cause (F-32) and its never-throws guard (F-33); routing disk-lib logs to the host's Output channel (existing `ponytail:`
  on `logStderr`).
- De-duplicating repeated log lines (the `ponytail:` comments name the upgrade).
- `metaSchema`'s `z.catch(viewport, …)` (research: skipped on purpose), `NewComment`,
  `CanvasPlacement`, `savedState`, any webview or MCP file. No Agent skill change: no tool, arg,
  error code, limit, sandbox or CSP changes.
- `blueprint/context/system-map.md`: no process, message or disk-write flow changes.

## Build loop

`workflow.stepReview: feature`: build all steps, then one review at the end. Checkpoint commits are
disabled; `/complete` makes the one feature commit. Run `pnpm test` after each step and
`pnpm verify` once at the end. No browser tests: nothing in the chrome or frame changes.

## Build steps

1. [x] **Canvas schema + inferred types.** Items 1-3; tests C1-C3.
   Done when: `canvasLayout.ts` has no hand `CanvasFrame` / `CanvasLayout` type and no
   `parseFrameId` / `parseFrameGroup` / `parseCanvasFrame`; `parse.ts` exports `artboardIdString`;
   C1-C3 pass; every existing test in `src/disk` (notably `canvasLayout.test.ts`,
   `canvasView.test.ts`, `artboardFs.test.ts`, `handoff.test.ts`) and
   `src/mcp/artboardTools.test.ts` passes unchanged; `pnpm check` is clean.
2. [x] **`Comment` inferred.** Item 4.
   Done when: `commentsFile.ts` has no hand `Comment` / `CommentReply` type and no `CommentStatus`
   / `ReplyAuthor` import; `target.styles` is `commentStylesSchema`; `commentsFile.test.ts`
   "unknown fields, bad styles, oversize pin and upper-case hashes load" and every
   `comments.test.ts` test pass unchanged; `pnpm check` is clean with `commentViews.ts`,
   `commentPrompt.ts` and `comments.ts` unchanged (`exactOptionalPropertyTypes` is off, so the
   inferred `targetFingerprint?: string | undefined` matches the hand type; if a consumer still
   fails, adjust `orderedComment` only).
3. [x] **Read logs.** Items 5-7; tests A1-A4.
   Done when: A1-A4 pass; `artboardFs.test.ts` "corrupt manifest does not block create or explicit
   read", "corrupt manifest still fails list and default read" and "an unparsable or foreign-id
   meta reads as defaults and the next update rewrites it" still pass (with a stderr spy added,
   assertions unchanged).
4. [x] **Docs + verify.** Item 8; `pnpm verify` green.
   Done when: rule 05 names `artboardIdString` and the new `canvasLayout.ts` wording;
   `pnpm verify` passes (baseline on `7f67aac`: 949 tests in 79 files, plus the new tests).

## Files / areas

- `src/disk/canvasLayout.ts`, `src/disk/canvasLayout.test.ts`
- `src/disk/parse.ts` (exports `artboardIdString`; `parseMeta` causes, Audit fixes F-18)
- `src/disk/commentsFile.ts`
- `src/disk/layoutFs.ts`, `src/disk/artboardFs.ts`, `src/disk/canvasView.ts`
- `src/disk/artboardFs.test.ts` (A1-A4 and the stderr spies)
- `src/disk/layout.ts` (drops `ReplyAuthor`, item 4)
- `.claude/rules/05-single-job.md`
- Audit fixes: `src/disk/errors.ts` + `errors.test.ts`, `src/disk/comments.ts` + `comments.test.ts`,
  `src/disk/exportFs.ts`, `src/disk/handoff.test.ts`, `src/disk/canvasView.test.ts`,
  `src/mcp/artboardTools.contract.test.ts`, `src/mcp/commentTools.contract.test.ts`,
  `.claude/rules/08-svelte-chrome.md` (`toOneLine` wording), `src/webview/frame/frameMessages.ts`
  (`toOneLine` comment only, F-29), `src/host/hostFs.ts` + `hostFs.test.ts` (F-32, F-33)

## Data / contracts

### `canvas.json` (version 1, unchanged on disk)

```ts
// module-private in canvasLayout.ts; buildFrame is declared above canvasFrameSchema
const frameFieldsSchema = z.object({
	id: artboardIdString,                   // from parse.ts
	label: z.string(),                      // '' allowed (existing test)
	x: z.number(),                          // uncapped, as today (hostMessageGuard relies on it)
	y: z.number(),
	width: z.pipe(z.number(), z.transform(clampFrameWidth)),
	group: z.optional(z.string()),
});
export type CanvasFrame = z.output<typeof frameFieldsSchema>;
const canvasFrameSchema = z.pipe(frameFieldsSchema, z.transform(buildFrame));
const canvasLayoutSchema = z.object({
	version: z.literal(CANVAS_SCHEMA_VERSION),
	frames: z.array(canvasFrameSchema).check(
		z.refine((frames) => new Set(frames.map(({ id }) => id)).size === frames.length),
	),
});
export type CanvasLayout = z.output<typeof canvasLayoutSchema>;
```

- `buildFrame` is the one place that drops an empty `group` and fixes key order
  `id, label, x, y, width, group`; it now also runs as the schema's last step. A parsed frame
  never has a `group` key when the stored one was absent or `''`.
- The uniqueness refine does not run once an element has failed (zod v4 skips checks on an
  aborted payload, as `parse.ts`'s `lastExport.frames` already relies on), so it needs no null
  guard.
- Dispatch order in `parseCanvasLayout` (unchanged): not a record → `CORRUPT_CANVAS`; `version` not
  an integer → `CORRUPT_CANVAS`; another integer → `UNSUPPORTED_CANVAS_VERSION`; then the schema.
  A schema failure (bad id, non-string label, non-number x / y / width, non-string group, frames
  not an array, duplicate id) → `CORRUPT_CANVAS`. Its `cause` is now always the zod error (today a
  bad id carries `InvalidArtboardIdError` and a duplicate id none). The host's `logDiskError`
  reads it and appends it as one `cause:` line (F-32).
  Unknown keys on the file or a frame are stripped, not rejected (as today).
- `readCanvasLayoutFile`, `serializeCanvasLayout`, `resolveCanvasFrames`, `placeCanvasFrame`: no
  behavior change. Both types stay exported from `canvasLayout.ts`; every importer keeps its path.

### `comments.json` (unchanged on disk; D3)

- `Comment = z.output<typeof commentSchema>`; `target.styles: commentStylesSchema`
  (`z.partialRecord(z.enum(COMMENT_STYLE_KEYS), safeStyleValue)`). `filterStyles` runs first, so a
  stored unknown or unsafe style entry is still dropped, never `CORRUPT_COMMENTS`.

### Log lines (developer channel, stderr)

One `logStderr(scope, detail)` call per swallow, where `scope` is `<relative path> read` (the
path relative to the workspace root, so it starts with `.vibeboard/`, as
`workspaceLayoutFile(...).relativePath` and the joined `layout.ts` segments build it) and `detail`
is the swallowed error's `cause` when it has one, else the error itself. `logStderr` prints
`vibeboard: <scope> failed: <detail message>` on one line (`toOneLine`: each run of whitespace, control
(`\p{Cc}`) or format (`\p{Cf}`, such as bidi overrides) characters becomes one space, then the line
is trimmed, so a zod error's pretty-printed issue JSON stays on one line and no escape byte reaches
the terminal; every existing `logStderr` caller's lines are collapsed and trimmed the same way), so
each line names the
file and the reason (the `SyntaxError` text, the zod issues, the fs errno) instead of the fixed
authored text.

| Where | When | Example line |
|---|---|---|
| `readManifestFileLenient` | `CorruptManifestError` (bad JSON or schema) | `vibeboard: .vibeboard/pages/page-1/manifest.json read failed: <SyntaxError or zod message, or the authored text when the file is not an object or has no integer version>` |
| `readStoredMeta` tolerant | benign parse error (item 6) | `vibeboard: .vibeboard/pages/page-1/artboards/hero.meta.json read failed: <SyntaxError or zod message>` |
| `scanArtboardFiles` | `readStoredMeta` threw `DiskError` / `CorruptMetaError` | `vibeboard: .vibeboard/pages/page-1/artboards/hero.meta.json read failed: <errno message, or the authored mismatch message when there is no cause>` |

In `scanArtboardFiles` build the path with `artboardMetaPathSegments(page.pageId,
candidateId).join('/')`. Nothing here reaches the Agent or the panel (rule 06: absolute paths in
an errno message are fine on the developer channel only). Tests match `<file name> read failed`.

## Testing

Vitest, colocated, temp workspaces (rule 09). Stderr spy pattern from `comments.test.ts`
(`vi.spyOn(process.stderr, 'write').mockReturnValue(true)`, restored in `finally`); "lines" means
spy calls whose text contains the named substring. Twelve new tests and seven extended with a
line or format assertion, each failing if its rule is deleted; four more only gain a spy.

`src/disk/canvasLayout.test.ts`:

- **C1** "parse fixes frame key order and drops an absent or empty group": frames stored with no
  `group`, `group: ''` and `group: 'a'` parse to objects whose `Object.keys` are
  `['id','label','x','y','width']`, the same, and `['id','label','x','y','width','group']` (fails if
  `buildFrame` leaves the pipe).
- **C2** "parse strips an unknown frame key": a frame with `"z": 1` parses and the key is gone.
- **C3** "a schema failure throws CorruptCanvasError with a cause" (`label: 5`).

`src/disk/artboardFs.test.ts` (one-artboard `hero` workspace each):

- **A1** "a corrupt manifest read by create or set-active logs one line each": the manifest is
  overwritten by `{not json` before each call (`createArtboard` rewrites it), then `createArtboard`
  of a second id and `setActiveArtboard('hero')` each add exactly one `manifest.json read failed`
  line (proves the dedupe kept the log).
- **A2** "a corrupt meta read tolerantly logs one line and reads as defaults": `hero.meta.json` is
  `{`; `readArtboard({ artboardId: 'hero' })` adds exactly one `hero.meta.json read failed` line.
- **A3** "a corrupt meta read strictly throws CORRUPT_META and logs nothing": same meta,
  `readStoredMeta(page, 'hero', { rejectUnparsable: true })` rejects with `CorruptMetaError`, zero
  lines.
- **A4** "meta id mismatch reads as corrupt meta" (extended): its `listArtboards` call adds exactly
  one `hero.meta.json read failed` line.
- "a null or bad-id meta logs the zod reason under the right meta path" (F-18, F-26): a `null`
  meta logs one line under the right path with `"expected": "object"`, never `Artboard ""`; a
  `{"id":"bad id"}` meta logs one line with the zod regex issue at path `["id"]`, never the
  `InvalidArtboardIdError` text (fails if `parseMeta` drops that cause).
- "listArtboards keeps other ids when one meta is a symlink" (extended, F-13): one line.
- Spy only (F-13, assertions unchanged): "corrupt manifest does not block create or explicit read",
  "corrupt manifest still fails list and default read", "an unparsable or foreign-id meta reads as
  defaults and the next update rewrites it".

Audit-fix tests elsewhere:

- `src/disk/errors.test.ts` "logStderr prints a multi-line zod error on one line" (F-14; plus a
  200k-space run, F-20, a non-string message, F-23, and ESC / CR / tab / BEL bytes, F-28).
- `src/disk/comments.test.ts` "a corrupt meta labels the comment by its id and logs one read failed
  line" (F-12).
- `src/disk/handoff.test.ts` "status over a corrupt active meta logs one read failed line" (F-12);
  "read failures write no handoff leaf and keep their codes" and "unparsable or invalid meta fails
  export with CORRUPT_META and writes nothing" (extended, F-13: one line per export).
- `src/disk/canvasView.test.ts` "unreadable meta maps generation to 0 and keeps the active flag"
  (extended, F-13: one line from the scan); "an unreadable meta logs its errno once from the list"
  (F-27, new; `chmod 0o000`, skipped as root): one line containing `EACCES`, so it fails if the
  scan logs the `DiskError` instead of its `cause`.
- `src/mcp/commentTools.contract.test.ts` "a comment id on no page keeps the plain
  COMMENT_NOT_FOUND text past a corrupt page" (extended: two `page page-3 comments lookup failed`
  lines, one per lookup; pre-existing noise).
- `src/mcp/artboardTools.contract.test.ts` "CORRUPT_META results still carry artboardId and name the
  page meta path" (spy only, F-13).
- `src/host/hostFs.test.ts` "logDiskError appends an Error cause’s message, and nothing for a
  non-Error cause" (extended, F-32): a multi-line cause message prints as one `cause:` line;
  "logDiskError never throws on a cause whose message getter throws" (F-33, new).

No browser tests, no gallery.

## Audit fixes (F-12 to F-34)

Decided after the 2026-11-28 audit; results, error codes, messages and on-disk bytes still do not
change.

- **One meta read per call (F-12).** `readArtboard` is now a thin wrapper over
  `readArtboardWithStoredMeta` (`artboardFs.ts`), which also returns the stored meta it read
  (`undefined` when missing or corrupt). `addComment` takes its comment label title from that
  stored meta instead of a second `readStoredMeta` (the label still falls back to the frame id when
  the meta is missing or corrupt, never to the default title). `scanArtboardFiles` takes an
  optional `knownMeta: { artboardId, meta }`, which `readHandoffStatus` passes for the active
  artboard it already read, so the scan does not read that meta again. One `handoff_status` or
  add-comment call over a corrupt meta prints one `read failed` line.
- **One safe line per log call (F-14, F-20, F-23, F-28).** `logStderr` (`errors.ts`) prints
  `toOneLine(message, message.length)`, reusing the one prompt line from `frameMessages.ts` (rule 05
  "Chrome reused by host or disk"; rules 05 and 08 now call it the one prompt and log line): every
  run of whitespace, control (`\p{Cc}`: ESC / ANSI, CR, tab, newline) and format (`\p{Cf}`)
  characters becomes one space, then the line is trimmed; the cap is the message length, so nothing
  is cut. One character class with `+` is linear (200k spaces: under 1 ms; 12M characters: under
  1 s), unlike `/\s*\n\s*/g` or `/[^\S\n]*\n\s*/g`, which backtrack quadratically on a long
  whitespace run (200k spaces: ~30 s). Interior whitespace runs now collapse too. The message is
  `String(...)`-ed first, so an `Error` whose `message` is not a string still prints (F-23); a
  JSON `SyntaxError` quoting a corrupt file can no longer put escape bytes on the terminal (F-28).
- **The tolerant meta line names the reason (F-18).** `parseMeta` (`parse.ts`) runs `metaSchema`
  first (its `id` is now `artboardIdString`, so a bad id is a zod issue too); on failure it throws
  the same authored error as before (not an object → `CorruptMetaError` with `artboardId: ''`; bad
  id → `InvalidArtboardIdError`; else `CorruptMetaError` with the stored id), now always with the
  zod error as `cause`. `readStoredMeta` logs that cause, so a `null` / `[]` / bad-id meta logs the
  zod issues under the right meta path, never `Artboard ""` or the id-arg text. Thrown codes,
  messages and parsed values are unchanged.
- **Clean `pnpm test` (F-13).** Every test that reaches a log path spies stderr (restored in
  `finally`); where the count says something (the scan path, export over a corrupt meta, status,
  add comment) it asserts exactly one line.
- **Kept comments in `canvasLayout.ts` (F-17):** `z.number()` already rejects ±Infinity (why no
  finite check), and the version dispatch runs before the schema because `z.literal` would report
  another version as corrupt, not unsupported. "Unknown keys are stripped" was cut.
- **Manifest log row (F-22):** `parseManifest` throws without a cause for a non-object or a
  non-integer `version`, so that line prints the authored text (Log lines table); no code change.
- **`scanArtboardFiles` ponytail (F-24)** reworded: only a symlinked or foreign-id meta reaches that
  catch (`read_artboard` still errors on it); a corrupt meta reads as defaults.
- **One-line cause in the Output channel (F-32).** A `CorruptCanvasError` now carries the zod error
  as `cause`, which `logDiskError` (`src/host/hostFs.ts`) appends on each refresh; it now appends
  `toOneLine(cause message)` after the same `\n  cause: ` prefix (stack unchanged), so a bad
  `canvas.json` logs one cause line, not a multi-line JSON list. Rules 05 and 08 name
  `logDiskError` as a `toOneLine` user; the `toOneLine` comment says prompt or log line (F-29).
- **`logDiskError` never throws (F-33).** Its body sits in the same `try` / `catch` shape as
  `logStderr`, with a `ponytail:` naming the dropped line (a throwing `message` getter or a
  `message` `String()` cannot convert) and the upgrade path (fall back to the scope alone).
- **`logStderr` ponytail (F-34)** names the real Output channel, `Vibeboard` (`extension.ts`
  `createOutputChannel`), not "Cursor Design".
- **Pre-existing noise:** the cross-page comment lookup test spies stderr and asserts its two
  `page page-3 comments lookup failed` lines, so `pnpm test` prints neither.
- **Other kept comments (F-19):** `logStderr`: why one line (a zod message is multi-line JSON) and
  why no control bytes (a `SyntaxError` quotes the corrupt file); `parseMeta`: every failure carries the zod issues as `cause`, the reason
  the tolerant read logs. The `readArtboardWithStoredMeta` and `knownMeta` comments were cut (they
  restated the name and rule 05); rule 05 says one call reads a meta once.
- New tests: `errors.test.ts` "logStderr prints a multi-line zod error on one line" (also a
  200k-space run, which times out under a quadratic regex, a non-string message and control bytes);
  `artboardFs.test.ts` "a null or bad-id meta logs the zod reason under the right meta path";
  `canvasView.test.ts` "an unreadable meta logs its errno once from the list";
  `comments.test.ts` "a corrupt meta labels the comment by its id and logs one read failed line";
  `handoff.test.ts` "status over a corrupt active meta logs one read failed line".

## Notes for the AI

- zod/mini only (lint bans classic `zod`); namespace import `import * as z from 'zod/mini'`
  (`zodImports.test.ts`).
- `canvasLayout.ts` is not imported by the webview or the frame runtime (only a comment in
  `hostMessageGuard.ts` names it), so zod here adds nothing to `chrome.js` or the runtime IIFE.
  `dist/mcp.js` and `dist/extension.js` already bundle zod/mini.
- `logStderr` never throws. In the extension host these lines land in the Extension Host log, not
  the Output channel (existing `logStderr` ponytail).
- 11g4 is the last 11g child: `/complete` also checks the 11g parent line.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":24751,"specSha256":"ac8b10ff0d0c8339dc90b8c0acbc0cd0a438b1334b244a237ea43e59bea0084d","branch":"refs/heads/feature/disk-schemas","head":"7f67aacd3efc656c0ffb9f27eb37c470e4134a09","baseRef":"refs/heads/main","baseCommit":"7f67aacd3efc656c0ffb9f27eb37c470e4134a09","sourceTree":"e89dfbbaea922cc452ad94824de79b34bb40906d","landing":"local-merge","absentOptional":[]} -->

## Findings

### 11g4/F-12 [P3] closed - One handoff_status or add-comment call logs the same corrupt meta twice

**File:** src/disk/exportFs.ts:322, src/disk/comments.ts:141
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `readHandoffStatus` reads the active meta leniently, then `scanArtboardFiles` reads it again; `addComment` reads it in `readArtboard`, then `readStoredMeta` again. Each tolerant read now logs, so one call prints two identical `read failed` lines (probe: 2 lines for `readHandoffStatus` over `{`). Spec item 7 promises one line per read path.
**Suggested fix:** Drop the second meta read: in `addComment` reuse the title `readArtboard` already read; in `readHandoffStatus` take the active meta from the scan when it runs, or read it once and pass it on. Add a one-line-count assertion.
**Resolution:** `readArtboard` wraps the new `readArtboardWithStoredMeta` (also returns the stored meta), which `addComment` uses for its label title; `readHandoffStatus` passes the active meta it read into `scanArtboardFiles` as `knownMeta`. One line per call, asserted in `comments.test.ts` and `handoff.test.ts`; results unchanged. Closed 2026-11-28 by /audit re-review (breaker + literalist): repaired code re-examined, defect gone, no new defect from the repair.

### 11g4/F-13 [P3] closed - `pnpm test` prints new `read failed` noise from unspied tests

**File:** src/disk/canvasView.test.ts, src/disk/handoff.test.ts, src/disk/artboardFs.test.ts, src/mcp/artboardTools.contract.test.ts
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** ~8 new stderr lines (one a 26-line zod issue array) from tests that reach the new log paths without a spy; the spec's intent is clean test output.
**Suggested fix:** Wrap those tests in the same stderr spy (restored in `finally`) and assert the expected line count, which also covers item 7's scan path.
**Resolution:** Stderr spies (restored in `finally`) added to the logging tests in `canvasView.test.ts`, `handoff.test.ts`, `artboardFs.test.ts` (symlinked meta) and `artboardTools.contract.test.ts`, with one-line count assertions on the scan, export and status paths; `pnpm test` prints no `read failed` line. Closed 2026-11-28 by /audit re-review (breaker + literalist): repaired code re-examined, defect gone, no new defect from the repair.

### 11g4/F-14 [P3] closed - Zod causes log as multi-line JSON

**File:** src/disk/layoutFs.ts:262, src/disk/layoutFs.ts:333, src/disk/canvasView.ts:207
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** `logStderr` prints `error.message`; a zod error's message is pretty-printed JSON, so one corrupt meta or manifest spans ~25 lines in the MCP stderr / Extension Host log.
**Suggested fix:** Log one line per swallow (e.g. collapse the zod issues to `path: message` pairs, or flatten newlines once where the detail is formatted). Record the decision in the spec, since `logStderr` was out of scope.
**Resolution:** `logStderr` collapses newlines (and surrounding whitespace) in the message to one space, so every call prints one line; covered by `errors.test.ts` with a real zod error. Recorded in the spec's Audit fixes. Closed 2026-11-28 by /audit re-review (breaker + literalist): repaired code re-examined, defect gone, no new defect from the repair. (Superseded by F-28: `logStderr` now runs `toOneLine(String(message), message.length)`; no split.)

### 11g4/F-15 [P3] closed - Rule 05 still lists `isFiniteNumber` as chrome reused by host or disk

**File:** .claude/rules/05-single-job.md:53
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `canvasLayout.ts` no longer imports it; only `src/webview/savedState.ts` does. The owner catalog now points agents at a host/disk reuse that no longer exists.
**Suggested fix:** Drop `isFiniteNumber` from the "Chrome reused by host or disk" line.
**Resolution:** Dropped `isFiniteNumber` from rule 05's "Chrome reused by host or disk" line (only `src/webview/savedState.ts` imports it). Closed 2026-11-28 by /audit re-review (breaker + literalist): repaired code re-examined, defect gone, no new defect from the repair.

### 11g4/F-16 [P3] closed - Spec drifts from shipped code: log path prefix and `ReplyAuthor` removal

**File:** blueprint/context/current-feature.md (Log lines; item 4; Files / areas), blueprint/context/current-feature-overview.md
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** The spec's example lines say `pages/page-1/...` "relative to `.vibeboard/`", but `workspaceLayoutFile().relativePath` (which the spec also prescribes) prints `.vibeboard/pages/page-1/...`. `src/disk/layout.ts` dropped the now-unused `ReplyAuthor` (knip) and rule 05 changed with it, neither listed in the spec. Code > plan: the spec must record it.
**Suggested fix:** Fix the Log lines wording and examples (and the overview's "What you will see"); add the `ReplyAuthor` removal to item 4 and `layout.ts` to Files / areas.
**Resolution:** Spec Log lines now say the path is relative to the workspace root and the examples print `.vibeboard/pages/...`; item 4, item 8 and Files / areas record the `ReplyAuthor` removal from `layout.ts` and rule 05; overview updated to match. Closed 2026-11-28 by /audit re-review (breaker + literalist): repaired code re-examined, defect gone, no new defect from the repair.

### 11g4/F-17 [P3] closed - Unauthorized comment additions in canvasLayout.ts

**File:** src/disk/canvasLayout.ts
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** New comments ("Unknown keys are stripped.", "z.number() rejects NaN and ±Infinity", a dispatch-order line) were not in the spec; the comment policy is "agents are the reader, cut hard".
**Suggested fix:** Keep only comments that say something the code does not (cut restatements); note the kept ones in the spec.
**Resolution:** Cut "Unknown keys are stripped."; kept and tightened the two why-comments (`z.number()` already rejects ±Infinity; the version dispatch runs first because `z.literal` would report another version as corrupt), noted in the spec's Audit fixes. Closed 2026-11-28 by /audit re-review (breaker + literalist): repaired code re-examined, defect gone, no new defect from the repair.

### 11g4/F-18 [P3] closed - Tolerant meta log shows our authored message instead of the reason

**File:** src/disk/layoutFs.ts:333
**Found:** 2026-11-28 by /audit re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** `parseMeta` throws without a `cause`, so `error.cause ?? error` logs the authored text. Meta `null` / `[]` logs `Artboard "" meta is invalid. Restore .../artboards/.meta.json ...` (wrong id, nonexistent path, Agent-directed advice); meta `{"id":"bad id"}` logs a tool-argument message. Spec Log lines: each line names the reason, not the fixed authored text. No test covers it.
**Suggested fix:** Log a detail that names the real reason and the right artboard (e.g. reuse the `CorruptMetaError({ pageId, artboardId }, { cause: error })` wrap the strict branch builds, or give `parseMeta`'s errors a cause); add one test for the `null` meta line.
**Resolution:** `parseMeta` now runs `metaSchema` first (`id: artboardIdString`) and throws the same authored errors, always with the zod error as `cause`, so the tolerant log names the zod reason under the right meta path; new `artboardFs.test.ts` test for a `null` meta. Recorded in the spec's Audit fixes. Closed 2026-11-28 by /audit re-review round 3 (breaker + literalist): differential fuzz of parseMeta vs main identical except the new cause; logStderr linear; defect gone, no new defect from the repair.

### 11g4/F-19 [P3] closed - New comments unrecorded and rule 05 overstates the F-12 guarantee

**File:** src/disk/artboardFs.ts:339, src/disk/canvasView.ts:142, src/disk/errors.ts:467, .claude/rules/05-single-job.md
**Found:** 2026-11-28 by /audit re-review (scope: current; lens: all) (found by: both)
**Why it matters:** Three new why-comments are not in the spec's Audit fixes; the `artboardFs.ts` one repeats rule 05. Rule 05 says `readArtboardWithStoredMeta` exists "so a caller never reads a meta twice", but separate calls still read and log the same meta once each.
**Suggested fix:** Cut the comments that restate code or the catalog; record the kept ones in the spec; reword rule 05 to "one call reads a meta once".
**Resolution:** Cut the `readArtboardWithStoredMeta` and `knownMeta` comments; kept the `logStderr` (one line, split not regex) and `parseMeta` (cause) why-comments, recorded in the spec's Audit fixes; rule 05 now says one call reads a meta once. Closed 2026-11-28 by /audit re-review round 3 (breaker + literalist): differential fuzz of parseMeta vs main identical except the new cause; logStderr linear; defect gone, no new defect from the repair. (Superseded by F-28: `logStderr` now runs `toOneLine(String(message), message.length)`; no split.)

### 11g4/F-20 [P3] closed - `logStderr` newline collapse is quadratic on long whitespace runs

**File:** src/disk/errors.ts:467
**Found:** 2026-11-28 by /audit re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** `/\s*\n\s*/g` backtracks on whitespace runs without a newline: 50k spaces took ~1 s (probe). No realistic input today, but the log path must never stall the MCP process.
**Suggested fix:** Use a linear form such as `/[^\S\n]*\n\s*/g` and add the long-run case to the existing `errors.test.ts` test.
**Resolution:** `logStderr` collapses newlines by split / trim / filter / join, which is linear (the suggested `/[^\S\n]*\n\s*/g` is still quadratic: 200k spaces ~30 s). `errors.test.ts` adds a 200k-space case that times out under the old regex. Closed 2026-11-28 by /audit re-review round 3 (breaker + literalist): differential fuzz of parseMeta vs main identical except the new cause; logStderr linear; defect gone, no new defect from the repair. (Superseded by F-28: `logStderr` now runs `toOneLine(String(message), message.length)`; no split.)

### 11g4/F-21 [P3] closed - Spec Testing section and scope lag the audit fixes

**File:** blueprint/context/current-feature.md (Testing; In scope item 3 / Data / contracts)
**Found:** 2026-11-28 by /audit re-review round 3 (scope: current; lens: all) (found by: literalist)
**Why it matters:** Testing still says "Seven new or extended tests" (four more exist, plus F-13 spies); A1-A4 labels do not name the real tests; A1 omits that the manifest is re-corrupted before `setActiveArtboard` (create rewrites it); the `metaSchema.id` -> `artboardIdString` and `parseMeta` cause change appear only in Audit fixes, not item 3 / Data.
**Suggested fix:** Update the Testing count and list with real test names, add "re-corrupted before each call" to A1, add one clause to item 3 or the Data block for `metaSchema.id` and `parseMeta`'s cause.
**Resolution:** Testing now counts ten new, six extended and four spy-only tests and names each by its real title (C1-C3, A1-A4 mapped, plus the audit-fix tests and spies); A1 says the manifest is re-corrupted before each call; item 3 records `metaSchema.id` = `artboardIdString` and `parseMeta`'s zod cause. Closed 2026-11-28 by /audit re-review round 4 (breaker + literalist): repaired text and code re-examined, defect gone, no new defect from the repair. (Counts later grew with F-26, F-27, F-32, F-33; the spec Testing section holds the current numbers.)

### 11g4/F-22 [P3] closed - Manifest log prints authored text for non-object or bad-version manifests

**File:** src/disk/layoutFs.ts:262, src/disk/parse.ts (parseManifest)
**Found:** 2026-11-28 by /audit re-review round 3 (scope: current; lens: all) (found by: breaker)
**Why it matters:** `parseManifest` throws `CorruptManifestError` without a cause when the value is not a record or `version` is not an integer, so a `null`, `[]` or `{"version":"1"}` manifest logs the authored "Artboard manifest is invalid..." text, while the spec's Log lines row promises the SyntaxError or zod message. Path is right; developer channel only.
**Suggested fix:** Amend the spec's manifest row: "or the authored text when the file is not an object or has no integer version", matching the `scanArtboardFiles` row (no code change).
**Resolution:** Spec Log lines manifest row now says "or the authored text when the file is not an object or has no integer version"; no code change. Closed 2026-11-28 by /audit re-review round 4 (breaker + literalist): repaired text and code re-examined, defect gone, no new defect from the repair.

### 11g4/F-23 [P3] closed - `logStderr` drops the whole line when an Error's message is not a string

**File:** src/disk/errors.ts:470
**Found:** 2026-11-28 by /audit re-review round 3 (scope: current; lens: all) (found by: breaker)
**Why it matters:** `message.split` throws on a non-string `message`, the catch swallows it, and the line is lost (`main` printed it). Unreachable today, but a logger must not lose lines.
**Suggested fix:** `String(error.message)` before splitting; cover it in `errors.test.ts`.
**Resolution:** `logStderr` `String(...)`s the message before splitting, so a non-string `message` still prints; `errors.test.ts` covers it. Closed 2026-11-28 by /audit re-review round 4 (breaker + literalist): repaired text and code re-examined, defect gone, no new defect from the repair. (Superseded by F-28: `logStderr` now runs `toOneLine(String(message), message.length)`; no split.)

### 11g4/F-24 [P3] closed - Pre-existing ponytail in canvasView.ts overstates read_artboard failing on unreadable metas

**File:** src/disk/canvasView.ts:208
**Found:** 2026-11-28 by /audit re-review round 3 (scope: current; lens: all) (found by: breaker)
**Why it matters:** The comment says "read_artboard still errors on it"; that holds only for a foreign-id or symlinked meta, not a corrupt one (which reads as defaults). The comment sits on the line this feature changed.
**Suggested fix:** Reword to name the foreign-id / symlinked case.
**Resolution:** The `scanArtboardFiles` ponytail now names only a symlinked or foreign-id meta (`read_artboard` still errors on it) and says a corrupt meta reads as defaults. Closed 2026-11-28 by /audit re-review round 4 (breaker + literalist): repaired text and code re-examined, defect gone, no new defect from the repair.

### 11g4/F-25 [P3] closed - Spec Files / areas omits commentTools.contract.test.ts

**File:** blueprint/context/current-feature.md (Files / areas)
**Found:** 2026-11-28 by /audit re-review round 4 (scope: current; lens: all) (found by: literalist)
**Why it matters:** `src/mcp/commentTools.contract.test.ts` is in the diff and the Testing list but not in Files / areas.
**Suggested fix:** Add it to the "Audit fixes" Files / areas bullet.
**Resolution:** Added `src/mcp/commentTools.contract.test.ts` (and the rule 08 wording change) to the spec's Files / areas audit-fixes bullet. Closed 2026-11-28 by /audit re-review round 5 (breaker + literalist): mutation probes caught, defect gone, no new defect from the repair.

### 11g4/F-26 [P3] closed - parseMeta's bad-id branch cause is untested

**File:** src/disk/parse.ts:149
**Found:** 2026-11-28 by /audit re-review round 4 (scope: current; lens: all) (found by: breaker)
**Why it matters:** Mutation `new InvalidArtboardIdError(storedId)` (no cause) passes every test; a bad-id meta would again log the authored id text F-18 removed.
**Suggested fix:** Extend "a null meta logs the zod reason under the right meta path" with a meta `id: 'bad id'`: one line under `hero.meta.json`, contains the zod pattern issue, not the InvalidArtboardIdError text.
**Resolution:** Extended the test (now "a null or bad-id meta logs the zod reason under the right meta path") with a `{"id":"bad id"}` meta: one `hero.meta.json` line with the zod regex issue at `["id"]`, no `InvalidArtboardIdError` text; it fails when `parse.ts` drops that cause. Closed 2026-11-28 by /audit re-review round 5 (breaker + literalist): mutation probes caught, defect gone, no new defect from the repair.

### 11g4/F-27 [P3] closed - scanArtboardFiles' `cause ?? error` log detail is untested

**File:** src/disk/canvasView.ts:213
**Found:** 2026-11-28 by /audit re-review round 4 (scope: current; lens: all) (found by: breaker)
**Why it matters:** Mutation to log `error` passes every test (tests only count lines); the cause differs only for an errno DiskError.
**Suggested fix:** One case with an unreadable meta (`chmod 0o000`, skipped as root like existing chmod tests) asserting the line contains `EACCES`.
**Resolution:** New `canvasView.test.ts` "an unreadable meta logs its errno once from the list" (`chmod 0o000`, skipped as root): one line containing `EACCES`; it fails when the scan logs `error` instead of `error.cause ?? error`. Closed 2026-11-28 by /audit re-review round 5 (breaker + literalist): mutation probes caught, defect gone, no new defect from the repair.

### 11g4/F-28 [P3] closed - Log detail can carry control or ANSI escape characters onto stderr

**File:** src/disk/errors.ts (logStderr)
**Found:** 2026-11-28 by /audit re-review round 4 (scope: current; lens: all) (found by: breaker)
**Why it matters:** A JSON SyntaxError message quotes a snippet of the corrupt file, so control or ANSI escape bytes from a workspace file can reach the developer terminal / log (pre-existing on main for other callers; this feature adds more file-derived lines). Unverified in a probe.
**Suggested fix:** In `logStderr`'s existing one-line pass, replace control characters (`\p{Cc}`) with spaces, keeping it linear; add the case to `errors.test.ts`.
**Resolution:** `logStderr` now prints `toOneLine(message, message.length)` (the existing linear helper from `frameMessages.ts`): control, format and whitespace runs become one space; `errors.test.ts` adds an ESC / CR / tab / BEL case. 200k spaces and 12M characters stay fast; recorded in the spec's Audit fixes. Closed 2026-11-28 by /audit re-review round 5 (breaker + literalist): mutation probes caught, defect gone, no new defect from the repair.

### 11g4/F-29 [P3] closed - `toOneLine` comments still call it prompt-only

**File:** src/webview/frame/frameMessages.ts:136-141
**Found:** 2026-11-28 by /audit re-review round 5 (scope: current; lens: all) (found by: literalist)
**Why it matters:** The comment says "One Agent-prompt line ..."; since F-28 `logStderr` also uses it and rules 05 / 08 call it "the one prompt and log line".
**Suggested fix:** "One prompt or log line of at most `cap` ..."; keep the bidi sentence.
**Resolution:** The `toOneLine` comment now reads "One prompt or log line of at most `cap` ..." and the bidi sentence says "a pasted prompt or log" (comment only). Closed 2026-11-28 by /audit re-review round 6 (breaker + literalist): repair re-examined (F-32 revert probe caught), defect gone, no new defect from the repair.

### 11g4/F-30 [P3] closed - Spec Goal, Out of scope and Log lines lag the final `logStderr`

**File:** blueprint/context/current-feature.md (Goal, Out of scope, Log lines), blueprint/context/current-feature-overview.md (Out)
**Found:** 2026-11-28 by /audit re-review round 5 (scope: current; lens: all) (found by: literalist)
**Why it matters:** Goal says "the only observable change is new stderr lines"; Out of scope says `logStderr` changes only to one line per call; Log lines omits format (`\p{Cf}`) characters and that every existing caller's line is collapsed and trimmed. Audit fixes records it; the earlier sections contradict it.
**Suggested fix:** Reword Out of scope to "beyond one safe line per call (F-14, F-20, F-23, F-28)", add format characters to Log lines, drop "only" from Goal (name the one-line effect on existing lines), same in the overview.
**Resolution:** Spec Goal names both observable changes (new stderr lines, every `logStderr` / `logDiskError` cause line one safe line); Out of scope says "beyond one safe line per call (F-14, F-20, F-23, F-28)"; Log lines names `\p{Cf}` and that existing callers' lines collapse too; overview Out and What you will see match. Closed 2026-11-28 by /audit re-review round 6 (breaker + literalist): repair re-examined (F-32 revert probe caught), defect gone, no new defect from the repair.

### 11g4/F-31 [P3] closed - Ledger Resolutions for F-14, F-19, F-20, F-23 describe an intermediate `logStderr`

**File:** blueprint/context/findings.md
**Found:** 2026-11-28 by /audit re-review round 5 (scope: current; lens: all) (found by: literalist)
**Why it matters:** They describe a split / trim / join that F-28 replaced with `toOneLine`.
**Suggested fix:** Note the supersession on each.
**Resolution:** Each of F-14, F-19, F-20, F-23 now ends with a "Superseded by F-28" note naming `toOneLine`. Closed 2026-11-28 by /audit re-review round 6 (breaker + literalist): repair re-examined (F-32 revert probe caught), defect gone, no new defect from the repair.

### 11g4/F-32 [P3] closed - Corrupt canvas cause now logs a multi-line zod list to the Output channel on each refresh

**File:** src/host/hostFs.ts:80-87, blueprint/context/current-feature.md (Data / contracts, canvas.json)
**Found:** 2026-11-28 by /audit re-review round 5 (scope: current; lens: all) (found by: breaker; confirmed by lead)
**Why it matters:** `CorruptCanvasError.cause` is now the zod error; `logDiskError` appends `cause.message` (pretty JSON) to the Output channel, so a bad `canvas.json` logs a multi-line issue list on every refresh (main: one line or none). The spec claims "no test or caller reads it", which is wrong.
**Suggested fix:** In `logDiskError`, append the cause through `toOneLine` (same as `logStderr`); fix the spec sentence to name `logDiskError`; one assertion in the existing `logDiskError` test (or a new small one).
**Resolution:** `logDiskError` appends `toOneLine(cause message)` after the same `\n  cause: ` prefix (stack unchanged); `hostFs.test.ts` asserts a multi-line cause prints one cause line; spec Data / contracts names `logDiskError` as the reader; rules 05 / 08 list it as a `toOneLine` user. Closed 2026-11-28 by /audit re-review round 6 (breaker + literalist): repair re-examined (F-32 revert probe caught), defect gone, no new defect from the repair.

### 11g4/F-33 [P3] closed - `logDiskError` can throw on an odd cause

**File:** src/host/hostFs.ts:82-91
**Found:** 2026-11-28 by /audit re-review round 6 (scope: current; lens: all) (found by: breaker)
**Why it matters:** Rule 06: logging helpers never throw. A cause whose `message` getter throws, or whose `message` is a null-prototype object, makes `logDiskError` throw (probe). Pre-existing on main; real causes (zod, fs) cannot hit it. `logStderr` in this diff already guards.
**Suggested fix:** Wrap the body in the same try/catch `logStderr` uses; one case in `hostFs.test.ts`.
**Resolution:** `logDiskError`'s body is wrapped in the `logStderr` try / catch shape with a `ponytail:`; new `hostFs.test.ts` "logDiskError never throws on a cause whose message getter throws" fails without the guard. Closed 2026-11-28 by /audit re-review round 7 (breaker + literalist): guard fuzzed over 20 inputs, revert probe caught, defect gone, no new defect from the repair.

### 11g4/F-34 [P3] closed - `logStderr` ponytail names the old "Cursor Design" brand

**File:** src/disk/errors.ts (logStderr ponytail)
**Found:** 2026-11-28 by /audit re-review round 6 (scope: current; lens: all) (found by: literalist)
**Why it matters:** Pre-existing stale brand in a function this feature changed; the product is vibeboard (rule 00).
**Suggested fix:** Say "Vibeboard Output channel" (or match the channel's real name).
**Resolution:** The `logStderr` ponytail now names the `Vibeboard` Output channel (`extension.ts` `createOutputChannel('Vibeboard')`). Closed 2026-11-28 by /audit re-review round 7 (breaker + literalist): guard fuzzed over 20 inputs, revert probe caught, defect gone, no new defect from the repair.

### 11g4/F-35 [P3] closed - Spec Out of scope contradicts the F-33 `logDiskError` guard

**File:** blueprint/context/current-feature.md:87-88, blueprint/context/current-feature-overview.md (Scope at a glance)
**Found:** 2026-11-28 by /audit re-review round 7 (scope: current; lens: all) (found by: both)
**Why it matters:** Out of scope still excluded changing `logDiskError` beyond its one-line cause, while Audit fixes adds the F-33 never-throws guard; the overview's In bullet omitted it.
**Suggested fix:** Name the F-33 guard in Out of scope and in the overview.
**Resolution:** Spec Out of scope now reads "beyond its one-line cause (F-32) and its never-throws guard (F-33)"; overview In and Out bullets name the guard. Text only. Closed 2026-11-28 by close-out review (sonnet): wording matches hostFs.ts and Audit fixes; no contradiction in spec, overview or rules 05/06/08. Its one note (Files / areas tagged hostFs as F-32 only) applied: now "(F-32, F-33)".

### F-11 [P3] invalid - Real clients may reject the 2020-12 advertised schema

**File:** src/mcp/mcpToolResult.ts
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** `$schema` draft 2020-12, `additionalProperties: false`, `maximum` 2^53-1 reach Cursor / Copilot validators; untested in a real client.
**Suggested fix:** Settle at `/check` (Cursor F5). If it bites, delete `$schema` in `zodToolInput`'s `jsonSchema()`.
**Resolution:** Re-examined 2026-11-28 by independent review (claude-opus-5-5): SDK 2.4.0 itself requests `target: 'draft-2020-12'`, and the emitted schema carries `$schema` 2020-12, `additionalProperties: false` and `maximum` 2^53-1 as described; still no real-client evidence, stays unverified until `/check`. Invalid 2026-11-29: Bombic's real Cursor run shows the client accepts the strict 2020-12 schemas ("F-11 looks good").

## Gates

- Verify: `pnpm verify` passed at completion (961 tests).
- Spec review: dual (Breaker + Literalist), both NEEDS-FIXES, applied by /feature-review-fix.
- Audit: `/audit current`, dual (breaker + literalist), plus re-review rounds 2-7 and a close-out review; 0 P0/P1; F-12..F-35 closed. F-11 (P3) invalid 2026-11-29 after Bombic's real Cursor run; archived under Findings.
- Independent review: not requested (review.md holds the stub).
- Try guide: skipped; the only observable change is new one-line stderr diagnostics on corrupt disk reads.
