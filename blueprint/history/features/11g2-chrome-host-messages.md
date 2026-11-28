# Feature: Chrome ↔ host messages

**From build-plan:** feature 11g2
**Build attempt:** 1
**Branch:** feature/chrome-host-messages
**Status:** verified

## Goal

Both directions of the chrome ↔ host webview channel are parsed once by a `zod/mini` schema, and
the TypeScript message types are inferred from those schemas instead of hand-typed beside them.
Research changes 2 and 3 of `blueprint/reference/11g-zod-boundaries.md` (decisions D1, D2) plus the
`checkedPanelMessage` half of change 7. Malformed or over-keyed messages are rejected whole, never
silently trimmed or defaulted (rule 04).

## In scope

1. **Chrome → host schema, node-free.** Move every chrome → host schema out of
   `src/host/chromeMessages.ts` into a new `src/host/chromeMessageSchema.ts` that value-imports only
   `zod/mini`, `src/disk/layout.ts`, `src/disk/commentFields.ts` and
   `src/webview/frame/frameMessages.ts`. Every object is `z.strictObject` (D1). Exports:
   `chromeMessageSchema` (no `@internal` tag: it is a real cross-module export) and
   `REQUEST_ID_PATTERN`; `requestIdField` and `pageIdField` stay private. `ChromeMessage` and every
   request type in `src/webview/hostMessages.ts` become
   `Extract<z.output<typeof chromeMessageSchema>, { type: … }>` via `import type`. Delete the
   hand-written request types and the `Flat` / `Compared` drift test.
2. **`isArtboardHash` moves to `layout.ts`** (prefix + body pattern, no node), so the schema module
   stays node-free. `hash.ts` keeps `hashHtml` / `normalizeHash` and imports the prefix from
   `layout.ts`. Every importer (`chromeMessages.ts`, `artboardTools.ts`, `parse.ts`,
   `commentsFile.ts`, `artboardEditFs.ts`) imports it from `layout.ts`; no re-export from `hash.ts`.
