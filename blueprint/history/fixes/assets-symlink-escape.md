# Fix: Assets folder symlink escape

**Type:** Fix
**Status:** verified
**Branch:** fix/assets-symlink-escape
**Fixes:** F-501, F-502, F-503, F-504, F-505, F-506, F-507, F-508, F-509, F-510, F-511, F-512, F-513, F-514, F-515 (the spec audit; each lands with the step that names it)

## The problem

Images and videos in frames (`fa0435d`) let the webview serve `<first folder>/.vibeboard/assets/` through `localResourceRoots` (`src/panel/openArtboardPanel.ts`). VS Code checks a resource root by path and follows symlinks. A symlink inside `assets/`, or an `assets/` folder that is itself a symlink, therefore serves any file the user can read. For example, a cloned repo could commit `.vibeboard/assets/key.png -> ~/.ssh/id_rsa`.

- **Where the bytes go:** the chrome fetches the file and stamps it into the frame as a `data:` URL. The frame's CSP blocks every request, but a design's script can read the bytes and put up to 200 characters into a comment it creates, which is saved to `comments.json`.
- **What limits it:** Vibeboard runs only in trusted workspaces (`capabilities.untrustedWorkspaces.supported: false`).
- **Bombic, 2026-12-11:** fix it.

The current code documents this as a known limit in a `ponytail:` comment. This fix removes that limit.

## The fix

The webview stops serving the folder. The host reads each asset through the disk lib, which refuses symlinks, and answers the chrome with a `data:` URL. The chrome's cache, the stamp rewrite and both frame-side policies stay as they are.

1. **Disk** (`src/disk/assets.ts`, new; node `fs/promises` only, no `vscode`).
   - `readAsset({ workspaceRoot, name })` returns `{ dataUrl: string } | { refused: AssetRefusedError }` and **never throws**.
     - The whole body sits in one `try`. Any fs error (`ENOENT`, `ENOTDIR`, `ELOOP`, `ENAMETOOLONG`, `EACCES`, a `DiskError` from `lstatOrUndefined`) becomes `{ refused }`, with the original error as `cause` (F-501).
     - `AssetRefusedError` is a new `errors.ts` subclass, code `ASSET_REFUSED`, and its message names the reason (F-512). It is host-log only, never shown to the Agent or the user.
   - **`name`:** the path relative to `.vibeboard/assets/`, `/`-separated. The chrome normalizes it; the host re-checks, because this is the trust boundary. Refuse:
     - an empty name, a leading `/`, a `\`, a NUL or a `:` anywhere (F-506);
     - an empty, `.` or `..` segment;
     - a segment ending in `.` or a space (F-506);
     - more than 8 segments.
   - **Type:** `ASSET_MIME_TYPES` in `src/disk/layout.ts` (node-free, so `agentSkill.test.ts` can import it) maps the lower-cased extension to a MIME type. Anything else is refused.
     - Images: `png` `image/png`, `apng` `image/apng`, `jpg`/`jpeg`/`jfif` `image/jpeg`, `gif` `image/gif`, `webp` `image/webp`, `avif` `image/avif`, `svg` `image/svg+xml`, `ico` `image/x-icon`, `bmp` `image/bmp` (F-508).
     - Video: `webm` `video/webm`, `mp4`/`m4v` `video/mp4`, `ogv` `video/ogg`.
   - **Path checks, in order:**
     1. `lstat` `.vibeboard`, `.vibeboard/assets` and every directory segment of `name`. Each must be a real directory, so a symlink at any level is refused.
     2. `lstat` the last segment; it must be a regular file.
     3. Open it with `O_RDONLY | O_NOFOLLOW | O_NONBLOCK`, each flag read as `fs.constants.X ?? 0` (`O_NONBLOCK`: a FIFO swapped in cannot block the pool; F-512).
     4. The handle's `stat()` must be a regular file of at most `MAX_ASSET_MB` MB.
     5. Then `realpath` of the file must start with `realpath` of `.vibeboard/assets` plus the path separator (F-505). This catches a directory swapped for a symlink after step 1 on every platform, and Windows junctions.
     6. Read through the handle with a loop over `handle.read`, at most the cap plus 1 byte. More than the cap is refused, so a file that grows after `stat` cannot pass (F-512).
     7. Base64-encode it into a `data:` URL.
   - One `ponytail:` comment names the remaining ceiling on all platforms (F-505):
     - a swap after the `realpath` check is still followed;
     - `O_NOFOLLOW` is 0 on Windows;
     - no test covers `O_NOFOLLOW` alone, because the `lstat` checks already refuse every listed case (F-514). It is defense in depth.
   - Reuse `lstatOrUndefined` and `workspaceJoin` from `layoutFs.ts`, and `ASSETS_DIR`, `VIBEBOARD_DIR` and `MAX_ASSET_MB` from `layout.ts`. Do not add a second path joiner.
2. **Messages.**
   - Chrome to host: `asset:read { requestId, name }` in `src/host/chromeMessageSchema.ts`.
     - `name` is a string of at most 1024 characters.
     - It is not page-bound: assets are a root folder.
     - `isAssetReadAttempt` in `src/host/chromeMessages.ts` claims it before `parseChromeMessage`, like `isFrameHeightsAttempt`, so a malformed one is still answered (F-504).
   - Host to chrome: `asset:loaded { requestId, dataUrl: string | null }` in `src/webview/hostMessageGuard.ts`.
     - It joins the `PanelAnswer` union in `src/host/panelOutbox.ts` and rides the answer path (`postAnswer`: posted only while ready, never held).
     - Both types get their inferred aliases in `src/webview/hostMessages.ts` (F-511).
   - **Every** `asset:read` with a valid `requestId` is answered exactly once with `asset:loaded`.
     - Untrusted, no folder, malformed and refused all give `dataUrl: null`, logged with scope `panel.asset` and the error as `cause`.
     - A missing asset is not a `ui:error`: no banner.
   - Without a valid `requestId`, it is logged only, as `panelRequest` already does.
3. **Host** (`src/host/panelAssets.ts`, new, no `vscode` import).
   - `handleAssetRequest(value, ports)` starts with `panelRequest`, for the `requestId` claim and the missing-id log.
   - It then calls `checkedPanelMessage` for trust, folder and parse, and passes its own `refuse`: log with scope `panel.asset`, then post `asset:loaded` with `dataUrl: null`, never `panelRequest`'s `ui:error`.
   - It calls `readAsset` and posts one `asset:loaded`. A `catch` around the whole handler answers `null` and logs, so nothing escapes unanswered (F-501).
   - **One read at a time** (F-502): a module-level promise chain in `panelAssets.ts` runs the reads in order. The host then holds at most one file and its base64 copy, about 150 MB at the cap. A `ponytail:` comment names the ceiling: a page with many large assets loads serially, and the chrome still holds every copy it got. The upgrade path is a small pool.
   - A second `ponytail:` comment (F-513): a refused asset is not cached, so every restamp asks and logs again. A hostile design can repeat lines in the Output channel. The upgrade path is a per-name log dedupe.
   - `openArtboardPanel.ts` routes `isAssetReadAttempt` to a new `onAssetRequest` handler, and `extension.ts` wires it like the other handlers.
   - Add `panelAssets` to rule 05's list of host modules with no `vscode` import.
4. **Undo the webview read path.**
   - `localResourceRoots` goes back to `dist/webview` only. Delete the `assetsBase` module variable, `readAssetsBase` and the `ponytail:` comment.
   - `canvas:updated` loses `assetsBase` in these places:
     - the schema;
     - the outbox `Omit` and its `readAssetsBase` argument;
     - `canvasState`;
     - the props in `Frame.svelte`, `Stage.svelte` and `DesignPage.svelte`.
   - The chrome CSP loses `connect-src ${webview.cspSource}`; it keeps `img-src data: blob:; media-src data: blob:`. The harness `CHROME_CSP` mirrors it.
5. **Chrome.**
   - `assetUrls.ts`: `assetUrl(ref, assetsBase)` becomes the pure `assetName(ref): string | undefined`.
     - It trims ASCII whitespace and needs the case-sensitive `assets/` or `./assets/` prefix.
     - It rejects `%2f` and `%5c` (as now), resolves the rest against `https://assets.invalid/assets/`, and keeps it only when the result's `pathname` stays under `/assets/`.
     - It returns the decoded `pathname` after `/assets/`. The search and hash are dropped, so `assets/hero.png?v=2` asks for `hero.png` (F-507).
     - It returns `undefined` when decoding throws or the result is empty.
   - `loadAsset(name, io)` keeps its cache and failure rules. Its `io` becomes `{ request: (name) => Promise<string | undefined> }`, and the default is the bridge's `requestAsset`.
     - Delete the fetch, `cache: 'no-store'`, `FileReader` and the size check; the host owns them now.
   - `hostBridge.svelte.ts`, which owns all host I/O (rule 08), gains `requestAsset(name): Promise<string | undefined>`.
     - It posts `asset:read` with a fresh `crypto.randomUUID()` and keeps one `Map<requestId, resolve>`.
     - `handleMessage` consumes **every** `asset:loaded`, matched or not, and never passes one to `onHostMessage` (F-510). A matching one resolves `dataUrl ?? undefined`.
     - After 30 s, a request resolves `undefined`. The entry is deleted either way.
   - `Frame.svelte`: its `loadAsset` callback becomes `assetName(ref)` then `loadAsset(name)`.
