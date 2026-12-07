# Feature: No focus stealing

**From build-plan:** feature 13b
**Build attempt:** 1
**Status:** verified (written at `/feature` 2026-12-06; revised at `/feature-review-fix` 2026-12-06; D15, D18 and 13b-D1 to 13b-D4 approved by Bombic as recommended 2026-12-06; built at `/implement` 2026-12-07; `/audit current` reviews 2026-12-07: F-321 to F-340 all closed except F-333 (invalid); rebased onto 13p (91dd221) 2026-12-07; `pnpm verify` green and one full `pnpm test:browser` green (322 passed, 250 skipped: gallery and showcase) after a load-only flash-timing fix in `commentsPanel.spec.ts`, and `pnpm gallery` green (246 passed), at `/complete` 2026-12-07; the F5 rows (a)–(f), the F-335 check, the activity-bar badge and the tab-focus / editor-group checks are pending — batched F5 on main)
**Branch:** feature/no-focus-stealing

## Goal

An Agent's write never changes which tab the user sees or types in, and the user can still find
the new work in one action (LT-14; LT-15 #7).

Today the watcher answers every `.ensure-panel` marker with `openArtboardPanel({ preserveFocus:
true })`, which runs `currentPanel.reveal(undefined, true)` on a panel that already exists
(`src/host/watchArtboardDisk.ts`, `src/panel/openArtboardPanel.ts`). Keyboard focus stays, but the
panel's tab jumps to the front of its group, over the user's file or agent chat in that group. The
marker is written on every `set_artboard` and by `create_page`, so six creates are six reveals.

After 13b:

- **Guard.** An Agent-triggered open never reveals a panel that exists, visible or hidden. With no
  panel it still opens one beside the active editor without focus (a single editor group splits
  once: D15).
- **Awareness, none of which takes focus, moves a tab or moves the view (D18):**
  - a **stage chip** (`Agent added Pricing v4` + **Show**) while Agent work on this page is off
    screen; Show centres the newest such frame and flashes its outline;
  - a **title dot** on each frame label the Agent added or changed, until the user has seen it;
  - a **page dot** on the Pages button and on that page's row for changes on another page;
  - a **badge** on the Vibeboard activity-bar container (on the native Pages view) while the panel
    is not visible, counting pages with changes the panel has not shown, plus `updated` on those
    rows.
- The chip is the first `ui/Toast.svelte`, the toast primitive 13l and 13m reuse.

Sources: build-plan 13b; `blueprint/reference/0.5.2-quality-of-life-plan.md` (13b, repo fact
"Focus (LT-14)", D15, D18, review note "13b (marker semantics) ... record an architecture review").
D15 and D18 are still proposals: this spec is written to their recommendation and lists them, with
13b-D1 to 13b-D4, under Open questions.

**Parallel lanes.** Written against main `3aa7197`. `/implement` starts only after **13g1** has
landed on main (13b uses its `CanvasState.revealFrame`, `CanvasState.setStop`,
`Stage.focusStop(id, { reveal })` and the frame label's new accessible name; 13g1's landed code is
what counts, not its spec's name list). Rebase also on **13a** and **13c** if they have landed
(shared docs and `SKILL.md`; 13c's "marker only for the open page" composes with this guard).
Decisions from those specs that 13b reuses, never contradicts:

- **13c (D14, approved):** a write to a page that is not open never opens, reveals or switches the
  panel and writes no marker. So 13b's "with no panel, open one beside" covers open-page writes
  only; work on another page shows as the page dot and the badge, never as an open.
- **13c (D19, approved):** `create_page({ open: false })` creates a page without moving the panel:
  13b shows it as a page dot (a page the chrome has not seen).
- **13p:** the empty state in `DesignPage.svelte` is 13p's; 13b adds nothing to it. 13p's agent
  status rides `ui:status`; 13b adds no host message at all.
- **13g1 / 13g2:** `revealFrame` is "the one frame-reveal path" (it centres the frame with its
  label and lowers the zoom only when that box does not fit; it does not move the stop, so callers
  call `setStop`, as 13g1's own `N` key does). 13g2 plans a frame flash passed to Overlay as
  `pinThread.flashOutline ?? canvas.frameFlashOutline`. 13b introduces `CanvasState.flashFrame(id)`
  and `frameFlashOutline` with that wiring, and 13g2 calls them.
- **13l (spec in progress):** its Undo toast reuses `ui/Toast.svelte`. If 13l lands first with its
  own toast primitive, 13b uses that one instead and adds no second.

## In scope

1. **Watcher guard** (`watchStep.ts`, `watchArtboardDisk.ts`): the marker opens a panel only when
   none exists; with a panel it refreshes and deletes the marker, no reveal.
2. **Frame awareness in the chrome:** one pure rule decides which frames changed outside this panel
   (added, or new content) from the merged frame records, so the user's own edits, undo / redo and
   a stale pre-write refresh never count. Per-page state class `AgentWork`: unseen frames, the
   chip, seen-marking, webview-state persistence (survives a hidden panel's reload).
3. **Title dot** on Stage's frame labels and a suffix on their accessible name.
4. **Stage chip** (`ui/Toast.svelte`) with **Show** (reveal, flash, stop, focus hand-off) and a
   dismiss button.
5. **Frame flash** in `CanvasState` (`flashFrame`, `frameFlashOutline`).
6. **Page dot:** `PagesMenuState` keeps a seen `updatedAt` per page (webview state); `pageRows`
   marks unseen rows; the Pages button shows a dot when any other page is unseen.
7. **Sidebar badge** on the native Pages tree view while the panel is not visible, and `updated` in
   the description of rows with changes the panel has not shown; `readSidebarPages` gains
   `updatedAt` (through `listPages`).
8. **Two `ui/` primitives:** `Toast.svelte`, `Dot.svelte`.
9. Skill line on `panelEnsured` (First design step 2), README, CHANGELOG, rules 05 and 08 owner
   catalogs, system map and architecture diagram (last step).

## Out of scope

- Any MCP tool, argument, result or error change (13c owns `pageId`, `create_page({ open })` and
  the marker-only-for-the-open-page rule). `panelEnsured` keeps its meaning (the marker was
  written).
- Any host ↔ chrome or sidebar message change. Awareness is computed in the chrome from
  `canvas:updated` (frame `hash`, `pages[].updatedAt`) and on the host from `listPages`.
- "Follow agent" or any automatic view move (D18: a later opt-in). The shipped
  `commitStageView(this.#stageView)` clamp after each canvas update stays as is.
- Key bindings for Show or dismiss (13g owns the key table; 13o audits gaps). The chip is reached
  with Tab.
- Frame-level dots for a page first staged after its changes happened (no baseline: see Notes,
  ponytail), a live-region announcement for changes on another page, the `vibeboard.home` webview
  view (13a / 13p own its files), Cursor's own chat tabs.
- Telling Agent edits from hand edits of `.vibeboard/` files (13b-D3).
- An Agent-written frame script that calls `focus()` (F5 check only; a fix is a follow-up `/fix`
  if it steals focus).
- Notion: `/complete` records the shipped decisions on the release page.

## Build loop

`workflow.stepReview` is `feature`: build the steps in order, each green on its own `Done when`,
then one review at the end. `workflow.checkpointCommits` is `disabled`: no commit per step;
`/complete` makes the feature commit. Iterate narrowly (`pnpm exec vp test <file>`; for chrome
work `vp build -c vite.webview.config.ts`, then `playwright test -c tests/browser
tests/browser/agentWork.spec.ts --grep "<test>"`); run the full `pnpm test:browser` once at the end
of Step 7, `pnpm gallery` once (the chrome's look changes), and `pnpm verify` at the end of Steps 1,
6 and 8. Svelte edits follow rule 08 (Svelte MCP docs first, `svelte-autofixer` after every edit;
in Claude Code through `svelte-file-editor`). Step 8 edits watched system-map sections (marker
semantics, the sidebar read), so it records an architecture review (`pnpm architecture:render`,
check, `pnpm architecture:reviewed`) before `/complete`.

## Build steps

- [x] **Step 0. Rebase and gates.** Stop if Bombic answered D15, D18 or any of 13b-D1 to 13b-D4
  differently from the recommendation: the spec is revised first. Confirm 13g1 is on main (`git
  log main --oneline` shows it). Rebase `feature/no-focus-stealing` onto main (`git rebase
  --autostash main`; only this spec, its overview and the review packet are uncommitted). Run
  `pnpm verify` green. Read the landed code for these 13g1 members and their signatures:
  `CanvasState.revealFrame(id)`, `CanvasState.setStop(id)`, `CanvasState.stopId`,
  `Stage.focusStop(id, { reveal })`, the frame label's accessible name in `Stage.svelte`. Re-read,
  as main now has them: `DesignPage.svelte`, `Stage.svelte`, `canvasState.svelte.ts`,
  `App.svelte`, `PagesMenu.svelte`, `pagesMenuState.svelte.ts`, `sidebarView.ts`,
  `sidebarPages.ts`, `extension.ts`, `openArtboardPanel.ts`, and the `SKILL.md` First design step 2.
  If 13g1 has not landed, or a member above is missing or has another signature, stop and report;
  do not build a reveal or stop path here.
  - **Done when:** the branch sits on a main containing 13g1, `pnpm verify` passes, and the members
    above are found with those signatures.

- [x] **Step 1. Watcher guard.**
  - `watchStep.ts`: `markerChecked` gains `panelExists: boolean`. `WatchEffect` gains
    `'clearMarker'`. `markerChecked` with `exists: false` is unchanged (`ignore`, pending
    cleared). With `exists: true`: `panelExists: false` → `'openPanel'` (as today); `panelExists:
    true` → `'clearMarker'`. Both keep the state pending until `opened`.
  - `watchArtboardDisk.ts`: pass `panelExists: hasCurrentArtboardPanel()` at the marker check.
    Effect `'openPanel'`: today's sequence (open with `preserveFocus: true`, refresh, delete
    marker, `opened`). Effect `'clearMarker'`: the same sequence without the open. Anything else
    returns. Comment on the guard: an Agent write never brings an existing panel's tab forward
    (D15); `ponytail:` the panel can close between the check and the refresh, and that write then
    opens nothing; upgrade path: re-check after the refresh and open when gone.
  - `openArtboardPanel.ts` unchanged in this step (its `reveal` branch now serves only user opens).
  - Tests in `src/host/watchStep.test.ts`: every existing `markerChecked` case gains `panelExists:
    false` and keeps its result; new rows: `exists: true, panelExists: true` → `'clearMarker'`,
    state `{ markerPending: true }`; `exists: false, panelExists: true` → `'ignore'`, pending
    cleared; after `'clearMarker'`, `opened` → idle.
  - **Done when:** `pnpm exec vp test src/host/watchStep.test.ts` passes and `pnpm verify` is
    green.

- [x] **Step 2. Pure rules and saved state.**
  - New `src/webview/agentWork.ts` (node-free, DOM-free; the host value-imports it): the types and
    rules under Data / contracts (`frameChanges`, `markFramesSeen`, `agentChip`,
    `agentWorkSuffix`, `notePages`, `unseenPageIds`, `MAX_SAVED_AGENT_ENTRIES`). Every rule takes
    one object argument. Colocated `agentWork.test.ts`.
  - `stageGeometry.ts`: `framesOnScreen({ frames, view, viewportWidth, viewportHeight }):
    ReadonlySet<string>` → the ids whose screen rect (`stageToScreen` of the frame's `x`, `y` and of
    `x + width`, `y + height`) overlaps the viewport `[0, viewportWidth) × [0, viewportHeight)` by
    more than 0 px in both axes; empty when `view` is undefined or the viewport has no size. Test
    in `stageGeometry.test.ts`.
  - `savedState.ts`: `parseSavedAgentWork(state, pageId): PageWork | undefined` and
    `parseSavedSeenPages(state): SeenPages | undefined` (shapes under Data / contracts; a bad entry
    drops alone; Maps, never plain-object lookups; `isPageId` for page keys, `isArtboardHash` for
    hashes; at most `MAX_SAVED_AGENT_ENTRIES` entries per map). Tests in `savedState.test.ts`.
  - `hostBridge.svelte.ts`: `readSavedAgentWork(pageId)`, `saveAgentWork({ pageId, work, pageIds
    })`, `readSavedSeenPages()`, `saveSeenPages(seen)`. `saveAgentWork` writes this page's entry;
    when `pageIds` is non-empty it also drops entries of pages not in it, never this page's. Each
    spreads `savedRecord()` like the shipped savers and writes plain objects built with
    `Object.fromEntries` (structured clone, no `$state` proxy).
  - `pagesMenu.ts`: `PageRow` gains `unseen: boolean`; `pageRows` takes `unseenIds:
    ReadonlySet<string>`. Test in `pagesMenu.test.ts`.
  - **Done when:** `pnpm exec vp test src/webview` passes with the cases under Testing, and
    `pnpm exec vp check` is clean.

- [x] **Step 3. Primitives: `ui/Dot.svelte`, `ui/Toast.svelte`.**
  - `Dot.svelte`: an `aria-hidden="true"` span, `--cd-agent` fill, round, size token
    `--cd-dot-size` (new in `theme.css`'s size section). No props (the meaning is in the parent's
    accessible text).
  - `Toast.svelte`: props under Data / contracts. Always rendered by its caller: the status text is
    a `role="status"` element that exists while `message` is `undefined` (empty), so a new message
    is announced; the visible box (message, action `Button` ghost, dismiss `IconButton` `close`)
    renders only with a message. The message is one line, ellipsized (`text-overflow: ellipsis`)
    with its full text as `title`. Stops `pointerdown` and `wheel`, like `Widget`, so the stage
    never pans or zooms from it. Look: `--cd-bg-widget`, `--cd-shadow-widget`, `--cd-radius-md`,
    `--cd-space-*`. Never focuses itself.
  - Rule 08 catalog: `Toast.svelte` every toast; `Dot.svelte` every unseen-work dot.
    `theme.test.ts` passes untouched (fix the code, not the guard).
  - **Done when:** `pnpm exec vp check` (incl. `svelte-check`) and `theme.test.ts` pass;
    `svelte-autofixer` is clean on both files.

- [x] **Step 4. `AgentWork`, title dot, frame flash, chip.**
  - `CanvasState`: `#frameFlash: { frameId, sequence } | undefined` (`$state.raw`),
    `flashFrame(id)`, derived `frameFlashOutline` (the frame's whole rect through
    `frameOutline({ view, frames: displayFrames, target: { frameId, rect: { x: 0, y: 0, width,
    height } } })`), and one `$effect` clearing it after `JUMP_FLASH_MS` (restarted per sequence,
    as `PinThread` does). `DesignPage` passes `pinThread.flashOutline ?? canvas.frameFlashOutline`
    to Stage's `flashOutline`.
  - New `src/webview/agentWork.svelte.ts`: class `AgentWork`, created once by `DesignPage` after
    `CanvasState` (`new AgentWork({ pageId, canvas, pageIds })`, `pageIds` a getter over
    `pages.pages`' ids). Owns `#work` (`PageWork | undefined`, `$state.raw`) and `#focused`
    (`$state`, initialised to `document.hasFocus()` in the constructor); derived `unseen` (the
    `PageWork.unseen` map, empty without work), `onScreen` (`framesOnScreen` over
    `canvas.displayFrames`, `canvas.committedView`, `canvas.viewportWidth`,
    `canvas.viewportHeight`) and `chip` (`undefined` while `canvas.committedView` is `undefined`,
    else `agentChip({ work, onScreenIds: onScreen, labelOf: (id) => frameLabel(canvas.frames, id)
    })`). Methods: `noteCanvas(before)`, `show()` (returns the target id or `undefined`),
    `dismiss()`. Effects, one job each:
    1. window `focus` / `blur` listeners set `#focused` from `document.hasFocus()` (on `blur`,
       re-read in a `setTimeout(0)`, since focus moving into a frame's iframe blurs the window
       while `hasFocus()` stays true); cleanup removes both and clears the timer;
    2. while `#focused` and `canvas.committedView` is set: the ids in both `onScreen` and `unseen`;
       when there is none, do nothing; else `#work = markFramesSeen({ work, ids })` (which returns
       the same object when nothing was removed, so the effect never feeds itself);
    3. `saveAgentWork({ pageId, work, pageIds })` on every change of `#work` (skipped for the `''`
       page and while `#work` is `undefined`).
  - `DesignPage.applyCanvas`: `const before = canvas.frames` before `canvas.applyCanvasUpdated`,
    then `agentWork.noteCanvas(before)` after it. `noteCanvas` (skipped for the `''` page): on the
    first apply of the mount, `#work = frameChanges({ work: readSavedAgentWork(pageId), frames:
    canvas.frames })` (saved `undefined` means a baseline: nothing flagged); on later applies,
    `frameChanges({ work: #work, frames, adopted: before })`. Built: the save effect also merges
    the records' current non-empty hashes into the saved `known`, re-saving when a record hash
    changes, so an adopted own save survives a hide before its echo (F-323); and an `$effect.pre`
    in `DesignPage` moves focus to the stage when the chip goes while one of its buttons holds
    focus (F-322).
  - `Stage.svelte`: new prop `agentWork: ReadonlyMap<string, FrameWork>` (the unseen map). A
    label whose id is in it renders `<Dot />` after the name inside `.label-chip`, and its
    accessible name (13g1's) ends with `agentWorkSuffix({ kind })`. No other Stage change.
  - Chip: `DesignPage` renders `<Toast>` as the last Stage child (viewport-local layer, after Pins,
    the thread and the popover, so the Tab order is the stop, the pins, then the toast's buttons),
    positioned bottom-centre by a scoped wrapper class; `message = agentWork.chip?.text`,
    `actionLabel="Show"`, `actionAriaLabel = agentWork.chip?.showLabel`, `dismissLabel="Dismiss"`.
    `onAction`: `const id = agentWork.show()`; if defined: `canvas.revealFrame(id)`,
    `canvas.flashFrame(id)`, `canvas.setStop(id)`; then, when `agentWork.chip` is now `undefined`,
    `pinThread.stage?.focusStop(id, { reveal: false })` (the Show button is gone; focus goes to
    that frame's label, never `body`; the view is already placed). `onDismiss`:
    `agentWork.dismiss()`, then `pinThread.stage?.focusViewport()` (the dismiss button is gone).
  - Create `tests/browser/agentWork.spec.ts` with cases 1-7 under Testing.
  - **Done when:** cases 1-7 pass and the existing `stage.spec.ts`, `pins.spec.ts`,
    `editMode.spec.ts` and `keyboard.spec.ts` pass.

- [x] **Step 5. Page dot.**
  - `PagesMenuState`: `#seen: SeenPages | undefined` (`$state.raw`; from `readSavedSeenPages()` at
    construction, `undefined` when nothing valid was saved). `setPages(pages)` becomes
    `setPages(pages, stagedPageId)`: `#seen = notePages({ seen: #seen, pages, stagedPageId })`,
    then `saveSeenPages(#seen)` when it is defined; derived `unseenIds = unseenPageIds({ seen:
    #seen, pages, stagedPageId })` with the staged id of the last `setPages`. `App.svelte` passes
    `message.pageId` (the page this message stages or keeps, not the previous `stage.pageId`).
  - `PagesMenu.svelte`: rows from `pageRows({ ..., unseenIds })`; a row with `unseen` renders
    `<Dot />` after its title and the visually hidden text `, changed`; the page button renders
    `<Dot />` after the title when any row is unseen, and its visually hidden text becomes `Page: `
    before the title and `, changes on other pages` after it (Svelte text). The open page's row is
    never unseen.
  - Add cases 8-9 to `tests/browser/agentWork.spec.ts`.
  - **Done when:** cases 8-9 pass and `pagesMenu.spec.ts`, `pages.spec.ts` pass.

- [x] **Step 6. Sidebar badge.**
  - `sidebarPages.ts`: `readSidebarPages` keeps `assertDirOwned`, then reads through `listPages`
    (one read: project, titles, `updatedAt`, `openPageId`) instead of `readProjectFile`; the page
    row gains `updatedAt: string | null`. Update its header comment (lstats every page file now;
    still never resolves, locks or writes). New pure rules (under Data / contracts):
    `nextPagesSeen({ seen, rows, panelVisible })` and `pagesBadge({ seen, rows, panelVisible })`.
  - `openArtboardPanel.ts`: export `isArtboardPanelVisible = () => currentPanel?.visible ===
    true`. `ArtboardPanelHandlers` gains `onViewState: () => void`, called after the `currentPanel
    = panel` assignment and before `return` in `openArtboardPanel`, on every
    `onDidChangeViewState`, and in `onDidDispose` after `currentPanel = undefined`.
  - `sidebarView.ts`: module state `seen` (`SeenPages | undefined`), `rows` (the last read's
    rows, `undefined` before one), the tree view, the ports and a run counter (last started wins).
    `refreshSidebarPages()` becomes: read `readSidebarPages`; unless a newer run started, `rows =`
    the read, `seen = nextPagesSeen({ seen, rows, panelVisible: isArtboardPanelVisible() })`,
    `pagesView.badge = pagesBadge({ seen, rows, panelVisible })`; then fire the tree change.
    `getChildren` returns `rows` when a run has completed, else reads (so the tree never adds a
    second sweep per settle). Built: `seen` resets (a new baseline) when the read's workspace root
    differs from the one it belongs to (F-321). `toTreeItem` reads the module's unseen set (built): description `open`, `updated`,
    `open, updated` or none. Comment: `ponytail:` each watcher settle and each panel view-state
    change (focus moves between groups included) costs one page-list sweep (O(pages × files)
    lstats) next to the panel refresh's own; upgrade path: share the panel refresh's list while a
    panel exists.
  - `extension.ts`: `setArtboardPanelHandlers({ ..., onViewState: refreshSidebarPages })`.
  - Tests in `sidebarPages.test.ts`: `readSidebarPages` rows carry `updatedAt` (the existing cases
    still pass); `nextPagesSeen` and `pagesBadge`: first page list with no baseline sets one and
    shows nothing; `[]` (untrusted, no folder) and a list holding an `error` row leave `seen`
    unchanged and never set a baseline (trust granted later: no badge for existing pages); hidden
    after a change on the open page → badge 1 with its title; visible → no badge, rows of pages
    other than the open one stay `updated` until that page is open while visible; 3 unseen pages →
    `New changes on 3 pages`.
  - **Done when:** the tests pass and `pnpm verify` is green.

- [x] **Step 7. Agent text, docs, browser run, gallery.**
  - `SKILL.md` First design step 2, merged in place (13c may have added a `pageId` sentence to the
    same step: keep it, wherever it sits): replace "When the result has `panelEnsured: true`,
    Vibeboard asked the panel to open; it opens in a trusted editor window that has this folder
    open. If no panel appears, ask the user to run **Vibeboard: Open Artboard** from the Command
    Palette." with: `When the result has panelEnsured: true and no Vibeboard panel is open, one
    opens beside the user's editor without taking focus, in a trusted editor window that has this
    folder open. An open panel is never brought to the front, even when hidden behind another tab:
    tell the user what you added and on which page (the panel and the Vibeboard sidebar mark it). If
    no panel appears and the user wants one, they run **Vibeboard: Open Artboard** from the Command
    Palette.` (code spans as in the file). Not an Essentials line.
  - README, near the panel's description: one "Agent work" bullet group: the chip and Show, title
    dots, page dots, the sidebar badge (a page counts as changed for any change to its files,
    comments and layout included); "Vibeboard never moves your view and never brings an open panel
    forward on its own; with no panel open, an Agent's first frame opens one beside your editor
    without taking focus." CHANGELOG `[Unreleased]`: one Fixed line (LT-14) and one Added line
    (awareness).
  - Gallery: scenes in `tests/browser/gallery/states/stage.ts` (chip with one frame, chip with
    six, title dots) and `states/pagesMenu.ts` (page dot on the button and a row), both themes,
    WCAG contrast passes.
  - **Done when:** full `pnpm test:browser` passes, `pnpm gallery` passes with the new scenes, and
    `agentSkill.test.ts` passes.

- [x] **Step 8. Map, catalogs, diagram.**
  - `system-map.md` Runtime map: edge `Watcher --> Panel` becomes "refreshPanel when a panel is
    open; .ensure-panel opens a panel only when none exists (beside, preserveFocus), never reveals
    one"; `Watcher --> Disk` "deletes .ensure-panel after that refresh"; the Sidebar node adds
    "Pages view badge (while the panel is not visible) and 'updated' rows"; edge `Sidebar --> Disk`
    "readSidebarPages: assertDirOwned .vibeboard, then listPages (project.json, lstat of each
    page's files for updatedAt), never resolves, locks or writes. A row: ..." (rest unchanged); the
    `Watcher --> Sidebar` edge adds the badge; a new edge `Panel --> Sidebar` "onViewState:
    refreshSidebarPages"; the State node adds `agentWork, seenPages`. "Panel open and handshake":
    `H->>H: openArtboardPanel (preserveFocus) only when no panel exists`. New short section "Agent
    work awareness (13b)" (rules, persistence, what counts as seen, the badge). "Last verified"
    line.
  - Rules: 05 Host catalog (`watchStep` `panelExists` / `clearMarker`, `isArtboardPanelVisible`,
    `onViewState`, the `sidebarView.ts` badge, `sidebarPages.ts` `nextPagesSeen` / `pagesBadge`,
    and under "Chrome reused by host" `src/webview/agentWork.ts`); 08 chrome catalog
    (`agentWork.ts`, `agentWork.svelte.ts` `AgentWork`, `framesOnScreen`, `flashFrame` /
    `frameFlashOutline`, `ui/Toast.svelte`, `ui/Dot.svelte`, the saved-state parsers).
  - `docs/architecture/diagram.json` (the changed edges and the new one, + `doc-map.json` for the
    new edge), then `pnpm architecture:render`, check the diagram against the watched sections,
    `pnpm architecture:reviewed`. A `stamp.json` conflict on rebase: delete, render, check, review
    (`docs/architecture/README.md`).
  - **Done when:** `pnpm verify` is green (architecture gate included) and `frameMessages.test.ts`
    (map identifiers) passes.

- [ ] **Step 9. F5 (manual, `/check`).** The F5 list under Testing, in VS Code and in Cursor.
  - **Done when:** every F5 row is recorded pass, or a failing row is a `findings.md` entry.

## Files / areas

Changed (13b):

- Host: `src/host/watchStep.ts` (+ test), `src/host/watchArtboardDisk.ts`,
  `src/host/sidebarView.ts`, `src/host/sidebarPages.ts` (+ test), `src/panel/openArtboardPanel.ts`,
  `src/extension.ts`.
- Chrome: `src/webview/agentWork.ts` (new, + test), `src/webview/agentWork.svelte.ts` (new),
  `src/webview/stageGeometry.ts` (+ test), `src/webview/savedState.ts` (+ test),
  `src/webview/hostBridge.svelte.ts`, `src/webview/canvasState.svelte.ts`,
  `src/webview/DesignPage.svelte`, `src/webview/Stage.svelte`, `src/webview/App.svelte`,
  `src/webview/pagesMenuState.svelte.ts`, `src/webview/pagesMenu.ts` (+ test),
  `src/webview/PagesMenu.svelte`, `src/webview/ui/Toast.svelte` (new), `src/webview/ui/Dot.svelte`
  (new), `src/webview/ui/theme.css` (`--cd-dot-size`).
- Tests: `tests/browser/agentWork.spec.ts` (new), `tests/browser/gallery/states/stage.ts`,
  `tests/browser/gallery/states/pagesMenu.ts`.
- Text: `skills/vibeboard/SKILL.md`, `README.md`, `CHANGELOG.md`, `.claude/rules/05-single-job.md`,
  `.claude/rules/08-svelte-chrome.md`, `blueprint/context/system-map.md`,
  `docs/architecture/{diagram.json,doc-map.json}` (+ `architecture.html`, `stamp.json` by the
  scripts).

Unchanged: MCP (`src/mcp/`), disk (`src/disk/`; `listPages` is reused as is), every host ↔ chrome
and sidebar message and schema, `panelOutbox.ts`, `refreshPanel.ts`, `handleOpenArtboard.ts`, the
frame runtime, both CSPs.

**Shared with other lanes** (for the merge order):

- **13g1** (prerequisite, lands first): `DesignPage.svelte`, `Stage.svelte`,
  `canvasState.svelte.ts`, `tests/browser/gallery/*`, rule 08, system map, `docs/architecture/`.
- **13a**: `skills/vibeboard/SKILL.md`, `README.md`, `CHANGELOG.md`, rule 05, system map,
  `docs/architecture/`. No code file in common.
- **13c**: `skills/vibeboard/SKILL.md` (the same First design step 2: 13c adds a `pageId`
  sentence), `README.md`, `CHANGELOG.md`, rule 05, system map (13c edits the Tools → Disk edge's
  marker text, 13b the Watcher and Sidebar edges), `docs/architecture/`. No code file in common.
- **13p**: `DesignPage.svelte` (13p replaces the `EmptyState` block; 13b adds `AgentWork` and the
  Toast as a Stage child), `App.svelte` (13p adds `agentStatus`; 13b the `setPages` argument),
  `src/extension.ts`, `tests/browser/gallery/states/stage.ts`, README, system map.
- **13h** (built): possibly `src/panel/openArtboardPanel.ts`, `src/extension.ts`, system map,
  `docs/architecture/`.
- **13l**: `ui/Toast.svelte` (reuses 13b's; whichever lands first owns it).
- **13g2** (deferred): calls `flashFrame` / `frameFlashOutline` and keeps the Overlay `??` wiring.

Merge order this spec needs: **13g1 → 13a → 13c → 13b**, then 13p and 13l rebase on 13b. 13h may
land anywhere before 13b. Every one of these renders the architecture diagram: the later lane
follows the `stamp.json` protocol.

## Data / contracts

**Watcher** (`stepWatch`, pure; the disk and settled rows are unchanged):

| State | Event | Next state | Effect |
| --- | --- | --- | --- |
| pending | `markerChecked { exists: false, panelExists: any }` | idle | `ignore` |
| pending | `markerChecked { exists: true, panelExists: false }` | pending | `openPanel` |
| pending | `markerChecked { exists: true, panelExists: true }` | pending | `clearMarker` |
| any | `opened` | idle | `ignore` |

Shell: `openPanel` = open (`preserveFocus: true`, which is `ViewColumn.Beside`), refresh, delete
the marker, `opened`. `clearMarker` = refresh, delete the marker, `opened`. No path reveals.

**Frame work** (`agentWork.ts`):

```ts
type FrameWorkKind = 'added' | 'updated';
type FrameWork = { kind: FrameWorkKind; sequence: number };
type PageWork = {
  known: ReadonlyMap<string, string>;   // frame id -> disk hash last taken in (never '')
  unseen: ReadonlyMap<string, FrameWork>;
  sequence: number;                     // last sequence handed out
  dismissed: number;                    // the chip ignores unseen sequences <= this
};
const MAX_SAVED_AGENT_ENTRIES = 1000;
```

- `frameChanges({ work, frames, adopted? }): PageWork`, where `frames: readonly { id: string; hash:
  string }[]` are the **merged** records after `mergeCanvasFrames`, `work: PageWork | undefined`,
  and `adopted` (built: the override moved from `noteCanvas` into the rule) the records before this
  post, whose non-empty hashes overwrite `work.known` first (adopted own saves win):
  - `work` undefined (baseline): `known` = every frame with a non-empty hash; `unseen` empty;
    `sequence` 0; `dismissed` 0.
  - else, in `frames` order: an id not in `known` with a non-empty hash → `unseen` `added`, next
    sequence; an id in `known` whose hash is non-empty and differs → `unseen` with the next
    sequence, `kind` kept `added` if it was `added`, else `updated`. A frame with hash `''`
    (unreadable) changes nothing and keeps its previous `known` entry. Then `known` = the posted
    frames' non-empty hashes plus the kept entries of `''` frames; `unseen` and `known` entries of
    frames no longer posted are dropped.
  - Why the merged records: `adoptEditAnswer` writes the user's own save hash into the record
    before its echo, and `mergeRecord` keeps the adopted copy for a stale pre-write post
    (`isStalePreWrite`), so neither shows as a change.
- `markFramesSeen({ work, ids }): PageWork`: removes those ids from `unseen`; returns `work`
  itself when none of them was unseen.
- `agentChip({ work, onScreenIds, labelOf }): { text: string; showLabel: string; targetId:
  string } | undefined`. `labelOf` is `(id) => frameLabel(canvas.frames, id)` (the frame's label,
  else its id). Candidates: unseen frames not in `onScreenIds` with `sequence > dismissed`. None,
  or `work` undefined → `undefined`. `targetId`: the candidate with the highest sequence. `text`:
  one candidate → `Agent added <label>` or `Agent updated <label>`; n > 1 → `Agent added <n>
  frames`, `Agent updated <n> frames`, or `Agent changed <n> frames` when kinds are mixed.
  `showLabel`: `Show <target label>`. Labels are user or Agent data, rendered as Svelte text only.
- `show`: `markFramesSeen` on the target (the reveal also puts it on screen).
- `dismiss`: `dismissed = sequence`. Dots stay until seen.
- `agentWorkSuffix({ kind }): string`: `, added by agent` / `, updated by agent`.
- **Seen** (13b-D1): an unseen frame becomes seen when at least part of it is on screen
  (`framesOnScreen`) while the panel document has focus (`document.hasFocus()`, focus inside a
  frame included), or when Show targets it.

**Page work** (`agentWork.ts`): `type SeenPages = ReadonlyMap<string, string>` (page id → the
`updatedAt` last seen). `pages` is `readonly { id: string; updatedAt: string | null }[]`.

- `notePages({ seen, pages, stagedPageId }): SeenPages | undefined`: `pages` empty → `seen`
  unchanged (a failed or untrusted read never wipes or sets a baseline). `seen` undefined → every
  page with a non-null `updatedAt` (baseline). Else: entries of pages no longer listed are dropped;
  the staged page's entry is set to its `updatedAt` (when non-null). Other pages keep their entry;
  a page with no entry stays without one (it is new: unseen).
- `unseenPageIds({ seen, pages, stagedPageId }): ReadonlySet<string>`: pages other than
  `stagedPageId` with a non-null `updatedAt` that have no `seen` entry or whose
  `Date.parse(updatedAt) > Date.parse(seen entry)`. `seen` undefined → empty.
- A page counts as changed for any change to its files (`pageUpdatedAt`: artboards, manifest,
  canvas, comments), so an Agent's `resolve_comment` or `place_frame` counts too; the page copy
  says "changes", the frame copy "added" / "updated".
- Chrome: `stagedPageId` = the `canvas:updated` message's `pageId` (`''` stages nothing).

**Host badge** (`sidebarPages.ts`, pure over `agentWork.ts`). `rows` are `readSidebarPages` rows.

- `nextPagesSeen({ seen, rows, panelVisible }): SeenPages | undefined`: `rows` empty or holding an
  `error` row → `seen` unchanged. Else the page rows' `{ id, updatedAt }` go through `notePages`
  with `stagedPageId` = the `open` row's id when `panelVisible` (the panel shows the open page),
  else through `notePages` only when `seen` is `undefined` (first baseline), otherwise `seen` stays
  frozen.
- Unseen rows: `unseenPageIds({ seen, pages, stagedPageId: panelVisible ? openId : undefined })`
  over the page rows (empty for empty or error rows). So a page stays `updated` until the panel
  has shown it, hidden or not.
- `pagesBadge({ seen, rows, panelVisible }): { value: number; tooltip: string } | undefined`:
  `panelVisible` or no unseen page → `undefined`. One → `{ value: 1, tooltip: 'New changes on
  <title>' }`. n → `{ value: n, tooltip: 'New changes on <n> pages' }`. Set on the
  `vibeboard.pages` `TreeView` (VS Code shows a view's badge on its container's activity-bar icon;
  F5 confirms in Cursor). Tree row description: `open`, `updated`, `open, updated`, or none.

**Saved webview state** (new keys, next to `frameHeights`):

```
agentWork: { [pageId]: { known: { [frameId]: hash }, unseen: { [frameId]: { kind, sequence } }, sequence, dismissed } }
seenPages: { [pageId]: updatedAt }
```

Parse: `isPageId` keys; frame ids non-empty strings; `isArtboardHash` hashes; `kind` one of the
two; `sequence` / `dismissed` safe non-negative integers with every unseen `sequence <=
sequence`; `updatedAt` a string `Date.parse` accepts. A bad entry drops alone; a page entry
without a valid `known` reads as no saved work (baseline). `ponytail:` at most
`MAX_SAVED_AGENT_ENTRIES` entries per map are kept (a page with more frames re-baselines its
excess); upgrade path: a cap from the canvas limits. Prune: `saveAgentWork` drops pages not in a
non-empty current list, never the page it writes.

**Toast** (`ui/Toast.svelte`):

```ts
type Props = {
  message: string | undefined;     // undefined: nothing visible, the empty status region stays
  actionLabel?: string;            // a ghost Button; omitted: no action
  actionAriaLabel?: string;        // the action's accessible name when it differs from actionLabel
  onAction?: () => void;
  dismissLabel: string;            // the close IconButton's label
  onDismiss: () => void;
};
```

Never focuses itself; appearing never moves focus. Text is Svelte text (no `{@html}`), one line,
ellipsized, full text in `title`.

**Panel visibility.** `isArtboardPanelVisible()` is `WebviewPanel.visible` (an editor tab shown in
its group, in any window). `onViewState` runs on create, every view-state change and dispose.

## Testing

- **Vitest** (inside `pnpm verify`):
  - `watchStep.test.ts`: the four rows of the watcher table; existing rows unchanged with
    `panelExists: false`.
  - `agentWork.test.ts`: baseline flags nothing; a new id is `added`; a changed hash is `updated`;
    `added` then changed stays `added` with a new sequence; readable, then `''`, then the same hash
    flags nothing (and `''`, then a new hash is `updated`); a removed frame drops from `unseen` and
    `known`; an adopted own save is not a change, nor is the merged record of a stale pre-write post
    (build the records with `mergeCanvasFrames` / `adoptEditAnswer` from `canvasFrames.ts`, not by
    hand); `markFramesSeen` returns the same object when nothing was unseen; `agentChip`: none when
    every candidate is on screen or dismissed, the target is the highest sequence, the three plural
    texts, the singular texts, `showLabel`, an empty label falls back to the id (through
    `labelOf`); `dismiss` then a new change shows the chip again; `notePages` / `unseenPageIds`:
    baseline, `[]` leaves `seen` unchanged (defined or not), the staged page never unseen, a new
    page unseen, a removed page pruned, a null `updatedAt` never unseen, equal times not unseen.
  - `stageGeometry.test.ts` `framesOnScreen`: inside, partly inside, touching an edge (0 px: off),
    outside each side, zoom ≠ 1, no view, zero viewport.
  - `savedState.test.ts`: both parsers, a valid round trip, each bad field dropping alone,
    `__proto__` / `constructor` frame ids kept as plain keys, the `MAX_SAVED_AGENT_ENTRIES` cap.
  - `pagesMenu.test.ts`: `pageRows` `unseen` per row.
  - `sidebarPages.test.ts`: the cases listed in Step 6.
- **Browser** (`tests/browser/agentWork.spec.ts`, new; harness `postToChrome`, `reload`). Focus
  seam: "blur" is `page.evaluate(() => { document.hasFocus = () => false; window.dispatchEvent(new
  Event('blur')); })` and "focus" restores `document.hasFocus` to the prototype's and dispatches
  `focus` (headless Chromium keeps real focus, so a bare `blur` event is not enough). Geometry: the
  two start frames at `x` 0 and 424, width 400; each added frame width 400 at `x = 4000 * i` (i =
  1..6), so after any reveal at the fitted zoom no neighbour is on screen and the zoom does not
  change.
  1. Start frames posted and fitted; blur; six `canvas:updated` posts each add one frame:
     `document.activeElement` stays `body`, the saved `stageView` is unchanged, the chip reads
     `Agent added 6 frames`, six labels show a dot with `, added by agent` in their names.
  2. Show: the newest frame is fully inside the viewport (13g1's `revealFrame` centres the frame
     with its label), a `[data-cd-flash]` outline is drawn, its label dot is gone, the chip reads
     `Agent added 5 frames`; Show five more times (the count drops by one each time): the chip is
     gone and focus is on the last shown frame's label.
  3. Hidden panel: after case 1's posts, `reload` (a tab switch) and re-post the same canvas: the
     chip and dots are back (saved work).
  4. Own edit: in Edit mode a text change answered by `artboard:edited`, then its echo
     `canvas:updated`: no dot, no chip; a stale pre-write post (old hash, older generation) between
     the answer and the echo: no dot.
  5. Seen: an unseen frame on screen keeps its dot while blurred; focus clears it; an off-screen
     one keeps its dot until panned into view while focused.
  6. Dismiss: the chip goes, the dots stay, focus is not on `body`; one more off-screen change
     brings the chip back. Tab from the stop passes the pins, then reaches Show and Dismiss.
  7. An updated frame (same id, new hash) off screen: `Agent updated <label>`.
  8. Page dot: `pages` with `page-2`'s `updatedAt` newer than first seen: the page button and the
     `page-2` row show a dot and `changed`; staging `page-2` clears it; a new `page-3` in the list
     shows a dot; the open page's own change never does; a post with `pages: []` changes nothing.
  9. The page dot survives `reload` (saved `seenPages`).
- **Gallery** (`pnpm gallery`): chip (one, six), title dots, page dot on button and row; both
  themes; contrast passes.
- **F5** (Step 9; pending — batched F5 on main, the F-335 check, the activity-bar badge and the
  tab-focus / editor-group checks included; not claimed here; the harness cannot prove editor tabs,
  groups, focus or the activity bar). In VS
  Code and in Cursor, `fixtures/dev-workspace`, an Agent calls `set_artboard` six times while the
  user types in a file:
  - (a) panel in another group, visible: no tab changes in either group, the caret keeps typing,
    the chip appears for off-screen frames and Show works;
  - (b) panel hidden behind the user's file in the same group: the file tab stays in front, typing
    continues; the activity-bar Vibeboard icon shows a badge (count 1, tooltip names the page) and
    the Pages row says `open, updated`; clicking the panel tab clears the badge and shows chip and
    dots;
  - (c) no panel, one editor group: the first `set_artboard` opens the panel in a new group to the
    right without focus (D15: the group splits once), the next five change no tab;
  - (d) once 13c has landed: `set_artboard({ pageId: 'page-2' })` while page 1 is shown: no tab
    change, a page dot on the Pages button and row; with the panel closed: no panel opens, the
    badge shows, and the page-2 row stays `updated` until page 2 is open in a visible panel;
  - (e) an artboard with `<input autofocus>` and a script calling `focus()`, written while the user
    types elsewhere: focus stays in the user's file (record the result; a steal is a finding);
  - (f) clicking into the panel, and into an Edit-mode frame, counts as focus: on-screen dots
    clear.

## Notes for the AI

- One guard, in the watcher shell's effect branch from `stepWatch`; never inside
  `openArtboardPanel` (user opens must still reveal) and never a second check elsewhere.
- `frameChanges` reads merged records only; never compare raw posted frames, or the user's own
  saves and the stale pre-write post become "agent work".
- `framesOnScreen` is the one on-screen rule; `revealFrame` (13g1) the one reveal; `flashFrame` the
  one frame flash; `agentWork.ts` the one place the page-seen rules live (chrome and, through
  `sidebarPages.ts`, host). Never a twin.
- Nothing in 13b calls `commitStageView` except Show (through `revealFrame`). No `$effect` moves
  the view or focus.
- `ponytail:` comments to write: the panel closing between the marker check and the refresh
  (Step 1); every change not made from this panel counts as agent work, a hand edit too (13b-D3);
  a page first staged after its changes happened has no frame baseline, so its frames get no dots,
  and a closed-then-reopened panel has lost both saved maps, so the chrome shows no page dots while
  the sidebar rows still say `updated` (upgrade path: the host posts per-page frame hashes and its
  seen map); a user edit whose answer was lost to a webview reload, or that was committed by the
  blur of a page switch and answered after its page unmounted, shows as `updated` on return, and
  that page gets a page dot (the answer is never replayed to an unmounted page); a user's own
  write hidden within the 200 ms debounce shows in the badge; the page-list sweeps (Step 6); the
  `MAX_SAVED_AGENT_ENTRIES` cap.
- Frame and page titles are user or Agent data: Svelte text and `TreeItem` plain strings only.
- 13g1's label accessible name is extended, not replaced: append `agentWorkSuffix({ kind })`.

## Open questions

For Bombic (the spec is written to each recommendation). **Approved 2026-12-06: all as recommended.**

- **D15:** an Agent write never brings an existing panel's tab forward, visible or hidden; with no
  panel the first open goes beside the active editor without focus, which splits a single editor
  group once. Recommend yes.
- **D18:** the view never moves by itself in 0.5.2 (only Show moves it); "Follow agent" is a later
  opt-in. Recommend yes.
- **13b-D1 (what "seen" means):** a frame's dot clears when part of the frame is on screen while
  the panel has focus, or when Show lands on it. Recommend yes. Alternative: only an explicit
  action on the frame (click, pick, Show) clears it.
- **13b-D2 (badge):** the badge sits on the native Pages view (so it shows on the activity-bar
  icon, also before the home view was ever opened), shows only while the panel is not visible
  (hidden or closed), and counts pages with any change (artboards, layout, comments) the panel has
  not shown; their rows say `updated` until the page is shown. Recommend yes. Alternative: count
  frames (needs every page's hashes on each settle).
- **13b-D3 (who counts as the Agent):** any change not made from this panel counts as agent work,
  including a hand edit of a `.vibeboard/` file; the frame copy says "Agent". Recommend yes.
  Alternative: neutral copy ("Added Pricing v4").
- **13b-D4 (chip dismiss):** the chip's close hides it until the next change; the dots stay until
  seen. Recommend yes.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":45630,"specSha256":"170fa28b7efd22eb6f519f431134a886bab9843ae8fd80dd5515a98ce21e0682","branch":"refs/heads/feature/no-focus-stealing","head":"91dd2213ae658e96d49daacb676950291e472688","baseRef":"refs/heads/main","baseCommit":"91dd2213ae658e96d49daacb676950291e472688","sourceTree":"f5273c5c757933aa705045024e14b40f2f506c96","landing":"local-merge","absentOptional":[]} -->

## Findings

### 13b/F-321 [P2] closed - The sidebar's seen map outlived a workspace folder change

**File:** src/host/sidebarView.ts:19
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** `seen` was module state never reset; with the panel hidden or closed `nextPagesSeen` freezes it, so after the first folder changed the new folder's pages (ids missing from the old map, or a colliding `page-1` with a newer mtime) showed `updated` and a badge with no Agent activity. The chrome has the same class when a folder change keeps the staged page id (no remount).
**Suggested fix:** Remember the folder `seen` belongs to and reset it (a new baseline) when `ports.workspaceRoot()` differs; note the chrome case in `AgentWork`'s ponytail.
**Resolution:** `seenRoot`: a read for another root resets `seen` before `nextPagesSeen`. The chrome case is named in the `AgentWork` ponytail (upgrade path: the host posts per-page hashes and its seen map). Re-reviewed 2026-12-07 (round 2, breaker): closed together with F-336; no new defect.

### 13b/F-322 [P3] closed - Focus fell to body when the chip went while one of its buttons held focus

**File:** src/webview/DesignPage.svelte
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Show and Dismiss move focus themselves, but the chip also goes when its target scrolls into view (seen) or an Agent write removes the last candidate; the focused button then unmounted and focus fell to body.
**Suggested fix:** An `$effect.pre` that moves focus to the stage when the chip is gone and focus is inside `[data-cd-toast]`.
**Resolution:** Added; browser case "the chip going while Show holds focus moves focus to the stage, never body". Re-reviewed 2026-12-07: its guard's blurred-webview gap is F-335 (fixed, re-reviewed); closed.

### 13b/F-323 [P3] closed - An adopted own save reached the saved known hashes only at the next canvas:updated

**File:** src/webview/agentWork.svelte.ts
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** The panel has no `retainContextWhenHidden`; hiding it after an edit answer but before the echo restored `known` with the pre-edit hash, so the user's own edit came back as "Agent updated".
**Suggested fix:** Save `known` merged with the records' current hashes, re-saving when a record hash changes.
**Resolution:** The save effect re-runs on a derived id/hash key and saves `known` merged with the records' non-empty hashes; browser case 4 now reloads between the answer and the echo. Re-reviewed 2026-12-07: the test gap is F-338; closed.

### 13b/F-324 [P3] closed - Spec drift: `frameChanges` takes `adopted`; `toTreeItem` reads the module's unseen set

**File:** src/webview/agentWork.ts, src/host/sidebarView.ts
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** The spec gave `frameChanges({ work, frames })` with `noteCanvas` doing the `before` override; the code moves it into the rule (needed and tested) and `toTreeItem` reads module state. Code over plan, but the spec must say so (rule 00).
**Suggested fix:** Record both in the spec (and the Notion page at `/complete`).
**Resolution:** Spec Data / contracts and Step 6 updated; Notion at `/complete`. P3, no re-review.

### 13b/F-325 [P3] closed - `readSidebarPages`' ponytail said it logs only on settles with the sidebar visible

**File:** src/host/sidebarPages.ts:25
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** It now runs on every settle and panel view-state change, visible or not, so a corrupt `project.json` logs on each.
**Suggested fix:** Update the comment.
**Resolution:** Comment updated. P3, no re-review.

### 13b/F-326 [P3] closed - A saved `dismissed` above `sequence` was accepted

**File:** src/webview/savedState.ts
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** It would hide the chip for that many new changes.
**Suggested fix:** Require `dismissed <= sequence`.
**Resolution:** Added to the parse, with a `savedState.test.ts` row. P3, no re-review.

### 13b/F-327 [P3] closed - The `MAX_SAVED_AGENT_ENTRIES` ponytail said the excess re-baselines

**File:** src/webview/agentWork.ts:23
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Frames cut from a saved `known` are flagged `added` on the next mount, not re-baselined.
**Suggested fix:** Correct the wording.
**Resolution:** Wording fixed. P3, no re-review.

### 13b/F-328 [P3] closed - The chip wrapper's shrink-to-fit width capped it near half the stage

**File:** src/webview/DesignPage.svelte (`.agent-toast`)
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** `left: 50%` with an auto width shrinks to the space right of centre, so a narrow stage ellipsized the chip early.
**Suggested fix:** `width: max-content` (the `max-width` still caps it).
**Resolution:** Added. P3, no re-review.

### 13b/F-329 [P3] closed - Browser case 6 did not prove the Tab order through pins

**File:** tests/browser/agentWork.spec.ts
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Spec case 6: Tab from the stop passes the pins, then Show and Dismiss.
**Suggested fix:** Seed one pin.
**Resolution:** The case posts one comment pin and Tabs stop → pin → Show → Dismiss; passes. P3, no re-review.

### 13b/F-330 [P3] closed - No test that an empty frame label falls back to the id in the chip

**File:** src/webview/agentWork.test.ts
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Required by the spec's Testing list.
**Suggested fix:** Drive `agentChip` through the real `frameLabel`.
**Resolution:** Added. P3, no re-review.

### 13b/F-331 [P3] closed - Ponytail sentences the spec names were missing

**File:** src/host/sidebarView.ts, src/webview/agentWork.svelte.ts
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Notes for the AI lists the debounce-hidden own write in the badge, the closed-then-reopened panel's sidebar rows, and the blur-committed edit answered after unmount.
**Suggested fix:** Add the sentences.
**Resolution:** Added to both ponytail blocks. P3, no re-review.

### 13b/F-332 [P3] closed - The seen-pages parse test never had an own `__proto__` key

**File:** src/webview/savedState.test.ts
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** `__proto__:` in an object literal sets the prototype.
**Suggested fix:** Build the state with `JSON.parse`.
**Resolution:** Done. P3, no re-review.

### 13b/F-333 [P3] invalid - README "Agent work" group not next to the panel's description

**File:** README.md (How it works)
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Spec asked for it near the panel's description.
**Suggested fix:** Move it or accept.
**Resolution:** Invalid: "How it works" is where the README describes the panel's behavior ("The panel has no chat", the sandboxed frames); the group sits there, right after those bullets.

### 13b/F-334 [P3] closed - Spec step checkboxes all unticked

**File:** blueprint/context/current-feature.md
**Found:** 2026-12-07 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Bookkeeping for `/complete`.
**Suggested fix:** Tick the built steps.
**Resolution:** Steps 0-8 ticked; Step 9 (F5) stays open for Bombic. P3, no re-review.

### 13b/F-335 [P2] closed - The chip focus guard could move focus while the panel was blurred

**File:** src/webview/DesignPage.svelte (`$effect.pre` after `dismissAgentWork`)
**Found:** 2026-12-07 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** F-322's guard read `document.activeElement`, which a blurred webview keeps stale; an Agent write that removed the chip's frame while the user typed in chat called `focusViewport()` and could pull focus into the panel, the exact steal 13b removes (`canTakeFocus` precedent).
**Suggested fix:** Require `document.hasFocus()`; test both the focused and the blurred case.
**Resolution:** Guard requires `document.hasFocus()`; browser cases "the chip going while Show holds focus moves focus to the stage, never body" (focused) and "the chip going while the panel is blurred moves no focus". Whether VS Code would hand focus to the webview is part of F5 (e). Re-reviewed 2026-12-07 (round 2, breaker): blurred never moves focus, focused never drops to body; closed.

### 13b/F-336 [P3] closed - The sidebar read's folder was taken after the await

**File:** src/host/sidebarView.ts (`refreshSidebarPages`)
**Found:** 2026-12-07 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** A read of folder A resolving after the first folder changed to B set `seenRoot` to B with A's rows as the baseline, so B's pages could show `updated` and a badge (F-321's gap).
**Suggested fix:** Read `ports.workspaceRoot()` before starting the read.
**Resolution:** `root` is read before `readSidebarPages` and used in its `.then`. Re-reviewed 2026-12-07 (round 2, breaker): the root is read in the same tick as the read; closed.

### 13b/F-337 [P3] closed - The chrome folder-change ponytail named only a kept staged page id

**File:** src/webview/agentWork.svelte.ts
**Found:** 2026-12-07 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Both saved maps are keyed by page id only, so any page id the old folder had (staged or not) and the seen pages carry over.
**Suggested fix:** Widen the ponytail.
**Resolution:** Ponytail names both maps and any shared page id. P3, no re-review.

### 13b/F-338 [P3] closed - Browser case 4 did not prove the adopted save reaches saved state before a post

**File:** tests/browser/agentWork.spec.ts (case 4)
**Found:** 2026-12-07 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** The stale post's `noteCanvas` already took in the adopted hash, so the poll passed without F-323's save path.
**Suggested fix:** Poll saved `agentWork` right after `artboard:edited`.
**Resolution:** The poll now runs before any `canvas:updated`. P3, no re-review; `newHash` is now `hashHtml(newHtml)`.

### 13b/F-339 [P3] closed - A chip gone while the panel was blurred leaves focus on body on return

**File:** src/webview/DesignPage.svelte (chip focus `$effect.pre`)
**Found:** 2026-12-07 by /audit re-review round 2 (scope: current; lenses: all) (found by: breaker)
**Why it matters:** F-335 rightly moves no focus while blurred, so the removed button leaves body focused; coming back, Tab starts from the top.
**Suggested fix:** On window focus, `focusViewport()` when body holds focus; or record the ceiling.
**Resolution:** Recorded as a `ponytail:` ceiling (same as an Agent-driven page switch) with that upgrade path. P3, no re-review.

### 13b/F-340 [P3] closed - The focused chip-loss case only asserted "not body"; the folder-change ponytail overstated

**File:** tests/browser/agentWork.spec.ts, src/webview/agentWork.svelte.ts
**Found:** 2026-12-07 by /audit re-review round 2 (scope: current; lenses: all) (found by: breaker)
**Why it matters:** The test did not prove focus landed on the stage; the ponytail said every frame reads as Agent work.
**Suggested fix:** Assert the stop label or viewport holds focus; reword and rewrap.
**Resolution:** Both done. P3, no re-review.

## Try it now

Pending — batched F5 on main (Bombic): rows (a)–(f), the F-335 check, the activity-bar badge and the tab-focus / editor-group checks. F5 opens `fixtures/dev-workspace`.

1. Open the Vibeboard panel beside a code file and keep typing in the file while an Agent calls `set_artboard` six times: no tab changes in either group and the caret keeps typing.
2. In the panel, scroll so the new frames are off screen: a stage chip (`Agent added 6 frames`, **Show**, close) appears; **Show** centres the newest frame and flashes its outline; the frame labels carry a dot until seen.
3. Hide the panel behind your file in the same group and let the Agent write again: the Vibeboard activity-bar icon shows a badge and the Pages row says `open, updated`; clicking the panel tab clears the badge.
4. Close the panel with one editor group and let the Agent write: the panel opens once in a new group to the right without taking focus; later writes change no tab.
