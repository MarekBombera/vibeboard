# System map

> **Durable file.** The data flow of the **shipped** code on the default branch: processes,
> messages, and disk. It is for humans steering the project and for agents about to change it.
> `/complete` merges each finished work item's flows in, after checking them against the built
> code. `/feature` and `/fix` read it as the baseline and repair any drift they find.
> Planned flows never go here; they live in `current-feature-overview.md` until shipped.
> Open in Markdown preview to render the diagrams.

**Last verified against code:** 2026-12-18, design skills installed state: `sidebar:state` gains `installedSkills`, written by `refreshOnce` through `setSidebarInstalledSkills` from `installedDesignSkills` (read only: skill folders and Claude Code's plugin list); design skill install terminals join Connect's watched set. No new message, MCP, `.vibeboard/` disk or CSP change.

**Last verified against code:** 2026-12-17, 15g3 section reads by selector: MCP `read_artboard` takes `selector`; a selector read parses through the shared comment-flags parse cache (`cachedArtboardDocument`) and runs `selectMatches` (no new process, message or write).

**Last verified against code:** 2026-12-16, 15g1 embedded images: a sixteenth MCP tool `extract_images` (`registerExtractImagesTool`, registered after `get_guide` so it is last in `tools/list`) runs `extractImages` (`artboardEditFs.ts`): `planImageExtraction` over the frame HTML, each image written to `.vibeboard/assets/<16 hex>.<ext>` by `writeAsset` outside the lock (temp then rename, never over other bytes), then one `rewriteArtboard` against the hash read (a write in between is `conflict`, the HTML untouched). `set_artboard`, `update_artboard` and `edit_artboard` results carry `embeddedImages` when the write adds a `data:` image over `EMBEDDED_IMAGE_WARN_BYTES`; the panel's writes drop it. The export reads each frame's `assets/` references once (`readFrameAssets`, `readAssetBytes`) and copies them to `<folder>/<id>/assets/` in the leaf (part of the reuse check); `canvas.html`'s srcdoc copies inline the images among them as `data:` URLs within one 256 M-unit budget across frames (`inlineAssetReferences`; videos and images past the budget stay references, F-592). No message, panel, CSP, lock or disk-schema change.

**Last verified against code:** 2026-12-16, fix/paste-focus-gate-in-a-panel-moved-to-a-new-window: no flow change. A test pins `isArtboardPanelFocused` (active panel and focused window), and paste works in a panel moved to a new window (F5, macOS).

**Last verified against code:** 2026-12-16, fix/runtime-comment-names-the-paste-consent: comment only (F-597), no flow change.

**Last verified against code:** 2026-12-16, fix/ask-before-a-frame-reads-the-clipboard: the host's `clipboard:read` answer (`panelClipboard.ts`) adds a third gate after trust and focus, `createPasteConsent`. Until the workspace allows paste, it answers `null` at once and opens one native modal (`ports.confirmModal`) at a time. Allow Paste is stored in `workspaceState` (`vibeboard.pasteAllowed`), and Cancel holds until reload. No change to message shapes, the frame runtime, the chrome, MCP, disk, CSP or sandbox.

**Last verified against code:** 2026-12-16, 15d copy and paste in a frame: the frame runtime (`frame/frameClipboard.ts`, installed before comment picking) runs `execCommand('copy')` on a trusted Cmd/Ctrl+C with a selection (no message). A trusted, non-repeat Cmd/Ctrl+V in a field that takes text (`acceptsText`) sends port-only frame → chrome `cd:paste-request`; the bridge asks the host with chrome → host `clipboard:read {requestId}`, answered once by host → chrome `clipboard:text {requestId, text | null}` (`panelClipboard.ts`: `vscode.env.clipboard.readText` only in a trusted workspace while the panel is the focused editor, `null` past `MAX_PASTE_CHARS`), and posts chrome → frame `cd:paste-text {text}` on the same key port (empty on a failure or 5 s timeout); the frame inserts it with `execCommand('insertText')` for its oldest waiting paste, unless a native paste with text happened or focus moved. The runtime binds its key-port send before any design script. New Runtime map edge `Clip --> Panel`. No MCP, disk, CSP or sandbox change.

**Last verified against code:** 2026-12-16, 15b NO_WORKSPACE on a fresh connection: the MCP server reads `roots/list` with its own `zod/mini` schema (native absolute paths and `file://` URIs), Cursor's launch sets both workspace env keys empty, `runQueued` refuses a superseded lookup inside the disk queue, and every `NO_WORKSPACE` carries its cause plus one common ending (Workspace roots paragraph). Cursor's one server follows the window registered last (F-581); the agent skill guards writes.

**Last verified against code:** 2026-12-15, fix/a-forged-cd-pick-marks-its-frame-user-set: the chrome acts
only on the key port's `cd:pick`, released by its window twin (F-415); the F-448 / F-565 compare
(`isRuntimePick`) is gone; no new message type, host, disk, MCP or CSP change.

**Last verified against code:** 2026-12-15, fix/stale-frame-copy-error-and-zoom-keys: while a frame stamps a
new document, its old one posts nothing that counts (`disarmKeyPort`, F-500); no new message, host, disk,
MCP or CSP change.

**Last verified against code:** 2026-12-14, fix/forged-pick-flips-refusal-fields: `isRuntimePick` also
compares `isPage` and `edit.sharedNumber` (F-565); no message or flow change.

**Last verified against code:** 2026-12-14, fix/forged-pick-steers-edits: the frame runtime also posts each
`cd:pick` on its key port; the chrome records it (`isRuntimePick`, `hostBridge.svelte.ts`) and refuses a
delete or move whose pick differs (F-448); the `asset:read` row names the `MAX_FRAME_ASSETS` cap. No new
message type, host, disk, MCP or CSP change.

**Last verified against code:** 2026-12-14, fix/pick-polls-give-up-before-the-first-pick: browser test
helper and workflow docs only, no code or flow change.

**Last verified against code:** 2026-12-14, fix/middle-pan-tests-overshoot-under-load: browser tests only, no
code or flow change.

**Last verified against code:** 2026-12-14, 15f combining section frames (investigate only): a report, no
code or flow change.

**Last verified against code:** 2026-12-14, 15a reorder tooltips: chrome only (the two move buttons' delayed tooltip, dismissed by `PageKeys` on Escape). No message, MCP, disk, lock or CSP change.

**Last verified against code:** 2026-12-14, fix/undo-for-frame-moves-and-resizes: moves and resizes are undo steps in the host's per-frame history beside HTML edits (`editHistory.ts` `recordPlace`, axes forgotten one at a time); a placement step writes through `placeFrame` with a checked `base` and answers host → chrome `artboard:placed` (flags only); the Undo target follows a posted `frame:place`, which also closes that frame's delete toast. Disk format and MCP unchanged.

**Last verified against code:** 2026-12-11, fix/rich-text-edit: typing in place in Edit mode. Frame → chrome `cd:text-commit` (port-only), chrome → frame `cd:edit-text`, `cd:pick` `textState: 'inline'`, chrome → host `artboard:edit` `field: 'inline'` (`editInline`, `src/disk/artboardEditInline.ts`; rules in `src/disk/textRuns.ts`), host → chrome `artboard:edited` `removed`. The frame sets `contenteditable` only on the panel's copy; disk, export and MCP unchanged.

**Last verified against code:** 2026-12-11, assets symlink escape (fix): the webview serves no workspace folder again (`localResourceRoots` = `dist/webview`; chrome CSP drops `connect-src`; `canvas:updated` drops `assetsBase`). The chrome asks the host for each asset: `asset:read {requestId, name}` (claimed before the parse) is answered once by `asset:loaded {requestId, dataUrl | null}` on the answer path. `panelAssets.ts` reads one asset at a time (giving up on one after 30 s) through `readAsset` (`src/disk/assets.ts`), which refuses an odd name, a type outside `ASSET_MIME_TYPES`, a symlink at any level under `.vibeboard/` (lstat walk, `O_NOFOLLOW`, a `realpath` and dev/ino check), a control character in the name, a file over `MAX_ASSET_MB` and one that changes while it is read; a failure is `null` plus a `panel.asset` log (the name quoted by `quoteAssetName`). `stampArtboardHtml` asks for at most `MAX_FRAME_ASSETS` (256) distinct asset files per frame. The chrome's cache and `FRAME_CSP` are unchanged.

**Last verified against code:** 2026-12-11, images and videos in frames: the panel's `localResourceRoots` add the first folder's `.vibeboard/assets/` (none without a folder); `canvas:updated` carries `assetsBase` (that folder's webview URI ending in `/`, or `null`); the chrome fetches each static `assets/` reference once per panel (`assetUrls.ts`: `cache: 'no-store'`, 30 s timeout, at most `MAX_ASSET_MB`; Reload from disk clears the cache) and `stampArtboardHtml` (now async) rewrites it in the frame copy to a `data:` URL (a chrome-made `blob:` does not load in the opaque-origin frame). Chrome CSP adds `connect-src cspSource; img-src data: blob:; media-src data: blob:`; `FRAME_CSP` adds `img-src data: blob:; media-src data: blob:`, so the frame still requests nothing. Disk, export and every chrome → host message keep the written `assets/…` text.

**Last verified against code:** 2026-12-10, themed colour picker: chrome only. The inspector's colour fields open `ColorPicker` (a `popover`, drawn in the panel theme) instead of the native input; it previews through the shipped `cd:edit-apply` path (at most one per animation frame while dragging) and saves once per open through the shipped `artboard:edit` (Edit fields + save (9e) updated: the picker closing commits). Recent colours live in webview state (`recentColors`). No message, MCP, disk, lock or CSP change.

**Last verified against code:** 2026-12-10, 14e slimmer surface: MCP `list_artboards` returns one `frames` list plus `openPageId` and `pages` (`list_pages` removed; disk `listPages` stays for host and sidebar); `export_artboard` returns the last export (`reused: true`, nothing written) while its leaf holds byte for byte what `buildLeafFiles` would write now, else writes as before (`handoff_status` removed); `viewport` leaves tool args and results (disk meta keeps it). No message, panel, CSP, lock or disk-schema change.

**Last verified against code:** 2026-12-10, 14d2c guide sections and shorter descriptions: no cross-process or disk flow changed. MCP `get_guide` takes sections `edit` and `comments` (`### ` subsections of Workflows; `guideSection` ends a section at the next heading of its level or higher), the shipped skill ends with `End of guide.`, and `resolve_comment`'s result is only `id`, `status` and `page` (disk `resolveComment` unchanged).

**Last verified against code:** 2026-12-10, 14d2b comment fix resolves on edit: MCP `edit_artboard` takes optional `resolve: { commentId, note }`; `checkEditResolve` (`checkResolvable`, lock-free, sharing `assertResolvable` with `resolveComment`; another page named via `findCommentPage`; same frame) runs before `patchArtboard` and refuses with nothing written; after the write `resolveAfterEdit` calls `resolveComment` (its own lock hold, never nested) only when `changed`, and the result carries `resolved: true` or `resolveError` (`NOTHING_CHANGED` result-only), never an error. Copy for Agent prompts name it; `resolve_comment` unchanged. No message, panel, CSP or disk-schema change.

**Last verified against code:** 2026-12-10, 14d2a benchmark method: dev-only `src/bench/` changes (prompt variants, Claude warm-up, verdicts in code, `static` mode over the in-process server); no message, MCP, disk, lock, CSP or Runtime map change.

**Last verified against code:** 2026-12-10, 14b native reads: `set_artboard`, `update_artboard`, `edit_artboard`, `read_artboard` (every shape), `create_page` and `get_comment` carry `path`, the artboard file's absolute path, and `list_artboards` one `artboardsDir`, its folder (`artboardFilePath`, `artboardsDirPath`, added in the MCP op, never in the disk views the host shares); the agent reads and searches that file with its own tools, writes stay on the tools. `edit_artboard`'s `baseHash` is optional (MCP only; the panel's Edit mode keeps it required): without it `rewriteArtboard` hashes the bytes it read and `updateArtboard` re-checks that hash under the lock. The Runtime map's Tools node says `baseHash` optional; it still draws agent access as MCP calls only, since the agent's own file read is outside the extension.

**Last verified against code:** 2026-12-09, 14c frame copies: MCP `set_artboard` takes `from` (plus `fromPageId`, `edits`) instead of `html` and copies that artboard's HTML through `readCopySource` (`readExactArtboardHtml`, the read `rewriteArtboard` uses, then the `edit_artboard` edits) before the lock-free `createArtboard`; a copy never creates a project (`createIfFresh` predicate), and the source page is a second resolve outside any lock; same MCP → disk edges, no message, chrome, CSP or Runtime map change. Before that, 2026-12-09, 14a benchmark harness: dev-only `src/bench/` (a gated live Vitest file) seeds temp workspaces through the real handlers and drives agent CLIs against the shipped `dist/mcp.js`; no product message, MCP, disk, CSP or chrome change. Before that, 2026-12-09, 13o keyboard-only audit: Copy Frame Reference is also in the Command Palette while the panel is active (`commandPalette` `when`); with no menu context it reads `listPages().openPageId` and that page's `listArtboards`, copies the active frame only when `activeSetBy` is `user` and the frame is on the page, else shows the select-first info; both paths answer `Copied reference to frame "<label>".`; no message, MCP, disk, CSP or chrome change (the keyboard-only journeys found no gap). Before that, 2026-12-08, 13n2 drag to reorder: `artboard:edit` gains a fifth strict variant, the target move `{..., field: 'move', tagName, targetNumber, position: 'before' | 'after'}` (`editArtboardHtml` rotates the run of element siblings between the element and the target, the gaps stay in their slots; `moveElement` now serves 13n1's `direction` as its one-step case, `qualifiedSibling` is the one sibling rule; an unchanged order answers the same bytes with `movedTo`; refused `not-movable`, or `invalid-value` when the target is the element); new frame → chrome `cd:drop-indicator {rect | null, refused}` (window, geometry only: the drop line, or the refusal copy) and `cd:drop {sourceNumber, targetNumber, position}` (the frame's `dragMove.ts` on a trusted pointer drag's release, only over the key port; `isPortOnlyMessage` in `elementDelete.ts`, the bridge drops it from the window); the chrome's `handleDrop` sends the target move through the shipped queue and re-picks by `cd:pick-source {movedTo}`; new chrome → frame `cd:zoom {zoom}` (the stage zoom, trusted host messages only, clamped; the frame's `stageZoom.ts` `screenPoint` puts the drag threshold and the middle pan in screen px at any zoom) and `cd:drop-release` (a release the frame never saw, or another frame's Edit hover, ends its drag with no drop); no MCP, disk layout, CSP or host-to-chrome change. Before that, 2026-12-08, 13q design skills: new sidebar → host `sidebar:install-skill {skill}` runs the hidden `vibeboard.installDesignSkill` (`actionCommand` now returns a command and its args); the sidebar's Design skills card draws the shipped `DESIGN_SKILLS` list (not in `sidebar:state`); Install types the shipped command into a new terminal, never runs it; palette **Vibeboard: Design Skills**; `trustedFolder` moved to `hostFs.ts`; no MCP, disk, CSP or panel change. Before that, 2026-12-08, 13n1 move earlier / later: `artboard:edit` gains a strict move variant `{..., field: 'move', tagName, direction: 'earlier' | 'later'}` that `editArtboardHtml` applies as a swap of the element's source range with its adjacent element sibling's (`moveElement`; refused `not-movable` or `no-sibling`); `artboard:edited` carries optional `movedTo` on every successful move answer; `cd:key` gains `element-move-earlier` / `element-move-later` (Alt+↑ / Alt+↓, Edit only), port-only like `element-delete` (`PORT_ONLY_KEYS`); the chrome re-picks the moved element by `cd:pick-source {movedTo}` on the frame's next `cd:ready`; no MCP, disk layout or CSP change. Before that, 2026-12-08, 13m delete element: `artboard:edit` gains a strict delete variant `{..., field: 'delete', tagName}` that `editArtboardHtml` cuts as the element's source range (refused `not-removable` when the re-parse is not the same tree minus the element); `answerEditRequest` reads `comments.json` once before a delete and `artboard:edited` carries optional `lostComments` (`lostTargetCount`); new chrome → frame `cd:pick-source` (re-pick after an undone delete) (re-pick after an undone delete); `cd:ready` gains optional `url` and transfers the runtime's key `MessagePort`, taken only when `url` is the blob URL the chrome just loaded; `cd:key` gains `element-delete`, sent only for a trusted keydown over that port; no MCP, disk layout or CSP change. Before that, 2026-12-08, 13f2 frame targeting: `manifest.json` gains `activeSetBy` (`"user" | "agent"`, lenient; `effectiveActiveSetBy` reads a legacy active id as `"agent"`); `setActiveArtboard` now runs under the lock (re-checks the HTML, writes nothing when the id and setter are unchanged); new chrome → host `frame:activate` (a title click, `Enter` on a title, a new Edit or Comment pick; no answer) runs `activateFrameFromChrome` with `setBy: 'user'`, then `refreshPanel` only when the manifest changed; every other active-id write stores `"agent"`; `list_artboards` and `read_artboard` report `activeSetBy`; `update_artboard({ title })` renames a `canvas.json` label that still equals the old title (`defaultLabel`); the frame title menu's **Copy Frame Reference** (`copyFrameReference`) reads the label and page title and writes the clipboard; the toolbar names the active frame by its label; no new tool, error code or CSP change. Before that, 2026-12-07, 13f1 frame placement and layout rules: `set_artboard` takes `width`, `group`, `after` and, after the lock-free `createArtboard`, places the new frame through one locked `canvas.json` read-modify-write (`placeNewFrame`: `computePlacement` in `canvasLayout.ts`, the new id left out of the resolved list, `placeCanvasFrame`), returning `frame` or `placementError`; `place_frame` takes `after`, lists inside its lock (`scanArtboardTitles`) and returns `overlaps`; new chrome → host `frame:heights` (no answer, no refresh) writes the lock-free height hint `pages/<id>/frame-heights.json` (`saveFrameHeightsFromChrome`), which the watcher ignores and placement, `overlaps` and `list_artboards` (`height`) read; no new tool, error code or CSP change. Before that, 2026-12-07, 13g2 Go to and palette commands: a native **Vibeboard: Go to...** QuickPick (`runGoTo`, `src/commands/goTo.ts`) reads every page's row the sidebar's way (`readSidebarPages`, never resolves) and each page's frames (`readCanvasView`); a pick opens its page through `openPageFromSidebar` (now `true` only when the page opened and the panel open resolved) and a frame pick then posts the new host → chrome `panel:reveal-frame`, held by the outbox until ready and sent once after the view; the chrome's `G` (and Cmd/Ctrl+Shift+O forwarded from an Edit or Comment frame) posts the new chrome → host `panel:go-to`, which runs the same `runGoTo`; seven palette commands (`PANEL_COMMANDS`) post the new host → chrome `panel:command` on the answer path (only while ready); the outbox's `markHidden` sets the chrome not ready while the panel is hidden, so a hidden webview's lost posts are re-sent on its next `artboard:ready`; `vibeboard.openPage` is in the palette (no page id: the pages-only list); a `contributes.keybindings` entry for `vibeboard.goTo`; no disk write, MCP or CSP change. Before that, 2026-12-07, 13k side panels: chrome-only; webview state gains `panelWidths` (`savePanelWidths` / `parseSavedPanelWidths`, fitted by `fitPanels` so the stage keeps 320 px); no message, disk, MCP or CSP change. Before that, 2026-12-07, 13e patch edits: a seventeenth MCP tool `edit_artboard` (`artboardTools.ts` → `patchArtboard`) applies exact find-and-replace edits in order, all or nothing (`applyFindReplaceEdits`, `patchEdits.ts`); it and the panel's `editArtboard` share one compare-and-write (`rewriteArtboard`, `artboardEditFs.ts`): id, `baseHash` format, read, exact-case name, hash compare (`conflict`), the rewrite (`FIND_NOT_FOUND` / `FIND_AMBIGUOUS`, or the panel's size cap), same bytes → no write, else one `updateArtboard({ baseHash })` under the lock; no posted-HTML cap on `edit_artboard`; copied comment prompts open with the Vibeboard line and name `edit_artboard`; no message, chrome, watcher or CSP change. Before that, 2026-12-07, 13d paged reads: no flow changed; `read_artboard` takes `offset` and `limit` and returns one slice with the whole document's `size` and `hash` (`pageArtboardRead`, `readSlice.ts`, after the shipped whole-file `readArtboard`); without `limit` a document over `MAX_READ_UNITS` (22,528 UTF-16 units) returns no `html`, only `tooLarge` and `next`; `list_artboards` entries carry `size` and `hash`; no message, disk write, lock or CSP change. Before that, 2026-12-07, fix flaky-browser-tests: a new frame document starts in the chrome's mode (`stampArtboardHtml` stamps `data-cd-mode` on the runtime script, read before any design script; F-383) and `blockWhilePicking` lets untrusted events through (F-385); the `cd:ready` → `cd:mode` answer is unchanged; no message, disk, MCP or CSP change. Before that, 2026-12-07, 13l frame rename and delete: a sixteenth MCP tool `delete_artboard` and the panel's `frame:rename`, `frame:delete`, `frame:restore` (answered by `frame:saved` or `ui:error`, `panelFrames.ts`) run `placeFrame({ label })`, `deleteArtboard` and `restoreArtboard` (`frameDelete.ts`) under the lock; a delete moves the HTML and meta to `.vibeboard/deleted/frame-<pageId>-<stamp>-<id>/` with `frame.json` and drops its `canvas.json` entry; the title menu's Rename Frame and Delete Frame commands post host → chrome `frame:action`; no CSP change. Before that, 2026-12-07, fix starter-frame-and-codex-routing: no flow changed; `placeFrame` (MCP `place_frame` and the panel drag) also pins every never-placed frame in `canvas.json` and writes a first-placed frame last; the skill's first line (MCP `instructions`) is a routing line; no message, MCP tool set or CSP change. Before that, 2026-12-07, 13b no focus stealing: the watcher's `.ensure-panel` opens a panel only when none exists (`stepWatch` `clearMarker`), never reveals one; the chrome marks Agent work (frame dots, a stage chip with Show, page dots; webview state `agentWork`, `seenPages`); the Pages view gets a badge while the panel is not visible (`readSidebarPages` through `listPages`, the panel's `onViewState` refreshes it); no message, disk, MCP or CSP change. Before that, 2026-12-07, 13p first run and tutorial: `ui:status` gains `agentStatus` (`panelAgentStatus` over the sidebar status store, posted by `publishStatus` only when it changed, kept across panel close); new chrome → host `start:action` (the empty state's Connect an agent, Copy prompt, Take the tour) runs one command from `START_ACTION_COMMANDS`; an eighth sidebar message `sidebar:get-started` runs `vibeboard.getStarted` (`workbench.action.openWalkthrough`, else the README Quick start); new commands `vibeboard.getStarted`, `vibeboard.copyStarterPrompt`; a native `contributes.walkthroughs` entry; no disk, MCP or CSP change. Before that, 2026-12-06, 13c page id on tools: the artboard tools and `list_comments` take an optional `pageId` (`runOnPage` resolves it through `resolveRequestedPage`; a write to a page that is not open writes no `.ensure-panel` and never changes `openPageId`); `get_comment` / `resolve_comment` act on the page holding the comment; `create_page` takes `open`. Before that, 2026-12-06, 13a agents always use Vibeboard: a fifteenth MCP tool `get_guide` (read-only, no roots, queue or disk: returns the instructions `initialize` sent, whole or one `##` section); the resolver writes `.vibeboard/README.md` (`wx`, never overwritten, a failure only logged); a seventh sidebar message `sidebar:copy-rule` runs the palette-hidden `vibeboard.copyAgentRule`; `sidebar:state` gains `agentRule` from Agent connect's read of `AGENTS.md` and `CLAUDE.md` at the first trusted folder's root (never written; refreshed on save too); a one-time restart hint after a Connect this window started. Before that, 2026-12-06, 13h stale artboard recovery: `comment:create` carries the pick's `hash` and `addComment` refuses `PICK_OUTDATED` on a generation or hash mismatch; the chrome flags an outdated comment draft at once; a `PICK_OUTDATED` answer is `ui:error` with `action: 'reload'` followed by a reload refresh; the **Vibeboard: Reload from Disk** command and the new chrome → host `panel:reload` run the same refresh, whose `canvas:updated` carries `reload: true` and reloads every frame. Before that, 2026-12-06, 13g1 keyboard model in the panel: `cd:key` carries a key-table row id (`FRAME_FORWARD_IDS`, `frame/forwardKeys.ts`) accepted only from the frame holding focus; new chrome → frame `cd:pick-first` (Enter on a frame stop in Edit or Comment); Cmd/Ctrl+Z from the stage steps in Interact and Comment only when the history can step; no host, disk or MCP change. Before that, 2026-12-06, 13i inspector copy and paste: no flow changed (`ui/Field.svelte` only; no message, disk or MCP change). Before that, 2026-12-06, fix open-in-new-window-sidebar-button: a sixth sidebar message `sidebar:open-window` (sidebar → host) runs the new `vibeboard.openInNewWindow`, which is Open Artboard (`handleOpenArtboard` with `newWindow`) followed by the built-in `workbench.action.moveEditorToNewWindow`, one move at a time; no disk, MCP or CSP change. Before that, 2026-12-06, 12f sidebar design: the `vibeboard.home` view is a webview view (`registerSidebarHome`, `sidebarHomeView.ts`, its own bundle `dist/sidebar/` under a strict CSP) fed by one host status store (`setSidebarMcpStatus`, `setSidebarAgents`, `sidebarState`) instead of the `setContext` keys and the 28 welcome entries; five new sidebar messages (`sidebar:state` host → sidebar; `sidebar:ready`, `sidebar:open`, `sidebar:connect`, `sidebar:copy-setup` sidebar → host), each action one existing command; the Pages view stays a native tree. Before that, 2026-12-05, 12e more agents: Agent connect covers seven agent CLIs from one table (`AGENT_SPECS`: Claude Code, Codex, Gemini CLI, Copilot CLI, Qwen Code, OpenCode, Grok Build CLI), reads each user config read only through one `readEntry` (`agentEntries.ts`), sets one entry and one CLI context key per agent, and registers one Connect command per agent; no message, disk or MCP change. Before that, 2026-12-02, 12d one-click agent connect: a host Agent connect node copies the server into `~/.vibeboard/server/` on activate, reads the Claude Code and Codex configs read only, sets four sidebar context keys, and types the `mcp add` command into a terminal without running it; the MCP server gains a working-folder rung after env roots (never home or a filesystem root). Before that, 12c Open VSX publishing: no flow changed (a `package.json` publish script and docs only). Before that, 12b Sidebar: a Vibeboard activity-bar container with two native views (`sidebarView.ts`): a page list read from `project.json` (`readSidebarPages`, never resolves or writes), refreshed by the watcher, whose row switches the open page (`openPage`) and opens the panel; a connection line from the `vibeboard.mcpStatus` context key set from the registration result; no webview, no message change. Before that, 12a MCP prompts: the MCP server also answers `prompts/list` and `prompts/get` with two static prompts (`design`, `handoff`; `prompts.ts`), no disk, roots or queue; no other flow changed. Before that, fix docs-staleness-pass: no flow changed (docs, the Agent skill and two Agent-visible error strings only). Before that, 11h architecture diagram: no flow changed in code; the Runtime map was corrected where it was behind it (the 10d `page:*` messages, `panelEdit` / `panelPages`, the `.ensure-panel` open and delete, lock coverage, skill timing, a User node), and tests now pin its message, tool and identifier names to the code. Before that, fix frames-flash-as-provisional-white-boxes-on-page-open: `cd:frame-height` carries `{height, width}`; the chrome keeps measured frame heights per page in webview state (hash- and width-gated seeds) and conceals each iframe frame and its pins until its first report. Before that, 11g4 disk schemas (`feature/disk-schemas`): no cross-process flow changed; `canvas.json` parses through one `zod/mini` schema with the canvas types inferred, `Comment` inferred from the `comments.json` schema, and corrupt manifest / meta reads log one stderr line before they read as missing. Before that, 11g3 frame → chrome + guards: frame → chrome parses through one strict `zod/mini` schema (`frameMessageSchema`, chrome-only) with the frame → chrome types inferred; classic `zod` banned by lint; the frame runtime stays zod-free. Before that, 11g2 chrome ↔ host messages: both directions parse through one strict `zod/mini` schema (`chromeMessageSchema` on the host, `hostMessageSchema` in the chrome) with the message types inferred; unknown keys and a bad list entry reject the whole message; `comments:updated` entries fully checked; `artboard:error` requires `message`. Wire names and fields unchanged.

**Last verified against code:** 2026-12-08, 13j middle-mouse pan, frame titles, one vocabulary: a new frame → chrome `cd:pan` `{deltaX, deltaY}` (screen px, drag-pan sign) from `frame/middlePan.ts`, installed before comment picking, which owns every trusted middle-button event in the frame (stopped at window capture; `mousedown`, `mouseup`, `auxclick` and `pointerup` also default-prevented) and posts the deltas of a middle drag, the release point included; the chrome passes them to `handleDragPan` from any registered frame in every mode; `StageGestures.startDrag` also starts the drag pan on a middle press from anything whose `pointerdown` reaches the viewport and prevents that press's `mousedown`, `mouseup`, `auxclick` defaults; the exported `canvas.html` viewer scrolls on `cd:pan`; a middle release Chromium delivers to the chrome (or the viewer) instead of the panning frame goes back to that frame as the new chrome → frame `cd:pan-release` `{screenX, screenY}` (F-429, F-430); the panel tab title is `Vibeboard · <page title>` (`panelTitle`, set on every snapshot post); the commands are titled **Vibeboard: Open** and **Vibeboard: Open in New Window** (ids unchanged); disk errors shown to a person read panel copy by code (`toPanelErrorMessage`, `panelRequestCopy.ts`); a frame written without a title is `Frame`; no host message, disk format, MCP or CSP change. Before that, 2026-12-08, 13f2 frame targeting: `manifest.json` gains `activeSetBy` (`"user" | "agent"`, lenient; `effectiveActiveSetBy` reads a legacy active id as `"agent"`); `setActiveArtboard` now runs under the lock (re-checks the HTML, writes nothing when the id and setter are unchanged); new chrome → host `frame:activate` (a title click, `Enter` on a title, a new Edit or Comment pick; no answer) runs `activateFrameFromChrome` with `setBy: 'user'`, then `refreshPanel` only when the manifest changed; every other active-id write stores `"agent"`; `list_artboards` and `read_artboard` report `activeSetBy`; `update_artboard({ title })` renames a `canvas.json` label that still equals the old title (`defaultLabel`); the frame title menu's **Copy Frame Reference** (`copyFrameReference`) reads the label and page title and writes the clipboard; the toolbar names the active frame by its label; no new tool, error code or CSP change. Before that, 2026-12-07, 13f1 frame placement and layout rules: `set_artboard` takes `width`, `group`, `after` and, after the lock-free `createArtboard`, places the new frame through one locked `canvas.json` read-modify-write (`placeNewFrame`: `computePlacement` in `canvasLayout.ts`, the new id left out of the resolved list, `placeCanvasFrame`), returning `frame` or `placementError`; `place_frame` takes `after`, lists inside its lock (`scanArtboardTitles`) and returns `overlaps`; new chrome → host `frame:heights` (no answer, no refresh) writes the lock-free height hint `pages/<id>/frame-heights.json` (`saveFrameHeightsFromChrome`), which the watcher ignores and placement, `overlaps` and `list_artboards` (`height`) read; no new tool, error code or CSP change. Before that, 2026-12-07, 13g2 Go to and palette commands: a native **Vibeboard: Go to...** QuickPick (`runGoTo`, `src/commands/goTo.ts`) reads every page's row the sidebar's way (`readSidebarPages`, never resolves) and each page's frames (`readCanvasView`); a pick opens its page through `openPageFromSidebar` (now `true` only when the page opened and the panel open resolved) and a frame pick then posts the new host → chrome `panel:reveal-frame`, held by the outbox until ready and sent once after the view; the chrome's `G` (and Cmd/Ctrl+Shift+O forwarded from an Edit or Comment frame) posts the new chrome → host `panel:go-to`, which runs the same `runGoTo`; seven palette commands (`PANEL_COMMANDS`) post the new host → chrome `panel:command` on the answer path (only while ready); the outbox's `markHidden` sets the chrome not ready while the panel is hidden, so a hidden webview's lost posts are re-sent on its next `artboard:ready`; `vibeboard.openPage` is in the palette (no page id: the pages-only list); a `contributes.keybindings` entry for `vibeboard.goTo`; no disk write, MCP or CSP change. Before that, 2026-12-07, 13k side panels: chrome-only; webview state gains `panelWidths` (`savePanelWidths` / `parseSavedPanelWidths`, fitted by `fitPanels` so the stage keeps 320 px); no message, disk, MCP or CSP change. Before that, 2026-12-07, 13e patch edits: a seventeenth MCP tool `edit_artboard` (`artboardTools.ts` → `patchArtboard`) applies exact find-and-replace edits in order, all or nothing (`applyFindReplaceEdits`, `patchEdits.ts`); it and the panel's `editArtboard` share one compare-and-write (`rewriteArtboard`, `artboardEditFs.ts`): id, `baseHash` format, read, exact-case name, hash compare (`conflict`), the rewrite (`FIND_NOT_FOUND` / `FIND_AMBIGUOUS`, or the panel's size cap), same bytes → no write, else one `updateArtboard({ baseHash })` under the lock; no posted-HTML cap on `edit_artboard`; copied comment prompts open with the Vibeboard line and name `edit_artboard`; no message, chrome, watcher or CSP change. Before that, 2026-12-07, 13d paged reads: no flow changed; `read_artboard` takes `offset` and `limit` and returns one slice with the whole document's `size` and `hash` (`pageArtboardRead`, `readSlice.ts`, after the shipped whole-file `readArtboard`); without `limit` a document over `MAX_READ_UNITS` (22,528 UTF-16 units) returns no `html`, only `tooLarge` and `next`; `list_artboards` entries carry `size` and `hash`; no message, disk write, lock or CSP change. Before that, 2026-12-07, fix flaky-browser-tests: a new frame document starts in the chrome's mode (`stampArtboardHtml` stamps `data-cd-mode` on the runtime script, read before any design script; F-383) and `blockWhilePicking` lets untrusted events through (F-385); the `cd:ready` → `cd:mode` answer is unchanged; no message, disk, MCP or CSP change. Before that, 2026-12-07, 13l frame rename and delete: a sixteenth MCP tool `delete_artboard` and the panel's `frame:rename`, `frame:delete`, `frame:restore` (answered by `frame:saved` or `ui:error`, `panelFrames.ts`) run `placeFrame({ label })`, `deleteArtboard` and `restoreArtboard` (`frameDelete.ts`) under the lock; a delete moves the HTML and meta to `.vibeboard/deleted/frame-<pageId>-<stamp>-<id>/` with `frame.json` and drops its `canvas.json` entry; the title menu's Rename Frame and Delete Frame commands post host → chrome `frame:action`; no CSP change. Before that, 2026-12-07, fix starter-frame-and-codex-routing: no flow changed; `placeFrame` (MCP `place_frame` and the panel drag) also pins every never-placed frame in `canvas.json` and writes a first-placed frame last; the skill's first line (MCP `instructions`) is a routing line; no message, MCP tool set or CSP change. Before that, 2026-12-07, 13b no focus stealing: the watcher's `.ensure-panel` opens a panel only when none exists (`stepWatch` `clearMarker`), never reveals one; the chrome marks Agent work (frame dots, a stage chip with Show, page dots; webview state `agentWork`, `seenPages`); the Pages view gets a badge while the panel is not visible (`readSidebarPages` through `listPages`, the panel's `onViewState` refreshes it); no message, disk, MCP or CSP change. Before that, 2026-12-07, 13p first run and tutorial: `ui:status` gains `agentStatus` (`panelAgentStatus` over the sidebar status store, posted by `publishStatus` only when it changed, kept across panel close); new chrome → host `start:action` (the empty state's Connect an agent, Copy prompt, Take the tour) runs one command from `START_ACTION_COMMANDS`; an eighth sidebar message `sidebar:get-started` runs `vibeboard.getStarted` (`workbench.action.openWalkthrough`, else the README Quick start); new commands `vibeboard.getStarted`, `vibeboard.copyStarterPrompt`; a native `contributes.walkthroughs` entry; no disk, MCP or CSP change. Before that, 2026-12-06, 13c page id on tools: the artboard tools and `list_comments` take an optional `pageId` (`runOnPage` resolves it through `resolveRequestedPage`; a write to a page that is not open writes no `.ensure-panel` and never changes `openPageId`); `get_comment` / `resolve_comment` act on the page holding the comment; `create_page` takes `open`. Before that, 2026-12-06, 13a agents always use Vibeboard: a fifteenth MCP tool `get_guide` (read-only, no roots, queue or disk: returns the instructions `initialize` sent, whole or one `##` section); the resolver writes `.vibeboard/README.md` (`wx`, never overwritten, a failure only logged); a seventh sidebar message `sidebar:copy-rule` runs the palette-hidden `vibeboard.copyAgentRule`; `sidebar:state` gains `agentRule` from Agent connect's read of `AGENTS.md` and `CLAUDE.md` at the first trusted folder's root (never written; refreshed on save too); a one-time restart hint after a Connect this window started. Before that, 2026-12-06, 13h stale artboard recovery: `comment:create` carries the pick's `hash` and `addComment` refuses `PICK_OUTDATED` on a generation or hash mismatch; the chrome flags an outdated comment draft at once; a `PICK_OUTDATED` answer is `ui:error` with `action: 'reload'` followed by a reload refresh; the **Vibeboard: Reload from Disk** command and the new chrome → host `panel:reload` run the same refresh, whose `canvas:updated` carries `reload: true` and reloads every frame. Before that, 2026-12-06, 13g1 keyboard model in the panel: `cd:key` carries a key-table row id (`FRAME_FORWARD_IDS`, `frame/forwardKeys.ts`) accepted only from the frame holding focus; new chrome → frame `cd:pick-first` (Enter on a frame stop in Edit or Comment); Cmd/Ctrl+Z from the stage steps in Interact and Comment only when the history can step; no host, disk or MCP change. Before that, 2026-12-06, 13i inspector copy and paste: no flow changed (`ui/Field.svelte` only; no message, disk or MCP change). Before that, 2026-12-06, fix open-in-new-window-sidebar-button: a sixth sidebar message `sidebar:open-window` (sidebar → host) runs the new `vibeboard.openInNewWindow`, which is Open Artboard (`handleOpenArtboard` with `newWindow`) followed by the built-in `workbench.action.moveEditorToNewWindow`, one move at a time; no disk, MCP or CSP change. Before that, 2026-12-06, 12f sidebar design: the `vibeboard.home` view is a webview view (`registerSidebarHome`, `sidebarHomeView.ts`, its own bundle `dist/sidebar/` under a strict CSP) fed by one host status store (`setSidebarMcpStatus`, `setSidebarAgents`, `sidebarState`) instead of the `setContext` keys and the 28 welcome entries; five new sidebar messages (`sidebar:state` host → sidebar; `sidebar:ready`, `sidebar:open`, `sidebar:connect`, `sidebar:copy-setup` sidebar → host), each action one existing command; the Pages view stays a native tree. Before that, 2026-12-05, 12e more agents: Agent connect covers seven agent CLIs from one table (`AGENT_SPECS`: Claude Code, Codex, Gemini CLI, Copilot CLI, Qwen Code, OpenCode, Grok Build CLI), reads each user config read only through one `readEntry` (`agentEntries.ts`), sets one entry and one CLI context key per agent, and registers one Connect command per agent; no message, disk or MCP change. Before that, 2026-12-02, 12d one-click agent connect: a host Agent connect node copies the server into `~/.vibeboard/server/` on activate, reads the Claude Code and Codex configs read only, sets four sidebar context keys, and types the `mcp add` command into a terminal without running it; the MCP server gains a working-folder rung after env roots (never home or a filesystem root). Before that, 12c Open VSX publishing: no flow changed (a `package.json` publish script and docs only). Before that, 12b Sidebar: a Vibeboard activity-bar container with two native views (`sidebarView.ts`): a page list read from `project.json` (`readSidebarPages`, never resolves or writes), refreshed by the watcher, whose row switches the open page (`openPage`) and opens the panel; a connection line from the `vibeboard.mcpStatus` context key set from the registration result; no webview, no message change. Before that, 12a MCP prompts: the MCP server also answers `prompts/list` and `prompts/get` with two static prompts (`design`, `handoff`; `prompts.ts`), no disk, roots or queue; no other flow changed. Before that, fix docs-staleness-pass: no flow changed (docs, the Agent skill and two Agent-visible error strings only). Before that, 11h architecture diagram: no flow changed in code; the Runtime map was corrected where it was behind it (the 10d `page:*` messages, `panelEdit` / `panelPages`, the `.ensure-panel` open and delete, lock coverage, skill timing, a User node), and tests now pin its message, tool and identifier names to the code. Before that, fix frames-flash-as-provisional-white-boxes-on-page-open: `cd:frame-height` carries `{height, width}`; the chrome keeps measured frame heights per page in webview state (hash- and width-gated seeds) and conceals each iframe frame and its pins until its first report. Before that, 11g4 disk schemas (`feature/disk-schemas`): no cross-process flow changed; `canvas.json` parses through one `zod/mini` schema with the canvas types inferred, `Comment` inferred from the `comments.json` schema, and corrupt manifest / meta reads log one stderr line before they read as missing. Before that, 11g3 frame → chrome + guards: frame → chrome parses through one strict `zod/mini` schema (`frameMessageSchema`, chrome-only) with the frame → chrome types inferred; classic `zod` banned by lint; the frame runtime stays zod-free. Before that, 11g2 chrome ↔ host messages: both directions parse through one strict `zod/mini` schema (`chromeMessageSchema` on the host, `hostMessageSchema` in the chrome) with the message types inferred; unknown keys and a bad list entry reject the whole message; `comments:updated` entries fully checked; `artboard:error` requires `message`. Wire names and fields unchanged.

## Chart checklist

Every chart here and in `current-feature-overview.md` must pass all of these before it is written.
A chart that only looks plausible is wrong.

1. **Trace, don't recall.** Follow each user or Agent action end to end through the source of
   truth: the code for this map, the spec's Data / contracts for a planned overview. Note where the
   event is actually handled (which process or document has it, given focus and event routing),
   what state changes, and what the user sees.
2. **One arrow = one real message or call.** Use the exact wire name (`canvas:updated`, `cd:pick`)
   or function, the real sender and receiver, and the payload fields with their nullability as the
   contract states them.
3. **Complete in both directions.**
   - Every message the contract defines appears at least once.
   - No arrow exists without a contract line or code behind it.
   - Every participant that sends or receives one is shown.
4. **Include the non-happy paths the contract defines:**
   - startup and reload handshakes;
   - mode or state toggles;
   - messages that are dropped (guards, wrong source, wrong mode);
   - failure replies;
   - the two-instance case (two frames, Agent plus user) when the contract has a rule for it.
5. **Planned vs shipped.** An overview chart is labelled with the feature it plans. This map holds
   only shipped flows.
6. **Re-check after every rewrite.** Any spec revision (`/feature-review-fix`, a user-requested
   change) re-runs this list on the overview chart. The text around a chart must agree with it.
7. **Valid mermaid.** A `;` in sequence message, note or `alt` text ends the statement: use `,` or
   `.`. Quote a flowchart label that holds `(`, `)` or `|`: `-->|"…"|`. Parse a changed chart
   (`mermaid.parse`) before writing it; preview shows an error box instead of the diagram.

## Runtime map

```mermaid
flowchart LR
  User["User: looks at the panel, talks to the agent in chat"]
  Agent["Agent: Cursor Agent, Copilot, Claude Code, Codex, ..."]
  subgraph MCP["MCP process (dist/mcp.js, stdio; dist/mcp.cjs in the home copy)"]
    Tools["tools: set_artboard, update_artboard, edit_artboard (13e: exact find/replace; 14b: baseHash optional; 14d2b: resolve), read_artboard (15g3: selector),<br/>list_artboards, set_active_artboard, place_frame,<br/>delete_artboard (13l: files to deleted/),<br/>export_artboard (14e: reuses a fresh export),<br/>list_comments, get_comment, resolve_comment,<br/>create_page, open_page (10c)<br/>get_guide (13a: the instructions, whole or one section; no roots, queue or disk)<br/>extract_images (15g1: data: images to assets/, last in tools/list)<br/>prompts: design, handoff (12a, static, no disk)<br/>serialized by enqueueDiskOp"]
  end
  subgraph Host["Extension host (dist/extension.js)"]
    Watcher["watcher .vibeboard/**<br/>200ms debounce, skips .lock / *.tmp"]
    Panel["openArtboardPanel + panelComments, panelEdit, panelPages, panelFrames (13l), panelAssets<br/>postMessage, parseChromeMessage"]
    Cmds["commands: Open, Open in New Window,<br/>Export Handoff, Reveal Folder,<br/>Reload from Disk (13h),<br/>Rename Frame, Delete Frame (13l), Copy Frame Reference (13f2):<br/>the frame title's webview/context menu<br/>(Copy Frame Reference also in the palette on the panel, 13o),<br/>Go to, Open Page (13g2: QuickPick over pages and frames),<br/>panel commands (13g2: Fit All, modes, comments, shortcuts; palette only on the panel)"]
    Skill["syncAgentSkill on activate, trust grant, folder change<br/>(Cursor only, when registration reports MCP available)"]
    Register["registerVibeboardMcp on activate, trust grant, folder change:<br/>vscode.cursor.mcp.registerServer in Cursor,<br/>else lm.registerMcpServerDefinitionProvider (VS Code), never both"]
    Migrate["migrateLegacyDesignFolders on activate, trust grant,<br/>folder change (trusted, TODO 1.0: remove)"]
    Sidebar["Sidebar (12b, 12f) on activate:<br/>registerSidebarHome: vibeboard.home webview view (dist/sidebar, sidebar CSP),<br/>sidebar:ready, sidebar:open, sidebar:open-window, sidebar:connect, sidebar:copy-setup, sidebar:copy-rule, sidebar:get-started in (parseSidebarAction),<br/>sidebar:state out (sidebarState over the status store);<br/>registerSidebar: vibeboard.pages native tree (readSidebarPages rows, onDidChangeTreeData),<br/>Pages view badge (while the panel is not visible) and 'updated' rows (13b),<br/>a row runs the hidden vibeboard.openPage: openPageFromSidebar"]
    Connect["Agent connect (12d, 12e): installStableServer on activate, trust grant, folder change;<br/>refreshAgentConnect on sync end, home view resolved or shown, window focus, connect or skill install terminal end or close;<br/>AGENT_SPECS: Claude Code, Codex, Gemini CLI, Copilot CLI, Qwen Code, OpenCode, Grok Build CLI;<br/>vibeboard.connectClaudeCode, vibeboard.connectCodex, vibeboard.connectGemini, vibeboard.connectCopilot,<br/>vibeboard.connectQwen, vibeboard.connectOpenCode, vibeboard.connectGrok, vibeboard.copyAgentSetup;<br/>13a: reads AGENTS.md, CLAUDE.md at the first trusted folder's root (read only, also on onDidSaveTextDocument),<br/>vibeboard.copyAgentRule (palette-hidden), a one-time restart hint after a Connect this window started"]
  end
  subgraph Webview["Webview (chrome CSP, nonce)"]
    Chrome["Svelte chrome<br/>hostBridge.svelte.ts"]
    Frames["one sandboxed blob iframe per artboard<br/>head: charset, FRAME_CSP, runtime (frame/runtime.ts)<br/>body: disk HTML + data-cd-src numbers (9a), assets/ refs as data: copies"]
  end
  Disk[(".vibeboard/<br/>project.json (openPageId, pages), artboards (tombstone file), README.md (13a, never overwritten),<br/>pages/id/: manifest.json (activeArtboardId, activeSetBy 13f2, lastExport), canvas.json, comments.json, frame-heights.json (13f1 hint),<br/>artboards/id.html + meta<br/>root: .ensure-panel, .lock, handoff/, tokens.json, assets/")]
  Home[("~/.cursor/skills/vibeboard/SKILL.md")]
  ServerCopy[("~/.vibeboard/server/<br/>dist/mcp.cjs, skills/vibeboard/SKILL.md, version")]
  AgentConfigs[("agent user configs: ~/.claude.json, ~/.codex/config.toml,<br/>~/.gemini/settings.json, ~/.copilot/mcp-config.json, ~/.qwen/settings.json,<br/>~/.config/opencode/opencode.json or opencode.jsonc, ~/.grok/config.toml")]
  Term["Terminal in the first folder (the user's shell)"]
  State[("webview state<br/>stageView, screenRatio, screenRatioDpr, commentsPanelOpen, panelWidths, frameHeights,<br/>mode, commentDraft, openThreadId, replyDrafts,<br/>agentWork, seenPages")]
  Clip[("system clipboard")]

  Agent -->|"MCP tool calls, prompts/list, prompts/get"| Tools
  Tools -->|"initialize: instructions = skills/vibeboard/SKILL.md body"| Agent
  Register -->|"stdio launch: process.execPath dist/mcp.js, VIBEBOARD_WORKSPACE_ROOT(S) (Cursor sets ROOTS to [], VS Code supplies its folders); a folder-less window does not register"| Tools
  Tools -->|"roots/list after initialize and after roots/list_changed (file URIs or absolute paths; fallback only for a client without roots support)"| Agent
  Tools -->|"resolveOpenPage, or resolveRequestedPage for a pageId (13c), once per call, then the disk lib on that page,<br/>withWorkspaceLock for canvas.json, comments.json<br/>and update_artboard's, edit_artboard's and extract_images's html + meta (extract_images writes its assets/ files first, outside the lock), project.json (create_page, open_page), set_active_artboard's manifest (13f2) and the export tail,<br/>set_artboard (open page only) and create_page (unless open: false) write .ensure-panel; the resolver writes a missing README.md (wx)"| Disk
  Migrate -->|"before MCP registration: rename the pre-rename design folder to .vibeboard/ once, never over an existing one"| Disk
  Skill -->|copy shipped skills/vibeboard/SKILL.md when bytes differ; never through a symlink| Home
  Disk -->|fs events| Watcher
  Watcher -->|"refreshPanel when a panel is open; .ensure-panel opens a panel only when none exists (beside, preserveFocus), never reveals one"| Panel
  Watcher -->|"deletes .ensure-panel after that refresh"| Disk
  Cmds -->|"handleOpenArtboard; Open in New Window then runs workbench.action.moveEditorToNewWindow;<br/>Rename Frame, Delete Frame: postFrameActionToPanel (frame:action);<br/>Go to: openPageFromSidebar, then postRevealFrameToPanel (panel:reveal-frame);<br/>panel commands: postPanelCommandToPanel (panel:command)"| Panel
  Cmds -->|"exportHandoff: resolveOpenPage, then exportArtboard;<br/>Copy Frame Reference (13f2): resolveRequestedPage, readCanvasView, listPages, then the clipboard;<br/>from the palette (13o) listPages and listArtboards pick the open page's user-set frame first"| Disk
  Panel -->|canvas:updated, artboard:error, ui:status,<br/>comments:updated, comment:added, comment:saved, ui:copied,<br/>artboard:edited, artboard:placed, page:saved, frame:saved, frame:action (13l),<br/>panel:reveal-frame, panel:command (13g2), asset:loaded,<br/>clipboard:text (15d paste), ui:error| Chrome
  Chrome -->|"artboard:ready, frame:place, comment:create,<br/>comment:reply, comment:set-status, comment:copy, comment:copy-open,<br/>artboard:edit (Edit-mode inspector, 9e), artboard:history (Undo / Redo, 9f),<br/>page:open, page:create, page:rename, page:delete (Pages menu, 10d),<br/>frame:rename, frame:delete, frame:restore (13l),<br/>panel:reload (Reload from disk, 13h),<br/>start:action (empty-state buttons, 13p),<br/>panel:go-to (G, 13g2),<br/>frame:heights (measured height hint, 13f1),<br/>frame:activate (title click, Enter, new pick, 13f2),<br/>asset:read (a frame's assets/ file),<br/>clipboard:read (Cmd/Ctrl+V in a frame, 15d)"| Panel
  Panel -->|"resolveRequestedPage once per request (10b, the request's pageId), then placeFrameFromChrome, addComment, replyToComment,<br/>setCommentStatus, markCommentsSent, editArtboard → updateArtboard under the lock,<br/>undo / redo: updateArtboard or placeFrame (checked base) with a value from editHistory (9f);<br/>readComments, getComment, listComments,<br/>page ops (10d, after resolveOpenPage): openPage, createPage, renamePage, deletePage (folder to deleted/),<br/>frame ops (13l): placeFrame (rename), deleteArtboard, restoreArtboard,<br/>saveFrameHeightsFromChrome: frame-heights.json, no lock, no answer, no refresh (13f1),<br/>activateFrameFromChrome: setActiveArtboard (setBy user) under the lock, no answer, refreshPanel only when changed (13f2),<br/>answerAssetRequest: readAsset of assets/, one at a time, no symlinks (asset:read)"| Disk
  Panel -->|"vscode.env.clipboard.writeText: the locked Agent prompt (8h)"| Clip
  Clip -->|"vscode.env.clipboard.readText: a paste in a frame (clipboard:read, 15d)"| Panel
  Clip -->|"the user pastes the prompt into the agent chat"| User
  User -->|"chat: prompts and the pasted Copy prompt"| Agent
  User -->|"pointer and keys in the panel"| Chrome
  User -->|"runs the commands from the Command Palette"| Cmds
  User -->|"clicks a page row, a button or a link in the activity bar"| Sidebar
  Sidebar -->|"Open Vibeboard (sidebar:open, actionCommand): vibeboard.openArtboard. Open in new window (sidebar:open-window): vibeboard.openInNewWindow. Get started (sidebar:get-started, 13p): vibeboard.getStarted. Install on a Design skills row (sidebar:install-skill, 13q): vibeboard.installDesignSkill with the skill id. A row, after openPage: handleOpenArtboard"| Cmds
  Sidebar -->|"readSidebarPages: assertDirOwned .vibeboard, then listPages (project.json, lstat of each page's files for updatedAt), never resolves, locks or writes.<br/>A row: openPage (resolves, then project.json openPageId under the lock), a failure: showErrorMessage"| Disk
  Watcher -->|"refreshSidebarPages on every settle (also on activate, trust change, folder change): rows, then the badge"| Sidebar
  Panel -->|"onViewState (create, view-state change, dispose): refreshSidebarPages"| Sidebar
  Register -->|"its result (false when untrusted): setSidebarMcpStatus (registered or unavailable), then sidebar:state to the view"| Sidebar
  Connect -->|"syncStableServer: writeUtf8 per changed file, version last; never through a symlink, never over a newer version"| ServerCopy
  Connect -->|"read only: readEntry per agent (claude, toml, mcpServers JSONC, OpenCode JSONC), stat-keyed cache; never writes"| AgentConfigs
  Connect -->|"setSidebarAgents: per agent its entry (none, current, stale) and CLI (found, missing: a PATH lookup, no process run),<br/>merged per field (mergeSidebarStatus), setSidebarAgentRule (found, missing),<br/>setSidebarInstalledSkills (installedDesignSkills: stat of skill folders, Claude Code's plugin list), then sidebar:state to the view"| Sidebar
  Sidebar -->|"sidebar:connect (Connect, Reconnect, Connect anyway): the agent's commandId,<br/>sidebar:copy-setup: vibeboard.copyAgentSetup, sidebar:copy-rule: vibeboard.copyAgentRule, run by executeCommand"| Connect
  Connect -->|"createTerminal, sendText(command, false): mcp remove (Reconnect, none for OpenCode) and mcp add typed, not run"| Term
  Connect -->|"Copy MCP setup: JSON snippet with the server path and the folder; Copy rule: AGENT_RULE_TEXT"| Clip
  User -->|"reads the typed command, presses Enter"| Term
  Term -->|"the agent CLI's mcp remove, mcp add: the CLI writes its own config"| AgentConfigs
  Term -->|"shell execution end or close: refreshAgentConnect"| Connect
  ServerCopy -->|"node dist/mcp.cjs, started by a connected agent CLI from its entry"| Tools
  Chrome -->|"getState on load (parseSavedCommentUi), setState: each save keeps the other keys"| State
  Chrome -->|blob URL: stamped HTML + runtime| Frames
  Frames -->|cd:frame-height, cd:frame-wheel, cd:pan, cd:pan-capture,<br/>cd:ready, cd:hover, cd:pick, cd:key,<br/>cd:drop-indicator, cd:drop, cd:text-commit, cd:anchor-rects,<br/>cd:paste-request (key port, 15d)| Chrome
  Chrome -->|"postToFrame: cd:mode (interact, comment, edit),<br/>cd:pick-parent, cd:pick-child, cd:pick-first,<br/>cd:anchors, cd:pick-refresh, cd:edit-apply (Edit mode, 9e),<br/>cd:pick-source (re-pick after an undone delete, 13m),<br/>cd:pan-move, cd:pan-release, cd:zoom, cd:drop-release (13n2),<br/>cd:edit-text (type in place),<br/>cd:paste-text (key port, 15d)"| Frames
```

Each blob frame's head starts with the artboard's `<meta charset>`, then `FRAME_CSP` (inline
script and style; images and media only from `data:` and `blob:`, no origin, so the frame requests
nothing), then the runtime: a nonce'd `<script src>`, even one injected
at runtime or by a script placed before `<meta charset>`, never loads. Style attributes render: the
chrome CSP allows them (`style-src-attr 'unsafe-inline'`, 9a); inline `on*` handlers stay blocked, and a
`url(…)` inside a style attribute loads nothing (a remote one is blocked; an `assets/` one is never
rewritten, because Edit saves that attribute's text). Static `assets/` references (`src`, `srcset`,
`poster`, `url()` in `<style>`) arrive as `data:` copies the host read (`asset:read`, `assetUrls.ts`). Chrome → frame messages (8d1) go through `postToFrame`, to registered iframes, except `cd:pan-move`
and `cd:paste-text` (15d), which go on the frame's key port; the frame
runtime accepts window ones only from the parent it captured at load; its writes to the design DOM are
`cd:edit-apply`'s Edit-mode preview (9e), typing in place (`contenteditable="plaintext-only"` on
the panel's copy only, 9d) and a paste's `cd:paste-text` into the field focused at the key (15d). Chrome never reads or writes disk or calls MCP; `assets/` files reach it only through the host's `asset:read` answer. The MCP
process never touches the panel; it reaches the user only through disk and the watcher.

Sidebar (12b, 12f; `sidebarHome.ts`, `sidebarHomeView.ts`, `sidebarPages.ts`, `sidebarView.ts`,
`src/panel/sidebarHtml.ts`, `src/webview/sidebar/`): the activity bar's Vibeboard container holds
two views. `vibeboard.home` is a webview view (12f-D1) drawn by its own Svelte bundle
(`dist/sidebar/`) under a strict CSP (`default-src 'none'`; nonce'd style and script from
`cspSource`; `img-src cspSource` for `media/logo.svg`; no style attributes, frames or connects;
command URIs off), `localResourceRoots` `dist/sidebar` and `media`, no
`retainContextWhenHidden`. The host keeps one status store in `sidebarHomeView.ts` (the MCP
registration from `setSidebarMcpStatus`, each agent's entry and CLI from `setSidebarAgents`,
merged per field; never cleared) and posts the whole `sidebar:state` (`sidebarState`) on every
change and on `sidebar:ready`, so a reloaded view always ends with the current state. The MCP row
shows once a folder is open and activate has reported (`unavailable` while untrusted); agent rows
and Copy MCP setup only in a trusted folder; an agent row needs an entry read, and a missing CLI
shows a row only for an agent with an `installUrl` (Claude Code, Codex; 12e-D2); the other
agents with a missing CLI are named in one muted line, "Also supported when installed" (12f-D11).
The Agent rule row (13a) follows it, before Other agents, only when `agentRule` is not `null`:
Found, or Not found with a note and a Copy rule button (`sidebar:copy-rule`).
The same store writes also feed the panel (13p): each ends in `publishStatus`, which posts
`sidebar:state` and hands `panelAgentStatus` (who can reach Vibeboard: the editor's registration,
the CLI agents with a current entry; `null` before the MCP report or outside a trusted folder) to
`onAgentStatus`, which `extension.ts` posts as `ui:status.agentStatus` when it changed. The panel's
empty-state buttons post `start:action`; the host runs `START_ACTION_COMMANDS[action]`
(`vibeboard.home.focus`, `vibeboard.copyStarterPrompt`, `vibeboard.getStarted`), and the sidebar's
Get started (`sidebar:get-started`) runs `vibeboard.getStarted`: the walkthrough
(`workbench.action.openWalkthrough`), else the README Quick start.
The Design skills card (13q, `DesignSkillsCard`) draws the shipped `DESIGN_SKILLS` list
(`src/webview/sidebar/designSkills.ts`, imported by the sidebar bundle and the host, never posted,
so `sidebar:state` does not carry it) with each skill's credit, license, GitHub link and Install.
`sidebar:state.installedSkills` carries only the ids found installed: `refreshOnce` runs
`installedDesignSkills` (`src/host/designSkillStatus.ts`) with its other reads: a `SKILL.md` under
`skills/<id>/` in the project's or the user's agent folders, or an entry in Claude Code's
`installed_plugins.json` for the user or this folder. It never rejects; what cannot be read counts
as not installed. Such a row shows Installed and Install again (the same message). The palette's
quick pick runs its own detection and marks the same skills.
Install posts `sidebar:install-skill {skill}`; `actionCommand` returns the hidden
`vibeboard.installDesignSkill` with the id only for an own `DESIGN_SKILLS` id. The command
(`src/commands/designSkills.ts`, also the palette's **Vibeboard: Design Skills** quick pick) refuses
without a trusted folder, otherwise opens a new terminal `Vibeboard: Install <name>` in the folder
and types the entry's shipped `installCommand` without running it (`sendText(text, false)`), hands
the terminal to `refreshOnTerminalEnd` (the set Connect's terminals are in: a command's end or the
close refreshes), then
shows a non-awaited info message with the credit, license, link and Open on GitHub. Sidebar actions
are strict-parsed (`parseSidebarAction`; malformed: dropped and logged `sidebar.message`); each runs
one command, with its args, through `actionCommand` (an agent that is not an own key of
`AGENT_SPECS`, or a skill that is not a `DESIGN_SKILLS` id: logged `sidebar.message`, nothing runs;
a command rejection: logged `sidebar.action`); a rejected `sidebar:state` post is logged
`sidebar.post`. External links
are plain `https` anchors the webview opens. `vibeboard.pages` is a native tree: it lists
`project.json`'s pages in order, the open one described `open`, each `TreeItem.id` the page id.
Its read never resolves, so it creates, migrates, rebuilds and locks nothing: no folder, an
untrusted window or no `project.json` lists nothing (the view's welcome text explains which); a
symlinked `.vibeboard/` or a corrupt `project.json` shows one error row and logs `sidebar.pages`.
VS Code reads the rows only while the view is visible; the refresh is an event, no polling. A row
click runs `vibeboard.openPage` (hidden from the palette, `requirePageId` still guards its
argument): `openPage` on disk, then `handleOpenArtboard`, which refreshes the panel and opens or
reveals it on that page; an `openPage` failure shows the Pages menu's copy
(`pageRequestErrorMessage`) in `showErrorMessage` and opens nothing.

Agent connect (12d, 12e, `agentConnect.ts`, `agentEntries.ts`, `agentConnectView.ts`, `stableServer.ts`): every activate, trust grant and folder change copies the shipped server, skill and version into `~/.vibeboard/server/` (`installStableServer` → `syncStableServer`, one sync at a time, `layoutFs` temp + rename, `version` last), skipping a symlink anywhere below `~/.vibeboard` and never replacing a newer version. One table, `AGENT_SPECS`, holds every per-agent fact (label, CLI name, command id, config path with its env override, terminal name, entry format, typed command, and an `installUrl` for Claude Code and Codex) for Claude Code, Codex, Gemini CLI, Copilot CLI, Qwen Code, OpenCode and Grok Build CLI; the view loops over it and `package.json` follows it. Every entry points at that copy and names no folder. `refreshAgentConnect` reads every agent's user config read only and in parallel through one `readEntry` (`agentEntries.ts`: Claude Code's `~/.claude.json` under the project key it uses, git root, main repo root for a worktree, else the folder; Codex's `~/.codex/config.toml` and Grok's `~/.grok/config.toml` as TOML; Gemini's `~/.gemini/settings.json`, Copilot's `~/.copilot/mcp-config.json` and Qwen's `~/.qwen/settings.json` as `mcpServers` JSONC; OpenCode's `~/.config/opencode/opencode.json`, else `opencode.jsonc`, as its `mcp` JSONC), plus a PATH lookup per CLI, and hands one entry and one CLI status per agent to the sidebar's store in one `setSidebarAgents` call (the five 12e agents show a row only when their CLI is found or an entry exists); a failed read leaves that agent's entry out, so the stored one stays, and logs only `configReadFailedLine`, never file contents. Connect also stores the entry it just read. Connect re-syncs, re-reads that config, then opens a terminal in the first folder and types the command without running it; Reconnect types the agent's `mcp remove` first (Claude Code: one per stale scope; OpenCode has none, its add replaces the entry). The extension never writes an agent config. Cursor and VS Code still register the extension-folder server. The same refresh (13a) reads `AGENTS.md` and `CLAUDE.md` at the first trusted folder's root (`readConfigText`, each read with its own catch; a failure logs only `agentRuleReadFailedLine`), and `agentRuleStatus` stores Found when either holds `AGENT_RULE_MARKER`, Not found when both read without it, and keeps the stored value when a read failed; saving either file in this editor refreshes too. A Connect adds its agent to `connectStarted`; a refresh whose update turns that agent's entry current from none or stale (`newlyConnectedAgents`) shows `restartHintMessage` once and drops it.

Workspace roots (15b): Cursor shares the registration across windows. Its launch sets `VIBEBOARD_WORKSPACE_ROOTS` to `[]` and `VIBEBOARD_WORKSPACE_ROOT` to an empty string, so the server cwd cannot supply a fallback. The one server still gets the roots of the window that registered last, so a second window's agent works in that window's project (live 2026-12-16, F-581); the agent skill stops when `artboardsDir` is not its project. VS Code still passes per-window folders. `allowedWorkspaceRoots` (`resolveWorkspaceRoot.ts`) asks a roots-capable client for `roots/list` (5 s timeout) with an explicit `zod/mini` result schema: a `file://` entry is a URI, checked strictly and converted with `fileURLToPath`; any other entry is a native absolute path kept as sent. One unusable entry refuses the whole reply. An empty, invalid, failed or timed-out reply is `NO_WORKSPACE` without fallback and is never cached, so the next call asks again. A successful lookup is shared per connection, and `notifications/roots/list_changed` retires it. Inside the disk queue, before `resolveWorkspaceRoot` and any page resolution, `runQueued` checks that its lookup is still current and refuses a superseded call without retargeting; an admitted operation finishes in its original folder. For clients without roots support: ROOTS (JSON array of absolute paths), then ROOT (one absolute path), then the start folder (never home, a filesystem root or a deleted folder). Empty env strings are unset; a malformed value is an authored `NO_WORKSPACE` and never falls back, and `[]` turns off every fallback. Every `NO_WORKSPACE` carries its cause message plus one common ending (`mcpErrorBody`): fix, retry `list_artboards` once, then stop, never hand-edit `.vibeboard/`. Every tool but `get_guide` resolves through `runQueued`, which first parses the args (`parseToolArgs`, strict `zod/mini` schema per tool; 11g1), then the roots (`rootPath` must equal an allowed root, default the first; `.ensure-panel` only for the first). The server logs the source to stderr right after `initialize` and on each re-fetch. `registerVibeboardMcp` returns early in a window with no folder, leaving any registration alone (`true` in Cursor, whose shared server still serves the window; `false` in VS Code). In Cursor it never unregisters: not before a re-register and not on deactivate, since the one registration serves every window. Accepted: the shared server can write `.vibeboard/` into an untrusted window's folder that its client reports; writes stay inside `.vibeboard/` and symlinks there are rejected.

Every per-page file lives in `.vibeboard/pages/<pageId>/` of the open page that
`project.json` names (10a); the charts below write `pages/<id>/` for it. Handoffs, `tokens.json`,
`assets/`, `.lock` and `.ensure-panel` stay at the `.vibeboard/` root. Every MCP tool but `get_guide` and
every host entry point resolves the open page first (an MCP `pageId` or a page-bound panel request:
the requested page, 13c): see Open page and migration (10a).

## Open page and migration (10a)

Shipped in 10a (`src/disk/openPage.ts`). `resolveOpenPage({ workspaceRoot, createIfFresh })` is
called once per call by every entry point and returns the `PageLocation` the op uses. No message
changes: errors reach the user through each caller's existing channel.

```mermaid
flowchart TD
  subgraph Callers["Entry points (shipped, 10a): one resolve per call"]
    MCPSet["MCP set_artboard, inside runOnPage (10c, 13c):<br/>parseToolArgs, then parseArtboardId in beforeResolve,<br/>then createIfFresh true, false for a copy (14c: from;<br/>a fromPageId source resolves again outside any lock)"]
    MCPOther["MCP, the other 11 tools, inside runOnPage (10c, 13c):<br/>createIfFresh false; a pageId goes through resolveRequestedPage"]
    HostOpen["Host loadActiveSnapshot via initAndLoadArtboard<br/>(Vibeboard: Open): createIfFresh true"]
    HostOther["Host, after the trust check, createIfFresh false (createPage: true):<br/>readActiveArtboardFromDisk, postPanelComments, exportHandoff.<br/>Chrome requests (placeFrameFromChrome, answerEditRequest,<br/>answerHistoryRequest, answerCommentRequest) call resolveRequestedPage (10b),<br/>which calls it once, then checks the requested page.<br/>answerPageRequest (10d) calls it once, then the page op.<br/>openPageFromSidebar (12b) calls openPage, which resolves itself.<br/>readSidebarPages (12b) never resolves"]
  end
  MCPSet -->|"bad-character artboardId (beforeResolve), or a schema error before roots"| ArgErr["INVALID_ARTBOARD_ID or INVALID_ARGS,<br/>resolver not called, nothing written"]
  MCPSet -->|"resolveOpenPage"| Classify
  MCPOther -->|"schema error (parseToolArgs, before roots)"| ArgErr
  MCPOther -->|"resolveOpenPage"| Classify
  HostOpen -->|"resolveOpenPage"| Classify
  HostOther -->|"resolveOpenPage"| Classify
  Classify{"classifyFolder, lock-free:<br/>assertDirOwned .vibeboard and pages,<br/>readProjectFile, legacyRootEntries, scanPageFolders"}
  Classify -->|"project.json parses: Indexed"| Indexed["openIndexedPage: lstat root artboards"]
  Classify -->|"Fresh, createIfFresh false"| Virtual["page-1, nothing written, no folder created,<br/>reads answer as an empty folder"]
  Classify -->|"Legacy, Index lost, or Fresh with createIfFresh"| Lock["withWorkspaceLock, then settleFolderLocked:<br/>classifyFolder again"]
  Lock -->|"Indexed now: another process settled it first"| Indexed
  Lock -->|"Fresh, createIfFresh false"| Virtual
  Lock -->|"Legacy"| Migrate["migrateLegacyFolder: conflict check over PAGE_ENTRIES,<br/>mkdir pages/page-1, rename artboards/, writeArtboardsTombstone,<br/>rename manifest, canvas, comments, project.json from scanPageFolders,<br/>writeVibeboardReadme (wx)"]
  Lock -->|"Index lost"| Rebuild["rebuildProjectIndex: writeArtboardsTombstone,<br/>project.json from scanPageFolders, lowest page open,<br/>writeVibeboardReadme (wx)"]
  Lock -->|"Fresh, createIfFresh true"| Create["createFreshProject: writeArtboardsTombstone,<br/>mkdir pages/page-1, project.json with page-1,<br/>writeVibeboardReadme (wx)"]
  Indexed -->|"missing: writeArtboardsTombstone (wx); then writeVibeboardReadme (wx)"| Open
  Indexed -->|"a file: the tombstone, kept; then writeVibeboardReadme (wx)"| Open
  Migrate --> Open
  Rebuild --> Open
  Create --> Open
  Open["PageLocation {workspaceRoot, pageId: openPageId}"]
  Open -->|"op on pages/id/: manifest, canvas, comments, artboards"| Ops["disk op: artboardFs, artboardEditFs,<br/>canvasView, comments, exportFs"]
  Virtual -->|"same ops: reads empty, writes refuse with today's code"| Ops
  Ops -->|"handoff/, tokens.json, .lock, .ensure-panel"| Root["root files, unchanged"]
  subgraph Errors["Failures (nothing moved or overwritten)"]
    DirErr["DISK_ERROR: .vibeboard or pages<br/>must be a directory (symlinks rejected)"]
    Corrupt["CORRUPT_PROJECT (not JSON: cause set)<br/>or UNSUPPORTED_PROJECT_VERSION"]
    Busy["WORKSPACE_BUSY: lock held past 2 s"]
    Conflict["MIGRATION_CONFLICT"]
    Race["DISK_ERROR: artboards became a folder<br/>while vibeboard was replacing it"]
    PNF["PAGE_NOT_FOUND, nothing created"]
  end
  Classify -->|"a directory is a file or symlink"| DirErr
  Classify -->|"readProjectFile: parseProject fails"| Corrupt
  Lock -->|"withWorkspaceLock times out"| Busy
  Indexed -->|"a real directory: a stale server wrote there"| Conflict
  Migrate -->|"an entry at the root and in pages/page-1"| Conflict
  Indexed -->|"writeArtboardsTombstone: EEXIST is a directory"| Race
  Migrate -->|"same race (0.4 createArtboard takes no lock)"| Race
  Rebuild -->|"same race"| Race
  Create -->|"same race"| Race
  Ops -->|"createArtboard: mkdir pages/id/artboards gets ENOENT"| PNF
  Errors -->|"MCP: runQueued catch, toMcpToolError"| McpErr["isError result {code, message}"]
  Errors -->|"Host: logDiskError, then the caller's channel"| HostErr["snapshot errorMessage (artboard:error),<br/>comments:updated error, ui:error (edit and history:<br/>generic copy), showErrorMessage (Export Handoff)"]
  ArgErr -->|"toMcpToolError"| McpErr
  Stale["stale MCP process that still expects a root artboards/ folder in .vibeboard/ (a dev build; F-135), any of its 11 tools"] -->|"0.4 assertLayoutDirsOwned: lstat .vibeboard/artboards"| Tomb[".vibeboard/artboards is the tombstone file"]
  Tomb -->|"DISK_ERROR: must be a directory, nothing written"| Stale
```

- **Classify.** First match wins: Indexed (`project.json` exists), Legacy (root `artboards` is a
  real directory, or a root `manifest.json`, `canvas.json` or `comments.json` exists), Index lost
  (`scanPageFolders` finds a page folder), else Fresh. The tombstone is never Legacy.
  `scanPageFolders` keeps real directories named by `isPageId`, sorted by number, capped at
  `MAX_PAGES` (the rest are logged and left unlisted).
- **Writes.** An Indexed read writes only a missing tombstone, then a missing `README.md` (13a),
  both lock-free. Fresh create, migration and index rebuild write `README.md` last, inside the lock,
  after `project.json`: always `writeFile wx` (never overwritten, never through a link; `EEXIST` of
  any kind is success), any other failure logged once per root (`vibeboard README`) and ignored, so
  it never fails a resolve. `README.md` is never Legacy and never a page entry. A Fresh read with `createIfFresh`
  false creates nothing, so every write tool but `set_artboard` (not a 14c copy with `from`) and
  `create_page` (Agent page tools (10c)) refuses with today's code. Inside
  the lock the resolver uses only `mkdir`, `rename`, `writeFile wx` and `writeUtf8`; it never calls
  a lock-taking op, and no caller holds the lock around it.
- **Migration** moves `artboards/` first, then writes the tombstone, then the JSON files, then
  `project.json` (page-1, "Page 1"). A crash at any step resumes: the next call classifies Legacy or
  Index lost and ends in the same layout. Unknown root entries (`picking-harness/`) stay.
  The renames fire the watcher, and its refresh resolves an Indexed folder.
- **Untrusted** workspaces never resolve: the host's trust checks return before it, as before.
- `ponytail:` only a pre-pages build on `.vibeboard/` (none shipped; 0.4 locks `.cursor-design/`) could be
  waiting on the lock when a migration runs and write an orphan root file afterwards, which 0.5 ignores
  while `project.json` exists (D5).
- **Pre-rename folder.** A cursor-design 0.4 server uses only `.cursor-design/`, so it never meets
  the tombstone. After `migrateLegacyDesignFolders` (Runtime map) moves that folder to
  `.vibeboard/`, the next resolve migrates it as Legacy; a new `.cursor-design/` the old server
  writes is ignored (`'both'`: one warning, `.vibeboard/` used).

## Agent page tools (10c)

Shipped in 10c (`src/mcp/pageTools.ts`, `src/disk/pageOps.ts`). The three page tools run on plain
`runQueued`; the other 13 (all but `get_guide`) run through `runOnPage`, which resolves the open page, or the page an
optional `pageId` names (13c, artboard tools and `list_comments`), once, reads the page title
before the op and adds `page: { id, title } | null` to each success result. A `pageId` write to a
page that is not open never writes `.ensure-panel` or `openPageId`. `get_comment` /
`resolve_comment` act on the page holding the comment and name it in `page`. The panel learns of an
Agent's page change only through the watcher (its own `page:*` requests refresh directly). `renamePage` and `deletePage` have no MCP tool; only the panel calls them (Pages menu (10d)).

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP process
  participant D as .vibeboard/
  participant H as Extension host
  participant C as Panel chrome
  A->>M: create_page({ title, open })
  M->>M: parsePageTitle, INVALID_ARGS before any disk work
  M->>D: resolveOpenPage createIfFresh true
  alt sole page-1 titled Page 1: folder present, no manifest, artboards/ empty
    M->>D: createArtboard artboard into page-1, then under .lock re-check and retitle page-1
  else
    M->>D: mkdir pages/page-n (nextPageNumber, no lock), createArtboard artboard
    M->>D: under .lock: re-read project.json, MAX_PAGES, append, openPageId = page-n unless open false
  end
  M->>D: .ensure-panel (first folder, open not false), after the index write
  M-->>A: { page, artboardId, generation, hash }
  A->>M: open_page({ pageId })
  M->>D: resolveOpenPage, lock-free index check, then under .lock write openPageId
  M-->>A: { page }, or INVALID_ARGS (malformed id), or PAGE_NOT_FOUND
  D-->>H: fs event (watcher, 200ms)
  H->>D: refreshPanel: resolveOpenPage, read the open page
  H->>C: canvas:updated { pageId }, comments:updated { pageId }
  A->>M: get_comment({ id }) for a comment on page-2
  M->>D: open page comments.json misses, findCommentPage reads the others
  M->>D: getComment on page-2 (resolve_comment: resolveComment under .lock)
  M-->>A: the comment, page: { id: page-2, title }
```

- `list_artboards` carries the page list (14e): after `runOnPage`'s resolve, the MCP op reads
  `project.json` again (no per-page stat) and adds `pages: [{ id, title }]` and `openPageId`; a
  fresh folder gives `openPageId: null`, `pages: []` and nothing is written. The host and sidebar
  keep the disk `listPages` (lock-free, stats each page).
- Ids are never reused: `nextPageNumber` counts `project.json`, every `pages/` name and every
  `deleted/page-<n>-*` name. A failure after the folder claim leaves an unindexed orphan.
- `IMPLEMENT.md` names `page` and `pageTitle`. A missing open-page folder shows the `PAGE_NOT_FOUND`
  text as the snapshot error on refresh and on Vibeboard: Open, once `project.json` exists.
- The sidebar's `updatedAt` (disk `listPages`) refuses a symlinked `artboards/` (logged, `null`),
  and the cross-page comment lookup skips a page whose layout dirs are symlinked.

## Comments for the Agent (8e)

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP
  participant D as Disk
  participant H as Host
  A->>M: list_comments {status?} / get_comment {id}
  M->>D: read pages/<id>/comments.json, pages/<id>/artboards/<frameId>.html (parse5 once per frame per call; get_comment re-reads the file for source)
  M-->>A: comment + stale, targetMissing, hint? (list: replyCount instead of replies); get_comment: path, source + sourceCount + sourceOccurrence | noSource
  alt edit_artboard {find, resolve: {commentId, note}} (14d2b, the Copy for Agent path)
    A->>M: edit_artboard {edits, resolve, pageId?}
    M->>D: checkResolvable, no lock: comments.json (note, found, resolved, thread full; else findCommentPage names its page); same frame
    alt any check fails
      M-->>A: isError INVALID_ARGS / COMMENT_NOT_FOUND / COMMENT_RESOLVED / CORRUPT_COMMENTS (nothing written)
    else ok
      M->>D: patchArtboard (withWorkspaceLock: html + meta), lock released
      M->>D: changed: resolveComment (withWorkspaceLock: re-read comments.json, resolved + agent reply, write)
      M-->>A: edit result + resolved: true, or resolveError {code, message} (NOTHING_CHANGED when unchanged; a lost race: the edit stays saved)
    end
  else edit_artboard {find}, then resolve_comment {id, note} (another frame, an earlier edit, an older server)
    A->>M: resolve_comment {id, note}
    M->>D: withWorkspaceLock: re-read pages/<id>/comments.json, resolved + agent reply, write
    alt resolved / unknown / thread full / corrupt / lock busy
      M-->>A: isError COMMENT_RESOLVED / COMMENT_NOT_FOUND / INVALID_ARGS / CORRUPT_COMMENTS / WORKSPACE_BUSY
    end
  end
  D-->>H: watcher (pages/<id>/comments.json changed)
  H->>H: identical canvas:updated, no frame reload
```

- `stale` and `targetMissing` come from disk only (`commentTarget.ts`): the stored selector runs
  through the in-house `selectMatches` (`selectorMatch.ts`: finder grammar only, one linear walk
  with Chromium's matching rules); a selector outside that grammar, or a match past
  `MAX_MATCH_WORK` element-steps, leaves both flags `null`.
- Every flag read (MCP and panel) shares one path: a parse cached per workspace, page and frame while
  the HTML text is identical (32 frames at most, oldest evicted), and a 200 ms target-check budget
  timed after the parse. Past the budget, a comment that needs a match reports `null` flags and a
  hint to read again.
- The panel reads the same flags (`readComments`, 8f2) and shows a broken file as its own banner;
  nothing on the canvas or export path reads it, so it never blanks the stage.

## Panel open and handshake

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP
  participant D as Disk
  participant H as Host
  participant C as Chrome
  A->>M: set_artboard
  M->>D: write html + meta + manifest (lock-free), then .ensure-panel
  M->>D: under .lock: place the new frame in canvas.json (13f1)
  D-->>H: watcher (debounced)
  H->>H: openArtboardPanel (preserveFocus) only when no panel exists, webview.html = chrome shell
  H->>D: delete .ensure-panel
  C->>H: artboard:ready (after the message listener exists)
  H->>H: panelFrames (9a): cap on disk HTML, tag changed frames with data-cd-src (memo)
  H->>C: canvas:updated {pageId, activeArtboardId, generation, cspNonce, frames[{id, label, x, y, width, group?, generation, hash, html, errorMessage?, canUndo, canRedo}], pages[{id, title, updatedAt}]}
  opt snapshot has an error
    H->>C: artboard:error {message}
  end
  H->>C: ui:status {mcpAvailable, handoffStale, agentStatus}
  H->>C: comments:updated {pageId, comments, error?}
  opt Go to picked a frame (13g2)
    H->>C: panel:reveal-frame {pageId, frameId}
  end
```

- Before `artboard:ready`, the host keeps only the latest snapshot, status and comment list, and
  flushes them on ready in that order (`createPanelOutbox`). A later `artboard:ready` (webview
  reload) re-sends all three; `ui:status` waits until `mcpAvailable` is known. Answers to a chrome
  request (`comment:added`, `comment:saved`, `ui:error`) are posted only while ready and never
  replayed.
- Go to's frame jump (13g2): the outbox holds only the latest `panel:reveal-frame` while the chrome
  is not ready and sends it after the view, status and comments, then clears it (never replayed;
  `reset()` drops it). The chrome's App holds it only when its page is the staged one (the outbox sent that page's view
  first; one for another page is dropped on arrival), until the page applies it (after that page's first
  committed view: centre, flash, stop; focus only while the webview has focus) or another page
  stages. The panel has no `retainContextWhenHidden`: a hidden webview loses posts and reloads on
  show, so `onDidChangeViewState` on a hidden panel calls `markHidden()` (not ready) and the next
  `artboard:ready` flushes as after a reload.
- `pageId` (10b) is the page the snapshot or list was read from: the resolved `PageLocation.pageId`,
  also on a read failure after the resolve. It is `''` only when no page resolved (untrusted
  workspace, no folder, the resolver threw). The outbox holds it with the view and with the list and
  replays both. The chrome drops a message whose `pageId` is neither `''` nor a valid page id. A
  `canvas:updated` with a non-empty `pageId` that differs from the staged page rebuilds the page
  (Page-scoped panel (10b)).
- The panel can also open from the **Vibeboard: Open** command.
- When the panel becomes visible, the workspace folders change, the watcher fires, Vibeboard: Open
  runs, a frame place is written or a page request is answered (10d), `refreshPanel` (11a) reads a fresh snapshot and, unless a newer
  refresh started meanwhile, posts it and then the comment list. The comment read keeps its own
  last-started-wins generation.
- **Vibeboard: Reload from Disk**, `panel:reload` and a `PICK_OUTDATED` answer (13h) run a reload
  refresh (`refreshPanel({ reload: true })`): its post, or the post of a newer refresh that
  superseded it, carries `reload: true`; a failed read of the latest refresh drops it. The command
  never reveals or focuses the panel (a hidden panel gets the view on its next show); with no panel
  it runs Vibeboard: Open (which may create `.vibeboard/`).
- In an untrusted workspace the host posts `frames: []` plus the untrusted error, and `ui:status`
  reports `mcpAvailable: false`. No watcher runs and no artboard script loads.

## Agent work awareness (13b)

- **No reveal.** The watcher's marker check passes `panelExists` to `stepWatch`: with a panel
  (visible or hidden) the effect is `clearMarker` (refresh, delete the marker), never a reveal;
  only with no panel does `openPanel` create one beside the active editor with `preserveFocus`.
  User opens (**Vibeboard: Open**, the sidebar) still reveal.
- **Frames** (chrome, `AgentWork` in `agentWork.svelte.ts` over the pure `agentWork.ts`): after each
  `canvas:updated`, `frameChanges` compares the merged frame records' disk `hash` with the hashes
  known (the records before the post first, so the user's own adopted saves and their echo, undo /
  redo included, and a stale pre-write post never count). A new id is `added`, a new hash
  `updated`; an unreadable frame (`''`) changes nothing. The first apply of a mount starts from
  the saved `agentWork` entry, or a baseline (nothing flagged). Any change not made from this
  panel counts, a hand edit too (13b-D3).
- **Seen** (13b-D1): a frame is seen when part of it is on screen (`framesOnScreen`) while the panel
  document has focus (`document.hasFocus()`, a frame's iframe included), or when Show targets it.
  Unseen frames show a dot on their label (and `, added by agent` / `, updated by agent` in its
  accessible name). The stage chip (`ui/Toast.svelte`) names the off-screen ones not dismissed;
  Show runs `revealFrame`, `flashFrame` and `setStop` (the only view move: D18); its close hides
  the chip until the next change (13b-D4).
- **Pages** (chrome): `PagesMenuState` keeps `seenPages` (page id → the `updatedAt` last staged);
  another page with a newer `updatedAt`, or one never seen, shows a dot on the Pages button and its
  row. An empty page list never changes it. A page counts as changed for any change to its files.
- **Sidebar badge** (host, 13b-D2): `refreshSidebarPages` reads `readSidebarPages` (with
  `updatedAt`), then `nextPagesSeen` takes in the open page only while the panel is visible
  (`isArtboardPanelVisible`); `pagesBadge` sets the `vibeboard.pages` view badge (shown on the
  Activity Bar icon) only while the panel is not visible, counting pages with changes the panel has
  not shown, whose rows say `updated` until shown. The host's seen map lives for the window; the
  chrome's two maps live in webview state (survive a hidden panel's reload, lost when it closes).
- No message, disk, MCP or CSP change.

## Page-scoped panel (10b)

The panel knows which page each snapshot and comment list came from, and every page-bound request
names its page. A page change comes from the Pages menu (10d), the Agent's page tools (10c) or a
hand edit of `project.json`; each reaches the chrome as a `canvas:updated` for another page.

- **Host → chrome.** `canvas:updated.pageId` and `comments:updated.pageId` are the resolved
  `PageLocation.pageId`, or `''` when no page resolved (see Panel open and handshake). `''` is "no
  page", never a page to switch to.
- **Chrome → host.** The 8 page-bound requests carry `pageId`, added in one place by
  `pageBoundPost(pageId)` in `hostBridge.svelte.ts`: `DesignPage` builds it once per page and the
  state classes post page-free messages through it. The host parser requires `isPageId` before
  any path is built.
- **Request path.** `answerEditRequest`, `answerHistoryRequest`, `answerCommentRequest` and
  `placeFrameFromChrome` call `resolveRequestedPage({ workspaceRoot, pageId })` once per request, in
  place of `resolveOpenPage`, and every disk op of the request uses the returned `PageLocation`, not
  the page open now. It runs `resolveOpenPage` first (`createIfFresh: false`, so the migration, the
  index rebuild and the lock are unchanged), returns the open page as is, and otherwise requires the
  id in `project.json` `pages` and a `pages/<id>/` directory. An id that fails `isPageId`, is not
  indexed or has no folder throws `PageNotFoundError`. The history keys use the request's `pageId`,
  and `answerHistoryRequest`'s no-I/O "Nothing to undo" path still runs before the resolve.
- **Gone page.** `PageNotFoundError` answers `That page no longer exists.` (`PAGE_GONE_MESSAGE`,
  `panelRequestCopy.ts`): a `ui:error` for edit, history and comment requests. For `frame:place`
  it is the pending error `refreshPanel` shows on its next post (the open page's snapshot) unless
  that snapshot carries its own error, so `artboard:error` shows over the open page. A page deleted between the check and the write answers the generic disk-error copy
  (`ponytail:` on `resolveRequestedPage`); nothing recreates the folder.
- **Chrome structure.** `App.svelte` keeps the host bridge, the stage page id (`stage.pageId`,
  `''` at first paint), the latest `ui:status` and `comments:updated`, the comment draft slot (with
  its page) and the one comment-UI save `$effect`. `DesignPage.svelte` sits under `{#key
  stage.pageId}` and holds the five per-page objects and today's markup. App reaches the mounted
  page through `bind:this` (`handleHostMessage`, `handleFrameMessage`, `iframes`, `savable`,
  `leave`).
- **Page change.** Only a `canvas:updated` with a non-empty `pageId` that differs from the staged
  page. App reads the mounted page's mode, keeps its draft in the slot (`keptCommentDraft`), calls
  `page.leave()` (open inspector drafts end unsaved: `EditState.discardDrafts`), stages the new id
  with that canvas, the held comment list, the mode and the slot's draft for that page, and
  `flushSync()` mounts the new page before the handler returns. Everything else goes to the mounted
  page, a `canvas:updated` with `pageId: ''` included: it applies as today's error snapshot (no
  remount, no frames, so the mode falls back to Interact by the no-frames rule) and the next
  snapshot for the same page merges as before.
- **Thrown away.** Frame records and iframes, pick, hover and gesture, pins, anchors, the open
  thread, reply composers, edit drafts and queue, `replacedHashes`, the history frame, copy
  feedback, request errors, announcements. **Carried.** The mode, the comments panel's open state,
  `ui:status`, and the comment draft slot (a draft is restored only on its own page, in Comment
  mode, while its frame is live). The stage fits all after a switch. The saved `stageView` and
  `commentDraft` carry their `pageId` and come back only for their own page.
- **Comment lists.** A page draws a list only when `list.pageId` is its own page id or `''`; a
  list for another page is held, never drawn, never sent to a frame as `cd:anchors`.
  `ponytail:` only the latest list is held, so two refreshes whose posts overtake each other can
  leave a page with no comments until the next refresh.
- **Stale answers.** An answer to a request of the old page (`artboard:edited`, `comment:added`,
  `comment:saved`, `ui:copied`, `ui:error`) carries no `pageId`. The new page's objects hold no
  pending request with that `requestId` (UUIDs never cross-match), so they drop it. A comment
  request in flight at a switch is still answered on its page by the host.
- **First page after a webview reload.** The first page with a real id gets the saved reply drafts
  and, when it got no held draft, the saved open thread. The `''` page and later pages get
  neither. The save `$effect` writes nothing while no page is mounted or the page's `pageId` is
  `''`.
- **Focus.** When focus was in `[data-cd-page-button]` or `[data-cd-pages-menu]` before `leave()`
  (a switch the user caused, or any switch while the menu holds focus), the new page's page button
  takes it after `flushSync()`. Otherwise it is not moved and focus inside the old page falls to
  body (`ponytail:` in `App.svelte`: an Agent or hand-edit switch).

## Pages menu (10d)

Shipped in 10d (`src/host/panelPages.ts`, `src/webview/pagesMenuState.svelte.ts`,
`src/webview/PagesMenu.svelte`). The toolbar's first control is the page button (the open page's
title, or the raw id when unlisted); it opens the Pages menu: every page in `project.json` order
with its last-edited time, New blank page, inline Rename, and Delete.

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome (App, PagesMenuState, PagesMenu)
  participant H as Host (panelPages, refreshPanel)
  participant D as Disk
  participant A as Agent (MCP)
  U->>C: page button (click, Enter, Space)
  C->>C: toggle: open, now read, focus the open page's row (pageRows over the last pages)
  Note over C,H: one page request in flight: controls aria-disabled, the menu stays open, a polite live region says Opening page… etc.
  Note over H: every page:* first: no valid requestId is logged only (no answer, no refresh). Untrusted, no folder or malformed answers ui:error {requestId, message}, then refreshPanel.
  alt open another page, or New blank page
    U->>C: a row's open button, or New blank page (the open page's row only closes the menu)
    C->>H: page:open {requestId, pageId} / page:create {requestId}
    H->>D: resolveOpenPage (createIfFresh false), then openPage / createPage (page-n, Page n, default artboard, opened)
    alt gone page, 100 pages, lock busy
      H->>C: ui:error {requestId, message} (pageRequestErrorMessage), then refreshPanel
      C->>C: handleAnswer consumes it: Message at the menu's end, menu stays open
    else written
      H->>C: page:saved {requestId}
      C->>C: handleAnswer: menu closes, page button focused if focus was on the page button, in the menu or on body
      H->>D: refreshPanel: read the new open page, listPages
      H->>C: canvas:updated {pageId: new, frames, pages[{id, title, updatedAt}]}, then comments:updated
      C->>C: setPages, stagePage: focus in the page button, so after flushSync the new page's button takes it. Fit all.
    end
  else rename
    U->>C: Rename, edit the field, Enter
    C->>H: page:rename {requestId, pageId, title} (the raw draft)
    H->>D: resolveOpenPage, renamePage (parsePageTitle: trim, 1 to 80 chars, no control chars)
    alt title refused
      H->>C: ui:error {requestId, message: A page title needs 1 to 80 characters and no control characters.}
      C->>C: Message under the field, aria-invalid, field editable, refocused if focus was on the page button, in the menu or on body
    else retitled
      H->>C: page:saved {requestId}
      C->>C: the field ends, that row's Rename (else the page button) focused if focus was on the page button, in the menu or on body
    end
    H->>C: refreshPanel: canvas:updated {same pageId, pages}, no remount
  else delete
    U->>C: Delete (aria-disabled while one page is listed)
    C->>H: page:delete {requestId, pageId}
    H->>D: resolveOpenPage, readProjectFile, listedPage
    alt unlisted id, no project.json, or the last page
      H->>C: ui:error {requestId, message} (no modal)
    else listed
      H->>U: showWarningMessage modal: Delete title? detail Its files move to .vibeboard/deleted/.
      alt Cancel
        H->>C: page:saved {requestId}, nothing written
      else Delete
        H->>D: deletePage under .lock: index first, folder to deleted/id-stamp/, an open page hands off to its previous neighbour, else the next
        H->>H: forgetPageHistories(pageId)
        H->>C: page:saved {requestId}
      end
    end
    H->>C: refreshPanel: canvas:updated {pageId, pages}, a switch when the open page was deleted
  end
  A->>D: open_page writes openPageId (menu open)
  D-->>H: watcher (200ms), refreshPanel
  H->>C: canvas:updated {pageId: other, pages}
  alt no request in flight
    C->>C: pageChanged: menu closes, rename ends. Focus was in the button or menu: the new page's button takes it, else focus is not moved
  else request in flight
    C->>C: pageChanged keeps the menu open on the new page (same focus rule), the answer lands there
  end
```

- **Host.** Routing sends any claimed `page:*` (`pageRequestType`), valid or not, to
  `answerPageRequest` before the `artboard:ready` check. Order: claimed type, `requestId`, trust,
  folder, `parseChromeMessage`, one `resolveOpenPage({ createIfFresh: false })`, the op. `createPage`
  and `openPage` resolve again inside (lock-free after the first); `renamePage`, `deletePage` and
  the delete pre-check use the host's one resolve. Every answer, error and cancel included, is
  followed by `void refreshPanel`; last started wins, so the watcher echo posts nothing new (it still re-reads).
- **Copy.** `pageRequestErrorMessage` is an allowlist: `PageNotFoundError` by `reason` (`unlisted`
  → `That page no longer exists.`, `noFolder` → the folder-missing copy, any reason on
  `page:create` → the fallback), `InvalidArgsError` by type (open → `MALFORMED_PAGE_REQUEST_MESSAGE`),
  `LockTimeoutError` / `DiskError` their own message, anything else `Could not change the pages.
  Check the Output panel: Vibeboard.` A parse failure gets `MALFORMED_PAGE_REQUEST_MESSAGE`
  directly.
- **Delete.** The last-page check runs before the modal and again under the lock in `deletePage`.
  The title goes to `showWarningMessage` as plain text. `forgetPageHistories` drops every history
  whose key's page part equals the id exactly (`ponytail:` an edit finishing just before the
  delete can leave one orphan history until the panel closes).
- **Chrome answers.** App passes `page:saved` and `ui:error` to `PagesMenuState.handleAnswer`
  first: a `page:saved` never reaches the page (one matching no in-flight request is dropped), a
  `ui:error` goes on to the page unless it answers the page request. App calls `setPages` on every
  parsed `canvas:updated`, before a switch, so a staged page renders the list.
- **In flight.** One page request at a time. Controls get `aria-disabled` with click guards (never
  `disabled`), the rename field is `readonly`, and Escape, an outside `pointerdown` and focus
  leaving do not close the menu. Focus leaving closes it otherwise, unless the window lost focus
  (the native modal). Every Escape the menu or field handles is `preventDefault()`ed, so the mode
  keys ignore it.
- **Errors** clear on the next page request, a rename draft edit, the user closing the menu, or
  `pageChanged()`.
- The page button is disabled only when `pages` is empty (untrusted, no folder, no project yet, a
  failed list read); it never follows the toolbar's no-frames rule. Not covered by tests: the real
  native modal and Cursor's focus around it (10e's real-Cursor checks).

## Agent edit to live frame

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP
  participant D as Disk
  participant H as Host
  participant C as Chrome
  participant F as Frame iframe
  A->>M: update_artboard {baseGeneration|baseHash}, or edit_artboard {edits, baseHash?} (13e; 14b: baseHash optional, after the agent read the file at path itself)
  M->>D: requireHtmlFile + exact-case name (no lock yet)
  alt missing or case variant
    M-->>A: isError: ARTBOARD_NOT_FOUND
  else edit_artboard: stale base, or a find missing or repeated (hash compare first, no lock; no baseHash: the hash of the bytes just read is the base)
    M-->>A: isError: conflict / FIND_NOT_FOUND / FIND_AMBIGUOUS (nothing written)
  else lock held past 2 s
    M-->>A: isError: WORKSPACE_BUSY (nothing written)
  else base matches (under withWorkspaceLock)
    M->>D: read, compare, write html + meta (generation + 1; edit_artboard: one write for all edits; no baseHash: a write since its read is conflict, never lost)
  else stale base (update_artboard, under withWorkspaceLock)
    M-->>A: isError: conflict, read_artboard and retry
  end
  D-->>H: watcher (debounced)
  H->>D: readCanvasView (disk HTML, frame hash = hashHtml, hashed once with the handoff compare)
  alt disk HTML over 1.5M chars
    H->>H: html '' + too-large message (tile)
  else memo hit (same page and frame id, same disk HTML)
    H->>H: memoized tagged copy, no parse
  else changed frame
    H->>H: cachedArtboardDocument (parse shared with comment flags), sourceTaggedHtml
    opt tagging throws
      H->>H: log artboardDisk.sourceTags:<id> once, post untagged
    end
  end
  H->>C: ui:status + canvas:updated
  C->>C: html changed: new blob URL, height guard reset
  C->>F: load stamped document (runtime first in head, started in the chrome's mode)
  F->>C: cd:frame-height {height, width} (debounced, clamped 20000, width measured at)
  C->>C: first report reveals the frame and its pins, saveFrameHeights (page map)
  F->>C: cd:frame-wheel {deltaX, deltaY, ctrlKey, x, y} (when nothing inside can scroll)
```

Chrome routes every window message with `routeMessage`: a registered iframe's window is a frame
message (then `parseFrameMessage`), any other opaque-origin sender is dropped, the rest goes to
`parseHostMessage` (`hostMessageSchema`, strict: an unknown key or one bad frame, page or comment
entry drops the whole message, 11g2). Source tags (9a) number every element written in the file
by start-tag order (`sourceTags.ts`; implied elements, `script`/`style`/`title`/`textarea`, template content and SVG
`text` get none) and are deterministic, so an unchanged frame re-posts identical HTML. Disk, export,
`read_artboard`, comment flags and comment selectors never see them; the memo is pruned to the
posted frames (and emptied on the untrusted path). Each `canvas:updated` is merged by `mergeCanvasFrames`: an identical re-post
(tab switch) changes nothing; new html reloads that frame and restarts its height guard. A
`reload: true` post (13h) reloads every iframe frame, identical ones too, takes disk's copy over a
held pre-write record and clears `replacedHashes`; picks and an open Edit draft on a reloaded frame
are dropped as on an Agent write, the comment draft and its text stay. An edit answer adopted after
a reload rebuilt its frame from the base reloads that frame once more, so it shows the edit.

Stage pan and zoom have three inputs, all through `wheelToView` / `panStage`: a wheel on the stage
(`StageGestures.attachWheel`, the non-passive listener Stage attaches), `cd:frame-wheel` from a
frame, and the root scroll sink. Chromium latches a trackpad gesture to the out-of-process frame it
started over and, once the frame slides out from under the pointer, hands the rest to the chrome as
native root scroll. The chrome is `position: fixed` over a body with hidden scroll room, so
`CanvasState` turns each root scroll into a pan and scrolls back (`scrollSinkStep`), but only within
a second of a frame wheel or an earlier sink pan.

The middle-button drag (13j) pans through the same drag path as a button-0 drag on the empty stage
(`handleDragPan`): a middle press that reaches the viewport's `pointerdown` (empty stage, a title, a
resize handle, a pin) starts `StageGestures`' drag, and a middle drag that starts inside a frame
posts `cd:pan` deltas (`frame/middlePan.ts`, chrome CSS px) that the chrome passes to `handleDragPan`.
Chromium routes some events of such a drag to the chrome, targeted at the `<iframe>` element (the
frame is out of process and moves under the pointer). Moves outside the capturing iframe return to that frame
over its private port. The chrome ignores duplicate moves targeting the capturing iframe.
A routed release would lose the last move coalesced into it, so the viewport
sends a middle `pointerup` it is not dragging back as `cd:pan-release` with its screen point
(F-429), to the capturing frame or the frame that last posted `cd:pan` (`CanvasState.handleFramePan` /
`releaseFramePan`), whatever iframe it hit (F-436). The chrome's own drag follows one pointer
(F-437).

## Panel edit message (9c)

The host side; the chrome side (sender, queue, adopt) is the next section (9e).

```mermaid
sequenceDiagram
  participant C as Chrome
  participant H as Host
  participant D as Disk
  C->>H: artboard:edit {requestId, pageId, frameId, sourceNumber, hash, field: 'text', value, liveText | styles | field: 'delete', tagName | field: 'move', tagName, direction | targetNumber, position}
  alt no valid requestId
    H->>H: log panelEdit.answer, no answer
  else untrusted / no folder / malformed
    H->>C: ui:error {requestId, message}
  else valid (parseChromeMessage: shape and size only)
    opt delete (13m)
      H->>D: readCommentsFile (comments.json; a failure is logged and only drops the count)
    end
    H->>D: editArtboard: read file, exact-case name, hash check, size cap, cached parse, editArtboardHtml
    alt missing / too large / hash differs / refusal
      H->>C: ui:error {requestId, message} (panel copy allowlist)
    else same bytes
      H->>C: artboard:edited {requestId, frameId, hash, generation, html, canUndo, canRedo, movedTo?} (no write)
    else changed
      H->>D: updateArtboard {html, baseHash}: pre-checks, lock, re-check hash, write html + meta
      alt changed meanwhile / busy
        H->>C: ui:error {requestId, message}
      else written
        H->>H: panelFrameHtml: tag the new HTML, seed the memo (no await before the post)
        H->>C: artboard:edited {requestId, frameId, hash, generation, html, canUndo, canRedo, lostComments?, movedTo?}
        D-->>H: watcher echo (200 ms debounce)
        H->>C: canvas:updated (that frame: the same html, hash, generation)
      end
    end
  end
```

- A move (13n1, 13n2) rotates the run of element siblings from the element to its target (the
  adjacent sibling for `direction`, a run of two, so a swap; the named sibling for `targetNumber`
  and `position`): the elements shift one place, comments and whitespace between them stay in
  their slots. A target that is unknown, shared, unqualified, in another parent or past visible
  text, a `script`, or an element without its own range is `not-movable`; the element itself is
  `invalid-value`. A drop that leaves the order unchanged answers the same bytes. Every
  successful move answer, same bytes included, carries `movedTo`, the element's number in the new
  document. The chrome reloads the frame and re-picks it with `cd:pick-source {movedTo}` on the
  next `cd:ready`.
- The answer is posted with no awaited I/O after the write, so it beats the 200 ms echo; a
  write-plus-lock-release over 200 ms, or a refresh that read disk before the write, can still
  post the old frame after it (`ponytail:` in `panelEdit.ts`). The chrome (9e): an echo first
  reloads the frame and the answer is then a no-op; a stale pre-write post is skipped.
- A delete (13m) reads `comments.json` before the write, so the count needs no awaited I/O after
  it; a written delete's answer carries `lostComments` (that frame's open, non-page comments whose
  selector matched the deleted element or something inside it), absent when the read failed or the
  count ran past `CHECK_BUDGET_MS`. The chrome reloads the frame on a delete's answer (a text or
  style save is adopted without a reload).
- Panel copy comes from `editRequestErrorMessage`, an allowlist: Agent copy (`ConflictError`,
  `CorruptMetaError`) never reaches the panel; refusals carry their own copy (`EditRefusedError`).

## Comment-mode picking (8d1)

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome (App + commentPick)
  participant A as Frame A runtime
  participant B as Frame B runtime
  A->>C: cd:ready (load or reload)
  C->>C: clear A's hover/pick
  C->>A: cd:mode {current mode}
  U->>C: Comment toggle
  C->>A: cd:mode {comment}
  C->>B: cd:mode {comment}
  U->>A: pointer move
  A->>C: cd:hover {rect|null} (once per animation frame, on change; at once on a press, and again after a pause over 100 ms with the button down)
  U->>A: click (picked, then blocked, frame takes focus)
  A->>C: cd:pick {selector|null, tagName, text, rect|null, point, box, styles, isPage, repost}
  U->>A: ↑ / ↓ (focus in frame)
  A->>C: cd:pick (parent / child)
  U->>C: parent / child icon buttons, or ↑/↓ with chrome focus
  C->>A: cd:pick-parent / cd:pick-child
  A->>C: cd:pick
  U->>B: click in frame B
  B->>C: cd:pick
  C->>A: cd:mode {comment} (A forgets its path)
```

- Chrome drops `cd:hover` and `cd:pick` in Interact mode, and a `cd:pick` whose `edit` does not
  match the mode (`pickCounts`, 9d); a design's own script can post them, but a window `cd:pick`
  only releases its key-port twin (F-415).
- Only iframe frames hold a pick: a frame that becomes a tile or leaves the stage drops it; an
  empty stage leaves Comment mode.
- Frame data reaches the UI only as chip text and outline geometry (never `{@html}`).
- A new document starts in the chrome's mode: `stampArtboardHtml` puts it on the runtime script
  (`data-cd-mode`, read before any design script runs), so a click before the `cd:mode` answering
  `cd:ready` lands no longer acts in a default Interact (F-383; a toggle in the moment between stamp
  and load still waits for that answer). That answer still follows; the exported `canvas.html` has
  no attribute and starts in Interact. A design's own scripted clicks and pointer events pass
  `blockWhilePicking` (`isTrusted`).

## Edit mode and selection (9d)

The 8d1 picker serves Edit mode too: same blocked events, keys, hover and re-posts. No host
message and no disk write from picking itself; the inspector's fields save through the 9e flow below.

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome (Toolbar, CommentPicker, Inspector)
  participant A as Frame A runtime
  participant B as Frame B runtime
  participant S as Webview state
  U->>C: Edit button, or C / Escape (chrome keydown, or cd:key from a frame)
  C->>C: #setMode(pressedMode(...)): same mode = nothing. Focus in the inspector → stage viewport first
  C->>A: cd:mode {edit}
  C->>B: cd:mode {edit}
  C->>S: saveCommentUi {mode: 'edit'} (previous mode dropped first, omitted for interact)
  A->>C: cd:ready (load or reload)
  C->>C: if A held the pick: drop it (inspector empty, a focused step button keeps focus)
  C->>A: cd:mode {current mode}
  U->>A: click (blocked, picked, frame takes focus)
  A->>C: cd:pick {..., edit {sourceNumber|null, sharedNumber, textState, text, style|null, computed}}
  alt pickCounts false (Interact, Edit without edit, Comment with edit, e.g. forged)
    C->>C: dropped: no pick, no draft, nothing sent
  else Edit mode with edit
    C->>C: inspectorView: empty / not-editable / editable. pickAnnouncementText in the toolbar
  end
  U->>C: Select parent / Select child (inspector)
  C->>A: cd:pick-parent / cd:pick-child
  A->>C: cd:pick {..., edit}
  U->>B: click in frame B
  B->>C: cd:pick {..., edit}
  C->>A: cd:mode {edit} (A forgets its path)
```

- The `pickEdit` schema (`frameMessageSchema.ts`) rejects the whole `cd:pick` on any bad or extra `edit` field: number
  `null` or a safe non-negative integer, `sharedNumber` only with a number, `text` (raw text node,
  at most `MAX_EDIT_TEXT_CHARS`, `''` unless plain), `style` (at most `MAX_PICK_STYLE_CHARS`).
  Both are the page's own text, shown only as field values. `computed` (9h) is required, its keys
  all in `EDIT_STYLE_FIELDS` and its values all `isSafeStyleValue`.
- The frame reads the edit target through `getAttribute`, `childNodes`, `querySelectorAll` and
  `getComputedStyle` only (`editTarget.ts`); a page pick edits `body`. The exported `canvas.html` never sends `cd:mode`, so
  this code stays dormant there.
- Inspector sections (`editableSections`, 9i) follow the selection: Text (with Content) for plain
  text, Text with **Edit text** in place of Content for `'inline'`, Typography plus an "ask the Agent" hint for mixed content, no text section for a container
  or a void / raw-text element; then Appearance, Spacing (Gap for flex / grid, or when set or
  drafted) and Border (its fields when bordered, else Add border). A text box shows the inline
  value as typed (`inlineValue`: the last declaration, read after the tokenizer's own colon) and
  the computed value from `edit.computed` as placeholder (9h); a select or toggle shows the
  computed value. A set dot marks a field whose section Reset would remove a declaration
  (`clearedProperties`; border parents count for border fields). Not editable for no source number
  or a number shared by two live elements; text over the cap shows a message in place of Content,
  and `style: null` keeps Content beside a style-too-long message.
- `textState: 'inline'` (fix/rich-text-edit): an element that can be typed in place
  (`inPlaceRuns`, `editTarget.ts`): its own number, text and numbered inline elements
  (`INLINE_EDIT_TAGS`) with visible text that pass `checkTextRuns`, not the page, not in a button
  or form control (`NO_IN_PLACE`), not the design's own editable field. The Inspector shows
  **Edit text** in place of Content. Inline content that fails any of these is `'mixed'`, so
  Edit text never shows where it would do nothing.

### Typing in place

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome (Inspector, EditState)
  participant F as Frame runtime (inlineEdit.ts)
  participant H as Host
  participant D as Disk
  alt double-click
    U->>F: dblclick on 'plain' or 'inline' text (inPlaceTarget walks up from a link to its sentence)
    F->>C: cd:pick {..., edit} (the target, picked first)
  else Edit text
    U->>C: Edit text (Inspector)
    C->>F: cd:edit-text {sourceNumber} (iframe focused first)
  end
  F->>F: snapshot runs + clones, contenteditable="plaintext-only", focus, caret
  U->>F: typing (design listeners silenced inside; pick rect re-posted)
  alt Esc
    F->>F: restore clones, nothing sent
  else Enter, press outside, blur, cd:mode, a chrome pick message, another cd:edit-text
    F->>F: flatten strays, typed U+00A0 to space, read runs, drop contenteditable
    F->>C: cd:text-commit {sourceNumber, runs, liveRuns} (key port, only when changed)
    F->>C: cd:pick {..., repost} (refreshed)
    C->>H: artboard:edit {field: 'inline', runs, liveRuns} (the 9e queue)
    H->>D: editInline → updateArtboard (9c)
    H->>C: artboard:edited {..., removed?}
    opt removed > 0
      C->>F: reloadFrame, then cd:pick-source {sourceNumber} on cd:ready
    end
  end
```

## Edit fields + save (9e)

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome (Inspector, EditState, CanvasState)
  participant F as Frame runtime
  participant H as Host
  participant D as Disk
  U->>C: focus any inspector control (.body focusin → handleFieldFocus, 9i)
  C->>F: cd:pick-refresh
  F->>C: cd:pick {..., edit, repost: true} (describeContent, selector reused, sequence kept)
  U->>C: first input in a text box or the colour picker
  opt the element has other open drafts (9i)
    C->>C: #endOtherDrafts: a valid one saves first (enqueueEdit, as below), any other ends silently
    C->>F: cd:edit-apply {baseline} (only a silently ended draft that previewed)
  end
  C->>C: startDraft: key {frameId, sourceNumber, documentVersion}, baseline liveText + style
  C->>F: cd:edit-apply {sourceNumber, text | style} (draftPreview: previewText / setStyleProperty)
  F->>F: Edit mode, exactly one [data-cd-src=N]: textContent (plain only) or setAttribute style
  F->>C: cd:pick (rAF re-post, refreshed edit, repost: true)
  U->>C: Enter / blur (text box), the colour picker closing (once per open), or a new pick of another element
  alt unchanged
    C->>F: cd:edit-apply {baseline} (only if a preview was sent)
  else invalid (applyStyleChanges refusal, over-cap style, control characters)
    C->>C: field error (aria-invalid, Message with the field's own copy, 9i), draft kept
    C->>F: cd:edit-apply {baseline}
  else save
    C->>C: enqueueEdit, then nextSend: one in flight, drop heads whose frame left, is a tile or reloaded (NOT_SAVED_COPY)
    C->>H: artboard:edit {requestId, frameId, sourceNumber, hash, field: 'text', value, liveText | styles: [{field, value}]}
    H->>D: editArtboard → updateArtboard (9c)
    alt written or same bytes
      H->>C: artboard:edited {requestId, frameId, hash, generation, html, canUndo, canRedo}
      C->>C: adoptEditAnswer (record.hash === base): html, hash, generation, canUndo, canRedo, replacedHashes += base, no reload unless a reload post rebuilt it (13h), send next
      opt a reload post rebuilt the frame from the base while the edit was in flight (13h)
        C->>F: reloadFrame: new blob from the adopted html
      end
      H->>C: canvas:updated (echo: same html and hash): nothing reloads
      opt refresh that read disk before the write
        H->>C: canvas:updated (a replaced hash, older generation): placement only
      end
    else refused
      H->>C: ui:error {requestId, message}
      C->>C: request error (aria-live), waiting saves dropped
      C->>F: reloadFrame: new blob from the latest adopted html
      F->>C: cd:ready
      C->>C: drafts of that frame end
      C->>F: cd:mode {edit}
    end
  end
```

- A draft and its save target the draft's key, never the current pick. In Chromium a click into
  an artboard frame blurs the field (it commits) before the frame's `cd:pick` reaches the chrome;
  a draft still open at a pick of another element commits against its own key (`draftFate`). A
  pick of another element ends an invalid draft with its field's own copy in the request error
  (`invalidDraftCopy`), whether or not the field error was already showing.
- `FrameRecord.html` is the latest known copy; `documentHtml` / `documentVersion` are what the
  iframe was built from, and only they re-run Frame's blob effect. A post whose hash is in
  `replacedHashes` with an older generation is a stale pre-write read; a post with the record's
  own hash keeps the list; any other post is an outside change: it reloads and clears the list.
- An outside change (Agent, editor) reloads the frame as before; open drafts and waiting saves
  for it end with "Not saved: the frame changed. Try again." A refusal's copy wins over that
  copy in the same event. The request error clears on the next commit or a new pick of another
  element and survives a mode switch.
- One `artboard:edit` in flight per panel, no timeout (`ponytail:` in `editRequests.ts`).

## Choices, Reset and Add border (9i)

A choice saves at once, with no draft; Reset and Add border are one save of several changes. All
three share the 9e queue, answer and adopt path, and the 9f undo history.

```mermaid
sequenceDiagram
  participant U as User
  participant I as Inspector (view, Field)
  participant C as Chrome (EditState, CommentPicker, CanvasState)
  participant F as Frame runtime
  participant H as Host (panelEdit, editHistory)
  participant D as Disk
  U->>I: focus a select, a segment button or a section header button
  I->>C: handleFieldFocus (.body focusin)
  C->>F: cd:pick-refresh
  F->>C: cd:pick {..., edit, repost: true}
  alt choice: Weight, Case, Overflow or Border style select, I / U / S, Align
    U->>I: change (select) or click (segment button)
    I->>C: handleStyleChanges([change]) (select: DOM value back to the computed option, a display-only option calls nothing)
  else Reset (any section) or Add border (header button)
    U->>I: click (ignored: detail > 1, an aria-disabled Reset, a held Enter / Space repeat)
    I->>C: handleStyleChanges(action.changes, action.announcement)
  end
  C->>C: #endOtherDrafts: every open draft of the element (valid: saved first, else ended silently)
  C->>C: stylesCommit: applyStyleChanges over pick.edit.style
  alt no editable pick, or result equals the baseline
    C-->>I: false, nothing sent
  else invalid-choice or complex-style (refusal, or over MAX_PICK_STYLE_CHARS)
    C->>C: request error (notSaved, aria-live), nothing sent
    C-->>I: false
  else save
    C->>F: cd:edit-apply {sourceNumber, style}
    C->>H: artboard:edit {requestId, frameId, sourceNumber, hash, styles: [{field, value}, ...]} (#pump, when nothing is in flight)
    C->>C: announcement "Text reset." / "Border added." (Reset, Add border only)
    C-->>I: true (Add border arms the one-shot Width focus)
    F->>C: cd:pick {..., edit, repost: true} (rAF re-post)
    I->>I: keyed re-render: the focused control stays, Width takes focus after Add border
    H->>D: editArtboard → updateArtboard (9c): one write
    H->>H: recordEdit: one undo step (9f)
    alt written or same bytes
      H->>C: artboard:edited {requestId, frameId, hash, generation, html, canUndo, canRedo}
      C->>C: adoptEditAnswer, no frame reload unless a reload post rebuilt it (9e, 13h)
      opt a reload post rebuilt the frame from the base while the save was in flight (13h)
        C->>F: reloadFrame: new blob from the adopted html
      end
    else refused
      H->>C: ui:error {requestId, message}
      C->>F: reloadFrame (the pick drops, the Width focus clears)
    end
  end
```

- Reset sends every field of its section with value `''`: Text / Typography's nine style fields
  (never Content), Appearance's four, Spacing's three (Gap even while hidden), Border's three (the
  edit core then also drops `border` / `border-<side>` parents, 9h). Add border sends
  `border-width: 1px` and `border-style: solid`; the colour stays `currentColor`. An inline
  `font`, `text-decoration` or `background` parent is never removed (`ponytail:` in
  `editInspector.ts`).
- One open draft per element: a new draft (`handleFieldInput`) and every `handleStyleChanges`
  call first end the picked element's other open drafts, a valid one through the 9e save, any
  other silently (its preview reverted, no request error). So no save of the element lands between
  a draft's start and its commit, and no preview restores a stale baseline.
- The `cd:pick-refresh` on focus of any control gives a choice the style a design's script may
  have changed since the pick; the baseline is the latest re-posted `pick.edit.style`, so a second
  choice within one animation frame of a preview can read the state before it (`ponytail:` in
  `Inspector.svelte`; disk always gets exactly what was sent).
- Focus: the header button is always mounted and switches label in place (Reset on Border leaves
  focus on it, now Add border). A re-render that removes the focused field (Gap hidden, the border
  fields gone), or Tab's destination (recorded in the capture phase), hands focus to that
  section's header button. Segment and header buttons ignore a held Enter / Space repeat
  (`ignoreKeyRepeat`).

## Undo / redo (9f)

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome (Inspector, EditState, CanvasState)
  participant F as Frame runtime
  participant H as Host (panelEdit, editHistory)
  participant O as Host outbox
  participant D as Disk
  participant A as Agent / editor
  C->>H: artboard:edit {pageId, …} (9e)
  H->>D: editArtboard → updateArtboard (on the requested page)
  H->>H: recordEdit (same epoch): base onto undo (max 20), redo emptied, keyed by pageId and frameId. Same bytes: nothing
  H->>C: artboard:edited {requestId, frameId, hash, generation, html, canUndo, canRedo}
  alt Undo / Redo button (aria-disabled without the flag: click ignored)
    U->>C: click
  else Cmd/Ctrl+Z (Shift = redo), chrome focus, not a text field or overlay
    U->>C: keydown, capture phase on window: preventDefault, stopPropagation (historyKeyStep: Edit always; Interact / Comment only when the history can step, else the key passes on)
  else Cmd/Ctrl+Z, frame focus
    F->>C: cd:key {undo | redo} (not from editable targets)
    C->>C: forwardedHistoryStep: Edit or Comment mode, sender = history frame, sender holds focus. Else ignored
  end
  C->>C: handleHistoryStep: open drafts commit, enqueueStep. nextSend: one in flight, drop a step whose frame left, is a tile or lost its flag
  C->>H: artboard:history {requestId, pageId, frameId, step}
  alt no requestId
    H->>H: log panelEdit.history, no answer
  else untrusted / no folder / malformed / bad frame id / nothing held / page gone
    H->>C: ui:error {requestId, message}
  else top change is a placement (move or resize)
    H->>D: placeFrame {x, y, width: the change's before (undo) or after (redo), base: the other} (lock)
    alt FRAME_MOVED
      H->>H: forgetAxis place (html changes kept)
      H->>C: ui:error {requestId, message: history cleared}
    else written
      H->>H: recordStep: the change moves between undo and redo
      H->>C: artboard:placed {requestId, frameId, canUndo, canRedo}
      C->>C: flags, announce "Undone / Redone in <frame>.", no reload
      H->>O: refreshPanel → canvas:updated with the placement
    end
  else top change is html
    H->>D: updateArtboard {html: the change's before / after, baseHash: the other's} (lock, compare, write html + meta)
    alt conflict
      H->>H: forgetAxis html (place changes kept)
      H->>C: ui:error {requestId, message}
    else missing file (either kind)
      H->>H: forgetHistory
      H->>C: ui:error {requestId, message}
    else busy / disk error
      H->>C: ui:error {requestId, message} (history kept)
    else written
      H->>H: recordStep (same epoch): the change moves between undo and redo
      H->>C: artboard:edited {requestId, frameId, hash, generation, html, canUndo, canRedo}
      C->>C: adoptEditAnswer, announce "Undone / Redone in <frame>."
      opt the adopt applied
        C->>F: reloadFrame: new blob from the restored html
        F->>C: cd:ready
        C->>F: cd:mode {edit} (the pick drops, the history frame stays)
      end
    end
  end
  D-->>H: watcher (200 ms)
  H->>O: postSnapshot
  O->>O: keepUnchangedHistories {pageId, frames}: per axis, a held hash / placement keeps, any other (or hash '') forgets that axis, other pages untouched
  O->>C: canvas:updated (pageId, frames + canUndo, canRedo read for that page at send)
  H->>C: comments:updated (via the outbox)
  A->>D: update_artboard / editor save
  D-->>H: watcher
  H->>O: postSnapshot
  O->>O: keepUnchangedHistories: unknown hash on that page, forget
  O->>C: canvas:updated (canUndo false, canRedo false): the frame reloads as today
```

- History lives in extension memory (`editHistory.ts`): per page and frame (`{pageId, frameId}`
  at every function, 10b), up to 20 changes between undo and redo, one stack shared by html
  changes (`before` / `after` whole files) and placement changes (`before` / `after`
  `{x, y, width}`, recorded by `placeFrameFromChrome` after a written `frame:place`, from the
  stored placement since `placeFrame` clamps the width; a `frame:place` that changed nothing
  records nothing). Each step writes one axis. The axes are independent: a conflict or an outside
  change forgets only its axis, a missing frame the whole history. It is cleared on panel dispose and on any
  workspace-folder change (`clearEditHistories`, which bumps an epoch so a request still awaiting
  the lock records nothing). It survives the webview being hidden: the outbox replays
  `canvas:updated` with flags read at send time for the posted page.
- The outside-change rule (`keepUnchangedHistories`) checks only the posted snapshot's page and
  leaves every other page's histories alone, so a page that is not on stage keeps its history until
  the panel closes, and the same frame id on two pages has two histories. It accepts any hash the
  history holds, so a stale refresh (the 9c ceiling) does not wipe it; an outside write that recreates a held state is caught at the next step's
  checked write.
- Undo / Redo act on the frame of the user's last change (`historyFrameId`): the latest accepted
  Edit-mode pick from a frame that holds focus (a pick without focus, e.g. one a design script
  posts, never moves it, F-146), or the frame of the last posted `frame:place` in any mode. It is
  kept after the pick drops and across mode switches, lost on a webview reload. A tile can hold
  placement changes, so a step on a tile is sent too.
- The host trusts the chrome's one-in-flight queue (`ponytail:` in `panelEdit.ts`): two
  overlapping steps after a webview reload can forget a valid history. No data loss.
- The keyboard paths ship only as far as the 9f F5 spike in Cursor allows (the spec records it).

## Comment mode and popover (8f1)

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome (App, CommentPopover)
  participant F as Frame runtime
  participant H as Host (panelComments, outbox)
  participant D as Disk (.vibeboard, open page)
  alt key with chrome focus
    U->>C: c / Escape
  else key with frame focus (not editable; a forwarded key-table row)
    U->>F: c / Escape
    F->>C: cd:key {key: 'mode-comment' | 'escape'}
    Note over C: only from the frame holding focus; ignored while the popover is open
  end
  C->>F: cd:mode {comment | interact} (every live frame)
  U->>F: click (blocked, picked)
  F->>C: cd:pick {..., box, repost: false}
  C->>C: open or retarget the popover, focus the box next frame
  F->>C: cd:pick {..., repost: true} (scroll / resize)
  Note over C: moves the open draft only, never opens one
  H->>C: canvas:updated (the draft's frame at another generation or hash)
  Note over C: the draft is outdated (isDraftOutdated). The popover shows the outdated copy, Add is disabled, the text stays. A click on an element retargets it
  U->>C: ↑ / ↓ (box empty, focus in popover)
  C->>F: cd:pick-parent / cd:pick-child
  F->>C: cd:pick {repost: false}
  U->>C: Enter (box has text)
  C->>H: comment:create {requestId (UUID), pageId, frameId, generation, hash, pick fields, body}
  alt no valid requestId
    H->>H: logged, no answer
  else untrusted, no folder, malformed, or addComment fails (busy, corrupt)
    H->>C: ui:error {requestId, message} (text kept)
  else addComment refuses PICK_OUTDATED (generation or normalized hash differs from disk, nothing written)
    H->>C: ui:error {requestId, message, action: 'reload'} (text kept)
    H->>H: refreshPanel {reload: true} (onPickOutdated)
    H->>C: canvas:updated {..., reload: true}
    C->>F: every iframe frame reloads, past isStalePreWrite
    U->>C: Reload from disk (popover button, shown with action reload)
    C->>H: panel:reload
    H->>C: canvas:updated {..., reload: true} (reloadFromDisk)
  else ok
    H->>D: addComment under withWorkspaceLock
    H->>C: comment:added {requestId}
    C->>F: cd:mode {comment} (pick cleared, popover closed)
    H->>D: readComments
    H->>C: comments:updated {comments}
  end
  U->>C: Escape in popover (mode stays)
  C->>F: cd:mode {comment} (pick cleared, focus to frame)
  U->>F: Escape again
  F->>C: cd:key {escape}
  C->>F: cd:mode {interact}
```

- An answer whose `requestId` is not the pending one is ignored; Cancel is disabled while a save
  is pending. Toggling the mode drops the draft, so a late answer finds nothing.
- An Agent edit reloads the frame and drops the pick; the popover keeps its text and greys out
  the parent and child buttons. The draft holds the frame's generation and hash from its pick
  (13h): while the committed record of its frame has another one, the popover shows the outdated
  copy (`PICK_OUTDATED_MESSAGE`, over any earlier error answer) and Add is disabled; a click on an element retargets it. A change
  to another frame, or a title-only update, never does. A saved draft restores its hash; one
  without a valid hash restores as outdated.
- The host still refuses a stale pick (`addComment`: generation or normalized hash differs,
  `PICK_OUTDATED`). Its `ui:error` carries `action: 'reload'` and is followed by a reload refresh;
  the popover shows **Reload from disk**, which posts `panel:reload` (no answer; the reload
  `canvas:updated` is the reply). `error` and `errorAction` are never saved in webview state.
- A forged `cd:key` from a design script cannot discard a draft, and a forged window `cd:pick`
  cannot retarget it (F-415: the chrome acts only on the key port's pick).
- After Add, the new comment's pin arrives with that `comments:updated` (8f2, next section).

## Pins (8f2)

```mermaid
sequenceDiagram
  participant D as Disk (.vibeboard, open page)
  participant H as Host (panelComments)
  participant C as Chrome (App, Pins)
  participant F as Frame runtime (pinAnchors)
  Note over D,H: watcher refresh, comment:create success, panel opened or shown
  H->>D: readComments (pages/<id>/comments.json + pages/<id>/artboards/id.html)
  Note over H: parse cached by HTML text, matches within 200 ms, then null flags
  H->>C: comments:updated {comments[ + stale|null, targetMissing|null ], error?}
  C->>F: cd:anchors {anchors[{id, selector}]} (every live frame, [] with no element comments)
  alt from a sender other than the captured parent, or any bad entry
    F->>F: message dropped
  else empty list
    F->>F: observers off, pending measurement cancelled
  else non-empty list
    F->>F: ResizeObserver, MutationObserver, scroll, resize, transitionend, animationend
  end
  F->>C: cd:anchor-rects {anchors[{id, box|null, visible|null}]} (forced once per cd:anchors)
  loop any trigger, one measurement per animation frame
    opt a target moved more than 0.5px, or a null flipped, or the id list changed
      F->>C: cd:anchor-rects {all anchors}
    end
  end
  alt not a registered iframe, or any bad entry
    C->>C: message dropped
  else valid
    C->>C: store under the sender's frame id (any mode), layoutPins from drawn frames + view
  end
  opt frame reload (cd:ready)
    F->>C: cd:ready
    C->>F: cd:mode {current}
    C->>C: drop that frame's anchors, pins fall back to the stored rect
    C->>F: cd:anchors {that frame's list}
  end
```

- A pin is placed only for a comment on a live iframe frame. Frame-local point: a page comment is
  its fraction of the frame record; an element comment is its fraction of the live `box`, or of
  the stored `rect` until the frame answers or when `box` is `null`.
- A pin is hidden when the live `box` exists and `visible` is `null` or the point is outside it,
  and when the point is outside the frame. A forged `cd:anchor-rects` only moves or hides that
  frame's own pins: it is stored under the sender's id and never draws over a neighbor frame.
- Badge (`pinBadge`): none for a resolved comment, else `missing` (live `box: null` or
  `targetMissing: true`), else `stale`, else `unchecked` (both flags `null`).
- `cd:anchors` is ignored by `commentPicking`, so it never steps an open pick. The pin layer is
  `inert` while a draft is open, so a click there picks the element under it.
- A pin click opens `CommentThread` with no message to the host. Escape or Close returns focus to
  the pin. The thread closes when its comment or pin goes away, or a draft opens; focus inside it
  then moves to the stage viewport. One `$effect.pre` in `PinThread` closes it whenever `pins` no longer
  holds it, before it unmounts, so it never stays open while hidden.

## Comments panel (8g)

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome (App, CommentCard in the panel or a pin thread)
  participant H as Host (answerCommentRequest, outbox)
  participant D as Disk (.vibeboard, open page)
  participant M as MCP
  participant A as Agent
  alt Reply
    U->>C: Reply, type, Enter
    C->>H: comment:reply {requestId (UUID), pageId, id, body (trimmed)}
  else Resolve or Reopen
    U->>C: Resolve / Reopen
    C->>H: comment:set-status {requestId (UUID), pageId, id, status: resolved | open}
  end
  Note over C: nothing is sent for blank text, or while this comment has a request pending
  alt no valid requestId
    H->>H: logged, no answer
  else untrusted, no folder, malformed (status sent too), or the write fails (gone, reply cap, corrupt, busy)
    H->>C: ui:error {requestId, message}
    C->>C: reply text kept, error shown inline and announced
  else ok
    H->>D: replyToComment / setCommentStatus (each takes withWorkspaceLock itself)
    H->>C: comment:saved {requestId}
    C->>C: answerAction: reply box emptied but kept open, or the new status announced
    H->>D: readComments
    H->>C: comments:updated {comments, error?}
    Note over C: keepLiveActions, focus kept, then cd:anchors (Pins)
  end
  A->>M: resolve_comment {id, note}, or edit_artboard {resolve} (14d2b: after its write)
  M->>D: withWorkspaceLock: re-read pages/<id>/comments.json, resolved + agent reply, write
  alt already resolved (the user resolved first)
    M-->>A: isError COMMENT_RESOLVED (nothing written); edit_artboard: resolveError COMMENT_RESOLVED, the edit saved
  end
  D-->>H: watcher (pages/<id>/comments.json changed, 200 ms debounce)
  H->>C: ui:status + canvas:updated (identical, no frame reload)
  H->>D: readComments
  H->>C: comments:updated (note as an Agent reply, item under Resolved)
```

- `openArtboardPanel` hands every message that claims `comment:create`, `comment:reply` or
  `comment:set-status` (`commentRequestType`, read before any parse) to `answerCommentRequest`,
  valid or not. It checks the `requestId`, trust, the folder, then a parse whose type must match
  the claim, then writes. `comment:create` takes the same handler and is unchanged on the wire
  (answered by `comment:added`, 8f1).
- The answer is posted before `postPanelComments`, so `comment:saved` arrives before the
  `comments:updated` it causes; a failure posts no refresh. A deleted comment reads "This comment
  no longer exists." (`commentRequestErrorMessage`), never the Agent copy.
- A user Resolve after the Agent's is a no-op that writes nothing and still answers
  `comment:saved`. A reply keeps the status. The host's own write also fires the watcher, which
  posts the same snapshot and list again.
- Chrome: one request in flight per comment, matched only by `requestId`. A `ui:error` is offered
  to both the draft (8f1) and the actions; UUIDs never cross-match. A `comments:updated` without
  `error` drops actions for comments no longer listed; one with `error` keeps them, so typed text
  survives a failed read. A webview reload resets the actions (a lost answer leaves `pending` set
  until then, `ponytail:`).
- The panel and the pin thread render the same `CommentCard`, and actions are keyed by comment
  id, so a reply box open in one is open in the other with the same text. The panel is always
  mounted and renders its list only while open. When an update rebuilds the focused item and focus
  fell to body, it goes back to the same control, but only while the webview has focus.
- Frame heights across a remount (fix, chrome-only): `CanvasState` seeds new records from
  `frameHeights[pageId]` (`readSavedFrameHeights`, parsed into a `Map` of `{ height, hash, width }`
  by `parseSavedFrameHeights`) instead of `PROVISIONAL_FRAME_HEIGHT`, only when the posted `hash`
  matches and `width` is within 1 px (content and width unchanged). After a report or an adopted edit answer
  that `heightSaveNeeded` says changed a record, it saves the page's map (`frameHeightsToSave`:
  each current frame's height whose `measuredHash` is its current hash, at the `measuredWidth` the
  report's `width` says it was measured at; never a frozen guard's).
  Until its first `cd:frame-height` an iframe frame is concealed: opacity 0, no pointer events,
  out of Tab order, never `visibility` on the iframe (a hidden cross-origin iframe is
  render-throttled). Its pins also take `visibility: hidden`. `--cd-frame-reveal` shows both after
  2 s regardless (opacity and visibility only). Nothing new on disk.
- Panel state: the toolbar toggle saves `commentsPanelOpen` (`saveCommentsPanelOpen`) in the one
  webview state record beside `stageView`; each save keeps the other keys. A missing or
  non-boolean value reads as closed. Nothing new on disk.
- Panel widths (13k, chrome-only): `PanelWidthsState` (`panelWidths.svelte.ts`, created once by
  App, so widths span pages) saves `panelWidths: { comments, inspector }` (integer px,
  `savePanelWidths`) in the same record on a handle key step, a moved drag's end or a reset, never
  on a pointer move; `parseSavedPanelWidths` reads each field leniently (out of its `[min, max]`
  or not an integer → that panel's default). `fitPanels` (`panelWidths.ts`) fits the open panels
  into the measured `.workspace` so the stage keeps 320 px (comments yields first, then the
  inspector, never below their mins); yielding never writes. Lost when the panel tab closes
  (13k-D1). No message to the host, nothing on disk.
- Comment UI across a tab switch (fix, chrome-only; 9d renamed the mode key to `mode`, Comment or Edit): one `$effect` saves `mode`,
  `commentDraft` (with its `body`; never a pending one), `openThreadId` and `replyDrafts` through
  `saveCommentUi`, omitting default keys; `saveCommentUi` also drops the pre-9d `commentMode` key. On load `parseSavedCommentUi` drops bad keys one by one.
  Comment mode and reply text come back at once; the draft is held until the first
  `canvas:updated` (`resolveHeldDraft`: back on a live iframe frame, else dropped), the thread
  until its pin is placed (`resolveHeldThread`). A restored item takes focus only when nothing else
  has it. No message to the host.
- Click to jump is chrome-only, with no message to the host or a frame. The target chip of a
  comment on a live iframe frame runs `jumpTarget` from the frame's latest `cd:anchor-rects` (else
  the stored rect), then `jumpStageView` (keeps the zoom, zooms out only to fit) through
  `commitStageView`, which clamps and saves `stageView`. `Overlay` draws the `data-cd-flash`
  outline for `JUMP_FLASH_MS` (1.5 s), following pan, zoom and later `cd:anchor-rects`. Nothing
  scrolls inside the frame.

## Copy for Agent (8h)

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome (App + commentsPanel.ts rules, CommentCard / CommentsPanel)
  participant H as Host (answerCommentRequest)
  participant CB as vscode.env.clipboard
  participant D as Disk (pages/id/comments.json)
  participant A as Agent chat
  U->>C: Copy for Agent (panel card or pin thread) / Copy N open comments for Agent
  alt any copy pending (copyPending), anything pending on that comment, or N = 0
    C->>C: nothing posted (button aria-disabled)
  else
    C->>H: comment:copy {requestId (UUID), pageId, id} / comment:copy-open {requestId, pageId}
    alt no valid requestId
      H->>H: logged, no answer
    else untrusted, no folder, malformed, gone id, zero open, clipboard rejects
      H->>C: ui:error {requestId, message}
      H->>C: comments:updated (refresh)
    else
      H->>D: getComment / listComments {status: open} (no lock)
      H->>CB: await writeText(singleCommentPrompt / openCommentsPrompt)
      H->>D: markCommentsSent(ids) (takes withWorkspaceLock, open → sent only)
      alt mark throws (busy, corrupt)
        H->>C: ui:error {requestId, COPIED_NOT_MARKED}
        H->>C: comments:updated (refresh)
      else
        H->>C: ui:copied {requestId, count}
        H->>D: readComments
        H->>C: comments:updated
        D-->>H: watcher (only when a comment changed): ui:status + canvas:updated (identical) + comments:updated
      end
    end
    C->>C: answerAction / answerCopyOpen: "Copied" (or "Copied N comments") for 1.5 s, announcement, or the error linked to its button
  end
  U->>A: paste the prompt by hand
```

- The prompt is built in the host from disk (`commentPrompt.ts`): artboard, version and styles
  never reach the chrome. Both templates are locked word for word and pinned by a literal test.
  Frame-sourced fields (`artboard`, `selector`, `text`) pass `toOneLine` (control, format and
  white-space runs become one space, capped, no lone surrogate); `{text}` also loses its `"`. The
  body keeps its newlines (the user's own text, `ponytail:`).
- The clipboard is written before `markCommentsSent`, so a rejected write marks nothing sent.
  `count` is how many comments moved open → sent: 0 for a re-copy, or when the Agent resolved them
  first (they stay resolved). `markCommentsSent` writes nothing when nothing changed, so a re-copy
  fires no watcher.
- Copy N open comments for Agent lists the open ids in the page's `comments.json` (creation) order. Zero open answers
  "There are no open comments to copy." with no clipboard write. Every copy answer, success or
  failure, is followed by a `comments:updated`, so a stale N corrects itself.
- Chrome: one copy at a time across the panel and threads (`copyPending`), so the clipboard holds
  the prompt of the last answered copy. `ui:copied` matches only a pending copy and never touches a
  reply draft. `comments:updated` never clears the batch's pending request. A lost answer keeps
  every Copy button blocked until a webview reload (the 8g `ponytail:`).

## Frame rename and delete (13l)

- **Rename** (`F2` or a double-click on a frame's label, or the title menu's Rename Frame): the
  label becomes an `<input>`; Enter or a blur while the window has focus submits, Escape cancels
  and focuses the label. An unchanged name sends nothing. `frame:rename` → `parsePageTitle` →
  `placeFrame({ label })` (pins an auto-placed frame where it is). `frame:saved` closes the field
  and shows the name at once (`setFrameLabel`); `ui:error` keeps it open with the copy.
- **Delete** (`Backspace` / `Delete` on a frame stop unless Edit has a pick, or Delete Frame):
  `frame:delete {id, hash}` → `deleteArtboard` under one lock: hash check, strict `canvas.json`
  read, `deleted/frame-<pageId>-<stamp>-<id>/` with `frame.json` (the canvas entry and index,
  `wasActive`, `activeAfterDelete`), then the HTML move (the commit point), the meta move, the
  canvas entry drop and the next active id (first other id, sorted, else `''`). Comments stay
  (`targetMissing`, 13l-D2). `frame:saved {deletionId}` shows the Undo toast; the answering
  `canvas:updated` drops the frame and focus left on its label goes to the new stop or the
  viewport. An empty canvas stays up while its last frame's toast shows.
- **Undo** (the toast's action, 10 s, paused by hover or focus inside, Escape closes it):
  `frame:restore` → `restoreArtboard`: `COPYFILE_EXCL` (never over an artboard made meanwhile,
  `ARTBOARD_EXISTS`), then meta, canvas entry at its old index, the active id when nothing else
  became active, and the bundle removed. Focus goes to the restored label.
- **Agent** `delete_artboard({ artboardId, pageId? })`: the same `deleteArtboard`, no base hash,
  no restore tool (13l-D6); the result names `deletedTo`.
- **Title menu** (13l-D3): each label carries `data-vscode-context`
  `{webviewSection: 'frameTitle', frameId, pageId, preventDefaultContextMenuItems: true}`;
  `webview/context` shows Rename Frame, Delete Frame and Copy Frame Reference (13f2);
  `runFrameTitleAction` checks the ids and posts `frame:action`. One frame request is in flight at
  a time (`FrameActions`). Copy Frame Reference (`copyFrameReference`) posts nothing: it reads the
  label and page title from disk and writes `frame "<label>" (id <id>, page "<page title>")` to the
  clipboard, so it works with no panel and never changes the active artboard.
- **Palette** (13o): with the panel active, Copy Frame Reference runs with no context. It reads
  `listPages().openPageId`, then that page's `listArtboards`, and copies the active frame only when
  `activeSetBy` is `user` and the frame is on the page (the frame last selected: Enter or a click on
  its title, or a pick). Otherwise it shows "Select a frame first: press Enter on its title, then
  run Copy Frame Reference again." and copies nothing. Both paths answer `Copied reference to frame
  "<label>".`

## Frame drag / resize (8c)

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome
  participant H as Host
  participant D as pages/id/canvas.json
  U->>C: drag label / right handle (or arrow nudge)
  C->>C: local preview (frameGesture), Escape reverts
  U->>C: release (or last arrow up)
  C->>H: frame:place {pageId, id, x, y, width, base: {x, y, width}}
  H->>H: parseChromeMessage, refuse if untrusted
  H->>D: withWorkspaceLock: compare base, write
  H->>H: refreshPanel (re-read, a newer refresh posts instead)
  H->>C: canvas:updated
  opt failure (FRAME_MOVED, WORKSPACE_BUSY, corrupt)
    H->>C: artboard:error (held to the next post), preview dropped
  end
```

An Agent `place_frame` takes the same lock. If it lands mid-drag, the next `canvas:updated`
settles the gesture to disk (the Agent wins).

A written `frame:place` records a placement change on the frame's undo stack (Undo / redo (9f));
the frame becomes the history frame, so Cmd/Ctrl+Z (any mode when it can step) or the inspector's
Undo moves it back through `placeFrame` with a checked `base`.

Width by hand is Edit only (15c): the right handle renders and Alt+←/→ matches only in Edit, so
elsewhere the press reaches the frame and Alt+←/→ passes on to the editor. Leaving Edit removes
the handles, and a handle's teardown (`StageGestures.cancelResizeOnRemove`) reverts its running
width change, pointer drag or held Alt+arrow, like Escape: no `frame:place`. Moves and Agent widths
work in every mode.

## Export

`export_artboard` (MCP) and the **Export Handoff** command both resolve the open page (MCP: or the
`pageId` page), then call
`exportArtboard({ page })` in the disk lib. It scans, reads and refreshes that page's files only.

- MCP passes `reuseFresh` (14e): after the scan and the empty-canvas check, it returns the last
  export with `reused: true` and writes nothing when `lastExport` lists `frames`, its id has the
  `makeCanvasExportId` shape, no frame's HTML changed and no frame came or went
  (`compareScannedHandoff`, the cheap check first), and `handoff/<exportId>/` is a real folder
  holding, byte for byte, every file a new export would write now (`buildLeafFiles`: so a layout,
  `tokens.json`, page title or `IMPLEMENT.md` template change writes a new one; a read error counts
  as a difference). Otherwise it exports (`reused: false`). Reuse reads no meta. The panel's Export
  Handoff always writes a new export.

- They write `handoff/<exportId>/` at the `.vibeboard/` root: `IMPLEMENT.md`, `canvas.html`,
  `tokens.json` (from the root `tokens.json`), `<group>/<id>/index.html`, and `<group>/<id>/assets/`
  (15g1): a byte copy of each `.vibeboard/assets/` file the frame references at the stamper's
  positions, every distinct name read once per export before the reuse check (a missing or refused
  one is logged once and not copied). `canvas.html`'s srcdoc copies carry the image ones as `data:`
  URLs, within one 256 M-unit budget across frames (F-592; the rest stay references) (Chromium refuses `file://` images in a sandboxed srcdoc frame); `index.html` stays pristine. `IMPLEMENT.md` step 2
  (MCP unavailable) names the page's `.vibeboard/pages/<pageId>/artboards/` (10a).
- They record `lastExport` in the page's `pages/<id>/manifest.json`.
- The scan and the leaf writes take no lock. The tail does: under `withWorkspaceLock`, every stale
  frame's HTML and strict meta are re-read and the manifest is re-read before any write. A meta is
  refreshed only if its HTML and meta are unchanged since the scan, and the manifest is written from
  the fresh copy plus `lastExport`; it keeps the stored `activeSetBy` with the stored active id, and
  writes `"agent"` when it fills an empty one (13f2). Only `createArtboard` (`set_artboard`, a new
  page's starter) still writes the manifest unlocked (ponytail in `exportFs.ts`);
  `set_active_artboard` and the panel's `frame:activate` take the lock (13f2).
- `canvas.html` embeds the frame runtime and a preview controller that accepts only
  `cd:frame-height`, `cd:frame-wheel` and `cd:pan` from its own frames (a wheel or a middle-button
  drag scrolls the page). Its one send to a frame is `cd:pan-release`: a trusted middle `pointerup`
  delivered to the viewer goes to the frame that last posted `cd:pan` (F-430). It never sends
  `cd:anchors`, so the runtime's pin observers stay off there.
- `ui:status.handoffStale` compares the current frames with `lastExport`; `export_artboard`'s reuse starts from the same check, then compares the leaf bytes.

## Message contract (shipped)

| Direction | Message | Payload |
|---|---|---|
| chrome → host | `artboard:ready` | none |
| chrome → host | `frame:place` | `{pageId, id, x, y, width, base: {x, y, width}}` |
| chrome → host | `frame:heights` | `{pageId, heights: Record<artboardId, number>}` (13f1: at most 500 entries, finite, `1..MAX_FRAME_HEIGHT`; the host keeps ids on the page and writes `frame-heights.json` without the lock when the bytes differ; no answer, no refresh; the watcher ignores the file) |
| chrome → host | `frame:activate` | `{pageId, id}` (13f2: strict, page-bound, no `requestId`, never answered; a primary-button title click that moved nothing, `Enter` on a focused title, or a new user pick in Edit or Comment; `setActiveArtboard({ setBy: 'user' })` under the lock, and `refreshPanel` (a `canvas:updated` with the new `activeArtboardId`) only when the id or setter changed; a failure is logged only) |
| chrome → host | `comment:create` | `{requestId, pageId, frameId, generation, hash, selector, tagName, text, rect \| null, point, box, styles, isPage, body}` (`styles` 11g2: keys from `COMMENT_STYLE_KEYS`, values `isSafeStyleValue`; an unknown key or unsafe value is malformed, while `comments.json` reads stay lenient; `hash` 13h: required, `isArtboardHash`, the frame record's hash at pick time; `addComment` refuses `PICK_OUTDATED` when the generation or the normalized hash differs from disk) |
| chrome → host | `comment:reply` | `{requestId, pageId, id, body}` |
| chrome → host | `comment:set-status` | `{requestId, pageId, id, status: 'open' \| 'resolved'}` |
| chrome → host | `comment:copy` | `{requestId, pageId, id}` (8h) |
| chrome → host | `comment:copy-open` | `{requestId, pageId}` (8h) |
| chrome → host | `artboard:edit` | `{requestId, pageId, frameId, sourceNumber, hash}` plus either `{field: 'text', value, liveText}`, `{styles: StyleChange[]}` or `{field: 'delete', tagName}` (13m: remove the whole element, its source range and its own line when it stood alone on it; `tagName` the pick's, re-checked against the source; any other key is malformed) or `{field: 'move', tagName, direction: 'earlier' \| 'later'}` (13n1: swap the element's source range with its adjacent element sibling's; `tagName` re-checked; any other key is malformed) or `{field: 'inline', runs, liveRuns}` (fix/rich-text-edit: typing in place; both trees pass `checkTextRuns`; `editInline` in `src/disk/artboardEditInline.ts` rewrites only the changed gaps between and inside the kept inline elements, `liveRuns` must equal the source runs, else `text-changed`; an inline element emptied of its text is removed; anything else refused `not-inline-text`) or `{field: 'move', tagName, targetNumber, position: 'before' \| 'after'}` (13n2, a drop: move the element to before or after the element sibling numbered `targetNumber`, the run between them rotating and the gaps staying; `targetNumber` the `sourceNumber` integer rule; `direction` together with `targetNumber` is malformed), `StyleChange` `{field, value}` with `field` in `EDIT_STYLE_FIELDS` (9c; `styles` 9h: 1..`EDIT_STYLE_FIELDS.length` distinct fields set or cleared together, one write and one undo step; a message with the text fields and `styles` is malformed, 11g2; the pre-9h single-style shape is malformed; sent by the Edit-mode inspector since 9e, one in flight per panel; a choice sends one change, a section Reset or Add border several, 9i) |
| chrome → host | `artboard:history` | `{requestId, pageId, frameId, step: 'undo' \| 'redo'}` (9f; the inspector's Undo / Redo or Cmd/Ctrl+Z; one in flight per panel, shared with `artboard:edit`) |
| chrome → host | `page:open` | `{requestId, pageId}` (10d; `openPage`, no write when already open) |
| chrome → host | `page:create` | `{requestId}` (10d; `createPage`: `page-<n>`, "Page <n>", default artboard, opened) |
| chrome → host | `page:rename` | `{requestId, pageId, title}` (10d; `renamePage`: trim, 1–80 chars, no control chars, duplicates allowed; `title` over `MAX_PAGE_TITLE_CHARS * 4` chars is malformed at parse) |
| chrome → host | `page:delete` | `{requestId, pageId}` (10d; listed-page pre-check, last-page check, the host's native modal, then `deletePage`: index first, folder to `deleted/<id>-<stamp>/`) |
| chrome → host | `frame:rename` | `{requestId, pageId, id, label}` (13l; `label` the raw draft, over `MAX_PAGE_TITLE_CHARS * 4` is malformed; `parsePageTitle` then `placeFrame({ label })`: the canvas label only, 13l-D1) |
| chrome → host | `frame:delete` | `{requestId, pageId, id, hash?}` (13l; `hash` the frame's posted hash, absent only for a frame posted with `''`; `deleteArtboard` under one lock: a stale hash is a conflict, nothing moved; then `forgetHistory`) |
| chrome → host | `frame:restore` | `{requestId, pageId, deletionId}` (13l; `deletionId` matches `DELETED_FRAME_NAME_PATTERN`; `restoreArtboard`, never over an existing artboard) |
| chrome → host | `panel:reload` | none (13h; the popover's Reload from disk; not a request: no `requestId`, no `pageId`, no answer; handled whatever the trust state; runs `reloadFromDisk`, the same as the **Vibeboard: Reload from Disk** command) |
| chrome → host | `panel:go-to` | none (13g2; `G` in the chrome, or Cmd/Ctrl+Shift+O / `G` forwarded from an Edit or Comment frame; not page-bound, no answer; runs `runGoTo`, which owns the folder and trust checks) |
| chrome → host | `start:action` | `{action: 'connect' \| 'copy-prompt' \| 'tour'}` (13p; fire-and-forget, runs one command) |
| chrome → host | `clipboard:read` | `{requestId}` (15d; not page-bound; the host reads only in a trusted workspace, while the panel is the focused editor (`isArtboardPanelFocused`) and once the workspace allowed paste (`createPasteConsent`: the first request shows the native "Let frames paste from your clipboard?" modal and answers `null` at once; Allow Paste is stored in VS Code `workspaceState` under `PASTE_ALLOWED_KEY`, a Cancel holds until the window reloads, one prompt at a time), else answers `null` without reading; posted by the bridge for a `cd:paste-request` on a frame's key port; a malformed one is dropped and the chrome's 5 s timeout pastes nothing) |
| chrome → host | `asset:read` | `{requestId, name}` (assets fix; not page-bound; `name` ≤ 1024 characters, the path under `.vibeboard/assets/` from `assetName`; claimed by `isAssetReadAttempt` before the parse, so a malformed one is still answered; `readAsset` re-checks the name, type, symlinks and size; a frame asks for at most `MAX_FRAME_ASSETS` distinct files, a count, not bytes) |
| host → chrome | `canvas:updated` | `{pageId, activeArtboardId, generation, cspNonce, frames[], pages[], reload?}` (`reload` 13h: `true` only on the post of a refresh started with `reload` (Reload from Disk, `panel:reload`, a `PICK_OUTDATED` answer) or of the refresh that superseded it; the chrome then reloads every iframe frame, even an unchanged one, past `isStalePreWrite`, and clears each record's `replacedHashes`; any other value is rejected; `pageId` 10b: the page the snapshot was read from, `''` when no page resolved, else a valid page id; each frame's `html` is the disk HTML with host-added `data-cd-src="N"` numbers, 9a; each frame's `hash` is `hashHtml` of the disk HTML, `''` when unreadable, 9c; each frame's `canUndo` / `canRedo` is read from the undo history when the outbox sends, 9f; `pages` 10d: required, `[{id, title, updatedAt}]` in `project.json` order, `updatedAt` ISO 8601 or `null` when unreadable, `[]` when no page resolved or the list read failed; 11g2: one bad frame or page entry rejects the whole message; frame `x` / `y` any finite number, `width` `MIN_FRAME_WIDTH`..`MAX_FRAME_WIDTH`, `generation` an integer ≥ 0) |
| host → chrome | `artboard:error` | `{message}` (safe copy; a missing or non-string `message` is rejected, 11g2) |
| host → chrome | `ui:status` | `{mcpAvailable, handoffStale, agentStatus}` (`agentStatus`, 13p: `{editor, connected}` or `null`, from the sidebar's status store through `panelAgentStatus`; `null` before the MCP report and outside a trusted folder; kept across panel close like `mcpAvailable`) |
| host → chrome | `comments:updated` | `{pageId, comments[], error?}` (`pageId` 10b: as on `canvas:updated`, `''` always with no comments; each comment has `stale` and `targetMissing`, `true`, `false` or `null` = unchecked, both required; 11g2: each comment is checked field by field with the `comments.json` rules (`commentFields.ts`), and one bad entry rejects the whole message) |
| host → chrome | `comment:added` | `{requestId}` |
| host → chrome | `comment:saved` | `{requestId}` (answer to `comment:reply` / `comment:set-status`, posted before the `comments:updated` it causes) |
| host → chrome | `ui:copied` | `{requestId, count}` (answer to `comment:copy` / `comment:copy-open`; `count` = comments moved open → sent; posted before the `comments:updated` it causes) |
| host → chrome | `artboard:edited` | `{requestId, frameId, hash, generation, html, canUndo, canRedo}` plus optional `lostComments` (13m: only on a written delete's answer, when `comments.json` was read and the count finished within `CHECK_BUDGET_MS`: open, non-page comments of that frame whose selector matched the deleted element or something inside it) and optional `movedTo` (13n1: an integer >= 0, the moved element's source number in the new document, on every successful move answer, same bytes included; absent on every other answer) and optional `removed` (fix/rich-text-edit: an integer >= 0, the numbered elements an inline save dropped, descendants included; the chrome reloads the frame and re-picks the target when it is above 0) (9c answer to `artboard:edit`, 9f also to `artboard:history`; `html` = the tagged copy the echo will post; the chrome adopts it without a reload, 9e, and reloads the frame after a step, 9f) |
| host → chrome | `artboard:placed` | `{requestId, frameId, canUndo, canRedo}` (fix/undo-for-frame-moves-and-resizes: the answer to an `artboard:history` step of a placement change; the host wrote `canvas.json` through `placeFrame` with the history's placement as `base`, then starts `refreshPanel`; the chrome ends the request, takes the flags, announces the step and reloads nothing: the placement arrives in that refresh's `canvas:updated`) |
| host → chrome | `clipboard:text` | `{requestId, text}` (15d; the one answer to `clipboard:read`: the clipboard's plain text from `vscode.env.clipboard.readText`, or `null` when untrusted, unfocused or not yet allowed, on a failed read (logged as `panel.clipboard`) or past `MAX_PASTE_CHARS`; answer path, never held; the bridge consumes every one, matched or not, and a request unanswered after 5 s pastes nothing (the frame still gets an empty `cd:paste-text`)) |
| host → chrome | `asset:loaded` | `{requestId, dataUrl}` (assets fix; the one answer to `asset:read`: a `data:` URL, or `null` for untrusted, no folder, malformed or refused, logged as `panel.asset`, never a `ui:error`; answer path, never held; the bridge consumes every one, matched or not, and a request unanswered after 30 s resolves as missing) |
| host → chrome | `page:saved` | `{requestId}` (10d answer to any `page:*`, a cancelled delete modal included; posted before the refresh it causes, never held or replayed) |
| host → chrome | `frame:saved` | `{requestId, deletionId?}` (13l answer to any `frame:*`; `deletionId` only on a delete's; posted only while ready, never held or replayed) |
| host → chrome | `frame:action` | `{pageId, frameId, action: 'rename' \| 'delete'}` (13l; the title menu's command; not an answer but rides the answer path: only while ready, else dropped; the chrome drops another page's or a gone frame's) |
| host → chrome | `panel:reveal-frame` | `{pageId, frameId}` (13g2; Go to's frame jump; strict; held while not ready, latest wins, sent once after view, status and comments; the chrome applies it after its page's first committed view, drops it on arrival for a page that is not staged, when another page stages, or when the frame is not on the page) |
| host → chrome | `panel:command` | `{command: 'fit-all' \| 'mode-interact' \| 'mode-edit' \| 'mode-comment' \| 'comments-panel' \| 'copy-open-comments' \| 'shortcuts'}` (13g2; a palette command; not an answer but rides the answer path: only while ready, else dropped; dropped on the `''` page; runs what its key runs only when the key's rule holds; copy opens the comments panel first) |
| host → chrome | `ui:error` | `{message, requestId?, action?}` (safe copy; `action: 'reload'` 13h only on a `PICK_OUTDATED` answer to `comment:create`, which the host follows with a reload refresh; the popover then shows **Reload from disk**) |
| frame → chrome | `cd:frame-height` | `{height, width}` |
| frame → chrome | `cd:frame-wheel` | `{deltaX, deltaY, ctrlKey, x, y}` (frame-local CSS px) |
| frame → chrome | `cd:pan-capture` | `{active}` boolean on the current document’s private key port only. A trusted middle press registers the frame for moves outside its iframe. Release, lost capture, cancellation or lost buttons end registration. |
| frame → chrome | `cd:pan` | `{deltaX, deltaY}` (chrome CSS px, drag-pan sign, from a middle-button drag in the frame) |
| frame → chrome | `cd:ready` | none, or `{url}` (13m, F-447: the runtime's `location.href`, a string of at most 2048 units; a forged one may omit it); transfers one `MessagePort`, the runtime's key port (`runtime.ts` posts it before any design script; `hostBridge.svelte.ts` takes it only when `url` is the blob URL `Frame.svelte` armed the iframe with right before it set `src`, once per arm; any other `cd:ready`'s port is ignored; only a port-only `cd:key` (`PORT_ONLY_KEYS`), a `cd:drop`, a `cd:text-commit`, a `cd:pan-capture` or a `cd:pick` is accepted on it (`isPortOnlyMessage`), parsed by `parseFrameMessage`; a `cd:pick` on it waits for its window twin, F-415; F-500: from the moment `Frame.svelte` starts stamping a new document until it arms the port (`disarmKeyPort`), the old document's port is closed and its window posts are dropped) |
| frame → chrome | `cd:hover` | `{rect \| null}` (frame-local CSS px) |
| frame → chrome | `cd:pick` | `{selector \| null, tagName, text, rect \| null, point, box, styles, isPage, repost, edit?}` (selector from finder inside the frame; `point` relative to the target's box, `box` its unclipped size; `repost` true for a scroll or resize re-post; `edit` `{sourceNumber \| null, sharedNumber, textState, text, style \| null, computed}` only in Edit mode, 9d; `style` `''` when absent, `null` only over the cap, 9e; `textState` `'plain' \| 'inline' \| 'mixed' \| 'elements' \| 'too-long'` and `computed` (the edit target's computed value per `EDIT_STYLE_FIELDS` key, empty and unsafe values omitted), 9h; F-415: the runtime posts each pick on the window and on its key port; the chrome acts only on the port copy, released when the equal window copy (its twin, after the click's focus change) arrives or the next port pick comes; a window copy's content is never used, so a design's forged window `cd:pick` changes no pick, inspector, draft, Undo target or active frame; F-500: a delete or move is refused while the frame's new document is stamped) |
| frame → chrome | `cd:key` | `{key: FrameForwardId}` (13g1: a key table row id from `FRAME_FORWARD_IDS`, `src/webview/frame/forwardKeys.ts`: `mode-interact`, `mode-edit`, `mode-comment`, `comments-panel`, `fit-all`, `zoom-selection`, `zoom-100`, `zoom-in`, `zoom-out`, `next-frame`, `prev-frame`, `shortcuts`, `undo`, `redo`, `escape`, `go-to`, `element-delete` (13m, Edit only: Backspace / Delete), `element-move-earlier` / `element-move-later` (13n1, Edit only: Alt+↑ / Alt+↓); the three port-only keys (`PORT_ONLY_KEYS`: `element-delete`, `element-move-earlier`, `element-move-later`) are sent only for a trusted keydown, only over the frame's key port, and the bridge drops them from a window `cd:key`; frame focus, not from an editable origin, never while composing, on a repeat only for rows that allow it, and only the rows the frame's current mode forwards (an Interact frame: `mode-comment` and `escape`); in Edit and Comment the design is blocked from a forwarded key other than undo / redo. The chrome acts only when the sender holds focus and the current mode is in the row's forwarded set, and ignores every `cd:key` while the add-comment popover is open) |
| frame → chrome | `cd:drop-indicator` | `{rect \| null, refused}` (13n2, Edit mode only; window `postMessage`, geometry only: `rect` is the drop line in frame-local CSS px, zero thickness on the drop axis, clamped and limited to the target's visible extent, `null` clears it; `refused: true` only with `rect: null`, once per drag whose siblings' visual order CSS decouples from the source order, and the chrome then shows `DRAG_REFUSED_COPY`; a forged one draws a line or shows that copy, nothing else; the chrome ignores it outside Edit mode and clears the line on that frame's `cd:ready`, `cd:drop`, a mode change, a primary chrome-window `pointerup` in Edit mode (`releaseDrop`) and an Edit `cd:hover` from another frame than the pick's (F-481)) |
| frame → chrome | `cd:drop` | `{sourceNumber, targetNumber, position: 'before' \| 'after'}` (13n2, Edit mode only; from `frame/dragMove.ts`, sent only after a trusted primary-button pointer drag of the current pick over 4 screen px and its release, only over the frame's key port; the bridge drops one that arrives on the window; `targetNumber` differs from `sourceNumber`; the chrome acts only when `sourceNumber` is its pick's number and sends the target move `artboard:edit`) |
| frame → chrome | `cd:text-commit` | `{sourceNumber, runs, liveRuns}` (fix/rich-text-edit, Edit mode only; from `frame/inlineEdit.ts` when typing in place ends with changed runs; port-only: only over the frame's key port, the bridge drops one that arrives on the window (`isPortOnlyMessage`); both trees pass `checkTextRuns` (`src/disk/textRuns.ts`): `TextRun = string \| {src, runs}`, canonical, depth at most `MAX_INLINE_DEPTH`, at most `MAX_INLINE_ELEMENTS`, text at most `MAX_EDIT_TEXT_CHARS`, no lone surrogate or refused control; the chrome saves it as `artboard:edit` `field: 'inline'` for the frame whose port carried it, keyed to that frame's `documentVersion` on arrival) |
| frame → chrome | `cd:paste-request` | none (15d; `frame/frameClipboard.ts` on a trusted, non-repeat Cmd/Ctrl+V whose target takes text (`acceptsText`: typing in place, a contenteditable, a writable textarea or text input); port-only: the bridge drops one that arrives on the window (`isPortOnlyMessage`); the bridge answers each one with `cd:paste-text` on the same port, only while it is still that frame's port, with empty text on a failed read or timeout) |
| frame → chrome | `cd:anchor-rects` | `{anchors: [{id, box \| null, visible \| null}]}` (frame-local CSS px; `box` unclipped, `visible` clipped by every ancestor whose overflow is not visible (html and body excluded) and the frame viewport; `box: null` requires `visible: null`) |
| chrome → frame | `cd:mode` | `{mode: 'interact' \| 'comment' \| 'edit'}` |
| chrome → frame | `cd:pick-parent`, `cd:pick-child` | none |
| chrome → frame | `cd:pick-first` | none (13g1, Enter on a frame stop in Edit or Comment, after the chrome focused the iframe; the frame picks its first rendered element, else the page, and answers `cd:pick` with `repost: false`; ignored in Interact) |
| chrome → frame | `cd:pick-source` | `{sourceNumber}` (13m, Edit mode only; sent on the frame's next `cd:ready` after an adopted undo of the latest element delete or move, or after a written move with `sourceNumber: movedTo` (13n1), while the frame's hash is still the answer's; the frame picks the one element with that `data-cd-src` and answers `cd:pick` with `repost: false`; none or several: nothing) |
| chrome → frame | `cd:anchors` | `{anchors: [{id, selector}]}` (the frame's element comments, every status; replaces its previous list) |
| chrome → frame | `cd:pick-refresh` | none (9e, Edit mode only; sent when focus enters any inspector control, 9i; the frame re-describes its pick, selector reused, and re-posts it with `repost: true`) |
| chrome → frame | `cd:edit-apply` | `{sourceNumber, text}` or `{sourceNumber, style}` (9e, Edit mode only; the live preview of the one element with that number; display only) |
| chrome → frame | `cd:edit-text` | `{sourceNumber}` (fix/rich-text-edit, Edit mode only; the Inspector's **Edit text**, after the chrome focused the iframe; the frame starts typing in place in the one element with that number when it can, the caret at the end of its text; exactly these two keys) |
| chrome → frame | `cd:pan-move` | `{x, y, screenX, screenY, time}` finite numbers on the private port only. A trusted held mouse move outside the capturing iframe carries the point relative to the iframe in chrome CSS px, raw screen coordinates and the event time. The frame ignores stale or inactive moves. Only the frame posts pan deltas. |
| chrome → frame | `cd:pan-release` | `{screenX, screenY}` raw screen point from a middle release delivered to the viewport while it was not dragging. Send to the capturing frame or last sender of `cd:pan`, then forget it (F-429, F-436). The handoff viewer uses the last sender (F-430). A trusted relay from the captured parent ends an active pan. Apply a final delta only with a common reference and unchanged scale. |
| chrome → frame | `cd:drop-release` | none (13n2, F-480; extra keys ignored: a primary release the frame never sees, delivered to the chrome instead (over the toolbar, the stage or the iframe element; it ends neither the frame's pointer capture nor its drag). `commentPicker.svelte.ts` `releaseDrop`, on the chrome window's capture `pointerup` (primary button, Edit mode), clears the drop line and sends it to the current pick's frame. F-481: a release over another frame reaches only that frame, and the pick's frame gets no event when the pointer leaves it with the button down (measured in Chromium), so `applyPickMessage` also clears the line and sends it to the pick's frame on every Edit `cd:hover` from another frame (that frame posts its hover at once on a primary press (F-487) and forgets its last hover on a button-down move after a pause of over 100 ms (F-488: a pointer back from another frame with the button down gets no boundary event), so it posts even over an unchanged element; it never re-posts a hover on scroll while its last pointer event had the button down (F-489)); a forged hover only ends a drag; a trusted one from the captured parent ends that frame's element drag with no drop, else it is ignored) |
| chrome → frame | `cd:paste-text` | `{text}` (15d; on the frame's key port only, a string of at most `MAX_PASTE_CHARS`; each answer belongs to the frame's oldest waiting paste; the frame inserts non-empty text with `execCommand('insertText')`, while focus is still on the field it was asked from, and only when no native paste with text happened (a plain browser or the handoff canvas pastes by itself)) |
| chrome → frame | `cd:zoom` | `{zoom, ratio, calibrated}` (15e). Exactly two positive finite numbers and a boolean from the trusted parent only (F-471). The frame clamps stage zoom to its range and screen px per chrome CSS px to 0.2–5. The chrome measures button-free primary mouse travel, seeds the ratio from webview state with DPR freshness, and sends on `cd:ready` and to every live frame on zoom, ratio or freshness changes. Held gestures re-base after a scale change. The frame uses scaled client travel for the reorder threshold and checks the screen coordinate convention for pan. |
| host → sidebar | `sidebar:state` | `{version, mcp: 'registered' \| 'unavailable' \| null, agents[], copySetup, moreAgents[], agentRule: 'found' \| 'missing' \| null, installedSkills[]}` (12f; `installedSkills` required, at most 32 unique ids of 1-32 chars, `[]` unless the folder is trusted and a read landed, an id the card does not know is ignored; `agentRule` 13a, required, `null` unless the folder is trusted and a rule read stored a value; `version` 1-32 chars; `agents` at most 16 rows `{agent, label, status: 'current' \| 'stale' \| 'found' \| 'missing', installUrl?}` with unique `agent` values (a duplicate rejects the whole state) in `AGENT_SPECS` order, `installUrl` an `https://` URL only on a `missing` row; `moreAgents` at most 16 unique labels (1-64 chars) of the agents with no row whose CLI is missing, in `AGENT_SPECS` order, `[]` unless the folder is trusted (12f-D11); the whole state every time, after each store change and on `sidebar:ready`; a malformed state is ignored and the last render stays) |
| sidebar → host | `sidebar:ready` | none (12f; posted once after the listener is attached; the host answers with `sidebar:state`) |
| sidebar → host | `sidebar:open` | none (12f; runs `vibeboard.openArtboard`) |
| sidebar → host | `sidebar:open-window` | none (fix open-in-new-window; runs `vibeboard.openInNewWindow`: the panel opens or is revealed, then, once the panel reports active (a revealed panel waits for its view-state event, 1 s timeout, else logged `panel.newWindow` and not moved; a new panel reports active when created), `workbench.action.moveEditorToNewWindow` moves it into its own window; a rejected move is logged `panel.newWindow` and the panel stays a tab; a press while a move is pending is logged `panel.newWindow` and runs nothing; no folder: exactly Vibeboard: Open, no move) |
| sidebar → host | `sidebar:connect` | `{agent}` (12f; 1-32 chars; runs that agent's Connect command, `actionCommand`; an unknown agent is logged and runs nothing) |
| sidebar → host | `sidebar:copy-setup` | none (12f; runs `vibeboard.copyAgentSetup`) |
| sidebar → host | `sidebar:copy-rule` | none (13a; runs the palette-hidden `vibeboard.copyAgentRule`: `AGENT_RULE_TEXT` plus a newline on the clipboard, then an info message; a clipboard failure is logged `agentRule.copy` and shown) |
| sidebar → host | `sidebar:get-started` | none (13p; runs `vibeboard.getStarted`: the Get started walkthrough, or the README Quick start where the walkthrough command is missing) |
| sidebar → host | `sidebar:install-skill` | `{skill}` (13q; 1-32 chars; runs the hidden `vibeboard.installDesignSkill` with a `DESIGN_SKILLS` id: a new terminal in the trusted folder with the skill's shipped install command typed, never run; an unknown skill is logged and runs nothing) |

This table is the normative message contract; rule 02 keeps only the cross-cutting invariants.
The `pageId` on the 11 page-bound chrome → host rows (`frame:place` through `artboard:history`, and 13l's `frame:rename`, `frame:delete`, `frame:restore`) is required and must pass `isPageId` (10b): a missing or
malformed one makes the message malformed, with that message's existing refusal copy. Answers
(`artboard:edited`, `artboard:placed`, `comment:added`, `comment:saved`, `ui:copied`, `page:saved`, `frame:saved`, `ui:error`) carry no `pageId`.
The `pageId` on `page:open`, `page:rename` and `page:delete` is the target page (it must pass `isPageId`), not the staged page the 11 page-bound requests carry.
Every object on all three channels is a `z.strictObject` (11g2; frame → chrome 11g3): an unknown
key makes the message malformed (an own `__proto__` key in a style map, as in `cd:pick` or
`comment:create`, is dropped by zod, not rejected). Chrome → host parses with `chromeMessageSchema` (`src/host/chromeMessageSchema.ts`):
a failure is refused with that request's copy and logged with the zod issue as `cause`. Host →
chrome parses with `hostMessageSchema` (`src/webview/hostMessageGuard.ts`): a failure is dropped
(the chrome has no log channel). The types in `hostMessages.ts` are inferred from both schemas.
Frame → chrome parses with `frameMessageSchema` (`src/webview/frame/frameMessageSchema.ts`,
chrome-only): a failure is dropped unlogged; the frame → chrome types in `frameMessages.ts` are
inferred from it. Chrome → frame stays the runtime's hand guard `parseChromeFrameMessage`.
Sidebar ↔ host (12f) parses with `parseSidebarState` / `parseSidebarAction`
(`src/webview/sidebar/sidebarMessages.ts`, node-free, value-imported by both sides): every object
strict; a host-side failure is dropped and logged `sidebar.message` with the zod issue as `cause`,
a sidebar-side failure is dropped. No request ids and no answers: each action is a
fire-and-forget command.
If the table and the code disagree, fix whichever is wrong. `frameMessages.test.ts` fails when
this section's `cd:*` names differ from the frame message constants, or its `host → chrome` /
`chrome → host` names differ from the `HostMessage` / `ChromeMessage` types.
