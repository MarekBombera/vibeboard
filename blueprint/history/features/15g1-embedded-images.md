# Feature: Embedded images

**From build-plan:** feature 15g1
**Build attempt:** 1
**Branch:** feature/embedded-images

## Goal

Frames stop paying for base64 images. An MCP write that adds a big `data:image/...;base64` value
returns a warning that names its size and points at `.vibeboard/assets/`; a new `extract_images`
tool moves the embedded images of an existing frame into asset files and rewrites the references,
without the base64 ever passing through the agent. What it leaves is counted by reason. Exports
copy each frame's assets next to its `index.html`, and the `canvas.html` preview inlines the images among them (within a shared size budget, F-592), so a
handoff shows the images, extracted or not.

Notion acceptance check (15g proposal 1, word for word): "the landing frames drop about 114 K units
each, and the footer preview renders the same."

Plan: `blueprint/reference/0.5.4/build-plan.md` § 15g1 (revised after `plan-review.md`); D8, D9, D10
accepted by Bombic on 2026-12-13. Spec written in a cloud session on 2026-12-16, dual-reviewed there
(Breaker `claude-opus-5-5`, Literalist `claude-sonnet-5-5`, both NEEDS-FIXES, findings judged and
applied), then rebuilt on the laptop with step 7 (handoff asset copies, Bombic, 2026-12-16: "go with
your recommendation"). Step 7 had its own dual review (both reviewers on `claude-opus-5-5` medium,
both NEEDS-FIXES, judged and applied); its finding that Chromium refuses `file://` images in the
sandboxed preview frames led to Bombic's call the same day: the preview inlines the images. Where
this spec decides differently from the plan it says so under **Decisions**.

## In scope

- **Warning** on MCP writes only: `set_artboard` (`html`, and `from` with or without `edits`),
  `update_artboard`, `edit_artboard`. Images **added by this write** only.
- **`extract_images({ artboardId, pageId, rootPath })`**, tool 16: extracts embedded images at the
  stamper's `src` / `poster` / `<style> url()` positions into `.vibeboard/assets/`; counts what it
  leaves, by reason.
- **Handoff asset copies**: every export (MCP `export_artboard` and the panel's Export Handoff)
  copies the `assets/` files each frame references into `<folder>/<id>/assets/`; `IMPLEMENT.md`
  step 7 says so; the reuse check compares the copies.
- **Preview images**: `canvas.html`'s srcdoc copies get those image assets as `data:` URLs (videos stay references, F-583; preview copy
  only; `index.html` keeps `assets/...`), proven by one browser test.
- One shared list of asset reference positions, owned by `src/webview/assetUrls.ts`, used by
  `stampArtboardHtml.ts`, the extractor and the export; one disk-side reference walk
  (`src/disk/assetReferences.ts`) used by the extractor, the export and the preview.
- A byte read and a write side for assets in `src/disk/assets.ts`.
- Docs and counts: skill (reference sections only), README, `docs/site/reference/mcp-tools.md` and
  `limits.md`, rule 02, `blueprint/project-plan.md` then `/overview`, system map, architecture
  review.

## Out of scope

- The panel's Edit saves, undo and redo: never warn (nowhere to show it; the panel callers drop the
  field).
- `data:` values in `srcset`, in `style=""`, in script, comments, template content or `<noscript>`,
  non-base64 `data:` (`;utf8,` SVG), and non-image `data:` (video, fonts): left as written; image
  ones are counted.
- Export: no size cap on copied assets beyond `MAX_ASSET_MB` per file and `MAX_FRAME_ASSETS` per
  frame; no deduplication across frames (each frame folder gets its own copy); no copy of assets
  referenced only from script, `style=""`, `<template>` content or `<noscript>` (the first three
  do not load in a frame either; `<noscript>` see Notes).
- Handoff staleness (`compareScannedHandoff`, the panel's stale badge, `IMPLEMENT.md` step 2) keeps
  keying on HTML hashes only; an asset change is not shown as stale (see Notes).
- 15g2, 15g3, 15g4, 15h; new Essentials lines (release rule: only 15b adds them); benchmark fixture
  changes (plan-review P2: 14a fixtures stay); a `CHANGELOG.md` entry (no 0.5.4 item has one; the
  0.5.4 bump writes the release section).
- A `baseHash` argument on `extract_images` (it checks the bytes it read; see Decisions).

## Build loop

`workflow.stepReview: feature`: build every step, present the whole feature for review at the end.
`checkpointCommits: disabled`: no step commits; `/complete` makes the one feature commit.
Per step: Vitest on the touched files (`pnpm exec vp test <file>`). `pnpm verify` once after step 5,
once after step 7 and once after step 8. One full `pnpm test:browser` at the end (AGENTS.md
**Before landing**), since `stampArtboardHtml.ts` changes and step 7 adds a browser test.

## Build steps

1. **Gate and shared positions.**
   - Gate: if the Landing — Final frames are reachable in this checkout or Bombic's workspace, find
     with read-only tools (grep for `data:image/`) where each large image sits and record it here
     under Verify. If one sits in `style=""` or `srcset`, stop and ask Bombic before step 3 (the
     acceptance check would fail). If they are not reachable, record "not reachable" and go on;
     F5 (step 9) checks it.
   - Move the stamper's position definitions into `src/webview/assetUrls.ts`:
     `ASSET_REFERENCE_POSITIONS` (readonly list of `{ tag, attribute, parents? }`: `img src`,
     `video src`, `source src` under `video` or `picture`, `video poster`, `img srcset`,
     `source srcset` under `picture`) and `CSS_URL` (the existing regex; used only with `matchAll`
     / `replace`, never `exec` / `test`, because it is `/g`). `stampArtboardHtml.ts` builds its
     three selectors from the list (no behavior change).
   - **Done when:** `stampArtboardHtml.test.ts` and `assetUrls.test.ts` pass unchanged, plus one
     new test in `assetUrls.test.ts` that the built selectors equal today's literal strings
     (`'img[src], video[src], video > source[src], picture > source[src]'`, `'video[poster]'`,
     `'img[srcset], picture > source[srcset]'`).

2. **Warning (pure) and wiring.** New `src/disk/embeddedImages.ts` exports
   `embeddedImageWarning({ html, baseHtml, artboardId, pageId })` → `EmbeddedImageWarning |
   undefined` and the type. `EMBEDDED_IMAGE_WARN_BYTES = 8192` goes in `src/disk/layout.ts` (D9).
   Rules in **Data / contracts**. Wiring:
   - `updateArtboard` (`artboardFs.ts`) computes it under the lock against `currentHtml` and adds
     `embeddedImages` to `UpdateArtboardResult` only when defined. `update_artboard` gets it through
     its existing spread. Panel callers (`panelEdit.ts`, undo / redo) pick their fields and drop it;
     the scan (one linear regex pass) runs on their writes too, an accepted cost.
   - `rewriteArtboard` passes `written.embeddedImages` through; `patchArtboard` adds it to
     `PatchArtboardResult` when present. `editArtboard` (panel) keeps picking its fields.
   - `readCopySource` returns `{ html, sourceHtml }` (update its six `artboardEditFs.test.ts`
     assertions). `set_artboard`'s op computes the warning with `baseHtml` = `sourceHtml` for
     `from`, `''` for `html`, and adds it to both returns (`frame` and `placementError`).
   - **Done when:** `embeddedImages.test.ts` (Vitest, HTML built in the test) proves: 8,191 decoded
     bytes no warning, 8,193 one warning, exactly 8,192 none; an image already in the base gets
     none, also when the base copy is line-wrapped differently; seven added images give `count: 7`
     and five `images` in document order; padding is subtracted (the figure equals
     `Buffer.from(payload, 'base64').length` for 0, 1 and 2 `=`); a payload wrapped over lines
     counts in full; `next` equals the contract text with that call's ids. And an MCP test
     (`artboardTools.test.ts`) shows: one `edit_artboard` that adds an image returns
     `embeddedImages` and a second edit elsewhere in that frame does not; `set_artboard({ from })`
     of that frame does not; `update_artboard` adding one does; `set_artboard({ html })` with one
     does, on a `placementError` return too.

3. **Reference walk and extraction plan (pure).** New `src/disk/assetReferences.ts`:
   `assetReferences(html)` and `inlineAssetReferences({ html, dataUrls })`, plus the raw-slice
   position walk both modules share. In `embeddedImages.ts`: `planImageExtraction(html)` and
   `spliceImageReferences({ html, ranges })`. Types and rules in **Data / contracts**. Both parse
   with `parseArtboardDocument` (`commentTarget.ts`, source locations on) and work on raw source
   slices; `planImageExtraction` walks template content (to count it), `assetReferences` never
   does.
   - **Done when:** Vitest proves:
     - every extractable position is found: `img src`, `video src`, `video > source src`,
       `picture > source src`, `video poster` (each with double, single and no quotes, and spaces
       around `=`), `url()` in an HTML `<style>` in its three quote forms, in a CRLF document, and
       in an SVG `<style>` with plain text;
     - each place reason is counted and not extracted: `srcset` (two images in one `srcset` count
       2), `style=""`, `<script>`, a comment, `<template>` content (an `img src` inside it too), a
       `<noscript>` or `<title>` text, a duplicate `src` attribute (catch-all `other-place`), an
       SVG `<style>` holding CDATA (`encoded`), an attribute with `&` in its raw value (`encoded`);
     - each value reason: `data:image/svg+xml;utf8,…` and `data:image/png,…` (`not-base64`), a
       bad character, a `%` and wrong padding (`bad-base64`), a magic-byte mismatch
       (`type-mismatch`), `image/jpg` and `image/tiff` (`unlisted-type`), an image whose estimate
       is over `MAX_ASSET_MB` (`too-large`; a long `A…` run, no decode), while the other images in
       the same document still extract;
     - a line-wrapped base64 payload extracts;
     - the same image twice gives one entry with two ranges;
     - `assetReferences` lists every `assets/` reference with its range at the positions, `srcset`
       candidates and `url()` values included, in the stamper's order (`src`, then `poster`, then
       `srcset`, then `<style>`; each in document order); never one from `style=""`, script,
       `<template>` content or `<noscript>`; references past the first `MAX_FRAME_ASSETS` distinct
       names are left out;
     - `inlineAssetReferences` replaces exactly those ranges with the given `data:` URLs (a name
       with no entry keeps its text) and leaves every other byte unchanged;
     - every byte outside the spliced ranges is unchanged;
     - for each test document, extracted references plus skipped counts equal the number of
       case-insensitive `data:image/` occurrences in the HTML.

