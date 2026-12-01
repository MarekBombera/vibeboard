# Feature: Sidebar

**From build-plan:** feature 12b
**Build attempt:** 1
**Branch:** feature/sidebar
**Status:** verified

## Goal

Vibeboard gets an Activity Bar icon and a native sidebar, a launcher next to the panel. From it the
user can open the panel in one click, see whether the Vibeboard MCP server is registered in this
editor, open any page of the design in the panel, and reach the issue tracker and the changelog.
It uses VS Code's own view container, tree view and welcome content, never a webview (D14: no
canvas, frame preview or chat in the sidebar; the canvas stays in the panel).

Sources: build-plan 12b; Notion roadmap proposal v5, D13, D14 and FD1
(https://app.notion.com/p/427500344e08819cb6c8d57c00068af9); acceptance there: "A fresh install
shows the Vibeboard icon; the sidebar opens the panel in one click" and "The sidebar works with the
keyboard alone and in both light and dark editor themes."

## In scope

- `package.json` contributions: one Activity Bar view container, two tree views in it, their
  welcome content, one new internal command, and its Command Palette hide.
- A monochrome Activity Bar icon `media/sidebar.svg`.
- **Vibeboard** view (welcome content only): Open Vibeboard button, the agent connection line,
  Report an issue and Changelog links.
- **Pages** view (tree): the pages of `project.json`, the open page marked; Enter or click opens
  that page in the panel through the same disk op and error copy as the panel's Pages menu.
- Empty states of the Pages view: no folder, untrusted workspace, nothing listed yet; a read error
  row.
- The page list refreshes on every settle of the existing `.vibeboard/**` watcher, after each host
  runtime sync (activate, trust grant, trusted folder change) and on an untrusted folder change.
- README, CHANGELOG and the rule 05 owner catalog.

## Out of scope

- 12d: Connect / Reconnect / Copy setup buttons, CLI detection, `~/.vibeboard/mcp.js`. The
  connection line reports only what the host knows today.
- 12c Open VSX; FD5 agent screenshot; 0.6.
- Any canvas, frame preview, thumbnail or chat in the sidebar (D14). Any webview view.
- New page, rename, delete or reorder from the sidebar (the panel's Pages menu does these, so an
  error copy that says to delete a page points there); last-edited times; a status bar item.
- Renaming the `vibeboard.openArtboard` command title ("Open Artboard"). The sidebar button says
  "Open Vibeboard" on purpose: it names the product, not the command.
- Folders other than the first workspace folder (the panel and MCP fallback use the first too).
- Changing the panel, the chrome, the message contract, MCP tools, prompts or the Agent skill.

## Build loop

Per config: `workflow.stepReview` is `feature` (one review of the whole feature after the last
step, not per step) and `workflow.checkpointCommits` is `disabled` (no commits until `/complete`).
For each step: build it, run `pnpm test` on the touched test file while iterating, then
`pnpm verify` at the step's end. No browser tests: the sidebar is native VS Code UI that
Playwright cannot reach. The F5 list under Testing is the live check; `/check guide` carries it,
and `/complete` needs the user's F5 pass.

## Build steps

- [x] **Step 1. Pure sidebar logic (`src/host/sidebarPages.ts`) and its test.**
  vscode-free: no `vscode` import, `import type { PanelPorts }` only (so the test never loads
  `vscode`); disk access only through the disk lib.
  - Exported constants in `sidebarPages.ts`: `SIDEBAR_HOME_VIEW_ID = 'vibeboard.home'`,
    `SIDEBAR_PAGES_VIEW_ID = 'vibeboard.pages'`, `MCP_STATUS_CONTEXT_KEY = 'vibeboard.mcpStatus'`.
    No container id constant (nothing in production reads it; the manifest test hardcodes
    `'vibeboard'`). `OPEN_PAGE_COMMAND = 'vibeboard.openPage'` goes in
    `src/commands/commandIds.ts` with the other command ids.
  - `mcpStatusValue(mcpAvailable: boolean): 'registered' | 'unavailable'`.
  - `readSidebarPages({ ports })` → `SidebarPageRow[]` (contract below).
  - `openPageFromSidebar({ pageId, ports, openPanel, showError })` (contract below).
  - `ports` in both is `Pick<PanelPorts, 'isTrusted' | 'workspaceRoot' | 'log'>`; tests pass a
    plain object of that shape.
  - Tests in `src/host/sidebarPages.test.ts`: Testing rows 1-13.
  - Done when: those tests pass. Step 1 and Step 2 may land together if `knip --production`
    flags an export that Step 2 wires (`pnpm verify` is checked at Step 2's end).

- [x] **Step 2. Contributions, icon, view wiring.**
  - `package.json` `contributes` additions exactly as in Data / contracts.
  - `media/sidebar.svg` (contract below).
  - `src/host/sidebarView.ts` (imports `vscode`; `import type { PanelPorts }` only from
    `openArtboardPanel`):
    - `registerSidebar({ context, ports })` creates both views with `vscode.window.createTreeView`
      and pushes the views and a new `EventEmitter` to `context.subscriptions`. The emitter is a
      module-level variable, reassigned on each `registerSidebar` and cleared on dispose.
    - `refreshSidebarPages()` fires that emitter (the Pages provider's `onDidChangeTreeData`); a
      no-op while the emitter is undefined.
    - `setSidebarMcpStatus({ mcpAvailable, ports })`:
      `void vscode.commands.executeCommand('setContext', MCP_STATUS_CONTEXT_KEY,
      mcpStatusValue(mcpAvailable)).then(undefined, (error: unknown) => {
      ports.log('sidebar.mcpStatus', error); })`.
    - Pages rows map to `TreeItem`s as in Data / contracts.
  - `src/extension.ts`:
    - Call `registerSidebar({ context, ports })` in `activate` right after `ports` is built.
    - Add a local `reportMcpAvailable(mcpAvailable: boolean)` that calls
      `postUiStatusToPanel({ mcpAvailable })` and `setSidebarMcpStatus({ mcpAvailable, ports })`.
      Replace all three current `postUiStatusToPanel` call sites with it: in `syncHostRuntime`
      (`mcpAvailable`), the activate untrusted branch (`false`) and the untrusted folder-change
      branch (`false`).
    - `refreshSidebarPages()` placement: once at the end of `syncHostRuntime`, after
      `replaceArtboardWatcher` (this covers activate, trust grant and the trusted folder change),
      and once in the untrusted folder-change branch after `reportMcpAvailable(false)`. Nowhere
      else in `extension.ts`.
    - Register `OPEN_PAGE_COMMAND` → `(pageId: unknown) => { void openPageFromSidebar({ pageId,
      ports, openPanel: () => handleOpenArtboard({ context, ports }), showError: (message) => {
      void vscode.window.showErrorMessage(message); } }); }`.
  - `src/host/watchArtboardDisk.ts`: `refreshSidebarPages()` is the first statement of
    `runDebouncedWatch`, before `applyWatchEvent`. A settle is a disk change whatever `stepWatch`
    decides (refresh, marker check, ignore), so the list never misses one. `refreshWatchedArtboard`
    is unchanged.
  - Manifest test rows 14-18 in `src/host/sidebarPages.test.ts`.
  - Done when: all rows 1-18 pass and `pnpm verify` is green. The F5 list is handed to the user
    (an agent cannot drive F5 here); its pass is a `/complete` gate, not this step's.

- [x] **Step 3. Docs.**
  - README: a short `## Sidebar` section after Quick start (icon, Open Vibeboard, connection line,
    Pages, links; D14 sentence: the canvas stays in the panel), its Contents entry, and in Quick
    start step 2 one clause that the Vibeboard icon in the Activity Bar also opens it.
  - CHANGELOG `[Unreleased]`: one line for the sidebar.
  - `.claude/rules/05-single-job.md` host catalog: add `sidebarPages` to the parenthetical
    "no `vscode` in ..." list; add one bullet: `sidebarPages.ts` → the sidebar ids, `mcpStatusValue`,
    `readSidebarPages` (guarded `project.json` read, never resolves or writes),
    `openPageFromSidebar` (the sidebar's page switch: `openPage` plus the Pages menu copy);
    `sidebarView.ts` → the two views, `refreshSidebarPages`, `setSidebarMcpStatus`.
  - Done when: `pnpm verify` is green (it runs the agent rules check). Nothing tests the README
    and CHANGELOG prose; review reads it.

## Files / areas

- New: `src/host/sidebarPages.ts`, `src/host/sidebarPages.test.ts`, `src/host/sidebarView.ts`,
  `media/sidebar.svg`.
- Changed: `package.json` (`contributes` only), `src/extension.ts`,
  `src/host/watchArtboardDisk.ts` (one call), `src/commands/commandIds.ts` (one id), `README.md`,
  `CHANGELOG.md`, `.claude/rules/05-single-job.md`.
- Read, not changed: `src/disk/layoutFs.ts` (`assertDirOwned`, `readProjectFile`),
  `src/disk/layout.ts` (`VIBEBOARD_DIR`), `src/disk/pageOps.ts` (`openPage`, `requirePageId`),
  `src/disk/errors.ts` (`NoWorkspaceError`), `src/host/panelRequestCopy.ts`
  (`pageRequestErrorMessage`), `src/host/handleOpenArtboard.ts`,
  `src/panel/openArtboardPanel.ts` (`PanelPorts`), `src/mcp/registerVibeboardMcp.ts` (the
  `mcpAvailable` boolean).
- `.vscodeignore` needs no change: its `media/` excludes are `logo-long.*`, `screenshot-*`,
  `how-it-works.*` and `demo.*`, so `media/sidebar.svg` ships.

## Data / contracts

### Manifest (`package.json` `contributes`)

```jsonc
"viewsContainers": {
  "activitybar": [{ "id": "vibeboard", "title": "Vibeboard", "icon": "media/sidebar.svg" }]
},
"views": {
  "vibeboard": [
    { "id": "vibeboard.home", "name": "Vibeboard" },
    { "id": "vibeboard.pages", "name": "Pages" }
  ]
},
"viewsWelcome": [
  { "view": "vibeboard.home", "contents": "[Open Vibeboard](command:vibeboard.openArtboard)" },
  { "view": "vibeboard.home", "when": "workspaceFolderCount > 0 && vibeboard.mcpStatus == registered",
    "contents": "Agent connection: the Vibeboard MCP server is registered in this editor. If your agent does not see it, allow it in the editor's MCP settings ([Quick start](https://github.com/MarekBombera/vibeboard#quick-start))." },
  { "view": "vibeboard.home", "when": "workspaceFolderCount > 0 && vibeboard.mcpStatus == unavailable",
    "contents": "Agent connection: the Vibeboard MCP server is not registered in this editor. Check the Output panel: Vibeboard, or [add it to your agent by hand](https://github.com/MarekBombera/vibeboard#use-with-any-agent)." },
  { "view": "vibeboard.home",
    "contents": "[Report an issue](https://github.com/MarekBombera/vibeboard/issues) · [Changelog](https://github.com/MarekBombera/vibeboard/blob/main/CHANGELOG.md)" },
  { "view": "vibeboard.pages", "when": "workspaceFolderCount == 0",
    "contents": "Open a folder to use Vibeboard." },
  { "view": "vibeboard.pages", "when": "workspaceFolderCount > 0 && !isWorkspaceTrusted",
    "contents": "Vibeboard works only in a trusted workspace." },
  { "view": "vibeboard.pages", "when": "workspaceFolderCount > 0 && isWorkspaceTrusted",
    "contents": "No pages listed yet. Open Vibeboard to load or start your design." }
],
"commands": [ /* existing three, plus: */
  { "command": "vibeboard.openPage", "title": "Open Page", "category": "Vibeboard" }
],
"menus": {
  "commandPalette": [{ "command": "vibeboard.openPage", "when": "false" }]
}
```

- The copy above is final; the implementer copies it byte for byte.
- A welcome paragraph that is only one link renders as a button (Open Vibeboard); the links line
  holds two links and text, so it should render as links. Entries render in contribution order.
  F5 item 3 confirms both. If the links line renders as buttons, that is acceptable; do not
  restructure it.
- The issue URL equals `package.json` `bugs.url`; the changelog URL starts with `homepage` (test
  row 16).
- `vibeboard.mcpStatus` is a string (`mcpStatusValue`) so "not set yet" (before activate reports)
  shows no connection line instead of a wrong one. It mirrors the panel's `ui:status.mcpAvailable`
  exactly, set at the same three moments. The host knows only its own registration: Cursor may
  still need the user to allow the server in its MCP settings, and VS Code asks the user to start
  it (README Quick start step 3); the registered line says so and claims no more.
- `workspaceFolderCount` and `isWorkspaceTrusted` are VS Code's built-in context keys.
  `workspaceFolderCount` (not `workbenchState`) also covers a `.code-workspace` with zero
  folders. With no folder the connection line is hidden: VS Code reports `unavailable` there and
  Cursor `registered` (its shared server), and neither helps a user who must open a folder first.
- The extension declares `untrustedWorkspaces.supported: false`, so in Restricted Mode VS Code may
  not show its views at all; the untrusted copy is defense in depth, like the host's trust guards.

### Activity Bar icon (`media/sidebar.svg`)

- `viewBox="0 0 24 24"`, one colour (`currentColor` or black), transparent background, no
  `<text>`, no `href` / `xlink:href`. Shape: the logo's motif simplified (four corner squares and
  the V), strokes at least 1.5 units so it reads at 24 px. VS Code draws Activity Bar icons as a
  mask in the theme's foreground colour, so light, dark and high-contrast themes need no variant.

### `SidebarPageRow` and `readSidebarPages({ ports })`

```ts
type SidebarPageRow =
  | { kind: 'page'; pageId: string; title: string; open: boolean }
  | { kind: 'error'; message: string };
```

- Untrusted (`!ports.isTrusted()`) or no folder (`ports.workspaceRoot() === undefined`): `[]`, no
  disk access.
- Else `await assertDirOwned(workspaceRoot, [VIBEBOARD_DIR])` (a symlinked or non-directory
  `.vibeboard` throws, so the sidebar never lists a foreign `project.json` the panel would refuse),
  then `readProjectFile(workspaceRoot)`:
  - `undefined` (no `project.json`) → `[]`.
  - a project → one `page` row per `project.pages` entry, in its order, `open` true only for
    `project.openPageId`.
- Any throw (symlinked `.vibeboard`, corrupt or invalid `project.json`, read error):
  `ports.log('sidebar.pages', error)` and return exactly one row
  `{ kind: 'error', message: 'Could not read the pages. Check the Output panel: Vibeboard.' }`.
  `ponytail:` while `project.json` stays corrupt, every watcher settle with the sidebar visible
  logs again (next to the panel's own log). Upgrade path: log only when the error message changes.
- Never calls `listPages` (its per-page lstats feed only `updatedAt`, which the sidebar does not
  show) and never `resolveOpenPage`: no lock, no write, no 10a migration, no index rebuild. A
  folder with the 0.4 root layout or with `pages/` but no `project.json` lists nothing until the
  first panel open or MCP tool settles it; the watcher then refreshes the list.

### Pages tree items (`sidebarView.ts`)

- `page` row → `TreeItem(title, TreeItemCollapsibleState.None)`, `id = pageId` (keeps keyboard
  focus and selection on the same row across refreshes), `description = 'open'` when `open`,
  `command = { command: OPEN_PAGE_COMMAND, title: 'Open Page', arguments: [pageId] }`,
  `tooltip = title`. The title is user text; `TreeItem.label` is plain text, never markdown or
  HTML, so it renders safely as is.
- `error` row → `TreeItem(message, None)`, no command, `id = 'error'` (page ids are `page-<n>`, so
  it never collides).
- `[]` → VS Code shows the Pages welcome content for the current context.
- The Vibeboard (home) view's provider always returns `[]`, so its welcome content always shows.

### `openPageFromSidebar({ pageId, ports, openPanel, showError })`

The sidebar's page switch shares the Pages menu's disk op and error copy, not its request
protocol (no `requestId`, no `page:saved`). Never rejects: the whole body is in one `try`, and an
unexpected error (including `openPanel` rejecting) is logged under `sidebar.openPage`.

1. `requirePageId(pageId)` throws for a non-string or malformed id (a Command Palette or another
   extension's `executeCommand` call): `ports.log('sidebar.openPage', error)`, return. Nothing
   shown, nothing written.
2. `!ports.isTrusted()` or `ports.workspaceRoot() === undefined`: `ports.log('sidebar.openPage',
   new NoWorkspaceError({ message: 'Open Page needs a trusted workspace folder.' }))`, return.
3. `await openPage({ workspaceRoot, pageId })` (it resolves the open page first, may run the 10a
   migration, and writes `openPageId` under the lock only when it changes). On throw:
   `ports.log('sidebar.openPage', error)`, `showError(pageRequestErrorMessage({ type: 'page:open',
   error }))`, return without opening the panel. An unlisted page (deleted since the list was
   drawn) gives `That page no longer exists.`; a listed page whose folder is missing gives the
   folder-missing copy. The next watcher settle refreshes the list.
4. `await openPanel()`: `handleOpenArtboard` (refresh with `initialize`, open or reveal the panel,
   ensure the watcher), the same as Open Vibeboard. An open panel shows the new page through the
   existing external-switch path (`canvas:updated` with another `pageId`, Pages menu
   `pageChanged`), exactly as after the Agent's `open_page`.

Clicking the page that is already open writes nothing and just opens or reveals the panel.

### Refresh triggers for the Pages list

`refreshSidebarPages()` fires on: every watcher settle (first statement of `runDebouncedWatch`;
covers Agent tools, panel page ops, the sidebar's own switch, migration), the end of
`syncHostRuntime` (activate, trust grant, trusted folder change), and the untrusted folder-change
branch. VS Code calls `getChildren` only while the view is visible, so a hidden sidebar costs
nothing beyond the event.

## Testing

`src/host/sidebarPages.test.ts`, real temp folders (`mkdtemp`, as `panelPages.test.ts`); `ports`
is a plain `{ isTrusted, workspaceRoot, log }` object with a `vi.fn()` `log`; `showError` and
`openPanel` are `vi.fn()`.

`readSidebarPages`:

1. Two pages on disk, then untrusted → `[]`, `project.json` bytes unchanged, `log` not called.
2. No workspace root → `[]`.
3. Fresh folder (no `.vibeboard/`) → `[]`, still no `.vibeboard/` afterwards.
4. `.vibeboard/pages/page-1/manifest.json` present and no `project.json` → `[]`, and still no
   `project.json` afterwards (a resolving read would rebuild the index).
5. Two pages, `openPageId` the second → two `page` rows in `project.json` order, only the second
   `open`.
6. Corrupt `project.json` → exactly one `error` row with the copy above; `log` called with
   `'sidebar.pages'`.
7. `.vibeboard` is a symlink to another folder holding a valid `project.json` → exactly one `error`
   row.

`mcpStatusValue`: 8. `true` → `'registered'`, `false` → `'unavailable'`.

`openPageFromSidebar`:

9. Listed other page → `project.json` `openPageId` is that page, `openPanel` called once,
   `showError` not called.
10. Unlisted well-formed id (`page-9`) → `showError('That page no longer exists.')`, `openPanel`
    not called, `project.json` bytes unchanged.
11. `undefined`, `42` and `'../x'` → nothing written, `showError` and `openPanel` not called, `log`
    called.
12. Untrusted → nothing written, `openPanel` not called, `log` called.
13. `openPanel` rejects → the call resolves (no rejection), `log` called with `'sidebar.openPage'`.

Manifest (read `package.json` and `media/sidebar.svg` with `node:fs`):

14. One Activity Bar container with id `'vibeboard'`; `contributes.views.vibeboard` is exactly
    `SIDEBAR_HOME_VIEW_ID` then `SIDEBAR_PAGES_VIEW_ID`; the icon file exists, has
    `viewBox="0 0 24 24"`, and contains no `<text`, `href=` or `xlink:href`.
15. Every `command:` link in `viewsWelcome` names a command in `contributes.commands`.
16. The Report an issue link equals `bugs.url`; the Changelog link starts with `homepage`.
17. `OPEN_PAGE_COMMAND` is contributed and hidden by a `commandPalette` entry with
    `when: "false"`.
18. Every `viewsWelcome` `when` that mentions `MCP_STATUS_CONTEXT_KEY` compares it only with
    `mcpStatusValue(true)` or `mcpStatusValue(false)`, and both values appear.

Mutation probes (Vitest, one each): drop the `open` comparison (row 5 fails); call
`resolveOpenPage({ createIfFresh: false })` before the read in `readSidebarPages` (row 4 fails:
the index rebuild writes `project.json`); remove the `assertDirOwned` call (row 7 fails); open the
panel before the disk op succeeds (row 10 fails).

**F5 (user, Cursor and VS Code; agents cannot drive F5 here; `/complete` needs this pass):**

1. The Vibeboard icon shows in the Activity Bar (in Cursor's sidebar header), crisp at normal
   size, in a light and a dark theme.
2. Clicking it shows two sections, Vibeboard and Pages.
3. Vibeboard: Open Vibeboard button, then the connection line, then the links line, in that order.
   Tab reaches the button and each link; text and focus rings are readable in a light and a dark
   theme.
4. Open Vibeboard opens the panel (one click); with the panel open it reveals it.
5. In a trusted folder window the connection line reads exactly the registered copy; Report an
   issue and Changelog open the browser (after the editor's link prompt).
6. Pages lists the pages, the open one marked `open`. Tab into the tree, arrow to another page,
   Enter: the panel opens on that page. Same with a click.
7. With the panel open: create, rename and delete a page in the panel's Pages menu, and run the
   Agent's `open_page`; the sidebar list follows within about a second each time.
8. A folder without `.vibeboard/` shows "No pages listed yet. Open Vibeboard to load or start your
   design."; Open Vibeboard creates Page 1 and the list shows it. A window with no folder shows
   "Open a folder to use Vibeboard." and no connection line.

## Notes for the AI

- Rule 07: every command is contributed **and** registered; `vibeboard.openPage` is hidden from
  the palette with `when: false` but still guards its argument (`requirePageId`). Push the tree
  views, emitter and command to `context.subscriptions`. No polling: the existing watcher drives
  the refresh.
- Rule 07 "never open the panel on activate": registering the sidebar opens nothing; only the
  user's click does.
- Rule 06: the one fire-and-forget Thenable this adds (`setContext`) gets its rejection logged;
  `openPageFromSidebar` never rejects, so its `void` call needs no catch.
- Import graph: `sidebarView.ts` and `sidebarPages.ts` import only the `PanelPorts` type from
  `openArtboardPanel` (`import type`), and neither imports `handleOpenArtboard`.
  `watchArtboardDisk.ts` imports `sidebarView.ts`, and `handleOpenArtboard` imports the watcher,
  so a value import would make a cycle. `extension.ts` passes `openPanel` in.
- `sidebarPages.ts` is vscode-free (rule 05's list; lint does not enforce it for `src/host/`).
- Reuse, do not twin: `assertDirOwned`, `readProjectFile`, `openPage`, `requirePageId`,
  `NoWorkspaceError`, `pageRequestErrorMessage`, `handleOpenArtboard`, `PanelPorts`. `showError` and
  `openPanel` are function arguments, not new `PanelPorts` fields (only this caller needs them).
- `TreeItem.id` must be the page id so VS Code keeps keyboard focus on the same row after a
  refresh.
- `knip --production`: every new export has a production consumer (`sidebarView.ts` or
  `extension.ts`); no `/** @internal */` should be needed. If knip still flags one, wire it or
  drop it rather than marking it.
- No change to `skills/vibeboard/SKILL.md`: no MCP tool, arg, prompt, error code, limit, sandbox or
  CSP changes.
- At `/complete` (not before): merge the sidebar into `blueprint/context/system-map.md` (a Sidebar
  node in the Host subgraph; edges User → Sidebar, Sidebar → `vibeboard.openArtboard` / Open
  Artboard, Sidebar → Disk `readProjectFile` / `openPage`, Watcher → Sidebar refresh, Register →
  Sidebar `vibeboard.mcpStatus`), which trips `scripts/check-architecture.mjs`: update
  `docs/architecture/diagram.json`, run `pnpm architecture:render` (needs GitHub access and local
  Chrome) and `pnpm architecture:reviewed` after a real review. Record in the Notion roadmap
  page's FD1 (or the 0.5.1 version page if it exists by then) the decisions this spec made: two
  views, the string `vibeboard.mcpStatus` key hidden without a folder, guarded write-free list
  reads from `project.json`, GitHub links.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":24037,"specSha256":"bb347b0a1543ddb4660208ff879727683dd0edf5a07b5d7ba831f427ef721ffd","branch":"refs/heads/feature/sidebar","head":"5bf690d0ec815d3be31dead08e7a97843d9ca027","baseRef":"refs/heads/main","baseCommit":"5bf690d0ec815d3be31dead08e7a97843d9ca027","sourceTree":"9ca9fbd5635e3a65c9097cf8f2b0bd5e6af7f4d6","landing":"local-merge","absentOptional":[]} -->

## Findings

### 12b/F-35 [P2] closed - Sidebar row 1 never exercises the readSidebarPages trust guard

**File:** src/host/sidebarPages.test.ts:88 (guard at src/host/sidebarPages.ts:38)
**Found:** 2026-11-30 by /audit (scope: current; lens: all) (found by: Opus reviewer)
**Why it matters:** Row 1 runs on an empty folder, so with `!ports.isTrusted() ||` deleted the read still returns `[]` and creates no `.vibeboard/`: the test passes either way (reviewer's scratch probe: 20/20 green). A regressed guard would list an untrusted folder's `project.json` unnoticed; rule 07 keeps the trust guards as defense in depth.
**Suggested fix:** Build two pages before setting untrusted; assert `[]`, `project.json` bytes unchanged and `log` not called.
**Resolution:** Fixed as suggested. Probe: deleting `!ports.isTrusted() ||` now fails row 1 (1 failed, 19 passed); restored. Closed 2026-11-30 by a fresh Sonnet re-review: its own scratch probe fails row 1, no new defect, 20/20 pass.

## Try it now

F5 (`fixtures/dev-workspace`), in Cursor and in VS Code:

1. Click the Vibeboard icon in the Activity Bar: two sections, Vibeboard and Pages. Check it in a light and a dark theme.
2. Vibeboard shows the Open Vibeboard button, then the connection line ("...the Vibeboard MCP server is registered in this editor..."), then Report an issue · Changelog. Tab reaches each.
3. Open Vibeboard opens the panel in one click and reveals it when it is already open.
4. Pages lists the pages with the open one marked `open`. Arrow to another page and press Enter (or click it): the panel opens on that page.
5. Create, rename or delete a page in the panel, or have the Agent call `open_page`: the list follows within about a second.
6. In a folder without `.vibeboard/` you see "No pages listed yet...". With no folder open you see "Open a folder to use Vibeboard." and no connection line.

Wrong result: no icon, a blank or missing section, a click that opens the wrong page, or a list that stays stale after a page change.