6. **Agent-facing text and docs** (F-503, F-509).
   - `skills/vibeboard/SKILL.md` line 67 (the Images and video bullet, outside the Essentials budget) gains one sentence: only regular files load, never a symlink, with these extensions. It lists every `ASSET_MIME_TYPES` key.
     - `src/mcp/agentSkill.test.ts` checks that every `ASSET_MIME_TYPES` key and the word `symlink` appear in the skill.
   - `docs/limits.md`: the extension host reads each asset. A symlink, a type outside the list or a file over 64 MB does not load.
   - The comment for `ASSETS_DIR` in `src/disk/layout.ts`: the host reads it, never the webview.
   - `.claude/rules/02-mcp-webview.md`:
     - item 2: the `data:` copies come from the host read (`asset:read`), not a chrome fetch;
     - its message invariants gain one bullet: `asset:read` is claimed before parse and answered once by `asset:loaded`, `null` on any failure, never a `ui:error`, never held.
   - `.claude/rules/07-vscode-extension.md`: `localResourceRoots` are extension resources only, never the workspace.
   - `blueprint/context/system-map.md`:
     - the Panel node lists `panelAssets`;
     - the Panel-to-Chrome and Chrome-to-Panel message edges gain `asset:loaded` and `asset:read`;
     - the `Disk --> Chrome` assets edge becomes Disk to Panel (a host read);
     - the "its one disk read is the `assets/` fetch through the webview" prose: the chrome reads no disk;
     - the sequence diagram's `canvas:updated` loses `assetsBase`;
     - the message table drops the `assetsBase` field and gains the `asset:read` and `asset:loaded` rows;
     - a new Last-verified note.
   - `docs/architecture/diagram.json`: the `disk-serves-assets` connection becomes disk to panel host, and the "Webview and frames" card stops saying the chrome reads assets through the webview. Then run `pnpm architecture:render` and record a real review (`pnpm architecture:reviewed`).

Must not break: frames, Edit, comments, Pristine (disk, export and host messages keep the `assets/…` text), `FRAME_CSP`, the chrome's one-request-per-asset cache, and Reload from disk clearing it.