4. **Asset byte read and write side.** In `src/disk/assets.ts`:
   - `readAssetBytes({ workspaceRoot, name, signal? })` → `{ bytes, mimeType } | { refused }`:
     today's `readAsset` body (name, type, lstat walk, `readCapped`) returning bytes; `readAsset`
     becomes a one-line wrapper that builds the `data:` URL from it (its tests unchanged).
   - `writeAsset({ workspaceRoot, name, bytes })` → `'written' | 'reused' | 'conflict'` per
     **Data / contracts**. Widen `writeUtf8`'s `contents` to `string | Uint8Array` and use it for
     the temp-then-rename write; its `encoding: 'utf8'` option stays (Node ignores it for bytes).
   - **Done when:** `assets.test.ts` proves: `readAsset` tests pass unchanged; a new file is written
     and `readAssetBytes` returns the same bytes; the same bytes again is `reused` and the file is
     untouched (mtime); different bytes under that name is `conflict` and the file is unchanged; a
     symlink at the file name and a directory at the file name are each `conflict` (never
     followed, nothing written elsewhere); a symlinked or non-directory `.vibeboard/assets/` throws
     `DiskError` naming `.vibeboard/assets/` and writes nothing; a missing `assets/` folder is
     created, and an `EEXIST` from its `mkdir` (test seam: call `writeAsset` twice in parallel)
     still writes.

5. **`extract_images` op and tool.** `extractImages({ page, artboardId })` in `artboardEditFs.ts`:
   - `readExactArtboardHtml` + `hashHtml`; `planImageExtraction`.
   - For each planned image in plan order, outside the lock: if its name is new and the distinct
     set (`existingAssetNames` plus names already written or reused in this call) holds
     `MAX_FRAME_ASSETS`, skip it as `asset-cap`; else `writeAsset`. `conflict` skips it as
     `name-conflict` (it takes no cap slot); `written` or `reused` keeps its ranges.
   - Then always `rewriteArtboard({ baseHash: <hash read> })`, whose `rewrite` returns
     `spliceImageReferences` of the kept ranges over the bytes it is given (equal hash = equal
     bytes). With no kept range the rewrite returns the same bytes, so `rewriteArtboard`'s
     same-bytes branch gives `changed: false`, `generation` and `hash` and writes nothing.
   - Tool: `EXTRACT_IMAGES_TOOL` in `toolNames.ts`; its schema in `artboardToolInputSchemas`
     (`artboardTools.ts`); exported `registerExtractImagesTool(server)` in `artboardTools.ts`,
     called in `vibeboardMcpServer.ts` right after `registerGuideTool`, so it is the last tool in
     `tools/list` and the cached prefix holds. `runOnPage`, `createIfFresh: false`;
     `annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false }`; result
     carries `path`.
   - **Done when:** Vitest over a temp workspace proves: a synthetic frame with one
     113,571-unit WebP payload (built in the test) shrinks by at least 113,000 UTF-16 units and its
     `generation` bumps once; the asset file exists and `readAsset` of the rewritten reference
     returns the same `data:` URL; a second call returns `changed: false` and writes nothing; two
     frames with the same image give one file (the second call reports it in `extracted`); a
     pre-existing file with that name and other bytes leaves that image embedded, counted as
     `name-conflict`, while the frame's other images extract; with `MAX_FRAME_ASSETS` distinct
     assets already referenced, a new image is `asset-cap` and an image whose name is already
     referenced still extracts; an HTML change between the read and the lock (test seam: change the
     file from a wrapped `writeAsset`) is `conflict` with the HTML untouched; and the contract tests
     (`toolSchemas.contract.test.ts`, `artboardTools.contract.test.ts`) prove an unknown key and a
     missing `artboardId` are `INVALID_ARGS`, and `extract_images` is the last name in `tools/list`.
     `pnpm verify` green.

6. **Renders the same.** In `stampArtboardHtml.test.ts`: the output of `spliceImageReferences`
   for a document with one image at each extractable position, stamped with a fake `loadAsset`
   that answers each `assets/<name>` with the original `data:` URL, has every position resolved to
   that URL (none left as `assets/…`).
   - **Done when:** that test passes; a mutation probe that drops `video poster` from
     `ASSET_REFERENCE_POSITIONS` fails step 1's selector test in `assetUrls.test.ts` (1 of the
     item's 1-3 probes).

7. **Handoff asset copies and preview images** (`src/disk/exportFs.ts`, `src/disk/handoff.ts`,
   `src/disk/handoffCanvasHtml.ts`, `src/disk/layoutFs.ts`).
   - One read pass: in `exportArtboard`, right after `exportFrames` is built and before the
     `reuseFresh` branch, read every distinct name from all frames' `assetReferences` once with
     `readAssetBytes` into a `Map<name, { bytes, mimeType } | refused>`. Log each refused or
     missing name once (`logStderr`, the `AssetRefusedError` message, which already quotes the
     name); never an error. Each `LeafFrame` gets `assets: { name, bytes, mimeType }[]` (its read
     names), and the same frames feed both the reuse check and the write.
   - Leaf copies: each frame asset becomes the leaf file `[folder, id, ASSETS_DIR,
     ...name.split('/')]` (safe: only names `readAssetBytes` accepted reach it) with its bytes.
   - `HandoffLeafFile.contents` becomes `string | Uint8Array`; `writeHandoffLeaf` writes both
     through `writeUtf8`. Leaf write errors stay `DISK_ERROR` as today; the existing orphan-leaf
     `ponytail:` names asset writes too.
   - `isLeafCurrent` compares a byte file through a new `readBytesIfExists` in `layoutFs.ts`
     (shares `layoutEntryKind`: `undefined` when missing, `DiskError` when not a regular file),
     after checking the file's `lstat` size equals the expected length (no full read of a wrong
     size); text as today.
   - Preview: `buildPreviewFrameHtml` runs `inlineAssetReferences` over the frame HTML with each
     read `image/*` asset as `data:<mimeType>;base64,<bytes>` (F-583: videos stay references) before injecting the base and runtime; the
     frame's `index.html` is untouched. Reword the `handoffCanvasHtml.ts` `ponytail:`: images share one size budget (F-592),
     frame HTML has no cap (every frame's HTML twice), instead of "assets/ not copied".
   - `IMPLEMENT.md` (`buildCanvasImplementMarkdown`): `## Files` gets a `<folder>/<id>/assets/`
     line next to the `index.html` line; step 7 reads: "Each frame's `assets/...` files are copied
     into `<folder>/<id>/assets/` next to its `index.html`. Copy those files (not the
     `.vibeboard/` folder) into the app's own assets. A reference with no file there was missing or
     refused in `.vibeboard/assets/`." (wording may be tightened; the snapshot is updated on
     purpose.)
   - **Done when:** `handoff.test.ts` proves: a frame referencing `assets/a.png` (in `src`),
     `assets/icons/b.svg` (in a `<style> url()`) and `assets/gone.png` (missing) exports
     `<folder>/<id>/assets/a.png` and `…/assets/icons/b.svg` byte-equal to the sources and no
     `gone.png`, and logs `gone.png` once; a symlinked asset is not copied; a reference only in
     `style=""` or `<template>` is not copied; two frames using one asset each get a copy and the
     asset is read once (test seam: a spy on the read); a second `reuseFresh` export with nothing
     changed is `reused: true`; changing an asset's bytes gives `reused: false`; deleting a copied
     asset from the leaf gives `reused: false`; `assets/late.png` referenced while missing,
     exported, then created, with the HTML unchanged, gives `reused: false` and the new leaf holds
     `late.png`; `canvas.html` holds the `data:` URL of `a.png` in the frame's srcdoc and no
     `assets/a.png` there, while that frame's `index.html` still says `assets/a.png`; the
     `IMPLEMENT.md` snapshot holds the new step 7 and Files line (`handoff.test.ts`'s old step 7
     string is replaced).
   - **Browser test** (new `tests/browser/handoffPreview.spec.ts`, importing
     `src/disk/assetReferences.ts` as other specs import `src/disk`): a page written to a temp
     folder and opened over `file://` holds one `sandbox="allow-scripts"` srcdoc iframe whose
     `srcdoc` is `inlineAssetReferences` of `<img src="assets/a.png">` with a real 1×1 PNG `data:`
     URL; the image's `naturalWidth` is 1. A control frame with the plain `assets/a.png` reference
     and the file next to the page gives `naturalWidth` 0 (proves the refusal the inlining avoids).
     `pnpm verify` green.

