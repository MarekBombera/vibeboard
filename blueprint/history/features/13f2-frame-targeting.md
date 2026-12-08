# Feature: Frame targeting

**From build-plan:** feature 13f2
**Build attempt:** 1
**Branch:** feature/frame-targeting
**Status:** verified

Source: `blueprint/reference/0.5.2-quality-of-life-plan.md` 13f (LT-12, "Targeting" bullet and the wrong-target done-when), repo fact "Active artboard (LT-12 targeting)". 13f was split on 2026-12-07 (Bombic); 13f1 (placement and layout rules) shipped in `1a8c33f`. Spec revised after `/feature-review` (Breaker, Literalist).

## Goal

The agent edits the frame the user meant. The user's own click or pick makes a frame the active artboard, and the agent can tell whether the user or the agent set it last. The user can copy a frame reference to paste into chat. A frame's visible label follows its title while nobody renamed it by hand. The toolbar names the active frame by its label.

## In scope

- **User sets the active artboard.** These actions make that frame the page's active artboard:
  - a primary-button click on a frame title (a press that ends without moving the frame);
  - `Enter` on a focused frame title;
  - a new user pick in Edit or Comment, which every new comment starts from.
- **Who set it.** The page manifest records `activeSetBy: "user" | "agent"`. `list_artboards` and `read_artboard` report it.
- **Copy frame reference.** A third item on the frame title's context menu copies `frame "<label>" (id <id>, page "<page title>")`, both quoted strings JSON-escaped.
- **Labels follow titles.** `update_artboard({ title })` also renames the frame's stored `canvas.json` label, as long as that label still equals the label the old title gave.
- **Toolbar label.** The toolbar shows the active frame's label, not its id. `gen N` moves into the tooltip and the accessible text.
- **Skill.** "This one" means the active artboard when the user set it. Otherwise the agent matches by label, and asks when two labels are similar. The `update_artboard` title rule changes. The blank-starter recipe drops its `place_frame` rename step.

## Out of scope

- Go to (13g2), `N` / `Shift+N`, and focusing a title by `Tab` or arrows do not change the active artboard. Only the actions above do (plan text).
- Copy frame reference from the palette or from a key. The context menu is the only entry point. The keyboard reaches it with Shift+F10 or the context-menu key on a focused title, as with 13l's menu. 13o audits keyboard reach.
- Showing in the panel who set the active frame.
- `edit_artboard` and the panel's own edits gain no title or label behavior.
- Frame-title styling (13j), middle-mouse pan (13j), and any placement change (13f1).

## Build loop

`workflow.stepReview` is `feature`: build every step, then present the whole feature for review once. `workflow.checkpointCommits` is `disabled`: no commits per step; `/complete` makes the one feature commit. After each step, run the narrowest check its Done when names. At the end, run `pnpm verify` and one full `pnpm test:browser` (AGENTS.md "Agent test runs").

## Build steps

