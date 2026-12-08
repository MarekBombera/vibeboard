---
description: Svelte 5 webview chrome - container vs view, runes with one job each, --cd-* design tokens and shared ui/ primitives, a11y, and the chrome owner catalog
globs: **/*.svelte,**/*.svelte.ts,src/webview/**
paths:
  - "**/*.svelte"
  - "**/*.svelte.ts"
  - src/webview/**
alwaysApply: false
---

# Svelte chrome

Chrome (Svelte 5 + Vite, no Kit) renders what the host posts; no MCP, workspace fs or `vscode`. Artboard HTML stays in the sandboxed iframe, never `{@html}` in chrome.

## Svelte MCP: required for every Svelte change

1. **Before writing:** `list-sections`, then `get-documentation` for every matching section; write from the docs, not Svelte 4 memory.
2. **After every edit** to a `.svelte` / `.svelte.ts` file: `svelte-autofixer` on the full file until clean.
3. Claude Code: delegate Svelte edits to `svelte-file-editor`.
4. Never `playground-link` repo files.
5. No MCP (Codex, CI): `npx -y @sveltejs/mcp --help`; never skip the autofixer. If `svelte-check` fails, follow the `vibeboard-build` skill (never weaken lint).

## Container vs view

- **One container** owns the host bridge (`src/webview/hostBridge.svelte.ts`): `acquireVsCodeApi()` once, the `message` listener, validation (unknown or malformed: ignored). Components never `postMessage` or listen for `message`. The sidebar view is a second bundle (`vite.sidebar.config.ts` → `dist/sidebar/`, entry `src/webview/sidebar/main.ts`) with its own one bridge, `sidebar/sidebarBridge.svelte.ts`, held by its container `Sidebar.svelte`.
- **Rules are a third layer.** Logic that decides (transitions, message tables, gesture and geometry math) lives in a pure `*.ts` module with a colocated test; the container holds `$state`, calls the rule, applies the result, does the I/O. Only browser tests catch a rule left in a `.svelte` file. A container past ~300 lines or 2+ jobs extracts its rules first.
- **Views** are props in, callbacks out; only tiny visual state (open, hover, focus).
- No wrapper that only forwards props. A chunky branch (toolbar, banner) is a sibling component; a one-line `{#if}` stays inline.
- Folders: `src/webview/` plus one level, then flat. `src/webview/ui/` is the one shared kit of domain-free primitives used by 2+ surfaces; one-use and comment-specific views stay flat. No barrel. A primitive is added in the change that first uses it.

## Runes: one job each

- `$state` for owned state, `$derived` for anything computed; an `$effect` that copies state is a `$derived`.
- Each `$effect` does one job (subscribe, `vscodeApi.setState`, measure) and returns its cleanup.
- `$props()` with a typed destructure; callbacks are props (`onSelect`), not `createEventDispatcher`. Shared reactive logic: a `*.svelte.ts` module, no store library.

## Styling and a11y

- **Tokens.** `src/webview/ui/theme.css` (numbered sections) is the only reader of `--vscode-*`; it declares the `--cd-*` tokens on `body`, where VS Code puts its theme classes. Components read `--cd-*` only. No hardcoded colour, no CSS framework. Spacing uses `--cd-space-*`; repeated sizes a size token; a tint a named token, never a component `color-mix`. `--cd-accent` is the generic accent. Inside Stage's scaled layer, divide by `--cd-stage-zoom`.
- **No cascade layers:** Cursor's unlayered `_defaultStyles` would beat them; `theme.css`, imported first in `main.ts`, wins by order. Nothing else is global.
- **Component styles:** one scoped `<style>` per `.svelte` file, layout only (grid, gap, position); a look lives in its primitive. Outside `ui/`: no `:focus-visible`, `:disabled`, `[aria-disabled`, `outline: none`, `all: unset` or `:global(`, and no meaning colour on text (`--cd-warning`, `--cd-error`, ...; use `Message` / `Badge`), except the named exemption tables atop `theme.test.ts` (selector plus allowed properties).
- **Reuse primitives** (catalog below); a new look is a new prop, never copied markup. With `pending` the caller says it in words ("Adding…"); a `Button`'s `aria-label` says any count its `count` badge shows. Icons never use `{@html}` or a `data:` mask.
- **CSP:** no `style="..."` attribute in any `.svelte` file; dynamic values use `style:` directives (CSSOM).
- **Guard:** `src/webview/ui/theme.test.ts` fails on a break of the token, colour-literal, control-state, `:global(`, meaning-colour or `style=` rules above, and when the sidebar footer URLs drift from `package.json`. Fix the code, not the guard.
- Native elements first (`<button>`, `<input>`). Keyboard order, ARIA roles and live regions survive every extraction.

## Owner catalog (chrome)

Rule 05's contract: grep before writing a helper, extend the owner, never add a twin, update this list in the same change. "The one X" means no second implementation. Disk constants and the page-id guard `isPageId` come from `src/disk/layout.ts`; style apply and text rules from `src/disk/editValues.ts`.

**State and I/O.**

- `App.svelte` → what spans pages (host bridge, staged page id, status, latest comments, comment draft slot, mode handed on, the one comment-UI save `$effect`, the `PagesMenuState` and page-answer routing, the held `reveal` (13g2): kept only for the staged page); `DesignPage.svelte` → one page under `{#key}`: per-page state classes, toolbar, banners, workspace, live region; `showFrame` (centre, flash, stop, optional focus) for the Agent chip's Show and Go to's held reveal (13g2). Page-switch behavior: system-map "Page-scoped panel (10b)".
- `hostBridge.svelte.ts` → all host I/O; `pageBoundPost(pageId)` is the only place a request gets its `pageId`: `DesignPage` builds the page's one post port and hands it to `CanvasState`, `CommentsState`, `CommentPicker`, `EditState` and `FrameActions`; `postPageRequest` posts a `page:*` as built (its `pageId` is the target page, none added); `postPanelReload` posts `panel:reload` (no `pageId`, no answer); `postStartAction` posts `start:action` (13p empty-state buttons; no `pageId`, no answer); `postGoTo` posts `panel:go-to` (13g2, `G`; no `pageId`, no answer).
- `canvasState.svelte.ts` → frames, the one view write path `commitStageView`, gesture, the one chrome-to-frame send `sendToFrame`, the stage's one tab stop `stopId` / `setStop`, the one frame-reveal path `revealFrame`, the one zoom-to-box `zoomToBox`, the one frame flash `flashFrame` / `frameFlashOutline`, the rename's early label `setFrameLabel` (13l), the one `frame:activate` sender `activateFrame` (13f2: Stage's title click and Enter, the picker's new pick), the frame-started middle drag's owner `handleFramePan` (remembers the frame that last posted `cd:pan`) and `releaseFramePan` (sends `cd:pan-release` to that frame through `sendToFrame`, whatever iframe the misrouted release hit; F-429, F-436).
- `commentsState.svelte.ts` → comments, panel, reply / status / copy requests, the one comment-answer entry `handleAnswer`. `pinThread.svelte.ts` → anchors, pins, open thread, the one focus gate `canTakeFocus`. `commentPicker.svelte.ts` → mode (one setter), hover, pick, add-comment draft.
- `stageGestures.svelte.ts` → `StageGestures`, created once by Stage: frame move / resize by pointer and keyboard, drag pan (button 0 on the empty stage, the middle button anywhere on the stage; one pointer per drag, `#dragPointerId`), the reset of a stale middle-default block (`resetMiddleDefault`, viewport capture phase), `onFramePanRelease` for a middle release it is not dragging (a frame's drag misrouted to the chrome), the stage wheel listener. `inspectorFocus.svelte.ts` → `InspectorFocus`, created once by Inspector: Add border's Width focus, the one section-header focus handoff, the header id `actionId`.
- `sidebar/sidebarBridge.svelte.ts` → `SidebarBridge`, created once by `Sidebar.svelte`: the sidebar's `acquireVsCodeApi()`, its one `message` listener (`parseSidebarState`; invalid: ignored, the last state stays), the latest state, `post`, `sidebar:ready` once. `sidebar/Sidebar.svelte` → the sidebar's container (header, Open, card, footer and their URLs).
- `pagesMenuState.svelte.ts` → `PagesMenuState`, created once by App: all page-menu state (list, open, rename draft, the one in-flight page request, error), the one page-answer rule `handleAnswer`, the switch rule `pageChanged`.
- `agentWork.svelte.ts` → `AgentWork`, created once by DesignPage after `CanvasState` (13b): the page's unseen Agent frames, the seen marking (on screen while the document has focus), the stage chip, `show` / `dismiss`, the saved `agentWork` entry.
- `editState.svelte.ts` → inspector drafts, the one save path for choices / Reset / Add border `handleStyleChanges`, the one-in-flight edit queue, undo / redo, the one live region `announcement`, the one field Escape revert `revertField`, the element delete `handleDelete` and its toast, timer and undo re-pick (13m), the element move `handleMove` (13n1) and the one structural re-pick (`#pendingRepick`, `#lastStructural`: a written move and the undo of the latest delete or move).
- `frameActions.svelte.ts` → `FrameActions`, created once by DesignPage (13l): the frame rename field, the one frame request in flight, the Undo toast and its timer, the focus after a delete or restore.
- `pageKeys.svelte.ts` → `PageKeys`, created once by DesignPage: the page's one key dispatcher (window capture and bubble listeners, a frame's `cd:key`, Enter on a stop, the Escape ladder's rungs 2 and 4-6), the `?` sheet's open state and focus return, the one comments-panel toggle `toggleCommentsPanel` (Shift+C and the panel's close button); `runCommand` runs a palette `panel:command` under its key's rule (`shortcutApplies`; a mode command sets, never toggles) (13g2).
- `panelWidths.svelte.ts` → `PanelWidthsState`, created once by App (13k; widths span pages): the saved side-panel widths, the measured workspace, a running drag, the saved `panelWidths` entry, each panel's handle props `handle`.

**Pure rules** (`src/webview/`):

- `hostMessages.ts` → host ↔ chrome message types, inferred from the two schemas (`FramePlacement`, `UiStatusMessage`; disk and host derive from them, never re-type); `hostMessageGuard.ts` → the host → chrome schema `hostMessageSchema` (`zod/mini`; comment fields from `src/disk/commentFields.ts`), `parseHostMessage` and routing; `savedState.ts` → saved stage view, frame heights, comment UI, agent work, seen pages and panel widths parse.
- `agentWork.ts` → Agent work (13b, node- and DOM-free; the host imports the page rules): the one frame-change rule `frameChanges`, `markFramesSeen`, the chip rule `agentChip`, `agentWorkSuffix`, the page-seen rules `notePages` / `unseenPageIds`, `MAX_SAVED_AGENT_ENTRIES`.
- `frame/frameMessageSchema.ts` → the one frame → chrome schema `frameMessageSchema` (strict `zod/mini`, chrome-only: the runtime never value-imports it), `parseFrameMessage`, `pickFieldsSchema` (cd:pick and the saved draft). `frame/frameMessages.ts` → message constants, frame → chrome types inferred from that schema (pick fields `PickFields`, the geometry shapes `FrameRect` / `FramePoint` / `FrameSize`, frame px and stage px alike), the chrome → frame guard `parseChromeFrameMessage` (`PAN_RELEASE_MESSAGE` included), the one frame → chrome send `postToChrome`, the one comment-id guard `isCommentId`, the one prompt and log line `toOneLine` (also `logStderr` and `logDiskError`), `isFiniteNumber`, the one array-accepting record guard `isRecord`; `stampArtboardHtml.ts` → nonce stamping, `FRAME_CSP`, the start mode on the runtime script (`FRAME_MODE_ATTRIBUTE`).
- `stageGeometry.ts` → stage math, the one on-screen rule `framesOnScreen`, the one wholly-in-view rule `boxWhollyOnScreen`, the one fit-zoom rule `fitZoom`, the one pre-report frame height `PROVISIONAL_FRAME_HEIGHT` (embedded in `canvas.html`); `zoomChoices.ts` → zoom menu, the one zoom key step `stepZoom`; `frameGesture.ts` → drag / resize / wheel steps; `canvasFrames.ts` → frame merge and per-frame updates, the one saved-heights rule `frameHeightsToSave`, the one frame reading order `readingOrder` / `nextFrameId`, the one title split `titleParts`.
- `panelWidths.ts` → side-panel widths (13k): `PANEL_LIMITS`, `STAGE_FLOOR`, the one width rule `fitPanels`, the key step `stepWidth`, the drag step `dragWidth`.
- `commentPick.ts` → `ChromePick`, mode choice, the one counts-in-mode verdict `pickCounts`.
- `shortcuts.ts` → the one key table `SHORTCUTS` (built on `frame/forwardKeys.ts`; drops `forwardOnly` matchers: only the frame matches them, never the chrome matcher, sheet or tooltips), the one matcher `matchShortcut`, the one applies rule `shortcutApplies` (shared by `matchShortcut` and `PageKeys.runCommand`; never write a twin), the Escape ladder `escapeStep`, the resize handle's matcher `matchHandleKey`, every key tooltip `shortcutTitle`, `aria-keyshortcuts` string `ariaKeyshortcuts`, the sheet's rows `sheetGroups` and the Edit hint `hintRows`. Never compare `event.key` for a table row elsewhere.
- `editInspector.ts` → inspector sections; `editDrafts.ts` → draft lifecycle, the one multi-change save rule `stylesCommit`, field error copy; `editRequests.ts` → edit queue; `undoRedo.ts` → the one flag read `canStep`, the undo key rules `historyKeyStep` / `forwardedHistoryStep`.
- `pins.ts` → pin layout, the one live-answer lookup `liveAnchor`, the one comment number `commentNumber`, the one jump-view rule `jumpView`; `commentsPanel.ts` → panel items, the one frame name `frameLabel`, the one count wording `commentsText`; `commentActions.ts` → reply / status / copy actions; `commentPopover.ts` → add-comment draft, the one status-line rule `popoverStatus` (over the module-private `blockedTargetCopy` and outdated-draft rule `isDraftOutdated`), the one saved-draft rule `savedDraft`, the one draft-slot rule `keptCommentDraft`.
- `elementDelete.ts` → the element-delete rules (13m): `deleteRefusal`, `elementLabel`, `deleteToastText`, `repickPanRect`, and the one port-only key test `isPortOnlyKey`.
- `elementMove.ts` → the one element-move rule module (13n1): `moveRefusal`, `moveAnnouncement`.
- `frameActions.ts` → frame rename / delete / Undo rules (13l): the one answer rule `applyFrameAnswer`, `renameNeedsRequest`, `toastTimerRuns`.
- `firstRun.ts` → `STARTER_PROMPT` (the host value-imports it) and the one empty-state rule `firstRunView`.
- `pageStart.ts` → what App hands a page: the one page-change test `isPageChange`, the one start rule `nextPageStart`, the comment-list guard `isPageComments`.
- `pagesMenu.ts` → the one page-row rule `pageRows`, the one menu focus step `nextRowIndex`, the in-flight text `PAGE_REQUEST_PENDING_TEXT`.
- `sidebar/designSkills.ts` → the one shipped design-skills list `DESIGN_SKILLS` (13q, node- and DOM-free; the host value-imports it), `designSkillById`, the one credit text `creditLine`, `githubText`.
- `sidebar/sidebarMessages.ts` → the sidebar ↔ host schemas (strict `zod/mini`, node-free, module-private), their types (`SidebarStateMessage`, `SidebarAgentRow`, `SidebarAction`) and `parseSidebarState` / `parseSidebarAction`; host and sidebar both import it.

**Views** (props in, callbacks out; callbacks named `on*`): `Toolbar`, `Banners`, `Stage`, `Frame`, `Overlay`, `Pins`, `CommentThread`, `CommentsPanel`, `CommentCard` (panel and thread, via `shell`), the one composer `Composer`, `CommentPopover`, `Inspector`, `PinChip`, `TargetRef`, `PagesMenu` (page button and Pages menu; DesignPage renders it into Toolbar's `pagesMenu` snippet), `ShortcutSheet` (the `?` sheet), `FirstRun` (the panel's empty state, 13p), `sidebar/AgentCard` (the sidebar's Connect your agent card; it draws the rows the host computed, never names an agent), `sidebar/DesignSkillsCard` (the sidebar's Design skills card, 13q).

**Frame runtime** (`src/webview/frame/`, inside the iframe; writes the design DOM only via `cd:edit-apply`): `runtime.ts` entry (also the one trusted-key channel: the `MessagePort` its `cd:ready {url}` transfers, taken only for the armed blob URL, 13m; `hostBridge.svelte.ts` owns the chrome side), `forwardKeys.ts` (the frame's half of the key table: `FORWARD_ROWS`, `frameForwardId`, the port-only keys `PORT_ONLY_KEYS`; DOM- and zod-free), `middlePan.ts` (the one middle-button pan, `cd:pan`; ends it on `cd:pan-release`), `commentPicking.ts` (the one rendered-element test `isRenderedElement` / `firstRenderedChild`, the one editable-origin test `isEditableOrigin`), `editTarget.ts` (DOM reads only), `pinAnchors.ts`, `anchorRects.ts`, `pickTarget.ts`, `pickPath.ts`, `selector.ts`.

**Design system** (`src/webview/ui/`, one primitive per job): `theme.css` (tokens, the one `:focus-visible` ring, `.visually-hidden`); `Icon.svelte` + `icons.ts` every icon (`bug` and `notes` are the sidebar footer's, `window` its Open in new window button's); `Button.svelte` every text button (`tone="agent"` on `ghost` only; the `count` badge); `IconButton.svelte` every icon-only button; `PanelHeader.svelte` every side-panel header (title, context, actions, close); `Card.svelte` every sidebar card (section, heading, card look; 13q); `ResizeHandle.svelte` every resize handle (a focusable separator; owns pointer capture and every drag end); `Badge.svelte` + `badge.ts` (`BadgeProps`, for pure modules) every status pill; `Message.svelte` every notice and inline error; `Link.svelte` every link (an `https` anchor, no `target`; its own `:focus-visible`, since the host's `a:focus` outranks the global ring); `Field.svelte` every inspector field (recorded exception to "2+ surfaces": its control-state and meaning-colour styles may live only in `ui/`); `keyRepeat.ts` the one held-key guard `ignoreKeyRepeat`; `Toast.svelte` every toast (an always-present status region; never focuses itself); `Dot.svelte` every unseen-work dot; `EmptyState.svelte` (optional `actions` snippet after `example`), `Avatar.svelte`, `Widget.svelte`.

Inline scripts (`?iife`, `scripts/iifeStringPlugin.ts`): rule 05 (`handoffCanvasHtml.ts`).