8. **Docs, counts, map.**
   - `skills/vibeboard/SKILL.md`: `## Tools` gets one `extract_images({ artboardId, pageId })` line
     after `get_guide` (`extracted`, `skipped`; writes return `embeddedImages` with its `next`). The
     images line in `## Writing artboard HTML` replaces "`data:` images work but cost tokens" with:
     writes warn on a `data:` image over 8 KB, and `extract_images` moves those in `src`, `poster`
     and `<style> url()` into assets. The handoff workflow line, if it says to copy assets by hand,
     follows `IMPLEMENT.md` (copied assets, not by hand). No Essentials change. `agentSkill.test.ts`: the tool is in
     `DOCUMENTED_TOOLS` through `artboardToolInputSchemas`, and a new assertion that the skill
     states `${EMBEDDED_IMAGE_WARN_BYTES / 1024} KB`.
   - `README.md`: badge and "15 tools" line → 16, an `extract_images` row in the tool table, and
     any "copy assets yourself" handoff sentence.
   - `docs/site/guides/handoff.md`: the note "Files in `.vibeboard/assets/` are copied by hand."
     becomes "Each frame's assets are copied into `<folder>/<id>/assets/`, and `canvas.html` shows
     them."
   - `docs/site/reference/mcp-tools.md` (description, count, tool list) → 16 tools with the new
     tool; `docs/site/reference/limits.md`: "Self-contained frames" gets the 8 KB write warning
     and `extract_images`; in "Handoff", "Copy `.vibeboard/assets/` yourself." becomes "Each
     frame's assets are copied next to its `index.html`." `siteDocs.test.ts` passes.
   - `.claude/rules/02-mcp-webview.md`: one MCP tools bullet for `extract_images` (assets outside
     the lock, then `rewriteArtboard`; skips counted, not raised; last in `tools/list`),
     `extractImages` added to the not-re-entrant list, and the `export_artboard` bullet names the
     asset copies in the leaf.
   - `blueprint/project-plan.md`: "15 tools" → 16, and the handoff layout line (the one with
     `<group-slug>/<frame-id>/index.html`) adds `<frame-id>/assets/`; then run the installed
     `overview` skill (never hand-edit `project-overview.md`).
   - `blueprint/context/system-map.md`: the MCP → disk write path (`extract_images`: asset files
     under `.vibeboard/assets/` outside the lock, then one compare-and-write of the HTML), the
     `embeddedImages` result field, and the export's asset copies; then the architecture review per
     `docs/architecture/README.md` (`scripts/check-architecture.mjs` green).
   - **Done when:** `pnpm verify` is green and `pnpm test:browser` is green in full.

9. **F5 (manual, recorded in the spec's Verify).** On a copy of Landing — Final, ask the agent to
   extract the images from both frames: each frame drops by about 114 K units (`list_artboards`
   `size`); the footer preview renders the same in the panel; `.vibeboard/assets/` holds one new
   file. Then export: `canvas.html` opened in Chrome (from the file, `file://`) shows the footer
   preview in both frames, and each frame folder holds `assets/<name>`.
   - **Done when:** each check is recorded as passed, failed or untested with the reason.

## Files / areas

- `src/webview/assetUrls.ts` (+ test): `ASSET_REFERENCE_POSITIONS`, `CSS_URL`.
- `src/webview/stampArtboardHtml.ts` (+ test): selectors from the list.
- `src/disk/assetReferences.ts` (new, + test): the raw-slice position walk, `assetReferences`,
  `inlineAssetReferences`.
- `src/disk/embeddedImages.ts` (new, + test): warning, plan, splice, MIME table, sniffing.
- `src/disk/layout.ts`: `EMBEDDED_IMAGE_WARN_BYTES`.
- `src/disk/assets.ts` (+ test): `readAssetBytes`, `writeAsset`.
- `src/disk/layoutFs.ts`: `writeUtf8` contents type, `readBytesIfExists`.
- `src/disk/artboardFs.ts`: `updateArtboard` result field.
- `src/disk/artboardEditFs.ts` (+ test): `rewriteArtboard` / `patchArtboard` field,
  `readCopySource` shape, `extractImages`.
- `src/disk/exportFs.ts`, `src/disk/handoff.ts`, `src/disk/handoffCanvasHtml.ts` (+
  `handoff.test.ts`, snapshots); `tests/browser/handoffPreview.spec.ts` (new).
- `src/mcp/toolNames.ts`, `src/mcp/artboardTools.ts` (+ tests), `src/mcp/vibeboardMcpServer.ts`.
- `skills/vibeboard/SKILL.md`, `src/mcp/agentSkill.test.ts`, `README.md`,
  `docs/site/reference/mcp-tools.md`, `docs/site/reference/limits.md`,
  `docs/site/guides/handoff.md`,
  `.claude/rules/02-mcp-webview.md`, `blueprint/project-plan.md` (+ generated overview),
  `blueprint/context/system-map.md`, `docs/architecture/` (generated by its workflow only).

## Data / contracts

**Occurrences.** An occurrence is each case-insensitive `data:image/` in the HTML, identified by its
UTF-16 start offset. Every occurrence is either extracted or counted under exactly one skip reason.

**Warning detector** (text scan, no parse): at an occurrence, header
`data:image/<subtype>` (`[a-z0-9.+-]+`), optional `;name=value` parameters, then `;base64,`; the
payload is the longest run of base64 characters and ASCII whitespace that starts and ends with a
base64 character (`[A-Za-z0-9+/=]`), where whitespace continues the run only across a line break
(the next word on the line, such as a `srcset` ` 1x` or ` alt=a`, stays out; F-601). An occurrence without `;base64,` is not an image to the
detector. `estimatedBytes = floor(n × 3 / 4) − (trailing '=' count)`, where `n` is the number of
non-whitespace payload characters (no decode). Identity for "already in the base" = the
lower-cased MIME plus the payload with whitespace removed; an image that spans lines has a second
identity without its last line, and it matches the base when either identity is among the base
images' (the next line's first word, such as `alt=a` or prose, may end the run; F-607).

**Warning.** `embeddedImageWarning({ html, baseHtml, artboardId, pageId })`: every detected image
in `html` whose identity is not among `baseHtml`'s and whose `estimatedBytes >
EMBEDDED_IMAGE_WARN_BYTES` (8,192). Undefined when none. On the tool result as `embeddedImages`:

```ts
type EmbeddedImageWarning = {
	count: number; // every image over the threshold added by this write
	images: { mime: string; bytes: number }[]; // at most 5, document order; bytes = estimatedBytes
	next: string;
};
```

`next`, with the call's real ids (both match their id patterns, so no quoting issue):
`Embedded images over 8 KB cost tokens on every read. Call extract_images({ artboardId: "<artboardId>", pageId: "<pageId>" }) to move those in src, poster or <style> url() into .vibeboard/assets/.`
The write always succeeds; never `isError`. Absent from results when undefined.

**Extraction plan.**

```ts
type SourceRange = { start: number; end: number }; // UTF-16 offsets into the HTML, end exclusive
type PlannedImage = {
	name: string; // '<16 hex>.<ext>'
	mime: string;
	bytes: Uint8Array; // decoded
	ranges: SourceRange[]; // one per reference, ascending, never overlapping
};
type SkipReason =
	| 'template' | 'script' | 'comment' | 'srcset' | 'style-attribute' | 'other-place'
	| 'encoded' | 'not-base64' | 'too-large' | 'unlisted-type' | 'bad-base64' | 'type-mismatch'
	| 'asset-cap' | 'name-conflict'; // the last two are added by extractImages