3. **Shared comment field rules.** New node-free `src/disk/commentFields.ts` owns the comment field
   schemas and plain object shapes (Data / contracts). `commentsFile.ts` (disk, lenient
   `z.object`), `chromeMessageSchema.ts` (`comment:create`'s selector, tagName, text) and the host →
   chrome guard (posted comments, strict) all use it; the inline twins in `chromeMessages.ts` go.
4. **`comment:create` `styles` strict:** `z.partialRecord(z.enum(COMMENT_STYLE_KEYS), safeStyleValue)`
   where `safeStyleValue = z.string().check(z.refine(isSafeStyleValue))`. An unknown key or unsafe
   value makes the message malformed (D3: fresh panel input is strict; `comments.json` reads stay
   lenient, unchanged).
5. **`artboard:edit` styles** is `z.readonly(z.array(z.strictObject({ field, value })))` with the
   existing 1..`EDIT_STYLE_FIELDS.length` distinct-field checks. Nothing downstream may sort or
   mutate it (`toArtboardEdit` / `artboardEdit.ts` only read it). A message carrying both the text
   fields and `styles` fails both variants (strict) and is malformed.
6. **`parseChromeMessage` returns zod's `safeParse` result** (`{ success: true, data } | { success:
   false, error }`). The outer `z.union([discriminatedUnion, editText, editStyles])` stays (zod
   4.6 throws when a union is nested inside `discriminatedUnion`); its failure is one top-level
   `invalid_union` issue whose `error.message` JSON carries every branch's nested issues. That
   noise is accepted for a developer log.
7. **Host → chrome guard in zod/mini.** `src/webview/hostMessageGuard.ts` exports one
   `hostMessageSchema`: `z.discriminatedUnion('type', …)` over strict objects. Every host → chrome
   type in `hostMessages.ts` is inferred from it via `import type`:
   `HostMessage = z.output<typeof hostMessageSchema>`, each message type an `Extract` by `type`,
   `PostedCanvasFrame = CanvasUpdatedMessage['frames'][number]`, `PostedPage` and `PostedComment`
   likewise. `parseHostMessage(data)` keeps its signature (`HostMessage | undefined`, never
   throws). `routeMessage` unchanged. The guard stays DOM-free.
8. **Full `comments:updated` entries.** Each posted comment is checked field by field. This ends
   rule 04's one cast exception.
9. **Behavior changes (D2):** a bad frame or page entry rejects the whole `canvas:updated` (today
   dropped silently); `comments: [null]` or any bad comment rejects the whole `comments:updated`;
   `artboard:error` without a string `message` is rejected (today it falls back to fixed copy;
   `ARTBOARD_ERROR_FALLBACK` is deleted); an unknown key on any host message rejects it. Frame
   `x` / `y` stay any finite number (MCP `place_frame`, `canvas.json` reads and auto-placement at
   `rightEdge + FRAME_GAP` are uncapped today, so a cap here would blank the canvas); `width` is
   bounded because `canvasLayout.ts` clamps it on read and on placement.
10. **The log shows the zod issue.** `checkedPanelMessage` refuses with
    `new InvalidArgsError(\`Malformed ${type} message from the panel.\`, { cause: parsed.error })`
    when the parse fails (no cause when it parses as another type). `logDiskError` appends
    `\n  cause: <cause.message>` whenever `error.cause` is an `Error`, for every caller: the
    developer channel (rule 06), intended. Zod issues carry no `input` by default, so no artboard
    HTML reaches the Output channel.
11. **Docs in the same change:** rules 02, 04, 05 (incl. the `editValues.ts` "derive from
    `EditChange`" wording), 08 catalogs; system-map "Message contract (shipped)" table, its notes
    and "Last verified" line; `coding-standards.md` ("chrome stays dependency-free" → zod/mini in
    the chrome for the host → chrome guard only); `project-overview.md` 11d line (reversed by
    11g2); `blueprint/reference/11g-zod-boundaries.md` note on the chrome-drop decision.

## Out of scope

- Frame → chrome parse, `zod` lint ban in `src/webview/**`, runtime-IIFE zod test (the guard that
  `commentFields.ts` never reaches the frame runtime arrives with it), `savedState` zoom,
  `inspectorFocus` (11g3).
- `canvasLayout.ts` / `Comment` types inferred, corrupt manifest / meta logging (11g4).
  `comments.json` read leniency is unchanged.
- Capping frame `x` / `y` at the source (MCP / disk contract change).
- Chrome → frame (`parseChromeFrameMessage`) stays a hand guard; the frame runtime gains no import.
- Any MCP tool, Agent skill or Agent-visible error code change (none needed).
- A chrome-side log channel: the chrome has no console (lint) and no log message to the host; a
  rejected host message is dropped as today.

## Build loop

`workflow.stepReview: feature` → present the whole feature for review at the end, not per step.
`checkpointCommits: disabled` → no commits per step; `/complete` makes the one feature commit.
Each step ends with `pnpm exec vp check` (typecheck + lint) and the step's Vitest files green;
`pnpm verify` and one full `pnpm test:browser` run in step 7.

## Build steps

- [x] **1. Node-free hash guard and comment field module.**
  Move `isArtboardHash` (and the `sha256:` prefix and body pattern) to `layout.ts`; update every
  importer. Create `src/disk/commentFields.ts` (Data / contracts) and switch `commentsFile.ts` to it
  with identical behavior (disk objects stay `z.object`, lenient).
  *Done when:* `commentsFile.test.ts`, `comments.test.ts`, `parse.test.ts`,
  `artboardEditFs.test.ts` and the MCP contract tests pass unchanged;
  `grep -rn "isArtboardHash.*from './hash'\|isArtboardHash.*from '../disk/hash'" src` is empty;
  `grep -n "node:" src/disk/layout.ts src/disk/commentFields.ts` is empty (the webview tsconfig
  proves it once step 4 type-imports through it).

- [x] **2. Chrome → host schema module, inferred request types, safeParse result.**
  Create `src/host/chromeMessageSchema.ts`; `chromeMessages.ts` imports it and keeps
  `parseChromeMessage` (now returning the safeParse result), the attempt guards,
  `claimedRequestId`, `commentRequestType`, `pageRequestType`, `toNewComment`, `toArtboardEdit`,
  `toPostedComment`. `checkedPanelMessage` and `openArtboardPanel.ts`
  (`result.success && result.data.type === 'artboard:ready'`) adapt. Replace the chrome → host hand
  types in `hostMessages.ts` with inferred ones, keeping the names callers use (`ChromeMessage`,
  `FramePlaceMessage`, `CommentCreateMessage`, `CommentReplyMessage`, `CommentSetStatusMessage`,
  `CommentCopyMessage`, `CommentCopyOpenMessage`, `CommentRequestMessage`, `ArtboardEditMessage`,
  `ArtboardHistoryMessage`, `PageRequestMessage`, `PageFree`, `PagePost`).
  `FramePlacement = FramePlaceMessage['base']`. `HistoryStep` stays
  `(typeof HISTORY_STEPS)[number]` (frameMessages.ts type-imports it; keeps the type cycle
  trivial). Move each deleted type's why-comment onto its schema. Delete the drift test.
  *Done when:* `pnpm exec vp check` and `svelte-check` (webview tsconfig, `types: []`) pass, proving
  the schema module and `commentFields.ts` are node-free; `chromeMessages.test.ts` reads
  `.success` / `.data` (a local helper is fine) and passes, with: the old strip case
  (`{ ...copy, extra: 1 }`) flipped to `success: false`; each valid fixture plus one unknown key →
  `success: false`; text fields + `styles` → `success: false`; `comment:create` `styles` with an
  unknown key or an unsafe value → `success: false`; a valid `comment:create` with allowed safe
  styles parses.

- [x] **3. The log shows the zod issue.**
  `checkedPanelMessage` passes the zod error as `cause`; `logDiskError` appends the cause line.
  *Done when:* a `hostFs.test.ts` case shows `\n  cause: ` plus the cause's message; a
  `panelEdit.test.ts` case sends an `artboard:edit` with an unknown key and asserts the logged
  error's `cause` is a zod error whose `message` contains that key's name; `chromeMessages.test.ts`
  and every panel test pass.

- [x] **4. Host → chrome guard in zod/mini with inferred types.**
  Rewrite `parseHostMessage` over `hostMessageSchema` (Data / contracts); replace the host → chrome
  hand types in `hostMessages.ts` with inferred ones. Fix any browser fixture
  (`tests/browser/**`, `tests/browser/gallery/states/**`, `fixtures/showcase/**`) the strict rules
  now reject (width < 120, unparseable `createdAt`, bad ids, extra keys).
  *Done when:* `hostMessageGuard.test.ts` passes with updated and new cases: a frame entry with a
  missing field or `width` outside `MIN_FRAME_WIDTH`..`MAX_FRAME_WIDTH` → whole message
  `undefined`; a frame with `x = 150000` parses; a bad page entry → `undefined`;
  `comments: [null]` → `undefined`; a comment with a bad `status`, a missing or non-boolean-non-null
  `stale`, or an unknown key → `undefined`; `artboard:error` without `message` → `undefined`;
  each message type plus one unknown key → `undefined`; every valid message still parses to an
  equal object. The comments, pins and stage browser specs pass (narrow run).

- [x] **5. Host senders round-trip through the guard.**
  In `panelOutbox.test.ts`, drive a real `createPanelOutbox` with a capturing `post` and run every
  captured message through `parseHostMessage`: `postSnapshot` (frames incl. one with `group` and
  `errorMessage`, an `artboard:error` follow-up), a replay on `markReady`, `postUiStatus`,
  `postComments` (a list from `toPostedComment` of an element comment and a page comment with
  replies and `null` flags; empty; with `error`), and each `PanelAnswer` kind. In
  `panelComments.test.ts`, `panelEdit.test.ts` and `panelPages.test.ts`, the fake `postAnswer` /
  `postComments` assert each message parses (`postComments` wrapped as `{ type:
  'comments:updated', ...list }`), so the real handlers' answers are checked.
  *Done when:* those tests pass; mutation probe: add a stray key in `toPostedComment` or in
  `flushView`'s frame spread, see red (a type error or a test failure both count), revert.

- [x] **6. Chrome → host posts checked in the browser harness.**
  `tests/browser/harness.ts` `posted()` runs every recorded post through `chromeMessageSchema`
  (`safeParse`) and throws, naming the message type and zod issue, on the first rejection. Every
  `requestsOf` / `lastRequest` / `openHarness` read goes through it.
  *Done when:* a narrow browser run of a comment-create, an edit and a frame-drag spec passes;
  probe: make the harness record `{ ...message, extra: 1 }`, see those specs fail, revert.
  `ponytail:` comment on the check: posts made after a test's last `posted()` read are not checked;
  a shared afterEach is the upgrade if that ever hides a bug.

- [x] **7. Docs and full gates.**
  Apply In scope 11. Rule 04 single source: chrome → host schema `src/host/chromeMessageSchema.ts`,
  host → chrome schema `src/webview/hostMessageGuard.ts`, types inferred in `hostMessages.ts`;
  delete the `comments:updated` exception. Rule 05: `chromeMessages.ts` line without the
  both-ways test; add `chromeMessageSchema.ts`; `layout.ts` owns `isArtboardHash`; add
  `commentFields.ts`. System-map table and notes: unknown keys reject in both directions; a bad
  entry rejects the whole `canvas:updated` / `comments:updated`; `comments:updated` entries fully
  checked; text + `styles` is malformed; `artboard:error` requires `message`.
  *Done when:* `pnpm verify` green; `frameMessages.test.ts` (system-map names vs `HostMessage` /
  `ChromeMessage`) passes; one full `pnpm test:browser` green; chrome.js and runtime IIFE sizes
  recorded in the build notes (expect chrome.js about +8 kB gzip over 72.99 kB; informational, not
  a gate).

## Files / areas

- New: `src/host/chromeMessageSchema.ts`, `src/disk/commentFields.ts`.
- Changed: `src/host/chromeMessages.ts` (+ test), `src/host/panelRequest.ts`, `src/host/hostFs.ts`
  (+ test), `src/panel/openArtboardPanel.ts`, `src/webview/hostMessages.ts`,
  `src/webview/hostMessageGuard.ts` (+ test), `src/disk/layout.ts`, `src/disk/hash.ts`,
  `src/disk/commentsFile.ts`, `src/disk/parse.ts`, `src/disk/artboardEditFs.ts`,
  `src/mcp/artboardTools.ts`, `src/host/panelOutbox.test.ts`, `src/host/panelComments.test.ts`,
  `src/host/panelEdit.test.ts`, `src/host/panelPages.test.ts`, `tests/browser/harness.ts`, browser
  fixtures under `tests/browser/**`, `tests/browser/gallery/states/**`, `fixtures/showcase/**` as
  step 4 finds.
- Docs: `.claude/rules/02-mcp-webview.md`, `04-code-conventions.md`, `05-single-job.md`,
  `08-svelte-chrome.md`; `blueprint/context/system-map.md`; `blueprint/context/coding-standards.md`;
  `blueprint/context/project-overview.md`; `blueprint/reference/11g-zod-boundaries.md`.

## Data / contracts

Wire names and fields are unchanged; only acceptance tightens.

**Chrome → host** (`chromeMessageSchema`, all `z.strictObject`): the existing field rules of
`chromeMessages.ts` carried over unchanged, with `comment:create` selector / tagName / text from
`commentFields.ts` (same rules), plus `styles` as in In scope 4–5. `REQUEST_ID_PATTERN`
(`/^[A-Za-z0-9_-]{1,64}$/`) lives in the schema module; `claimedRequestId` keeps using it.

**Host → chrome** (`hostMessageSchema`, all `z.strictObject`, discriminated on `type`). A posted
page id field (`''` or `isPageId`) is private to the guard.

| type | fields |
|---|---|
| `canvas:updated` | `pageId`: `''` or `isPageId`; `activeArtboardId`: string; `generation`: int ≥ 0; `cspNonce`: string; `frames`: array of frame; `pages`: array of page |
| frame | `id`, `label`, `hash`, `html`: string; `x`, `y`: finite number; `width`: number in `MIN_FRAME_WIDTH`..`MAX_FRAME_WIDTH`; `generation`: int ≥ 0; `canUndo`, `canRedo`: boolean; `group?`, `errorMessage?`: string |
| page | `id`: `isPageId`; `title`: string; `updatedAt`: string or `null` |
| `artboard:error` | `message`: string |
| `ui:status` | `mcpAvailable`, `handoffStale`: boolean |
| `comments:updated` | `pageId` as above; `comments`: array (max `MAX_COMMENTS`) of comment; `error?`: string |
| comment | `id` (comment id), `frameId`: string, `selector`, `tagName`, `text`, `rect` (nullable), `pin`, `body`, `isPage`, `createdAt`, `replies` (max `MAX_COMMENT_REPLIES`), with the `commentFields.ts` rules (rect / pin / reply objects strict on the wire); `status`: `COMMENT_STATUSES`; `stale`, `targetMissing`: required, boolean or `null` |
| `comment:added`, `comment:saved`, `page:saved` | `requestId`: string |
| `ui:error` | `message`: string; `requestId?`: string |
| `ui:copied` | `requestId`: string; `count`: int ≥ 0 |
| `artboard:edited` | `requestId`, `frameId`, `hash`, `html`: string; `generation`: int ≥ 0; `canUndo`, `canRedo`: boolean |

Generation floors are 0, not 1: `emptyArtboardSnapshot` and a frame without meta post 0.

**`src/disk/commentFields.ts`** (node-free: imports `zod/mini`, `layout.ts`, `frameMessages.ts`
only; `frameMessages.ts` and the frame runtime never import it): `commentIdString`,
`pickTextString`, `selectorString`, `tagNameString`, `createdAtString`, `commentBodyString`, and
the plain shapes `rectShape`, `pinShape`, `replyShape` (records of field schemas). Disk wraps them
in `z.object`, the wire in `z.strictObject`, so `comments.json` leniency for unknown keys is
unchanged.

**Errors:** chrome → host failures keep today's refusal copy (`malformedMessage` per handler) and
`ui:error { requestId }`; only the logged detail changes. Host → chrome failures are dropped by the
chrome, unchanged.

## Testing

Vitest (`pnpm test`) per step as listed; mutation probes in steps 5 and 6. Narrow browser runs in
steps 4 and 6, one full `pnpm test:browser` in step 7 (chrome-visible behavior is unchanged, so no
new browser spec and no gallery). `pnpm verify` green. No F5 needed: no CSP, registration or
Cursor-only change (zod/mini needs no `unsafe-eval`, measured in research).

## Notes for the AI

- `import type` only from webview code into `src/host/chromeMessageSchema.ts`; a value import
  would pull the chrome → host schemas into chrome.js. The webview tsconfig has `types: []`: any
  value-import chain reaching `node:` fails `svelte-check`, which is the node-free proof.
- Top-level zod schemas with `.check()` are not tree-shaken: never put a schema in `layout.ts` or
  `frameMessages.ts` (the frame runtime imports both).
- zod/mini's default issue text is "Invalid input"; chrome → host refusal copy is per handler, and
  the log carries `error.message` (JSON of the issues, nested per union branch). No per-field
  `{ error }` copy needed.
- D2 says "logged with the zod issue". The host side does (step 3). The chrome side cannot (no
  console, no log channel); it drops, as today. Record this in the 11g reference note.
- Keep each schema's why-comment (pin math, `sent` is the host's, `page:*` target `pageId`, etc.).
- Code > plan: if a build-plan detail does not fit the code, record the decision here.
- Build note (audit F-18): panel `frame:place` `x` / `y` (and `base`) are any finite number and `dragFrame` no longer clamps, matching MCP `place_frame`, `canvas.json` and the host → chrome guard; a far frame now drags and resizes in place.
- Build note (step 4 / 6): no host → chrome fixture failed the strict guard (full browser run,
  gallery and showcase checked with a temporary `parseHostMessage` probe in `postToChrome`). The
  step 6 harness check found the browser fixtures' fake frame hashes (`'sha256:test'`), which the
  chrome echoes in `artboard:edit` and `isArtboardHash` rejects: they are a real `hashHtml(...)` of a fixture string (`hashHtml('test')`, `hashHtml('new')`, ...)
  now, in every spec, the harness and the gallery scene.
- Sizes (step 7): chrome.js 227.16 kB / 72.99 kB gzip → 251.50 kB / 80.93 kB gzip (+7.94 kB gzip);
  frame runtime IIFE 35,875 B → 35,793 B, no zod.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":19469,"specSha256":"2feaa6d236b085c93ad324e6f79c188a775b55bac098e93d7d72c8732371f15b","branch":"refs/heads/feature/chrome-host-messages","head":"30b4ca48990413707842b37b755b8c78af7ace20","baseRef":"refs/heads/main","baseCommit":"810731965d494e04e970fc41213ca5e110925110","sourceTree":"daa08c7d4a16f38da445991e18342c13db642818","landing":"local-merge","absentOptional":[]} -->

## Findings

### 11g2/F-12 [P2] closed - build-plan 11d line still says no zod in the chrome bundle

**File:** blueprint/build-plan.md:97
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** 11g2 reverses 11d's "no zod in the chrome bundle"; project-overview.md:50 carries the reversal note, the build plan does not, so the plan contradicts shipped code.
**Suggested fix:** Add "(reversed by 11g2)" to the 11d line; tick 11g2 at `/complete`.
**Resolution:** Fixed: 11d line notes the 11g2 reversal; 11g2 ticks at /complete. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g2/F-13 [P3] closed - rule 05 host no-vscode list misses chromeMessageSchema

**File:** .claude/rules/05-single-job.md:41
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The new node-free schema module must stay `vscode`-free; the catalog's list does not name it.
**Suggested fix:** Add `chromeMessageSchema` to the list.
**Resolution:** Fixed: `chromeMessageSchema` added to the host no-vscode list. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g2/F-14 [P3] closed - page-id field schema repeated in the host message guard

**File:** src/webview/hostMessageGuard.ts:29
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** `z.string().check(z.refine(isPageId))` is written twice in the guard (posted page id and page entry id); a twin within one module.
**Suggested fix:** One private `pageIdField` in the guard; `postedPageId` built on it. The chrome → host copy stays private to its node-free module by spec decision.
**Resolution:** Fixed: one private `pageIdField` in the guard; `postedPageId = z.union([z.literal(''), pageIdField])`. The chrome → host copy stays private to its node-free module (spec In scope 1). Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g2/F-15 [P3] closed - redundant finite refine in commentFields

**File:** src/disk/commentFields.ts:18
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** zod 4 `z.number()` already rejects NaN and ±Infinity; the extra refine is dead weight now shipped to the chrome bundle.
**Suggested fix:** Use `z.number()`.
**Resolution:** Fixed: `commentFields.ts` uses `z.number()`. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g2/F-16 [P3] closed - build note names the wrong fixture hash form

**File:** blueprint/context/current-feature.md:261
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The note says fixtures use `hashHtml('<label>')`; they use `hashHtml('test')`, `hashHtml('new')`, etc. The archived spec would mislead.
**Suggested fix:** Say "a real `hashHtml(...)` of a fixture string".
**Resolution:** Fixed: build note names `hashHtml(...)` of a fixture string. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g2/F-17 [P3] closed - parseChromeMessage return type names zod's internal core.util namespace

**File:** src/host/chromeMessages.ts:21
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `z.core.util.SafeParseResult` is an internal path that can move on a zod minor upgrade.
**Suggested fix:** `ReturnType<typeof chromeMessageSchema.safeParse>`.
**Resolution:** Fixed: return type is `ReturnType<typeof chromeMessageSchema.safeParse>`; the unused zod type import dropped. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g2/F-18 [P3] closed - frame:place base capped while the chrome now shows uncapped frames

**File:** src/host/chromeMessageSchema.ts:48
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** A frame at x = 150000 (auto-placement or hand-edited `canvas.json`) now renders, but every drag of it is refused ("Could not move the frame") because `base` (the raw disk value) must be within ±MAX_FRAME_COORDINATE. Pre-existing on main, made reachable by 11g2's uncapped wire `x` / `y`.
**Suggested fix:** `base.x` / `base.y` any finite number (it is only compared, never written); the new `x` / `y` keep the cap.
**Resolution:** Fixed: `base` is `{ x: z.number(), y: z.number(), width }`; new test parses a base at ±150000. Re-review kept it open: a resize was still refused and `dragFrame`'s ±MAX_FRAME_COORDINATE clamp made a move jump the frame up to 50000 px. Second fix: `frame:place` `x` / `y` and `base` are any finite number (`placementShape`), `dragFrame` no longer clamps (exported canvas.html snapshot updated: clamp lines only), tests updated (`stageGeometry.test.ts` 150000 drag, `chromeMessages.test.ts` far place parses), `MAX_FRAME_COORDINATE` comment says positions are uncapped. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): move, resize and nudge at ±150000 commit in place; no other path caps a position; no new defect.

### 11g2/F-19 [P3] closed - commentsFile keeps an inline twin of commentFields' no-control-chars rule

**File:** src/disk/commentsFile.ts:107
**Found:** 2026-11-28 by /audit independent (scope: current; lens: quality)
**Why it matters:** 11g2 moved the comment field rules into `commentFields.ts` (with a private `noControlChars`), but `artboardLabelString` in `commentsFile.ts` still writes `z.refine((value) => !hasControlChars(value))` inline next to `MAX_PICK_TEXT_CHARS`. That leaves a second copy of the pick-text rule (rule 03: a twin is a bug), so the two can drift.
**Suggested fix:** `const artboardLabelString = pickTextString.check(z.minLength(1));` (same rules: max `MAX_PICK_TEXT_CHARS`, no control chars, plus non-empty), then drop the `hasControlChars` and `MAX_PICK_TEXT_CHARS` imports if nothing else needs them. No current requirement lost.
**Resolution:** Fixed: `artboardLabelString = pickTextString.check(z.minLength(1))`; unused `MAX_PICK_TEXT_CHARS` / `hasControlChars` imports dropped. `pnpm verify` green (945 tests). Closed 2026-11-28 by independent review (claude-opus-5-5, fresh subagent, target 30b4ca4): `commentsFile.ts:105` builds on `pickTextString`; a zod/mini probe confirms the chained `.check` keeps max length and the control-char rule, adds non-empty, and leaves `pickTextString` itself unchanged; no other inline copy of the pick-text rule in `src/disk`; no new defect.

## Independent review

**Status:** passed
**Target commit:** 30b4ca48990413707842b37b755b8c78af7ace20
**Base commit:** 810731965d494e04e970fc41213ca5e110925110
**Base ref:** main
**Spec hash:** 2feaa6d236b085c93ad324e6f79c188a775b55bac098e93d7d72c8732371f15b
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-opus-5-5
**Requested execution:** automatic
**Requested at:** 2026-11-28T14:53:02Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-opus-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-11-28T14:55:43Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `810731965d494e04e970fc41213ca5e110925110..30b4ca48990413707842b37b755b8c78af7ace20` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `git rev-parse HEAD` / `git merge-base main HEAD` / `shasum -a 256 blueprint/context/current-feature.md` / `git status --porcelain --untracked-files=all`: pass (HEAD = target, merge base = base, spec hash matches, only review.md and findings.md dirty; spec tracked, no snapshot)
- `pnpm exec vp test run`: pass (76 files, 945 tests)
- `pnpm exec vp check`: pass (format, lint, types)
- `node scripts/check-agent-rules.mjs`: pass
- `pnpm exec knip`: pass
- `pnpm exec knip --production`: pass
- `pnpm exec svelte-check --tsconfig ./tsconfig.webview.json --fail-on-warnings`: pass (0 errors, 0 warnings; the node-free proof for `chromeMessageSchema.ts` / `commentFields.ts`)
- `pnpm exec tsc -p tsconfig.webview-tests.json`: pass (noEmit)
- zod/mini 4.6.7 probes in a scratch dir: pass (`z.number()` rejects ±Infinity and NaN; `strictObject` optional accepts an explicit `undefined`; union `error.message` carries no `input`; `z.readonly` freezes; chained `.check` keeps earlier checks)
- `pnpm verify`, `pnpm test:browser`: unavailable (write `dist/`; out of reviewer bounds)

### Evidence

- Full delta reviewed: 48 files, `src/host/chromeMessageSchema.ts`, `src/disk/commentFields.ts`, `src/webview/hostMessageGuard.ts`, `src/webview/hostMessages.ts`, `src/host/chromeMessages.ts`, `src/host/panelRequest.ts`, `src/host/hostFs.ts`, `src/panel/openArtboardPanel.ts`, `src/disk/{layout,hash,parse,commentsFile,artboardEditFs}.ts`, `src/mcp/artboardTools.ts`, `src/webview/stageGeometry.ts`, every changed test and browser spec, rules 02/04/05/08, system-map, coding-standards, project-overview, build-plan, 11g reference.
- Every host → chrome sender traced: the only `webview.postMessage` is `openArtboardPanel.ts:41`, fed by `panelOutbox`; frames are rebuilt field by field (`postedFrameFromSnapshot`), pages come from parsed `project.json`, comments from `toPostedComment` (explicit fields, parsed disk values), so no hand-edited `comments.json` extra key reaches the strict guard; widths come from `canvasLayout`'s clamp; meta generation is `z.int() ≥ 1` or 0.
- Chrome → host `comment:create` `styles` strictness matches the chrome's own `parsePickFields` (`frameMessages.ts:300`), so no valid pick is newly refused.
- Security: page-id refine still guards every `pageId`; `artboard:edit` styles frozen and never mutated downstream; the logged zod cause carries keys, patterns and paths only, never input (Output channel, rule 06).
- Performance: one schema parse per message; per-comment field checks bounded by `MAX_COMMENTS` / `MAX_COMMENT_REPLIES`; no hot-path regression found.
- Tests: spec done-when cases present in `hostMessageGuard.test.ts`, `chromeMessages.test.ts`, `panelOutbox.test.ts` (18 posts round-trip), `panelEdit.test.ts` (stray key in the logged zod cause), `hostFs.test.ts` (cause line); browser harness checks every chrome post against `chromeMessageSchema`. No skipped or focused tests in the delta.
- F-19 re-examined at `src/disk/commentsFile.ts:105`: defect gone, no new defect.

### Findings

- None new. F-19 closed this pass. F-11 [P3] stays `unverified` (needs a real client at `/check`). No P0 or P1 is `open` or `fixed`.

### Remaining risk

- `pnpm verify` not run by the reviewer (its `vp pack` and `vp build` write `dist/`); every other Verify step was run separately and passed.
- `pnpm test:browser` (and gallery / showcase) not run by the reviewer; the strict host → chrome guard against the real chrome and the harness post check rest on the builder's recorded full run.
- The vibeboard critical-diff dual review (Opus breaker + Sonnet literalist) was not run in this Phase B: this receipt is one Opus 5.5 reviewer, matching the request's single requested model. The earlier `/audit current` pass on this work did run both.
- F-11: the 2020-12 advertised MCP schema is untested in a real Cursor / Copilot client.
- Blueprint dashboard activity (`run.json`) not published: reviewer writes were limited to `findings.md` and `review.md`.

## Gates

- Verify: `pnpm verify` passed at completion (76 files, 945 tests); full `pnpm test:browser` green after the last product fix (234 passed, gallery/showcase skipped by flag); chrome.js 251.5 kB / 80.9 kB gzip (+7.9 kB gzip), frame runtime IIFE unchanged size, no zod.
- Spec review: dual (Opus 5.5 Breaker + Sonnet 5.5 Literalist), both NEEDS-FIXES, all P1s applied by /feature-review-fix.
- Audit: explicit `/audit current`, dual (Opus 5.5 breaker + Sonnet 5.5 literalist), plus re-review rounds; 0 P0/P1; F-12..F-18 closed.
- Independent review: selected (`when-sensitive`: chrome ↔ host messages are a trust boundary); automatic fresh subagent passed on checkpoint 6b96527 (raised F-19), then passed again on 30b4ca4 after the F-19 fix and closed it.
- Check: `manual`, not requested. Try guide (`when-testable`): skipped, no new user-visible behavior; the change is observable only as rejected malformed messages and the Output channel cause line.
