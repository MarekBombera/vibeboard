# Feature: First run and tutorial

**From build-plan:** feature 13p
**Build attempt:** 1
**Status:** verified (decisions D8 and 13p-D2 to 13p-D5 approved as recommended by Bombic 2026-12-06; built at `/implement` 2026-12-06; `/audit current` dual review 2026-12-06: F-301 to F-308 all closed except F-306 [P3, unverified], which only the F5 can settle; rebased onto 13c (bfe945a) 2026-12-07; `pnpm verify` green and one full `pnpm test:browser` green (312 passed, 240 skipped: gallery and showcase) at `/complete` 2026-12-07; the F5 checks, the Step 4 Cursor check and F-306 included, are pending — batched F5 on main)
**Branch:** feature/first-run-and-tutorial
**Source:** LT-8 (Notion "Live-test issues & missing features"); `blueprint/reference/0.5.2-quality-of-life-plan.md` 13p and D8 (a proposal: see Open questions).

## Goal

A new user is shown the loop once, where they are. The panel's empty state becomes the tutorial's first screen: whether an agent can reach Vibeboard (with a way to connect one), a prompt that names Vibeboard with a Copy button, then "press C to comment". A native VS Code walkthrough (open the canvas, connect an agent, first design, comment, edit, hand off) is one click away from the sidebar, the empty state and the Command Palette.

## In scope