type ExtractionPlan = {
	images: PlannedImage[]; // in order of first reference
	skipped: Map<SkipReason, number>;
	existingAssetNames: Set<string>; // the distinct names of assetReferences(html)
};
// assetReferences.ts
type AssetReference = { name: string; range: SourceRange }; // name = assetName(value)
assetReferences(html: string): AssetReference[] // stamper order; first MAX_FRAME_ASSETS distinct names only
inlineAssetReferences({ html, dataUrls }: { html: string; dataUrls: ReadonlyMap<string, string> }): string
spliceImageReferences({ html, ranges }: { html: string; ranges: { range: SourceRange; name: string }[] }): string
```

`spliceImageReferences` replaces each range with `assets/<name>`, right to left; ranges must be
sorted and disjoint (a programmer error otherwise).

**Raw slices.** All checks read the raw source, never parse5's decoded values.

- Attribute value range: inside `sourceCodeLocation.attrs[name]`, after the first `=` and any ASCII
  whitespace; a `"` or `'` there opens a quoted value that ends before the same quote; else the
  value runs to the end of the attribute span. The range is then trimmed of ASCII whitespace at both
  edges. A raw value containing `&` is `encoded`.
- HTML `<style>`: `CSS_URL` runs over the raw slice between the start tag's end and the end tag's
  start (raw text is never decoded; CRLF stays as written). The value range is the matched
  `url()` value without its quotes.
- SVG `<style>`: the same, but a raw slice containing `&` or `<` (character references, CDATA) makes
  every occurrence in it `encoded`.

**Decision order per occurrence** (first match wins):

1. Place, from the node holding it: inside `<template>` content → `template`; `<script>` text →
   `script`; a comment → `comment`; a `srcset` attribute → `srcset`; a `style` attribute →
   `style-attribute`; any other attribute, text node or `<style>` text outside a `url()` value →
   `other-place`. An occurrence no visited node accounts for (attributes parse5 dropped, such as a
   duplicate attribute or one on an end tag) → `other-place` (total minus accounted).
2. Position: an HTML-namespace element and attribute in `ASSET_REFERENCE_POSITIONS` other than
   `srcset` (`parents`: its parent is one of the named HTML elements), or a `url()` value in a
   `<style>`; the trimmed value must start with the occurrence, else `other-place`. Then `encoded`
   per **Raw slices**.
3. Shape: the header must be `data:image/<subtype>` plus optional `;name=value` parameters plus
   `;base64,` (else `not-base64`). The payload is everything after that comma to the value's end.
4. `too-large`: `estimatedBytes` (whitespace not counted) over `MAX_ASSET_MB` MiB; decided before
   any decode.
5. `unlisted-type`: the lower-cased MIME is not in the extension table.
6. `bad-base64`: after removing ASCII whitespace, the payload must match `^[A-Za-z0-9+/]*={0,2}$`,
   have a length that is a multiple of 4, and equal `Buffer.from(p, 'base64').toString('base64')`.
   A `%` (percent-encoding) fails it.
7. `type-mismatch`: the magic bytes do not match the MIME.

- Extension table: for each `image/*` value in `ASSET_MIME_TYPES`, the first extension that maps to
  it (png, apng, jpg, gif, webp, avif, svg, ico, bmp). Never interpolate the MIME text.
- Magic bytes: png and apng `89 50 4E 47 0D 0A 1A 0A`; jpeg `FF D8 FF`; gif `GIF87a` or `GIF89a`;
  webp `RIFF` then `WEBP` at 8; avif `ftyp` at 4 and brand `avif` or `avis` at 8; bmp `BM`; ico
  `00 00 01 00`; svg: decodes with `TextDecoder('utf-8', { fatal: true })` and contains `<svg`
  (case-insensitive).
- Name: `<first 16 hex of sha256(bytes)>.<ext>`; reference written: `assets/<name>`.
- `assetReferences`: every value at the stamper's positions whose `assetName` resolves: `src` and
  `poster` (the trimmed value range, **Raw slices**), each `srcset` candidate URL (split as the
  stamper does; the range is the candidate's URL only), and `url()` values in `<style>`. A raw
  value containing `&` is skipped (as `encoded` is). Order: the stamper's collection order (`src`
  positions, then `poster`, then `srcset`, then `<style>`, each in document order), so the first
  `MAX_FRAME_ASSETS` distinct names equal the set the panel loads. Never walks `<template>`
  content; `<noscript>` is text to parse5 (scripting on), so its references are not found (see
  Notes).
- `inlineAssetReferences`: replaces each range whose name has a `dataUrls` entry with that URL,
  right to left; everything else stays. A `data:` URL is safe in every position (base64, no quote,
  space, `>` or `)`), and Chromium's `srcset` parser keeps a comma inside a URL.

**`writeAsset({ workspaceRoot, name, bytes })`.** `name` is one segment matching
`^[0-9a-f]{16}\.[a-z]+$` (else a thrown programmer error).

- `.vibeboard/` and `.vibeboard/assets/` are lstat-checked: each must be a directory, not a
  symlink. A missing `assets/` is made with a non-recursive `mkdir`; `EEXIST` there is fine; it is
  lstat-checked again. A bad folder throws `DiskError` naming `.vibeboard/assets/` (the whole call
  fails before any HTML write).
- The file is lstat-checked. Missing: `writeUtf8({ filePath, contents: bytes, relativePath:
  '.vibeboard/assets/<name>' })` → `written`. A regular file: `readAssetBytes` and compare `sha256`
  → `reused`, else `conflict`; a refusal → `conflict`. A symlink, directory or other kind →
  `conflict`.
- Other filesystem errors throw `DiskError`. Asset files already written stay; they are
  content-named and harmless.
- Concurrency: in one process, every tool runs through `enqueueDiskOp`, so two `extract_images`
  calls never overlap (no clash on `writeUtf8`'s per-pid temp name). Two processes use different
  temp names; the same name always holds the same bytes, so a rename over the other's file is
  harmless.

**`extract_images` tool.** Args: `z.strictObject({ artboardId: required string, pageId?,
rootPath? })`. Result (plus `page` from `runOnPage`):

```ts
{
	artboardId: string; changed: boolean; generation: number; hash: string; path: string;
	extracted: { path: string; bytes: number; references: number }[]; // 'assets/<name>', decoded bytes; written or reused
	skipped: { reason: SkipReason; count: number }[]; // reasons with count > 0, in the SkipReason order above
}
```

Errors: existing codes only: `ARTBOARD_NOT_FOUND`, `INVALID_ARTBOARD_ID`, `INVALID_ARGS`,
`conflict` (the HTML changed since the read: the HTML is not written, no `extracted` / `skipped`
result; retry), `WORKSPACE_BUSY`, `PAGE_NOT_FOUND`, `NO_WORKSPACE`, `DISK_ERROR`. The description is
short and Agent-facing: what it does, which positions move, that skips are counted not raised,
`conflict` and `WORKSPACE_BUSY` mean retry.

**Handoff leaf.** `handoff/<exportId>/<folder>/<id>/assets/<name>` holds a byte copy of
`.vibeboard/assets/<name>` for each distinct name in that frame's `assetReferences` that
`readAssetBytes` read (nested names keep their folders, at most the `assets.ts` segment limit). The
frame's `index.html` is unchanged (Pristine); its `assets/...` references resolve relative to it.
`canvas.html`'s srcdoc copy of the frame carries its `image/*` assets as `data:` URLs instead, within the shared image budget (F-592) (videos stay references: inlining them could pass V8's longest string and fail the export, F-583) (Chromium
refuses `file://` images in a sandboxed srcdoc frame, an opaque origin). The reuse rule is
unchanged: reuse only when the leaf holds, byte for byte, every file a new export would write now,
copies and `canvas.html` included; extra files in the leaf are not checked (see Decisions).

