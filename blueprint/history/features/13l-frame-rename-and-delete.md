# Feature: Frame rename and delete

**From build-plan:** feature 13l
**Build attempt:** 1
**Branch:** feature/frame-rename-and-delete
**Status:** verified (decisions 13l-D1..D7 approved as recommended by Bombic 2026-12-06; built at `/implement` 2026-12-07; `/audit current` dual review 2026-12-07: F-361 to F-376, a Sonnet delta re-check verified the fixes, F-371 not a bug, F-370 closed by the diagram render at `/complete`; rebased onto 8ad8cad 2026-12-07; `pnpm verify` green and one full `pnpm test:browser` at `/complete` 2026-12-07: 326 passed, 4 skipped, 1 failed: the F-341 border-style select timeout under load (load average 12-17), which failed once more in a full-spec rerun under the same load and then passed 3 of 3 alone and 63 of 63 in a second full-spec rerun; the six F5 checks are pending — batched F5 on main)

Plan: `blueprint/reference/0.5.2-quality-of-life-plan.md` § 13l, D26 (approved 2026-12-06), Essentials budget ("13l: `delete_artboard` joins the tools line"). Review class: MCP, disk, lock: dual audit.

## Goal

The user and the agent can tidy a canvas. In the panel the user renames a frame (`F2` or a double-click on its title) and deletes it (`Backspace` / `Delete` on its focused title, or the title's right-click menu); a delete moves the frame's files to `.vibeboard/deleted/` and shows an Undo toast that puts it back exactly. The agent gets `delete_artboard`, with the same move. Nothing is ever destroyed: every byte a delete takes off the page is kept in `deleted/`, and a restore never overwrites an existing artboard.

## In scope

1. **Disk ops** (`src/disk/frameDelete.ts`, new): `deleteArtboard` and `restoreArtboard`, one lock hold each, one bundle folder per delete under `.vibeboard/deleted/`.
2. **MCP** `delete_artboard({ artboardId, pageId?, rootPath? })`, on 13c's `pageIdArg` / `runOnPage`.
3. **Panel requests** `frame:rename`, `frame:delete`, `frame:restore` (chrome → host) with one answer each (`frame:saved` or `ui:error`), handled by `src/host/panelFrames.ts` (new); a `refreshPanel` after every answer.
4. **Title menu**: a native webview context menu on the frame title (Rename, Delete); two commands in `src/commands/frameTitleMenu.ts` post `frame:action` (host → chrome), so the chrome runs the same flow as the keys.
5. **Chrome**: an inline rename field on the frame title; rows `frame-rename` (`F2`) and `frame-delete` (`Backspace`, `Delete`) in 13g1's key table; the Undo toast on 13b's `ui/Toast.svelte`; a `FrameActions` state class plus a pure rule module.
6. **Skill and docs**: `SKILL.md` (one Essentials clause, Tools, Errors), `agentSkill.test.ts` and `toolSchemas.contract.test.ts` pass, README / CHANGELOG / rules 05 and 08 owner catalogs, system map and architecture diagram at `/complete`, the Notion version page records 13l-D1..D7.

## Out of scope

- Restore after the toast is gone, a trash view, emptying `deleted/`, an agent restore tool (later; `deleted/` keeps everything and the agent names the folder to the user).
- Agent-delete awareness in the panel ("Agent deleted Pricing v3 · Undo"): 13b's chip and dots.
- Renaming the artboard id or its meta `title` from the panel (13l-D1); `update_artboard({ title })` following labels is 13f.
- Duplicate and move-to-page (0.6), multi-select delete, Cmd/Ctrl+Z restoring a deleted frame (undo history holds document snapshots per frame; the toast is the frame Undo).
- Moving a deleted frame's comments (13l-D2); capping the MCP `place_frame` label (agent path unchanged).
- Element delete (13m) and its `Backspace` / `Delete` rows; 13l's rows are frame-stop only.
- Keys other than Escape inside the toast: focus there is 13g1's `chrome` zone, so the `anywhere` rows (`E`, `V`, `N`...) fire from its buttons as they do from the toolbar.

## Build loop

`workflow.stepReview: feature`, `checkpointCommits: disabled`: build every step on the branch, run each step's check, present the whole feature for review once; no checkpoint commits; `/complete` makes the one commit. Iterate browser work on one spec (`vp build -c vite.webview.config.ts`, then `playwright test -c tests/browser <file> --grep "<test>"`); the full `pnpm test:browser` once at the end; `pnpm gallery` once (the rename field and the Undo toast are new looks). `pnpm verify` green before review. Svelte edits go through `svelte-file-editor` with the Svelte MCP autofixer (rule 08).

**Rebase gate.** Start Step 1 only after 13g1, 13a and 13b are merged to `main` and this branch is rebased on it; 13c too when it is merged by then (Notes: merge order). Step 1 first re-reads, as merged: `skills/vibeboard/SKILL.md` Essentials (and its unit count against `agentSkill.test.ts`'s guard), `src/webview/shortcuts.ts`, `src/webview/pageKeys.svelte.ts`, `src/webview/Stage.svelte`, `src/webview/ui/Toast.svelte` and its `DesignPage` wrapper, `src/mcp/mcpToolResult.ts`, `src/mcp/artboardTools.ts`, `src/mcp/toolSchemas.contract.test.ts`, and records under Notes any name in this spec that changed.

## Build steps

### Step 1. Disk: delete and restore ops

- `src/disk/layout.ts`: `deletedFrameName({ pageId, stamp, artboardId })` → `frame-<pageId>-<stamp>-<artboardId>`; `DELETED_FRAME_NAME_PATTERN` (`^frame-(page-[1-9][0-9]{0,5})-([0-9]{8}T[0-9]{9}Z)-([A-Za-z0-9._-]{1,64})$`, groups: page id, stamp, artboard id); `isDeletedFrameName`; `deletedFrameDirSegments(name)` → `[.vibeboard, deleted, name]`; `DELETED_FRAME_RECORD_FILE = 'frame.json'`; `DELETED_FRAME_RECORD_VERSION = 1`. The `frame-` prefix never matches `pageOps.ts`'s `DELETED_PAGE_NAME_PATTERN` (`^page-…`), so `nextPageNumber` is unchanged.
- `src/disk/artboardFs.ts`: export `writeManifestActive` (it keeps `workspaceFolder` and `lastExport`, so handoff staleness survives); `placeFrame` re-checks inside its lock hold that the HTML is still there (`ARTBOARD_NOT_FOUND`), so a rename racing a delete never writes a canvas entry for a gone id (fixes `place_frame` too).
- `src/disk/canvasLayout.ts`: export `canvasFrameSchema` (the `frame.json` schema reuses it).
- `src/disk/frameDelete.ts` (new; owner: taking a frame off a page and putting it back):
  - `deleteArtboard({ page, artboardId, baseHash?, now }) → { artboardId, deletionId, deletedTo, activeArtboardId }`. Outside the lock: `parseArtboardId`, `assertLayoutDirsOwned(page)`, `requireHtmlFile`, `requireExactHtmlFileName` (a missing id or a case variant: `ARTBOARD_NOT_FOUND`, nothing created). Under one `withWorkspaceLock`:
    1. **Reads, nothing written yet.** Read the HTML (gone: `ARTBOARD_NOT_FOUND`). With `baseHash`: `hashHtml(html)` must equal `normalizeHash(baseHash)`, else `ConflictError(artboardId, { expectedHash, actualHash })` (`conflict`). Read `canvas.json` strictly (`readCanvasLayoutFile`: a corrupt or unsupported file throws `CORRUPT_CANVAS` / `UNSUPPORTED_CANVAS_VERSION`; the delete is refused, nothing created). Read the manifest leniently. When its `activeArtboardId` is this id, the next active id is the first other id, in sorted order, among the `readdir` names of `artboards/` that end in `.html` and pass the artboard-id pattern, else `''`.
    2. `makeLayoutDir` for `deleted/` (non-recursive; a file or symlink there fails before any write), then `mkdir` the bundle (non-recursive; `EEXIST` → `DiskError` "Could not delete the frame. Retry in a moment.").
    3. Write `frame.json` (contract below): the stored canvas entry and its index (`null` / `-1` when it was auto-placed), `wasActive`, and `activeAfterDelete` (the next active id, or the unchanged active id).
    4. `rename` the HTML into the bundle. **Commit point**: a throw at or before it leaves the page as it was (a bundle holding only `frame.json` is an orphan nobody restores).
    5. After the commit, each logged with `logStderr` on failure while the delete still succeeds: `rename` `<id>.meta.json` into the bundle when it exists; rewrite `canvas.json` without this id's entry (only when it had one); when the id was active, `writeManifestActive` with the next active id. `ponytail:` a failure leaves an orphan meta or canvas entry (every reader ignores both; a later artboard with the same id inherits an orphan canvas entry's place and label) or an active id that names no file (the panel's not-found banner until the agent or Open Artboard sets one); and a lock-free `set_artboard` of the same id landing between the HTML move and the meta move has its new meta moved into the bundle (it reads as default meta). Upgrade path: retry the cleanup on the next delete; move the meta only when its `hash` matches the moved HTML.
  - `restoreArtboard({ page, deletionId }) → { artboardId }`. `isDeletedFrameName(deletionId)` else `InvalidArgsError`; the name's page group must equal `page.pageId`; `parseArtboardId` on its id group; `assertDirOwned` on `deleted/` and the bundle. Under one lock:
    1. **Checks, nothing written yet.** Parse `frame.json` with a module-private strict `zod/mini` schema (`version` the record version, `pageId` by `isPageId`, `artboardId` by `artboardIdString`, `deletedAt` a string, `frame` `canvasFrameSchema` or `null`, `canvasIndex` an integer ≥ -1, `wasActive` a boolean, `activeAfterDelete` a string). Its `pageId` and `artboardId` must equal the name's groups. The bundle's `<id>.html` must be `layoutEntryKind === 'file'`, and its `<id>.meta.json` `file` or `missing`. Any of these failing, or `frame.json` missing or invalid: `DiskError` "That frame can no longer be restored." The page folder must exist (`PageNotFoundError`). The target HTML must be `missing` (else `ArtboardExistsError`, nothing moved).
    2. `copyFile(bundle HTML, target, COPYFILE_EXCL)`. **Commit point**: it never clobbers a file a lock-free `set_artboard` wrote meanwhile (`EEXIST` → `ArtboardExistsError`).
    3. After the commit, each logged on failure while the restore still succeeds: the meta (the bundle meta replaces any orphan meta at the target with `writeUtf8`; with no bundle meta, an orphan target meta is unlinked); when `frame` is not `null`, `canvas.json` gets the entry back (any entry with that id removed first, then inserted at `min(canvasIndex, frames.length)`; other frames never move); `writeManifestActive` with this id when the manifest is missing, its active id is `''`, or `wasActive` is true and its active id still equals `activeAfterDelete`; last, unlink exactly `<id>.html`, `<id>.meta.json`, `frame.json` and `rmdir` the bundle (any other file there keeps it: logged). `ponytail:` a leftover bundle makes a second restore answer `ARTBOARD_EXISTS`.
  - Neither op reads or writes `comments.json` (13l-D2). Neither calls a lock-taking op inside its hold.
- **Done when:** `src/disk/frameDelete.test.ts` passes:
  - delete moves the HTML and meta byte-identical into `deleted/frame-page-1-<stamp>-hero/`, writes `frame.json`, drops only that `canvas.json` entry and leaves `comments.json` byte-identical;
  - deleting the active artboard makes the first other id (sorted) active with `lastExport` kept; deleting the last one leaves `''`, and `readCanvasView` then returns no frames and no error message;
  - a stale `baseHash` → `conflict`, and a corrupt `canvas.json` → `CORRUPT_CANVAS`, each with nothing written or created; a symlinked `deleted/` → `DISK_ERROR`, nothing moved;
  - the restore round trip gives the original HTML, meta, `canvas.json` (entry at its old index) and active id byte for byte and removes the bundle;
  - restore with the id present again → `ARTBOARD_EXISTS`, nothing moved; with a malformed name, another page's bundle, a missing bundle, a `frame.json` whose id differs from the name, or a symlinked bundle HTML → refused, nothing written;
  - a `place_frame` on an id whose HTML is gone → `ARTBOARD_NOT_FOUND`, `canvas.json` unchanged.
  `pnpm test` green.

### Step 2. MCP `delete_artboard` and the skill

- `src/mcp/toolNames.ts`: `DELETE_ARTBOARD_TOOL = 'delete_artboard'`.
- `src/mcp/artboardTools.ts`: strict schema `{ artboardId: stringArg('artboardId', 'Required string. Existing artboard id to delete.'), pageId: pageIdArg, rootPath: rootPathArg }` (13c's `pageIdArg`), registered in `artboardToolInputSchemas`; handler on `runOnPage` (`createIfFresh: false`) calling `deleteArtboard({ page, artboardId, now: new Date() })` with no base (13l-D6); it never writes `.ensure-panel`. Annotations `{ destructiveHint: true, idempotentHint: false, openWorldHint: false }`. Description: "Delete one artboard from a page: its HTML and meta move to .vibeboard/deleted/<name>/ and its frame leaves the canvas. Only when the user asks for a delete. Comments on it stay, flagged targetMissing. There is no restore tool: tell the user the folder name. Pass pageId for a page that is not open; rootPath when more than one folder is open. WORKSPACE_BUSY: retry."
- Result: `{ artboardId, deletedTo: ".vibeboard/deleted/<name>/", activeArtboardId, page }` (`page` added by `runOnPage`; `activeArtboardId` is `''` when the page has no active artboard).
- `src/mcp/toolSchemas.contract.test.ts`: `REQUIRED` gains `delete_artboard: ['artboardId']`, `EVERY_FIELD_ARGS` gains `delete_artboard: { artboardId: 'hero', pageId: 'page-2', rootPath: '/x' }`.
- `skills/vibeboard/SKILL.md`: Essentials appends one sentence to the bullet that starts "One artboard = one frame": "Delete one only when asked: `delete_artboard({ artboardId })`." (13l's budget: one tool name; re-measured at the rebase gate against 13a's guard; if it does not fit, the Tools line alone carries it and Notes record why). Tools gains the `delete_artboard({ artboardId, pageId })` line (what moves, comments flagged `targetMissing`, no restore tool, only on request); Errors names `ARTBOARD_NOT_FOUND` for it. No new error code. The text never uses the word "directly" (13a's guard).
- README tool list and count (re-count at the rebase), CHANGELOG, `.claude/rules/02-mcp-webview.md` if it lists the tools.
- **Done when:** `src/mcp/artboardTools.contract.test.ts` covers `delete_artboard`: the success result and the files in `deleted/`; `ARTBOARD_NOT_FOUND`; `INVALID_ARGS` for an unknown key; and, when 13c is merged, a `pageId` for a page that is not open deletes there without touching `openPageId` or `.ensure-panel` (without 13c this case is not built; Notes). `toolSchemas.contract.test.ts` and `agentSkill.test.ts` pass (tool named, Essentials under the guard).

### Step 3. Host: frame requests and the title-menu commands

- `src/host/chromeMessageSchema.ts`: `frame:rename`, `frame:delete`, `frame:restore` (contracts below; `id` stays `z.string()` as in `frame:place` and `artboard:edit`, and the disk lib's `parseArtboardId` refuses a bad one). `src/host/chromeMessages.ts`: `frameRequestType` (claims the three types, as `pageRequestType` does).
- `src/host/panelFrames.ts` (new), shaped like `panelPages.ts` (`LOG_SCOPES` per type, `MALFORMED_FRAME_REQUEST_MESSAGE`): `answerFrameRequest({ value, ports })`, never rejects, one answer per attempt via `panelRequest` (with `afterRefuse` → refresh) and `checkedPanelMessage`, one `resolveRequestedPage`, then `void refreshPanel({ ports })` after every answer:
  - `frame:rename`: `parsePageTitle(label)` (the one title rule: trim, 1-80 characters, no control characters), then `placeFrame({ page, id, label })`. Answer `frame:saved { requestId }`.
  - `frame:delete`: `deleteArtboard({ page, artboardId: id, baseHash: hash, now: new Date() })`, then `forgetHistory({ pageId, frameId })`. Answer `frame:saved { requestId, deletionId }`.
  - `frame:restore`: `restoreArtboard({ page, deletionId })`. Answer `frame:saved { requestId }`.
  - Errors: `ui:error { requestId, message }` from `frameRequestErrorMessage` (new, in `panelRequestCopy.ts`; copy below).
- `src/panel/openArtboardPanel.ts`: route `frameRequestType` to `handlers.onFrameRequest`; `postFrameActionToPanel(message)` (beside `postUiStatusToPanel`); `src/extension.ts` wires the handler and registers the commands. `panelOutbox.ts`: `FrameSavedMessage` and `FrameActionMessage` join `PanelAnswer`, so both are posted only while the chrome is ready and are otherwise dropped, never held or replayed (`frame:action` is not an answer; it rides that post path because a right-click needs a mounted panel).
- Title menu (13l-D3): `package.json` `contributes.commands` `vibeboard.renameFrame` ("Rename Frame") and `vibeboard.deleteFrame` ("Delete Frame"), hidden from the palette (`commandPalette` `when: false`), and `contributes.menus["webview/context"]` entries with `when: webviewId == 'vibeboard.artboard' && webviewSection == 'frameTitle'`. `src/commands/frameTitleMenu.ts` (new, one handler file for both, ids in `commandIds.ts`): `runFrameTitleAction(action, arg)` reads the context object VS Code passes (`{ webview, webviewSection, frameId, pageId, preventDefaultContextMenuItems }`, the label's `data-vscode-context` merged with the webview id); `frameId` and `pageId` must be strings with the artboard-id and page-id rules, else it logs and posts nothing; then `postFrameActionToPanel({ type: 'frame:action', pageId, frameId, action })`. No disk work; with no panel nothing is posted.
- **Done when:** `src/host/panelFrames.test.ts` (fake ports, temp folder): one answer per attempt for each type; malformed and untrusted attempts answer `ui:error`; a refresh follows every answer, error ones included; a stale `hash` answers the conflict copy with nothing moved; a delete forgets that frame's history; a `DiskError` answers its own message. `chromeMessages.test.ts` covers the three schemas (strict, the `deletionId` pattern, the label size cap); `frameTitleMenu` has a test for a bad context argument (logged, nothing posted). A minimal F5 check now (Bombic or the agent rig if it works): right-click a frame title in Cursor shows Rename Frame and Delete Frame and no Cut / Copy / Paste, and the command receives `frameId` and `pageId` (logged once); if Cursor shows no menu, record it and follow 13l-D3's fallback. `pnpm test` green.

### Step 4. Chrome: rename field, keys, delete and the Undo toast

- `src/webview/hostMessageGuard.ts`: `frame:saved` and `frame:action`; `hostMessages.ts` types inferred.
- `src/webview/frameActions.ts` (new, pure, colocated test):
  - **In flight**: one frame request at a time; while one is in flight every entry point (`startRename`, `submitRename`, `deleteFrame`, `undoDelete`, `handleAction`) is a no-op, so a newer delete can never replace a toast whose Undo is in flight. An answer applies only when its `requestId` is the in-flight one.
  - **Rename draft**: submitting a draft equal to the current label after trim sends nothing and closes the field; any other draft (empty included) goes to the host, whose rule answers.
  - **Toast**: shown by a delete's `frame:saved { deletionId }` with `Deleted "<label>"` (the label captured when the delete was sent); replaced by a newer delete; closed by Undo's success, the close button, Escape inside it, a page switch, or 10 s without hover or focus inside (the timer restarts at 10 s when the pointer leaves or focus leaves). While its restore is in flight the action label reads "Restoring…" and the action does nothing. A restore error replaces the message with the copy, drops the action and keeps the toast until closed.
- `src/webview/frameActions.svelte.ts` (new): `FrameActions`, created once by `DesignPage` with the page's post port and `canvas`: the rename state (`frameId`, `draft`), the in-flight request, the toast, the timer; `handleAnswer`, `startRename(id)`, `editRename(draft)`, `submitRename`, `cancelRename`, `deleteFrame(id)`, `undoDelete()`, `dismissToast()`, `handleAction(message)`, `framesChanged(ids)`. `cancelRename` and `submitRename` clear the rename state before the field unmounts, so a later `blur` is a no-op. `DesignPage` routes `frame:saved`, `frame:action` and `ui:error` to it (UUIDs never cross-match). `src/webview/canvasState.svelte.ts` gains `setFrameLabel(id, label)` (through `#updateFrame`): on a rename's `frame:saved` the field closes and the label shows at once, before the refresh echoes it.
- `src/webview/shortcuts.ts` (13g1's table): rows `frame-rename` (`{ kind: 'named', key: 'F2' }`, scope `frame-stop`, group Frames, label "Rename the frame") and `frame-delete` (`Backspace` and `Delete`, scope `frame-stop`, label "Delete the frame (Undo in the toast)"); `ChromeOnlyId` grows; `MatchContext` gains `hasEditPick`, and `applies` refuses `frame-delete` when it is true. `Stage.svelte` passes `hasEditPick: mode === 'edit' && hasPick` (13g1's existing props) and dispatches both rows in `handleLabelKeydown` (`preventDefault`); the label's `aria-keyshortcuts` adds them; the sheet lists them through `sheetGroups`.
- `Stage.svelte`:
  - A double-click on a label starts rename (an unmoved click commits no move: `frameGesture.ts`'s threshold).
  - While renaming, that label renders an `<input>` in place of its `<button>` (same box, counter-scaled by `--cd-stage-zoom`), `aria-label="Rename frame <label>"`, `maxlength` 320 (the schema cap), text selected, focused. Enter submits; Escape cancels (13g1 ladder rung 2, `preventDefault`) and focuses the label; blur submits (13l-D5) only when `document.hasFocus()` (`PagesMenu.svelte`'s `handleRenameBlur` precedent; a window blur keeps the field). An error shows under the field (`Message`, `aria-invalid`, `aria-describedby`) and keeps it open; while the request is in flight the field is `readonly`.
  - Each label carries `data-vscode-context` `{"webviewSection":"frameTitle","frameId":"<id>","pageId":"<pageId>","preventDefaultContextMenuItems":true}`.
- Delete: `FrameActions.deleteFrame(id)` posts `frame:delete` with the frame's posted `hash`, or with no `hash` when the frame was posted with `hash: ''`. The canvas changes only when the answering `canvas:updated` drops the frame (13g1 re-chooses the stop; focus goes to the new stop, else `focusViewport`).
- When an id leaves `canvas.frames` (a delete, the agent, a hand delete), `DesignPage` calls `frameActions.framesChanged(ids)` (an open rename field on it closes) and clears an Edit or Comment pick on that frame through the picker's existing `clearPick` step (its drafts end unsent, no revert). Pins, the open thread and held gestures already clean up on removal (`pinThread`, `stageGestures.releaseOnRemove`, `settleFrameGesture`); the add-comment popover on that frame closes with the pick.
- Toast: `DesignPage` renders a second `<Toast>` (13b's primitive and props, unchanged) in 13b's bottom-centre Stage-child wrapper, above 13b's chip; both may show. `message` = the toast text, `actionLabel` "Undo" (or "Restoring…"), `actionAriaLabel` `Undo delete of <label>`, `dismissLabel` "Dismiss". `onAction` → `undoDelete()`; `onDismiss` → `dismissToast()` then `focusViewport`. A keydown on the 13l toast's wrapper handles Escape (`dismissToast`, `preventDefault`, so 13g1's `escape` row does not also leave the mode) and pointer enter / leave and focus in / out pause and restart the timer. Tab order: after the frame stop and that frame's comment pins (13g1's order), Tab reaches the toast. On restore success the toast closes and, once a `canvas:updated` lists the restored id, `canvas.setStop(id)` and `focusStop(id)`; if it is not listed, `focusViewport`. The toast's `role="status"` region announces each message; no second live region is added.
- `frame:action`: dropped unless its `pageId` is this page's and the frame is on it; `rename` → `startRename(frameId)`, `delete` → `deleteFrame(frameId)`.
- Rule 08 catalog: `FrameActions`, `frameActions.ts`; `theme.test.ts` stays green (no `style=`, tokens only).
- **Done when:** `frameActions.test.ts` passes (in-flight no-ops, unchanged draft, toast states and timer rule, answer matching). `tests/browser/frameActions.spec.ts` (new) proves, keyboard only:
  - focus a frame stop, `F2`, type, Enter → `frame:rename` posted with the draft; after `frame:saved` the field is closed and the label shows the new name;
  - `F2`, type, Escape → nothing posted, the field is closed, focus is on the label;
  - a double-click opens the field; a `canvas:updated` without that frame closes it;
  - `Delete` → `frame:delete` with the frame's hash; after the harness answers (`frame:saved { deletionId }`, then a `canvas:updated` without the frame) the toast shows, Tab reaches Undo, Enter posts `frame:restore`; after `frame:saved` and a `canvas:updated` with the frame, focus is on its label;
  - Escape on the toast closes it and the mode stays;
  - `Backspace` on the stop in Edit with a pick posts nothing;
  - a `ui:error` answer shows under the field and in the toast;
  - a harness `frame:action` for this page starts each flow; one for another page does nothing.
  13g1's `keyboard.spec.ts` has expectations for both rows. `pnpm gallery` shows the field and the toast in both themes with contrast passing.

### Step 5. Docs, map and live check

- `skills/vibeboard/SKILL.md` re-read against the built tool; README feature lines (rename, delete, Undo); CHANGELOG; rules 05 (`frameDelete.ts`, `panelFrames.ts`, `frameTitleMenu.ts`, the `layout.ts` builders, `writeManifestActive` exported) and 08 catalogs.
- System map at `/complete`: Runtime map tools (`delete_artboard`), chrome → host (`frame:rename`, `frame:delete`, `frame:restore`), host → chrome (`frame:saved`, `frame:action`), commands (Rename Frame, Delete Frame), and a new section "Frame rename and delete (13l)"; then `pnpm architecture:render` and `pnpm architecture:reviewed` (local).
- F5 in Cursor: `F2` and `Delete` reach the label; both menu items run; Undo restores; an agent `delete_artboard` drops the frame from an open panel within a second; an inspector edit in flight on it answers the "no longer exists" copy.
- **Done when:** `pnpm verify` green, full `pnpm test:browser` green, the F5 list recorded in this spec.

## Files / areas

New: `src/disk/frameDelete.ts` (+test), `src/host/panelFrames.ts` (+test), `src/commands/frameTitleMenu.ts` (+test), `src/webview/frameActions.ts` (+test), `src/webview/frameActions.svelte.ts`, `tests/browser/frameActions.spec.ts`.

Changed (other lanes that touch the file in brackets; merge order in Notes):

- Disk: `src/disk/layout.ts` [13a, 13h, 13c]; `src/disk/artboardFs.ts` [13a: a comment]; `src/disk/canvasLayout.ts`.
- MCP: `src/mcp/toolNames.ts` [13a]; `src/mcp/artboardTools.ts` [13a, 13c]; `src/mcp/artboardTools.contract.test.ts` [13c]; `src/mcp/toolSchemas.contract.test.ts` [13a, 13c]; `src/mcp/agentSkill.test.ts` only if a count is pinned [13a, 13c]; `skills/vibeboard/SKILL.md` [13a, 13b, 13c].
- Host: `src/host/chromeMessageSchema.ts` [13h, 13p]; `src/host/chromeMessages.ts` (+test) [13h, 13p]; `src/host/panelRequestCopy.ts`; `src/host/panelOutbox.ts` [13h, 13p]; `src/panel/openArtboardPanel.ts` [13h, 13p, 13b]; `src/extension.ts` [13h, 13p, 13b]; `src/commands/commandIds.ts` [13a, 13h, 13p]; `package.json` [13a, 13h, 13p].
- Chrome: `src/webview/shortcuts.ts` [13g1, new there]; `src/webview/Stage.svelte` [13g1, 13b]; `src/webview/DesignPage.svelte` [13g1, 13h, 13p, 13b]; `src/webview/canvasState.svelte.ts` [13g1, 13h, 13b]; `src/webview/hostMessageGuard.ts` (+test) [13h, 13p]; `src/webview/hostMessages.ts` [13p]; `src/webview/ui/Toast.svelte` read only [13b, new there].
- Tests: `tests/browser/keyboard.spec.ts` [13g1, new there]; `tests/browser/gallery/states/*` (a rename and a toast state) [13g1, 13h, 13p, 13b]; `tests/browser/harness.ts` only if a helper is needed [13g1, 13a].
- Docs: `README.md`, `CHANGELOG.md`, `.claude/rules/05-single-job.md`, `.claude/rules/08-svelte-chrome.md`, `.claude/rules/02-mcp-webview.md` (if it lists tools), `blueprint/context/system-map.md`, `docs/architecture/*` (rendered) [every lane].

## Data / contracts

**Disk bundle** `.vibeboard/deleted/frame-<pageId>-<stamp>-<artboardId>/` (`stamp` = `compactIsoTime(now)`, e.g. `20261206T123456789Z`): `<artboardId>.html` (the moved bytes), `<artboardId>.meta.json` (when it existed), `frame.json`:

```json
{ "version": 1, "pageId": "page-1", "artboardId": "hero", "deletedAt": "2026-12-06T12:34:56.789Z",
  "frame": { "id": "hero", "label": "Hero v2", "x": 0, "y": 0, "width": 1280, "group": "Home" },
  "canvasIndex": 2, "wasActive": true, "activeAfterDelete": "pricing" }
```

`frame` is `null` and `canvasIndex` `-1` when the frame had no `canvas.json` entry; `activeAfterDelete` is the manifest's active id right after the delete. The name and the record must agree on page and id. Vibeboard never empties `deleted/`. Deleted pages keep `deleted/<pageId>-<stamp>/` (10d); the two name forms never collide.

**Lock.** Each op is one `withWorkspaceLock` hold (the lock is not reentrant: neither op calls a lock-taking op inside it). It serializes with `update_artboard`, `place_frame`, panel edits, undo / redo, comment writes and the export tail. `set_artboard` stays lock-free; the restore's `COPYFILE_EXCL` keeps a restore from overwriting it.

**Interleavings (none loses a byte).**
- The agent writes, then the user deletes from a stale view: the panel's `hash` no longer matches → `conflict`, nothing moved; copy "This frame changed since you last saw it. Nothing was deleted."
- The agent deletes a frame the user is editing: the next panel edit or undo on it hits `ARTBOARD_NOT_FOUND` under the lock (shipped copy; its history is forgotten then, not at the agent's delete); the bytes are in `deleted/`. The pick and an open rename field on it close when the frame leaves the snapshot.
- A panel rename racing a delete: `placeFrame`'s in-lock check answers "That frame no longer exists."; no canvas entry is written.
- The user deletes, then the agent recreates the same id before Undo: Undo answers "A frame with this id exists again. The deleted copy stays in .vibeboard/deleted/."; nothing moves.
- The page is deleted between the delete and Undo: "That page no longer exists."

**Comments** (13l-D2): untouched. A deleted frame's comments read `targetMissing: true` with the frame-missing hint (shipped `commentFlags`), list under the frame id in the comments panel (`frameLabel` falls back to the id), and are whole again after Undo. `ponytail:` an artboard later created with the same id inherits them (flagged against its own document). Upgrade path: move them into the bundle through a comments write that shares the delete's lock.

**MCP `delete_artboard`:** input strict `{ artboardId: string, pageId?: page id, rootPath?: string }`; result `{ artboardId, deletedTo, activeArtboardId, page: { id, title } | null }`; errors (all shipped codes) `INVALID_ARGS`, `INVALID_ARTBOARD_ID`, `ARTBOARD_NOT_FOUND`, `PAGE_NOT_FOUND`, `CORRUPT_CANVAS`, `UNSUPPORTED_CANVAS_VERSION`, `WORKSPACE_BUSY`, `DISK_ERROR`, `NO_WORKSPACE`, `INVALID_ROOT`.

**Chrome → host** (strict `zod/mini`; `requestId` and `pageId` as every page-bound request):
- `frame:rename { requestId, pageId, id: string, label: string (at most 320 UTF-16 units; the rule is parsePageTitle's) }`
- `frame:delete { requestId, pageId, id: string, hash?: sha256 hash }` (omitted only for a frame posted with `hash: ''`)
- `frame:restore { requestId, pageId, deletionId: string (DELETED_FRAME_NAME_PATTERN) }`

**Host → chrome** (both through `PanelAnswer`'s post path: only while ready, else dropped; never held or replayed): `frame:saved { requestId, deletionId?: string }`; `frame:action { pageId, frameId: string, action: 'rename' | 'delete' }` (from the context menu); plus the shipped `ui:error { requestId, message }`.

**Panel copy** (`frameRequestErrorMessage`, an allowlist; Agent copy never reaches the panel):
- rename `InvalidArgsError` (the title rule) → "A frame name needs 1 to 80 characters and no control characters."
- any other `InvalidArgsError`, `InvalidArtboardIdError`, or a parse failure → `MALFORMED_FRAME_REQUEST_MESSAGE` "Could not change the frame. Try again."
- `ConflictError` → "This frame changed since you last saw it. Nothing was deleted."
- `ArtboardNotFoundError` → "That frame no longer exists."
- `ArtboardExistsError` → "A frame with this id exists again. The deleted copy stays in .vibeboard/deleted/."
- `PageNotFoundError` → "That page no longer exists."
- `DiskError`, `LockTimeoutError`, `CorruptCanvasError`, `UnsupportedCanvasVersionError` → their own message
- anything else → "Could not change the frame. Check the Output panel: Vibeboard."

**Keys** (13g1 table, scope `frame-stop`, never in text entry or overlays): `F2` rename; `Backspace` / `Delete` delete unless Edit has a pick. Rename field: Enter submits, Escape cancels, blur submits while the window has focus. Toast: Escape dismisses.

## Testing

- Vitest: `frameDelete.test.ts`, `panelFrames.test.ts`, `frameTitleMenu.test.ts`, `frameActions.test.ts`, the `delete_artboard` contract tests, schema tests in `chromeMessages.test.ts` and `hostMessageGuard.test.ts`, 13g1's `shortcuts.test.ts` for the two rows. Mutation probes (one each): skip the hash compare → the conflict test fails; drop `COPYFILE_EXCL` → the restore-over-a-new-file test fails; drop the in-flight guard → the `frameActions` no-op test fails.
- Browser: `frameActions.spec.ts` plus the `keyboard.spec.ts` rows; `pnpm gallery` once.
- Live: Step 3's menu check and Step 5's F5 list. No agent-behaviour claim needs a live agent run (the skill line is covered by `agentSkill.test.ts`).

## Notes for the AI

- **Merge order:** 13g1 → 13a → 13c → 13b (13b's own order), then 13l; 13h and 13i are independent. 13l does not start building before 13g1, 13a and 13b are on `main` (it adds rows to 13g1's table, a tool to 13a's skill, and a second toast on 13b's `Toast`). If 13c is still unmerged when 13l is otherwise ready, ship `delete_artboard` on `runOnOpenPage` without `pageId`, drop the not-open-page contract case, record it here, and tell the 13c lane its "every artboard tool" sweep adds `pageId` to it. If 13b slips past 13l, 13l builds `ui/Toast.svelte` to 13b's exact props contract (`message`, `actionLabel?`, `actionAriaLabel?`, `onAction?`, `dismissLabel`, `onDismiss`; never focuses itself; stops `pointerdown` and `wheel`; one always-present `role="status"` region) and its own bottom-centre wrapper, and 13b reuses it.
- Rename reuses `placeFrame`: renaming an auto-placed frame pins it where it is (intended; the label has to be stored somewhere).
- `hash` is the frame's posted `hash` (`hashHtml` of the disk bytes), never the tagged copy; the host compares `hashHtml` of the bytes it reads under the lock, not the meta hash.
- `deleted/` is made by `makeLayoutDir` (symlink and file refusal), as `deletePage` does; never `recursive: true`.
- Never call `deleteArtboard` or `restoreArtboard` inside another lock hold, and never wrap them in the host.
- Escape ladder: the rename field owns rung 2; the toast's wrapper handles its own Escape (rung 1) while focus is inside it.

## Build notes (implementation, 2026-12-07)

Shipped code wins; deliberate deviations from the steps above:

- The empty stage stays visible while the last frame's Undo toast shows and until a restore's snapshot lands (`FrameActions.restoreSettling`); otherwise Stage's `hidden` would hide the toast and FirstRun would flash.
- Both toasts share one bottom `.toasts` column (Undo above 13b's chip); 13b's focus `$effect.pre` is scoped to `[data-cd-agent-toast]`.
- `runFrameTitleAction` takes injected `post` and `log` so it is tested without `vscode`.
- The in-flight guard is one `request !== undefined` check per entry point in the `FrameActions` class, not a pure rule; `frameActions.spec.ts` proves it (a second Delete posts nothing) and the probe targets that test (F-361).
- `framesChanged()` takes no `ids`; it reads `canvas.frames` (F-365).
- `isDeletedFrameName` is not shipped: restore matches `DELETED_FRAME_NAME_PATTERN` directly for its groups (F-364).
- The `delete_artboard` result omits `deletionId` (`deletedTo` names the folder).
- Restore keeps a meta left in `artboards/` when its hash matches the restored HTML (a failed post-commit meta move), and unlinks any other (F-373). A vanished bundle HTML answers "That frame can no longer be restored." (F-374).
- Blur on a draft the host just refused closes the field instead of resending it (F-375).
- A Svelte autofixer pass replaced delegating to `svelte-file-editor`.

**State 2026-12-07:** implemented and audited (Opus Breaker + Sonnet Literalist, F-361..F-376; a Sonnet delta re-check verified the fixes; F-370 open P3: diagram render at `/complete`). `pnpm verify` green; full `pnpm test:browser` green apart from load/sleep timeouts that passed alone; gallery adds `frame-rename`, `frame-rename-error`, `frame-undo-toast`. Probes (3/3 caught): skip the hash compare, drop `placeFrame`'s in-lock check, drop the delete in-flight guard. Not committed.

**F5 list (pending Bombic's batched F5, before `/complete`):**

1. Right-click a frame title: Rename Frame and Delete Frame show, no Cut / Copy / Paste (13l-D3; if no menu shows, keys and double-click only).
2. Each menu command reaches the panel with the right `frameId` and `pageId` (rename opens the field; delete shows the toast).
3. F2 and Delete / Backspace on a focused title work inside Cursor (not taken by the workbench).
4. Undo restores the frame at its place, label and active state.
5. An agent `delete_artboard` drops the frame from an open panel.
6. An inspector edit in flight on a frame deleted meanwhile answers "no longer exists".

## Open questions

Decisions for Bombic; the spec above is written to each recommendation. **Approved 2026-12-06: all as recommended.**

- **13l-D1** Rename writes the frame's `canvas.json` `label` only (what the panel, the handoff and `list_artboards` frames show; the skill already says a frame's visible name is its label); the artboard id and meta `title` stay. Recommend yes.
- **13l-D2** A deleted frame's comments stay in `comments.json`, flagged frame missing, and come back whole on Undo; a reused id inherits them (`ponytail:`). Alternative: move them into the bundle (a comments write sharing the delete's lock). Recommend stay.
- **13l-D3** "The title's menu" is the native webview context menu (right-click the title: Rename Frame, Delete Frame; `webview/context`, no new menu UI); if Cursor shows no menu (Step 3 check), keys and double-click only and the menu waits. Alternative: an in-panel ⋯ button on the title. Recommend native.
- **13l-D4** The Undo toast reuses 13b's `ui/Toast.svelte` unchanged, beside 13b's chip; 13l owns its timer (10 s, restarted after hover or focus leaves), Escape and "Restoring…". Recommend yes.
- **13l-D5** The rename field commits on blur (as the inspector fields and Figma do); the shipped page rename keeps cancel-on-blur. Recommend commit.
- **13l-D6** `delete_artboard` takes no base hash and agents get no restore tool: deleted bytes always stay in `deleted/`, and the agent names the folder to the user. Recommend yes.
- **13l-D7** Undo lives as long as the toast (one panel session, one page) and restores the frame's place, label, meta and active state; deleting a page's last frame is allowed and leaves an empty canvas. Recommend yes.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":39144,"specSha256":"73da3f6e16e2a86b73db24d91a4c626fec2a6452870a69bec1fa1ddae45f87d6","branch":"refs/heads/feature/frame-rename-and-delete","head":"8ad8cad34ff580e1362c481b3d0bb8482b58302d","baseRef":"refs/heads/main","baseCommit":"8ad8cad34ff580e1362c481b3d0bb8482b58302d","sourceTree":"26a10e9f24bae8997d4eb119192c14fca224717a","landing":"local-merge","absentOptional":[]} -->

## Findings

The P2/P3 `fixed` findings F-361 to F-369 and F-372 to F-376 stay in the live ledger until a later `/audit` closes them.

### 13l/F-370 [P3] closed - Architecture diagram HTML not re-rendered

**File:** docs/architecture/architecture.html
**Found:** 2026-12-07 by /audit (found by: literalist)
**Why it matters:** The Runtime map's node text changed; `stamp.json` records the review but the HTML is stale in text (node ids and edges unchanged, so the gate passes).
**Suggested fix:** `pnpm architecture:render` then `pnpm architecture:reviewed` at `/complete` (needs GitHub access and local Chrome), per Step 5.
**Resolution:** Closed 2026-12-07 at the rebase onto 8ad8cad: main's stamp taken, `diagram.json` Commands sublabel and its panel edge name the frame menu, `pnpm architecture:render`, diagram reviewed against both watched sections, `pnpm architecture:reviewed`.

### 13l/F-371 [P3] closed - Delete never focuses the new stop

**File:** src/webview/frameActions.svelte.ts (framesChanged)
**Found:** 2026-12-07 by /audit (found by: breaker)
**Why it matters:** Claimed a delete always lands on the viewport.
**Suggested fix:** Focus the stop when in view.
**Resolution:** Not a bug: `Stage.focusViewport` already focuses the stop when its label is in view, else the viewport; `frameActions.spec.ts` asserts the next label is focused after a delete.

## Try it now

Pending — batched F5 on main (Bombic). F5 opens `fixtures/dev-workspace`.

1. Right-click a frame title: Rename Frame and Delete Frame show, no Cut / Copy / Paste (13l-D3; if no menu shows, keys and double-click only).
2. Each menu command reaches the panel with the right `frameId` and `pageId` (rename opens the field; delete shows the toast).
3. F2 and Delete / Backspace on a focused title work inside Cursor (not taken by the workbench).
4. Undo restores the frame at its place, label and active state.
5. An agent `delete_artboard` drops the frame from an open panel.
6. An inspector edit in flight on a frame deleted meanwhile answers "no longer exists".