1. **`activeSetBy` on disk, under the lock.**
   - `parse.ts` `manifestSchema` gets an optional `activeSetBy`, parsed leniently. A missing field, or any value other than `"user"` / `"agent"`, reads as `undefined` and never makes the manifest corrupt. `serializeManifest` writes the field only when it is defined.
   - **Effective value.** A manifest with a non-empty `activeArtboardId` and no `activeSetBy` counts as `'agent'`. An empty `activeArtboardId` counts as `null`. One exported helper in `parse.ts`, next to `ArtboardManifest`, owns this rule, `effectiveActiveSetBy(manifest)` (not `artboardFs.ts`: `canvasView.ts` imports it, and `artboardFs.ts` already imports `canvasView.ts`), and every reader below uses it.
   - **`writeManifestActive`** (the one manifest active-id write) takes a required `setBy: 'user' | 'agent'` and writes it. Callers:
     - `createArtboard`: `set_artboard`, `createPage`'s starter, and Open Artboard's default create. Passes `'agent'`.
     - `frameDelete.ts` delete (it writes only when the deleted frame was active) and restore (it writes only when it makes the restored frame active). Both pass `'agent'`, so a restored frame is never user-set, even after an Undo.
   - **`exportFs.ts` `writeManifestLastExport`** keeps the stored `activeSetBy` when it keeps the stored active id. When it fills an empty active id with `artboardId`, it writes `'agent'`.
   - **`setActiveArtboard({ page, artboardId, setBy })`**:
     - Keeps today's lock-free id, HTML-file and exact-name checks as a fast refusal.
     - Then, inside `withWorkspaceLock`, it checks again that the HTML file exists (`requireHtmlFile`). This catches a delete that landed after the first check: it throws `ArtboardNotFoundError` and writes nothing.
     - Still inside the lock, it reads the manifest (`readManifestFileLenient`). It writes nothing when the stored `activeArtboardId` equals the new id and `effectiveActiveSetBy` equals `setBy`. A legacy manifest without the field therefore matches `'agent'`.
     - Otherwise it calls `writeManifestActive` with that `setBy`.
     - It returns `{ activeArtboardId, changed: boolean }`.
   - `setActiveArtboard` callers:
     - MCP `set_active_artboard` passes `'agent'`. Its result stays `{ activeArtboardId }`, without `changed`.
     - `artboardDisk.ts` `initializeDefaultArtboard` passes `'agent'`. It runs outside any lock (checked: `artboardDisk.ts:129`, after `resolveOpenPage` returned). This rare path (starter HTML exists, manifest missing) can now get `WORKSPACE_BUSY`. It then surfaces through the snapshot's existing error path, and the next refresh retries.
   - **Re-entrancy.** Grep every caller and confirm none runs inside `withWorkspaceLock`; the lock is not re-entrant. Add `setActiveArtboard` to rule 02's not-re-entrant list.
   - Update the `ponytail:` at `exportFs.ts` ~292: only `createArtboard`'s manifest write stays lock-free now.
   - Done when:
     - `parse.test.ts` covers a manifest without `activeSetBy`, with `"user"`, and with a junk value (reads as undefined, never `CORRUPT_*`).
     - `artboardFs.test.ts` covers:
       - `setActiveArtboard` with `'user'` stores `"user"`;
       - an identical second call writes nothing (`changed: false`, same `updatedAt`);
       - `'agent'` on a legacy manifest with the same id writes nothing;
       - `createArtboard` after a user set stores `"agent"`;
       - `lastExport` survives both writes;
       - a frame whose HTML is removed between the lock-free check and the lock (simulate it with a test seam, or delete before the call after stubbing the first check) gives `ARTBOARD_NOT_FOUND` with the manifest unchanged.
     - `frameDelete.test.ts`: deleting the user-set active frame stores `"agent"`; a restore that makes the frame active stores `"agent"`.
     - Export keeps `"user"` when the active id is kept, and writes `"agent"` when it fills an empty one.
     - `pnpm test` green.

2. **MCP reports who set it, and labels follow titles.**
   - **`list_artboards`.** `listArtboards` (`canvasView.ts`) adds `activeSetBy: 'user' | 'agent' | null` from `effectiveActiveSetBy`. It is `null` when there is no active id, including the missing-folder early return.
   - **`read_artboard`.** The disk `ReadArtboardResult` (`readArtboardWithStoredMeta`) adds `activeSetBy: 'user' | 'agent' | null`. It is `effectiveActiveSetBy(manifest)` when `active` is true, and `null` otherwise, so a read of a non-active frame never carries a user signal. With an explicit `artboardId`, the manifest is the lenient read it already does; an unreadable manifest gives `null`. `pageArtboardRead` and the MCP result pass the field through.
   - **`updateArtboard` label rename.** This runs only when `title` is given, inside the existing lock operation, after the HTML and meta writes.
     - Export `defaultLabel(title, id)` from `canvasLayout.ts` as the one owner of the rule `title === '' ? id : title`. Use it in `resolveCanvasFrames`, `placeNewFrame` and here.
     - Let `oldTitle` be `currentMeta.title`, the effective meta this function already reads. A missing meta file reads `DEFAULT_ARTBOARD_TITLE`.
     - Read `canvas.json` (`readCanvasLayoutFile`). Find the stored entry for this id.
     - Rename only when that entry exists, its `label === defaultLabel(oldTitle, id)`, and `defaultLabel(title, id)` differs from it.
     - Write by mapping `layout.frames`: replace only that entry's `label`, then serialize (`serializeCanvasLayout`, `writeUtf8`). Never call `placeCanvasFrame`, which pins unplaced frames, or `placeFrame`, which takes the lock.
     - The result adds `label`: the stored label after the call, or the resolved label (`defaultLabel(title, id)`) when the frame has no stored entry.
     - If the `canvas.json` read, parse or write fails, the update stays successful: log one `logStderr` line, skip the label, and leave `label` out of the result. Mark it with a `ponytail:` comment naming the ceiling: the label stays stale until a `place_frame({ label })`.
     - Without `title`, `canvas.json` is not read and the result has no `label`. `editArtboard`, `patchArtboard` and the panel's edits and undo/redo never pass `title`, so they never carry it.
   - **Tool descriptions** in `artboardTools.ts`:
     - `list_artboards` and `read_artboard`: `activeSetBy`.
     - `set_active_artboard`: the user's click or pick also sets it, and `WORKSPACE_BUSY` means retry.
     - `update_artboard`: `title` renames the label while it still equals the old title.
   - Done when:
     - `canvasView.test.ts` checks `listArtboards`' `activeSetBy`: `null`, `"agent"` (field absent), `"user"`.
     - `artboardFs.test.ts` checks `read_artboard`'s `activeSetBy` for the active frame (`"user"`) and for a non-active frame (`null`). It also covers the rename:
       - a placed frame whose label equals its title is renamed, and the result carries the new `label`;
       - a frame renamed by hand (label ≠ title) keeps its label;
       - `title: ''` gives label = id, and an id-labelled frame takes a new non-empty title;
       - every other entry in `canvas.json` is deep-equal before and after;
       - an unplaced frame writes no `canvas.json` and returns the resolved label;
       - a corrupt `canvas.json` still updates the HTML and meta and returns no `label`;
       - an update without `title` returns no `label`.
     - `artboardTools.test.ts`: the MCP results carry `activeSetBy` and `label`.
     - `pnpm test` green.