**Disk.** New write paths: MCP → `.vibeboard/assets/<hash>.<ext>` (outside the lock, temp then
rename, never over different bytes), then the frame HTML through `rewriteArtboard` →
`updateArtboard` under `withWorkspaceLock` (meta generation bump as any write); export →
`handoff/<exportId>/<folder>/<id>/assets/` (inside `writeHandoffLeaf`, like the leaf's other files).
No new file kinds, no schema change.

## Testing

- Vitest: `embeddedImages.test.ts` and `assetReferences.test.ts` (new), `assets.test.ts`, `artboardEditFs.test.ts`,
  `handoff.test.ts`, `artboardTools.test.ts` and the contract tests, `assetUrls.test.ts`,
  `stampArtboardHtml.test.ts`, `agentSkill.test.ts`, `siteDocs.test.ts`. HTML and image bytes are
  built in the tests (PNG, JPEG, GIF, WebP headers plus padding to reach a size); no fixture files.
- Mutation probes (1-3): step 6's position probe; the warning's `>` vs `>=` boundary
  (`embeddedImages.test.ts` 8,192 case); the reuse byte compare of a copied asset
  (`handoff.test.ts` changed-asset case).
- Browser: one new spec, `handoffPreview.spec.ts` (step 7); the full `pnpm test:browser` must stay
  green (stamper change).
- Baseline `pnpm verify` at `/feature` on the laptop (2026-12-16, `main` at `86abd58` plus the
  uncommitted root-safe `handoff.test.ts` fix): green, 1,697 passed, 37 skipped. The cloud run
  earlier that day failed one case only because the container ran as root (`chmod` is ignored);
  that case now skips under root, as other root-sensitive tests do.

## Verify

**Status:** verified for steps 1-8 (2026-12-16); step 9 (F5) untested.

- **Gate (step 1):** reachable in Bombic's workspace (`vibeboard-site/.vibeboard/pages/page-5/`).
  `artboard.html` and `full-page-mobile.html` (Landing — Final) each hold exactly one `data:image/`
  occurrence: `<img alt="The Vibeboard landing page…" src="data:image/webp;base64,…">`, 113,548
  base64 units, in `img src` (extractable). No `style=""` or `srcset` image: no stop.
- **Steps 1-8:** each step's focused Vitest passed before the next.
- **Order deviation:** `pnpm verify` ran after step 8 instead of after steps 5 and 7, because the
  skill and site-docs guards fail until step 8 documents the new tool. No product change.
- **`pnpm verify`:** green on the final tree after the audit fixes, 2026-12-16: 1,732 passed,
  37 skipped (baseline 1,697).
- **`pnpm test:browser`:** green in full on the same final tree, 2026-12-16: 506 passed (`parallel`
  and `serial` both ran), 288 skipped (284 gallery, 4 showcase, local only). No tracked file
  changed between that run and this record.
- **Audit:** `/audit current`, dual review on `claude-opus-5-5` (medium). F-583 (P1) and F-592 (P2)
  fixed and closed after dual re-review; P3s F-584, F-586 to F-588, F-591, F-593, F-594, F-596 to
  F-599 closed; open P3s F-585, F-589, F-590; unverified F-595, F-600. No P0 or P1 open.
- **Independent review 1** (`/audit independent current` on checkpoint `49ec61d`, automatic, dual
  Breaker + Literalist on `claude-opus-5-5`): passed with P3s F-601 to F-606, all fixed and closed
  (P3, no re-review), each fix's check proven by a probe that restores the old code (all killed):
  the warning run crossing whitespace on one line (F-601), the re-parse in the preview (F-602),
  inlining turned off in the real `buildCanvasPreviewHtml` (F-603).
- **After the review fixes, 2026-12-16:** `pnpm verify` green, 1,734 passed, 37 skipped;
  `pnpm test:browser` green in full, 506 passed (`parallel` and `serial` both ran), 288 skipped
  (284 gallery, 4 showcase). No tracked file other than `*.md` changed after either run.
- **Independent review 2** (checkpoint `189257a`, automatic, dual Breaker + Literalist on
  `claude-opus-5-5`): passed with P3s F-607 to F-610, all fixed and closed (P3, no re-review); the
  F-607 test fails with the second identity removed (probe killed).
- **After the review 2 fixes, 2026-12-17:** `pnpm verify` green, 1,734 passed, 37 skipped;
  `pnpm test:browser` green in full, 506 passed (`parallel` and `serial` both ran), 288 skipped.
  No tracked file other than `*.md` changed after either run.
- **Mutation probes (3, all killed):**
  - dropping `video poster` from `ASSET_REFERENCE_POSITIONS` fails `assetUrls.test.ts`;
  - `>` to `>=` on the warning threshold fails `embeddedImages.test.ts`;
  - removing the copy byte compare in `isLeafCurrent` fails `handoff.test.ts`. The first draft of
    that test missed it: a changed source asset also changes `canvas.html` (it inlines the asset),
    so only a same-size edit of the leaf's own copy reaches the byte compare. The test now does that.
- **Step 9 (F5):** untested. It needs Cursor with the Extension Development Host and an agent
  (Bombic). Checks still open: frame size drop on both Landing frames, the footer renders the same,
  one new asset file, `canvas.html` over `file://` shows the footer image, each frame folder holds
  `assets/<name>`.
- **Docs:** skill, README (16 tools), `docs/site/` (mcp-tools, limits, handoff guide), rule 02,
  `project-plan.md`, `project-overview.md` (via `overview`), system map, architecture diagram
  (rendered, review recorded, gate green).
- **Known gaps (as planned):** an asset changed after an export shows no stale badge (the next
  `export_artboard` still writes a new leaf); `<noscript>` references are not copied (`ponytail:` in
  `assetReferences.ts`); every export reads each referenced asset in full (`ponytail:` in
  `exportFs.ts`).

## Notes for the AI

- The warning never refuses and never adds `isError`; no panel code changes.
- Never spread a result that holds HTML strings into a tool result (`rewriteArtboard`'s result has
  `html` / `baseHtml`): pick fields, as `patchArtboard` does.
- Lock rule: `extractImages` never holds the lock while writing assets or calling
  `rewriteArtboard` (it takes the lock through `updateArtboard`).
- The rewritten text is the literal `assets/<name>`, inside the existing quotes or `url()`
  parentheses; quote characters and everything else stay as they were (Pristine).
- parse5 parses with scripting on, so `<noscript>` content is text: its images are `other-place`
  and its `assets/` references are not copied, even though the stamper's `DOMParser` resolves
  them. Mark it `ponytail:` in `assetReferences.ts` (upgrade path: a second parse with scripting
  off).
- Handoff staleness still keys on HTML hashes: an asset changed after an export shows no stale
  badge, though the next `export_artboard` writes a new leaf (the reuse check compares the
  copies). Known gap; say so in the item report.
- Rewriting a `src` can change a comment's target fingerprint, so a comment pinned on an extracted
  image may show as changed. Expected; no code.
- Export cost: every `export_artboard` now reads each distinct referenced asset once (one pass
  feeds the reuse compare, the write and the preview), even when it ends `reused: true`; that
  pass also parses each frame's references once, and the preview reuses them (F-602). Mark it
  `ponytail:` in `exportFs.ts` (ceiling: memory holds the distinct assets of one export, plus their
  base64 in `canvas.html`; upgrade path: compare by size and hash, stream the copy).
- 15b's NO_WORKSPACE text says never to edit artboard HTML, comments or layout under `.vibeboard/`
  by hand; `assets/` stays agent-writable. Keep the skill wording consistent.
- `fix/assets-symlink-escape` (`75c437c`) is on `main`; `readAssetBytes` and `writeAsset` keep its
  rules (lstat walk, no follow, capped read).
- The root-safe `handoff.test.ts` change is uncommitted on `main`; Bombic said not to commit. It
  rides along into the feature branch unless he commits it on its own first.
- Rule 03: no new dependency (parse5, `node:crypto`, `Buffer`, `TextDecoder` cover it).

**Decisions** (Tech unless marked; recorded for `/complete` and the Notion item report):

- `set_artboard({ from })` warns only for images not in the source frame (copying is not adding).
- Asset cap: a per-image `asset-cap` skip, not "refuse the whole call" (plan): partial extraction is
  safe, needs no new error code, and fits "skips are listed, not raised".
- No `baseHash` arg: the tool checks the bytes it read under the lock (`edit_artboard`'s optional
  path); `conflict` means retry.
- `writeUtf8` keeps its name after widening to bytes (19 call sites); a one-line comment notes it.
- Skips are counted by reason (a bounded list), not listed per image.
- Only `image/*`: video and font `data:` values are not touched and not counted.
- The warning counts images anywhere in the HTML (a cheap text scan); its `next` says which
  positions move.
- `embeddedImages.ts` stays one module: one job (embedded images), and the MIME table and sniffing
  are small.
- Handoff asset copies are in 15g1 (Bombic, 2026-12-16): after extraction an export depends on
  assets (plan-review P2), and today's handoffs of asset frames show broken images. Copies go per
  frame folder so `index.html` works without touching it.
- Preview images inline as `data:` in `canvas.html` only (Bombic, 2026-12-16), after the step 7
  review proved Chromium refuses `file://` images in the sandboxed srcdoc previews.
- Only `image/*` assets inline; videos are copied to the leaf but stay `assets/...` references in
  `canvas.html` (audit F-583, 2026-12-16): large shared videos inlined per frame could pass V8's
  longest string and fail every export of that page.
- Inlined images share one budget, 256 M UTF-16 units across all frames, each reference counted
  (Bombic, audit F-592, 2026-12-16): an image that no longer fits stays an `assets/...` reference
  and shows broken in the preview only (first fit), so the export never fails on size. Base64 and
  its header are ASCII, so the user docs say characters.
- A reused export can keep a copy that a new export would leave out (an asset deleted or refused
  after the export); accepted, the reuse check compares only the files a new export writes.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":44036,"specSha256":"dd75a7627442b79a92e10f72c78832c8bcd81c5161174044b6c1d49688ffb63a","branch":"refs/heads/feature/embedded-images","head":"d6888cd234783053b1b0806cb5b847b72cfbf0ed","baseRef":"refs/heads/main","baseCommit":"86abd581dfe7291d11cc1015e34c6ee9c93d1917","sourceTree":"373abbeb1a293dcf53bddc255aac6cd2cc3650d9","landing":"local-merge","absentOptional":[]} -->

## Findings

### 15g1/F-583 [P1] closed - canvas.html inlines every frame asset, videos included, so a page with large media fails to export

**File:** src/disk/handoffCanvasHtml.ts:61
**Found:** 2026-12-16 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** `buildPreviewFrameHtml` inlines every asset `readFrameAssets` read as base64, including `video src`, `video > source` and `poster`, once per frame that uses it. Assets may be 64 MB each. Several width variants sharing one large video push the preview past V8's longest string (about 537 M characters), so `buildCanvasPreviewHtml` throws a plain `RangeError`, which surfaces as `DISK_ERROR`. `buildLeafFiles` runs in both the reuse check and the write, so MCP `export_artboard` and the panel's Export Handoff both fail, even when nothing changed. The same page exports on `main`. Bombic's decision was to inline the images in the preview, not every asset.
**Suggested fix:** In `buildPreviewFrameHtml`, inline only `image/*` assets (the decision's scope). Other references stay as written, and their leaf copies still exist. Add one test that a `video` asset is copied to the leaf but not inlined in `canvas.html`.
**Resolution:** 2026-12-16: `buildPreviewFrameHtml` inlines only `image/*` assets; videos are still copied to the leaf and stay `assets/...` references in `canvas.html`. New `handoff.test.ts` case (video copied, not inlined; image inlined) fails with the filter removed (probe). Re-reviewed 2026-12-16 by /audit (found by: both; breaker and literalist on claude-opus-5-5): video path gone, leaf copies and reuse unchanged, the trim keeps ranges inside the old ones; no new defect. The image-only residual is F-592.

### 15g1/F-584 [P3] closed - The data:image/ occurrence scan is O(nodes x occurrences) and has no ponytail

**File:** src/disk/embeddedImages.ts:213
**Found:** 2026-12-16 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** `each` loops over every occurrence offset for every comment, text node, attribute and raw-text element. A probe with a 744 KB document (3,000 occurrences) took about 600 ms; multi-MB generated HTML can block the MCP queue for seconds. Rule 03 asks for a `ponytail:` on an O(n²) scan.
**Suggested fix:** Binary-search the sorted offsets for each range, or add a `ponytail:` naming the ceiling and that upgrade path.
**Resolution:** P3, no re-review. 2026-12-16: `ponytail:` on `each` names the ceiling and the binary-search upgrade path.

### 15g1/F-586 [P3] closed - url() text inside CSS strings and comments is extracted and rewritten

**File:** src/disk/assetReferences.ts:116
**Found:** 2026-12-16 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** `CSS_URL` has no CSS tokenizer, so `content:"url(data:image/...)"` and `/* url(data:...) */` count as `url()` values and `extract_images` writes `assets/<name>` into that text. The stamper already treats them the same way, so the panel is consistent, but the change now lands on disk.
**Suggested fix:** Widen the existing `ponytail:` on `CSS_URL` (`assetUrls.ts:67`) to say strings and comments are matched too.
**Resolution:** P3, no re-review. 2026-12-16: the `CSS_URL` `ponytail:` (`assetUrls.ts`) now says strings and comments match too.

### 15g1/F-587 [P3] closed - writeAsset names .vibeboard/ instead of .vibeboard/assets/ when the parent folder is bad

**File:** src/disk/assets.ts:196
**Found:** 2026-12-16 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The spec says "A bad folder throws `DiskError` naming `.vibeboard/assets/`". The `.vibeboard/` branch names `.vibeboard/` instead, and no test covers it. It is not reachable through `extract_images` (the HTML read fails first), so this is wording drift.
**Suggested fix:** Name `ASSETS_RELATIVE` in both throws.
**Resolution:** P3, no re-review. 2026-12-16: both throws name `.vibeboard/assets/` (`ASSETS_RELATIVE`).

### 15g1/F-588 [P3] closed - A <style> url() value with whitespace inside its quotes is not extracted

**File:** src/disk/assetReferences.ts:116
**Found:** 2026-12-16 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The spec's decision order says "the trimmed value must start with the occurrence". `cssUrlRanges` returns the value untrimmed, so `url(" data:image/png;base64,...")` is counted `other-place`, while the stamper's `assetName` trims the same value and loads it. Attribute values are trimmed (`attributeValueRange`).
**Suggested fix:** Trim ASCII whitespace from the range edges in `cssUrlRanges`, as `attributeValueRange` does, plus one test case.
**Resolution:** P3, no re-review. 2026-12-16: `cssUrlRanges` trims ASCII whitespace from the range edges; `url( " ... " )` added to the every-position test, which fails with the trim removed (probe).

### 15g1/F-591 [P3] closed - README's Self-contained frames limit lacks the 8 KB warning that limits.md now has

**File:** README.md:413
**Found:** 2026-12-16 by /audit (scope: current; lenses: quality) (found by: literalist)
**Why it matters:** The README bullet mirrors `docs/site/reference/limits.md`, which step 8 updated with the 8 KB write warning and `extract_images`. The two now differ on the same limit.
**Suggested fix:** Add the same sentence to README.md:413.
**Resolution:** P3, no re-review. 2026-12-16: README.md:413 carries the same 8 KB warning and `extract_images` sentence as limits.md.

### 15g1/F-592 [P2] closed - Images alone can still push canvas.html past V8's longest string

**File:** src/disk/handoffCanvasHtml.ts:67
**Found:** 2026-12-16 by /audit re-review of F-583 (scope: current; lenses: all) (found by: breaker)
**Why it matters:** The preview has no total budget. Each image is inlined once per reference (an `img` with `src` and two `srcset` candidates holds three copies) and again in every frame that uses it; assets go up to 64 MB, 256 per frame. A gallery page with 30 photos of 5 MB in 4 breakpoint frames is about 800 M base64 characters, past the limit of about 537 M, so `buildCanvasPreviewHtml` throws `RangeError` and both MCP `export_artboard` (the reuse check builds the files too) and the panel's Export Handoff fail with `DISK_ERROR`. The same page exports on `main`. The `ponytail:` says "no size cap" but not that the export then fails. Arithmetic, not a measured run.
**Suggested fix:** A running character budget in `buildCanvasPreviewHtml` (for example 256 M characters across all frames): once spent, stop adding names to `dataUrls`, so the rest stay `assets/...` and only those previews show broken images. Name the ceiling in the `ponytail:`; one test with a small budget passed in.
**Resolution:** 2026-12-16 (Bombic: fix with the budget): `buildCanvasPreviewHtml` keeps one `IMAGE_BUDGET_UNITS` budget (256 M UTF-16 units) across frames; each image charges its data: URL length once per reference, computed before encoding; past the budget the rest stay `assets/...`. New `handoffCanvasHtml.test.ts` case proves the exact cutoff and the per-reference cost (probes: `>=` and once-per-name both fail it). `ponytail:` names the budget and the upgrade path. Re-reviewed 2026-12-16 by /audit (found by: both; breaker and literalist on claude-opus-5-5): the charge equals the inserted text (same `assetReferences` list, exact padded base64 length), escaping never grows base64, output is deterministic for the reuse check; no new P0-P2. Follow-ups F-596 to F-600.

### 15g1/F-593 [P3] closed - The spec's summary, In scope and step 7 still said the preview inlines every asset

**File:** blueprint/context/current-feature.md:13
**Found:** 2026-12-16 by /audit re-review of F-583 (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Lines 13, 38 and 222-225 contradicted the same spec's Handoff leaf contract and Decision ("Only `image/*` assets inline") after the F-583 repair.
**Suggested fix:** Say image assets in those three places.
**Resolution:** P3, no re-review. 2026-12-16: all three now say images (`image/*`), videos stay references.

### 15g1/F-594 [P3] closed - The readFrameAssets ponytail said every asset's base64 is in canvas.html

**File:** src/disk/exportFs.ts:89
**Found:** 2026-12-16 by /audit re-review of F-583 (scope: current; lenses: all) (found by: literalist)
**Why it matters:** After F-583 only images are inlined, so the named ceiling was overstated.
**Suggested fix:** "(plus the images' base64 in canvas.html)".
**Resolution:** P3, no re-review. 2026-12-16: reworded as suggested.

### 15g1/F-596 [P3] closed - Docs and spec described the preview without the image budget

**File:** blueprint/context/system-map.md:10
**Found:** 2026-12-16 by /audit re-review of F-592 (scope: current; lenses: all) (found by: literalist)
**Why it matters:** After F-592 the system map's 15g1 line, the handoff guide and three spec lines (summary, step 7, Handoff leaf contract) still read as if every image is inlined; `limits.md` said characters where the rest say UTF-16 units.
**Suggested fix:** Name the budget in each place; keep "characters" for users and say why in the spec.
**Resolution:** P3, no re-review. 2026-12-16: all five places name the budget; the spec Decision says base64 is ASCII, so user docs say characters.

### 15g1/F-597 [P3] closed - The budget is first fit, but the comment and docs said the rest stay references

**File:** src/disk/handoffCanvasHtml.ts:23
**Found:** 2026-12-16 by /audit re-review of F-592 (scope: current; lenses: all) (found by: both)
**Why it matters:** An image too large for what is left is skipped and a later, smaller one can still be inlined, so "the rest" was wrong.
**Suggested fix:** Reword to "an image that no longer fits stays a reference".
**Resolution:** P3, no re-review. 2026-12-16: `ponytail:`, spec Decision, rule 02 and limits.md now say an image that no longer fits stays a reference (first fit).

### 15g1/F-598 [P3] closed - The budget test did not exercise base64 padding

**File:** src/disk/handoffCanvasHtml.test.ts:217
**Found:** 2026-12-16 by /audit re-review of F-592 (scope: current; lenses: tests) (found by: breaker)
**Why it matters:** Every fixture was a multiple of 3 bytes, so an unpadded length formula passed.
**Suggested fix:** One 31-byte fixture.
**Resolution:** P3, no re-review. 2026-12-16: b.png is 31 bytes (44 base64 units); the probe `bytes.length * 4 / 3` now fails the test.

### 15g1/F-599 [P3] closed - A comment on buildPreviewFrameHtml said what the code does

**File:** src/disk/handoffCanvasHtml.ts:66
**Found:** 2026-12-16 by /audit re-review of F-592 (scope: current; lenses: quality) (found by: literalist)
**Why it matters:** Rule 04: comment the why, never the what; the `ponytail:` already gives the why.
**Suggested fix:** Drop the sentence.
**Resolution:** P3, no re-review. 2026-12-16: dropped.

### 15g1/F-601 [P3] closed - The embedded-image warning's payload run takes in the next word, so an edit that adds no image warns again

**File:** src/disk/embeddedImages.ts:30-33 (WARN_SCAN), :146-157 (identity)
**Found:** 2026-12-16 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: both)
**Why it matters:** The payload pattern `[A-Za-z0-9+/=]+(?:[\t\n\f\r ]+[A-Za-z0-9+/=]+)*` also matches the next whitespace-separated token: ` alt=Logo` after an unquoted `src`, ` 1x` in a `srcset` candidate, prose after an image in a text node (verified with a regex probe at HEAD). Editing that token gives the image a new "already in the base" identity, so `edit_artboard` / `update_artboard` return `embeddedImages` again with no image added. This breaks the spec's "images added by this write only" and step 2 "a second edit elsewhere in that frame does not". In the srcset case the warning sends the agent to `extract_images`, which always skips srcset. The spec's own detector wording has the same flaw. The harm is a false warning only.
**Suggested fix:** End the identity at the value end, or continue the run over whitespace only when a newline is in it. Add one `embeddedImages.test.ts` case: base `alt=a` to `alt=b`, and a srcset `1x` to `2x` edit, each with no warning.
**Resolution:** P3, no re-review. `WARN_SCAN` continues a run over whitespace only across a line break; the spec's detector wording says so. Check: `embeddedImages.test.ts` "editing the word after an existing image on its line adds none (F-601)" (srcset `1x`→`2x`, `alt=a`→`alt=b`, prose); it fails with the old pattern restored (probe killed).

### 15g1/F-602 [P3] closed - Each export parses every frame's HTML with parse5 up to five times

**File:** src/disk/handoffCanvasHtml.ts:72 and :90 (`inlineAssetReferences` calls `assetReferences` again, src/disk/assetReferences.ts:225); src/disk/exportFs.ts:102, :241, :454
**Found:** 2026-12-16 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: both)
**Why it matters:** `readFrameAssets` parses each frame once. Each `buildLeafFiles` then parses it twice in `buildPreviewFrameHtml`: once to count references and once inside `inlineAssetReferences`. The MCP reuse check and the write each call `buildLeafFiles`, so a failed reuse means five parses per frame, including frames with no `assets/` reference. The Breaker measured about 224 ms per parse of a 1.4 MB frame, so about 1.1 s per large frame, on the disk-op queue (MCP) or on the extension host thread (panel Export Handoff, src/commands/exportHandoff.ts:24). Inlined images are also base64-encoded once per build. The spec's Notes claim the export reads each asset once, but they say nothing about parses.
**Suggested fix:** Have `readFrameAssets` return each frame's references and carry them on the frame. Have `buildPreviewFrameHtml` splice from that list (`spliceRanges`) and skip the walk when the frame has no image asset. If deferred, add a `ponytail:` note.
**Resolution:** P3, no re-review. `readFrameAssets` returns each frame's `assetReferences` with its assets; `buildPreviewFrameHtml` uses them (no walk when the frame has no image asset) and passes them to `inlineAssetReferences` (new optional `references`). One parse per frame per export; the base64 encode still runs once per build (cheap next to the parse). Check: `handoff.test.ts` "an export that fails reuse and writes parses each frame once (F-602)"; it fails with the re-parse restored (probe killed).

### 15g1/F-603 [P3] closed - The preview browser test proves the inlining primitive, not the canvas.html the export writes

**File:** tests/browser/handoffPreview.spec.ts:15-44
**Found:** 2026-12-16 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: breaker)
**Why it matters:** The test builds its own page from `inlineAssetReferences` with its own srcdoc escaping. It has no `<base href>` injection and no canvas runtime. `handoff.test.ts` only checks the `data:` URL as a substring. A regression in `buildCanvasPreviewHtml`'s escaping, `injectionIndex` or base injection that breaks rendering passes both tests. This is a coverage gap, not drift from the spec.
**Suggested fix:** Build the page with `buildCanvasPreviewHtml({ exportId, frames: [{ ..., assets: [{ name: 'a.png', bytes, mimeType: 'image/png' }] }] })` and assert `naturalWidth` 1 in its iframe. Keep the plain-reference control.
**Resolution:** P3, no re-review. `tests/browser/handoffPreview.spec.ts` builds the page with the real `buildCanvasPreviewHtml`, loaded through Vite's `runnerImport` with `iifeStringPlugin` (the `?iife` imports), and asserts `naturalWidth` 1 for the inlined frame and 0 for the plain-reference frame. Check: it fails with inlining turned off in `buildPreviewFrameHtml` (probe killed).

