# Feature: Side panels

**From build-plan:** feature 13k
**Build attempt:** 1
**Branch:** feature/side-panels
**Status:** verified (2026-12-07, `/complete`: `/audit current` passed, one reviewer; F-388..F-390 fixed; `pnpm verify` green 1314 passed). History: spec written at `/feature` 2026-12-07; decisions 13k-D1..D4 approved by Bombic 2026-12-07 (D1 = (a) webview state only; D2-D4 as recommended); `/feature-review` (Breaker, Literalist: both NEEDS-FIXES) judged and folded in at `/feature-review-fix` 2026-12-07. Branch rebased on `main` `66224ee` (13e landed); baseline `pnpm verify` green there: 1305 passed, 36 skipped (104 files). `/implement` 2026-12-07: **verified** (Steps 1-5 built; `pnpm verify` green 1314 passed, 36 skipped (105 files); full `pnpm test:browser` green 347 passed; `pnpm gallery` 270 passed, shots 117 and 122-130; probes 3/3 caught). Next `/audit current`, then `/complete` (Step 5's `/complete` docs: build plan, reference plan D6, system map, architecture review, Notion).

Plan: `blueprint/reference/0.5.2-quality-of-life-plan.md` § 13k, repo facts § "Side panels (LT-5, LT-6)", plan decisions D5 and D6. 13k-D1 (a) departs from the plan's D6 ("host `globalState`"): widths live in webview state; Step 5 patches the plan. Depends only on 13g1 (merged: the key table). Review class: webview chrome only (no disk, MCP, host message or CSP change): one reviewer at `/audit`; the system map's webview-state node changes, so an architecture review is recorded at `/complete`.

## Goal

The comments panel and the inspector feel like one family and fit the user's screen. The toolbar toggle says "Comments" with its count instead of a bare icon; both panels share one header (title, context line, close button whose tooltip names its key); both get a resize handle on their inner edge that works by mouse and keyboard; the stage never drops below 320 px while the panels can stay at their minimums; and each panel's width is remembered for the life of the Vibeboard panel tab.

## In scope

1. **LT-5 labelled toggle.** The toolbar's comments toggle shows the `comments` icon, the text "Comments" and the unresolved count badge (when > 0). Same accessible name, `aria-expanded`, `aria-controls` and key tooltip as today.
2. **LT-5 one header.** A shared `ui/PanelHeader.svelte` used by `CommentsPanel` and `Inspector`: title, optional context line, optional actions, close button. Comments: context line = the shipped summary line; close = the `comments-panel` row (`Shift+C`), focus to the stage viewport. Inspector: context line = the shipped `frame › tag` target; actions = the shipped Undo / Redo / parent / child buttons; close = leave Edit (`mode-edit` row, `E`), focus to the stage viewport.
3. **LT-6 resize handles.** A shared `ui/ResizeHandle.svelte` inside the left edge of each panel: a focusable `role="separator"` with value, min and max; `←` / `→` 8 px (Shift 64 px), `Home` / `End` to min / max, double-click resets to the default, pointer drag with pointer capture.
4. **LT-6 stage floor and yielding.** One pure rule fits the panels into the workspace so the stage keeps at least 320 px; the comments panel yields first, then the inspector, never below their minimums. The stage's existing ResizeObserver keeps fit and pan math correct at any width.
5. **Widths remembered.** Each panel's width is saved in webview state (`panelWidths`) beside `commentsPanelOpen`, read on load; survives hiding the tab, a webview reload and page switches; lost when the panel tab closes (13k-D1 = (a)). Open state unchanged (comments: `commentsPanelOpen`; inspector: Edit mode).
6. **Key table.** Two rows in 13g1's `SHORTCUTS` (scope `handle`), shown in the `?` sheet.
7. **Docs.** Rule 08 owner catalog, CHANGELOG, README if it describes the comments icon, the build plan's 13k line and the reference plan's D6, system-map webview-state node and the architecture review at `/complete`, Notion version page records 13k-D1..D4.

## Out of scope

- Any MCP tool, disk file, host message, chrome or frame CSP change; `skills/vibeboard/SKILL.md` is untouched.
- Widths that survive closing and reopening the panel tab (host `globalState`; a possible follow-up if dogfooding asks for it, not built here).
- Collapsing a panel to a rail, docking a panel left, or a resizable toolbar or sidebar.
- Remembering widths per workspace or per page (they are one value per panel).
- A palette command to toggle or resize panels (13g2 owns palette commands).
- New Escape-ladder rungs: Escape keeps its 13g1 behaviour; the close buttons are the new way to close.
- Changing what the comments panel or inspector contain below the header (the Copy-open handoff block stays, unchanged, right under the header).

## Build loop

`workflow.stepReview: feature`, `checkpointCommits: disabled`: build every step on the branch, run each step's check, present the whole feature for review once; no checkpoint commits; `/complete` makes the one commit. Svelte edits go through `svelte-file-editor` with the Svelte MCP autofixer (rule 08). Iterate browser work on one spec (`vp build -c vite.webview.config.ts`, then `playwright test -c tests/browser sidePanels.spec.ts --grep "<test>"`); the full `pnpm test:browser` once at the end; `pnpm gallery` once (new header, labelled toggle and handle looks). At most 1-3 mutation probes, on `panelWidths.ts`. `pnpm verify` green before review.

**Rebase.** Done at `/feature-review-fix`: the branch sits on `main` `66224ee`. 13e changed no file this spec cites (its diff is `src/disk/`, `src/mcp/`, `src/host/commentPrompt*`, docs and plans), so every name here is current. If 13j lands on `main` before `/implement` starts, rebase again, re-run `pnpm verify` for a baseline and re-read `src/webview/Toolbar.svelte`, `src/webview/DesignPage.svelte`, `src/webview/Stage.svelte`, `src/webview/shortcuts.ts` and `tests/browser/gallery.spec.ts`; record any changed name under Notes.

## Build steps

### Step 1. Pure width rule and key rows

- `src/webview/panelWidths.ts` (new; owner: side-panel widths, DOM- and Svelte-free):
  - `PANEL_LIMITS: Record<PanelId, { min, default, max }>` with `PanelId = 'comments' | 'inspector'` (values per D2: comments 280 / 320 / 640, inspector 240 / 296 / 480); `STAGE_FLOOR = 320`; `WIDTH_STEP = 8`, `WIDTH_STEP_LARGE = 64`.
  - `PanelWidths = { comments: number; inspector: number }` (integer px).
  - `PanelFit = { comments: number; inspector: number; commentsMax: number; inspectorMax: number }`; `fitMax(fit, panel)` returns `commentsMax` or `inspectorMax`.
  - `fitPanels({ workspace, widths, commentsOpen, inspectorOpen }) → PanelFit`. With `room = workspace - STAGE_FLOOR`, `c = PANEL_LIMITS.comments`, `i = PANEL_LIMITS.inspector`:
    - `inspectorMax = min(i.max, max(i.min, room - (commentsOpen ? c.min : 0)))`; `inspector = inspectorOpen ? clamp(widths.inspector, i.min, inspectorMax) : 0`.
    - `commentsMax = min(c.max, max(c.min, room - inspector))`; `comments = commentsOpen ? clamp(widths.comments, c.min, commentsMax) : 0`.
    - So the comments panel yields first, then the inspector; neither goes below its min (D3: the stage goes below 320 only when `workspace < 320 + the open panels' mins`). A closed panel's max is still computed (its handle is not rendered then).
    - `workspace === 0` (not measured yet): an open panel gets `clamp(widths[panel], min, PANEL_LIMITS[panel].max)`, a closed panel 0, and each max is `PANEL_LIMITS[panel].max`.
  - `WidthStep = 'grow' | 'shrink' | 'grow-large' | 'shrink-large' | 'min' | 'max'`; `stepWidth({ width, max, panel, step }) → number`: `width` is the displayed (fitted) width, `max` the effective max from `fitPanels`; grow / shrink add / subtract 8 (`-large`: 64); `min` / `max` return the min / effective max; the result is clamped to `[min, max]`.
  - `dragWidth({ startWidth, startX, x, max, panel }) → number`: the handle is on the panel's left edge, so moving left grows: `clamp(round(startWidth + startX - x), min, max)`.
  - Yielding never writes: the saved widths change only on a key step, a drag that moved, or a reset, so a window that grows back restores them.
- `src/webview/savedState.ts`: `parseSavedPanelWidths(state): PanelWidths`: per field, a finite integer within that panel's `[min, max]` is kept, anything else reads as the default (a corrupt or missing key never throws).
- `src/webview/shortcuts.ts`: `Scope` gains `'handle'` (its doc comment gains: only on a focused resize handle); `ChromeOnlyId` gains `'panel-resize'` and `'panel-resize-ends'`; two `chromeOnly` rows in group `View`:
  - `panel-resize`: `ArrowLeft`, `ArrowRight` (named, `alt: false`, Shift either way, as `frame-nudge`), `repeat: true`, label "Resize the side panel 8 px (Shift: 64 px)".
  - `panel-resize-ends`: `Home`, `End`, label "Side panel to its narrowest / widest".
  - `matchHandleKey(key: KeyInput): WidthStep | undefined` (type imported from `panelWidths.ts`) matches only `handle` rows via `matchRow` and maps the key to the step: `ArrowLeft` → `grow`, `ArrowRight` → `shrink` (`grow-large` / `shrink-large` with Shift), `Home` → `min`, `End` → `max`. No other module compares `event.key` for these rows. `matchShortcut` never returns a `handle` row (its scope filter stays `anywhere` / `frame-stop`). `sheetGroups` lists both rows under View.
- **Done when:** `src/webview/panelWidths.test.ts` passes: both closed → `{ comments: 0, inspector: 0 }`; one open at its width with room; both open in a narrow workspace → comments shrinks first to its min, then the inspector; `workspace < 320 + mins` → both at their mins; the stage gets `>= 320` whenever `workspace >= 320 + open mins`; `commentsMax` follows the inspector's fitted width; workspace 900, widths 500 / 400, both open → comments 280, inspector 300, `commentsMax` 280, `inspectorMax` 300; `workspace === 0`, widths `{ comments: 700, inspector: 100 }`, both open → `{ comments: 640, inspector: 240, commentsMax: 640, inspectorMax: 480 }`, and with the inspector closed its width is 0; every `stepWidth` step at the min and max edges; `dragWidth` left grows, right shrinks, clamps. `savedState.test.ts`: valid, out-of-range, non-integer, missing and non-record `panelWidths`. `shortcuts.test.ts`: `matchHandleKey` returns `grow` for `ArrowLeft`, `shrink-large` for `Shift+ArrowRight`, `min` for `Home`, `max` for `End`, and none for `Alt+ArrowLeft` and `ArrowUp`; `matchShortcut` returns no `handle` row in either zone; the sheet's View group lists both rows; the existing "the sheet lists every keyed row exactly once" test stays green unchanged. `pnpm test` green.

### Step 2. Widths state, persistence and the stage floor

- `src/webview/hostBridge.svelte.ts`: `readSavedPanelWidths(): PanelWidths` (over `parseSavedPanelWidths`) and `savePanelWidths(widths: PanelWidths)`, which writes a plain integer snapshot `setState({ ...savedRecord(), panelWidths: { comments: widths.comments, inspector: widths.inspector } })` (never the `$state` proxy), next to the `commentsPanelOpen` pair.
- `src/webview/panelWidths.svelte.ts` (new): `PanelWidthsState`, created once by `App.svelte` (widths span pages, outside the `{#key stage.pageId}` block) and passed to `DesignPage` as `widths`. It holds:
  - `saved = $state(readSavedPanelWidths())`, `workspace = $state(0)`, and a private `$state` drag `{ panel, startX, startWidth, width } | undefined`.
  - `fitted(commentsOpen, inspectorOpen): PanelFit` calls `fitPanels` with `saved`, except that a running drag's `width` replaces `saved[drag.panel]`, so the other panel and the stage react while the pointer moves.
  - `handleKey(panel, event, fit)`: `matchHandleKey(event)`; no match → return (the key falls through to the page dispatcher); on a match `preventDefault()` (13g1's dispatcher ignores prevented keys; the page never scrolls), then `saved[panel] = stepWidth({ width: fit[panel], max: fitMax(fit, panel), panel, step })` and save.
  - `startDrag(panel, x, fit)`: drag = `{ panel, startX: x, startWidth: fit[panel], width: fit[panel] }`. `moveDrag(x, fit)`: `drag.width = dragWidth({ ..., max: fitMax(fit, drag.panel) })`. `endDrag()`: when `drag.width !== drag.startWidth`, `saved[panel] = drag.width` and save; then drop the drag (a click or the halves of a double-click write nothing). `cancelDrag()`: drop the drag, no write.
  - `reset(panel)`: `saved[panel] = PANEL_LIMITS[panel].default` and save (the displayed width is that default fitted).
  - It saves with `savePanelWidths(saved)` on each key step, reset and moved drag end, never on a pointer move. `ponytail:` a held arrow saves about 30 times a second (one small `setState` each); upgrade: save on keyup / blur as the frame nudge does.
- `src/webview/DesignPage.svelte` (wiring only): one attachment on `.workspace` that sets `widths.workspace = node.clientWidth` at once (so the first paint is fitted, before the Stage's first measure) and then from a `ResizeObserver`, disconnected in its cleanup; one `$derived` `fit = widths.fitted(comments.commentsPanelOpen, picker.picking.mode === 'edit')`; passes `width`, `max` and the handle callbacks (bound to the panel id and `fit`) to `CommentsPanel` and `Inspector`. `.workspace` gains `overflow: hidden` (D3: below `320 + both mins`, or below the mins alone, the rightmost panel clips instead of the page scrolling; accepted).
- `src/webview/CommentsPanel.svelte`, `src/webview/Inspector.svelte`: width from a `width` prop via a `style:width` directive (CSSOM, CSP-safe); drop `max-width: 50%` / `max-width: 30%`. `src/webview/ui/theme.css`: remove `--cd-panel-w` and `--cd-inspector-w` (their only readers are these two panels; the TS limits are the one source).
- The stage (`.viewport`, `flex: 1 1 auto; min-width: 0`) keeps its ResizeObserver → `canvas.handleViewportSize` → `commitStageView`, so pan clamps and Fit all use the new viewport width; no stage-math change.
- **Done when** (`tests/browser/sidePanels.spec.ts`, new; harness viewport 1280 × 800 unless a test sets another with `page.setViewportSize`): with no handles yet, the panels draw at the default widths (320 / 296); a harness state with `panelWidths: { comments: 500, inspector: 400 }` and both open draws them at 500 / 400 at 1280 (stage 380), also after a reload and after a page switch; at viewport 900 × 800 with the same state both open the `boundingBox` widths are comments 280, inspector 300 and the stage at least 320; resizing back to 1280 restores 500 / 400; a reload at 900 with that state shows the fitted widths on first paint, and Fit all then places every frame inside the viewport rect.

### Step 3. Resize handles

- `src/webview/ui/ResizeHandle.svelte` (new primitive, domain-free): props `label`, `value`, `min`, `max`, `onkeydown`, `onDragStart(x)`, `onDragMove(x)`, `onDragEnd()`, `onDragCancel()`, `ondblclick`. Renders `<div role="separator" tabindex="0" aria-orientation="vertical" aria-label={label} aria-valuenow aria-valuemin aria-valuemax aria-valuetext="{value} px">` absolutely positioned inside the panel at `left: 0; top: 0; bottom: 0` (both `aside`s are `overflow: hidden`, so nothing may stick out), a hit area of `--cd-resize-hit` wide with `cursor: col-resize`; a 2 px `--cd-accent` line on its left edge on hover, focus and drag (its look, focus ring and drag state live only in `ui/`). `touch-action: none`. `src/webview/ui/theme.css` declares `--cd-resize-hit: 6px`.
- The primitive owns pointer capture and every end of a drag (a local `dragging` flag): `pointerdown` with the primary button → `setPointerCapture(event.pointerId)` on itself, `onDragStart(event.clientX)`; `pointermove` while dragging → `onDragMove(event.clientX)`; `pointerup` → `dragging = false`, `onDragEnd()`; `pointercancel`, or `lostpointercapture` while still dragging → `onDragCancel()`; its attachment's cleanup, when it unmounts mid-drag (`E`, `Escape` or `Shift+C` pressed during a drag, Edit dropped because frames vanished, an agent `open_page` remounting `DesignPage`) → `onDragCancel()`. So no drag outlives its handle. `ponytail:` no page-wide `user-select: none` during a drag; ceiling: text in the stage or a panel may show a selection while the pointer crosses it; upgrade: set `user-select: none` on `.workspace` while dragging if testing shows it.
- First in each panel's DOM (`aside` becomes `position: relative`), so Tab reaches the handle before the header buttons. Labels: "Resize comments panel", "Resize inspector". Rendered only while its panel is open.
- Wiring (in `DesignPage`): `onkeydown` → `widths.handleKey(panel, event, fit)`; `onDragStart` / `onDragMove` → `widths.startDrag` / `widths.moveDrag` with `fit`; `onDragEnd` → `widths.endDrag`; `onDragCancel` → `widths.cancelDrag`; `ondblclick` → `widths.reset(panel)`. Any key `handleKey` does not match falls through to the page dispatcher unchanged (so `E`, `Shift+C`, `?` still work from a focused handle).
- **Done when:** in `sidePanels.spec.ts`, for each panel: Tab reaches the handle; `ArrowLeft` widens by 8 and `Shift+ArrowLeft` by 64 (`aria-valuenow` and the `boundingBox` width agree), `ArrowRight` narrows, `Home` / `End` reach `aria-valuemin` / `aria-valuemax`; a double-click returns to the default; a mouse drag of 100 px left, starting 2 px inside the panel's left edge, widens by 100, also when the pointer passes over a frame's iframe; dragging the comments handle wider in a narrow window stops at the stage floor; with both open, dragging the inspector handle to its max keeps the stage at least 320 px wide mid-drag (before `pointerup`); the width survives a reload; `E` pressed on a focused inspector handle leaves Edit; mid-drag `E`, then Edit again → the inspector is back at its saved width and the next drag works; at viewport 900 with saved 500 / 400 (comments shown at 280), a click on the comments handle without moving, then resizing to 1280, restores 500.

### Step 4. One header with close, labelled toggle

- `src/webview/ui/PanelHeader.svelte` (new primitive): props `title`, `context?: Snippet`, `actions?: Snippet`, `closeLabel`, `closeTitle`, `closeKeyshortcuts`, `onClose`; `data-cd-panel-header` on its root. Layout: row 1 = title (the shipped uppercase small title style; `min-width: 0`, ellipsis), actions, close `IconButton` (`icon="close"`); actions and close never shrink or wrap (`flex: none`), so at the inspector's 240 px min the title ellipsizes first; row 2 = context (one line with ellipsis for text; the comments summary wraps as today). Bottom divider and paddings as the shipped `.head`.
- `src/webview/pageKeys.svelte.ts`: the `comments-panel` action's body becomes one public method `toggleCommentsPanel()` (toggle; when focus was inside `#cd-comments-panel`, `pinThread.stage?.focusViewport()`); the `#actions` entry calls it.
- `CommentsPanel.svelte`: header = `PanelHeader` with title "Comments", context = the shipped summary `<p>` (only when it shows today), close label "Close comments", title `shortcutTitle('Close comments', 'comments-panel', platform)`, `aria-keyshortcuts` from `ariaKeyshortcuts`. The handoff block moves out of the header into its own section right under it, unchanged. New props `platform`, `onClose`; `DesignPage` passes `keys.toggleCommentsPanel`.
- `Inspector.svelte`: header = `PanelHeader` with title "Inspector", actions = the shipped history and parent / child buttons, context = the shipped `.target` line when `view.kind !== 'empty'`, close label "Close inspector", title `shortcutTitle('Close inspector', 'mode-edit', platform)`. The live `announcement` paragraph stays inside the aside. New prop `onClose`; `DesignPage` passes `() => picker.handleChooseMode('interact')` (the picker already moves focus out of the inspector to the stage viewport before it unmounts; never gated on live frames, unlike the `E` key).
- Count badge: `count` moves from `ui/IconButton.svelte` (whose only caller is the toolbar toggle) to `ui/Button.svelte`: optional `count?: number`, the same `.count` look after the label, visual only; `IconButton` loses its `count` prop, `.count` CSS and the count sentence in its comment. `Toolbar.svelte`: the comments toggle becomes `Button variant="ghost" icon="comments" count={unresolvedCount}` with text "Comments", `aria-label` the shipped `Comments, N unresolved` / `Comments`, `aria-expanded`, `aria-controls="cd-comments-panel"`, the shipped key tooltip. The toolbar's shipped `flex-wrap: wrap` covers narrow panels.
- **Done when:** in `sidePanels.spec.ts`: the toolbar toggle's visible text is "Comments" plus the count, its accessible name and `aria-expanded` as before; the comments header's close button has title "Close comments (⇧C)" on macOS / "Close comments (Shift+C)" elsewhere (match the harness platform), closes the panel, and focus lands on the stage viewport; the inspector's close button (title "Close inspector (E)") leaves Edit (the Interact segment pressed), the inspector unmounts and focus lands on the stage viewport; both headers carry `data-cd-panel-header`. `tests/browser/keyboard.spec.ts`: `OTHER_ROWS` gains `panel-resize` and `panel-resize-ends` expectations (its "every keyed row of the key table has an expectation here" test and its type both require them). The badge locators move: `gallery.spec.ts` `'.icon-button .count'` → the `Button`'s `.count`, and `commentsPanel.spec.ts` (the "icon button's only visible text is its count badge" check) now expects "Comments" plus the count. Otherwise `commentsPanel.spec.ts`, `editMode.spec.ts` and `keyboard.spec.ts` stay green.

### Step 5. Gallery, docs and catalog

- `tests/browser/gallery.spec.ts`: states for the labelled toggle (0 and 3 unresolved), both headers, the inspector header at its 240 px min, a focused handle, both panels at min and at max, a narrow window (900) with both open, and the toolbar at a narrow width (600); both themes; WCAG contrast as the gallery checks. Bombic confirms nothing looks off (D2 is approved).
- Rule 08 owner catalog: `panelWidths.ts` (the one width rule `fitPanels`, `stepWidth`, `dragWidth`, `PANEL_LIMITS`, `STAGE_FLOOR`), `panelWidths.svelte.ts` (`PanelWidthsState`, created once by App), `ui/PanelHeader.svelte` (every side-panel header), `ui/ResizeHandle.svelte` (every resize handle), the count badge now on `Button` (rule 08's "an `IconButton` `label` says any count its badge shows" moves to `Button`), `savedState.ts` gains panel widths, `shortcuts.ts` gains `matchHandleKey`, `PageKeys.toggleCommentsPanel`.
- CHANGELOG (0.5.2: labelled Comments toggle, panel close buttons, resizable panels whose widths are kept while the Vibeboard tab stays open); README only where it describes the comments icon or panel width. Neither claims widths survive closing the tab.
- At `/complete`: `blueprint/build-plan.md` 13k line ("widths remembered per user" → "widths remembered while the panel tab is open") and the reference plan's D6 note (13k-D1 = (a): webview state, not host `globalState`); the system-map webview-state node and its prose gain `panelWidths` (the "Last verified" line names 13k: no message, disk, MCP or CSP change); `pnpm architecture:reviewed` after checking the diagram; the Notion version page records 13k-D1..D4 as approved.
- **Done when:** `pnpm gallery` run and shots reviewed; `pnpm verify` green; one full `pnpm test:browser` green.

## Files / areas

- New: `src/webview/panelWidths.ts`, `src/webview/panelWidths.test.ts`, `src/webview/panelWidths.svelte.ts`, `src/webview/ui/PanelHeader.svelte`, `src/webview/ui/ResizeHandle.svelte`, `tests/browser/sidePanels.spec.ts`.
- Changed: `src/webview/shortcuts.ts` (+ test), `src/webview/savedState.ts` (+ test), `src/webview/hostBridge.svelte.ts`, `src/webview/pageKeys.svelte.ts`, `src/webview/App.svelte`, `src/webview/DesignPage.svelte`, `src/webview/CommentsPanel.svelte`, `src/webview/Inspector.svelte`, `src/webview/Toolbar.svelte`, `src/webview/ui/Button.svelte`, `src/webview/ui/IconButton.svelte`, `src/webview/ui/theme.css`, `tests/browser/gallery.spec.ts`, `tests/browser/keyboard.spec.ts`, `tests/browser/commentsPanel.spec.ts`, `.claude/rules/08-svelte-chrome.md`, `CHANGELOG.md`; at `/complete`: `blueprint/build-plan.md`, `blueprint/reference/0.5.2-quality-of-life-plan.md`, `blueprint/context/system-map.md`, `docs/architecture/stamp.json`.
- Not touched: `src/disk/`, `src/mcp/`, `src/host/`, `src/panel/`, `skills/vibeboard/SKILL.md`, `src/webview/frame/` (no forwarded key: handle keys only fire with chrome focus).

## Data / contracts

- **Webview state** (`vscodeApi.setState`, the shipped one record): new optional key `panelWidths: { comments: number; inspector: number }`, integer CSS px. Read leniently per field (`parseSavedPanelWidths`: out of `[min, max]` or not an integer → that panel's default). Written only by `savePanelWidths(widths: PanelWidths)` as a plain snapshot, keeping every other key. Survives hide, reload and page switches; lost when the panel tab closes (the shipped webview-state lifetime; 13k-D1).
- **Limits** (D2): comments min 280, default 320, max 640; inspector min 240, default 296, max 480; stage floor 320; key step 8, Shift 64.
- **Key table rows** (scope `handle`, group View): `panel-resize` (`←`, `→`, Shift for 64), `panel-resize-ends` (`Home`, `End`). Never forwarded from a frame.
- **Separator ARIA:** `role="separator"`, `aria-orientation="vertical"`, `aria-valuenow` = fitted width, `aria-valuemin` = min, `aria-valuemax` = the effective max from `fitPanels`, `aria-valuetext` "<n> px", `aria-label` "Resize comments panel" / "Resize inspector".
- **No host message**, no disk, MCP or CSP change.

## Testing

- Vitest: `panelWidths.test.ts`, `savedState.test.ts`, `shortcuts.test.ts` (Step 1). Probes (≤ 3): flip the yield order in `fitPanels`; drop the stage floor; swap the drag sign.
- Browser: `tests/browser/sidePanels.spec.ts` (Steps 2-4, viewport per test as stated); `keyboard.spec.ts`, `commentsPanel.spec.ts`, `gallery.spec.ts` updates (Step 4); gallery shots (Step 5). Iterate per test; one full `pnpm test:browser` at the end.
- F5 (batched with other 0.5.2 items, not blocking review): drag a handle across a live frame in Cursor; widths survive hiding the panel tab and a webview reload; the close tooltips show the right key on the host OS.
- Not claimed: widths surviving a panel tab close and reopen (out of scope, 13k-D1).

## Notes for the AI

**Implementation notes (2026-12-07):**

- `PanelWidthsState.handle(panel, fit)` builds each panel's handle props (`HandleProps`: value, min, max and the bound callbacks), so `CommentsPanel` and `Inspector` take one `resize` prop instead of six callbacks; their width is `resize.value`.
- Pointer capture alone does not keep a drag that crosses a sandboxed frame's iframe in Chromium (the browser test proved it). `ui/ResizeHandle.svelte` backs it up as Stage does for frame gestures: while a handle drags (`data-dragging`), `:global(body:has([data-cd-resize-handle][data-dragging]) iframe)` gets `pointer-events: none` (in `ui/`, so no `theme.test.ts` exemption).
- `pointerdown` on a handle is not prevented, so a press focuses it (E / Shift+C during a drag reach the dispatcher from the focused handle).
- `Button` now draws the toggle-on look for `aria-expanded="true"` as well as `aria-pressed` (IconButton did, and the comments toggle moved to Button); the Pages button also shows it while its menu is open.
- `STAGE_FLOOR`, `WIDTH_STEP` and `WIDTH_STEP_LARGE` are module-private (knip: unused exports); the test pins 320 itself.
- `editMode.spec.ts` "one column under 260px" and the gallery's `inspector narrow-one-column` used the dropped `max-width: 30%`; both now press `Home` on the inspector handle (240 px). `commentsPanel.spec.ts`'s empty-state toggle text is now "Comments".

- Rule 08 applies throughout: container vs view, one job per rune, `--cd-*` tokens only, no `style="..."` (use `style:` directives), no `:focus-visible` / `:global(` outside `ui/` (the handle's focus and drag looks live in `ui/ResizeHandle.svelte`); `theme.test.ts` must stay green unchanged.
- `DesignPage.svelte` is already ~550 lines: keep its additions to wiring (one attachment, one `$derived`, props, one `overflow` line); the logic sits in `panelWidths.ts` / `panelWidths.svelte.ts`.
- Never compare `event.key` for a table row outside `shortcuts.ts`; `matchHandleKey` is the handle's matcher and returns the `WidthStep`.
- Base width: every key step, drag start and the `min` / `max` steps start from the displayed (fitted) width, which is `aria-valuenow`; only a reset starts from the default.
- The inspector's container query (`width < 260px` → one field column) keeps working at the new widths; check it at the 240 px min in the gallery.
- The comments panel keeps `margin-left: auto` and `order: 1`; the inspector `order: 2` (DOM order inspector → comments → stage keeps the Tab order).
- `Shift+C` and `E` already exist in the table; the close buttons reuse their rows for the tooltip and `aria-keyshortcuts` only.
- A closed comments panel keeps the always-mounted `aside` (the toggle's `aria-controls`); its handle renders only while open.

## Open questions

None open. Approved by Bombic 2026-12-07 (record in the Notion version page at `/complete`):

- **13k-D1. Where widths are remembered:** (a) webview state only. Survives hide, reload and page switches; lost when the panel tab closes. Host `globalState` is not built.
- **13k-D2. Limits:** comments 280 / 320 / 640, inspector 240 / 296 / 480 (min / default / max); key step 8, Shift 64.
- **13k-D3. Too narrow for both:** when `workspace < 320 + the open panels' mins` (about 840 px with both open), both panels stay at their mins and the stage goes below 320; no auto-close. Below the mins alone, `.workspace` clips the rightmost panel.
- **13k-D4. Handle keys in the `?` sheet:** yes, two `handle` rows under View.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":29870,"specSha256":"9c4af95d8203baa9a2bdf0326eeb207519601cb628eeca0b46266fdc6a2fc627","branch":"refs/heads/feature/side-panels","head":"66224ee9c3c237d5c9813a21207e4894b25d61b5","baseRef":"refs/heads/main","baseCommit":"66224ee9c3c237d5c9813a21207e4894b25d61b5","sourceTree":"5e6619d8b1b1b2583b846028d2e6ba3e789ce11a","landing":"local-merge","absentOptional":[]} -->

## Try it now

Open the Vibeboard panel (F5 on `fixtures/dev-workspace`, then **Vibeboard: Open Artboard**).

1. The toolbar shows a **Comments** button with the unresolved count. Click it: the comments panel opens with a header (title, summary line, × whose tooltip reads "Close comments (⇧C)" on macOS). Click ×: the panel closes and focus is on the canvas.
2. Press **E** for Edit: the inspector opens with the same header (Undo / Redo / parent / child, × "Close inspector (E)"). Click ×: Edit ends.
3. With a panel open, drag the thin handle on its left edge, also across a live frame: the panel resizes. Tab to the handle and press ← / → (8 px; Shift 64 px), Home / End (narrowest / widest); double-click resets.
4. Open both panels and narrow the window: the comments panel shrinks first, then the inspector; the canvas keeps at least 320 px. Widen the window: the chosen widths come back.
5. Hide the panel tab and show it again, or reload the webview, or switch page: the widths stay. Close the tab and reopen it: they reset to the defaults (by design, 13k-D1).

Wrong result: a handle arrow that also moves the pick or scrolls the page, a drag that stops over a frame, or a canvas narrower than 320 px while the window is wider than about 840 px with both panels open.
