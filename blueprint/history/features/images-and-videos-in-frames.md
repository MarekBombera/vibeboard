# Feature: Images and videos in frames

**From build-plan:** none (ad-hoc, Bombic 2026-12-10: standalone, no build-plan entry)
**Build attempt:** 1
**Branch:** feature/images-and-videos-in-frames
**Status:** verified

**Completion decisions (Bombic, 2026-12-11, "just merge it"):** the F5 smoke in step 1 and the F5 checks in step 5 are deferred, not done: nothing here was run in Cursor. The independent review that `qualityGates.regular.independentReview: when-sensitive` selects for this CSP and `localResourceRoots` change was waived; the dual `/audit current` (Breaker Opus 5.5 medium, Literalist Sonnet 5.5 high, F-491 to F-500) and a fresh re-review of F-491 ran instead.

## Goal

A frame shows images and videos. Today it shows none: both CSPs say `default-src 'none'`, so every `<img>`, `<video>`, CSS `url()` and even `data:` image is blocked, and the skill tells agents to "show photos as labeled boxes". After this feature, a design can use local files from the reserved shared folder `<workspace>/.vibeboard/assets/` by writing `src="assets/<file>"`, and can also use `data:` and `blob:` images and media. Nothing loads from the network, and the frame itself makes no network request at all, as today.

How it works: the chrome (the panel's main document, which the webview's service worker serves) fetches each referenced asset and hands the frame an in-memory `blob:` URL in the stamped copy. The frame's policy allows only `data:` and `blob:` for images and media. Disk and export HTML stay byte-equal to what was written (Pristine): only the frame's blob copy changes.

Decisions (Bombic, 2026-12-10, answered before this spec):

- **D1. Local only.** Allowed sources are `.vibeboard/assets/` files, `data:` and `blob:`. Remote `http(s):` images and media stay blocked. That keeps the "nothing loaded from outside" wall: no IP leak and no exfiltration through image URLs.
- **D2. One folder: `.vibeboard/assets/`.** It is the shared root folder reserved by `blueprint/project-plan.md` (Data model) and `blueprint/reference/0.5-pages-plan.md` D2, and the one `IMPLEMENT.md` instruction 7 already names. It is not per page, and other workspace paths (`public/`, `src/`) are not reachable.
- **D3. No new MCP tool.** The agent copies or downloads a file into `.vibeboard/assets/` with its own tools (`cp`, `curl`, its write tool) before it writes the HTML. The tool count stays at 15. Artboard HTML writes stay on the tools as before.

Transport (judged at `/feature-review-fix`; internal and reversible): the chrome fetches each asset and posts a `blob:` URL into the frame copy. The frame never loads the `vscode-resource` URL directly, for two reasons:

- That URL's host (`file+.vscode-resource.vscode-cdn.net`) has a `+`, which a CSP host-source cannot name.
- A `sandbox="allow-scripts"` blob frame has an opaque origin, so the webview's service worker likely does not serve its requests, and they would go to the real network.

The chrome is served by the worker, and its fetch is the standard webview pattern.