- **Status-aware empty state** in the panel. It replaces the body and `example` of today's `No artboard yet` empty state in `DesignPage.svelte`; the title stays (13j owns UI vocabulary and may rename it later). Top to bottom:
  1. An agent status line read from the host's one sidebar status store (12d / 12e / 12f, extended by 13a), never a second status. The editor's MCP registration is shown as **registered**, never as connected; only a CLI agent whose user-config entry is current is **connected** (13p-D3). No line while the host has not reported, or outside a trusted folder. A **Connect an agent** button reveals the sidebar's Connect your agent card.
  2. `Then ask your agent:` and the starter prompt `Use Vibeboard to design a pricing page with three plans.` in the empty state's dashed example box, with a **Copy prompt** button.
  3. `Then press C and click an element to comment.` and `Press ? for every shortcut.` (13g1's sheet).
  4. A **Take the tour** button that opens the walkthrough (Step 4).
- **Native walkthrough** (`contributes.walkthroughs`, no webview): six steps, opened from a new sidebar **Get started** button, the empty state's Take the tour and the palette command **Vibeboard: Get Started**. Where the walkthrough cannot be shown, Get Started opens the README Quick start instead: the plan's README fallback, done at runtime.
- **Vibeboard: Copy Starter Prompt** command: the panel's Copy prompt and the walkthrough's "first design" step both run it.
- README: Quick start, Sidebar and Commands sections name the new entry points.

## Out of scope

- A second agent list or Connect rows in the panel (the sidebar's `AgentCard` stays the one Connect UI; 13p-D2).
- Opening the walkthrough by itself on first run, or any "seen" flag (no `globalState` / `workspaceState`; 13p-D5).
- 13a's agent-rule status in the panel; the shortcut sheet itself (13g1); renaming "artboard" in UI copy (13j); a docs website page (D8: website work).
- MCP tools, prompts, error codes, the Agent skill (`skills/vibeboard/SKILL.md`), both CSPs, disk layout, locks: unchanged.

## Build loop

`workflow.stepReview: feature`: build every step, run each step's checks as you go, present one review at the end. `checkpointCommits: disabled`: no commits until `/complete`.

**Prerequisite, before Step 1.** "13g1" is the coordinator's name for the first part of build-plan item 13g (Keyboard model: key table, `?` sheet, tooltips, focus zones). Rebase this branch on `main` after 13g1 has landed and, if it has landed by then, after **13a** (shared sidebar files; its status-store additions are the base this spec extends). The only uncommitted files are this spec and its overview: `git rebase --autostash main` (or `git stash`, rebase, `git stash pop`). Run `pnpm verify` green on the rebased tree. If 13g1 has not landed, stop and report; do not build a `?` handler here.

**Checks per step.** Steps 1 to 4 run `pnpm test` and `pnpm exec vp check` (lint, format, types). From Step 3 on, `pnpm run check` and `pnpm verify` are expected red at the architecture gate only (`scripts/check-architecture.mjs`: a watched system-map section changed) until Step 5 renders and records the review; any other red is a real failure. Step 5 ends with `pnpm verify` green.

Svelte edits follow rule 08 (Svelte MCP docs before writing, `svelte-autofixer` until clean; in Claude Code delegate to `svelte-file-editor`). Iterate browser tests narrowly (one spec, `--grep`); one full `pnpm test:browser` at the end; `pnpm gallery` once (the chrome's look changes).

## Build steps

### Step 1: Starter prompt and the Copy Starter Prompt command

- New pure module `src/webview/firstRun.ts` (node-free, DOM-free; the host value-imports it, as it does `hostMessages.ts`): exports `STARTER_PROMPT = 'Use Vibeboard to design a pricing page with three plans.'`.
- `src/commands/commandIds.ts`: `COPY_STARTER_PROMPT_COMMAND = 'vibeboard.copyStarterPrompt'`.
- New `src/commands/copyStarterPrompt.ts`: `copyStarterPrompt(ports: PanelPorts)` awaits `ports.writeClipboard(STARTER_PROMPT)` (the clipboard port `copySetup` uses), then `vscode.window.showInformationMessage("Vibeboard prompt copied. Paste it into your agent's chat.")`. On a rejected write: `ports.log('commands.copyStarterPrompt', error)` and `vscode.window.showErrorMessage('Vibeboard could not copy the prompt. Check the Output panel: Vibeboard.')`, no info message (the wording follows `COPIED_SETUP_MESSAGE` / `COPY_FAILED_MESSAGE` in `agentConnect.ts`). No trust or folder check (no disk).
- `src/extension.ts` registers it with `ports`; `package.json` contributes it (title `Copy Starter Prompt`, category `Vibeboard`, palette-visible).
- **Done when:** Vitest `src/commands/copyStarterPrompt.test.ts` (`vi.mock('vscode')`, the repo pattern; fake ports from `src/testing/fake`): success writes exactly `STARTER_PROMPT` once and shows the info line once; a rejected write logs once, shows the error line once and no info line. `pnpm test` and `pnpm exec vp check` green.

### Step 2: Agent status to the panel (`ui:status.agentStatus`)

- `src/host/sidebarHome.ts`: new pure rule beside `sidebarState`, `panelAgentStatus({ folder, status, editorName }): { editor: string | null; connected: string[] } | null`:
  - `null` while `status.mcp` is unset (activate has not reported), and `null` when `folder !== 'trusted'` (no folder or untrusted: the sidebar shows no Connect card there, and the panel's MCP banner already explains an untrusted window);
  - otherwise `editor`: `editorName` when `status.mcp === 'registered'` and `editorName` is 1 to 64 UTF-16 units, else `null`; `connected`: the `AGENT_SPECS[agent].label` of every agent in `CONNECT_AGENTS` order whose `status.agents[agent]?.entry === 'current'` (`stale`, `none` and unset are not connected).
  - ponytail comment: with a failed MCP registration, a CLI agent's `current` entry shows only after the first agent refresh, so the line may read `No agent connected yet.` for a moment; upgrade path: hold the value at `null` until the first agent refresh lands.
- `src/host/sidebarHomeView.ts`: `registerSidebarHome` takes one more argument, `onAgentStatus: (agentStatus: PanelAgentStatus) => void` (`PanelAgentStatus` is the rule's return type), stored beside `ports` and cleared in the same `dispose` that clears `ports`. Both store writers (`setSidebarMcpStatus`, `setSidebarAgents`, and any writer 13a adds) end in one private `publishStatus()`: today's `postSidebarState()`, then, when `ports` is set, `onAgentStatus(panelAgentStatus({ folder: currentFolder(ports), status, editorName: vscode.env.appName }))`. The view module never imports the panel.
- `src/extension.ts`: passes `onAgentStatus: (agentStatus) => postUiStatusToPanel({ agentStatus })`.
- `src/host/panelOutbox.ts`: `pendingUiStatus` gains `agentStatus: PanelAgentStatus` (initial `null`); `postUiStatus` stores it when the partial has the key (`'agentStatus' in partial`, so `null` can be stored); `flushUiStatus` posts it. The flush gate stays `mcpAvailable !== undefined`; the replay on `artboard:ready` carries it. **`reset()` keeps `agentStatus`** like `mcpAvailable` (process state: the store only re-publishes on a refresh, so a reopened panel must get the last value). `src/panel/openArtboardPanel.ts` `postUiStatusToPanel` accepts `agentStatus?: PanelAgentStatus`.
- `src/webview/hostMessageGuard.ts`, `ui:status`: `agentStatus: z.nullable(z.strictObject({ editor: z.nullable(label), connected: z.array(label).check(z.maxLength(16)) }))` with `label = z.string().check(z.minLength(1), z.maxLength(64))`; required (the outbox always sends it). One bad entry rejects the whole message, as for every host message.
- Every existing `ui:status` producer gains `agentStatus: null` (the guard drops a message without it): `tests/browser/stage.spec.ts` (the "ui:status shows the MCP banner and the stale-handoff marker" test), `tests/browser/gallery/scene.ts` (`MCP_DOWN`, `HANDOFF_STALE`), `tests/browser/gallery/states/banners.ts`, `tests/browser/gallery/states/toolbar.ts`, `tests/browser/gallery.spec.ts`, and the existing cases in `src/webview/hostMessageGuard.test.ts` and `src/host/panelOutbox.test.ts`. Grep `ui:status` under `tests/` and `src/` to catch any other.
- `blueprint/context/system-map.md`: the Message contract row `ui:status` becomes `{mcpAvailable, handoffStale, agentStatus}`, and the Panel open and handshake sequence line becomes `H->>C: ui:status {mcpAvailable, handoffStale, agentStatus}`.
- `src/webview/App.svelte`: the `ui:status` branch also stores `agentStatus` (`$state`, initial `null`) and passes it to `DesignPage` as a prop.
- **Done when:** Vitest: `sidebarHome.test.ts` covers `null` before the MCP report; `null` for `untrusted` and `none`; editor only (`{ editor: 'Cursor', connected: [] }`); editor plus a `current` agent; a `stale` agent left out; `unavailable` MCP plus a `current` agent gives `{ editor: null, connected: ['Claude Code'] }`; order follows `CONNECT_AGENTS`; an empty `editorName` gives `editor: null`. `sidebarHomeView.test.ts` (its `vi.mock('vscode')` gains `env: { appName: 'Cursor' }`): `setSidebarMcpStatus` and `setSidebarAgents` each call `onAgentStatus` once with the rule's value. `panelOutbox.test.ts`: `agentStatus` held before ready and replayed on ready; `null` stored over a value; set, `reset()`, `markReady()` replays the last value. `hostMessageGuard.test.ts`: accepts `null` and an object; rejects a missing key, an empty label, a 65-unit label, 17 names and an extra key in the object. `pnpm test` and `pnpm exec vp check` green; `stage.spec.ts`'s banner test passes.

### Step 3: The status-aware empty state and `start:action`

- `src/webview/firstRun.ts` adds the one empty-state rule `firstRunView(agentStatus)` returning `{ statusText: string; connectVariant: 'primary' | 'secondary'; copyVariant: 'primary' | 'secondary' }`:
  - `null`: `statusText` `''`, connect `secondary`, copy `secondary`;
  - `editor: null`, `connected: []`: `No agent connected yet.`, connect `primary`, copy `secondary`;
  - `editor` set, `connected: []`: `Registered in ${editor}. If its agent does not see Vibeboard, allow vibeboard in ${editor}'s MCP settings.`, connect `secondary`, copy `primary`;
  - `connected` non-empty: `Connected: ${connected.join(', ')}.`, followed by ` Also registered in ${editor}.` when `editor` is set; connect `secondary`, copy `primary`.
  At most one `primary`. The Connect label is always `Connect an agent`.
- `src/webview/ui/EmptyState.svelte`: children render in a `<div class="body">` instead of a `<p>` (block content allowed), and a new optional `actions?: Snippet` renders after `example` in a `<div class="actions">`. Both wrappers: `display: grid; justify-items: center; gap: var(--cd-space-8);` (the primitive's gap), and `p { margin: 0 }` keeps applying to paragraphs inside them. The inline-text callers `CommentsPanel` and `Inspector` must look the same (gallery).
- New view `src/webview/FirstRun.svelte` (props in, callbacks out): props `agentStatus`, `hidden: boolean`, `onAction: (action: StartAction) => void`. It renders `EmptyState` with `icon="artboard"`, `title="No artboard yet"`, `hidden`, and
  ```svelte
  example={`“${STARTER_PROMPT}”`}
  ```
  - children: a `<p role="status">` that is always mounted, holding `statusText` (empty while `null`; a text change is announced); `Button` **Connect an agent** with `connectVariant` → `onAction('connect')`; `<p>Then ask your agent:</p>`.
  - actions: `Button` **Copy prompt** with `copyVariant` → `onAction('copy-prompt')`; `<p>Then press <kbd>C</kbd> and click an element to comment.</p>`; `<p>Press <kbd>?</kbd> for every shortcut.</p>` (the `kbd` look is the one `CommentsPanel` already gets from `theme.css`).
  - No scoped style needed beyond layout; no `style=` attribute, no colour literal, `--cd-*` tokens only (theme guard).
- `src/webview/DesignPage.svelte`: its `EmptyState` block becomes `<FirstRun {agentStatus} hidden={canvas.frames.length > 0} onAction={postStartAction} />` (keeps the "In the stage's place" comment); `agentStatus` is a new prop from `App`.
- New chrome → host message `start:action`, fire-and-forget, no `requestId`, no `pageId`: `src/host/chromeMessageSchema.ts` adds `z.strictObject({ type: z.literal('start:action'), action: z.enum(['connect', 'copy-prompt', 'tour']) })` to the discriminated union (`tour` lands now so the enum changes once; Step 4 adds its button). `src/webview/hostMessages.ts` exports only `StartAction` (inferred; no unused message-type export, knip checks `types`). `src/webview/hostBridge.svelte.ts` adds `postStartAction(action: StartAction)` (posts `{ type: 'start:action', action }`, plain values, no snapshot).
- `src/commands/commandIds.ts`: `HOME_VIEW_FOCUS_COMMAND = 'vibeboard.home.focus'` (VS Code's generated focus command for the `vibeboard.home` view), `GET_STARTED_COMMAND = 'vibeboard.getStarted'` (its handler lands in Step 4; until then nothing posts `tour`), and the one action map `START_ACTION_COMMANDS = { connect: HOME_VIEW_FOCUS_COMMAND, 'copy-prompt': COPY_STARTER_PROMPT_COMMAND, tour: GET_STARTED_COMMAND } as const satisfies Record<StartAction, string>` (type-only import of `StartAction`).
- `src/panel/openArtboardPanel.ts` `onDidReceiveMessage`: after `parseChromeMessage`, a parsed `start:action` goes to a new handler `handlers?.onStartAction(parsed.data.action)`; `artboard:ready` keeps its branch; anything else is dropped as today. The handlers type of `setArtboardPanelHandlers` gains `onStartAction: (action: StartAction) => void`.
- `src/extension.ts` `onStartAction`: `void vscode.commands.executeCommand(START_ACTION_COMMANDS[action]).then(undefined, (error: unknown) => { ports.log('panel.startAction', error); })`. No trust gate: none of the three commands touches disk.
- Pinned names (the tests fail until all are done): `src/webview/frame/frameMessages.test.ts`'s `CHROME_TO_HOST` record gains `'start:action': true`; in `blueprint/context/system-map.md`, the Runtime map's Chrome → Panel edge names `start:action`, and the Message contract table gains the row `| chrome → host | \`start:action\` | \`{action: 'connect' \| 'copy-prompt' \| 'tour'}\` (13p; fire-and-forget, runs one command) |`.
- **Done when:**
  - Vitest `src/webview/firstRun.test.ts`: the four cases, at most one `primary`, `STARTER_PROMPT` contains `Vibeboard`. `src/host/chromeMessages.test.ts`: `start:action` parses for each action; an unknown action, an extra key and a missing `action` are rejected. `frameMessages.test.ts` green.
  - Browser (new `tests/browser/firstRun.spec.ts`), no frames: `agentStatus: null` shows an empty status element and no primary button; `{ editor: null, connected: [] }` shows `No agent connected yet.` and Connect is the primary button; `{ editor: 'Cursor', connected: [] }` shows the Registered line and Copy prompt is primary; `{ editor: 'Cursor', connected: ['Claude Code'] }` shows `Connected: Claude Code. Also registered in Cursor.`; Connect and Copy prompt each post exactly one `{ type: 'start:action', action }`; a `canvas:updated` with one frame hides the empty state; `?` pressed with focus on Copy prompt opens 13g1's shortcut sheet. If 13g1's handler does not reach the empty state, drop the `?` line from `FirstRun.svelte` and from walkthrough step 4, and record the gap for 13o. The existing `No artboard yet` locators in `pages.spec.ts`, `picking.spec.ts` and `stage.spec.ts` still pass.
  - `pnpm test` and `pnpm exec vp check` green (theme guard included).

### Step 4: Walkthrough, Get Started and the sidebar entry (first to cut if the release runs long)

- `package.json` `contributes.walkthroughs`: one walkthrough, id `getStarted` (full id `bombic.vibeboard#getStarted`), title `Get started with Vibeboard`, description `Design UI with your agent on a live canvas, then comment, edit and hand it off.` Six steps; every step has `"media": { "svg": "media/how-it-works.svg", "altText": "You chat with your agent, the agent writes designs to .vibeboard through MCP, and the Vibeboard panel shows them live." }` (ponytail: one diagram for every step; upgrade path: per-step stills from `pnpm showcase`). No `completionEvents`: a step is checked when its button is clicked, or when opened if it has none. Ids, titles, descriptions (a command link is a step's only button):
  1. `open`, **Open the canvas**: `Vibeboard is a design canvas in your editor. Your agent draws designs on it as frames; you look, comment and tweak.\n[Open Vibeboard](command:vibeboard.openArtboard)`
  2. `connect`, **Connect your agent**: `Cursor's agent and GitHub Copilot see Vibeboard on their own (allow vibeboard in the editor's MCP settings if asked). Claude Code, Codex and other CLI agents connect in one click from the sidebar.\n[Show agents](command:vibeboard.home.focus)`
  3. `design`, **Ask for a first design**: `Paste the starter prompt into your agent's chat. Frames appear on the canvas as the agent writes them.\n[Copy the starter prompt](command:vibeboard.copyStarterPrompt)`
  4. `comment`, **Comment on it**: `Press C in the panel, click an element and say what to change. Copy the comment for your agent and paste it into the chat; the agent fixes it and replies in the thread. Press ? for every shortcut.`
  5. `edit`, **Tweak it yourself**: `Switch to Edit, click an element and change its text, colours, spacing or border in the Inspector. Undo and Redo work as you expect.`
  6. `handoff`, **Hand it off**: `When you like it, export a handoff: every frame plus an IMPLEMENT.md your agent follows to build the real page.\n[Export Handoff](command:vibeboard.exportHandoff)`
- `.vscodeignore`: the line `media/how-it-works.*` becomes `media/how-it-works.png`, so the 2 KB SVG ships in the `.vsix`.
- New `src/commands/getStarted.ts`: `getStarted({ context, ports })`:
  1. awaits `vscode.commands.executeCommand('workbench.action.openWalkthrough', `${context.extension.id}#getStarted`, false)`; done.
  2. If that rejects (an editor without the walkthrough command): `ports.log('commands.getStarted', error)`, then the README fallback: read `homepage` from `context.extension.packageJSON`; if it is not a non-empty string, log and `showErrorMessage('Vibeboard could not open the tutorial. Check the Output panel: Vibeboard.')`; else `vscode.env.openExternal(vscode.Uri.parse(`${homepage}#quick-start`))`, and a `false` result or a rejection logs and shows that same error message.
  `package.json` contributes `vibeboard.getStarted` (title `Get Started`, category `Vibeboard`, palette-visible); `src/extension.ts` registers it.
- **Cursor check, in this step (F5, before the sidebar and empty-state buttons):** with the walkthrough contributed, run **Vibeboard: Get Started** in Cursor's Extension Development Host. If the six-step walkthrough renders, keep step 1 as is. If it does not render (the command resolves but nothing usable shows), add a step 0 to `getStarted`: when `vscode.cursor?.mcp !== undefined` (the editor test `registerVibeboardMcp.ts` uses), go straight to the README fallback; add a Vitest case for it; record the finding in Notes for `/complete`. Either way the plan's README fallback is the runtime fallback above, not a new README page.
- Sidebar: `src/webview/sidebar/sidebarMessages.ts` adds `z.strictObject({ type: z.literal('sidebar:get-started') })` to the action schema; `src/host/sidebarHome.ts` `actionCommand` maps it to `GET_STARTED_COMMAND`; `src/webview/sidebar/Sidebar.svelte` adds `<Button variant="ghost" block icon="question">Get started</Button>` at the end of the `.open` group, after the "Also in the Command Palette" hint, posting `{ type: 'sidebar:get-started' }`.
- `FirstRun.svelte`: actions end with `Button variant="ghost"` **Take the tour** → `onAction('tour')`.
- Runtime map: the Sidebar node's message list and the Sidebar → Cmds edge name `sidebar:get-started` and `vibeboard.getStarted`.
- **Cutting Step 4** (plan cut order): also remove `tour` from the `start:action` enum, `GET_STARTED_COMMAND` and its map entry, and the walkthrough's mentions in README; record that the plan's 13p done-when "the tutorial exists and the sidebar points at it" stays open.
- **Done when:**
  - Vitest `src/commands/getStarted.test.ts` (`vi.mock('vscode')`): a resolving `executeCommand` gets `('workbench.action.openWalkthrough', '<id>#getStarted', false)` and nothing opens externally; a rejecting one logs and opens `<homepage>#quick-start` once; a missing `homepage`, and an `openExternal` that returns `false`, each log and show the error message once. Same file, a `package.json` guard (read as `sidebarPages.test.ts` reads it): one walkthrough, id `getStarted`, the six step ids in order; every `command:` link in a step description names a contributed command or `vibeboard.home.focus`; every step's media file exists; `vibeboard.getStarted` and `vibeboard.copyStarterPrompt` are contributed and not hidden in `menus.commandPalette`. `sidebarHome.test.ts`: `actionCommand({ type: 'sidebar:get-started' })` is `GET_STARTED_COMMAND`. `sidebarMessages.test.ts`: the action parses; an extra key rejects.
  - Browser: `sidebar.spec.ts`, Get started posts exactly one `sidebar:get-started`, no CSP violation; `firstRun.spec.ts`, Take the tour posts one `start:action` `tour`.
  - The walkthrough's control names (steps 4 and 5: C, `?`, Edit, Inspector, Undo, Redo, Copy for agent) match the rebased panel's labels and 13g1's key table; any that differ use the panel's words.
  - `pnpm vsix`, then `unzip -l vibeboard-*.vsix | grep how-it-works.svg` lists the file; delete the `.vsix` after.
  - `pnpm test` and `pnpm exec vp check` green.

### Step 5: Docs, map, diagram, gallery

- README: Quick start names **Get started** in the sidebar and **Vibeboard: Get Started**; the Sidebar section lists the Get started button; Commands lists Get Started and Copy Starter Prompt. Keep README's longer Quick start prompt as is.
- `blueprint/context/system-map.md`: the edits from Steps 2 to 4 are in; the "Last verified" line at `/complete`.
- Architecture gate (`docs/architecture/README.md`): edit `diagram.json` where a drawn label changes, `pnpm architecture:render` (local: GitHub access and Chrome), then `pnpm architecture:reviewed` only after checking the diagram against both watched sections (Runtime map, Message contract). If `stamp.json` conflicts on rebase with another lane: delete it, render, check, review, as that README says.
- `pnpm gallery`: add scenes to `tests/browser/gallery/states/stage.ts` next to its `empty` state (registered the way its other `stageState` entries are): `agentStatus` `null`, `{ editor: null, connected: [] }`, `{ editor: 'Cursor', connected: [] }`, `{ editor: 'Cursor', connected: ['Claude Code'] }`, both themes; WCAG contrast passes; the Comments and Inspector empty states look unchanged.
- **Done when:** `pnpm verify` green; one full `pnpm test:browser` green; gallery images looked at.

## Files / areas

New: `src/webview/firstRun.ts` (+ `firstRun.test.ts`), `src/webview/FirstRun.svelte`, `src/commands/copyStarterPrompt.ts` (+ test), `src/commands/getStarted.ts` (+ test), `tests/browser/firstRun.spec.ts`.

Changed, with the parallel lanes likely to touch the same file (from the 0.5.2 plan; the other lanes' specs were not read). 13p rebases after them; the coordinator orders merges:

- Shared with **13a** (agent instructions, agent-rule row, restart hint): `src/host/sidebarHome.ts` (+ test), `src/host/sidebarHomeView.ts` (+ test), `src/webview/sidebar/sidebarMessages.ts` (+ test), `src/webview/sidebar/Sidebar.svelte`, `tests/browser/sidebar.spec.ts`, `src/extension.ts`, `package.json`, `README.md`, `blueprint/context/system-map.md`, `docs/architecture/{diagram.json,stamp.json,architecture.html}`.
- Shared with **13g1** (key table, `?` sheet, tooltips, focus zones): `src/webview/DesignPage.svelte`, `src/webview/App.svelte`, possibly `src/webview/hostBridge.svelte.ts`, `src/webview/hostMessages.ts`, `src/host/chromeMessageSchema.ts` / `chromeMessages.test.ts`, `src/webview/frame/frameMessages.test.ts`, `src/commands/commandIds.ts`, `src/extension.ts`, `package.json`, `README.md`, `tests/browser/pages.spec.ts`, `tests/browser/stage.spec.ts`, `tests/browser/gallery.spec.ts`, `tests/browser/gallery/*`, system map and architecture files.
- Shared with **13h** (comment popover stale fix, Reload from Disk command): `package.json`, `src/commands/commandIds.ts`, `src/extension.ts`, `README.md`, possibly `src/webview/hostMessageGuard.ts`, `src/host/panelOutbox.ts`, `src/panel/openArtboardPanel.ts`, `src/webview/frame/frameMessages.test.ts`, system map and architecture files.
- Shared with **13i** (inspector `Field`): `tests/browser/gallery/*` only.
- 13p only, as far as the plan shows: `src/webview/ui/EmptyState.svelte`, `src/host/panelOutbox.test.ts`, `src/webview/hostMessageGuard.test.ts`, `tests/browser/gallery/scene.ts`, `tests/browser/gallery/states/{banners,toolbar,stage}.ts`, `.vscodeignore`.

Owner catalogs gain, in this change: rule 05 Host: `panelAgentStatus` in `sidebarHome.ts`, `START_ACTION_COMMANDS` in `commandIds.ts`, `copyStarterPrompt.ts` and `getStarted.ts` under `src/commands/`; rule 08 chrome: `firstRun.ts` (the one empty-state rule `firstRunView`, `STARTER_PROMPT`), the view `FirstRun`, `EmptyState`'s `actions` snippet, `postStartAction` in `hostBridge.svelte.ts`.

## Data / contracts

- **Host → chrome `ui:status`** (changed): `{ type: 'ui:status', mcpAvailable: boolean, handoffStale: boolean, agentStatus: { editor: string | null, connected: string[] } | null }`. `agentStatus` is `null` until activate has reported the MCP registration, and outside a trusted folder. `editor`: `vscode.env.appName` (e.g. `Cursor`, `Visual Studio Code`) when the MCP server is registered in this editor, else `null`; it means registered, not connected. `connected`: labels of the Connect agents whose user-config entry is `current`, in `AGENT_SPECS` order, at most 16. Every name 1 to 64 UTF-16 units. Rendered as Svelte text, never HTML. The host keeps the last value across panel close (`reset()`), like `mcpAvailable`.
- **Chrome → host `start:action`** (new): `{ type: 'start:action', action: 'connect' | 'copy-prompt' | 'tour' }`, strict, fire-and-forget, no answer. The host runs `START_ACTION_COMMANDS[action]`: `vibeboard.home.focus`, `vibeboard.copyStarterPrompt`, `vibeboard.getStarted`. A rejected command is logged `panel.startAction`; the user sees each command's own messages.
- **Sidebar → host `sidebar:get-started`** (new): `{ type: 'sidebar:get-started' }`, strict; runs `vibeboard.getStarted` through `actionCommand`.
- **Commands** (new, palette-visible): `vibeboard.copyStarterPrompt` (clipboard write, then an info or an error message); `vibeboard.getStarted` (`workbench.action.openWalkthrough` with `<extension id>#getStarted`; on rejection, or in Cursor if the Step 4 check says so, `openExternal(<homepage>#quick-start)`; any failure shows one error message).
- **Manifest:** `contributes.walkthroughs[0]` as in Step 4; its text is static, and its command links run only contributed or built-in commands.
- No disk, MCP, lock or CSP change. No persisted state.

## Testing

- Vitest: `firstRun.test.ts`, `sidebarHome.test.ts` (`panelAgentStatus`, `actionCommand`), `sidebarHomeView.test.ts` (`onAgentStatus`), `sidebarMessages.test.ts`, `chromeMessages.test.ts`, `frameMessages.test.ts` (pinned names), `hostMessageGuard.test.ts`, `panelOutbox.test.ts`, `copyStarterPrompt.test.ts`, `getStarted.test.ts` (fallback and manifest guard).
- Browser: `firstRun.spec.ts` (status states, posts, `?`), `sidebar.spec.ts` (Get started), the existing empty-state locators and the `ui:status` banner test.
- Gallery: empty-state scenes, both themes, contrast.
- **F5, manual, Cursor and VS Code** (only F5 can tell; pending — batched F5 on main, F-306 included; not claimed here):
  1. Cursor: sidebar **Get started** and palette **Vibeboard: Get Started** open the walkthrough editor with six steps and the diagram, or the README Quick start if Step 4's check switched Cursor to it. Evidence so far, read from Cursor 3.33.23's `workbench.desktop.main.js` (VS Code base 1.147.0), not run: Cursor still registers `contributes.walkthroughs` and the `workbench.action.openWalkthrough` command, but gives that command an empty title (no palette entry of its own) and defaults `workbench.welcomePage.walkthroughs.openOnInstall` to `false`.
  2. Each walkthrough link runs: Open Vibeboard; Show agents focuses the sidebar card; Copy the starter prompt shows the info message; Export Handoff.
  3. Panel empty state: Connect an agent focuses the sidebar card, also when the panel was moved to a new window; Copy prompt puts the exact prompt on the clipboard; Take the tour does what Get Started does.
  4. Status line: `Registered in Cursor. ...` in a trusted folder; after Connect Claude Code's typed command runs, `Connected: Claude Code. Also registered in Cursor.` without reopening the panel (12d's refresh triggers); close and reopen the panel, the line is back at once; an untrusted folder: no line.
  5. VS Code: the same, with `Visual Studio Code` as the editor name.

## Notes for the AI

- Reuse, never twin: the agent status is the sidebar's one status store (`sidebarHomeView.ts`), read through one pure rule beside `sidebarState`; the Connect UI stays `AgentCard`; the clipboard goes through `PanelPorts.writeClipboard`; the README URL comes from `package.json` `homepage`; Cursor is detected as `registerVibeboardMcp.ts` does.
- After rebasing on 13a: route 13a's new store writers through `publishStatus()` too. Do not fold agent-rule status into `agentStatus`.
- After rebasing on 13g1: the key wording (`C`, `?`) must match 13g1's table; if 13g1 exports key labels for chrome copy, use them instead of literals. 13o audits keyboard reach of the new buttons.
- The empty state shows on every empty page, not only the first run (13p-D4). A first paint before `ui:status` shows an empty status element, never a wrong line.
- `vibeboard.home.focus` is VS Code's generated view command; if Cursor lacks it at F5, switch `HOME_VIEW_FOCUS_COMMAND` to `workbench.view.extension.vibeboard` (the container) and record it.
- No em dashes in any copy (coding standards). Host messages use straight apostrophes, as `agentConnect.ts` does; chrome quotes follow the existing `“…”` example.
- `/complete`: put the approved D8 and 13p decisions on the Notion 0.5.2 page, plus the Step 4 Cursor finding; system-map "Last verified" line.

## Build notes (implement)

- `EmptyState`'s children wrapper is a plain `<div>`, not a grid: a grid would split the inline text and `<kbd>` of the Comments and Inspector empty states into rows. `FirstRun` owns its own `.stack` grid.
- **Take the tour** carries `icon="question"`, like the sidebar's Get started button (review F-305).
- The architecture edge Sidebar → Commands keeps the label "open panel" (the renderer refused a wider label); the Extension host card names Get started.
- `HOME_VIEW_FOCUS_COMMAND` stays module-private in `commandIds.ts` (knip: only `START_ACTION_COMMANDS` uses it).
- The host posts `agentStatus` only when the line changed (`publishStatus` dedupes; an agent refresh writes the store twice).
- `?` with focus on Copy prompt reaches 13g1's sheet (browser test), so no gap for 13o.
- Step 4's Cursor F5 check is still owed (batched F5).

## Open questions

Decisions for Bombic: **all approved as recommended, Bombic 2026-12-06 17:24.** The spec is written to each recommendation; none blocks review, and all need a yes before `/implement`.

- **D8 (plan, proposal):** status-aware empty state plus a native walkthrough in 0.5.2; the docs page belongs to the website work. Recommendation: yes. Cursor keeps walkthroughs (hidden from its palette, never opened on install), so the README fallback is a runtime fallback to the Quick start, used in Cursor only if F5 shows the walkthrough does not render there; no new README page.
- **13p-D2:** the panel's Connect an agent focuses the sidebar's Connect your agent card instead of drawing its own agent rows. Recommendation: yes (one Connect UI).
- **13p-D3:** the panel calls a CLI agent with a current entry "connected" and the editor's own MCP registration "registered", never connected (registration alone does not mean the agent can use it: Cursor may need the server allowed in its MCP settings, VS Code may need it started); an out-of-date entry is not connected. With only the editor registered, Copy prompt is still the primary button and the line says to allow vibeboard if the agent does not see it. Recommendation: yes.
- **13p-D4:** the tutorial empty state shows on every empty page, not only once. Recommendation: yes (no persisted "seen" state).
- **13p-D5:** the walkthrough never opens by itself (VS Code may open it on install; Cursor does not). Recommendation: yes; the entry points are the sidebar, the empty state and the palette.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":34312,"specSha256":"17d89dc1b163d7751a5449ca5c41e7618b81b8c380bbc39c6d2e906d51677994","branch":"refs/heads/feature/first-run-and-tutorial","head":"bfe945af69f9f2a60c1671285c9db624c0dd71d7","baseRef":"refs/heads/main","baseCommit":"bfe945af69f9f2a60c1671285c9db624c0dd71d7","sourceTree":"1ecb0756f27b2c608b02d1a6a8f291afb6992f1b","landing":"local-merge","absentOptional":[]} -->

## Findings

### 13p/F-301 [P2] closed - Rule 02 still counts six sidebar actions and omits `sidebar:get-started`

**File:** .claude/rules/02-mcp-webview.md:53
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** Rule 02 is the message-invariant doc read for every webview change; it listed five command actions after 13p added a sixth.
**Suggested fix:** "seven" actions, "the other six", name `sidebar:get-started`.
**Resolution:** Fixed as suggested. Fresh re-review (Sonnet, high) confirmed the rule names exactly the seven actions in `sidebarMessages.ts` and the six `actionCommand` cases.

### 13p/F-302 [P3] closed - Walkthrough step 4 does not use the panel's Copy for Agent label

**File:** package.json (walkthrough step `comment`)
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The spec requires the walkthrough's control names to match the panel's labels (`CommentCard.svelte` "Copy for Agent").
**Suggested fix:** "Click Copy for Agent and paste it into the chat".
**Resolution:** P3, no re-review. Fixed as suggested; `getStarted.test.ts` manifest guard green.

### 13p/F-303 [P3] closed - System map prose did not say the status store also feeds the panel

**File:** blueprint/context/system-map.md (Sidebar paragraph)
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The map is read before changing a cross-process flow; the `publishStatus` → `ui:status.agentStatus` and `start:action` → command flows were only in the message table.
**Suggested fix:** Two sentences in the Sidebar paragraph.
**Resolution:** P3, no re-review. Added the prose (no new node or edge; diagram re-reviewed, architecture gate green).

### 13p/F-304 [P3] closed - The empty status line still takes a grid gap before the host reports

**File:** src/webview/FirstRun.svelte
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: both)
**Why it matters:** About 8 px of extra space above Connect an agent on first paint and outside a trusted folder.
**Suggested fix:** Cancel the gap on `p:empty` while keeping the live region mounted.
**Resolution:** P3. The first repair (a negative margin) did not work: the re-review measured that a grid row cannot shrink below 0. Now `p:empty { position: absolute }`, so the empty line leaves the grid and stays mounted as the live region. `firstRun.spec.ts` asserts that Connect sits at the stack top while the line is empty. A probe with the old rule fails that assertion.

### 13p/F-305 [P3] closed - Take the tour carries an icon the spec does not list

**File:** src/webview/FirstRun.svelte
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** Unrecorded deviation from the spec's `Button variant="ghost"`.
**Suggested fix:** Record it or drop the prop.
**Resolution:** P3, no re-review. Kept (matches the sidebar's Get started button); recorded in the spec's Build notes.

### 13p/F-307 [P3] closed - After a folder switch the panel briefly shows the previous folder's agents

**File:** src/host/sidebarHome.ts (`panelAgentStatus` ponytail)
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `reportMcpAvailable` publishes before the new folder's agent refresh lands, so "Connected: ..." can flash for a folder where it is not true. The ponytail named only the failed-registration case.
**Suggested fix:** Widen the ponytail comment to cover folder switches.
**Resolution:** P3, no re-review. Ponytail widened (ceiling and upgrade path: hold `null` until the current folder's refresh lands).

### 13p/F-308 [P3] closed - Each agent refresh posted the same `ui:status` twice

**File:** src/host/sidebarHomeView.ts (`publishStatus`)
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `setSidebarAgentRule` and `setSidebarAgents` both publish on every refresh (each window focus); harmless but noisy.
**Suggested fix:** None required.
**Resolution:** P3, no re-review. `publishStatus` now hands the panel the line only when it changed (JSON compare, reset on register); `sidebarHomeView.test.ts` covers the unchanged case.

## Try it now

Pending — batched F5 on main (Bombic), including the Step 4 Cursor check and F-306. F5 opens `fixtures/dev-workspace`.

1. Open the Vibeboard panel on an empty page: the empty state shows the agent status line (`Registered in Cursor. ...` in a trusted folder), **Connect an agent**, the starter prompt with **Copy prompt**, "press C to comment", and **Take the tour**.
2. Click **Copy prompt** and paste: `Use Vibeboard to design a pricing page with three plans.` Click **Connect an agent**: the sidebar's Connect your agent card gets focus.
3. Click the sidebar's **Get started**, or run **Vibeboard: Get Started**: the six-step walkthrough opens (in Cursor, if nothing usable shows, that is F-306: record it and the `vscode.cursor?.mcp` README fallback gets built as a `/fix`).
4. Connect Claude Code from the sidebar and run its typed command: the panel line becomes `Connected: Claude Code. Also registered in Cursor.` without reopening the panel.
