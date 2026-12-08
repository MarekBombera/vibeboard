# Feature: Stage: middle-mouse pan, frame titles, one vocabulary

**From build-plan:** feature 13j
**Build attempt:** 1
**Branch:** feature/stage-middle-mouse-pan-frame-titles-one-vocabulary
**Status:** verified; spec written at `/feature` 2026-12-08, rewritten at `/feature-review-fix` 2026-12-08 (Breaker and Literalist both NEEDS-FIXES; all P1/P2 accepted or adjusted). Baseline `pnpm verify` on `main` `30c6bea`: green (exit 0; lint and types clean over 331 files; 106 test files passed, 1 skipped; 1381 tests passed, 36 skipped; all three builds complete). Bombic chose the default title `'Frame'` (13j-D10, 2026-12-08). Implemented 2026-12-08 (build attempt 1); `/audit` and its re-review done: F-416 to F-438 closed except F-421 (unverified in Chromium, F5). Bombic approved the titles at `--cd-fs-md` with the hover grip and chose F-427's fix (2026-12-08; done, 13j-D12). Pending: the architecture review (`pnpm architecture:reviewed`), then `/complete`.

Plan: `blueprint/reference/0.5.2-quality-of-life-plan.md` § 13j, repo facts § "Pan (LT-9)" and § "Frame titles and naming (LT-10)", decision D9; source spec LT-9 and LT-10 on Notion (https://app.notion.com/p/42d500344e088114a9f6eaabc677aabc). Depends only on 13g1 (merged). Review class: chrome plus one new frame → chrome message (`cd:pan`), so the Message contract and Runtime map sections of the system map change: an architecture review is recorded before `/complete` (plan § Order and dependencies). No MCP tool, argument, error code, host message, disk format or CSP change: one reviewer at `/audit`. The skill changes by one command name in two sentences (Step 4).

## Goal

Three small things that make the stage feel finished. Holding the middle mouse button pans the whole canvas in every mode and over anything on it, frames included. Frame titles read at a glance: larger, full contrast, no icon until you hover or focus them, and long titles keep their endings ("...v3", "...v4"). And what a person reads speaks one language: the product and panel are Vibeboard, the surface is the canvas, the thing on it is a frame; "artboard" stays only in agent-facing names (tool names, arguments, results, the skill's tool prose, `.vibeboard/` paths).

## In scope

1. **LT-9 middle-button pan, chrome side.** A middle-button press on the stage (empty stage, a frame title, a resize handle, a pin) starts the existing drag pan in every mode. Releasing the middle button ends it. No autoscroll, no Linux middle-click paste on the stage, no title activation, no frame move or resize.
2. **LT-9 middle-button pan, frame side.** The frame runtime turns a middle-button drag inside a frame into a new frame → chrome message `cd:pan` (deltas from screen coordinates, pointer capture in the frame), so the stage pans while the pointer is over a frame in Interact, Edit and Comment. The design never sees a trusted middle-button event. The exported `canvas.html` viewer scrolls by `cd:pan` the way it scrolls by `cd:frame-wheel`.
3. **LT-10 frame titles (D9).** Title text larger and `--cd-fg`; no frame icon at rest; the grip shows on hover and keyboard focus; the size text stays, smaller and muted; long titles truncate in the middle. Exact size chosen in the gallery, both themes, contrast measured; Bombic approves.
4. **One vocabulary.** Every user-facing string in the panel, the sidebar, host notifications, panel answers and error banners, `package.json` titles and descriptions, the `.vibeboard/README.md` people line, and every shipped doc that names the open command, says Vibeboard, canvas or frame, never artboard. Tab title `Vibeboard · <page title>`. Command title "Vibeboard: Open" (id `vibeboard.openArtboard` kept). Empty state "No frames yet". Disk errors shown to a person get panel copy by error code; the MCP copy is unchanged. A Vitest guard over the chrome and host strings.
5. **Docs.** README, CONTRIBUTING, the two skill sentences naming the command, rule 08 owner catalog, system map (Message contract, Runtime map, the touched flow prose), CHANGELOG, the architecture review, build plan, Notion version page (13j decisions).

## Out of scope

- MCP tool names, tool arguments, tool descriptions and results, the agent skill's tool prose (only the command name in two sentences changes), the agent rule (`AGENT_RULE_TEXT`), Copy for Agent prompts (`commentPrompt.ts`), `.vibeboard/` layout and file names: the agent contract keeps "artboard" (13j-D7).
- `VibeboardError.message` text in `src/disk/errors.ts` (MCP returns it to the agent; it names tools). The person sees panel copy instead (Step 4, 13j-D9). Exception: the two panel-only strings in Step 4's table.
- Already-written `.vibeboard/README.md` files: written once with `wx` and never overwritten, so existing copies keep "Open Artboard"; only new ones get the new name.
- Code identifiers, CSS classes, icon names (`artboard` icon stays), webview view type `vibeboard.artboard`, `when` clauses, command ids, file names, comments, the architecture diagram (`docs/architecture/diagram.json`; its "Open Artboard" is a source-file label, not UI), CHANGELOG history, archived specs, `blueprint/` plans and rules prose that name the handler.
- Titles that keep a constant screen size at any zoom (they scale with the stage today and still do), a title tooltip, a "middle-drag" row in the `?` sheet (13g1's key table gets no row), a grab cursor while a frame-started pan runs, Space+drag pan.
- The exported `canvas.html` labels' look (12 px grey with ellipsis stays; LT-10 is about the panel).
- Any change to the frame sandbox, either CSP, the key table or the Escape ladder.

## Build loop

`workflow.stepReview: feature`, `checkpointCommits: disabled`: build every step on the branch, run each step's check, present the whole feature for review once; no checkpoint commits; `/complete` makes the one commit. Svelte edits go through `svelte-file-editor` with the Svelte MCP autofixer on each changed `.svelte` / `.svelte.ts` file (rule 08). Iterate browser work on one spec (`vp build -c vite.webview.config.ts`, then `playwright test -c tests/browser stage.spec.ts --grep "<test>"`); the full `pnpm test:browser` once at the end; `pnpm gallery` once after Step 3 (titles changed look). At most 3 mutation probes (Testing). `pnpm verify` green before review.

**Rebase.** If another item lands on `main` before `/implement`, rebase, re-run `pnpm verify` for a baseline and re-read `src/webview/Stage.svelte`, `src/webview/stageGestures.svelte.ts`, `src/webview/frame/runtime.ts`, `src/webview/frame/runtime.test.ts`, `src/webview/frame/frameMessageSchema.ts`, `src/webview/DesignPage.svelte`, `src/host/panelRequestCopy.ts` and `tests/browser/stage.spec.ts`; record any changed name under Notes.

## Build steps

### Step 1. `cd:pan` frame → chrome message and the frame-side middle drag

- `src/webview/frame/frameMessages.ts`: `export const FRAME_PAN_MESSAGE = 'cd:pan';` and `export type FramePanMessage = FrameMessageOf<typeof FRAME_PAN_MESSAGE>;`.
- `src/webview/frame/frameMessageSchema.ts`: add `z.strictObject({ type: z.literal(FRAME_PAN_MESSAGE), deltaX: z.number(), deltaY: z.number() })` to `frameMessageSchema` with a one-line why comment (screen px, drag-pan sign). `zod/mini` `z.number()` rejects `NaN` and `±Infinity`; an unknown key rejects the message (strict).
- `src/webview/frame/middlePan.ts` (new, DOM, zod-free, no value import of the schema; owner: the frame's middle-button pan): `installMiddlePan(host: Window): void` (the parameter is named `host`, and the send is written literally `postToChrome(host, {`, so `runtime.test.ts`'s send count sees it). `runtime.ts` calls it **after the wheel listener and before `installCommentPicking`**. Order matters: in Edit and Comment, `blockWhilePicking` calls `stopImmediatePropagation` on `pointerdown`, `mousedown`, `pointerup`, `mouseup` and `auxclick` at window capture, and `commentPicking`'s `pointermove` hover listener would see a running pan's moves; a listener added after them never sees the press. All listeners on `window`, `{ capture: true }`, trusted events only (`event.isTrusted`; a design's scripted event passes untouched, as in picking). State: `panning: { lastScreenX, lastScreenY } | undefined`.
  - **`pointerdown`, `button === 1`:** `stopImmediatePropagation()` (no `preventDefault()` on `pointerdown`: cancelling it suppresses the compat `mousedown` / `mouseup`, which carry the autoscroll and paste defaults handled below). Then `try { document.documentElement.setPointerCapture(event.pointerId) } catch { /* no capture: the buttons check below still ends the pan */ }` and set `panning` from `screenX`, `screenY`.
  - **`pointermove` with `(event.buttons & 4) !== 0`:** `stopImmediatePropagation()` always (the design and picking's hover never see a move while the middle button is down, even with no pan running, e.g. after a frame reload mid-drag). When `panning` is set: `deltaX = lastScreenX - event.screenX`, `deltaY = lastScreenY - event.screenY`; post `{ type: FRAME_PAN_MESSAGE, deltaX, deltaY }` through `postToChrome` only when either is non-zero; store the new screen point. Screen coordinates, never `clientX/Y`: the iframe moves under the pointer as the stage pans, so client deltas would cancel out. Sign: the pointer moves 80 px left → `deltaX` is +80, the same sign `StageGestures.moveDrag` passes to `handleDragPan`.
  - **`pointermove` with `(event.buttons & 4) === 0` while `panning` is set:** clear `panning` and let the event through (a lost release can never leave a stuck pan).
  - **`pointerup`, `button === 1`:** always `stopImmediatePropagation()` and `preventDefault()`; clear `panning`. **`pointercancel` and `lostpointercapture`:** clear `panning` (no stop). A left-button `pointerup` during a middle drag does not end it.
  - **`mousedown`, `mouseup`, `auxclick` with `button === 1`:** always `preventDefault()` and `stopImmediatePropagation()`. `mousedown` carries the autoscroll default, `mouseup` / `auxclick` the Linux middle-click paste; stopping them also keeps a design's middle-click handler from firing.
  - Every other button and every other event passes through unchanged.
  - `ponytail:` comment: deltas are in screen px; if the editor's zoom level makes screen px differ from the chrome's CSS px the pan runs at that ratio. Upgrade: the chrome scales by the ratio it measures. Checked at F5 (Testing).
- `src/webview/DesignPage.svelte` `handleFrameMessage` (App passes it as `onFrameMessage`): a `cd:pan` branch after the unknown-frame (`frame === undefined`) early return and before `canvas.handleFrameWheel(frame, message)` calls `canvas.handleDragPan(message.deltaX, message.deltaY)` (the one drag-pan path; accepted from any registered frame in every mode). The final fall-through keeps its `FrameWheelMessage` narrowing without a cast.
- `src/disk/handoffCanvasHtml.ts` viewer script: `const panType = ${JSON.stringify(FRAME_PAN_MESSAGE)};` and, next to the wheel branch, `if (data.type === panType && Number.isFinite(data.deltaX) && Number.isFinite(data.deltaY)) window.scrollBy(data.deltaX, data.deltaY);`. The canvas.html snapshot updates on purpose (the embedded runtime grew too).
- Tests:
  - `frameMessageSchema.test.ts` accepts `{type:'cd:pan', deltaX: 80, deltaY: -60}` and rejects an extra key, a string delta and `Infinity`.
  - `runtime.test.ts` ('canvas runtime posts only its frame messages…'): the send count `split('postToChrome(host, {').length - 1` goes from 7 to 8; `FRAME_PAN_MESSAGE` joins the message-type list; an `installMiddlePan(host` marker goes between the wheel-listener marker and `installCommentPicking(host, ` in the call-order list (the order becomes a Vitest check). The no-zod guard and the forbidden-substring guard (`.style`, `.dataset`, `removeAttribute`) cover `middlePan.ts` unchanged. `RUNTIME_SIZE_BUDGET` (45,625) is raised only if the build exceeds it: to the new measured size rounded up to the next 125, the number recorded in the test comment and under Notes.
- [x] **Done when:** `pnpm test` passes the new schema cases, the updated `runtime.test.ts` and the updated `handoffCanvasHtml` snapshot; `vp check` clean. The behaviour is proven in Step 2.

### Step 2. Chrome-side middle pan and the three LT-9 browser checks

- `src/webview/stageGestures.svelte.ts`:
  - `startDrag`: button 0 keeps today's empty-stage rule; `button === 1` starts the same drag from any target whose `pointerdown` reaches the viewport (empty stage, a frame title, a resize handle, a pin; the rename field, widgets and toasts stop `pointerdown` and keep doing so), unless a drag is already running. It records the drag's button (`#dragButton: 0 | 1`) and, for a middle drag, sets `#middleDefaultBlocked = true`. No `preventDefault()` on `pointerdown`. `startFrameGesture` already returns for `button !== 0`, so a middle press on a title or handle never moves, resizes or activates a frame.
  - `moveDrag`: ends the drag when the drag button's bit is no longer in `event.buttons` (1 for button 0, 4 for button 1), else pans as today.
  - `endDrag(event)`: on `pointerup` ends only when `event.button` is the drag's button; `pointercancel` and `lostpointercapture` always end.
  - `blockMiddleDefault(event: MouseEvent)`: when `event.button === 1` and `#middleDefaultBlocked`, `preventDefault()` (propagation continues); on `auxclick` (the last event of the press) it then clears `#middleDefaultBlocked`. `startDrag` also clears it at the start of any press. So a middle press inside the rename field, the composer or a scrollable widget (which never starts a stage drag) keeps its default (paste, autoscroll).
- `Stage.svelte` viewport: `onmousedown`, `onmouseup` and `onauxclick` call `gestures.blockMiddleDefault`. Extend the iframe pointer-events backup rule to `.dragging :global(iframe)` so a chrome-started middle drag that crosses a frame stays with the stage; add `'.dragging': ['pointer-events']` to `GLOBAL_EXCEPTIONS` in `src/webview/ui/theme.test.ts`.
- Browser tests in `tests/browser/stage.spec.ts` (the three LT-9 checks; harness helpers only, boxes and captured messages; each starts from a view that cannot clamp, as the existing drag-pan test does):
  1. `a middle-button drag pans in Interact, over a frame, a title and the empty stage, and stops on release`: for each start point, `page.mouse.down({ button: 'middle' })`, move by (-80, -60) in steps, up; frame `a` moved by (-80, -60) (`expectBoxNear`); no `cd:pick`, `frame:activate` or `frame:place` posted; a move after release pans nothing. For the chrome start points, a chrome `window` bubble listener installed by the test records `defaultPrevented: true` for the `mousedown` and `auxclick` of button 1. For the frame start point, after release a plain move over the frame pans nothing and the frame's design receives it (a `pointermove` counter in the design rises).
  2. `a middle-button drag pans in Edit and Comment, over a frame, a title, a resize handle and a pin`: in Edit and in Comment mode, the same drag from each target pans by the delta; no new pick, no frame move, resize or activation; the mode and any existing pick stay.
  3. `a middle-button drag pans over an element that captures the pointer, and the design never sees the press`: a frame whose script calls `setPointerCapture` on `pointerdown` and keeps two globals: `middleSeen`, incremented by every `pointerdown`, `pointerup`, `mousedown`, `mouseup`, `auxclick` with `button === 1` and every `pointermove` with `buttons & 4`; and `leftDowns`, incremented by `pointerdown` with `button === 0`. A middle drag starting on that element pans the stage by the delta and `middleSeen` stays 0; then, in Interact, a left press on the same element makes `leftDowns` 1.
- [x] **Done when:** the three tests pass on their own (`--grep`), and `stage.spec.ts` passes whole; existing drag-pan, wheel and frame-gesture tests still pass.

### Step 3. Frame titles (LT-10, D9)

- `src/webview/canvasFrames.ts`: `titleParts(text: string): { head: string; tail: string }`, the one middle-truncation rule. First replace each run of control or line-break characters (`/[\p{Cc}  ]+/gu`) with one space (a title may hold `\n` or a tab; `toOneLine` is not reused because its set includes `\p{Cf}`, which would break emoji ZWJ sequences). Then split by grapheme with one module-level `Intl.Segmenter(undefined, { granularity: 'grapheme' })`: `tail` is the last `TITLE_TAIL_GRAPHEMES = 8` graphemes, `head` the rest (`''` when the text has 8 or fewer). Colocated test: `''`, a short title (all tail), "Pricing page with a long name v3" vs "... v4" (tails differ), a title ending in an emoji ZWJ sequence (never split inside it), a space at the split point kept, a title with `\n` and `\t` (one space each run).
- `src/webview/canvasState.svelte.ts` `labels`: add `head` and `tail` from `titleParts(text)`; `text` stays for the aria-label, the rename field and the toolbar.
- `src/webview/Stage.svelte` label markup and styles:
  - Remove the `.label-icon` span (no frame icon at rest). The `.label-grip` span stays first: hidden at rest, shown on `.label:hover` and `.label:focus-visible`. Add `display` to the `'.label'` entry of `CONTROL_STATE_EXCEPTIONS` and drop `'.active .label-icon'` from `ICON_COLOUR_EXCEPTIONS` in `theme.test.ts`. The grip appearing pushes the title right by its width; the gallery review judges this (Notes).
  - `.label-name { display: flex; min-width: 0; overflow: hidden }` (its old `text-overflow: ellipsis` and `white-space` rules go) holding `.label-head` (`flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: pre`) and `.label-tail` (`flex: none; white-space: pre`). `white-space: pre` keeps a space at the split; without it a flex item trims it ("Pricingv3"). The head span renders only when non-empty.
  - Narrow frames: the head shrinks first (to an ellipsis, then nothing); `.label-size` gets `flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: clip` so the size text gives way next; the tail never shrinks, and only if the tail alone is wider than the band does `.label`'s `overflow: hidden` clip it on the right.
  - `.label`: `color: var(--cd-fg)` (full contrast for every title); `font-size` starts at `var(--cd-fs-md)`; the gallery tries `--cd-fs-md` and `--cd-fs-lg` (with `--cd-lh-md` / `--cd-lh-lg`) and keeps the one Bombic picks. Any size must fit the 24 px label band (`FRAME_LABEL_BAND`, unchanged, so placement, `canvas.html` and bounds stay as they are) and the 22 px chip (`--cd-control-h-sm`). The rename input's `font-size` follows the same token, so the text does not jump on rename.
  - `.active` keeps `font-weight: var(--cd-weight-strong)`; its `color` and the hover `color` declarations go (now redundant with `.label`'s). The active frame reads through its title's weight (the accent icon is gone with the icon).
  - `.label-size`: `font-size: var(--cd-fs-xs)`, `color: var(--cd-fg-2)` (muted; `--cd-fg-3` is never text, theme.css).
  - Hover fill (`--cd-bg-hover`) and the focus ring are unchanged.
- Gallery (`tests/browser/gallery/states/stage.ts`): add `title-long` (two frames labelled "Pricing page with a long name v3" and "Pricing page with a long name v4" at 360 px, both endings visible), `title-narrow` (the same two titles on 120 px frames) and `title-focused` (a title focused by keyboard: grip and ring). The existing hover state shows the grip. `gallery.spec.ts` contrast run: add `text('body text (frame title)', '.label-name')`; keep `fg-2 text (frame size)`.
- Existing tests that select `.label-icon` or assert the old icon are updated.
- [x] **Done when** (Bombic approved `--cd-fs-md` and the hover grip, 2026-12-08): `titleParts` tests pass; `theme.test.ts` passes; `pnpm gallery` passes in both themes with the title pair and the size pair each at or above 4.5:1; the shots `title-long`, `title-narrow`, `title-focused` and the hover state go to Bombic, and his approval (with the chosen size) is recorded under Notes before `/complete`.

### Step 4. One vocabulary and the tab title

- String sweep (exact new copy; tests that assert the old copy change with it):

  | Where | Old | New |
  |---|---|---|
  | `package.json` command `vibeboard.openArtboard` title | Open Artboard | Open |
  | `package.json` command `vibeboard.openInNewWindow` title | Open Artboard in New Window | Open in New Window |
  | `package.json` `description` | ...writes live HTML artboards through a local MCP server... | ...writes live HTML frames on a design canvas through a local MCP server... (rest unchanged) |
  | `package.json` `capabilities.untrustedWorkspaces.description` | ...as executable artboard content. | ...as executable design content. |
  | `src/panel/openArtboardPanel.ts` `createWebviewPanel` title | Artboard | Vibeboard (then `Vibeboard · <page title>`, below) |
  | `src/webview/FirstRun.svelte` empty state title | No artboard yet | No frames yet |
  | `src/webview/Toolbar.svelte` no active frame | No artboard | No frame |
  | `src/webview/Frame.svelte` tile title | Empty artboard | Empty frame |
  | `src/webview/canvasFrames.ts` `EMPTY_ARTBOARD_COPY` | Empty artboard file. | This frame's file is empty. |
  | `src/webview/Banners.svelte` | Artboard still loads from disk. | The canvas still loads from disk. |
  | `src/webview/commentPopover.ts` | This artboard has no version yet... | This frame has no version yet... |
  | `src/webview/Inspector.svelte` | ...matched to the artboard file... | ...matched to the frame's file... |
  | `src/webview/sidebar/Sidebar.svelte` | Vibeboard: Open Artboard | Vibeboard: Open |
  | `src/host/panelRequestCopy.ts` (both) | This artboard changed on disk... | This frame changed on disk... |
  | `src/host/hostFs.ts` | ...does not store artboards without a folder. | ...does not store designs without a folder. |
  | `src/host/canvasSnapshot.ts` untrusted | ...preview artboard HTML. | ...preview design HTML. |
  | `src/host/canvasSnapshot.ts` too large | Artboard HTML is too large to preview in the panel. | This frame's HTML is too large to preview in the panel. |
  | `src/commands/goTo.ts` | Run Vibeboard: Open Artboard to start one. | Run Vibeboard: Open to start one. |
  | `src/commands/revealDesignFolder.ts` | ...after the first artboard is saved. | ...after the first frame is saved. |
  | `src/disk/errors.ts` `toSafeArtboardErrorMessage` default (panel-only caller set) | Could not load artboard. Check... | Could not load the canvas. Check... |
  | `src/disk/errors.ts` `EDIT_REFUSED_MESSAGES['too-large']` (panel-only) | This artboard is too large to edit here... | This frame is too large to edit here... |
  | `src/disk/layout.ts` `DEFAULT_ARTBOARD_TITLE` (13j-D10) | 'Artboard' | 'Frame' |
  | `src/disk/layout.ts` `.vibeboard/README.md` people line | open it with Vibeboard: Open Artboard | open it with Vibeboard: Open |
  | `skills/vibeboard/SKILL.md` (two sentences, § first design and § tools unavailable) | **Vibeboard: Open Artboard** | **Vibeboard: Open** |
  | `README.md` (Quick start, sidebar, commands table), `CONTRIBUTING.md` (two F5 steps) | Vibeboard: Open Artboard (in New Window) | Vibeboard: Open (in New Window) |

  The sweep starts from this table; the guard below finds anything it missed, which then gets the same treatment (a user-facing string changes; an agent-facing one goes on the guard's file allowlist with a reason).
- **Panel copy for disk errors (13j-D9).** `src/host/panelRequestCopy.ts` gains `toPanelErrorMessage(error: unknown, fallback?: string): string`: for a `VibeboardError` whose code is in `PANEL_ERROR_COPY` it returns that copy, otherwise `toSafeArtboardErrorMessage(error, fallback)`. Every host path that shows a disk error to a person calls it instead of `toSafeArtboardErrorMessage` / `error.message`: `artboardDisk.ts` (the three calls and `canvasSnapshotErrorMessage`'s error text), `panelComments.ts`, `commentRequestErrorMessage` and the other `panelRequestCopy.ts` fallbacks, and `src/commands/exportHandoff.ts`'s error notification. `PANEL_ERROR_COPY` (one sentence each, no tool names, no ids, no file paths; the full MCP message still goes to the log where these paths already log):

  | Code / class | Panel copy |
  |---|---|
  | `INVALID_ARTBOARD_ID` | This frame's id is invalid. |
  | `CORRUPT_MANIFEST`, `UNSUPPORTED_SCHEMA_VERSION` | This page's frame list can't be read. Check the Output panel: Vibeboard. |
  | `CORRUPT_META` | This frame's settings file can't be read. Check the Output panel: Vibeboard. |
  | `ARTBOARD_EXISTS` | A frame with this id already exists. |
  | `ARTBOARD_NOT_FOUND` (`ArtboardNotFoundError`) | This frame no longer exists. (the existing `EDIT_FRAME_GONE_MESSAGE`) |
  | `ARTBOARD_NOT_FOUND` (`NoArtboardsToExportError`, matched by class first) | No frames to export yet. Ask your agent to make one. |
  | `DISK_ERROR` (any message but frame delete's two person-facing ones; see Notes) | Could not read or write the design files. Check the Output panel: Vibeboard and the folder's permissions. Try again. |
  | `UNSUPPORTED_PROJECT_VERSION` | This design folder was written by a newer Vibeboard. Update the extension. |

  `FIND_NOT_FOUND`, `FIND_AMBIGUOUS` and `conflict` are not mapped: only `edit_artboard` raises the first two, and the panel already maps `conflict` to its own copy. Test in `panelRequestCopy.test.ts`: one instance of every `VibeboardError` subclass in `src/disk/errors.ts` (sample ids `x`, page `page-1`) through `toPanelErrorMessage` has no `/\bartboards?\b/i` and no snake_case tool name (`/\b[a-z]+_[a-z_]+\b/`); a mapped code returns its table copy.
- Tab title: `src/panel/openArtboardPanel.ts` exports `panelTitle({ pageId, pages }: Pick<CanvasSnapshot, 'pageId' | 'pages'>): string`: `Vibeboard · ${title.trim()}` (U+00B7 with a space each side) for the page whose id is `pageId` when its trimmed title is non-empty, else `Vibeboard` (no page resolved, untrusted, no folder, the page missing from the list, an empty or blank title). `createPanelPorts().postSnapshot` sets `currentPanel.title = panelTitle(snapshot)` when a panel exists, before handing the snapshot to the outbox; every snapshot post goes through `refreshPanel` → `postSnapshot`, so a page switch (Pages menu, sidebar, `open_page`, `create_page`) and a page rename retitle the tab on their refresh. A page title is plain text in the tab (VS Code renders no markup). Test in `openArtboardPanel.test.ts` (it already mocks `vscode`): the rule's four cases (open page, no page, missing page, blank title) and that a posted snapshot sets the mocked panel's `title`.
- Guard: `src/vocabulary.test.ts` (next to `zodImports.test.ts`, a static scan like `theme.test.ts`):
  - Files: every non-test `.svelte` / `.ts` under `src/webview/` except `src/webview/frame/`, and under `src/host/`, `src/commands/`, `src/panel/`, plus `src/extension.ts`. File allowlist (agent-facing, with the reason in the test): `src/host/agentConnect.ts` (the agent rule), `src/host/commentPrompt.ts` (Agent prompts).
  - Before matching, drop `/* ... */` and `<!-- ... -->` blocks, whole lines whose first non-space characters are `//` or `*`, and a trailing ` // ...` comment.
  - A hit is `artboard` / `artboards` in any case where the character before is not a letter, digit, `_`, `$`, `.`, `-`, `:` or `/`, the character after is not a letter, digit, `_`, `$`, `-`, `:` or `/`, and the match is not an **all-lowercase** whole quoted token (`'artboard'`, `"artboards"`: an id, icon or class name). `'Artboard'` is a hit. Each hit is reported as `file:line: text`.
  - `package.json`: every string under `contributes`, plus `description` and `capabilities`, except values under the keys `command`, `when`, `id`, `icon`, `enablement` and `keywords`, with `](command:...)` link targets removed first, has no `/\bartboards?\b/i`.
  - Command name: no non-test file under `src/`, `skills/`, nor `README.md` or `CONTRIBUTING.md`, contains `Open Artboard` (`CHANGELOG.md` keeps history).
  - Behaviour cases: `new EditRefusedError(reason).message` for every reason and `toSafeArtboardErrorMessage(new Error('x'))` have no `/\bartboards?\b/i`.
  - Probe: on today's `main` the guard fails, listing at least the table's chrome and host rows (including `openArtboardPanel.ts`'s `'Artboard'`).
- README: its UI prose says frame / canvas (tool names stay); mention middle-button pan where it lists pan and zoom. Keep `keywords` `artboard` (marketplace search; not shown as UI text). CHANGELOG: the command renames go under **Changed** (old and new name, same ids, keybindings keep working).
- [x] **Done when:** `pnpm test` passes `vocabulary.test.ts`, the `toPanelErrorMessage` and `panelTitle` tests and the updated copy tests; `agentSkill.test.ts` still passes; the palette shows "Vibeboard: Open" and "Vibeboard: Open in New Window" with unchanged ids (`package.json` diff); a `pnpm test:browser` run passes with the new copy (first-run, toolbar, sidebar, pages specs updated).

### Step 5. Docs, map and the full run

- `blueprint/context/system-map.md`, from the shipped code only: Message contract row `| frame → chrome | cd:pan | {deltaX, deltaY} (screen px, drag-pan sign; a middle-button drag in the frame, 13j) |`; the Runtime map's `Frames --> Chrome` label gains `cd:pan`; the `Cmds` node says "Open, Open in New Window"; the "Agent edit to live frame" stage-pan paragraph names the middle-button drag (chrome drag and `cd:pan`) next to wheel, `cd:frame-wheel` and the scroll sink; the Export section says the viewer scrolls on `cd:pan` too; the sections that name the command title ("Panel open and handshake", "Agent work awareness") say **Vibeboard: Open**; the "Last verified against code" line (top of the map) gets a 13j entry first. `docs/architecture/diagram.json` is not changed: its frame → chrome edge has no per-message label and the command node's sublabel already says "Open", so no node, edge or region changes and no render; `pnpm architecture:reviewed` only after a real review of the two watched sections at `/complete`.
- `.claude/rules/08-svelte-chrome.md` owner catalog: `stageGestures.svelte.ts` "drag pan (button 0 on the empty stage, the middle button anywhere on the stage)"; `canvasFrames.ts` "the one title split `titleParts`"; frame runtime list gains `middlePan.ts` (the one middle-button pan, `cd:pan`). `.claude/rules/05-single-job.md` host list: `panelRequestCopy.ts` owns the one panel error copy `toPanelErrorMessage`.
- CHANGELOG entry; build plan 13j line checked at `/complete`; Notion version page records 13j-D1..D10.
- Full `pnpm test:browser` once; `pnpm verify`.
- [ ] **Done when** (open until the architecture review at `/complete` and the batched F5 round): `pnpm verify` green (including the architecture gate after the review is recorded at `/complete`); full `pnpm test:browser` green; the F5 checks in Testing done or batched with Bombic's F5 round.

## Files / areas

- Frame runtime: `src/webview/frame/middlePan.ts` (new), `runtime.ts` (+ `runtime.test.ts`), `frameMessages.ts`, `frameMessageSchema.ts` (+ test).
- Chrome: `stageGestures.svelte.ts`, `Stage.svelte`, `DesignPage.svelte`, `canvasState.svelte.ts`, `canvasFrames.ts` (+ test), `FirstRun.svelte`, `Toolbar.svelte`, `Frame.svelte`, `Banners.svelte`, `Inspector.svelte`, `commentPopover.ts`, `sidebar/Sidebar.svelte`, `ui/theme.test.ts`.
- Host and commands: `src/panel/openArtboardPanel.ts` (+ test), `src/host/panelRequestCopy.ts` (+ test), `artboardDisk.ts`, `panelComments.ts`, `hostFs.ts`, `canvasSnapshot.ts`, `src/commands/goTo.ts`, `revealDesignFolder.ts`, `exportHandoff.ts`.
- Disk: `src/disk/handoffCanvasHtml.ts` (+ snapshot), `src/disk/errors.ts` (two panel-only strings), `src/disk/layout.ts` (default title, README people line).
- Guard: `src/vocabulary.test.ts` (new).
- Tests: `tests/browser/stage.spec.ts`, `tests/browser/gallery/states/stage.ts`, `tests/browser/gallery.spec.ts`, and the specs asserting old copy (`firstRun`, `toolbar`, `sidebar`, `pages`, `pagesMenu`, `picking`, gallery states `popover`), `src/commands/goTo.test.ts`, `src/host/sidebarPages.test.ts` if it asserts the title.
- Docs: `package.json`, `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `skills/vibeboard/SKILL.md` (two command names), `blueprint/context/system-map.md`, `.claude/rules/08-svelte-chrome.md`, `.claude/rules/05-single-job.md`, `blueprint/build-plan.md` (at `/complete`).

## Data / contracts

- **New frame → chrome `cd:pan` `{deltaX: number, deltaY: number}`.** Strict, finite numbers, no other key. Screen px, the drag-pan sign: `deltaX = previous screenX - current screenX` (pointer 80 px left → +80), passed straight to `handleDragPan`. Sent only by `middlePan.ts`, only while a trusted middle press that started in that frame is down (`buttons & 4`), and only when the pair is non-zero. The chrome accepts it from any registered frame (`routeMessage` → `parseFrameMessage`) in every mode, with no focus or mode check: like `cd:frame-wheel`, a design script can forge it, and all it can do is move the view. Rejects are not logged (the bridge's existing ponytail). The `canvas.html` viewer accepts it from its own frames and calls `window.scrollBy`.
- **Middle button inside a frame.** Every trusted `pointerdown`, `pointerup`, `mousedown`, `mouseup` and `auxclick` with `button === 1`, and every trusted `pointermove` with `buttons & 4`, is stopped at window capture before any design or picking listener; all but `pointerdown` and `pointermove` are also default-prevented. This holds with or without a pan running (a frame reloaded mid-drag included). A design never receives a trusted middle-button event in any mode (13j-D2).
- **Middle button on the stage.** `pointerdown` is not default-prevented; the `mousedown`, `mouseup` and `auxclick` of a press that started a stage drag are. A chrome drag follows only the pointer that started it (`#dragPointerId`): another pointer's move, release or cancel neither pans nor ends it (F-437). The block is cleared on every viewport `pointerdown` (capture phase) while no drag runs, so a drag ended by `pointercancel` or a lost capture never blocks a later press's defaults (F-438). A middle press that never reaches the viewport's `pointerdown` (rename field, composer, widgets, toasts) keeps every default.
- **Panel error copy.** A disk error shown to a person reads `PANEL_ERROR_COPY` by code (13j-D9); MCP results keep `VibeboardError.message` unchanged.
- **New chrome → frame `cd:pan-release` `{screenX: number, screenY: number}` (13j-D11, F-429).** Finite numbers (`parseChromeFrameMessage`), accepted only from the frame's captured parent. The chrome (`StageGestures.endDrag` → `CanvasState.releaseFramePan` → `sendToFrame`) sends it only for a middle `pointerup` it is not dragging itself, whatever its target, to the frame that last posted `cd:pan` (`handleFramePan` remembers it; the send forgets it, F-436); the `canvas.html` viewer does the same for a trusted middle `pointerup` with the frame that last posted `cd:pan` to it (F-430). `middlePan.ts` pans to that point by `cd:pan` and ends its drag; with no drag running it ignores it.
- **Chrome.** No chrome → host or host → chrome message changes. `panel.title` is host state, not a message.
- **Tab title.** `Vibeboard · <page title>` / `Vibeboard`, set on every snapshot post.
- **Default title.** A new untitled frame's meta and label say `Frame` (13j-D10); the stored format is unchanged.
- **Unchanged:** command ids, `vibeboard.artboard` view type, `frame:*` messages, the key table, webview saved state, disk format, MCP tools and results, error codes, CSPs, sandbox.

### Decisions (13j-D*, Tech's call, recorded on Notion at `/complete`)

- **13j-D1** Middle press on the stage starts the existing drag pan from any target that lets `pointerdown` bubble (titles, handles, pins, empty stage); widgets, toasts and the rename field keep stopping it, and keep their middle-click defaults.
- **13j-D2** The frame owns the middle button: the design never sees a trusted middle-button event, in Interact too. That is what makes "over an element that would otherwise capture the pointer" hold, and a sandboxed design has no middle-click use (no popups).
- **13j-D3** One new message `cd:pan` with deltas, no start / end messages: the chrome keeps no pan state, and the frame ends its own pan when the middle button's bit leaves `buttons`, so nothing can get stuck.
- **13j-D4** No grab cursor during a frame-started pan (the frame would have to style the design's DOM).
- **13j-D5** Titles: `--cd-fg`, size from the gallery (start `--cd-fs-md`, try `--cd-fs-lg`), band stays 24 px; size text `--cd-fs-xs` + `--cd-fg-2`; active title = strong weight.
- **13j-D6** Middle truncation by CSS head/tail split with a fixed 8-grapheme tail, no text measuring; on narrow frames the head, then the size text give way, the tail last.
- **13j-D7** Vocabulary covers what a person reads. Agent-facing names and text (tool names and args, results, the skill's tool prose, agent rule, prompts, MCP error messages) keep "artboard"; command ids and internal ids are unchanged for keybindings and `when` clauses; `keywords` keep `artboard`. The command's display name is not agent contract, so the skill's two mentions follow it.
- **13j-D8** The tab title follows the open page on every snapshot post.
- **13j-D9** Disk errors shown to a person get panel copy by error code (`toPanelErrorMessage`); the agent's copy is unchanged.
- **13j-D12** (Bombic, 2026-12-08, F-427) The blank starter frame's body says `Empty frame.` and its `<title>` `Frame` (`DEFAULT_ARTBOARD_HTML`). Existing starters keep `Empty artboard.`: the skill recognises the starter by either body (its Essentials bullet and the new-page step); no code matches the body.
- **13j-D11** (F-429) A chrome → frame `cd:pan-release` hands a frame-started drag's release back to the frame. Chromium can deliver that release to the parent document, targeted at the `<iframe>` element (the frame is out of process and moves under the pointer), so the frame never saw it or the last move coalesced into it, and the pan came up one step short. The frame stays the only owner of its drag's last point; the chrome keeps only which frame last posted `cd:pan`, so the relay reaches that frame wherever the release landed (F-436), and forgets it on the send. 13j-D3 otherwise holds.
- **13j-D10** (Bombic, 2026-12-08) A frame written without a title, and a frame with no meta, gets the title `'Frame'` (`DEFAULT_ARTBOARD_TITLE`; the constant's name stays). Existing meta files keep `"Artboard"`: no migration; `update_artboard({ title })` still renames. Tests that assert the default through the constant need no edit; a test that hard-codes `'Artboard'` as the default (check `src/mcp/artboardTools.test.ts` and `canvasView.test.ts`) changes to `'Frame'`, while `'Artboard'` used as fixture data stays. The skill and `.vibeboard/README.md` name no default title (check with a grep), so neither changes for this.

## Testing

- **Vitest:** `frameMessageSchema.test.ts` (`cd:pan` accept / reject), `runtime.test.ts` (send count 8, type list, call order), `canvasFrames.test.ts` (`titleParts`), `openArtboardPanel.test.ts` (`panelTitle`, title set on post), `panelRequestCopy.test.ts` (`toPanelErrorMessage` over every error class), `src/vocabulary.test.ts` (static guard, command name, disk-copy behaviour), `theme.test.ts` (exemption changes), the `handoffCanvasHtml` snapshot (updated on purpose), `agentSkill.test.ts` (unchanged, must pass).
- **Browser (`pnpm test:browser`):** the three LT-9 checks in `stage.spec.ts` named in Step 2; copy updates in the existing specs.
- **Gallery (`pnpm gallery`, local):** `title-long`, `title-narrow`, `title-focused`, the hover state, both themes; contrast pairs for the title and the size text.
- **Probes (≤ 3):** make `titleParts` split by UTF-16 unit (the emoji case fails); drop the `buttons & 4` end rule in `middlePan.ts` (browser test 1's after-release check fails); put "No artboard yet" back (the guard fails).
- **Not provable here (F5, batched):** Linux middle-click paste and Windows autoscroll with only `mousedown` / `mouseup` / `auxclick` prevented (Bombic is on macOS; the browser test proves the defaults are prevented), the pan rate with Cursor's zoom level at +1 and -1 (the screen-px ponytail), the tab title in Cursor after a page switch and rename, a middle drag over a real Cursor out-of-process frame that leaves the frame mid-drag (the pan ends on the next move without the middle button).

## Notes for the AI

- The repo facts in the plan hold: `startDrag` returns for `button !== 0`; the runtime forwards wheel only; `blockWhilePicking` stops `pointerdown`, `pointerup`, `mousedown`, `mouseup`, `click`, `dblclick`, `auxclick`, `contextmenu`, `submit` and some keys at window capture in Edit and Comment, which is why `installMiddlePan` goes first.
- Pointer Events compat: cancelling `pointerdown` suppresses the compat `mousedown` / `mouseup` (only `click` / `auxclick` still fire). That is why neither side prevents `pointerdown`. If the scratch run shows Playwright's middle press not firing `mousedown`, stop and record it here before changing test 1.
- `stageGestures.svelte.ts` is a `.svelte.ts` file: Svelte MCP autofixer after each edit.
- The label's `<button>` has `pointerdown` handlers for frame gestures that return early on a non-zero button and never stop propagation, so the viewport gets the middle press. Verify the same for pins (`Pins.svelte` sets no `pointerdown`) before relying on it in test 2.
- Frames in the harness are blob iframes; existing wheel-over-frame tests show events reach them.
- Gallery approval is a human gate: record "Bombic approved <size>, <date>" here before `/complete`. If he dislikes the grip pushing the title on hover, the cheapest alternative is a fixed grip slot shown only on hover (the title then starts 18 px in at rest); ask, do not guess.
- Skill: only the command's display name changes in two sentences; no tool, argument, error code, runtime limit, sandbox or CSP change, so `agentSkill.test.ts` needs no edit.
- Map: edit only from shipped code, in Step 5; never draw planned flows there.
- **Implement notes (2026-12-08, build attempt 1):**
  - Step 1 also added the `cd:pan` Message contract row and the Runtime map `Frames --> Chrome` label, and `'cd:pan'` to `frameMessages.test.ts`'s type-pinned `FRAME_TO_CHROME`: `frameMessages.test.ts` pins both map sections to the constants, so Step 1's `pnpm test` needs them. `RUNTIME_SIZE_BUDGET` (45,625) was not exceeded; not raised.
  - `middlePan.ts` also posts the delta to the release point on the middle `pointerup` (through the same one `panTo` send): Chromium coalesces the last `pointermove` into the release, so without it a frame-started pan fell 10-20 px short (browser test 3 measured 70 of 80). Still one `postToChrome(host, {` site (send count 8). `StageGestures.endDrag` does the same for a chrome drag (button 0 or 1): the drag button's `pointerup` pans to the release point before ending (the full run under 5 workers lost the last 10 px of a middle pan once).
  - `toPanelErrorMessage`: three codes beyond the table, because their Agent copy names a tool or an `artboards/` path and the panel can show them: `COMMENT_NOT_FOUND` (the existing "This comment no longer exists."), `COMMENT_RESOLVED` ("This comment is already resolved."), `MIGRATION_CONFLICT` ("This design folder holds two copies of some files. Check the Output panel: Vibeboard for the steps."). The every-subclass test exempts `ConflictError`, `FindNotFoundError`, `FindAmbiguousError` by name (the spec's unmapped set). Callers switched: `artboardDisk.ts` (three), `canvasSnapshotErrorMessage`, `panelComments.ts` read, `commentRequestErrorMessage`, the `error.message` branches of `editRequestErrorMessage` / `pageRequestErrorMessage` / `frameRequestErrorMessage`, `exportHandoff.ts`.
  - F-436 to F-438 (re-review, 2026-12-08): the relay goes to the frame that last posted `cd:pan`, not the iframe under the release (a misrouted release can land on another frame or a title); `StageGestures` filters move, release and cancel by `#dragPointerId`; `resetMiddleDefault` (viewport `onpointerdowncapture`) replaces `startDrag`'s reset of the middle-default block. Browser tests: the relay over frame A and frame B (synthetic chrome `pointerup`), another pointer during a button-0 and a middle drag (synthetic), a field press after a `pointercancel`-ended middle drag.
  - F-429 (2026-12-08): instrumented runs showed Chromium sometimes delivers a frame-started middle drag's `pointerup` to the chrome (target the `<iframe>`), not the frame; the Edit/Comment LT-9 test then ended 10 px short. Fix 13j-D11: `cd:pan-release`, chrome → frame, also relayed by the `canvas.html` viewer (F-430). Map: Runtime map `Chrome --> Frames` label and a Message contract row; `runtime.test.ts` counts 3 parent-only message listeners. Proof: 24/24 and 12/12 repeated (3 workers), whole `stage.spec.ts` green.
  - The `frame` icon is removed from `ui/icons.ts` (its only use was the title's `.label-icon`).
  - The guard's command-name check scans every non-test `src/` file, comments included, so two comments naming "Open Artboard" (`refreshPanel.ts`, `reloadFromDisk.ts`) now say "Vibeboard: Open".
  - LT-9 browser tests start from `openPannableStage` (frame A wheeled to +300, +200) so the title and the pin stay on screen through four pans; the Edit/Comment test pans from the pin first, then title, frame, handle, and checks the pick count, `frame:activate` / `frame:place` counts and the mode stay (it makes no pick first).
  - Gallery: titles at `--cd-fs-md` only (one gallery run); `--cd-fs-lg` not shot. Contrast: frame title 9.94:1 light / 8.8:1 dark, frame size 5.32:1 light / 5.99:1 dark. **Bombic approved `--cd-fs-md` and the grip pushing the title on hover, 2026-12-08** (shots `title-long`, `title-narrow`, `title-focused`, `frame-label-hover` in `test-results/gallery/`).
  - CHANGELOG `[Unreleased]` has no sub-headings, so the rename is a bullet starting "Changed:" (as "Fixed:" there).
  - The title's head and tail spans sit with no whitespace between them in `Stage.svelte`, so the label's text reads as one string (`frameActions.spec.ts` reads it with `toContainText`).
  - **Audit fix pass (2026-12-08), spec-table corrections:** `UNSUPPORTED_PROJECT_VERSION` copy was wrong (the error fires for any version but 1, almost always a newer one, and the Output panel has no steps): now "This design folder was written by a newer Vibeboard. Update the extension." (F-419). `DISK_ERROR`: authored `DiskError` messages are Agent copy too (`export_artboard` retry, `.vibeboard/...` paths), so every `DiskError` maps to the disk copy except frame delete's person-facing `DELETE_RETRY_MESSAGE` and `NOT_RESTORABLE_MESSAGE` (exported from `frameDelete.ts`), which pass through (F-418). The unreadable frame tile reads "Could not read this frame's file. Check the Output panel: Vibeboard." (F-417).
  - Audit fix pass, behaviour: the frame also stops trusted `mousemove`, `pointerover/out/enter/leave`, `pointerrawupdate` and `mouseover/out/enter/leave` while the middle button is held (`buttons & 4`); test 3 measured mousemove 4, pointerrawupdate 4, pointerleave 2, pointerout 1, pointerover 1 reaching the design before (F-416, F-428). Narrow titles: `.label-name` is `display: contents`, so head, tail and size shrink as chip siblings (head `flex-shrink: 1000`, then the size text; the tail never shrinks; a negative margin cancels the chip gap between head and tail) (F-420, gallery `title-narrow-short`).
  - `knip --production` (Verify) fails on test-only exports, so `panelTitle` stays module-private (its four cases are tested through `postSnapshot` in `openArtboardPanel.test.ts`) and the unused `FramePanMessage` type was not added (`DesignPage` narrows on `message.type`).


<!-- blueprint:completion {"schemaVersion":2,"specBytes":47975,"specSha256":"453baec95ae6ce7366b2b01e06a8755f19ca30c932df8e562859bf4c996d42ee","branch":"refs/heads/feature/stage-middle-mouse-pan-frame-titles-one-vocabulary","head":"30c6bea03508c08e7f6a699054532312e93d8de8","baseRef":"refs/heads/main","baseCommit":"30c6bea03508c08e7f6a699054532312e93d8de8","sourceTree":"8a25bb76a233e7d68d2eab96a2b026d31fb4be2f","landing":"local-merge","absentOptional":[]} -->

## Findings

The `unverified` F-415 and F-421 stay in the live ledger until a later `/audit` or F5 settles them.

### 13j/F-416 [P2] closed - Design still receives compat mousemove during a frame-started middle pan

**File:** src/webview/frame/middlePan.ts:44
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `pointermove` with `buttons & 4` is stopped and `pointerdown` is deliberately not default-prevented, so Chromium still fires compat `mousemove` (with `buttons & 4`) to the design during every pan. A design that drags or paints on `mousemove` reacts while the user pans; breaks 13j-D2. Browser test 3's `middleSeen` counts `pointermove` only, so it misses this.
**Suggested fix:** capture `mousemove` listener that `stopImmediatePropagation()`s when trusted and `buttons & 4`; add `mousemove` to test 3's `middleSeen` counter.
**Resolution:** `middlePan.ts` stops trusted `mousemove` (and the held-button boundary and raw-update events, F-428) at window capture while `buttons & 4`; browser test 3 now counts every held-middle event reaching the design (capture listeners on document) and expects none; `stage.spec.ts --grep "captures the pointer"` passes. Re-review 2026-12-08 (Opus 5.5 Breaker + Sonnet 5.5 Literalist, fresh): CLOSE, no new defect.

### 13j/F-417 [P2] closed - Unreadable frame tile still says "artboard"; guard blind to src/disk

**File:** src/disk/canvasView.ts:91
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** `FRAME_READ_ERROR_MESSAGE` ("Could not read this artboard file...") reaches the frame tile via `canvasSnapshot` `errorMessage` → `tileText`; panel-only (no MCP reader). `vocabulary.test.ts` does not scan `src/disk/`, so the guard cannot catch it. Pinned copies in `canvasView.test.ts` and `canvasSnapshot.test.ts`.
**Suggested fix:** "Could not read this frame's file. Check the Output panel: Vibeboard."; update both pinned copies; add a guard behaviour case for it.
**Resolution:** Tile copy is now "Could not read this frame's file. Check the Output panel: Vibeboard."; both pinned copies updated and the `canvasView.test.ts` read-error case asserts the tile message never says artboard (the constant stays private: `knip --production`); `vp test src/disk/canvasView.test.ts src/host/canvasSnapshot.test.ts` passes. Re-review 2026-12-08 (Opus 5.5 Breaker + Sonnet 5.5 Literalist, fresh): CLOSE, no new defect.

### 13j/F-418 [P2] closed - Authored DiskError messages reach the person with tool names and "artboards"

**File:** src/host/panelRequestCopy.ts:62
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** only `DiskError`'s default message is mapped; authored ones pass through: `exportFs.ts:100` ("...Retry export_artboard.") and `exportFs.ts:149` reach the export notification, `layoutFs.ts:59` (`.../artboards/<id>.html`) and `openPage.ts:124` reach the panel banner. Breaks 13j-D9 ("no tool names") and the vocabulary goal. The every-subclass test only builds default/sample messages.
**Suggested fix:** map `DISK_ERROR` to panel copy unconditionally in `toPanelErrorMessage` (the log keeps the real message); test with the real authored messages.
**Resolution:** `toPanelErrorMessage` maps every `DiskError` to the disk copy except frame delete's person-facing `DELETE_RETRY_MESSAGE` / `NOT_RESTORABLE_MESSAGE` (now exported; mapping them too would have hidden "That frame can no longer be restored."); new test with the real export and `regularFileRequiredMessage` texts, `panelFrames.test.ts`'s symlinked-`deleted` case now expects the disk copy; `vp test src/host/ src/commands/` passes. Re-review 2026-12-08 (Opus 5.5 Breaker + Sonnet 5.5 Literalist, fresh): CLOSE, no new defect.

### 13j/F-419 [P2] closed - UNSUPPORTED_PROJECT_VERSION panel copy says "older" when the cause is usually newer

**File:** src/host/panelRequestCopy.ts:43
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** `UnsupportedProjectVersionError` fires for any version other than 1 and its own agent copy says "Update the vibeboard extension"; the panel copy (a spec-table bug) tells the person the layout is older and points to Output steps that don't exist.
**Suggested fix:** "This design folder was written by a newer Vibeboard. Update the extension." (plain string, not a template literal); record the spec-table correction under Notes.
**Resolution:** Copy is now 'This design folder was written by a newer Vibeboard. Update the extension.' (plain string); spec table updated and the correction recorded under Notes; asserted in `panelRequestCopy.test.ts`, which passes. Re-review 2026-12-08 (Opus 5.5 Breaker + Sonnet 5.5 Literalist, fresh): CLOSE, no new defect.

### 13j/F-420 [P3] closed - Narrow frames: title and size text shrink together, short titles get clipped

**File:** src/webview/Stage.svelte:584
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** `.label-name` and `.label-size` both shrink at weight 1, contradicting the spec's order (head, then size text, tail last); "Checkout" next to "120 × 1234" on a 120 px frame loses its ending.
**Suggested fix:** `.label-size { flex-shrink: 1000 }` (or equivalent) so the size yields first; gallery state with a short title on a 120 px frame.
**Resolution:** `.label-name` is `display: contents`, so head (`flex-shrink: 1000`), tail (never shrinks) and size shrink as chip siblings: head first, then the size text; a negative margin cancels the chip gap between head and tail; new gallery state `title-narrow-short` ("Checkout" on 120 px frames) shows the whole title with the size clipped; `CD_GALLERY=1 playwright test gallery --grep "stage title-"` (8 shots) passes. Re-review 2026-12-08 (Opus 5.5 Breaker + Sonnet 5.5 Literalist, fresh): CLOSE, no new defect.

### 13j/F-422 [P3] closed - startDrag clears the middle-default flag even when a drag is already running

**File:** src/webview/stageGestures.svelte.ts:247
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** a second press (left button, or another pointer) during a middle drag clears `#middleDefaultBlocked`, so that drag's middle `mouseup` / `auxclick` default (Linux paste) is no longer prevented.
**Suggested fix:** clear the flag only after the `#dragging` guard.
**Resolution:** `startDrag` returns on `#dragging` before clearing `#middleDefaultBlocked`; new browser test presses a CDP touch during a middle drag and expects the middle `mouseup` default prevented; it fails with the old order (`mouseup false`) and passes now. Re-review 2026-12-08 (Opus 5.5 Breaker + Sonnet 5.5 Literalist, fresh): CLOSE, no new defect.

### 13j/F-423 [P3] closed - Edit/Comment middle-pan test never makes a pick first

**File:** tests/browser/stage.spec.ts
**Found:** 2026-12-08 by /audit (scope: current; lens: tests) (found by: literalist)
**Why it matters:** spec test 2 says "the mode and any existing pick stay"; the risky case (middle press with a live pick or composer) is untested.
**Suggested fix:** make one pick, pan from the title and a frame, assert the pick survives.
**Resolution:** The Edit/Comment middle-pan test makes one pick per mode (inspector selection / Add comment popover) before panning from the pin, title, frame and handle, and asserts the pick count and the live pick survive; passes. Re-review 2026-12-08 (Opus 5.5 Breaker + Sonnet 5.5 Literalist, fresh): CLOSE, no new defect.

### 13j/F-424 [P3] closed - System map still names "Open Artboard" in two places

**File:** blueprint/context/system-map.md:185
**Found:** 2026-12-08 by /audit (scope: current; lens: quality) (found by: literalist)
**Why it matters:** Step 5 renames the command in the map; lines 185 and 309 were missed.
**Suggested fix:** say "Open" there.
**Resolution:** `system-map.md` lines 185 and 309 (and the same stale name in the `sidebar:open-window` contract row) now say "Vibeboard: Open"; only the dated history line keeps the old name. Re-review 2026-12-08 (Opus 5.5 Breaker + Sonnet 5.5 Literalist, fresh): CLOSE, no new defect.

### 13j/F-425 [P3] closed - CHANGELOG does not say existing frames keep the "Artboard" title

**File:** CHANGELOG.md
**Found:** 2026-12-08 by /audit (scope: current; lens: quality) (found by: literalist)
**Why it matters:** 13j-D10 changes only new frames; users of existing projects still see "Artboard" and may read it as a bug.
**Suggested fix:** one clause in the CHANGELOG line.
**Resolution:** CHANGELOG line adds "New frames written without a title are called `Frame`; existing frames keep their `Artboard` title." Re-review 2026-12-08 (Opus 5.5 Breaker + Sonnet 5.5 Literalist, fresh): CLOSE, no new defect.

### 13j/F-426 [P3] closed - Spec status line stale

**File:** blueprint/context/current-feature.md:6
**Found:** 2026-12-08 by /audit (scope: current; lens: quality) (found by: literalist)
**Why it matters:** Status still says "Next: `/implement`".
**Suggested fix:** update the status to implemented, pending audit fixes, gallery approval and the architecture review.
**Resolution:** Status line now says implemented, audit findings fixed (F-421, F-427 excepted), pending F-427, gallery approval, the architecture review, then `/complete`. Re-review 2026-12-08 (Opus 5.5 Breaker + Sonnet 5.5 Literalist, fresh): CLOSE, no new defect.

### 13j/F-427 [P3] closed - Starter frame body still shows "Empty artboard." on the canvas

**File:** src/disk/layout.ts:212
**Found:** 2026-12-08 by /audit (scope: current; lens: quality) (found by: both)
**Why it matters:** the starter frame's visible body says artboard; the skill uses that exact body (`SKILL.md` lines ~20, ~98) to recognise the starter, so changing it is a skill change and existing starters keep the old body.
**Suggested fix:** Bombic's call: keep (agent marker) or change the body to "Empty frame." and teach the skill both bodies.
**Resolution:** Bombic's call (13j-D12): the starter body is `Empty frame.` and its `<title>` `Frame` (`DEFAULT_ARTBOARD_HTML`); the skill's two starter sentences accept `Empty frame.` or legacy `Empty artboard.`, no code matches the body; `agentSkill.test.ts` (Essentials within `ESSENTIALS_MAX_UNITS`), `src/disk`, `src/mcp`, the vocabulary guard and `vp check` pass, no browser spec asserts the starter text. P3, no re-review.

### 13j/F-428 [P3] closed - Other middle-button pointer events may still reach the design

**File:** src/webview/frame/middlePan.ts
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `pointerover/out/enter/leave` and `pointerrawupdate` carry `buttons & 4` and are not stopped; 13j-D2 says no trusted middle-button event. Not checked in a browser.
**Suggested fix:** check in the browser test; stop them when `buttons & 4` if they arrive.
**Resolution:** Observed in the browser (test 3, before the fix): `mousemove` 4, `pointerrawupdate` 4, `pointerleave` 2, `pointerout` 1, `pointerover` 1 reached the design during a frame-started middle pan; `middlePan.ts` now stops those plus `mouseover/out/enter/leave` when trusted with `buttons & 4`; test 3 expects none and passes. Re-review 2026-12-08 (Opus 5.5 Breaker + Sonnet 5.5 Literalist, fresh): CLOSE, no new defect.

### 13j/F-429 [P2] closed - Edit/Comment middle-pan browser test flakes (one 10 px step short)

**File:** tests/browser/stage.spec.ts (the `a middle-button drag pans in Edit and Comment...` test)
**Found:** 2026-12-08 by /audit fix pass (scope: current; lens: tests) (found by: fixer)
**Why it matters:** the 13j LT-9 check fails about 1 in 6 runs (also with the F-416/F-422 changes reverted): the pan comes up one 10 px step short. A flaky gate test either hides a real lost-move bug (a frame-side move dropped in Edit/Comment) or makes the full suite unreliable.
**Suggested fix:** find the root cause (a dropped or coalesced move in Edit/Comment vs. a test that reads the box before the last `cd:pan` is applied) and fix that, not a retry or a looser tolerance.
**Resolution:** Root cause, from instrumented runs: a real lost move. Chromium sometimes delivered the release of a frame-started middle drag (the frame is out of process and moves under the pointer) to the chrome, targeted at the `<iframe>` element, so `middlePan.ts` never saw the pointerup or the last move coalesced into it (seen at the Comment pin and Comment frame starts; routed mid-drag moves are harmless, the next frame delta covers them). Fix: `StageGestures.endDrag` sends such a middle pointerup to that iframe as the new chrome → frame `cd:pan-release {screenX, screenY}` (`CanvasState.releaseFramePan`), and the frame pans to it and ends the drag; system map updated. Proof: before, 3/12 and 5/24 failed; after, 24/24, 12/12 (`--repeat-each`, 3 workers) and the whole `stage.spec.ts` 373 passed. Re-review 2026-12-08 (Opus 5.5 Breaker + Sonnet 5.5 Literalist, fresh): CLOSE, no new defect.

### 13j/F-430 [P3] closed - Exported canvas.html viewer can lose the last move of a middle drag

**File:** src/disk/handoffCanvasHtml.ts
**Found:** 2026-12-08 by /audit fix pass (scope: current; lens: all) (found by: fixer)
**Why it matters:** same root cause as F-429: Chromium can deliver a frame-started middle drag's release to the parent document aimed at the `<iframe>`, so the frame never sees it and the last coalesced move is lost; the viewer never posts to its frames, so it has no `cd:pan-release` relay.
**Suggested fix:** the viewer script relays a middle `pointerup` that targets one of its iframes as `cd:pan-release {screenX, screenY}` to that frame, like the chrome does.
**Resolution:** The viewer script now relays a trusted middle `pointerup` that targets one of its own iframes as `cd:pan-release {screenX, screenY}` to that iframe's window (the runtime's middle pan ends the drag at that point); snapshot updated on purpose, `handoffCanvasHtml.test.ts` asserts the relay. Re-review 2026-12-08 (Opus 5.5 Breaker + Sonnet 5.5 Literalist, fresh): CLOSE, no new defect.

### 13j/F-431 [P3] closed - Rule 08 owner catalog omits the cd:pan-release symbols

**File:** .claude/rules/08-svelte-chrome.md:55
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** `releaseFramePan`, `onFramePanRelease` and `PAN_RELEASE_MESSAGE` are unnamed; `releaseFramePan` is a second chrome→frame send next to "the one chrome-to-frame send `sendToFrame`" with no stated reason.
**Suggested fix:** one clause each in the canvasState, stageGestures and frameMessages entries, saying why `releaseFramePan` takes an iframe (a misrouted release) rather than a frame id.
**Resolution:** Rule 08 names `handleFramePan` / `releaseFramePan` (sends through `sendToFrame` to the frame that last posted `cd:pan`), `#dragPointerId`, `resetMiddleDefault`, `onFramePanRelease`, `PAN_RELEASE_MESSAGE` and middlePan's `cd:pan-release` end; `check-agent-rules` passes. P3, no re-review.

### 13j/F-432 [P3] closed - System map Export section and Last-verified line miss the cd:pan-release relay

**File:** blueprint/context/system-map.md:1376
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: both)
**Why it matters:** the Export section says the viewer accepts only `cd:frame-height`, `cd:frame-wheel` and `cd:pan`; the viewer now also relays a middle `pointerup` aimed at its iframe as `cd:pan-release`; line 10 does not mention the relay.
**Suggested fix:** add the relay to both.
**Resolution:** System map Export section names the viewer's one frame send (`cd:pan-release` to the frame that last posted `cd:pan`), the 13j Last-verified entry and the 13j paragraph name the relay, F-436 and F-437; `frameMessages.test.ts` map pins pass. P3, no re-review.

### 13j/F-433 [P3] closed - Spec status line says F-416..F-428

**File:** blueprint/context/current-feature.md:6
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** F-429 and F-430 are fixed too.
**Suggested fix:** say F-416..F-438 once this round lands.
**Resolution:** Spec Status line says the audit and re-review are done, F-416..F-438 closed except F-421 (unverified, F5) and F-427 (Bombic's decision); Data / contracts and Notes for the AI record F-436..F-438. P3, no re-review.

### 13j/F-434 [P3] closed - Generic panel disk copy drops the retry hint

**File:** src/host/panelRequestCopy.ts
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** after F-418 every authored DiskError reads one copy; messages that said "Retry in a moment" lose it in the panel.
**Suggested fix:** add "Try again." to the disk copy (log keeps the full text).
**Resolution:** Panel disk copy ends "... the folder's permissions. Try again." (`panelRequestCopy.ts`, spec table); `panelRequestCopy.test.ts` and `panelFrames.test.ts` updated and pass. P3, no re-review.

### 13j/F-435 [P3] closed - cd:pan-release relay has no deterministic test

**File:** tests/browser/stage.spec.ts
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** the F-429 proof is statistical; breaking `releaseFramePan` or the frame branch still passes most single runs.
**Suggested fix:** one browser test: middle press in a frame, move, then dispatch a synthetic middle `pointerup` on the iframe element in the chrome; expect the last delta panned and a later held move to post no `cd:pan`.
**Resolution:** Browser test `a middle release delivered to the chrome ends the frame drag at that point, over any frame` (synthetic chrome middle `pointerup` after a real frame-started drag: the whole drag lands on the release point, then a held move and the real release post no `cd:pan`); fails with the relay disabled (probe), 12/12 repeated with 3 workers. P3, no re-review.

### 13j/F-436 [P3] closed - Relay goes to the iframe under the release, not the panning frame

**File:** src/webview/stageGestures.svelte.ts:303
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** a misrouted release over another frame or a title loses frame A's last move and leaves A a stale `panning`; a later misrouted release into A can then jump the stage. Needs two misroutes.
**Suggested fix:** send the relay to the frame that last posted `cd:pan` (tracked in DesignPage/CanvasState), whatever the target; mirror in the canvas.html viewer.
**Resolution:** The chrome sends `cd:pan-release` to the frame that last posted `cd:pan` (`CanvasState.handleFramePan` remembers it, `releaseFramePan` sends and forgets), for any middle `pointerup` it is not dragging; the canvas.html viewer tracks its last `cd:pan` record the same way; the F-435 test releases over frame A and over frame B, both pass. P3, no re-review.

### 13j/F-437 [P3] closed - Chrome drag does not filter move and release by pointerId

**File:** src/webview/stageGestures.svelte.ts:279
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** a touch `pointerup` during a mouse empty-stage drag pans by a jump (new release-point pan) and ends it; a touch move ends a middle drag.
**Suggested fix:** store `#dragPointerId` in `startDrag`; ignore move/up/cancel from other pointers.
**Resolution:** `StageGestures` stores `#dragPointerId` in `startDrag`; move, release and cancel from another pointer are ignored; browser test `a chrome drag ignores another pointer's move and release` (button 0 and middle, synthetic touch) fails without the filter (probe), passes with it; the F-422 touch test stays green. P3, no re-review.

### 13j/F-438 [P3] closed - #middleDefaultBlocked can stay set and block a text field's middle paste

**File:** src/webview/stageGestures.svelte.ts:312
**Found:** 2026-12-08 by /audit re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** a middle drag that ends without `auxclick` (pointercancel) leaves the flag set; a later middle press in the rename field or composer stops `pointerdown` before `startDrag` resets it, but its `mousedown`/`mouseup` still bubble and get prevented.
**Suggested fix:** clear the flag when the drag ends by `pointercancel` / `lostpointercapture`, or reset it in a capture-phase viewport `pointerdown`.
**Resolution:** `resetMiddleDefault` on the viewport's capture-phase `pointerdown` clears the block while no drag runs (replacing `startDrag`'s reset); browser test `a middle drag ended by pointercancel leaves a later field press's middle defaults alone` fails without it (probe), passes with it. P3, no re-review.

## Try it now

Pending: batched F5 on main (Bombic). F5 opens `fixtures/dev-workspace`.

1. Middle-drag over a frame in Interact, Edit and Comment, over a title, a resize handle, a pin and the empty stage: the canvas follows the pointer; no pick, no frame move, no title click.
2. Middle-drag that starts in a frame, leaves it and comes back (Cursor's out-of-process frame): the pan stays continuous and ends on release (F-421 confirms or turns `invalid`).
3. With Cursor's zoom level at +1 and -1, the canvas tracks the pointer 1:1 (the screen-px `ponytail:` in `middlePan.ts`).
4. On Linux, no middle-click paste on the stage; on Windows, no autoscroll. Middle-click in the rename field or the comment composer still pastes on Linux.
5. Switch and rename a page: the tab title reads `Vibeboard · <page title>` and follows.
6. The palette shows **Vibeboard: Open** and **Vibeboard: Open in New Window**; an existing keybinding to `vibeboard.openArtboard` still opens the panel.