## Build steps

1. [x] **Disk reader and its tests** (F-501, F-505, F-506, F-508, F-512).
   - **Done when:** `src/disk/assets.test.ts` (mkdtemp workspace; `symlink` unguarded, as `artboardFs.test.ts` does) proves:
     - **Reads:** a `.png` reads to `data:image/png;base64,...`, and a `.svg` to `image/svg+xml`.
     - **Refused, symlinks:** a symlinked file; a file inside a symlinked directory; a symlinked `assets` folder; a symlinked `.vibeboard`.
     - **Refused, names:** `..`, a leading `/`, `\`, NUL, `:`, a trailing dot, a trailing space, an empty segment, and 9 segments.
     - **Refused, types:** an unknown extension (`.html`) and a directory.
     - **Refused, size:** a sparse file of `MAX_ASSET_MB` MB plus 1 byte (`truncate`, so nothing is written).
     - **Refused, not thrown:** a missing file, and `a.png/b.png` where `a.png` is a file (`ENOTDIR`).
2. [x] **Messages, host handler and wiring** (F-502, F-504, F-511, F-513).
   - **Done when:**
     - the `chromeMessageSchema` and `hostMessageGuard` tests accept the new shapes and reject an unknown key;
     - `panelAssets.test.ts` (fake ports) answers exactly one `asset:loaded` for each of: success, untrusted, no folder, malformed, refused, and a `readAsset` that throws;
     - `panelAssets.test.ts` only logs a missing `requestId`;
     - in `panelAssets.test.ts`, two requests run their reads one after the other: the second starts only after the first finishes;
     - `openArtboardPanel.test.ts` routes `asset:read` to `onAssetRequest`, including a malformed one.
3. [x] **Remove the webview read path; chrome requests through the bridge** (F-507, F-510).
   - **Done when:**
     - `openArtboardPanel.test.ts` asserts only `dist/webview` as a root, with a folder open;
     - `artboardChromeHtml.test.ts` pins the CSP without `connect-src`;
     - `assetUrls.test.ts` covers `assetName`: both prefixes, `..`, `%2f`, a space, non-ASCII, `?v=2` and `#x` dropped, `assets/a\b.png`, `assets/C:/x`;
     - `assetUrls.test.ts` covers the loader's cache and failure rules on an injected `request`;
     - `tsc`, `svelte-check` and the Svelte autofixer are clean.
4. [x] **Browser tests** (F-514).
   - The harness's page-side `acquireVsCodeApi` stub (in `harnessPage`, where it records `posted`) answers `asset:read` asynchronously with `window.postMessage({ type: 'asset:loaded', ... })`.
     - The answer comes from a page map that `serveAsset({ page, name, contentType, body })` fills through `page.evaluate`; the `data:` URL is built in Node.
     - An unknown name answers `null`.
     - `assetRequests(page)` lists the names asked. No route, no fixture files.
   - The existing asset tests in `frameCsp.spec.ts` keep their assertions:
     - the image loads at 1000 px tall;
     - one request is shared by the img, the `<style>` url and a second frame;
     - `data:` loads and remote stays blocked;
     - the height grows;
     - edit and comment posts carry no copy;
     - Reload from disk asks again.
   - New test: an asset the host refuses (`null`) leaves the image broken (`naturalWidth` 0), and the frame still renders.
   - **Done when:** the full `pnpm test:browser` is green.
5. [x] **Text, docs and system map** (F-503, F-509).
   - **Done when:**
     - `pnpm verify` is green, including `agentSkill.test.ts` and the architecture gate after a real diagram review;
     - `grep -rn "assetsBase\|connect-src" src tests/browser blueprint/context/system-map.md docs .claude/rules README.md skills` finds nothing.

6. [x] **Repair the independent review's findings (F-516 to F-522).**
   - F-516: the bridge's `onHostMessage` type excludes `asset:loaded`, so a bridge that stops consuming it fails type-checking; `DesignPage` loses its early return. A browser test holds the stub host's answers and fast-forwards the clock 30 s: the frame renders, and a late or unmatched answer changes nothing.
   - F-517: `panelAssets` gives up on one read after 30 s (`null`, logged); the queue moves on.
   - F-518: the queue settles to `undefined`, so it holds no data URL.
   - F-519: one buffer of size plus 1 byte, no chunk concat; the comment states about 250 MB at the cap.
   - F-520: names with a control character are refused; the refusal quotes the name (`JSON.stringify`).
   - F-521: the handle's dev/ino must match `realpath`'s file; the `ponytail:` comment names the untested defense in depth and the hard-link gap.
   - F-522: the `asset:read` row moves into the chrome → host group.
   - **Done when:** each has a test or a probe that fails without it (the host timeout, the control-character name and the bridge timeout were probed), and `pnpm verify` plus `pnpm test:browser` are green.

7. [x] **Repair the re-review's findings (F-523 to F-528).**
   - F-523: one frame loads at most `MAX_FRAME_ASSETS` (256, `layout.ts`) distinct assets; the rest stay as written (step 8 moves the count from references to files). The skill, `docs/limits.md` and rule 02 name the limit; `agentSkill.test.ts` guards the number.
   - F-524: `a.constructor` and `a.__proto__` are refused (own keys only).
   - F-525: a file that shrinks while it is read is refused, like one that grows.
   - F-526: `quoteAssetName` escapes C1, U+2028 and U+2029 in both refusal messages.
   - F-527: one test mocks `realpath` to reach the prefix and dev/ino checks.
   - F-528: the control-character check loops over `charCodeAt` (lint).
   - **Done when:** the cap, the prototype keys, the escape, the prefix check and the dev/ino match each fail a test when removed (probed), and every Verify step except the unrelated `docs/issues/` format check plus `pnpm test:browser` are green.