### 15g1/F-604 [P3] closed - Rule 02's list of tools whose results carry path leaves out extract_images

**File:** .claude/rules/02-mcp-webview.md:21
**Found:** 2026-12-16 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: literalist)
**Why it matters:** `registerExtractImagesTool` returns `{ ...extracted, path }` (src/mcp/artboardTools.ts:461), and spec step 5 says the result carries `path`. The rule's sentence naming the tools that carry `path` lists `set_artboard`, `update_artboard`, `edit_artboard`, `read_artboard`, `create_page` and `get_comment` only.
**Suggested fix:** Add `extract_images` to that sentence.
**Resolution:** P3, no re-review. Rule 02 now lists `extract_images` among the tools that carry `path` (read of the changed line).

### 15g1/F-605 [P3] closed - MAX_ASSET_BYTES is defined twice

**File:** src/disk/embeddedImages.ts:23 and src/disk/assets.ts:12
**Found:** 2026-12-16 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: literalist)
**Why it matters:** Both files define `MAX_ASSET_MB * 1024 * 1024`. Rule 04 says to import, never re-type, and rule 05 says never add a twin. If one copy changes, the too-large decision in extraction drifts from the read cap, and `extract_images` could write an asset that `readAssetBytes` refuses.
**Suggested fix:** Export one `MAX_ASSET_BYTES` (from `assets.ts` or `layout.ts`) and import it in the other module.
**Resolution:** P3, no re-review. One `MAX_ASSET_BYTES` in `layout.ts`, imported by `assets.ts` and `embeddedImages.ts` (read of the changed lines; `vp check` and the six disk test files pass).

