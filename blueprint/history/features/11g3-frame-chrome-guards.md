# Feature: Frame → chrome + guards

**From build-plan:** feature 11g3
**Build attempt:** 1
**Branch:** feature/frame-chrome-guards
**Status:** verified

## Goal

The frame → chrome channel (the untrusted `cd:*` messages a sandboxed artboard posts to the chrome)
is parsed once by a `zod/mini` schema, with the frame → chrome types inferred from it, and lint plus
a test keep zod out of the frame runtime and classic `zod` out of every bundle. Research changes 4
and 5 of `blueprint/reference/11g-zod-boundaries.md` (D1 strict keys; D2 one bad entry rejects the
list, minus D2's "logged" half: the chrome has no log channel) plus the webview half of change 7
(`savedState` zoom, `inspectorFocus` section). Malformed or over-keyed frame messages are rejected
whole, never silently trimmed (rule 04); the one exception is an own `__proto__` key inside a style
map, which zod drops (Data / contracts).

## In scope

1. **Shared pick-field schemas.** `src/disk/commentFields.ts` gains the node-free pick-field
   schemas that `cd:pick`, the saved comment draft and `comment:create` share today as twins
   (Data / contracts): `frameCoordinate`, `frameSize` (moved from `chromeMessageSchema.ts`'s private
   `coordinate` / `size`; module-private, knip), `frameRectShape`, `framePointShape`, `frameBoxShape`, `safeStyleValue`
   and `commentStylesSchema`. A one-line comment on `frameRectShape` says why it sits beside
   `rectShape`: wire rects are capped and strict, `comments.json` rects stay lenient (D3).
   `chromeMessageSchema.ts`'s `comment:create` uses them; its private `coordinate`, `size`,
   `safeStyleValue` and inline rect / point / box objects go. `width` and `placementShape` stay in
   `chromeMessageSchema.ts` (frame placement, not pick fields).
2. **Frame → chrome schema, chrome-only.** New `src/webview/frame/frameMessageSchema.ts`
   (value-imports only `zod/mini`, `src/disk/layout.ts`, `src/disk/commentFields.ts`,
   `./frameMessages`). Exports exactly `frameMessageSchema` (`z.discriminatedUnion('type', …)` over
   the 7 frame → chrome messages, every object `z.strictObject`), `pickFieldsSchema` and
   `parseFrameMessage` (moved from `frameMessages.ts`; same signature `(data: unknown) =>
   FrameMessage | undefined`; `safeParse`, no try/catch, like `parseHostMessage`). Sub-schemas
   (`frameRect`, `pickEdit`, `anchorRect`) and the page refine `isPageLabelled` stay private.
   Cross-field rules use `.check(z.refine(...))`. The field doc comments now on `FramePickMessage`
   and `PickEditFields` move onto the schema fields.
3. **Frame → chrome types inferred** in `frameMessages.ts` via `import type` only (0 zod bytes in
   the runtime; every importer keeps its import path). Exact sources:

   | Type | Source |
   |---|---|
   | `FrameMessage` | `z.output<typeof frameMessageSchema>` |
   | `FrameWheelMessage`, `FrameReadyMessage`, `FrameHoverMessage`, `FramePickMessage` | `Extract<FrameMessage, { type: typeof FRAME_…_MESSAGE }>` (the private height, key and anchor-rects members are not named) |
   | `PickFields` | `z.output<typeof pickFieldsSchema>` |
   | `PickEditFields` | `NonNullable<FramePickMessage['edit']>` |
   | `FrameRect` | `NonNullable<PickFields['rect']>` |
   | `FramePoint` | `PickFields['point']` |
   | `FrameSize` | `PickFields['box']` |
   | `CommentStyles` | `PickFields['styles']` |
   | `AnchorRect` | `Extract<FrameMessage, { type: typeof FRAME_ANCHOR_RECTS_MESSAGE }>['anchors'][number]` |
   | `FrameKey` | `Extract<FrameMessage, { type: typeof FRAME_KEY_MESSAGE }>['key']` |

   The chrome → frame side (`ChromeFrameMessage`, `EditApplyMessage`, `AnchorRequest`,
   `parseChromeFrameMessage`) stays hand-typed and hand-guarded: the runtime imports it.
4. **Hand parsers deleted** from `frameMessages.ts`: `parseFrameRect`, `parseNullableRect`,
   `parseFrameWheel`, `isPickText`, `isPointCoordinate`, `parsePoint`, `parseBox`, `parseStyles`,
   `isKeyOf`, `parsePickFields`, `isPickTextState`, `parsePickEdit`, `parseFramePick`,
   `parseAnchorRect`, `isCoordinate`, `isFrameKey`, `parseFrameMessage`. What the chrome → frame
   guard still uses stays (`parseSelector`, `parseAnchorList`, `isSourceNumber`, `parseEditApply`,
   `parseAnchorRequest`), as do the shared helpers (`isRecord`, `isFiniteNumber`, `isTagName`,
   `hasControlChars`, `toOneLine`, `isSafeStyleValue`, `isCommentId`, `isFrameMode`,
   `postToChrome`). `FRAME_KEYS` and `PICK_TEXT_STATES` become exported; `FRAME_MODES` stays
   private. The comment at `src/webview/frame/anchorRects.ts:43` ("Into parseFrameRect's bounds")
   is repointed at `MAX_FRAME_COORDINATE` / the frame rect schema.
5. **Importers of the moved parsers** switch in the same step: `hostBridge.svelte.ts`
   (`parseFrameMessage`), `src/webview/frame/selector.test.ts`, `anchorRects.test.ts`,
   `tests/browser/harness.ts`, `tests/browser/picking.spec.ts`, `tests/browser/editMode.spec.ts`
   (`parseFrameMessage` from `frameMessageSchema`), and `savedState.ts` (In scope 6).
6. **Saved comment draft** (`savedState.ts`): the draft `target` is parsed with
   `pickFieldsSchema.safeParse`; a failure drops the draft alone, as today. Strict: a target with an
   unknown key drops (the chrome saves exactly `PickFields`, built field by field in `toTarget`).
7. **Saved stage zoom range-checked:** `stageGeometry.ts` exports `MIN_STAGE_ZOOM` /
   `MAX_STAGE_ZOOM`; `parseSavedStageView` rejects a zoom outside 0.05..10 (inclusive), so the first
   layout fits instead (the existing reject path). In-range values come back unchanged. The
   `stageGeometry` `?iife` gains two `exports.` lines, so `src/disk/__snapshots__/
   handoffCanvasHtml.test.ts.snap` is updated (`vp test -u` on that file only, diff reviewed: only
   those lines change).
8. **Inspector section checked, not cast:** `editInspector.ts` exports `SECTION_IDS` (`as const`)
   with `SectionId = (typeof SECTION_IDS)[number]`; `inspectorFocus.svelte.ts`'s `#sectionOf`
   returns `SECTION_IDS.find((id) => id === section)` for the `data-cd-section` value (typed
   `SectionId | undefined`, no `as` cast).
9. **Guards against regression.**
   - Lint: `bannedLibraries` in `vite.config.ts` (spread into every override) gains entries for
     `'zod'`, `'zod/v4'` and `'zod/v3'` with the message `Use zod/mini: classic zod runs new
     Function (chrome CSP) and is not tree-shaken.`, plus `'zod/compile'` with its own message
     `zod/compile compiles every schema, mini included, with new Function (chrome CSP).` (F-19,
     F-20: a side-effect import that makes every schema, mini included, compile with the Function
     constructor). No `src` file imports those paths today (checked), so all of `src` is covered
     with one edit. Also banned (F-27): `'zod/v4/core'` and any `.compile` / `.withParser`
     property (`no-restricted-properties`); `src/zodImports.test.ts` fails a zod import that is not
     the `zod/mini` namespace `z` (a named `compile` import would slip past the property ban).
   - Test (`runtime.test.ts`): the runtime `?iife` string satisfies
     `!includes('__zod_globalConfig')` and `!includes('$ZodType')`. The existing size budget stays.
10. **Docs in the same change:** rules 02 (message invariant 5: frame → chrome is a strict zod/mini
    schema in `frameMessageSchema.ts`), 04 (single source of truth: frame → chrome schema path), 05
    (`commentFields.ts` line: new pick-field exports, "never value-imported by `layout.ts`,
    `frameMessages.ts` or the frame runtime"; "Chrome reused by host or disk" line: geometry shapes
    now inferred), 08 (owner catalog: `frameMessageSchema.ts`; `hostMessageGuard.ts` no longer "the
    chrome's only zod"; `frameMessages.ts` loses "frame message parse"), the `commentFields.ts`
    header comment ("never value-imported"), `system-map.md` (frame → chrome rows are strict; the
    strict-object sentence covers all three channels), `build-plan.md` 11g3 checked at `/complete`.

## Out of scope

- Chrome → frame (`parseChromeFrameMessage`) and anything the runtime value-imports: stays zod-free.
- 11g4 disk schemas (`canvasLayout.ts`, `Comment` / `CommentReply` inferred, manifest / meta logs).
- `savedState` as a whole to zod (research "Skipped": per-key recovery, `__proto__` keys).
- Logging frame rejects (the chrome has no log channel; the `hostBridge` ponytail stays).
- Any change to what the runtime posts (verified: `commentPicking.ts` builds plain objects with no
  extra keys), the frame sandbox, either CSP, an MCP tool or an Agent-visible error code (so
  `skills/vibeboard/SKILL.md` is untouched).

## Build loop

Per step: write the change, run the step's check; one review at the end of the feature
(`workflow.stepReview: feature`). No checkpoint commits (`workflow.checkpointCommits: disabled`);
`/complete` creates the commit. `.svelte.ts` edits go through the `svelte-file-editor` subagent
and `svelte-autofixer` (rule 08). Browser runs follow `AGENTS.md` "Agent test runs": narrow
iterations, one full `pnpm test:browser` at the end.

## Build steps

1. [x] **Shared pick-field schemas.** In scope 1.
   Done when: `vp test src/host src/disk` passes with no test edits (`comment:create` behavior is
   identical), and `grep -n "const coordinate\|const size\|const safeStyleValue"
   src/host/chromeMessageSchema.ts` finds nothing.
2. [x] **Frame → chrome schema, inferred types, importers, saved draft.** In scope 2, 3, 4, 5, 6
   (one step, so nothing imports a deleted parser). Move the frame → chrome parse tests from
   `frameMessages.test.ts` into a colocated `frameMessageSchema.test.ts`. Every existing accept /
   reject case keeps its result, except:
   - the six cases that feed an extra key flip to rejected whole (D1): frame height
     (`height: 900, extra: 1`), frame wheel (`{ ...wheel, extra: 1 }`), "cd:ready, cd:hover and
     cd:pick rebuild without extra fields", "cd:pick rebuilds its edit fields and drops extra keys
     inside them", cd:key (`extra: 1`), cd:anchor-rects (entry with `extra: 1`);
   - the `styles: JSON.parse('{"__proto__": "red"}')` case flips to accepted with `styles: {}`
     (Data / contracts).
   The chrome → frame tests, the helper tests and the system-map contract tests stay in
   `frameMessages.test.ts`, unchanged. Add: an unknown top-level key on each of the 7 messages is
   rejected; an unknown key inside `rect`, `point`, `box`, `edit`, `edit.computed` (a non-field
   key), `styles` (a non-style key) and an `anchors` entry is rejected; a non-object and an unknown
   `type` are rejected; `sourceNumber` `2 ** 53` rejected, `2 ** 53 - 1` accepted. In
   `savedState.test.ts`: a draft target with an extra key, and one with `isPage: true` but selector
   `div`, are dropped alone while the rest restores.
   Done when: `pnpm run check` (lint, types, knip via verify later) and `vp test src/webview` pass;
   the system-map contract test still names exactly the frame messages.
3. [x] **Saved zoom + inspector section.** In scope 7, 8. Tests in `savedState.test.ts`: zoom
   0.05 and 10 accepted, 0.049 and 10.01 rejected. `#sectionOf` is a one-line `find` (trivial;
   covered by the Inspector browser tests).
   Done when: `vp test src/webview/savedState.test.ts src/disk/handoffCanvasHtml.test.ts` passes
   with only the two `exports.` lines changed in the snapshot (plus `clampStageZoom`'s `max:
   MAX_STAGE_ZOOM` inlined to `max: 10` by the bundler, harmless), and `svelte-autofixer` is clean on
   `inspectorFocus.svelte.ts`.
4. [x] **Guards.** In scope 9. Mutation probes, each reverted: (a) `runtime.ts` calls
   `parseFrameMessage` imported from `./frameMessageSchema` (a real call, so the bundler keeps it):
   the new runtime test fails, and so does the size budget; (b) `import * as z from 'zod'` used in
   a scratch `src/webview/*.ts` and in a scratch `src/disk/*.ts`: `pnpm run check` fails both;
   (c) drop the `isPageLabelled` refine: a step 2 test fails.
   Done when: every probe fails as expected and passes once reverted; `pnpm verify` green; chrome.js
   size recorded against the 251.54 kB / 80.90 kB gzip baseline (informational; research estimate
   +2.7 kB raw). Measured: 252.93 kB / 81.13 kB gzip (+1.39 kB raw, +0.23 kB gzip).
5. [x] **Docs + full run.** In scope 10. Full `pnpm test:browser` once (picking, pins, comment
   popover, edit mode and stage specs exercise every frame message end to end).
   Done when: `pnpm verify` green and the full browser run passes. Result: `pnpm verify` green (77
   files, 946 tests); `pnpm test:browser` 234 passed.

## Files / areas

- `src/disk/commentFields.ts` (pick-field schemas, header comment)
- `src/host/chromeMessageSchema.ts` (`comment:create` uses shared schemas)
- `src/webview/frame/frameMessageSchema.ts` + `frameMessageSchema.test.ts` (new)
- `src/webview/frame/frameMessages.ts`, `frameMessages.test.ts` (types inferred, parsers out)
- `src/webview/frame/anchorRects.ts` (comment), `selector.test.ts`, `anchorRects.test.ts` (import)
- `src/webview/hostBridge.svelte.ts` (import)
- `tests/browser/harness.ts`, `tests/browser/picking.spec.ts`, `tests/browser/editMode.spec.ts`
  (import)
- `src/webview/savedState.ts`, `savedState.test.ts`, `src/webview/stageGeometry.ts` (export zoom
  bounds), `src/disk/__snapshots__/handoffCanvasHtml.test.ts.snap`
- `src/webview/editInspector.ts`, `src/webview/inspectorFocus.svelte.ts`
- `src/webview/frame/runtime.test.ts`, `vite.config.ts` (lint)
- `.claude/rules/02-mcp-webview.md`, `04-code-conventions.md`, `05-single-job.md`,
  `08-svelte-chrome.md`, `blueprint/context/system-map.md`

## Data / contracts

Wire shapes are unchanged except D1 (unknown keys rejected). Every field keeps today's rule:

| Message / field | Schema rule |
|---|---|
| `cd:frame-height` | `{ type, height: z.number() }` (finite; any sign, as today) |
| `cd:frame-wheel` | `{ type, deltaX, deltaY, x, y: z.number(), ctrlKey: z.boolean() }` (finite, uncapped) |
| `cd:ready` | `{ type }` |
| `cd:hover` | `{ type, rect: z.nullable(frameRect) }` |
| `cd:pick` | `pickFieldsShape` + `repost: z.boolean()` + `edit: z.optional(pickEdit)`, refine `isPageLabelled` |
| `cd:key` | `key: z.enum([...FRAME_KEYS, ...HISTORY_STEPS])` |
| `cd:anchor-rects` | `anchors: z.array(anchorRect).check(z.maxLength(MAX_COMMENTS))` |

- `frameRect` = `z.strictObject(frameRectShape)`: `x`, `y` `frameCoordinate` (finite, `|v| ≤
  MAX_FRAME_COORDINATE`); `width`, `height` `frameSize` (finite, `0..MAX_FRAME_COORDINATE`).
- `pickFieldsShape`: `selector: z.nullable(selectorString)`, `tagName: tagNameString`,
  `text: pickTextString`, `rect: z.nullable(frameRect)`, `point: z.strictObject(framePointShape)`
  (`x`, `y` `frameSize`), `box: z.strictObject(frameBoxShape)` (`width`, `height` `frameSize`),
  `styles: commentStylesSchema`, `isPage: z.boolean()`.
- `isPageLabelled` (private refine, shared by `pickFieldsSchema` and `cd:pick`): `!isPage ||
  (selector === 'body' && tagName === 'body')`. `pickFieldsSchema` =
  `z.strictObject(pickFieldsShape).check(z.refine(isPageLabelled))`.
- `commentStylesSchema` = `z.partialRecord(z.enum(COMMENT_STYLE_KEYS), safeStyleValue)`;
  `safeStyleValue` = `z.string().check(z.refine(isSafeStyleValue))`. zod 4.6.7's record parser
  skips an own `__proto__` key: it is dropped, never assigned, and the rest parses (accepted, as
  11g2's `comment:create` already does). Any other non-style key rejects.
- `pickEdit` = strict `{ sourceNumber: z.nullable(z.int().check(z.gte(0))), sharedNumber:
  z.boolean(), textState: z.enum(PICK_TEXT_STATES), text: z.string().check(maxUnits(
  MAX_EDIT_TEXT_CHARS)), style: z.nullable(z.string().check(maxUnits(MAX_PICK_STYLE_CHARS))),
  computed: z.partialRecord(z.enum(EDIT_STYLE_FIELDS), safeStyleValue) }` with refines:
  `sharedNumber` ⇒ `sourceNumber !== null`; `textState !== 'plain'` ⇒ `text === ''`. `z.int()` is
  safe-integer bounded (verified: rejects `2 ** 53`). `edit.text` / `edit.style` may hold control
  characters (shown only as field values).
- `anchorRect` = strict `{ id: commentIdString, box: z.nullable(frameRect), visible:
  z.nullable(frameRect) }` with refine: `box === null` ⇒ `visible === null`. zod checks `z.maxLength`
  before parsing any entry (`$ZodArray` `capSize`), so an oversized list costs nothing (F-18).
- String caps count UTF-16 units, like every cap in `layout.ts` (F-26): `maxUnits(cap)` in
  `commentFields.ts` (`value.length <= cap`, `abort: true` so an over-cap string skips the later
  control-char scan, F-25) replaces zod's `z.maxLength`, which counts code points. Used by
  `pickTextString`, `selectorString`, `commentBodyString`, `edit.text` / `edit.style` and
  `artboard:edit`'s value. Page-title caps keep `z.maxLength` (one rule on read and write).
- Failure: `parseFrameMessage` returns `undefined`; `hostBridge` drops it unlogged (unchanged).
  No try/catch: frame data arrives by structured clone, which carries no getters or proxies.
- Saved state: `parseSavedStageView` rejects zoom outside 0.05..10 (inclusive bounds).

## Testing

- Unit (Vitest): step 2's `frameMessageSchema.test.ts` and `savedState.test.ts` draft cases, step
  3's zoom cases, step 4's runtime no-zod test. `frameMessages.test.ts` keeps the chrome → frame,
  helper and system-map contract tests.
- Mutation probes: step 4 (a), (b), (c).
- Browser: one full `pnpm test:browser` at the end (no chrome look change, so no `pnpm gallery`).
- Not claimed: real Cursor F5 (CSP behavior of `zod/mini` in chrome is already proven by 11g2).

## Notes for the AI

- `frameMessages.ts` is value-imported by the runtime, `handoffCanvasHtml.ts`, `commentFields.ts`,
  `parse.ts`, `canvasLayout.ts`, `commentsFile.ts`, `chromeMessageSchema.ts` and `commentPrompt.ts`:
  it must never value-import zod, `commentFields.ts` or `frameMessageSchema.ts` (top-level checked
  schemas are not tree-shaken). Type-only imports of the schema module are fine (0 bytes,
  research). The size budget and the new marker test catch a slip.
- `commentFields.ts` value-imports `frameMessages.ts`; `frameMessageSchema.ts` imports both. Keep
  the arrow one way: `frameMessages.ts` → schema is `import type` only.
- Root tsconfig (no DOM lib) type-checks `frameMessages.ts`, `commentFields.ts` and (through the
  type import) `frameMessageSchema.ts`: no DOM types in any of them.
- Structured clone keeps an own `edit: undefined` key; `z.optional` accepts it.
- zod/mini default message is "Invalid input"; the chrome never shows these errors, so no
  `{ error }` copy is needed here (unlike MCP args).
- `chromeMessageSchema.ts`'s `artboard:edit` `sourceNumber` keeps its own style; not in scope.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":18633,"specSha256":"8d0dccb3cfecc19a93871504b181bcdce9ad810c8942ecbadf5fa7c189aa8534","branch":"refs/heads/feature/frame-chrome-guards","head":"b254d9314575d51ad7de8ca936beb8a2217fa44f","baseRef":"refs/heads/main","baseCommit":"341cb49016e955a5b9856f5bd883060a3c87f351","sourceTree":"4fdc7d0e36747e296bb305be2e57989322f7c937","landing":"local-merge","absentOptional":[]} -->

## Findings

### 11g3/F-12 [P2] closed - system-map 9d section still describes the deleted parsePickEdit

**File:** blueprint/context/system-map.md:644
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The normative map says `parsePickEdit` rebuilds the `edit` fields; the function is gone and the `pickEdit` schema now rejects an extra key instead of dropping it.
**Suggested fix:** Name the `pickEdit` schema in `frameMessageSchema.ts`, say a bad or extra `edit` field rejects the whole `cd:pick`, drop "rebuilt from those keys".
**Resolution:** Fixed: system-map 9d bullet names the `pickEdit` schema in `frameMessageSchema.ts`; a bad or extra `edit` field rejects the whole `cd:pick`; "rebuilt" dropped. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g3/F-13 [P3] closed - Rule 05 lists frameMessages.ts among chromeMessageSchema's imports

**File:** .claude/rules/05-single-job.md (Host, `chromeMessageSchema.ts` line)
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** This change removed that import; the owner catalog now overstates the module's dependencies.
**Suggested fix:** Drop `frameMessages.ts` from the list.
**Resolution:** Fixed: rule 05 `chromeMessageSchema.ts` line value-imports only `zod/mini`, `layout.ts`, `commentFields.ts`. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g3/F-14 [P3] closed - Spec says only two export lines change in the canvas snapshot

**File:** blueprint/context/current-feature.md (In scope 7, step 3)
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The snapshot also inlines `max: 10` in `clampStageZoom`; read literally, the spec claim is false.
**Suggested fix:** Note the harmless inlining line in the spec.
**Resolution:** Fixed: spec step 3 notes the bundler's `max: 10` inlining in the snapshot. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g3/F-15 [P3] closed - The why-comment for frameRectShape heads the whole block

**File:** src/disk/commentFields.ts:56
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** In scope 1 asks for a one-line comment on `frameRectShape` saying why it sits beside `rectShape`.
**Suggested fix:** Put a one-line comment directly above `frameRectShape`.
**Resolution:** Fixed: one-line comment directly above `frameRectShape`; block comment trimmed. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g3/F-16 [P3] closed - system-map "Last verified" line still names 11g2

**File:** blueprint/context/system-map.md:10
**Found:** 2026-11-28 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The map's frame → chrome section changed in 11g3; the freshness line misleads.
**Suggested fix:** Update the line to 11g3.
**Resolution:** Fixed: system-map "Last verified" line names 11g3 first, keeps the 11g2 note. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g3/F-17 [P3] closed - No unit test for an own `edit: undefined` key or exactly MAX_COMMENTS anchors

**File:** src/webview/frame/frameMessageSchema.test.ts
**Found:** 2026-11-28 by /audit (scope: current; lens: tests) (found by: literalist)
**Why it matters:** Structured clone keeps `edit: undefined`; a stricter `edit` schema would only fail in the browser run. The anchor cap's accept boundary is untested.
**Suggested fix:** Assert `{ ...pick, edit: undefined }` parses and `MAX_COMMENTS` anchors are accepted.
**Resolution:** Fixed: `edit: undefined` accepted and exactly `MAX_COMMENTS` anchors accepted, both asserted in `frameMessageSchema.test.ts`. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g3/F-18 [P3] closed - ponytail on the anchor-list cap is wrong about zod

**File:** src/webview/frame/frameMessageSchema.ts:131
**Found:** 2026-11-28 by /audit (scope: current; lens: performance) (found by: breaker)
**Why it matters:** zod 4.6.7's `$ZodArray` checks `maxLength` before parsing any entry (`capSize`, schemas.js:820); the comment marks a ceiling that does not exist and invites redundant code. Same claim in the spec's Data / contracts.
**Suggested fix:** Replace with one line saying zod checks the cap first; fix the spec line.
**Resolution:** Fixed: comment now says zod checks the cap before parsing any entry; spec Data / contracts matches. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g3/F-19 [P3] closed - Lint ban misses zod/compile

**File:** vite.config.ts:35
**Found:** 2026-11-28 by /audit (scope: current; lens: security) (found by: breaker)
**Why it matters:** `zod/compile` (a real 4.6.7 export) is a side-effect import that makes every schema, mini included, compile with the Function constructor: the exact chrome CSP break the ban exists to stop.
**Suggested fix:** Add `'zod/compile'` to the banned list.
**Resolution:** Fixed: `'zod/compile'` added to `bannedLibraries`; spec In scope 9 lists it. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): defect gone, no new defect.

### 11g3/F-20 [P3] closed - zod/compile shares the "classic zod" lint message

**File:** vite.config.ts:35
**Found:** 2026-11-28 by /audit (re-review of F-19)
**Why it matters:** `zod/compile` is not classic zod; a developer who hits the ban gets a misleading reason.
**Suggested fix:** Give `zod/compile` its own entry and message.
**Resolution:** Fixed: separate `zod/compile` entry ("compiles every schema, mini included, with new Function (chrome CSP)"); the dead `zod/v4/classic` entry (not a package export) dropped. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): lint probe in a scratch copy, classic entry points banned, mini allowed.

### 11g3/F-21 [P3] closed - system-map scopes the __proto__ style-key drop to frame → chrome only

**File:** blueprint/context/system-map.md:1204
**Found:** 2026-11-28 by /audit (re-review of F-12/F-16 area)
**Why it matters:** `comment:create` (chrome → host) uses the same `commentStylesSchema`, so it drops the key too; the map implies it rejects.
**Suggested fix:** Name both `cd:pick` and `comment:create`.
**Resolution:** Fixed: the parenthetical names both messages. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): zod/mini probe confirms the drop in both.

### 11g3/F-22 [P3] closed - Rule 02 scopes the __proto__ style-key drop to frame → chrome only

**File:** .claude/rules/02-mcp-webview.md:42
**Found:** 2026-11-28 by /audit (re-review of F-21)
**Why it matters:** `comment:create` drops the key too; same drift F-21 fixed in the system map.
**Suggested fix:** Attach the exception to both channels, naming `cd:pick` and `comment:create`.
**Resolution:** Fixed: the parenthetical now covers both, naming both messages. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): matches system-map and code; host → chrome has no style map.

### 11g3/F-23 [P3] closed - Spec In scope 9 attaches the classic message to zod/compile

**File:** blueprint/context/current-feature.md:85
**Found:** 2026-11-28 by /audit (re-review of F-20)
**Why it matters:** The sentence order reads as if `zod/compile` gets the classic-zod message, and its own message is never quoted.
**Suggested fix:** Quote both messages, each with its entries.
**Resolution:** Fixed: classic entries and `zod/compile` each quoted with their own message. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): both messages match `vite.config.ts` verbatim.

### 11g3/F-24 [P3] closed - Rule 02 "on both" reads as including host → chrome

**File:** .claude/rules/02-mcp-webview.md:42
**Found:** 2026-11-28 by /audit (re-review of F-22)
**Why it matters:** The bullet opens "Both directions" (chrome ↔ host); "on both" could include host → chrome, which has no style map.
**Suggested fix:** Say "on chrome → host and frame → chrome".
**Resolution:** Fixed: wording names the two channels. Closed 2026-11-28 by fresh re-review (claude-opus-5-5): accurate against code and system-map.

### 11g3/F-25 [P3] closed - Over-cap selector / text still gets the control-char scan

**File:** src/disk/commentFields.ts:22-27
**Found:** 2026-11-28 by /audit independent (scope: current; lens: performance) (found by: breaker)
**Why it matters:** zod/mini runs every check even after `z.maxLength` fails, so an oversized `selector` or `text` in `cd:pick` (now parsed by `frameMessageSchema`) is scanned in full by `noControlChars` before rejection; the deleted `isPickText` / selector guard stopped at the length check. Probe: refine ran once after a failed `maxLength(10)` on a 100-char string; a 50 MB selector takes about 61 ms to reject. Only the artboard's own panel is affected, and `comment:create` has behaved this way since 11g2.
**Suggested fix:** `z.maxLength(MAX_…, { abort: true })` in `pickTextString` and `selectorString` (probe: refine then runs 0 times on an over-cap string and still runs on a valid one). No current requirement lost.
**Resolution:** Fixed: `{ abort: true }` on `z.maxLength` in `pickTextString` and `selectorString`, with a why-comment. Trivial option change: covered by the existing over-cap reject tests (still rejected); `pnpm verify` green. Closed 2026-11-28 by independent review (claude-opus-5-5): zod/mini probe, the refine runs 0 times on an over-cap string and once on an in-cap one (an in-cap control char still rejects; an empty selector still rejects); defect gone, no new defect. Missing regression check tracked separately as F-28.

### 11g3/F-26 [P2] closed - Frame → chrome string caps now count code points, not UTF-16 units

**File:** src/disk/commentFields.ts:24-31, src/webview/frame/frameMessageSchema.ts:78,81, src/disk/layout.ts:48
**Found:** 2026-11-28 by /audit independent (scope: current; lens: quality, security) (found by: breaker)
**Why it matters:** zod 4.6.7 `$ZodCheckMaxLength` measures an over-cap string in code points (`node_modules/zod/v4/core/checks.js:272-273`); the deleted hand parsers capped `.length` (UTF-16 units). A forged `cd:pick` can now carry up to 2x the units in `selector`, `text`, `edit.text` and `edit.style` (probe: 10 emoji, 20 units, pass `maxLength(10)`). The spec says every field keeps today's rule and `layout.ts:48` still says "Chars are UTF-16 code units". Impact is low: only a design's own script can forge it, the runtime caps in units, `toOneLine` re-caps prompts, and `comment:create` / `comments.json` use the same zod caps (no reject loop); chrome → host has measured this way since 11g2. ASCII-only tests miss it.
**Suggested fix:** Decide the contract. If code points are fine, fix the `layout.ts` comment (zod caps count code points, up to 2x units) and add one astral test. If units are the contract, use `z.refine((v) => v.length <= CAP)` in the shared string schemas. No current requirement lost either way.
**Resolution:** Fixed: one shared `maxUnits(cap)` (UTF-16 units, `abort: true`) in `commentFields.ts` replaces `z.maxLength` for pick text, selector, comment body, `edit.text` / `edit.style` and `artboard:edit`'s value; `commentFields.test.ts` rejects an astral string over the cap in units (probe: a code-point count fails it). Page titles keep `z.maxLength`: one consistent rule on read and write. Closed 2026-11-28 by independent review (claude-opus-5-5, fresh subagent): `maxUnits` is `value.length <= cap` with `abort: true`, used at every spec'd site (pick text, selector, comment body, `edit.text` / `edit.style`, `artboard:edit` value); `commentFields.test.ts` astral cases pass. No new defect: the stricter `comments.json` read cannot drop a stored comment, because every writer already caps in units (`comments.ts:52,60`, `commentsFile.ts:307`, label `slice` at `comments.ts:111`), and no MCP args schema or Agent-visible copy uses these schemas (bodies keep their own `COMMENT_BODY_MESSAGE` / `NOTE_MESSAGE`).

### 11g3/F-27 [P3] closed - zod/mini's z.compile slips past the zod/compile lint ban

**File:** vite.config.ts:35-42
**Found:** 2026-11-28 by /audit independent (scope: current; lens: security) (found by: breaker)
**Why it matters:** `zod/mini` re-exports `compile` and `withParser` (`node_modules/zod/v4/mini/external.js:7`), and `zod/v4/core` is unbanned, so `z.compile(schema)` reaches the Function constructor without tripping the ban F-19 added. zod falls back to the interpreter when CSP rejects it (`compile.js:188`), so the cost is a CSP violation and a wasted compile, not a broken chrome. Nothing uses it today (built `chrome.js` has 0 `Function(`).
**Suggested fix:** Add `zod/v4/core` to `bannedLibraries` and a `no-restricted-properties` entry for `z.compile` / `z.withParser`, or a test that `chrome.js` contains no `Function(`.
**Resolution:** Re-fixed (2): `zodImports.test.ts` regexes allow leading whitespace and match `export … from` too (`/^\s*(?:import|export)\b[^;]*?from\s*['"](zod[^'"]*)['"];?/gms`). Probes: a tab-indented `.svelte` `<script>` named `compile` import, `export { compile } from 'zod/mini'` and `export * from 'zod/mini'` each fail the test; the real tree passes. Closed 2026-11-28 by independent review (claude-opus-5-5, fresh subagent; dual review, breaker + literalist): `vite.config.ts:39-46` bans `zod/v4/core` and `zod/compile`, `vite.config.ts:105-110` bans `.compile` / `.withParser` in the root `no-restricted-properties` (no override redefines it; breaker lint probes caught member, computed and destructured access, in `.ts` and `.svelte`). Regex probe (`/private/tmp/claude-501/rev11g3/probe.mjs`): named, multi-line, tab-indented, `export { compile } from` and `export * from` zod imports are offenders; `import * as z` and `import type * as z` pass. The comments in `zodImports.test.ts:6-9`, `vite.config.ts:105-106`, rule 02 and `coding-standards.md:16` match. No new defect: the regex's only extra rejects (a type-only named import, a namespace import without `;`) are stricter than the namespace-only standard and absent from the tree (`pnpm verify` green). Residual gaps (a second import on one line, a `.svelte` import on the `<script>` line, files outside `src/`) are hypothetical: under Remaining risk in `review.md`.

### 11g3/F-28 [P3] closed - F-25's abort guard has no regression check

**File:** src/disk/commentFields.ts:24-31
**Found:** 2026-11-28 by /audit independent (scope: current; lens: tests) (found by: both)
**Why it matters:** Dropping either `{ abort: true }` fails no test: reject and accept outcomes are the same, only the extra control-char scan returns. The spec does not record the option.
**Suggested fix:** One test: an over-cap `text` / `selector` holding a control char yields a single `too_big` issue. Or note in the spec that the option is a deliberate untested perf guard.
**Resolution:** Fixed: `commentFields.test.ts` asserts an over-cap control-char string yields exactly one issue (probe: dropping `abort` fails it). Closed 2026-11-28 by independent review (claude-opus-5-5, fresh subagent): the test asserts exactly one issue for `'\n'.repeat(cap + 1)` on `pickTextString` and `selectorString` (without `abort`, `noControlChars` adds a second) and that an in-cap control char still rejects; `pnpm verify` green. No new defect.

### 11g3/F-29 [P3] closed - stageGeometry.test.ts says the zoom bounds are private

**File:** src/webview/stageGeometry.test.ts:12-14
**Found:** 2026-11-28 by /audit independent (scope: current; lens: quality) (found by: literalist)
**Why it matters:** 11g3 exports `MIN_STAGE_ZOOM` / `MAX_STAGE_ZOOM`; the comment "Pinned values: the module keeps these private." is now false and the test redeclares the exported values.
**Suggested fix:** Reword to "Pinned independently of the module's exports, so a change to the bounds fails here", or import them.
**Resolution:** Fixed: comment now says the pinned values make a changed bound fail the test. Closed 2026-11-28 by independent review (claude-opus-5-5, fresh subagent): `stageGeometry.test.ts:12` now reads "Pinned values, so a changed stage zoom bound fails here.", true against the exported bounds. No new defect.

### 11g3/F-30 [P3] closed - coding-standards still calls hostMessageSchema the one zod in the chrome bundle

**File:** blueprint/context/coding-standards.md:16
**Found:** 2026-11-28 by /audit independent (scope: current; lens: quality) (found by: literalist)
**Why it matters:** 11g3 value-imports `frameMessageSchema.ts` into the chrome (`hostBridge.svelte.ts`, `savedState.ts`), so "`hostMessageSchema` the one zod in the chrome bundle" is now false, and the line omits the frame → chrome schema and the classic-zod lint ban. Agents read coding-standards as the stack contract; rules 02 / 04 / 05 / 08 and `system-map.md` were updated, this file was not (the spec's In scope 10 doc list omits it).
**Suggested fix:** Reword to name `hostMessageSchema` and `frameMessageSchema` as the chrome's `zod/mini` parsers (frame → chrome added in 11g3) and add that lint bans classic `zod`. No current requirement lost.
**Resolution:** Fixed: coding-standards names both chrome schemas (`hostMessageSchema`, `frameMessageSchema`) and the lint / test guards. Closed 2026-11-28 by independent review (claude-opus-5-5, fresh subagent): `coding-standards.md:16` names `hostMessageSchema` and `frameMessageSchema` as the chrome bundle's `zod/mini`, the chrome → host schema as `import type` only and the runtime as zod-free, matching `hostBridge.svelte.ts` / `savedState.ts` imports and `runtime.test.ts`; the listed lint bans match `vite.config.ts:35-46,105-110` verbatim. Defect gone. Its `zodImports.test.ts` sentence is only as true as that test, whose `.svelte` / re-export gap is tracked under F-27.

### 11g3/F-31 [P3] closed - Audit dual-review trigger list misses the moved message schemas

**File:** .cursor/skills/audit/SKILL.md:119-123
**Found:** 2026-11-28 by /audit independent (scope: current; lens: quality) (found by: literalist)
**Why it matters:** The critical-diff list names `src/webview/frame/frameMessages.ts` as the frame message contract, but 11g3 moved the frame → chrome contract into `src/webview/frame/frameMessageSchema.ts`; `src/host/chromeMessageSchema.ts` (the chrome → host contract since 11g2) is not listed either. A later diff touching only either schema is not classified critical and skips the mandatory Breaker + Literalist review that the list exists to trigger.
**Suggested fix:** Add `src/webview/frame/frameMessageSchema.ts` and `src/host/chromeMessageSchema.ts` to the message-contracts bullet. No current requirement lost.
**Resolution:** Fixed: `.cursor/skills/audit/SKILL.md` critical list names `frameMessageSchema.ts` and `chromeMessageSchema.ts`. Closed 2026-11-28 by independent review (claude-opus-5-5, fresh subagent; dual review, breaker + literalist): `.cursor/skills/audit/SKILL.md:120-122` (also served through the `.claude/skills` symlink) names `hostMessages.ts`, `hostMessageGuard.ts` (which holds `hostMessageSchema`), `frameMessages.ts`, `frameMessageSchema.ts`, `chromeMessages.ts` and `chromeMessageSchema.ts`; every path exists, and `src/disk/` covers `commentFields.ts`. The edit touched only that bullet; `pnpm verify` (incl. `check-agent-rules.mjs`) green. No new defect.

## Independent review

**Status:** passed
**Target commit:** b254d9314575d51ad7de8ca936beb8a2217fa44f
**Base commit:** 341cb49016e955a5b9856f5bd883060a3c87f351
**Base ref:** main
**Spec hash:** 8d0dccb3cfecc19a93871504b181bcdce9ad810c8942ecbadf5fa7c189aa8534
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-opus-5-5
**Requested execution:** automatic
**Requested at:** 2026-11-28T19:01:34Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-opus-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-11-28T19:10:31Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `341cb49016e955a5b9856f5bd883060a3c87f351..b254d9314575d51ad7de8ca936beb8a2217fa44f` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `git rev-parse HEAD`, `git merge-base main HEAD`, `shasum -a 256 blueprint/context/current-feature.md`, `git status --porcelain --untracked-files=all`: pass (target, base and spec hash match; only `blueprint/context/review.md` differed)
- `pnpm verify`: pass (vp check 249 files clean, agent rules, knip, knip --production, svelte-check, tsc, vp test 79 files / 949 tests, vp pack, chrome build 252.96 kB / 81.13 kB gzip)
- `pnpm run check`: pass (literalist)
- `vp test` on `src/webview/frame`, `src/webview/savedState.test.ts`, `src/disk/commentFields.test.ts`, `src/zodImports.test.ts`, `src/host`, `src/mcp/agentSkill.test.ts`: pass (breaker 277/277, literalist 94/94)
- `vp lint` probes on scratch files (banned zod paths as static, dynamic and re-export imports; `.compile` / `.withParser` as member, computed and destructured access, `.ts` and `.svelte`): all flagged (breaker, under /private/tmp/claude-501/breaker/)
- `node /private/tmp/claude-501/rev11g3/probe.mjs` (zodImports regex over 14 import forms): pass, as recorded under F-27
- `pnpm test:browser`: not run by instruction (234 passed at the earlier checkpoint; since then only lint config, two unit tests and docs changed)

### Evidence

- Critical diff (`frameMessageSchema.ts`, `frameMessages.ts`, `chromeMessageSchema.ts`, `system-map.md`): dual review ran, Breaker on Opus 5.5 high and Literalist on Sonnet 5.5 high, both fresh and over the raw 341cb49..b254d93 delta and spec. Neither reported a confirmed defect in the delta. The parent reviewer re-checked F-27 / F-31 and the key code paths.
- Breaker traced every runtime `postToChrome` (`runtime.ts`, `commentPicking.ts`, `pinAnchors.ts`, `editTarget.ts`) against the strict schemas: no extra keys, caps in UTF-16 units. It probed zod/mini with the real modules (own `__proto__` at the top level rejected, `edit: undefined` accepted, the array cap checked before the entries, refines run only on typed data). `chrome.js` has no `new Function`, and the runtime only `import type`s the schema.
- Saved state: every saved view passes through `clampStageView`, so the 0.05..10 restore check cannot reject a view the panel wrote. The draft target is built field by field (`toTarget`), so strict `pickFieldsSchema` drops no real draft.
- Literalist matched In scope 1-10, the Data / contracts table, the type table, the deleted-parser list (no remaining callers repo-wide), rules 02 / 04 / 05 / 08, `coding-standards.md` and `system-map.md` against the code. `skills/vibeboard/SKILL.md` correctly needed no change.
- F-27 and F-31 re-examined and closed (evidence in `findings.md`).

### Findings

- None new. F-27 and F-31 closed. No P0 / P1 open or fixed; F-11 (P3, unverified) unchanged.

### Remaining risk

- `src/zodImports.test.ts` matches only line-start imports in `src/**/*.{ts,svelte}`. A second import on one line, a `.svelte` import written on the `<script>` line, or a named `compile` import under `tests/`, `scripts/` or `vite.config.ts` would slip past it. Lint still bans `.compile` / `.withParser` everywhere. No such code exists, the formatter splits statements, and none of those paths reach `chrome.js`. Rule 02 and `coding-standards.md` say "every zod import" without naming the `src` scope.
- Pre-existing, outside the delta: `src/webview/frame/frameMessages.ts:168` says `artboard:edit`'s range lives in `chromeMessages.ts`. It has been in `chromeMessageSchema.ts:113` since 11g2. Fix: a one-word pointer change.
- `comments.json` reads cap body, text and selector in UTF-16 units. A hand-edited file over a cap in units now fails the page's comments read. Every writer caps in units, so only a hand edit can reach this (examined under F-26).
- `pnpm test:browser` was not re-run at this target (by instruction), and real Cursor F5 was not exercised (spec: not claimed).
- Check was not required and was not run.

## Gates

- Verify: `pnpm verify` passed at completion (79 files, 949 tests); full `pnpm test:browser` 234 passed after the last runtime-affecting change (F-26 UTF-16 caps; later changes were lint config, tests and docs); chrome.js 252.96 kB / 81.13 kB gzip (+1.42 kB raw, +0.23 kB gzip vs 251.54 / 80.90); frame runtime IIFE has no zod (`runtime.test.ts`).
- Spec review: dual (Opus 5.5 Breaker + Sonnet 5.5 Literalist), both NEEDS-FIXES, all P1s applied by /feature-review-fix.
- Audit: explicit `/audit current`, dual (Opus 5.5 breaker + Sonnet 5.5 literalist), plus fresh re-review rounds; 0 P0/P1; F-12..F-24 closed.
- Independent review: selected (`when-sensitive`: frame → chrome messages are a trust boundary); automatic fresh subagent, five passes, each on a new checkpoint after fixes: b67f66d (raised F-25), 9a38b74 (closed F-25; raised F-26..F-29), 53031bf (closed F-26, F-28, F-29; reopened F-27; raised F-30), 2cc1f17 (closed F-30; reopened F-27; raised F-31), b254d93 (closed F-27, F-31; no new findings). The receipt below is the final pass.
- Check: `manual`, not requested. Try guide (`when-testable`): skipped, no new user-visible behavior; the change is observable only as dropped malformed frame messages.
- Left as remaining risk, not findings: stale `(chromeMessages.ts)` pointer in a `frameMessages.ts` comment (predates 11g3); `zodImports.test.ts` scans line-start imports under `src/` only.