8. [x] **Repair the second re-review's findings (F-529 to F-532).**
   - F-529: the cap counts resolved asset names (`assetName`), not reference strings: `loadReferences` hands only `assets/` references to the loader, so remote and `data:` references and repeats of one file (`./`, `?v=2`) take no slot.
   - F-530: one test drives the read loop through a mocked handle: a read cut short and one that keeps growing are both refused.
   - F-531: a success post that throws is logged, never answered a second time, and the handler still never rejects.
   - F-532: `quoteAssetName` also escapes bidi and zero-width marks.
   - **Done when:** removing the name cap, the shrink check, the one-byte slack or the bidi escape fails a test (probed), and every Verify step except the unrelated `docs/issues/` format check plus `pnpm test:browser` are green.

## Decided at /implement

- **Handler name:** `answerAssetRequest`, not `handleAssetRequest`, to match `answerFrameRequest` and `answerPageRequest`.
- **`loadAsset(name, request)`:** it takes the request function as a required argument instead of defaulting to the bridge's `requestAsset`. Importing the bridge would run `acquireVsCodeApi` in Vitest. `Frame.svelte` passes `requestAsset`.
- **No `AssetReadMessage` alias:** knip fails an unused export. `AssetLoadedMessage` stays, because the outbox's `PanelAnswer` uses it.
- **`ASSET_REFUSED`:** it joins `HOST_ONLY_CODES` (`agentSkill.test.ts`) and the never-shown list (`panelRequestCopy.test.ts`).
- **`DesignPage` handler:** it gains an `asset:loaded` early return, for type narrowing only. The bridge consumes every one, so none arrives.
- **System map and diagram:** the asset read joins the existing Panel → Disk edge (`answerAssetRequest: readAsset ...`), not a separate Disk → Panel arrow. A separate arrow broke the diagram's label clearance, and the panel's other disk reads already ride that edge. `diagram.json` drops `disk-serves-assets`; its edge labels ("requests", "answers", "reads, writes") already cover the flow, and the "Webview and frames" card prose is updated.
- **Grep gate:** in `system-map.md`, `assetsBase` and `connect-src` now appear only in the dated Last-verified history notes. Those notes stay as written.
- **`assetName`:** `assets/C:/x.png` and `assets/https://…` parse as absolute URLs, so the chrome refuses them before the host sees them.

## Verify

- `pnpm verify` and `pnpm test:browser`.
- F5 (Bombic, with the deferred checks from images and videos in frames):
  - an asset renders;
  - a symlink in `assets/` to a file outside it renders a broken image, and the Output channel logs `panel.asset`;
  - Reload from disk shows a replaced file;
  - the chrome logs no CSP error;
  - a 60 MB `.webm` in `assets/` plays (F-515: the copy crosses webview `postMessage`). If it fails, lower `MAX_ASSET_MB` and update the skill and limits with it.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":19553,"specSha256":"7e1169ce1e89411d03eeb31f9af3a9a8fe778a8dcb32009f5c504eb68a473e49","branch":"refs/heads/fix/assets-symlink-escape","head":"cb2fc937ab88c1a0c779f5c88b12bace92bd9753","baseRef":"refs/heads/main","baseCommit":"fa0435d1a081c97188ec1ce02c77d6e3cc9c91ad","sourceTree":"7168a5e9c87aab8bedc6b5649bf4b7642568ce6c","landing":"local-merge","absentOptional":[]} -->

## Findings

### assets-symlink-escape/F-501 [P1] closed - `readAsset` "never throws" contradicts reusing `lstatOrUndefined`

**File:** blueprint/context/current-feature.md:22 (src/disk/layoutFs.ts:97)
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:** `lstatOrUndefined` swallows only `ENOENT`, and every other error goes through `throwDiskError`. A hostile name such as `a.png/b.png` (`ENOTDIR`), a long segment (`ENAMETOOLONG`) or an unreadable directory (`EACCES`) throws. The handler then never answers, which breaks the spec's "answered exactly once", and the chrome waits the full 30 s.
**Suggested fix:** The spec should say `readAsset` maps every fs error to `{ refused }`, and that `panelAssets` catches anything else and answers `null`. Add an `a.png/b.png` test.
**Resolution:** 2026-12-11 /implement: `readAsset` catches every error into `{ refused }`; `answerAssetRequest` catches the rest; tests `a.png/b.png` (ENOTDIR) and a throwing `readAsset`. Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-502 [P1] closed - Unbounded concurrent 64 MB asset reads in the shared extension host

**File:** blueprint/context/current-feature.md:34 (src/webview/stampArtboardHtml.ts:68)
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:** `loadReferences` runs `Promise.all` over every distinct ref. After the fix, each ref is a host read of up to 64 MB: a Buffer, then about 85 MB of base64, then the IPC copy. A cloned design with 20 large refs puts gigabytes into the extension host, which every extension shares. The spec caps neither concurrency nor the refs per stamp.
**Suggested fix:** Cap host reads (for example 2 at a time, in `panelAssets`) and the distinct refs per stamp. Consider a lower byte cap for the data-URL path.
**Resolution:** 2026-12-11 /implement: `panelAssets.ts` read queue, one read at a time (`ponytail:`); test `reads one asset at a time` (probe: removing the queue fails it). Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-503 [P1] closed - New asset limits with the skill left unchanged (AGENTS.md rule)