### 15g1/F-606 [P3] closed - User docs say any design change marks the handoff out of date, but an asset change does not

**File:** README.md:162; docs/site/guides/handoff.md:30
**Found:** 2026-12-16 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: literalist)
**Why it matters:** Handoff staleness keys on HTML hashes only. The spec records "an asset changed after an export shows no stale badge" as a planned known gap (current-feature.md:60, :521). Now that the leaf copies assets and `canvas.html` inlines them, replacing an asset file leaves a stale handoff with no badge, and neither user doc mentions this. Not exercised in the panel.
**Suggested fix:** Add one clause to the handoff guide (and README) saying that an asset file changed after export is not flagged and to export again, or close the gap in a later item.
**Resolution:** P3, no re-review. Confirmed by reading `compareScannedHandoff` (HTML hashes only). README and `docs/site/guides/handoff.md` now say that replacing a file in `.vibeboard/assets/` shows no badge and to export again (read of the changed lines).

### 15g1/F-607 [P3] closed - The embedded-image warning's run still takes in the first word of the next line (F-601 residual)

**File:** src/disk/embeddedImages.ts:30-33 (WARN_SCAN), :146-157 (identity, estimatedBytes)
**Found:** 2026-12-16 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: breaker)
**Why it matters:** F-601 fixed only the case where the next word is on the same line. A run still continues across a line break, so the first token on the next line (`alt=one`, prose after a `data:` URL in a text node, a `srcset` descriptor on its own line) becomes part of the image's identity and its estimated size. A regex probe at HEAD confirmed it: `<img src=data:image/png;base64,...\nalt=one>` captures `...\nalt=one`. Changing that to `alt=two` makes an image that was already there look new, so the write returns `embeddedImages` again and sends the agent to `extract_images` when no image was added. Bytes are also slightly inflated. The spec's detector wording (current-feature.md:319-324) allows this. The harm is a false warning only.
**Suggested fix:** On a continuation line, stop the run at the first segment that cannot be a base64 line (for example one with `=` anywhere but at its end). Or record the multi-line ceiling in a `ponytail:` comment on WARN_SCAN and in the spec. Add one case to the F-601 test: an unquoted `src` followed by `\nalt=a` changed to `\nalt=b` gives no warning.
**Resolution:** P3, no re-review. A multi-line run gets a second identity without its last line, and an image matches the base when either identity does (`ponytail:` on the ceiling: an image equal to a base one up to its last line counts as there; bytes may include the next word). The spec's identity rule says so. Check: the F-601 test now also covers `\nalt=a`→`\nalt=b`, prose on the next line and dropping that word; it fails with the second identity removed (probe killed).