**Decided at `/implement` (2026-12-10), under the Testing fallback:** the frame gets `data:` copies, not `blob:` URLs. In Chromium a `blob:` URL the chrome made does not load in the opaque-origin frame: the console says "Not allowed to load local resource", and `naturalHeight` stays 0 (step 3's browser test, before the switch). `loadAsset` now reads each fetched body with `FileReader.readAsDataURL`. The contract is the same with another URL scheme: one fetch per asset, a failure not cached, Reload from disk clears the cache. `clearAssets` has no URL to revoke. Both policies keep `blob:` in `img-src` and `media-src`, for artboard JS's own media. Wherever this spec says the frame gets a `blob:` copy, read `data:`.

## In scope

- **Host.**
  - The artboard panel's `localResourceRoots` add `<first workspace folder>/.vibeboard/assets` when a folder is open.
  - The host posts that folder's webview URI to the chrome in `canvas:updated` as `assetsBase`, the same way it posts `cspNonce`.
  - `ASSETS_DIR = 'assets'` joins the path constants in `src/disk/layout.ts`.
- **Chrome CSP** (`artboardChromeHtml.ts`) gains three directives:
  - `connect-src ${webview.cspSource}`, for the chrome's asset fetch;
  - `img-src data: blob:`;
  - `media-src data: blob:`.
  The browser-test harness's `CHROME_CSP` mirrors them.
- **Frame CSP.** `FRAME_CSP` gains `img-src data: blob:; media-src data: blob:`. It stays a constant and names no origin.
- **Asset loader** (new, chrome only, `src/webview/assetUrls.ts`).
  - Resolves an `assets/` reference against `assetsBase`, fetches it once, and keeps a `blob:` URL per asset.
  - Clears its cache on a reload from disk.
- **Stamp.** `stampArtboardHtml` becomes async. It rewrites each static asset reference in the copy to the loader's `blob:` URL. `Frame.svelte` awaits it, and drops a stale result.
- **Agent-facing text**, in the same change (AGENTS.md):
  - `skills/vibeboard/SKILL.md` lines 23 and 67, quoted in Data / contracts;
  - `ARTBOARD_HTML_RULES` in `src/mcp/artboardTools.ts:68`;
  - `README.md` lines 85 and 409;
  - `docs/limits.md`, the Artboard sandbox bullet;
  - `.claude/rules/02-mcp-webview.md`, CSP item 2.
- **Tests.**
  - Unit: the rewrite, the loader and both policies.
  - Browser: local, `data:` and `blob:` images render, remote ones stay blocked, and rewritten URLs never reach the host.
  - F5: an early smoke at the end of step 1, then the full checks.

## Out of scope

- Remote `http(s):` images or videos (D1). Web fonts and `font-src`: the request named images and video only. `@font-face` `url()` is rewritten like any other `url()`, and the font load stays blocked. `<audio>` and `<track>` are not rewritten.
- An MCP tool to add, list or delete assets (D3). Validating, sizing, listing or cleaning up `assets/`.
- Inline `style="..."` attributes. Edit mode reads `getAttribute('style')` from the frame DOM (`describeEditTarget`, `editTarget.ts:58`) and saves that text, so a rewritten URL there would reach disk. `style="background-image:url(assets/x.png)"` therefore does not render, and the skill says to put background images in `<style>`.
- References created at run time: `img.src = …` in a script, `element.style.backgroundImage`, a script-injected `<style>`, and `<template>` content. They resolve against the blob document's URL and load nothing.
- Other reference kinds: SVG `<image href>`, `<input type="image">`, `<object>`, `<embed>`, a nested `<iframe>`, `<link rel="icon">`, CSS `image-set()`.
- Export changes. Exported `index.html` stays byte-equal to disk, and `IMPLEMENT.md` instruction 7 already covers assets (`docs/limits.md` Handoff: "copied manually"). `handoff/<id>/canvas.html` keeps its existing `ponytail:`.
- A changed asset with the same name showing up without a reload. The loader caches per panel; **Reload from disk** clears it.
- Edit-mode UI for images (replace an image, alt text). Benchmark changes: no flow uses an asset, and `benchAgents.ts`'s native-write heuristic would count a copy into `assets/` as a non-tool write, so a future image flow would exempt it.
- `blueprint/context/system-map.md`: `/complete` merges this feature's flows (the `FRAME_CSP` lines, the `canvas:updated` shape, the sandbox notes) and records the architecture review; `/implement` does not edit it. The Notion version page: this is ad-hoc, like the themed colour picker, so `/complete` decides.

## Build loop

`workflow.stepReview` is `feature`, so run all steps and then review once. `checkpointCommits` is `disabled`. Iterate on single tests: `vp test <file>`, then `vp build -c vite.webview.config.ts` and `playwright test -c tests/browser <file> --grep "<test>"`. Run `pnpm verify` and the full `pnpm test:browser` once at the end. `/complete` creates the commit.

## Build steps

1. [x] **Host: asset root, `assetsBase`, chrome CSP, and the F5 smoke.** (Code and unit checks done 2026-12-10; the F5 smoke is deferred, Bombic 2026-12-11.)
   - Add `ASSETS_DIR` to `layout.ts`.
   - In `openArtboardPanel.ts`, `createWebviewPanel` passes `localResourceRoots: [dist/webview, assetsRoot]`. `assetsRoot` is `vscode.Uri.joinPath(firstWorkspaceFolder().uri, VIBEBOARD_DIR, ASSETS_DIR)`, and is left out when no folder is open.
   - Store `assetsBase = panel.webview.asWebviewUri(assetsRoot).toString() + '/'`, or `null`, in a module variable next to `chromeCspNonce`.
   - `createPanelOutbox` gets `readAssetsBase: () => string | null` and posts `assetsBase` on every `canvas:updated`. Add `'assetsBase'` to the `Omit<…>` at `panelOutbox.ts:24`.
   - `hostMessageSchema`'s `canvas:updated` gains `assetsBase: z.nullable(z.string())`, a required key.
   - `canvasState.svelte.ts` stores `assetsBase`; it is `null` until the first `canvas:updated`.
   - Fix every `canvas:updated` fixture the required key breaks: `src/host/panelOutbox.test.ts`, `src/webview/hostMessageGuard.test.ts`, `src/webview/pageStart.test.ts`, `src/webview/frame/frameMessages.test.ts`, `tests/browser/harness.ts` `canvasUpdated()`, `tests/browser/stage.spec.ts`, and any other site `tsc` names.
   - Chrome CSP: add the three directives.
   - Harness:
     - `CHROME_CSP` gets the same three, with `HARNESS_ORIGIN` as `cspSource`; its `style-src` and `script-src` stay as they are.
     - `canvasUpdated()` defaults `assetsBase` to `` `${HARNESS_ORIGIN}/ws/.vibeboard/assets/` ``.
   - **Done when:**
     - `artboardChromeHtml.test.ts` pins the new policy.
     - `openArtboardPanel.test.ts` asserts both roots with a folder and only `dist/webview` without one.
     - `panelOutbox.test.ts` asserts `assetsBase` on `canvas:updated` (a string and `null`).
     - `hostMessageGuard.test.ts` accepts a string and `null`, and rejects a missing key.
     - **F5 smoke** (Bombic): put `fixtures/dev-workspace/.vibeboard/assets/dot.png` in place, open the panel, and in its webview devtools console run `await (await fetch('<assetsBase>dot.png')).blob()`, with `<assetsBase>` copied from a logged or inspected `canvas:updated`. It returns a `Blob` with `size > 0` and an image `type`. If it fails (CSP, CORS or 401), stop and ask Bombic. Do not improvise another transport.
2. [x] **Asset loader and async stamp.**
   - `src/webview/assetUrls.ts` exports `assetUrl(ref, assetsBase): string | undefined` (pure), `loadAsset(url): Promise<string | undefined>` (cached), and `clearAssets(): void`.
   - `stampArtboardHtml` becomes `async` and takes `loadAsset: (ref: string) => Promise<string | undefined>`. It parses once, collects the references, awaits the loads, sets the values, and serializes. `FRAME_CSP` gains the two directives.
   - `Frame.svelte`: the effect reads `assetsBase` through a `$derived` copy, like `frameHtml`. It reads `mode` (untracked) before the await, and awaits the stamp. A cleanup flag drops a result that resolves after the effect re-ran or the frame unmounted: no `iframe.src` set and no blob made. A rejection calls `onRenderError`, as the sync throw does today.
   - `Stage.svelte` and `DesignPage.svelte` thread `canvas.assetsBase` the way they thread `nonce`.
   - `canvasState` calls `clearAssets()` on a `canvas:updated` with `reload: true`, before the frames re-stamp.
   - **Done when:** `stampArtboardHtml.test.ts` pins the new `FRAME_CSP`, and proves:
     - each rewritten attribute: `img[src]`; `img[srcset]` with two candidates and descriptors; `source[src]`; `source[srcset]`; `video[src]`; `video[poster]`;
     - `<style>` `url()` in all three quote forms, with inner whitespace, upper-case `URL(` and `./assets/`;
     - untouched values: an inline `style` attribute, an `<a href="assets/x">`, `<audio src="assets/x">`, `/assets/x.png`, `Assets/x.png`, `https://…`, `data:…`, `assets/../pages/x.html` (escapes the base), and a reference whose load returns `undefined`;
     - a `srcset` with no rewritten candidate stays byte-equal;
     - the input `html` string is unchanged.
   - `assetUrls.test.ts` proves:
     - `assetUrl` with a base holding `file%2B.vscode-resource.vscode-cdn.net`, a space, a non-ASCII path segment and `/c%3A/`: the result starts with the normalized base;
     - `assetUrl` with `null` returns `undefined`;
     - `loadAsset` fetches a URL once for two calls;
     - a failed fetch is not cached;
     - `clearAssets` revokes and forgets.
     The tests stub `fetch` and `URL.createObjectURL` through a test seam (an injected `fetch` and `createObjectURL` with real defaults), not a module mock.
   - **Check:** an asset copy fires the `.vibeboard/**` watcher (`watchArtboardDisk.ts:130`), and the resulting `canvas:updated` does not reload a frame whose HTML is unchanged. That is already true (`canvasFrames.ts:141`, `reloads` needs a changed `html`, a new `kind` or `reload`). Confirm that an existing `canvasFrames.test.ts` case covers it, or add one.
3. [x] **Browser tests** (`tests/browser/frameCsp.spec.ts`, new tests).
   - The harness route serves `/ws/.vibeboard/assets/<name>` from a map that a test fills: `serveAsset(page, name, contentType, body)`. It logs each asset request: `assetRequests()`.
   - Bodies are generated in the test, with no fixture files:
     - `tall.svg` is the text `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="1000"/>` (`image/svg+xml`);
     - `clip.webm` is a few arbitrary bytes (`video/webm`).
   - **Done when**, in one frame with the chrome CSP on:
     - `<img src="assets/tall.svg">` loads (`naturalHeight === 1000`), and its `src` starts with `blob:`;
     - a `<style>` `background-image: url(assets/tall.svg)` makes exactly one asset request for that name, because two frames share the cache;
     - a `data:image/svg+xml` `<img>` loads;
     - `<img src="https://cdn.cd-remote.test/x.png">` never reaches the route;
     - `<video src="assets/clip.webm">` gets a `blob:` `src` (playback is F5);
     - the frame's reported height grows past 1000 after `tall.svg` loads.
   - The existing test "parsing an artboard loads nothing from the chrome document" still passes unchanged.
   - Another test: on a page with an `assets/` image, an Edit-mode text change and a comment pick on the `<img>` post `artboard:edit` and comment messages to the host that contain neither that image's `blob:` URL nor `assetsBase`.
4. [x] **Agent text.**
   - Apply the exact skill lines from Data / contracts, and update `ARTBOARD_HTML_RULES`, `README.md`, `docs/limits.md` and rule 02 to match.
   - Check `agentSkill.test.ts` and `guideTool.ts` for quoted text that must move with them.
   - **Done when:** `pnpm verify` is green, and `grep -rn "nothing loaded from outside\|inline only, no sources\|labeled boxes" skills src docs README.md .claude/rules` finds nothing.
5. [ ] **F5 checks** (Cursor, `fixtures/dev-workspace`), recorded in this spec. Deferred by Bombic at completion (2026-12-11); not run.
   - **Done when:**
     - a `.png`, `.jpg`, `.svg`, `.webp` and `.gif` under `.vibeboard/assets/` render in a frame;
     - a `<style>` background renders;
     - a remote image shows nothing, and the console names the frame policy (`img-src data: blob:`) as the blocker;
     - a `.webm` (VP9) clip over 10 s plays with `controls`, seeks past its middle, and plays as `autoplay muted loop`;
     - an `.mp4` (H.264) is tried;
     - **Reload from disk** shows a replaced asset;
     - `export_artboard` output is byte-equal to disk;
     - the chrome shows no CSP errors.
   - If `.mp4` plays, step 5 amends the skill's video line, quoted below, and re-runs `pnpm verify`.

## Files / areas

- `src/disk/layout.ts` (`ASSETS_DIR`), `src/panel/openArtboardPanel.ts` (roots, `assetsBase`), `src/panel/artboardChromeHtml.ts` (CSP), `src/host/panelOutbox.ts`, `src/webview/hostMessageGuard.ts`, `src/webview/canvasState.svelte.ts`
- New `src/webview/assetUrls.ts` and `src/webview/assetUrls.test.ts`
- `src/webview/stampArtboardHtml.ts`, `src/webview/Frame.svelte`, `src/webview/Stage.svelte`, `src/webview/DesignPage.svelte`
- Tests and fixtures: `src/panel/artboardChromeHtml.test.ts`, `src/panel/openArtboardPanel.test.ts`, `src/host/panelOutbox.test.ts`, `src/webview/hostMessageGuard.test.ts`, `src/webview/pageStart.test.ts`, `src/webview/frame/frameMessages.test.ts`, `src/webview/stampArtboardHtml.test.ts`, `src/webview/canvasFrames.test.ts` (check only), `tests/browser/harness.ts`, `tests/browser/stage.spec.ts`, `tests/browser/frameCsp.spec.ts`
- Text: `skills/vibeboard/SKILL.md`, `src/mcp/artboardTools.ts`, `README.md`, `docs/limits.md`, `.claude/rules/02-mcp-webview.md`, `.claude/rules/07-vscode-extension.md` (it said `localResourceRoots` never names the workspace)

## Data / contracts

**Message.** `canvas:updated` (host to chrome) gains the required key `assetsBase: string | null`.
- With a folder, the value is `panel.webview.asWebviewUri(<first folder>/.vibeboard/assets).toString() + '/'`.
- With no folder, the value is `null`.
- It is constant for a panel's life, and every post carries it, like `cspNonce`.

**Chrome CSP** (exact order):
```
default-src 'none'; style-src 'nonce-N' <cspSource>; style-src-attr 'unsafe-inline'; script-src 'nonce-N' <cspSource>; frame-src blob:; connect-src <cspSource>; img-src data: blob:; media-src data: blob:
```

**`FRAME_CSP`** (constant):
```
default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:
```
- A frame request must pass both policies, so the frame can fetch nothing: `connect-src` falls back to the frame policy's `default-src 'none'`.
- `blob:` in `media-src` is intended. Asset videos arrive as `blob:` URLs, and artboard JS may also play its own `MediaSource` streams.

**`assetUrl(ref, assetsBase)`** (pure):
- Let `v` be `ref` trimmed of ASCII whitespace.
- If `assetsBase` is `null`, or `v` starts with neither `assets/` nor `./assets/`, return `undefined`. The check is case-sensitive.
- Otherwise let `base = new URL(assetsBase).href` (normalized once), `rest` = `v` without the prefix, and `url = new URL(rest, base).href`. If either throws, return `undefined`.
- Return `url` only when it starts with `base`; otherwise return `undefined`. This closes `..` escapes.

**`loadAsset(url)`:**
- Keeps one module-level `Map<string, Promise<string | undefined>>` per chrome.
- The first call runs `fetch(url)`. On `ok`, it returns the body as a `data:` URL (`FileReader.readAsDataURL`; see the `/implement` decision under Transport). On a non-`ok` status or a thrown error, it returns `undefined` and deletes the entry, so a later stamp retries.
- `clearAssets()` empties the map (a `data:` URL needs no revoke).
- Mark this with a `ponytail:` comment: no eviction and no size cap within a panel's life, so memory is the sum of the distinct assets used; the upgrade path is an LRU with a byte budget.

**Stamp rewrite** (blob copy only). For each reference below, `ref → assetUrl → loadAsset`. A `blob:` result replaces the reference. `undefined` leaves the value as written, which in the blob document resolves to nothing, so no request is made.
- **Attributes:** `src` on `img`, `video` and `source`; `poster` on `video`; `srcset` on `img` and `source`.
  - `srcset` is split on `,`, and empty candidates are dropped.
  - Each candidate is trimmed and split at its first ASCII whitespace into a URL and an optional descriptor, and only the URL is rewritten.
  - When no candidate changed, the attribute is left byte-equal; otherwise the candidates are re-joined with `, `.
  - Mark the split with a `ponytail:` comment: a URL holding a comma splits wrongly; the upgrade path is the HTML srcset parser algorithm.
- **`<style>` element text** (`root.querySelectorAll('style')`, so SVG `<style>` counts and `<template>` content does not):
  - Each match of `/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s'"]*))\s*\)/gi` whose captured value rewrites is replaced by `url("<blob:…>")`. A match that does not rewrite is left byte-equal.
  - The rule applies inside comments, `@import` and `@font-face` too; their loads stay blocked by CSP.
  - Mark this with a `ponytail:` comment: CSS escapes are not decoded.
- **Nothing else** is rewritten (see Out of scope).

**Never to disk.** No chrome-to-host message field is filled from a rewritten attribute, rewritten `<style>` text or a computed `background-image`. Edit reads only the inline `style` attribute (never rewritten) plus the `EDIT_STYLE_FIELDS` computed values, and the comment pick reads text and `COMMENT_STYLE_KEYS`. Neither list holds an image property, and adding one to either needs this contract revisited. Step 3 tests this.

**Disk.** `.vibeboard/assets/` is an existing reserved path. Agents and users write it with their own tools; the extension and MCP never write it, and only the chrome reads it, through the webview. No schema change.

**Pristine.** Disk, `read_artboard`, native reads and export see the original `assets/…` text. The frame sees only `blob:` URLs, never the absolute workspace path.

**Errors.** A missing file, a blocked source or an unplayable codec shows the browser's broken image or an empty video. There is no tile, no `artboard:error` and no new Agent-visible error code. A stamp rejection shows the existing render-error tile.

**Skill text** (exact, step 4; video line amended by step 5 only if `.mp4` plays):
- Line 23: `- Sandboxed frame, strict CSP: CSS in \`<style>\`, JS in \`<script>\` with \`addEventListener\`. No \`on*\` attributes, nothing from the network (scripts, images, fonts, stylesheets), no storage, no \`vh\` units. Local images and videos come from \`.vibeboard/assets/\`. Width 120–3840 px; height grows to fit.`
- Line 67 becomes four bullets:
  - `- Images and video: copy or download the file into \`<workspace>/.vibeboard/assets/\` with your own tools first, then write \`src="assets/<file>"\` in \`<img>\`, \`<picture><source>\`, \`<video>\` (and \`poster\`), or \`url(assets/<file>)\` inside \`<style>\`. Static markup only: a path set from script or in a \`style="..."\` attribute does not load. \`data:\` images work but cost tokens.`
  - `- Use an image only when the user gave one or asked for one; otherwise show photos as plain placeholder boxes with a label.`
  - `- Video: use WebM (VP9); MP4 (H.264) may not play in the editor.`
  - `- Blocked: remote URLs (\`http\`, \`https\`), \`<script src>\`, \`<link rel="stylesheet">\`, \`@import\`, web fonts, \`fetch\`. Draw icons as inline \`<svg>\` and use system fonts (\`system-ui, -apple-system, "Segoe UI", sans-serif\`).`

(Step 4 dropped "Local " from line 23: with it, the skill's essentials ended at 3524 UTF-16 units, over `agentSkill.test.ts`'s `ESSENTIALS_MAX_UNITS` of 3520. The grep in step 4 checks for "labeled boxes"; the placeholder line deliberately says "placeholder boxes with a label".)

## Testing

- Unit tests (Vitest; happy-dom for the stamp; an injected `fetch` and `createObjectURL` for the loader), as listed in steps 1 and 2.
- Browser tests (step 3): real Chromium CSP enforcement, a `blob:` URL from the chrome loading in an opaque-origin frame, the shared cache, the height report, and no rewritten value reaching the host.
  - If Chromium refuses a chrome-made `blob:` URL in the sandboxed frame, switch `loadAsset` to `data:` URLs (`FileReader.readAsDataURL`). That is the same contract with another URL scheme. Record it in this spec, and rerun.
  - Video is checked only for its `blob:` src, never for playback.
- F5: the step 1 smoke (the chrome fetch through the service worker, CORS included) and step 5 (formats, codecs, seeking, reload, export).
- Not claimed: remote or SSH workspaces (the webview URI authority differs, and only the F5 smoke on a local folder is run), and multi-root workspaces (first folder only, the existing `ponytail:` in `hostFs.ts`).

## Notes for the AI

- AGENTS.md: a change to either CSP updates `SKILL.md` in the same change. `agentSkill.test.ts` guards numbers and names only, so the CSP prose is on you.
- Keep the stamp order: charset, then the policy meta, then the runtime. The rewrite never touches `script` text.
- Do not add a `<base>` element. Every `href="#"` link would then resolve against the base and navigate the frame, and `frame-src blob:` blocks that navigation.
- Do not put the `vscode-resource` origin or `cspSource` in `FRAME_CSP` (see Goal, Transport).
- `firstWorkspaceFolder()` is the folder `ports.workspaceRoot()` uses (`openArtboardPanel.ts:123`). Do not add another resolver.
- `localResourceRoots` is fixed at panel creation. Mark this with a `ponytail:` comment naming two ceilings:
  - a workspace folder change while the panel is open leaves the old root until the panel reopens; the upgrade path is to reassign `panel.webview.options` on `onDidChangeWorkspaceFolders`;
  - the roots check is path-based, so a symlink inside `assets/` that points elsewhere is served.
- `Frame.svelte`'s comment above `attachIframe` explains why the effect reads only `$derived` copies. Keep that pattern for `assetsBase`.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":24968,"specSha256":"b18276c5504819e17dcd0875823cfd995e5f91faf8ff2184b2217168a0db9b42","branch":"refs/heads/feature/images-and-videos-in-frames","head":"fe6fbb734a6878be02c1fb704cdeaec123b2a162","baseRef":"refs/heads/main","baseCommit":"fe6fbb734a6878be02c1fb704cdeaec123b2a162","sourceTree":"af9286835b525a00112b9314457f87174b6789b6","landing":"local-merge","absentOptional":[]} -->

## Findings

### images-and-videos-in-frames/F-491 [P2] closed - One hung or very large asset holds back the whole frame

**File:** src/webview/assetUrls.ts:60
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** `stampArtboardHtml` awaits every asset (`Promise.all`) before `iframe.src` is set, and `loadAsset` has no timeout or size check. A fetch that never answers leaves the frame concealed forever, with no tile. A very large video is copied as base64 into every frame's document string and blob; past the engine's string limit the stamp throws and the whole frame becomes the render-error tile, not one broken video.
**Suggested fix:** Give `browserIo.fetch` an `AbortSignal.timeout(...)` and return `undefined` above a byte cap (from `content-length` or the blob size), so the frame renders with a broken image. Name the per-frame copies in the `ponytail:` comment. Step 5 F5: try an image and a video over 2 MB.
**Resolution:** Fixed 2026-12-11: `loadAsset` fetches with `AbortSignal.timeout(30 s)` and `cache: 'no-store'`, and returns undefined above `MAX_ASSET_MB` (64, `layout.ts`) by `content-length` or body size; the ponytail names the per-frame copies; skill video bullet and `docs/limits.md` state the cap (`agentSkill.test.ts` pins it). Test: `assetUrls.test.ts` size-cap case. Re-reviewed 2026-12-11 (fresh Sonnet 5.5 high): defect gone; an over-cap or timed-out asset leaves a broken image, not the tile. Left as noted: the cap bounds one asset, not a frame (ponytail); the timeout and `no-store` have no unit test (they live in `browserIo`; F5 step 5 covers them); the skill essentials sit at 3518 of 3520 units.

### images-and-videos-in-frames/F-492 [P3] closed - `assetUrl` lets `%2f` / `%5c` through its escape guard

**File:** src/webview/assetUrls.ts:20
**Found:** 2026-12-10 by /audit (scope: current; lens: security) (found by: breaker)
**Why it matters:** `new URL('..%2fpages%2fx.html', base)` stays under the base (checked), so the `startsWith` guard passes. Whether it reaches `.vibeboard/pages/` then depends on whether VS Code's resource loader decodes `%2f` before its `localResourceRoots` check, which is not verified. The result would only reach the sandboxed frame.
**Suggested fix:** Return `undefined` when the part after the prefix matches `/%2f|%5c/i`; add both refs to `assetUrls.test.ts`.
**Resolution:** P3, no re-review. Fixed 2026-12-11: `assetUrl` refuses a ref holding `%2f` or `%5c`; `assetUrls.test.ts` covers both.

### images-and-videos-in-frames/F-493 [P3] closed - Three guards have no test that fails without them

**File:** src/webview/canvasState.svelte.ts:264
**Found:** 2026-12-10 by /audit (scope: current; lens: tests) (found by: both)
**Why it matters:** Deleting `clearAssets()` on `reload: true` (breaks "Reload from disk shows a replaced asset"), `Frame.svelte:97`'s `if (stale)` or `assetUrls.ts`'s `assets.get(url) === load` fails no test.
**Suggested fix:** A browser test: serve an asset, post `canvas:updated` with `reload: true`, expect two requests for it. A Vitest case: a failing load, `clearAssets()`, a second load, then the first fails; the second stays cached.
**Resolution:** P3, no re-review. Fixed 2026-12-11: browser test 'a reload post fetches every asset again' (a probe that removed `clearAssets()` made it fail); Vitest case for a failing load after a clear. `Frame.svelte`'s `if (stale)` still has no direct test (no deterministic slow-stamp hook in the harness).

### images-and-videos-in-frames/F-494 [P3] closed - `ARTBOARD_HTML_RULES` omits that a `style=""` path does not load

**File:** src/mcp/artboardTools.ts:68
**Found:** 2026-12-10 by /audit (scope: current; lens: quality) (found by: literalist)
**Why it matters:** The tool descriptions say "static markup only" and then "style=\"\" works"; the skill, README and limits say a path in `style="..."` does not load. An agent reading only the tool description may write `style="background-image:url(assets/x.png)"`, which silently shows nothing.
**Suggested fix:** "(static markup only; not from script or style=\"\")".
**Resolution:** P3, no re-review. Fixed 2026-12-11: "(static markup only; not from script or style=\"\")".

### images-and-videos-in-frames/F-495 [P3] closed - Chrome CSP comment still says blob: copies

**File:** src/panel/artboardChromeHtml.ts:39
**Found:** 2026-12-10 by /audit (scope: current; lens: quality) (found by: literalist)
**Why it matters:** The frame gets `data:` copies (spec, "Decided at /implement").
**Suggested fix:** Say "data: copies".
**Resolution:** P3, no re-review. Fixed 2026-12-11: the comment says data: copies.

### images-and-videos-in-frames/F-496 [P3] closed - The "input html is never changed" test cannot fail

**File:** src/webview/stampArtboardHtml.test.ts:178
**Found:** 2026-12-10 by /audit (scope: current; lens: tests) (found by: literalist)
**Why it matters:** JS strings are immutable, so the assertion passes whatever the stamp does.
**Suggested fix:** Drop it, or assert that two stamps of the same input give identical output.
**Resolution:** P3, no re-review. Fixed 2026-12-11: replaced by 'stamping the same html twice gives the same document'.

### images-and-videos-in-frames/F-497 [P3] closed - `<audio><source src="assets/…">` is rewritten

**File:** src/webview/stampArtboardHtml.ts:19
**Found:** 2026-12-10 by /audit (scope: current; lens: quality) (found by: literalist)
**Why it matters:** Spec Out of scope says `<audio>` is not rewritten, but `source[src]` has no parent check, so an audio `<source>` gets a copy while `<audio src>` does not. Harmless (`media-src data:` allows it), but inconsistent with the spec.
**Suggested fix:** Scope it to `video > source[src], picture > source[srcset]`, or record the behavior in the spec.
**Resolution:** P3, no re-review. Fixed 2026-12-11: `<source>` counts only inside `<video>` or `<picture>`; an audio `<source>` case joined the untouched list.

### images-and-videos-in-frames/F-498 [P3] closed - Rule 07 edit is not in the spec's file list

**File:** .claude/rules/07-vscode-extension.md:31
**Found:** 2026-12-10 by /audit (scope: current; lens: quality) (found by: literalist)
**Why it matters:** The rule said `localResourceRoots` never includes the workspace; the edit was needed, but the spec's In scope and Files lists do not name it.
**Suggested fix:** Add it to the spec's Text files.
**Resolution:** P3, no re-review. Fixed 2026-12-11: rule 07 added to the spec's Text files.

### images-and-videos-in-frames/F-499 [P3] closed - A half-written asset stays cached until Reload from disk

**File:** src/webview/assetUrls.ts:63
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** Any `ok` response is cached. If a stamp runs while the agent is still writing the file, the truncated copy shows until Reload from disk. Unverified: whether Reload from disk also bypasses the HTTP and service-worker cache.
**Suggested fix:** Step 5 F5 confirms the reload path; add `cache: 'no-store'` if it does not refresh. Optionally tell agents to finish the copy before writing the HTML.
**Resolution:** P3, no re-review. Fixed 2026-12-11: the asset fetch uses `cache: 'no-store'`, so Reload from disk refetches past the HTTP cache (the reload browser test proves the refetch; F5 step 5 still checks a replaced file).

## Independent review

Waived by Bombic at completion (2026-12-11, "just merge it"); no receipt. Review that ran instead: dual `/audit current` (Breaker Opus 5.5 medium, Literalist Sonnet 5.5 high) and a fresh Sonnet 5.5 high re-review of F-491.