**File:** blueprint/context/current-feature.md:65
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:** AGENTS.md says a change to an artboard runtime limit updates `skills/vibeboard/SKILL.md` in the same change. The extension allowlist and the symlink refusal are new agent-visible limits. An agent that runs `ln -s` on a download, or uses `.bmp` or `.ico`, gets a silent broken image.
**Suggested fix:** Add one SKILL.md sentence: the allowed extensions, regular files only, no symlinks. Pin it in `agentSkill.test.ts`, and stay within the essentials budget.
**Resolution:** 2026-12-11 /implement: SKILL.md names the types and `never a symlink`; `agentSkill.test.ts` pins every `ASSET_MIME_TYPES` key. Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-504 [P2] closed - No pre-parse claim for `asset:read` in the panel router

**File:** blueprint/context/current-feature.md:46 (src/panel/openArtboardPanel.ts:198-230)
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:** Every request type is claimed (`isFramePlaceAttempt`, `commentRequestType`, ...) before `parseChromeMessage`, and the fallthrough drops anything that fails to parse. Without a claim, a malformed `asset:read` is never answered.
**Suggested fix:** Name `isAssetReadAttempt` in `src/host/chromeMessages.ts` and check it before the parse.
**Resolution:** 2026-12-11 /implement: `isAssetReadAttempt` before the parse; `openArtboardPanel.test.ts` routes a malformed `asset:read`. Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-505 [P2] closed - Intermediate-directory swap race is not Windows-only

**File:** blueprint/context/current-feature.md:35
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:** `O_NOFOLLOW` guards only the last component. A directory swapped for a symlink between the per-segment `lstat` and the `open` is followed on every platform. The spec's `ponytail:` comment names only Windows.
**Suggested fix:** After `open`, check that `realpath` of the file is under `realpath` of the assets directory. This also covers Windows junctions. Otherwise make the `ponytail:` comment cover all platforms.
**Resolution:** 2026-12-11 /implement: `realpath` check after open; the `ponytail:` comment names the remaining all-platform race. Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-506 [P2] closed - Windows name tricks are not rejected

**File:** blueprint/context/current-feature.md:24
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:** The name rules do not cover `:` (alternate data streams such as `x.png::$DATA`, or drive-relative paths). They also miss segments ending in a dot or space, which Win32 trims, so such a name can alias a real one.
**Suggested fix:** On all platforms, reject `:` and a trailing dot or space in any segment.
**Resolution:** 2026-12-11 /implement: `:` and a trailing dot or space refused; tests in `assets.test.ts`. Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-507 [P2] closed - Query and fragment handling in `assetName` is undefined

**File:** blueprint/context/current-feature.md:53
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:** For `assets/hero.png?v=2`, a `pathname` implementation and a `href` slice implementation differ. The slice keeps `?v=2`, which the extension check then refuses. Today the webview server ignores the query.
**Suggested fix:** Use `url.pathname`, drop the search and hash, and test it.
**Resolution:** 2026-12-11 /implement: `assetName` uses `pathname`; tests `?v=2` and `#x`. Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-508 [P2] closed - The extension allowlist drops types that load today

**File:** blueprint/context/current-feature.md:26
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:** `.apng`, `.ico`, `.bmp` and `.jfif` load today but silently break after the fix.
**Suggested fix:** Add `apng`, `ico`, `bmp` and `jfif`, or document the cut in `docs/limits.md` and the skill (see F-503).
**Resolution:** 2026-12-11 /implement: `apng`, `ico`, `bmp`, `jfif` added (`ASSET_MIME_TYPES`). Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-509 [P2] closed - Doc, diagram and comment scope is understated

**File:** blueprint/context/current-feature.md:66
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:** The spec misses places that still describe the webview fetch:
- `blueprint/context/system-map.md`: the Panel node (add `panelAssets`), the message-list edges, the "one disk read" prose, the sequence diagram's `assetsBase`, and the message table row;
- `docs/architecture/diagram.json`: the `disk-serves-assets` edge and the card prose;
- the comment in `src/disk/layout.ts`;
- `docs/limits.md`;
- the message invariants in rule 02.

The grep gate covers only `src` and `tests/browser`.
**Suggested fix:** List them in step 5, and widen the grep to `blueprint/context/system-map.md docs .claude/rules README.md`.
**Resolution:** 2026-12-11 /implement: system map, diagram, rules 02/05/07, limits and the `layout.ts` comment updated; the architecture review was recorded. Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-510 [P2] closed - A late or unmatched `asset:loaded` would leak into `onHostMessage`

**File:** blueprint/context/current-feature.md:57
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:** After the 30 s timeout the pending entry is gone, but the host still answers. The spec consumes only a matching answer, so an unmatched one flows on to the page handler.
**Suggested fix:** The bridge consumes every `asset:loaded`, matched or not.
**Resolution:** 2026-12-11 /implement: `hostBridge` consumes every `asset:loaded`. Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-511 [P2] closed - Host answer and type plumbing is unnamed

**File:** blueprint/context/current-feature.md:39
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:** `asset:loaded` has to join the `PanelAnswer` union in `src/host/panelOutbox.ts`, and both new types need aliases in `hostMessages.ts`. Without that, two implementers would plumb it differently.
**Suggested fix:** Name both in step 2.
**Resolution:** 2026-12-11 /implement: `AssetLoadedMessage` in `PanelAnswer`; the unused `AssetReadMessage` alias was dropped (knip). Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-512 [P3] closed - Read hardening details

**File:** blueprint/context/current-feature.md:36
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:**
- `readFile` on the handle reads to EOF, so a file that grows after `stat` passes the cap.
- A FIFO swapped in can block `open`.
- Rule 05 wants a refusal to be an `errors.ts` subclass with a `code`, not a string.
**Suggested fix:**
- Read at most the cap plus 1 byte.
- Add `O_NONBLOCK` to the open flags.
- Add an `AssetRefusedError`.
**Resolution:** 2026-12-11 /implement: capped read loop, `O_NONBLOCK`, `AssetRefusedError` (`ASSET_REFUSED`). Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-513 [P3] closed - Handler near-twin and log spam