### 15g1/F-608 [P3] closed - docs/limits.md still says handoff assets are copied by hand, and it leaves out the write warning and extract_images

**File:** docs/limits.md:36 (also :33)
**Found:** 2026-12-16 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: literalist)
**Why it matters:** Line 36 reads "`.vibeboard/assets/` is copied manually". Since 15g1, every export copies each frame's referenced assets into `<folder>/<id>/assets/` (spec In scope, IMPLEMENT.md step 7). README.md:417 links this file as the full list of known limits, so the README contradicts itself, `docs/site/reference/limits.md:63` and the export. Line 33 (Artboard sandbox) says nothing about the 8 KB `data:` image warning or `extract_images`.
**Suggested fix:** Change line 36 to say each frame's assets are copied next to its `index.html` and `canvas.html` inlines the images within one 256 M-unit budget. Add one sentence on the 8 KB warning and `extract_images` to line 33.
**Resolution:** P3, no re-review. `docs/limits.md` Handoff now says each frame's assets are copied to `<folder>/<id>/assets/`, `canvas.html` inlines the images within the 256 M-unit budget, and a replaced asset shows no badge; Artboard sandbox names the 8 KB `embeddedImages` warning and `extract_images` (read of the changed lines).

### 15g1/F-609 [P3] closed - export_artboard's description lists every reason for a new export but leaves out an asset change

**File:** src/mcp/artboardTools.ts:777
**Found:** 2026-12-16 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: literalist)
**Why it matters:** The description gives a closed list: "a frame's HTML, layout, tokens or the page title changed, or a frame came or went". Since 15g1, reuse needs the leaf to match byte for byte, copies and `canvas.html` included (spec Data / contracts, Handoff leaf), so a referenced asset that changed, appeared or was deleted also writes a new export. An agent reading the list may skip re-exporting after an asset change. The skill's `export_artboard` lines (SKILL.md:26, :53) do not mention assets either. F-606 fixed the user docs, not the tool description. The trade-off: editing an existing tool description changes the cached `tools/list` prefix, which step 5 avoided by registering `extract_images` last.
**Suggested fix:** Add "or an asset it uses" to the description and accept the cache miss. Or record a Decision that existing descriptions stay frozen, and put the asset case on the skill's `export_artboard` line.
**Resolution:** P3, no re-review. The `export_artboard` description lists "an asset it uses" among the reasons for a new export; the cached prefix argument does not hold, since this release already changes the skill the server sends at `initialize`. `exportFs.ts`'s `reusableExport` comment names the asset case too. MCP tests pass (read of the changed lines).

### 15g1/F-610 [P3] closed - A reuse test comment says the byte compare catches a changed source asset, but canvas.html catches it first

**File:** src/disk/handoff.test.ts:1470
**Found:** 2026-12-16 by /audit independent (scope: current; lenses: quality, security, performance, tests) (found by: literalist)
**Why it matters:** `buildLeafFiles` (src/disk/exportFs.ts:123-164) lists `canvas.html` before the asset copies, and `canvas.html` inlines `a.png`. So `isLeafCurrent` returns false at `canvas.html`, and the byte compare is never reached for the changed source asset. The spec's mutation probe 3 says so. The block at :1464, which edits the leaf's own copy, is the real byte-compare guard. A reader who trusts the comment could delete that block as redundant.
**Suggested fix:** Reword the :1470 comment to say `canvas.html` catches it, and mark :1464 as the byte-compare guard.
**Resolution:** P3, no re-review. The comments in `handoff.test.ts` now say `canvas.html` catches a changed source asset and the same-size leaf-copy edit is the byte compare's guard (read of the changed lines).

## Independent review

**Status:** passed
**Target commit:** d6888cd234783053b1b0806cb5b847b72cfbf0ed
**Base commit:** 86abd581dfe7291d11cc1015e34c6ee9c93d1917
**Base ref:** main
**Spec hash:** dd75a7627442b79a92e10f72c78832c8bcd81c5161174044b6c1d49688ffb63a
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-opus-5-5
**Requested execution:** automatic
**Requested at:** 2026-12-16T23:14:23Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-opus-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-16T23:21:37Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git rev-parse HEAD`, `git merge-base main HEAD`, `shasum -a 256 blueprint/context/current-feature.md`, `git status --short`: pass (target, base and spec hash match; only review.md changed)
- `pnpm exec vp test` over 12 files (literalist): pass, 185 tests
- `node scripts/check-architecture.mjs` (literalist): pass
- `node scripts/check-agent-rules.mjs` (literalist): pass
- Scratch probes of `embeddedImageWarning` and `assetReferences` at HEAD (finisher, outside the repo): reproduce F-611 and F-613

## Evidence

- Breaker (fresh subagent, claude-opus-5-5) and Literalist (fresh subagent, claude-opus-5-5) reviewed the full 86abd581..d6888cd2 delta and the spec independently; a fresh finisher subagent (claude-opus-5-5) verified each finding against HEAD and merged the reports.
- Breaker checked and found holding: extract ranges reused for the splice with the hash re-check, non-overlapping ranges, F-602 reference reuse, asset names reaching paths, symlinks, the reuse check, the asset cap and stamper order, the panel field pick, the lock, no catastrophic regex backtracking.
- Literalist checked every step's Done when against a passing test, all callers of updateArtboard, patchArtboard, rewriteArtboard and readCopySource, the extract_images schema, annotations and position, writeAsset, and the docs (rule 02, skill, README, docs/limits.md, docs/site/, project-plan, system-map).
- Probe at HEAD: `alt=a` to `alt=b` with a second attribute line warns (count 1, 9009 bytes); `assetReferences` of an unclosed `<style>` with `url(assets/x.png)` returns `[]`, with `</style>` it returns `x.png`.

## Findings

- F-611 [P3] open (breaker)
- F-612 [P3] open (breaker)
- F-613 [P3] open (literalist)
- F-614 [P3] open (literalist)
- No P0, P1 or P2.

## Remaining risk

- `pnpm verify` not rerun by the reviewers; the builder's green run is recorded in the spec Verify section.
- `pnpm test:browser` not rerun by the reviewers; the builder's green run is recorded in the spec Verify section.
- Step 9 F5 in Cursor: untested, needs Bombic.
- F-600 (canvas.html heap and string size near the budget) stays unverified; the frame HTML has no cap, so a large still-embedded payload plus inlined images could pass V8's longest-string limit (not reproduced).
- Case-insensitive filesystems: `assets/A.png` and `assets/a.png` write one leaf file twice with the same bytes; not run.