3. **Chrome → host `frame:activate`.**
   - **Schema.** `chromeMessageSchema.ts` gets `{ type: 'frame:activate', pageId, id }`. It is strict and page-bound (`isPageId`, `artboardIdString`), with no `requestId` and no answer. `ChromeMessage` and `hostMessages.ts` pick it up by inference.
   - **Routing**, following the `frame:heights` precedent exactly:
     - `chromeMessages.ts` gets `isFrameActivateAttempt` (claim by type).
     - `openArtboardPanel.ts` gets an `onFrameActivate` field on `ArtboardPanelHandlers`, checked next to `isFrameHeightsAttempt` and before `frameRequestType`. `frameRequestType` must not claim `frame:activate`.
     - `src/extension.ts` wires it next to `onFrameHeights`.
   - **Host handler.** `activateFrameFromChrome({ value, ports })` lives in `artboardDisk.ts`, next to `saveFrameHeightsFromChrome`; that file owns the never-answered chrome messages.
     - It starts with `checkedPanelMessage` (type `'frame:activate'`, `malformedMessage: ''`, and a `refuse` that only logs), then `resolveRequestedPage`.
     - Then `setActiveArtboard({ page, artboardId: id, setBy: 'user' })`, and it returns `changed` (`false` on any refusal). The `onFrameActivate` glue in `src/extension.ts` calls `refreshPanel` when it is `true`, as `placeFrameFromChrome`'s caller does; the handler itself never refreshes, and the glue has no test of its own.
     - Any failure (`WORKSPACE_BUSY`, `ARTBOARD_NOT_FOUND`, `PAGE_NOT_FOUND`, a disk error) goes to `ports.log` and posts nothing. Mark that with a `ponytail:` comment: a lost click shows as an unchanged toolbar, and the upgrade path is a `ui:error`.
   - **Chrome senders.** One sender, `CanvasState.activateFrame(id)`, posts `frame:activate` through the page's post port (the stage's `pageId`); Stage and `CommentPicker` call it:
     - **Title click.** In `stageGestures.endFrameGesture`, when the ended gesture has `source: 'pointer'`, `kind: 'move'` (the title, not a resize handle), and ended with no commit (`stepFrameGesture`'s `end` branch returned no `commit`; it never passed `passedGestureThreshold`, or its placement did not change), and its pointerdown was `button === 0` without `ctrlKey` (a macOS Ctrl+click opens the context menu), call a new `onActivate(id)` callback. A cancel (`pointercancel`, `Esc`) does not activate. A double-click posts twice, and the host dedups the second.
     - **Enter.** In `Stage.svelte` `handleLabelKeydown`, on the `frame-enter` row, in every mode, before `onFrameEnter(id)`. In Edit or Comment, the pick that follows posts again, and the host dedups it.
     - **Pick.** A new user `cd:pick` the chrome accepts: in Edit `editState.handlePick`, in Comment `commentPicker.handlePickMessage`. Re-posts the chrome triggers itself are not new user picks and post nothing: `cd:pick-refresh` after a frame reload, and `cd:pick-parent` / `cd:pick-child` steps. An arrow-key step inside the frame is the user's own pick move and does activate.
     - The chrome keeps no other dedup state. The host's compare under the lock is the only dedup, so a user's click on a frame the agent made active always restores `"user"`.
   - Done when:
     - `chromeMessages.test.ts` parses a valid `frame:activate` and rejects an unknown key, a bad id, a missing `pageId` and a `requestId`. `isFrameActivateAttempt` claims it, and `frameRequestType` does not.
     - `artboardDisk.test.ts` checks the handler: it writes `activeSetBy: "user"` and returns `changed: true`; an unchanged second call returns `false`; a missing artboard logs and posts nothing; a busy lock logs and posts nothing.
     - A browser test (`frameActions.spec.ts` or `stage.spec.ts`, over the harness's posted messages) checks:
       - a title click posts one `frame:activate`;
       - a title drag posts `frame:place` and no `frame:activate`;
       - a resize-handle press without movement posts none;
       - a right-click posts none;
       - `Enter` on a focused title posts one;
       - an Edit-mode pick in a second frame posts one for that frame.
     - `pnpm test` green; that spec green alone.

4. **Copy frame reference.**
   - New command `vibeboard.copyFrameReference` ("Copy Frame Reference"), added to `commandIds.ts` and `package.json`. Add it to the `webview/context` `frameTitle` group after Rename and Delete, hidden from the palette (`commandPalette` `when: false`), as 13l's items are. Register it in `src/extension.ts` next to the `runFrameTitleAction` registrations (~244).
   - `copyFrameReference({ context, ports, notify })` lives in `src/commands/frameTitleMenu.ts`. It is vscode-free.
     - `ports: PanelPorts` (trust, root, clipboard, log) comes from `createPanelPorts`, as the other panel handlers get it.
     - `notify: { info(text), error(text) }` is built in `extension.ts` from `showInformationMessage` / `showErrorMessage`.
     - Update the file's header comment: this item reads disk, and the other two still don't.
   - Flow:
     1. Validate the context with the existing check (`artboardIdString`, `isPageId`).
     2. Check trust (`ports.isTrusted`) and the root through the same ports helper the panel requests use. An untrusted or missing folder logs and shows the error.
     3. `resolveRequestedPage`.
     4. Read the frame's resolved label from `readCanvasView({ page })`, so an unplaced frame works too.
     5. Read the page title from `listPages`.
     6. Write the clipboard: ``frame ${JSON.stringify(label)} (id ${id}, page ${JSON.stringify(pageTitle)})``. `JSON.stringify` quotes the label and the page title and escapes `"` and `\`, so a title holding `)` or `(id` keeps the reference parseable.
     7. Show `notify.info('Copied frame reference.')`.
   - **Failures.** Each of these is logged, the clipboard is not written, and `notify.error('Could not copy the frame reference. Reload from disk and try again.')` follows:
     - an invalid context;
     - an untrusted folder;
     - an unknown page;
     - a page missing from `listPages`;
     - a frame not in the view;
     - a disk error.
   - Copying does not change the active artboard.
   - Done when:
     - `frameTitleMenu.test.ts` checks the exact text for a placed frame, for an unplaced one, and for a label containing `"`.
     - It also checks that an unknown frame and a page missing from the list each show the error and write nothing, and that a bad context logs.
     - `pnpm test` green.

5. **Toolbar shows the label.**
   - Pass the active frame's `label` from `canvasState.frames` to `Toolbar.svelte`. Fall back to the id when the frame is not in the list.
   - In the `.artboard` span:
     - `.artboard-id` shows the label (long labels keep the existing ellipsis), and the visible `gen N` span goes.
     - The span gets `title="id <id> · gen <N>"` as the mouse tooltip.
     - Add a `visually-hidden` span (the existing class, as in `PagesMenu.svelte`) after the label, reading `, id <id>, generation <N>`. Screen readers get the same facts; no `aria-label` on the role-less span.
     - The `Icon` stays decorative.
     - With no active frame, the existing "No artboard" text stays, with no tooltip.
   - Done when: a browser test checks that the toolbar shows the active frame's label (not its id), that `gen` is in the tooltip and the hidden text, not the visible text, and that the toolbar follows a `canvas:updated` that changes the active id. Run `pnpm gallery` once, since the toolbar's look changed; check both themes.

6. **Skill and docs.**
   - `skills/vibeboard/SKILL.md`:
     - **Essentials** gets one targeting clause of at most 160 UTF-16 units: "this one" or "the selected frame" is the active artboard when `activeSetBy` is `"user"`; otherwise match by label; with two similar labels, ask. Measure the result against `ESSENTIALS_MAX_UNITS` (`agentSkill.test.ts`). If it fails, shorten other Essentials wording; never raise the cap.
     - **Tool lines** follow step 2:
       - `list_artboards` and `read_artboard` list `activeSetBy`;
       - `set_active_artboard` says the user's click or pick also sets it, and `WORKSPACE_BUSY` means retry;
       - for `update_artboard`, the sentence "`title` changes the stored title only" becomes the follow-the-title rule: a label the user or `place_frame` renamed stays.
     - **Blank-starter recipe** (step 3 of the new-design workflow): drop `place_frame({ id: "artboard", label })`.
     - **Labels rule:** note that `update_artboard({ title })` keeps the label in step.
   - Make the same changes in `.vibeboard/README.md`'s writer text and the agent rule, where they describe these tools (`agentSkill.test.ts` checks the names).
   - `blueprint/context/system-map.md`:
     - the `frame:activate` row in "Message contract (shipped)";
     - the Chrome → Panel edge label;
     - the `activeSetBy` manifest key;
     - lock coverage (`setActiveArtboard`);
     - the Last-verified line.

     Then run `pnpm architecture:reviewed` (watched sections changed; record only a review actually done), and `pnpm architecture:render` locally if the diagram's edges changed.
   - **Rule 02:** add `frame:activate` to the message invariants (never answered, page-bound), and `setActiveArtboard` to the not-re-entrant list.
   - **Rule 05 owner catalog:**
     - `defaultLabel` in `canvasLayout.ts`;
     - `effectiveActiveSetBy` in `parse.ts`;
     - `activateFrameFromChrome` in `artboardDisk.ts`;
     - `copyFrameReference` in `frameTitleMenu`.
   - **Project overview:** the `manifest.json` disk line gains `activeSetBy`, plus one note: a user's title click rewrites `manifest.json` (`updatedAt`) only when the active frame or setter changes.
   - Done when: `agentSkill.test.ts` green (names, Essentials budget); `pnpm verify` green; the architecture check passes.

## Files / areas

- Disk: `src/disk/parse.ts` (`effectiveActiveSetBy`), `src/disk/artboardFs.ts` (`writeManifestActive`, `setActiveArtboard`, `updateArtboard`, `readArtboardWithStoredMeta`, `placeNewFrame`'s label), `src/disk/canvasLayout.ts` (`defaultLabel`), `src/disk/canvasView.ts` (`listArtboards`), `src/disk/readSlice.ts` (pass-through), `src/disk/frameDelete.ts`, `src/disk/exportFs.ts`, with their tests.
- MCP: `src/mcp/artboardTools.ts` (+ tests).
- Host: `src/host/chromeMessageSchema.ts`, `src/host/chromeMessages.ts`, `src/host/artboardDisk.ts`, `src/panel/openArtboardPanel.ts`, `src/commands/frameTitleMenu.ts`, `src/commands/commandIds.ts`, `src/extension.ts`, `package.json`.
- Chrome: `src/webview/hostMessages.ts` (inferred type), `src/webview/hostBridge.svelte.ts`, `src/webview/stageGestures.svelte.ts`, `src/webview/Stage.svelte`, `src/webview/editState.svelte.ts`, `src/webview/commentPicker.svelte.ts`, `src/webview/Toolbar.svelte`, `src/webview/DesignPage.svelte` (props), `tests/browser/`.
- Docs: `skills/vibeboard/SKILL.md`, `blueprint/context/system-map.md`, `.claude/rules/02-mcp-webview.md`, `.claude/rules/05-single-job.md`, `blueprint/context/project-overview.md`, `docs/architecture/` (generated only).

## Data / contracts

- **`pages/<pageId>/manifest.json`** adds optional `activeSetBy: "user" | "agent"`. `SCHEMA_VERSION` is unchanged.
  - An old manifest without the field stays valid and reads as `"agent"` when an active id exists (`effectiveActiveSetBy`). Any other value reads as absent.
  - Only `setActiveArtboard({ setBy: 'user' })` from `frame:activate` writes `"user"`.
  - Every other write of the active id writes `"agent"`: `createArtboard`, `set_active_artboard`, delete, restore, and export filling an empty id. Export keeping the id keeps the stored value.
  - An unchanged id and setter write nothing.
- **MCP `list_artboards`** result adds `activeSetBy: "user" | "agent" | null`.
- **MCP `read_artboard`** result adds `activeSetBy: "user" | "agent" | null`: the page's value when the artboard read is the active one (`active: true`), otherwise `null`.
- **MCP `update_artboard`** result adds `label?: string`, present only when `title` was given and `canvas.json` was readable and writable. With `title`, a stored label equal to `defaultLabel(oldTitle, id)` becomes `defaultLabel(newTitle, id)`, and no other entry changes.
- **MCP `set_active_artboard`**: args and result are unchanged. It now takes the workspace lock, so it can return `WORKSPACE_BUSY` (an existing Agent-visible code).
- **Chrome → host `frame:activate`**: `{ pageId: string, id: string }`, strict, page-bound, no `requestId`, never answered. When the manifest changed, the host runs `refreshPanel`, which posts `canvas:updated` with the new `activeArtboardId`. A failure is logged only.
- **Host → chrome**: no new message or field.
- **Clipboard text of Copy Frame Reference**: `frame "<label JSON-escaped>" (id <id>, page "<page title JSON-escaped>")`, for example `frame "Pricing v3" (id pricing-v3, page "Marketing")`.
- No new error code, MCP tool, CSP change or frame message.

## Testing

- **Vitest:** steps 1-4 as listed (parse, artboardFs, frameDelete, export, canvasView, artboardTools, chromeMessages, artboardDisk, frameTitleMenu, agentSkill).
- **Browser** (`pnpm test:browser`): the step 3 activation posts and non-posts, and the step 5 toolbar label, tooltip and hidden text. Iterate on the one spec; one full run at the end.
- **Gallery:** once (the toolbar's look changed).
- **Mutation probes** (≤3): `setActiveArtboard`'s no-change skip, the label-follows-title equality check, and the title click vs drag split.
- **Manual F5** (Bombic, batched, in Cursor's Extension Development Host):
  - Click frame v3's title. The toolbar shows "… v3", and `list_artboards` from the agent shows `activeSetBy: "user"`.
  - Right-click a title and use Copy Frame Reference, then paste. The text matches.
  - Recorded live wrong-target checks (plan done-when):
    - The agent made v5, the user clicked v3 and said "change the heading here". The agent edits v3.
    - With labels "Pricing v3" and "Pricing v3 / Empty" and no user-set active frame, "edit pricing v3" resolves to the right id, or the agent asks.

## Notes for the AI

- The lock is not re-entrant. `setActiveArtboard` now takes it, so never call it from inside `withWorkspaceLock`. Keep `createArtboard` lock-free, because `createPage` relies on it.
- `updateArtboard`'s label write runs inside its existing lock operation. Map the parsed `layout.frames` and serialize; never call `placeFrame` or `placeCanvasFrame` there.
- `frame:activate` is fire-and-forget like `frame:heights`: no `requestId`, no `ui:error`. It never goes through `frameRequestType` or `panelRequest`.
- Only `button === 0` presses activate. A right-click opens the native menu.
- The Essentials budget is tight: measure before you add text.
- The dual audit applies (disk, lock, MCP, messages). Record an architecture review before `/complete`.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":25233,"specSha256":"9237a3bd85e4479a1d902034a2521adbd983a155ba25b11a423f917730ab42cb","branch":"refs/heads/feature/frame-targeting","head":"1a8c33fcf4b5b48d4c13de2e22b492c2d46f2542","baseRef":"refs/heads/main","baseCommit":"1a8c33fcf4b5b48d4c13de2e22b492c2d46f2542","sourceTree":"9311d4b3db775dde4f3ba3190d479aec9cf4b185","landing":"local-merge","absentOptional":[]} -->

## Findings

### 13f2/F-399 [P2] closed - Circular import between artboardFs and canvasView

**File:** src/disk/canvasView.ts:3
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** `canvasView.ts` now imports `effectiveActiveSetBy` from `artboardFs.ts`, which already imports `scanArtboardTitles` from `canvasView.ts`. Safe today (function-body use only); any top-level use on either side reads `undefined` at load. No lint catches cycles.
**Suggested fix:** Move `ActiveSetBy` and `effectiveActiveSetBy` into `src/disk/parse.ts` next to `ArtboardManifest`; update the spec line and rule 05's catalog.
**Resolution:** Re-reviewed 2026-12-08 by fresh Breaker + Literalist (no cycle in `src/disk/`, no P0-P2). Moved `ActiveSetBy` and `effectiveActiveSetBy` into `src/disk/parse.ts` (next to `ArtboardManifest`); `artboardFs.ts` and `canvasView.ts` import it there, so `canvasView` no longer imports `artboardFs`. Spec step 1 and the Files line, and rule 05's catalog, name `parse.ts`. Checked by `src/disk/canvasView.test.ts` and `artboardFs.test.ts` (activeSetBy cases) and the typecheck.

### 13f2/F-400 [P3] closed - Stepped-pick marker sticks after a mode change, and has no check

**File:** src/webview/commentPicker.svelte.ts:293-307
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** Parent/Child on frame A, then a mode switch before A answers: the answer fails `pickCounts` and returns before `#steppedFrameId` clears, so the user's next real pick in A does not activate A. No test covers a step posting no `frame:activate`, nor a Comment-mode pick posting one.
**Suggested fix:** Clear the marker on any `cd:pick` from that frame before the early return; add one browser test (Parent step posts none; Comment-mode pick posts one).
**Resolution:** `commentPicker.handlePickMessage` clears `#steppedFrameId` on any non-repost `cd:pick` from that frame before the `pickCounts` check, so a step answered after a mode change no longer sticks. Test: `frameActions.spec.ts` "a Parent step posts no frame:activate; a later Comment-mode pick posts one" (the mode-switch-before-answer race itself has no browser test: timing-dependent). P3, no re-review (fixer's check, lines read 2026-12-08).

### 13f2/F-401 [P3] closed - Untrusted folder logged as InvalidArgsError

**File:** src/commands/frameTitleMenu.ts:100-102
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** The developer log says "invalid args" for a trust refusal.
**Suggested fix:** Log the trust refusal with the error `checkedPanelMessage` uses (or a plain Error naming trust).
**Resolution:** `copyFrameReference` logs the trust refusal as a plain `Error` naming the untrusted workspace, not `InvalidArgsError`. Checked by `frameTitleMenu.test.ts` failure table (`untrusted` case). P3, no re-review (fixer's check, lines read 2026-12-08).

### 13f2/F-402 [P3] closed - Copied reference is ambiguous when the page title has parentheses

**File:** src/commands/frameTitleMenu.ts:119-121
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** The label is JSON-quoted but the page title is not; a title like `A) (id x` makes the reference unparseable.
**Suggested fix:** JSON-quote the page title too; update the spec's clipboard format and its test.
**Resolution:** The page title is JSON-quoted too: `frame "<label>" (id <id>, page "<page title>")`; spec (Scope, step 4, Data/contracts), overview and system-map updated. Checked by `frameTitleMenu.test.ts` (both clipboard assertions). P3, no re-review (fixer's check, lines read 2026-12-08).

### 13f2/F-403 [P3] closed - ARTBOARD_ID_PATTERN splits the 13l comment from its constant

**File:** src/disk/layout.ts:302-305
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The deleted-bundle comment now sits above the wrong constant; rule 05's `layout.ts` bullet does not name the new shared constant.
**Suggested fix:** Move the constant and its comment above the 13l comment; name it in rule 05.
**Resolution:** `ARTBOARD_ID_PATTERN` and its comment moved above the 13l deleted-bundle comment in `layout.ts`; rule 05's `layout.ts` bullet names it. No behavior change (typecheck, `parse.test.ts`). P3, no re-review (fixer's check, lines read 2026-12-08).

### 13f2/F-404 [P3] closed - "Refreshes once" glue untested and spec text stale

**File:** src/extension.ts:155-161
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The handler returns `changed` and `extension.ts` refreshes; the spec still says the handler refreshes and the glue has no assertion. Same shape as `placeFrameFromChrome`.
**Suggested fix:** Update the spec's step 3 text to the returned-`changed` design (the placeFrame precedent); no new test.
**Resolution:** Spec step 3 now says `activateFrameFromChrome` returns `changed` and the `onFrameActivate` glue in `extension.ts` refreshes (the `placeFrameFromChrome` precedent); its Done-when names the returned `changed`. Spec text only; `artboardDisk.test.ts` checks the returned value. P3, no re-review (fixer's check, lines read 2026-12-08).

### 13f2/F-405 [P3] closed - comments.ts twins defaultLabel

**File:** src/disk/comments.ts:105-106
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** `title === '' ? frameId : title` duplicates the rule `defaultLabel` now owns (rule 03: a twin helper is a bug).
**Suggested fix:** Use `defaultLabel` there; keep the stored-title semantics (label-vs-title for comments is out of scope).
**Resolution:** `comments.ts` `artboardLabel` uses `defaultLabel(title, frameId)`; stored-title semantics unchanged. Checked by `src/disk/comments.test.ts`. P3, no re-review (fixer's check, lines read 2026-12-08).

### 13f2/F-406 [P3] closed - Stale docs: Cmds node, title-menu prose, overview toolbar line

**File:** blueprint/context/system-map.md:54
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** system-map's Cmds node and "Title menu (13l-D3)" prose name only Rename/Delete; project-overview.md:85 still says the toolbar shows "active artboard and generation".
**Suggested fix:** Add Copy Frame Reference to both; overview says "active frame's label".
**Resolution:** system-map's Cmds node and Title menu prose add Copy Frame Reference (with its clipboard format); project-overview's toolbar line says "the active frame's label (generation in its tooltip)". Checked by `scripts/check-architecture.mjs` in Verify. P3, no re-review (fixer's check, lines read 2026-12-08).

### 13f2/F-407 [P3] closed - Toolbar `.artboard-id` class now holds a label

**File:** src/webview/Toolbar.svelte:89
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Misleading class name; gallery.spec selects it.
**Suggested fix:** Rename to `.artboard-label` (Toolbar, gallery.spec, toolbar.spec).
**Resolution:** Renamed `.artboard-id` to `.artboard-label` in `Toolbar.svelte`, `gallery.spec.ts` and `toolbar.spec.ts`. Checked by `toolbar.spec.ts` and one `pnpm gallery` run. P3, no re-review (fixer's check, lines read 2026-12-08).

### 13f2/F-408 [P3] closed - Two senders of frame:activate in the chrome

**File:** src/webview/DesignPage.svelte:94-96
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** `DesignPage.activateFrame` and `commentPicker` each post the message; rule 08 says one owner, no forwarders.
**Suggested fix:** One `CanvasState.activateFrame(id)` used by both.
**Resolution:** One sender `CanvasState.activateFrame(id)`; `DesignPage` passes it to Stage, `CommentPicker` calls it (its post port no longer carries `frame:activate`); rule 08's catalog and the spec's Chrome senders name it. Checked by the `frame:activate` tests in `frameActions.spec.ts`. P3, no re-review (fixer's check, lines read 2026-12-08).

### 13f2/F-409 [P3] closed - Copy Frame Reference tests skip untrusted/no-folder and the active-unchanged contract

**File:** src/commands/frameTitleMenu.test.ts
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Two spec failure branches and "copying does not change the active artboard" have no assertion.
**Suggested fix:** Add the two failure cases and assert the manifest is byte-equal after a copy.
**Resolution:** `frameTitleMenu.test.ts` adds `untrusted` and `no folder` to the failure table and asserts the manifest is byte-equal after a copy. P3, no re-review (fixer's check, lines read 2026-12-08).

### 13f2/F-410 [P3] closed - macOS Ctrl+click may activate before the context menu

**File:** src/webview/stageGestures.svelte.ts:110-120
**Found:** 2026-12-08 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** On macOS Ctrl+click is a context-menu gesture with `button === 0`; the spec says only a primary click activates and a right-click never does.
**Suggested fix:** Skip activation when the pointerdown had `ctrlKey` (cheap; F5 confirms).
**Resolution:** `StageGestures` records `ctrlKey` at pointerdown and never activates on a Ctrl press; spec step 3 notes it. Test: the title-click test in `frameActions.spec.ts` adds a Ctrl+click as a non-posting case (fails with the guard removed, probed). F5 on macOS still confirms the real context menu. P3, no re-review (fixer's check, lines read 2026-12-08).

### 13f2/F-411 [P2] closed - docs/limits.md still calls set_active_artboard lock-free

**File:** docs/limits.md:25-28
**Found:** 2026-12-08 by /audit re-review (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The user-facing limits page says `set_active_artboard` writes `manifest.json` without the lock and can be reverted by export; 13f2 put it under the lock.
**Suggested fix:** Add it (and the panel's title click / pick) to the locked list; only `set_artboard`'s manifest write stays lock-free.
**Resolution:** Lines 25, 27 and 28 rewritten as suggested; read against `setActiveArtboard` and the `exportFs.ts` ponytail. Re-reviewed 2026-12-08 by a fresh Sonnet reviewer: PASS on all three lines.

### 13f2/F-412 [P3] closed - Spec In scope bullet omits JSON escaping

**File:** blueprint/context/current-feature.md:20
**Found:** 2026-12-08 by /audit re-review (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The bullet did not say both quoted strings are JSON-escaped, unlike Data / contracts.
**Suggested fix:** Add "JSON-escaped" to the bullet.
**Resolution:** Bullet now says both quoted strings are JSON-escaped. P3, no re-review (line read 2026-12-08).

### 13f2/F-413 [P3] closed - In-frame arrow steps activate like a new pick

**File:** src/webview/commentPicker.svelte.ts:294-306
**Found:** 2026-12-08 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** ↑/↓ (and ←/→ in Edit) inside a frame post a non-repost `cd:pick`, so they restore that frame as user-set after the agent moved the active artboard; undocumented.
**Suggested fix:** Document as intended, or flag steps on `cd:pick`.
**Resolution:** Intended: an arrow step is the user moving their own pick. Comment and spec step 3 now say so. P3, no re-review (lines read 2026-12-08).

### 13f2/F-414 [P3] invalid - A drag back to its start counts as a title click

**File:** src/webview/stageGestures.svelte.ts:117-129
**Found:** 2026-12-08 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** A drag past the threshold that ends at its start activates the frame.
**Suggested fix:** Activate only when the gesture never passed the threshold.
**Resolution:** Spec step 3 defines the click as "a press that ends without moving the frame" and the activation as "ended with no commit"; a drag back to the start moved nothing, so this matches the approved contract.

### 13f2/F-416 [P3] closed - Flaky side-panel drag test hit-tests a concealed frame

**File:** tests/browser/sidePanels.spec.ts:243
**Found:** 2026-12-08 by /audit browser run (scope: current; lenses: tests)
**Why it matters:** Pre-existing on `main` (6/10 fails alone): `elementFromPoint` ran before frame `a` was revealed (13f1 conceals until the first height report), so it found a DIV, not the IFRAME; it reddened full `pnpm test:browser` runs.
**Suggested fix:** Wait with `untilHeightReported(page, 'a')` before hit-testing.
**Resolution:** Added the wait; 20/20 alone, full `pnpm test:browser` 369 passed. P3, no re-review (test-only, lines read 2026-12-08).