**File:** blueprint/context/current-feature.md:44
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:**
- The handler takes `panelRequest`'s `refuse` and then supplies a second one.
- A failed asset is not cached, so each restamp re-requests and re-logs it, and a hostile design can flood the Output channel.
**Suggested fix:**
- Give `panelRequest` an `answer` option.
- Dedupe the log per name, or mark the ceiling with a `ponytail:` comment.
**Resolution:** 2026-12-11 /implement: the log spam is marked with a `ponytail:` comment in `panelAssets.ts`. The twin-refuse half was rejected at /feature-review-fix: reusing `checkedPanelMessage` with its own `refuse` is smaller than a new `panelRequest` option. Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-514 [P3] closed - Test and harness gaps

**File:** blueprint/context/current-feature.md:98
**Found:** 2026-12-11 by /audit (scope: current; lens: all) (found by: literalist, Sonnet 5.5 high)
**Why it matters:**
- The spec does not say where the harness auto-answer lives: it has to be the page-side `postMessage` stub.
- No browser test covers a refused (`null`) asset.
- No test fails if `O_NOFOLLOW` is removed.
- The `layoutEntryKind` ponytail in `layoutFs.ts` names `O_NOFOLLOW` as its upgrade path.
**Suggested fix:**
- Specify the stub, with a `null` path and a broken-image browser test.
- Either test at handle level or state that it is untested.
- Reword the ponytail.
**Resolution:** 2026-12-11 /implement: the harness stub answers `asset:read` from a page map, `null` for unknown names; new browser test for a refused asset; the `O_NOFOLLOW`-untested ceiling is in the `ponytail:` comment. The `layoutEntryKind` comment was left alone (a different function). Closed 2026-12-11 by the independent dual review of `f828528` (Breaker and Literalist re-checked the repaired code; F-517 to F-521 are new entries, not reopenings).

### assets-symlink-escape/F-516 [P2] closed - The bridge's asset request has no test (timeout, unmatched answer)

**File:** src/webview/hostBridge.svelte.ts:214
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all) (found by: literalist)
**Why it matters:**
- Nothing covers the 30 s timeout, the pending-entry delete, or consuming an unmatched or late `asset:loaded` (F-510's fix): the harness always answers at once.
- `DesignPage`'s early return for `asset:loaded` would hide a bridge that stopped consuming.
- `docs/limits.md` promises the 30 s behavior.
**Suggested fix:** Add one browser test through the harness:
- post an `asset:loaded` with an unknown `requestId`, and check the chrome stays healthy;
- add a never-answering harness mode with a fake clock for the 30 s case.
**Resolution:** 2026-12-11 /implement: `onHostMessage` excludes `asset:loaded` (type guard); browser test `an unanswered asset request gives up after 30 s, and a late answer is ignored` (probe: a 60 s bridge timeout fails it). Closed 2026-12-11 by the independent re-review of `41e158c` (Sonnet 5.5, high): re-examined, defect gone, no new one from the repair.

### assets-symlink-escape/F-517 [P2] closed - The serial read queue has no host timeout

**File:** src/host/panelAssets.ts:11
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all) (found by: both)
**Why it matters:** One read that never finishes, such as an iCloud-evicted file or a stalled network share, blocks every later asset read for the extension host's life. Requests that wait behind large reads time out in the chrome at 30 s, yet the host still reads and encodes them, and each restamp asks again. The `ponytail:` comment names only the serial loading.
**Suggested fix:** Give each read a host timeout (for example 30 s), so the queue moves on. Name the wasted work in the comment.
**Resolution:** 2026-12-11 /implement: `readWithTimeout` in `panelAssets.ts`, 30 s per read; test `a read that never ends answers null after 30 s` (probe: no timeout fails it). Closed 2026-12-11 by the independent re-review of `41e158c` (Sonnet 5.5, high): re-examined, defect gone, no new one from the repair.

### assets-symlink-escape/F-518 [P3] closed - The read queue keeps the last data URL alive

**File:** src/host/panelAssets.ts:47
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all) (found by: breaker)
**Why it matters:** `read.catch(() => undefined)` passes a success through, so `readQueue` holds up to ~85 MB of base64 in the shared extension host until the next request, even after the panel closes.
**Suggested fix:** `readQueue = read.then(() => undefined, () => undefined);`
**Resolution:** 2026-12-11 /implement: `readQueue = read.then(() => undefined, () => undefined)`. Closed 2026-12-11 by the independent re-review of `41e158c` (Sonnet 5.5, high): re-examined, defect gone, no new one from the repair.

### assets-symlink-escape/F-519 [P3] closed - Peak host memory per read is about twice what the comment says

**File:** src/disk/assets.ts:61
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all) (found by: breaker)
**Why it matters:** At the cap, one read holds several copies at once:
- the chunks;
- the `Buffer.concat` copy;
- the base64 string;
- the data URL;
- the IPC copy.

That is roughly 300 MB, not "about 150 MB".
**Suggested fix:** Read into one `Buffer.allocUnsafe(stats.size + 1)`, which drops the concat copy, and correct the number in the comment.
**Resolution:** 2026-12-11 /implement: one `Buffer.allocUnsafe(size + 1)` read; the comment now states about 250 MB plus IPC. Closed 2026-12-11 by the independent re-review of `41e158c` (Sonnet 5.5, high): re-examined, defect gone, no new one from the repair.

### assets-symlink-escape/F-520 [P3] closed - Control characters in an asset name reach the Output log

**File:** src/disk/assets.ts:19
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all) (found by: literalist)
**Why it matters:** `assetName` decodes `%0a`, and `nameSegments` rejects only `\`, `:` and NUL. A design can therefore write `src="assets/%0a[error] fake.png"` and break or forge lines in the Output channel through `AssetRefusedError`'s message.
**Suggested fix:** Reject `[\x00-\x1f\x7f]` in `FORBIDDEN_CHARACTERS`, and quote the name with `JSON.stringify` in the message.
**Resolution:** 2026-12-11 /implement: `hasControlCharacter` refuses; the message quotes the name with `JSON.stringify`; test with real files (probe: removing the check fails it). Closed 2026-12-11 by the independent re-review of `41e158c` (Sonnet 5.5, high): re-examined, defect gone, no new one from the repair.

### assets-symlink-escape/F-521 [P3] closed - The defense-in-depth checks are untested, and the race comment understates them

**File:** src/disk/assets.ts:51
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all) (found by: both)
**Why it matters:**
- No test fails if the `realpath` check or the "grew after stat" check is removed: the `lstat` walk refuses every listed case first.
- A folder swapped to a symlink before `open` and swapped back before `realpath` passes.
- A hard link inside `assets/` reads an outside file. Git cannot carry a hard link, so this needs local access.
- The `ponytail:` comment names only `O_NOFOLLOW` and "a swap after this check".
**Suggested fix:** Compare the handle's `dev` and `ino` with `stat(fileReal)`, which closes the swap-back. Then say in the comment that `realpath` and the growth check are untested defense in depth, and name the hard-link gap. Optionally refuse `nlink > 1`.
**Resolution:** 2026-12-11 /implement: dev/ino match after `realpath`; the `ponytail:` comment names the untested checks and the hard-link gap. Closed 2026-12-11 by the independent re-review of `41e158c` (Sonnet 5.5, high): re-examined, defect gone, no new one from the repair. The remaining untested checks went to F-527.

### assets-symlink-escape/F-522 [P3] closed - The `asset:read` row sits among the host → chrome rows

**File:** blueprint/context/system-map.md:1494
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all) (found by: literalist)
**Why it matters:** The message table is grouped by direction, and the chrome → host row is out of place.
**Suggested fix:** Move it up with the other chrome → host rows.
**Resolution:** 2026-12-11 /implement: row moved after `start:action`. Closed 2026-12-11 by the independent re-review of `41e158c` (Sonnet 5.5, high): re-examined, defect gone, no new one from the repair.

### assets-symlink-escape/F-523 [P2] closed - One stamp can ask the host for tens of thousands of assets

**File:** src/webview/stampArtboardHtml.ts:55
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `41e158c`, Sonnet 5.5 high)
**Why it matters:** `loadReferences` asks for every distinct reference at once. A 1.5 M-character design holds about 60 to 90 thousand distinct `assets/<n>` names: each one is a host read and, when refused, a multi-line `panel.asset` log entry, and every restamp asks again. It cannot reach outside the folder, but it keeps the host and the Output channel busy.
**Suggested fix:** Cap the distinct names per stamp (for example 256).
**Resolution:** 2026-12-11 /implement: `MAX_FRAME_ASSETS` = 256 in `layout.ts`; only the first 256 distinct references load, the rest stay as written. The skill and `docs/limits.md` name the limit; `agentSkill.test.ts` guards the number. Test `only the first 256 distinct assets load` (probe: no cap fails it). Closed 2026-12-11 by the re-review of `779a2fe` (Sonnet 5.5, high): at most 256 host reads per stamp, refs past the cap make no request. Its count unit was wrong (references, not files): F-529.

### assets-symlink-escape/F-524 [P3] closed - The prototype-key guard on the type list has no test

**File:** src/disk/assets.ts:114
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `41e158c`, Sonnet 5.5 high)
**Why it matters:** Swapping `Object.hasOwn` for `in` keeps every test green, so `a.constructor` would get a function as its type.
**Suggested fix:** Refuse `a.constructor` and `a.__proto__` in the unknown-type test.
**Resolution:** 2026-12-11 /implement: both refused, with real files (probe: `in` fails it). P3, no re-review.

### assets-symlink-escape/F-525 [P3] closed - A file that shrinks during the read returns torn bytes

**File:** src/disk/assets.ts:86
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `41e158c`, Sonnet 5.5 high)
**Why it matters:** Growth is refused, shrinkage is not: the chrome caches the truncated copy until Reload from disk.
**Suggested fix:** Refuse when the bytes read differ from the stat size.
**Resolution:** 2026-12-11 /implement: `total === stats.size` or refused `changed while it was read` (one line, untested race). P3, no re-review.

### assets-symlink-escape/F-526 [P3] closed - C1 characters and U+2028/U+2029 pass into the log quoted raw

**File:** src/disk/assets.ts:31
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `41e158c`, Sonnet 5.5 high)
**Why it matters:** `JSON.stringify` escapes C0 controls only, so a name with U+2028, U+2029 or a C1 character keeps it raw in the `panel.asset` line.
**Suggested fix:** Refuse those characters, or escape them in the quoted name.
**Resolution:** 2026-12-11 /implement: `quoteAssetName` escapes them, used by both refusal messages (`assets.ts`, `panelAssets.ts`); the quoting test uses U+2028 and U+0085 (probe: no escape fails it). P3, no re-review.

### assets-symlink-escape/F-527 [P3] closed - The realpath and dev/ino checks have no test

**File:** src/disk/assets.test.ts
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `41e158c`, Sonnet 5.5 high)
**Why it matters:** The lstat walk refuses every case first, so removing either check keeps the suite green.
**Suggested fix:** One test with `realpath` mocked.
**Resolution:** 2026-12-11 /implement: test `refuses a file whose real path leaves assets/ or is another file` (a hard link outside reaches only the prefix check, another file inside only the dev/ino match; probes on each fail it). O_NOFOLLOW stays untested, as the `ponytail:` comment says. P3, no re-review.

### assets-symlink-escape/F-528 [P3] closed - Lint fails on the control-character check

**File:** src/disk/assets.ts:20
**Found:** 2026-12-11 by /implement (Verify step run by hand)
**Why it matters:** `[...name]` trips `no-misused-spread`. `pnpm verify` stopped at the unrelated `docs/issues/` format failure, so lint never ran on this branch.
**Suggested fix:** Loop over `charCodeAt`.
**Resolution:** 2026-12-11 /implement: plain loop; `vp check src tests scripts skills` clean; control-character test still passes. P3, no re-review.

### assets-symlink-escape/F-529 [P2] closed - The asset cap counts reference strings, not asset files

**File:** src/webview/stampArtboardHtml.ts:68
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `779a2fe`, Sonnet 5.5 high)
**Why it matters:** The cap sliced every distinct `src`, `poster`, `srcset` and `url()` string, before `assetName` resolved anything. 256 remote or `data:` references ahead of a design's `assets/` images left them broken, and `assets/a.png`, `./assets/a.png` and `assets/a.png?1` took three slots for one file. The skill, `docs/limits.md`, rule 02 and the spec promise 256 asset files, and say "document order" where the set is ordered by attribute kind.
**Suggested fix:** Cap resolved names, not references.
**Resolution:** 2026-12-11 /implement: `loadReferences` hands only `assets/` references to the loader and counts distinct `assetName`s; "document order" dropped from the docs and spec. Test `a frame loads at most 256 asset files; other references and repeats take no slot` (probes: no cap, and counting non-asset references, each fail it). Closed 2026-12-11 by the re-review of `cb2fc93` (Sonnet 5.5, high): re-examined, defect gone, no new defect from the repair.

### assets-symlink-escape/F-530 [P2] closed - The shrink and growth refusals have no test

**File:** src/disk/assets.ts:89
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `779a2fe`, Sonnet 5.5 high)
**Why it matters:** Always returning the bytes read, or dropping the one-byte slack, keeps the suite green.
**Suggested fix:** One test with a mocked handle: a read cut short, and one that keeps growing.
**Resolution:** 2026-12-11 /implement: test `refuses a file that shrinks or grows while it is read` (real handle, mocked `read`; probes: no shrink check fails it, no slack fails it and the size-match read). Closed 2026-12-11 by the re-review of `cb2fc93` (Sonnet 5.5, high): re-examined, defect gone, no new defect from the repair.

### assets-symlink-escape/F-531 [P3] closed - A success post that throws is answered a second time

**File:** src/host/panelAssets.ts:84
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `779a2fe`, Sonnet 5.5 high)
**Why it matters:** The `catch` around the success post called `refuse`, which posted a second `asset:loaded`. The chrome ignores it, but the contract says exactly once.
**Suggested fix:** Post after the `try`.
**Resolution:** 2026-12-11 /implement: the success post has its own `catch` that only logs (the handler still never rejects); test `a post that throws is not answered a second time`. P3, no re-review.

### assets-symlink-escape/F-532 [P3] closed - Bidi and zero-width marks pass into the quoted name

**File:** src/disk/assets.ts:46
**Found:** 2026-12-11 by /audit (scope: independent current; lens: all; re-review of `779a2fe`, Sonnet 5.5 high)
**Why it matters:** U+202E and zero-width characters cannot forge a line, but they can spoof how a `panel.asset` line reads.
**Suggested fix:** Escape them in `quoteAssetName`.
**Resolution:** 2026-12-11 /implement: U+200B–U+200F, U+2028–U+202E, U+2060–U+206F and U+FEFF are escaped; the quoting test uses U+202E (probe: dropping the range fails it). P3, no re-review.

## Independent review

**Status:** passed
**Target commit:** cb2fc937ab88c1a0c779f5c88b12bace92bd9753
**Base commit:** fa0435d1a081c97188ec1ce02c77d6e3cc9c91ad
**Base ref:** main
**Spec hash:** 7e1169ce1e89411d03eeb31f9af3a9a8fe778a8dcb32009f5c504eb68a473e49
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-sonnet-5-5 (high; Bombic's choice for the re-review)
**Requested execution:** automatic
**Requested at:** 2026-12-11T12:13:15Z
**Workflow:** regular
**Check required:** no

**Reviewer adapter:** claude
**Reviewer model:** claude-sonnet-5-5 (high)
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-11T12:16:30Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `fa0435d1a081c97188ec1ce02c77d6e3cc9c91ad..cb2fc937ab88c1a0c779f5c88b12bace92bd9753` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `pnpm exec vp test` on `assets`, `panelAssets`, `stampArtboardHtml`, `assetUrls`, `agentSkill`, `chromeMessages`, `hostMessageGuard` tests (reviewer): pass, 114 tests
- the same on `assets` and `panelAssets` with `--sequence.shuffle` seeds 1 to 3 (reviewer): pass, 15 of 15 each
- `git diff fa0435d..cb2fc93` and `rg` reads (reviewer): read-only

### Evidence

- Whole delta `fa0435d..cb2fc93` (47 files) reviewed across all four lenses; no path out of `.vibeboard/assets/`, no log-line forgery, no host flood or hang found.
- Builder's own run on `cb2fc93`: every Verify step except the unrelated `docs/issues/` format check (1593 unit tests), `vp check src tests scripts skills`, and `pnpm test:browser` (454 passed).

### Findings

- F-529, F-530 closed. New P3s F-534 to F-538 open; F-533 open (P3); F-500 and F-515 unverified.

### Remaining risk

- `pnpm test:browser`, builds and `pnpm verify` were not run by the reviewer (the builder ran them); `pnpm verify` as one command fails on the unrelated `docs/issues/` format check.
- F5 in Cursor not run: a 60 MB `.webm` over `postMessage` (F-515), and whether a post to a disposed webview throws synchronously (F-534).
- Windows behaviour reasoned from code only.
