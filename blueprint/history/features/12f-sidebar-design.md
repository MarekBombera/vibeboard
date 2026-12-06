# Feature: Sidebar design

**From build-plan:** feature 12f
**Build attempt:** 1
**Status:** verified (implement 2026-12-06; pnpm verify green, test:browser 250 passed, gallery clean; 12f-D11 added the same day)
**Branch:** feature/sidebar-design

## Goal

Replace the plain welcome-text **Vibeboard** view in the activity-bar sidebar (12b, with 12d / 12e
connect lines) with a designed widget in the same place: a logo header with the version and a Beta
badge, a muted full-width Open Vibeboard button with a Command Palette hint, a "Connect your agent"
card that shows the MCP server status and one row per agent with its status and action, and footer
links with icons. The Pages view below it stays a native tree.

Native views cannot draw a logo, a badge or a card (welcome content is text, links and buttons
only), so the Vibeboard view becomes a **webview view** (12f-D1). That brings back a CSP and a
small message set, both defined here. Plan D14 still holds: no canvas, frame preview, thumbnail or
chat in the sidebar.

Sources: build-plan 12f; Bombic's description of Overlay Studio's sidebar (2026-12-01, memory
`sidebar-redesign-wish`); Bombic in chat 2026-12-06: webview view yes, badge "Version + Beta",
work from the description (no Overlay Studio screenshot).

## Design reference

- **Before:** `blueprint/reference/12f-sidebar-before.png` (Bombic's screenshot of the shipped
  12b/12e view in Cursor, 2026-12-06).
- **Reference (described, no image):** Overlay Studio's sidebar: big logo and wordmark; version
  plus a Beta badge; a muted full-width Open button with a Command Palette hint; a "Connect your
  agent" card with a green status line and a one-click agent list; footer links with icons. It is
  a layout reference only: no Overlay Studio name, asset, colour or copy is used.
- **Tokens:** the chrome's `src/webview/ui/theme.css` `--cd-*` tokens and the `ui/` primitives
  (`Button`, `Badge`, `Icon`, and the new `Link`). The view follows the editor theme (light, dark,
  high contrast); the logo image is the only fixed-colour element.

Layout, top to bottom (the view is usually 170-400 px wide; the page surface is transparent, so
the colour of the container holding the view shows through, 12f-D12):

```
[logo --cd-logo] Vibeboard       <- wordmark: text, --cd-fs-lg, --cd-weight-strong
                 v0.5.0  (Beta)  <- version text --cd-fg-2, Badge tone accent
[        Open Vibeboard        ] <- Button secondary, block, icon artboard
 Also in the Command Palette: Vibeboard: Open Artboard   <- --cd-fs-xs, --cd-fg-2
┌ Connect your agent ───────────┐ <- card: --cd-bg-card, --cd-edge, --cd-radius-md
│ MCP server       [Registered] │ <- MCP row
│  If your agent does not see it, allow it in the editor's MCP settings. Quick start
│ Claude Code      [Set up ✓]   │
│ Codex            [Out of date]│
│                  [Reconnect]  │
│ Gemini CLI       [Not connected]
│                  [Connect]    │
│ Also supported when installed: Qwen Code, OpenCode, Grok Build CLI   <- muted (12f-D11)
│ Other agents  Copy MCP setup  │
└───────────────────────────────┘
 (bug) Report an issue
 (notes) Changelog
```

## In scope

- `vibeboard.home` becomes a webview view (`"type": "webview"`), drawn by a second Svelte bundle
  (`dist/sidebar/`) that reuses `theme.css` and the `ui/` kit.
- Its strict CSP and shell HTML (`src/panel/sidebarHtml.ts`), with a static fallback line when the
  bundle does not load.
- Four sidebar → host messages and one host → sidebar message (Data / contracts), parsed by
  strict `zod/mini` schemas on both sides.
- A host-side status store with a per-field merge and one pure rule that turns it into the posted
  state, replacing the `setContext` keys and all 28 `vibeboard.home` `viewsWelcome` entries. The
  visibility rules of 12b, 12d and 12e (12e-D2) carry over unchanged.
- `theme.css`: a sidebar page surface (`html[data-surface='sidebar']`) and two tokens
  (`--cd-fs-lg`, `--cd-logo`).
- New `ui/` primitive `Link.svelte`; two new icons (`bug`, `notes`).
- Browser tests and gallery states for the sidebar; Vitest for the rules and the schemas.
- Build scripts, the F5 watch task, `knip.json`, docs, maps and rule catalogs that name the new
  bundle and files.

## Out of scope

- The Pages view: it stays the 12b native tree, welcome content unchanged.
- Any canvas, frame preview, thumbnail or chat in the sidebar (plan D14).
- Changes to what Connect, Reconnect, Copy MCP setup or Open Vibeboard do: the sidebar only runs
  the existing commands.
- 0.5.2 sidebar items: agent-rule status, a badge while the panel is hidden, the walkthrough link
  (13p), the design-skills list (13q), a restart hint.
- New links, a docs page, shortcut glyphs for the Command Palette (keys are rebindable).
- Clearing agent statuses when the first folder changes (today's context keys keep their values
  too; parity).
- Removing the Beta badge (a later release decision).

## Build loop

`workflow.stepReview` is `feature`: build all steps in order, each green on its own `Done when`,
then one review at the end. `workflow.checkpointCommits` is `disabled`: no commit per step;
`/complete` makes the feature commit. Steps 1 and 2 add files nothing in production imports yet,
so `knip --production` (inside `pnpm verify`) reports them until Step 3 wires them: Steps 1-2 are
checked with the narrower commands their `Done when` names, and the full `pnpm verify` first runs
at the end of Step 3. Never add a knip ignore for them. Iterate browser work narrowly (AGENTS.md
"Agent test runs"): build the sidebar bundle, run one spec with `--grep`, and run the full
`pnpm test:browser` once at the end of Step 2 and once at the end of Step 4. `pnpm gallery` only
in Step 4.

## Build steps

- [x] **Step 1. State rules and message schemas (pure, nothing wired).**
  - `src/host/agentConnect.ts`: `AgentSpec` gains `installUrl?: string`, set only for Claude Code
    (`https://code.claude.com/docs/en/setup`) and Codex (`https://learn.chatgpt.com/docs/codex/cli`),
    the URLs of today's "CLI not found" welcome lines. Its presence is what keeps 12e-D2: only an
    agent with an `installUrl` shows a row when its CLI is missing.
  - `src/webview/sidebar/sidebarMessages.ts` (node-free; value-imports only `zod/mini`): the
    module-private host → sidebar and sidebar → host schemas of Data / contracts, the inferred
    types (`SidebarStateMessage`, `SidebarAction`), and
    `parseSidebarState` / `parseSidebarAction` (zod `safeParse` results).
  - `src/host/sidebarHome.ts` (pure, no `vscode`): the `SidebarStatus` type, `mergeSidebarStatus`,
    `sidebarState` and `actionCommand`, exactly as in Data / contracts.
  - Tests: `src/host/sidebarHome.test.ts`, `src/webview/sidebar/sidebarMessages.test.ts` (cases in
    Testing).
  - Done when: both test files pass (`pnpm exec vp test src/host/sidebarHome.test.ts
    src/webview/sidebar/sidebarMessages.test.ts`) and `pnpm run check` is green. Full Verify waits
    for Step 3 (Build loop).

- [x] **Step 2. Sidebar bundle, view and browser tests (built, not yet shown by the extension).**
  - `vite.sidebar.config.ts`: Svelte plugin only; input `src/webview/sidebar/main.ts`; `outDir`
    `dist/sidebar`, `emptyOutDir: true`, `base: './'`, `modulePreload: false`, `cssCodeSplit: false`,
    `codeSplitting: false`, entry `sidebar.js`, CSS `sidebar.css`, sourcemaps as the chrome config.
    Its own folder, so neither config's `emptyOutDir` clears the other's output (watch mode too).
  - `package.json` scripts: `compile`, `package`, `verify` and `test:browser` run
    `vp build -c vite.sidebar.config.ts` right after each `vp build -c vite.webview.config.ts`
    (same flags; `package` keeps `--sourcemap false`); add `watch:sidebar`
    (`vp build -c vite.sidebar.config.ts --watch`). `.vscode/tasks.json`: the `watch` task's
    `dependsOn` gains `npm: watch:sidebar`, with a task entry copied from `npm: watch:webview`
    (owner `vite-sidebar`). `knip.json` entries gain `vite.sidebar.config.ts` and
    `src/webview/sidebar/main.ts!`.
  - `src/webview/ui/theme.css`:
    - section 1 tokens: `--cd-fs-lg: 16px`, `--cd-lh-lg: 22px`, `--cd-logo: 40px`;
    - a new numbered section "Sidebar page" after the page rules:
      `html[data-surface='sidebar']` sets `scrollbar-width: auto` and `overscroll-behavior: auto`;
      `html[data-surface='sidebar'] body` sets `background: transparent`, so the container's
      colour (Side Bar, Panel, secondary side bar) shows through (12f-D12);
      `html[data-surface='sidebar'] #svelte-root` sets `position: static` and `display: block`.
      The document then scrolls vertically as a normal page (the html element is the scroll
      container). The panel's rules are untouched (the panel's `<html>` has no `data-surface`).
  - `src/webview/ui/Link.svelte` (new primitive, used by `Sidebar.svelte` and `AgentCard.svelte`):
    props `href` (string), optional `icon` (`IconName`), optional `aria-label`, `children` snippet;
    renders `<a href>` with `--cd-link` colour, underline on hover, its own focus ring (12f-D10), the icon
    before the text when given. No `target` attribute (the webview opens `https` links itself).
  - `src/webview/ui/icons.ts`: add `bug` and `notes` (16 px grid, stroke paths like the others).
  - `src/webview/sidebar/` (one folder level, flat):
    - `main.ts`: imports `../ui/theme.css` first; finds `#svelte-root`, reads its
      `data-logo-src`, clears its children (the shell's fallback line), mounts `Sidebar.svelte`.
    - `sidebarBridge.svelte.ts`: the sidebar's one host bridge: `acquireVsCodeApi()` once, the one
      `message` listener, `parseSidebarState` (invalid: ignored, the last state stays), the latest
      state as `$state` (`undefined` before the first), `post(action)`; posts `sidebar:ready` once
      after the listener is attached. Components never `postMessage` or listen for `message`.
    - `Sidebar.svelte` (container): header, Open button and hint, `<AgentCard>` (only when the
      card has a row), footer. Holds the footer URLs.
    - `AgentCard.svelte` (view): the card section and its rows. Holds the Quick start and
      add-by-hand URLs; `installUrl` comes in the state.
    - Layout CSS only in these files; every look comes from `ui/` (rule 08). No `style="..."`.
  - `src/panel/sidebarHtml.ts`: `buildSidebarHtml({ webview, extensionUri })` → HTML string, per
    Data / contracts "Bundle and shell"; nonce from `createCspNonce`, now exported from
    `src/panel/artboardChromeHtml.ts` (the one nonce maker). Test `src/panel/sidebarHtml.test.ts`.
  - `tests/browser/harness.ts`: `openSidebarHarness({ page, theme?, width?, height? })` serving
    `dist/sidebar` and `media/logo.svg` with the same shell markup (`data-surface`, `data-logo-src`)
    under the mirrored sidebar CSP, with a stubbed `acquireVsCodeApi` that records posts;
    `postSidebarState(page, state)` dispatches a `MessageEvent` on `window` (as the chrome
    harness posts host messages); `sidebarActions(page)` returns the recorded posts, each checked
    with `parseSidebarAction` (as `posted()` checks with `chromeMessageSchema`).
    `tests/browser/sidebar.spec.ts` (cases in Testing).
  - Done when: `tests/browser/sidebar.spec.ts` passes, the full `pnpm test:browser` is green,
    `pnpm run check` is green, `svelte-check --tsconfig ./tsconfig.webview.json --fail-on-warnings`
    is clean, and `vp test` passes (`src/webview/ui/theme.test.ts` included). Full Verify waits for
    Step 3.

- [x] **Step 3. Wire the host: the webview view replaces the welcome view.**
  - `package.json`: `views.vibeboard[0]` (`vibeboard.home`) gains `"type": "webview"`; all 28
    `viewsWelcome` entries with `"view": "vibeboard.home"` are deleted (welcome content never
    renders in a webview view). The three `vibeboard.pages` entries stay.
  - `src/host/sidebarHomeView.ts` (new, `vscode`): `registerSidebarHome({ context, ports,
    onVisible })` calls `vscode.window.registerWebviewViewProvider(SIDEBAR_HOME_VIEW_ID, provider)`
    and pushes the registration into `context.subscriptions`. `resolveWebviewView(view)`:
    1. sets `view.webview.options = { enableScripts: true, localResourceRoots:
       [<ext>/dist/sidebar, <ext>/media] }`;
    2. attaches `onDidReceiveMessage` and `onDidChangeVisibility` (visible → `onVisible()`);
    3. sets `view.webview.html = buildSidebarHtml(...)`;
    4. stores the view as the current one and calls `onVisible()`;
    5. `onDidDispose` disposes the two listeners and clears the current view only
       `if (current === view)` (the guard `sidebarView.ts` already uses).
    No `retainContextWhenHidden`. Messages go through `parseSidebarAction`; `sidebar:ready` posts
    the state; any other action goes through `actionCommand` and `vscode.commands.executeCommand`
    (Data / contracts). It owns the status store and exports `setSidebarMcpStatus({ mcpAvailable })`
    (moved here from `sidebarView.ts`) and `setSidebarAgents(updates)`.
  - `src/host/agentConnectView.ts`: `applyRead`, the CLI write in `refreshOnce` and the entry
    write in `connect` stop calling `setContext`; `refreshOnce` builds one `updates` object (each
    agent's `cli`, and its `entry` when the read did not fail) with the pure
    `agentUpdatesFromReads(reads, clis)` in `sidebarHome.ts` (F-116) and calls `setSidebarAgents`
    once;
    `connect` calls `setSidebarAgents({ [agent]: { entry: read.status } })`. The private
    `setContext` helper goes. A failed read still logs and, by the merge, leaves the stored entry
    as it was.
  - `src/host/agentConnect.ts`: `entryContextKey` and `cliContextKey` leave `AgentSpec` and every
    entry. `src/host/sidebarPages.ts`: `MCP_STATUS_CONTEXT_KEY` goes; `mcpStatusValue` and both
    view ids stay.
  - `src/host/sidebarView.ts`: keeps the name `registerSidebar` (the architecture diagram cites
    it), which now registers the Pages tree only (no home tree view, no `onHomeVisible`). Final
    exports: `registerSidebar`, `refreshSidebarPages`. `src/extension.ts`: calls `registerSidebar`
    and `registerSidebarHome({ context, ports, onVisible: refreshAgentConnect })`;
    `reportMcpAvailable` calls `setSidebarMcpStatus` from `sidebarHomeView.ts`.
  - Tests: in `agentConnect.test.ts`, keep the per-agent `package.json` command assertions
    (command id, `Connect <label>` title, category, `terminalName`) and drop only the
    `viewsWelcome` and context-key parts; in `sidebarPages.test.ts`, drop the MCP context-key
    clause test and any welcome-link test left without links, and add the manifest test:
    `vibeboard.home` has `"type": "webview"` and no `viewsWelcome` entry names it.
  - Maps (the architecture gate runs in Verify, so this lands with the code): in
    `blueprint/context/system-map.md`, the Sidebar node and its edges (a webview view, the five
    messages, `setSidebarAgents` / `setSidebarMcpStatus` in `sidebarHomeView.ts` replacing
    `setContext`), the Sidebar paragraph, a sidebar section in the message contract table, and the
    "Last verified" line; then `pnpm architecture:render` and `pnpm architecture:reviewed` (local;
    needs GitHub and Chrome).
  - Done when: `pnpm verify` is green (knip included), and the F5 rows V1-V6 are listed for
    `/check` (they need Cursor and VS Code, which an agent cannot drive).

- [x] **Step 4. Gallery and docs.**
  - Gallery: `tests/browser/gallery/states/sidebar.ts` exports a list of
    `{ state: string; sidebarState: SidebarStateMessage | undefined }` (`undefined` = before the
    first state). `gallery.spec.ts` renders each through `openSidebarHarness` at 300 x 640 px in
    light and dark, writes the shots next to the others (surface `sidebar`), and runs its contrast
    sweep on each sidebar page. States: "full card", "no folder", "loading" (Testing). Run
    `pnpm gallery`; fix a contrast failure in tokens, never by exemption.
  - Rules: 02 (the sidebar's schemas and CSP under "Webview CSP and messages"), 04 ("Webview
    message schemas" names `src/webview/sidebar/sidebarMessages.ts`), 05 (owner catalog:
    `sidebarHome.ts`, `sidebarHomeView.ts`, `sidebarHtml.ts`, the trimmed `sidebarView.ts` /
    `sidebarPages.ts` / `agentConnect.ts` lines), 07 (`localResourceRoots` for the sidebar:
    `dist/sidebar` and `media`), 08 (the sidebar bundle and its one bridge; catalog: `Link`, `bug`,
    `notes`, `sidebarMessages.ts`).
  - `blueprint/context/coding-standards.md` Stack and `.cursor/skills/vibeboard-build/SKILL.md`
    (the bundle list): the fourth bundle `vite.sidebar.config.ts` → `dist/sidebar/`.
    `blueprint/context/project-overview.md` UI/UX "Sidebar" line: a webview view plus the native
    Pages tree.
  - `AGENTS.md` Commands / Agent test runs: the sidebar build next to the chrome build.
  - `README.md`: the "Sidebar" section (lines ~68-75) describes the header, Open button, agent
    card and footer; line ~169 "get a sidebar line" becomes "get a row in the sidebar's agent
    card". Line ~42, the pitch bullet, becomes "**Any agent, one click.**" (Cursor Agent and
    GitHub Copilot connect on their own; the sidebar detects and connects the seven CLI agents;
    any other MCP client works), at Bombic's request in chat 2026-12-06 (F-108).
    `CHANGELOG.md` Unreleased: "Redesigned sidebar", with its "Also supported when installed"
    line (12f-D11).
  - Done when: `pnpm gallery` shows the sidebar states in both themes with no contrast failure, the
    full `pnpm test:browser` is green, and `pnpm verify` is green.

## Files / areas

New: `vite.sidebar.config.ts`; `src/webview/sidebar/{main.ts, sidebarBridge.svelte.ts,
Sidebar.svelte, AgentCard.svelte, sidebarMessages.ts, sidebarMessages.test.ts}`;
`src/webview/ui/Link.svelte`; `src/host/{sidebarHome.ts, sidebarHome.test.ts,
sidebarHomeView.ts}`; `src/panel/{sidebarHtml.ts, sidebarHtml.test.ts}`;
`tests/browser/sidebar.spec.ts`; `tests/browser/gallery/states/sidebar.ts`;
`src/host/sidebarHomeView.test.ts`; `blueprint/reference/12f-sidebar-before.png` (added at
`/feature`).

Changed: `package.json` (views, viewsWelcome, scripts); `knip.json`; `.vscode/tasks.json`;
`src/extension.ts`; `src/host/{agentConnect.ts, agentConnectView.ts, sidebarView.ts,
sidebarPages.ts, agentConnect.test.ts, sidebarPages.test.ts}`; `src/panel/artboardChromeHtml.ts`
(export `createCspNonce`); `src/webview/ui/{theme.css, icons.ts}`;
`tests/browser/{harness.ts, gallery.spec.ts}`; `blueprint/context/{system-map.md,
coding-standards.md, project-overview.md}`; `docs/architecture/*` (rendered); `.claude/rules/{02,
04, 05, 07, 08}`; `.cursor/skills/vibeboard-build/SKILL.md`; `AGENTS.md`; `README.md`;
`CHANGELOG.md`; `src/mcp/{mcpIdentity.ts, vibeboardMcpServer.ts, registerVibeboardMcp.ts,
artboardTools.contract.test.ts, commentTools.contract.test.ts}` (the one `VIBEBOARD_VERSION`
constant, F-104; behaviour unchanged); `blueprint/project-plan.md` (0.5.1 sidebar line).

Unchanged: the panel chrome bundle and its CSP, `skills/vibeboard/SKILL.md` (no MCP tool, error
code, frame limit, frame sandbox or chrome / frame CSP changes), disk, MCP tools and their behaviour.

## Data / contracts

**Bundle and shell.** `dist/sidebar/sidebar.js` and `dist/sidebar/sidebar.css`, loaded by
`buildSidebarHtml` through `webview.asWebviewUri` (shipped: `.vscodeignore` does not exclude
`dist/**`; `media/logo.svg` is already shipped as the panel icon). The shell mirrors
`buildArtboardChromeHtml`: `<html lang="en" data-surface="sidebar">`, `<title>Vibeboard</title>`,
`<link rel="stylesheet" nonce>` for the CSS, `<script type="module" nonce>` for the JS, and

```html
<div id="svelte-root" data-logo-src="<asWebviewUri(media/logo.svg)>">
	<p>Vibeboard could not load its sidebar. Reinstall the extension, or run pnpm compile in a development checkout.</p>
</div>
```

The fallback line is what a broken or missing bundle leaves on screen (copy matches
`chromeLoadErrorMessage`); `main.ts` clears it before mounting. CSP, exactly:

```
default-src 'none'; style-src 'nonce-<N>' <cspSource>; script-src 'nonce-<N>' <cspSource>; img-src <cspSource>
```

No `style-src-attr`, no `frame-src`, no `connect-src`. `enableCommandUris` stays off (default).
The header `<img>` uses `data-logo-src`, `alt=""` (the wordmark text next to it names the product),
size `--cd-logo`.

**Host → sidebar** `{ type: 'sidebar:state', version, mcp, agents, copySetup, moreAgents }`, strict
`z.strictObject` (an unknown key or one bad row rejects the whole message; the sidebar ignores it
and keeps the last state):

| Field | Type | Meaning |
| --- | --- | --- |
| `version` | string, 1-32 chars | `VIBEBOARD_VERSION` (`src/mcp/mcpIdentity.ts`), shown as `v<version>` |
| `mcp` | `'registered' \| 'unavailable' \| null` | `null`: no MCP row |
| `agents` | array, at most 16, of rows below, each `agent` unique | rows to show, in `AGENT_SPECS` key order; a duplicate `agent` rejects the whole state (F-98) |
| `copySetup` | boolean | show the "Other agents" row |
| `moreAgents` | array, at most 16, of unique label strings, 1-64 chars each | supported agents with no row, named in one muted line (12f-D11), in `AGENT_SPECS` order |

Agent row, strict: `{ agent: string 1-32, label: string 1-64, status: 'current' | 'stale' |
'found' | 'missing', installUrl?: string }`. `installUrl` is present only on a `missing` row and
there starts with `https://` (1-200 chars); the schema rejects it on any other status. Every
string is rendered as text, never `{@html}`.

**Sidebar → host**, one strict union on `type`:

| Message | Fields | Host does |
| --- | --- | --- |
| `sidebar:ready` | none | posts the current state |
| `sidebar:open` | none | runs `vibeboard.openArtboard` |
| `sidebar:connect` | `agent`: string 1-32 | runs that agent's `commandId` (via `actionCommand`) |
| `sidebar:copy-setup` | none | runs `vibeboard.copyAgentSetup` |

Host handling, in order: `parseSidebarAction`; on failure, drop it and log once per message:
`ports.log('sidebar.message', new Error('Malformed sidebar message.', { cause: parsed.error }))`.
`sidebar:ready` → post the state (never reaches `actionCommand`). Every other action →
`actionCommand(action)`; `undefined` (only a `sidebar:connect` whose `agent` is not an own key of
`AGENT_SPECS`) → `ports.log('sidebar.message', new Error('Unknown agent in sidebar:connect.'))`
and nothing runs; a command id → `executeCommand`, a rejection logged as
`ports.log('sidebar.action', error)`. No request ids and no answers: every action is a
fire-and-forget command whose own errors already show (Connect's refusals, Copy's messages).
A rejected `sidebar:state` post (`webview.postMessage`) is logged
`ports.log('sidebar.post', error)`; the next post or `sidebar:ready` repairs the view (12f-D7,
12f-D10).

**`actionCommand(action: Exclude<SidebarAction, { type: 'sidebar:ready' }>)`** → `string |
undefined`: `sidebar:open` → `OPEN_ARTBOARD_COMMAND`; `sidebar:copy-setup` →
`COPY_AGENT_SETUP_COMMAND`; `sidebar:connect` → `AGENT_SPECS[agent].commandId` when
`CONNECT_AGENTS.find((known) => known === agent)` finds it (own keys only: `__proto__` or
`toString` names no agent), else `undefined`.

**External links** are `Link` anchors with `https` URLs; the webview opens them in the browser (VS
Code's webview link handling). Links: Quick start
`https://github.com/MarekBombera/vibeboard#quick-start` and add by hand
`https://github.com/MarekBombera/vibeboard#use-with-any-agent` (in `AgentCard.svelte`), each
`missing` row's `installUrl`, Report an issue `https://github.com/MarekBombera/vibeboard/issues`
and Changelog `https://github.com/MarekBombera/vibeboard/blob/main/CHANGELOG.md` (in
`Sidebar.svelte`). All five are today's welcome-line URLs.

**Status store** (module state in `sidebarHomeView.ts`, never cleared on view dispose, kept across
folder changes for parity):

```ts
type SidebarStatus = {
	mcp?: 'registered' | 'unavailable'; // from mcpStatusValue
	agents: Partial<Record<ConnectAgent, { entry?: EntryStatus; cli?: CliStatus }>>;
};
type SidebarAgentUpdates = Partial<Record<ConnectAgent, { entry?: EntryStatus; cli?: CliStatus }>>;
```

`EntryStatus` from `agentEntries.ts`, `CliStatus` and `ConnectAgent` from `agentConnect.ts`.
`mergeSidebarStatus(status, updates)` returns a new status with a **per-field merge**: a field
absent from an agent's update keeps its stored value (an entry-only update keeps `cli`). Unset
until first reported, as the context keys were.

**The rule** `sidebarState({ folder, status, version })` → `SidebarStateMessage`. `folder` is
computed in `sidebarHomeView.ts` at post time from the existing ports: `ports.workspaceRoot() ===
undefined` → `'none'` (no workspace folder, the old `workspaceFolderCount == 0`); else
`ports.isTrusted()` ? `'trusted'` : `'untrusted'`.

- `mcp`: `null` when `folder` is `'none'` or `status.mcp` is unset; else `status.mcp`. (Today: the
  connection line shows when a folder is open, trusted or not.)
- `agents` and `copySetup`: `[]` / `false` unless `folder` is `'trusted'`. Then, per agent in
  `AGENT_SPECS` order:
  - `entry` unset → no row;
  - `entry` `current` → `current`; `stale` → `stale`;
  - `entry` `none` and `cli` `found` → `found`;
  - `entry` `none` and `cli` `missing` and the spec has `installUrl` → `missing` (with it);
  - otherwise (`cli` unset, or missing without `installUrl`) → no row.
  - `copySetup` is `true`.
- `moreAgents`: `[]` unless `folder` is `'trusted'`. Then, per agent in `AGENT_SPECS` order, its
  `label` when its spec has **no `installUrl`**, it shows **no row** (above) **and** its stored
  `cli` is `'missing'` (12f-D11). So nothing is named before the first CLI check (no flicker), an
  agent with an entry or a found CLI never is (it has a row), and neither are Claude Code and Codex
  (a missing CLI is their `missing` row; while their entry read failed they show nothing, as
  before 12f, F-105).

The untrusted state is transient in practice (`untrustedWorkspaces.supported` is `false`, so a
trust grant follows); the rule keeps it because it is one line, the gallery does not shoot it.

**Posting.** `setSidebarMcpStatus` and `setSidebarAgents` update the store, then post
`sidebarState(...)` to the current view if there is one (`void webview.postMessage`; a post to a
hidden or reloading view may be lost). `sidebar:ready` posts it again, so a webview reload (the
view hidden and shown, no `retainContextWhenHidden`) always ends with the current state. Trust
grant and folder change already call `reportMcpAvailable`, which posts with the fresh `folder`.
On first resolve `onVisible` may run twice (resolve plus visibility); `refreshAgentConnect`'s
generation counter makes that harmless.

**What each row shows** (text is exact; badge = `Badge`):

| Row | Badge (tone, icon) | Action |
| --- | --- | --- |
| MCP `registered` | "Registered" (success, `dot`) | under it: "If your agent does not see it, allow it in the editor's MCP settings." + `Link` "Quick start" |
| MCP `unavailable` | "Not registered" (warning, `warning`) | under it: "Check the Output panel: Vibeboard, or" + `Link` "add it to your agent by hand" + "." |
| agent `current` | "Set up" (success, `check`) | none |
| agent `stale` | "Out of date" (warning, `warning`) | `Button` primary sm "Reconnect" → `sidebar:connect` |
| agent `found` | "Not connected" (neutral) | `Button` primary sm "Connect" → `sidebar:connect` |
| agent `missing` | "CLI not found" (neutral) | `Link` "Install" (`installUrl`) + `Button` ghost sm "Connect anyway" → `sidebar:connect` |
| more agents (`moreAgents` non-empty) | none | no label or action: one muted note (`--cd-fg-2`, `--cd-fs-sm`) "Also supported when installed: <labels joined with ", ">", text only; each name and its comma wrap as one unit |
| other agents | none | label "Other agents", `Button` secondary sm "Copy MCP setup" → `sidebar:copy-setup` |

The MCP row's label is "MCP server". Agent row label = `label`. Accessible names (label in name,
exact): "Reconnect <label>", "Connect <label>", "Connect anyway: <label>", "Install <label>" (as
`aria-label`); Open, Copy MCP setup and the footer links use their visible text. Header: `<h1>`
wordmark "Vibeboard" (`--cd-fs-lg`, `--cd-lh-lg`); version text `v<version>`; `Badge` accent
"Beta". Open button: `Button` secondary, `block`, icon `artboard`, "Open Vibeboard" →
`sidebar:open`. Hint under it: "Also in the Command Palette: Vibeboard: Open Artboard". Card:
`<section aria-labelledby>` with `<h2>` "Connect your agent", rows in a `<ul>` (the more-agents
line is its own row, after the agent rows, before "Other agents"); rendered only when `mcp` is not
`null`, `agents` or `moreAgents` is non-empty, or `copySetup` is true. Footer: `Link` with icon `bug`
"Report an issue" and `Link` with icon `notes` "Changelog". Before the first `sidebar:state`:
header without the version, Open button, hint and footer; no card.

**Layout limits.** The html element is the one scroll container. No horizontal scroll from 170 px
to 600 px view width; a row's action wraps under its label when it does not fit. A view shorter
than the content scrolls vertically to its last row. Status is never colour-only (the badge has
text).

## Testing

Vitest:

- `sidebarHome.test.ts` (Step 1):
  - `sidebarState`: no folder → `mcp: null`, no agents, `copySetup: false`; untrusted with `mcp`
    unavailable → MCP row, no agents; trusted: entry unset hides the row even when `cli` is found;
    `stale` wins over `cli` found; Claude Code and Codex missing → `missing` with their
    `installUrl` literals (F-106); Gemini CLI missing → no row (12e-D2); `cli` unset with entry
    `none` → no row; rows follow `AGENT_SPECS` order; a `found` row has no `installUrl`;
    `moreAgents` lists, in `AGENT_SPECS` order, only agents with no row and `cli` `missing` (not
    one with `cli` unset, an entry, a found CLI or an `installUrl` agent, even with its entry
    unset, F-105), and is `[]` with no folder or an untrusted one (12f-D11).
  - `mergeSidebarStatus`: an entry-only update keeps the stored `cli`; an update for one agent
    leaves the others as they were.
  - `actionCommand`: `sidebar:open`, `sidebar:copy-setup` and `sidebar:connect` for `claude` map to
    their command ids; `sidebar:connect` with `__proto__`, `toString` or `nope` gives `undefined`.
  - trusted with the MCP status not yet reported: no MCP row, `copySetup` true.
  - `agentUpdatesFromReads` (F-116): a failed read omits `entry` but keeps `cli`, so the merge keeps
    the stored entry; a good read sets both.
- `sidebarHomeView.test.ts` (F-102; mocked `vscode`, a fake `WebviewView`): the view's options
  are `enableScripts: true` and `localResourceRoots` exactly `dist/sidebar` and `media` (F-115);
  `sidebar:ready` posts
  exactly one state that `parseSidebarState` accepts; a malformed message logs `sidebar.message`
  once with the zod error as `cause` and runs nothing; `sidebar:connect` with an unknown agent logs
  `sidebar.message` and runs nothing; a valid connect runs that agent's `commandId` and a rejected
  command logs `sidebar.action`; a disposed view gets no post from `setSidebarAgents`, and an older
  view's dispose leaves the newer view current; a rejected post logs `sidebar.post`; no folder
  posts `mcp: null` and an untrusted one no agents; becoming visible again calls `onVisible`
  (F-107).
- `sidebarMessages.test.ts` (Step 1): a valid state parses; an unknown key, a bad status, an
  `installUrl` that is not `https://`, an `installUrl` on a `found` row, or 17 rows each reject the
  whole state, as do a duplicate `agent` row (F-98), a `version`, `agent` or `label` one over its
  cap, a `moreAgents` entry that is empty or not a string, a duplicate, 17 entries, or the field
  missing, or an `installUrl` (200) or `moreAgents` label (64) one over its cap; each cap itself
  parses (F-110); `sidebar:connect` without `agent`, a `sidebar:open` with an extra key and an
  unknown `type` reject.
- `sidebarHtml.test.ts` (Step 2): the CSP string above, exactly; the script and link carry the
  nonce; `<html>` has `data-surface="sidebar"`; `data-logo-src` is the webview URI of
  `media/logo.svg`; the fallback line is inside `#svelte-root`; no inline style, no
  `acquireVsCodeApi` text, no remote resource, and a fresh nonce on each build.
- `theme.test.ts` "sidebar footer links" (F-91, F-100; the sanctioned static scan): `ISSUES_URL` in
  `Sidebar.svelte` is `package.json` `bugs.url` and `CHANGELOG_URL` starts with `homepage/`.
- Manifest test in `sidebarPages.test.ts` (Step 3): `vibeboard.home` is `"type": "webview"`; no
  `viewsWelcome` names it.

Browser (`tests/browser/sidebar.spec.ts`, Step 2), under the strict sidebar CSP with the VS Code
host theme:

- On load the sidebar posts `sidebar:ready` exactly once; the fallback line is gone; before any
  state, no card shows.
- A state with every row kind renders each label, badge text and action from the table; Connect /
  Reconnect / Connect anyway post `sidebar:connect` with that agent; Copy posts
  `sidebar:copy-setup`; Open posts `sidebar:open`. Controls are found by the accessible names
  above.
- Links have the exact `href`s above.
- `mcp: null`, `agents: []`, `copySetup: false`, `moreAgents: []` → no card.
- The more-agents line reads exactly "Also supported when installed: Qwen Code, OpenCode, Grok
  Build CLI" with entries, is absent with `moreAgents: []`, and alone still shows the card.
- An invalid state (unknown key) after a valid one leaves the previous render unchanged.
- No CSP violation is reported (a `securitypolicyviolation` listener).
- At 170 px and 600 px wide: `document.documentElement.scrollWidth <= clientWidth`, and each
  agent row's `scrollWidth <= clientWidth`.
- At 170 x 200 px with the full card: the document scrolls (`scrollHeight > clientHeight`), and
  Tab reaches the last row's action, which is then inside the viewport.
- Keyboard: Tab order is Open, then each card control top to bottom, then the footer links.

Gallery (Step 4), 300 x 640 px, light and dark, contrast sweep: "full card" (registered; Claude
Code current, Codex missing, Gemini CLI stale, Copilot CLI found; more agents Qwen Code, OpenCode,
Grok Build CLI; copy setup), "no folder" (no
card), "loading" (before state).

Live (Bombic, or an agent with a driven editor; `/check guide` carries them), on the
`pnpm compile` build via F5:

- V1 Cursor: the Vibeboard sidebar shows the new view; "Developer: Open Webview Developer Tools"
  shows no CSP violation for it.
- V2 VS Code: the same.
- V3 Switching the colour theme (light, dark, high contrast) restyles the view at once.
- V4 Open Vibeboard opens the panel; Reconnect / Connect opens the terminal with the command typed;
  Copy MCP setup copies; each external link opens the browser.
- V5 Collapse the view or switch to another activity, come back: the card shows the same state.
- V6 Run a Connect, press Enter, close the terminal: the row turns "Set up" without a reload.

## Notes for the AI

- **12f-D1 (Bombic, 2026-12-06):** the Vibeboard view is a webview view; the Pages view stays
  native. 12b's "never a webview" was 12b's choice, not plan D14's; D14 (no canvas, frame preview
  or chat in the sidebar) still holds.
- **12f-D2 (Bombic, 2026-12-06):** the header badge reads "Beta" next to `v<version>`.
- **12f-D3:** a separate bundle in `dist/sidebar/`, not a second input in
  `vite.webview.config.ts`: that config's `codeSplitting: false` allows one input, and a shared
  `outDir` with `emptyOutDir: true` would wipe the other bundle.
- **12f-D4:** links are anchors, not messages or `command:` URIs: the webview's own link handling
  opens `https` links, and `enableCommandUris` would let page script run any command.
- **12f-D5:** the host computes the rows (`sidebarState`); the sidebar only renders what it gets.
  The sidebar never imports `agentConnect.ts` (node imports) and never names an agent itself.
- **12f-D6:** the logo is `media/logo.svg` through `img-src <cspSource>` and a `media` resource
  root, not inlined: its fixed brand colours would break the colour-literal guard in
  `theme.test.ts`.
- **12f-D7:** no ready-gated outbox: every post carries the whole state, and `sidebar:ready`
  re-sends it. Simpler than the panel's outbox because nothing else is queued.
- **12f-D8:** the sidebar's page rules live in `theme.css` behind `html[data-surface='sidebar']`,
  the one global stylesheet (rule 08: nothing else is global, no `:global(` outside `ui/`).
- **12f-D9 (implement, UX pass):** "Copy MCP setup" is a secondary button, not ghost: it is the
  row's only action and a ghost button read as plain text ("Connect anyway" stays ghost: it is the
  fallback next to Install). The MCP-unavailable line ends with a period after its link. The hint's
  command name is one unbreakable span in `--cd-fg`, so "Vibeboard: Open Artboard" never splits.
  Rows: label left, badge right, the action under the badge right-aligned, thin dividers.
- **12f-D10 (implement):** `Link.svelte` draws its own `.link:focus-visible` ring
  (`--cd-focus-ring`, `--cd-focus-offset`) and drops the outline on a mouse focus: the webview
  host's default `a:focus` style (a thin ring on any focus) outranks the global `:focus-visible`
  rule. A rejected `sidebar:state` post (`webview.postMessage`) is logged
  `ports.log('sidebar.post', error)`; the next post or `sidebar:ready` repairs the view (12f-D7).
- **12f-D11 (Bombic, 2026-12-06, from user feedback):** Gemini CLI, Copilot CLI, Qwen Code,
  OpenCode and Grok Build CLI get a row only when their CLI is on PATH or an entry exists (12e-D2),
  so a user without them never learned they are supported. The card now names them in one muted
  line under the agent rows, before "Other agents": "Also supported when installed: <labels>".
  The host computes the list (`moreAgents`, labels from `AGENT_SPECS`), so the sidebar still never
  names an agent itself (12f-D5). Agents with an install page (Claude Code, Codex) are never named:
  a missing CLI is their Install row (F-105). Implement: the line is its own divided row, note
  style (the MCP row's note), text only; each name and its comma wrap as one unit, so at 170 px no
  name splits and no comma starts a line. Wording kept as approved.
- **12f-D12 (review fix F-97, recorded by F-101):** the sidebar body is `background: transparent`
  (`theme.css` "Sidebar page"), not `--cd-bg-chrome`: VS Code paints the view's container (Side
  Bar, Panel or secondary side bar) behind the webview, so the view always matches where the user
  moved it. The browser and gallery harness (`tests/browser/harness.ts` `sidebarPage`) paints
  `html { background: var(--vscode-sideBar-background) }` behind the page to stand in for that
  container, so screenshots and the contrast sweep measure the real surface.
- Reuse, never twin: `createCspNonce`, `mcpStatusValue`, `EntryStatus`, `CliStatus`,
  `AGENT_SPECS` labels and command ids, `ports.log` / `ports.isTrusted` / `ports.workspaceRoot`,
  `Button` / `Badge` / `Icon` / `Link`. A new look is a new prop on the primitive.
- `theme.test.ts` scans all of `src/webview/`, so the sidebar files are under the same token,
  colour and `style=` guards. If a reused primitive sets inline style through a `style:` directive
  and the strict CSP reports it, fix the primitive's approach, not the CSP.
- If V4 shows an `https` link does not open in Cursor's webview view, stop and ask: the fallback
  (a `sidebar:open-link` message with an allowlist) is a contract change.

## Open questions

None. 12f-D1 and 12f-D2 were answered in chat on 2026-12-06.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":39778,"specSha256":"3ddb124918f3b34fdfb91793997d6c4f02caefa990ab302ccd336f03c060c418","branch":"refs/heads/feature/sidebar-design","head":"081f725c22e8129a98b2a61268e08a7b3e145e85","baseRef":"refs/heads/main","baseCommit":"7a5a207f382ed8cc23195d991245bb28c45caaed","sourceTree":"870d56df503cd2a953dc254679415fd109b4285f","landing":"local-merge","absentOptional":[]} -->

## Findings

### 12f/F-85 [P1] closed - Copilot CLI ships with roots `unknown` although the spec requires V4 before `/complete`

**File:** src/host/agentConnect.ts:216
**Found:** 2026-12-06 by independent review (scope: current; lens: quality; fresh subagent, claude-opus-5-5)
**Why it matters:** The verified spec (Step 1 classification, `current-feature.md` lines 170-171, and V4, lines 539-542) keeps an `unknown`-roots agent only on condition: "V4 must show the project folder before `/complete`, or the agent is dropped then." Copilot CLI is the one `unknown` agent (Data / contracts table). `current-feature-overview.md` ("Your actions") states the live V-rows were not run and Copilot's V4 is still pending, yet `/complete` logging already ran (build-plan 12e checked) with the Copilot record, its `package.json` command and welcome lines and its README block all shipped. No other code or test proves Copilot's server start folder: its L3 is skipped (`listCommand: undefined`). If Copilot starts the server outside the project, the server's working-folder rung writes `.vibeboard/` into that folder or answers `NO_WORKSPACE`, while the sidebar says "set up for Vibeboard."
**Suggested fix:** Before `/complete` lands, run V4 with Bombic's logged-in Copilot CLI (start in a project folder: `list_artboards` works and `.vibeboard/` appears there; started in home: `NO_WORKSPACE`) and record the result in the spec, or drop Copilot per Step 5's drop recipe (record, `package.json` command and welcome lines, README block, U7/U8 expectations, CHANGELOG/README agent lists). A spec change that removes the gate needs Bombic's explicit call recorded in the spec.
**Resolution:** Re-examined 2026-12-06 by independent review of f57b856 (fresh subagent, claude-opus-5-5): still open. The verified spec (SHA-256 61f0310b...) still keeps an `unknown`-roots agent only if V4 shows the project folder before `/complete` (Step 1 classification, V4); Copilot is still the one `unknown` agent, `AGENT_SPECS.copilot` (src/host/agentConnect.ts:216-233, `listCommand: undefined`, so live L3 skips it), its `package.json` command and three welcome lines and its README block still ship, and `current-feature-overview.md` still lists Copilot's V4 as not run. No spec change records Bombic waiving the gate. Needs Bombic's logged-in Copilot CLI (V4) or the drop recipe. Re-examined 2026-12-06 by independent review of bb4045a (12f; fresh subagent, claude-opus-5-5): still open in this live ledger. 12f keeps Copilot in `AGENT_SPECS` (src/host/agentConnect.ts:212-221, `listCommand: undefined`) and gives it a sidebar card row when its CLI is found or an entry exists. The 12e archive (blueprint/history/features/12e-more-agents.md:840-843, "Open checks") records Bombic's 2026-12-06 choice to ship Copilot and run V4 later, but this entry was never moved to `accepted`; a reviewer cannot do that. Bombic either marks it `accepted` with that recorded reason or runs V4; until then it is the one P1 blocking the 12f receipt and `/complete`. V4 run 2026-12-06 (agent, no login and no credential): pass, Copilot CLI classified **cwd**. Setup: `npm i --prefix $S/cli @github/copilot@1.0.121` (`@latest` resolved to 1.0.121 too), `HOME=$S/home`, `COPILOT_HOME=$S/home/.copilot`, `GH_TOKEN`/`GITHUB_TOKEN`/`COPILOT_GITHUB_TOKEN` unset; sessions ran in Copilot's offline BYOK mode (`COPILOT_OFFLINE=true`, `COPILOT_PROVIDER_BASE_URL` = a local fake OpenAI-compatible endpoint that answers with one tool call), so no GitHub sign-in was needed. Registered as the sidebar types it: `copilot mcp remove vibeboard; copilot mcp add vibeboard node $S/home/.vibeboard/server/dist/mcp.cjs` (the current `dist/mcp.js` copied to the stable path). Probe server first (logs cwd and `initialize`): Copilot sends `server/discover`, then `initialize` with `capabilities: { sampling, elicitation }` and `clientInfo copilot-cli 1.0.121`, no `roots`, so no `roots/list`; started from `$S/proj` the server's `process.cwd()` was `$S/proj`, from `$S/home` it was `$S/home`. Real server: `cd $S/proj2 && copilot -p "Call list_artboards" --allow-all-tools` returned `{"activeArtboardId":"","artboards":[],"frames":[],"page":null}`, and the server's stderr (Copilot log, `--log-level all`) reads `workspace roots from working folder (client has no roots capability): ["$S/proj2"]`; `copilot -p "Call set_artboard"` there wrote `$S/proj2/.vibeboard/pages/page-1/artboards/v4-probe.html` (same with 1.0.121 from `@latest` in `$S/proj3`). Started in `$S/home`: both tools answer `NO_WORKSPACE` ("Start your agent in your project folder, ...") and `$S/home/.vibeboard/` holds only `server/`. Not covered: interactive `copilot` (only `-p` sessions) and GitHub-model mode (MCP spawning is the same client runtime). `AGENT_SPECS.copilot` comment now records the cwd classification; the README Copilot block says the server uses the folder it was started in, as for Codex and Grok. Probe logs kept in the session scratchpad (`copilot-v4/logs/`). Closed 2026-12-06 by independent review of 32fc697 (fresh subagent, claude-opus-5-5): the logs in the scratchpad `copilot-v4/logs/` prove the V4 condition. `probe-proj.log` / `probe-home.log`: copilot-cli 1.0.121 sends `initialize` with `capabilities: { sampling, elicitation }` and no `roots`, and the probe server's `cwd` is the launch folder (`proj`, then `home`). `real-proj.out` / `fakellm-real-proj.log`: `list_artboards` started in `proj2` answers the empty project; `fakellm-real-proj-set.log`: `set_artboard` succeeds, and `proj2/.vibeboard/pages/page-1/artboards/v4-probe.html` (and the `proj3` copy from the `@latest` install) exist on disk; Copilot's own log (`home/.copilot/logs/process-*.log`) carries the server stderr `workspace roots from working folder (client has no roots capability): [".../proj2"]`. `real-home.out` / `real-home-set.out`: both tools started in `home` answer `NO_WORKSPACE` with the authored message (`NO_FALLBACK_FOLDER_MESSAGE`, src/mcp/resolveWorkspaceRoot.ts:30), and `home/.vibeboard/` holds no `pages/` or `project.json` (it is now empty: the `server/` copy was removed after the run, so "holds only `server/`" above describes the run, not today). The repair adds no defect: only a comment in `AGENT_SPECS.copilot` (src/host/agentConnect.ts:220-221), the README Copilot line (README.md:251, matches the observed cwd behaviour) and the 12e archive's "Open checks" (no code path changed). Limits stay as stated: `-p` sessions in offline BYOK mode only.

### 12f/F-86 [P3] closed - TOML string scan is quadratic on an unterminated string, now also for Grok

**File:** src/host/agentEntries.ts:268
**Found:** 2026-12-06 by independent review (scope: current; lens: performance; fresh subagent, claude-opus-5-5)
**Why it matters:** `TOML_STRING = /"((?:[^"\\]|\\.)*)"|'([^']*)'/g` needs a closing quote, so on a line inside the `vibeboard` block with an unterminated basic string the engine rescans to the line end from every later `"`: a scratch run of `tomlEntryFromText` on `args = ["` + `\"` x N took 25 ms (N=5,000), 376 ms (N=20,000) and 1,582 ms (N=40,000), synchronously on the extension host thread at each refresh whose config stamp changed. This is the same class F-82/F-84 fixed in `stripJsonComments`; the reader moved unchanged from 12d (Codex) and 12e routes Grok's `~/.grok/config.toml` through it too. The input is the user's own file, so this is a hang risk on a broken config, not an attack.
**Suggested fix:** Make the closing quote optional as `JSONC_COMMENT` does (`/"((?:[^"\\]|\\.)*)("?)|'([^']*)'/g`) and ignore a match whose closing group is empty, so an unterminated string consumes to the end in one pass; add the F-84-style linear-time case to the Grok/Codex tests.
**Resolution:** `TOML_STRING` is now `/"((?:[^"\\]|\\.)*)("?)|'([^']*)'/g`; `tomlStrings` drops a basic string whose closing group is empty (src/host/agentEntries.ts:268-278). New test "TOML: an unterminated string is dropped, in linear time (F-86)": 160,000 escaped quotes read stale under a loose 5 s bound, an unclosed string after the stable path still reads current, an unclosed stable path reads stale. Mutation probe: the old regex fails it (the run took 49 s). Closed 2026-12-06 by independent review of f57b856 (fresh subagent, claude-opus-5-5): re-examined `TOML_STRING` and `tomlStrings` at src/host/agentEntries.ts:268-278. The two alternatives start on different quote characters and the basic-string body has disjoint branches, and with `"?` optional a basic string always matches from its first quote, so no start is rescanned. Scratch timings of `tomlEntryFromText` on 200,000-unit lines: unterminated literal plus quotes 65 ms, alternating `'"` 89 ms, backslash runs under 1 ms, 200,000 block lines 182 ms; the old regex took 1.6 s at 40,000 and 6.4 s at 80,000 escaped quotes (quadratic), the new 0 ms, so the 160,000 test catches a regression. Behavior: a closed `""` and a closed `\"` still read, an unterminated string is dropped, literal strings unchanged; an unterminated string can only occur on a line that is already invalid TOML. No new defect introduced.

### 12f/F-87 [P3] closed - `stripJsonComments` has no property test for its byte-for-byte string invariant

**File:** src/host/agentEntries.test.ts:253
**Found:** 2026-12-06 by independent review (scope: current; lens: tests; fresh subagent, claude-opus-5-5)
**Why it matters:** Rule 09 asks for `fast-check` properties on parsing invariants, and `fast-check` is already a dev dependency. The stripper's contract ("strings stay byte for byte"; only comments and trailing commas go) is covered by hand-picked cases only, and the two linear-time tests assert wall-clock `< 1000 ms` (`performance.now()`), which can flake on a loaded CI runner (compare F-66). A scratch property (`fc.jsonValue()` serialized compact and indented, and with `/* ... */` after every comma plus a trailing `// ...`, 20,000 runs each) passes today, so this is a missing guard, not a bug.
**Suggested fix:** Add one `fc.property(fc.jsonValue(), ...)` round-trip (`JSON.parse(stripJsonComments(JSON.stringify(v, null, 2)))` deep-equals `v`, also with injected comments) to `agentEntries.test.ts`; keep the linear-time inputs but size them so a quadratic regression takes tens of seconds, with a looser bound, rather than a tight 1 s budget.
**Resolution:** New `fc.jsonValue()` property in src/host/agentEntries.test.ts: `JSON.stringify(v, null, 2)` round-trips through `stripJsonComments`, also with a `/* c */` after every line-ending comma and `//` head and tail comments. The F-82 and F-84 timing tests now use 160,000 repeats and a loose 5 s bound (linear runs in milliseconds; the old F-84 regexes fail it, probed together with F-86). Not closed 2026-12-06 by independent review of f57b856 (fresh subagent, claude-opus-5-5): the timing resize is fine, but the new property asserts the parse equals the generated `value`, and `fc.jsonValue()` generates `-0` (its `double()` has no `noNegativeZero`), which `JSON.stringify` writes as `0`; `node:assert/strict` `deepEqual` tells `0` from `-0`, so the test fails on any `-0` (Vitest counterexample `[[[-0]]]`). The repair introduced a new defect, recorded as F-88; close F-87 together with F-88. Closed 2026-12-06 by fresh re-review of 931fc4d (fresh subagent, claude-opus-5-5): the property (src/host/agentEntries.test.ts:294-305) now checks the invariant the stripper promises, that stripping never changes the parse, against `JSON.parse(text)`; the F-88 defect is gone (see F-88). `,\n` only occurs between elements in `JSON.stringify(v, null, 2)` output (a newline inside a string is written `\n`), so the injected `/* c */` never sits inside a string or before a closing bracket. Mutation probes in scratch (a verbatim copy of the stripper, 200 random seeds x 100 runs): dropping the escape branch from `JSONC_COMMENT`'s string alternative is caught 200/200, from `JSONC_TRAILING_COMMA`'s 22/200, dropping the string alternative 72/200, so the property adds a real guard on top of the hand-picked cases. Timing tests: the F-82, F-84 and F-86 cases run in 0-2 ms against the 5 s bound; the pre-F-84 regexes (833d19e) took 2.9 s (string) and 0.8 s (block) at 40,000 repeats, quadratic, so about 47 s and 13 s at 160,000, and the old TOML regex measured 6.4 s at 80,000 (F-86), so each regression still fails the bound with margin. No new defect.

### 12f/F-88 [P1] closed - The F-87 property test fails on `-0`, so `pnpm verify` goes red about one run in five

**File:** src/host/agentEntries.test.ts:294
**Found:** 2026-12-06 by independent review (scope: current; lens: tests; fresh subagent, claude-opus-5-5)
**Why it matters:** `stripJsonComments: any JSON value survives ... (F-87)` checks `deepEqual(JSON.parse(stripJsonComments(text)), value)` for `value` from `fc.jsonValue()`. fast-check 4.11's `jsonValue` builds numbers with `double({ noDefaultInfinity: true, noNaN: true })`, which includes `-0`, and `JSON.stringify(-0)` is `"0"`. `node:assert/strict` `deepEqual` is `deepStrictEqual`, which tells `0` from `-0`, so the property fails whenever a `-0` is drawn, with the stripper working correctly. Measured: `pnpm exec vp test src/host/agentEntries.test.ts` failed 2 of 15 runs (counterexample `[[[-0]]]`); a scratch `fc.check` of the exact property at the default 100 runs failed for 83 of 400 random seeds (about 21 %). Vitest draws a fresh seed each run, so `pnpm verify` (the AGENTS.md "never skip it" gate, `/complete`'s final gate and CI `verify.yml` on every pull request and push to `main`) fails at random. The `pnpm verify` run in this review passed only by chance.
**Suggested fix:** Compare with the plain parse of the same text instead of the generated value: `const expected = JSON.parse(text);` then `deepEqual(JSON.parse(stripJsonComments(text)), expected)` and the same for `commented` (scratch: 0 of 20 seeds x 2,000 runs fail; the invariant "stripping does not change the parse" is what the stripper promises). Equivalent: `fc.jsonValue().map((v) => JSON.parse(JSON.stringify(v)))`. No current requirement is lost.
**Resolution:** The property now compares both stripped parses with `JSON.parse(text)` (src/host/agentEntries.test.ts:299-302, comment names `-0`); its name no longer claims trailing commas it does not inject. `pnpm exec vp test src/host/agentEntries.test.ts` passed 30 of 30 runs. Closed 2026-12-06 by fresh re-review of 931fc4d (fresh subagent, claude-opus-5-5): both sides of each `deepEqual` now come from `JSON.parse`, so `-0` (written `0`), `__proto__` keys (fast-check 4.11 draws them; `JSON.parse` defines them as own data properties on both sides), null-prototype objects and lone surrogates (escaped as `\uXXXX` by `JSON.stringify`) all compare equal. Evidence: `pnpm exec vp test src/host/agentEntries.test.ts` passed 25 of 25 runs (20 tests each; the property takes about 5 ms); a scratch `fc.check` of the exact property failed 0 of 5,000 random seeds x 100 runs, 0 of 20 seeds x 20,000 runs, and 0 of 500 seeds x 100 runs each with `jsonValue` `size: 'large'`, `stringUnit: 'binary'` (lone surrogates) and `maxDepth: 6, stringUnit: 'grapheme'`, while the pre-repair comparison against `value` failed 872 of the same-sized 5,000-seed batch (17 %). `pnpm verify` passed (1086 passed, 36 skipped). No new defect.

### 12f/F-89 [P3] closed - Uncommitted `/complete` artifacts describe an older checkpoint as finished

**File:** blueprint/context/current-feature-overview.md:141
**Found:** 2026-12-06 by independent review (scope: current; lens: quality; fresh subagent, claude-opus-5-5)
**Why it matters:** The working tree holds `/complete` output written for a64e3f6, not for HEAD f57b856: the overview's "Done means" says `pnpm verify` green with 1084 tests and "independent review passed (... F-82..F-84 closed)", while HEAD has 1086 tests and the next independent review requested changes (F-85, now F-88); the untracked archive `blueprint/history/features/12e-more-agents.md` carries a completion marker with `"head":"a64e3f6..."` and an "Independent review ... Status: passed" receipt for a64e3f6 and none of F-85..F-89; `blueprint/build-plan.md` already checks 12e although F-85 (P1) blocks `/complete` and the item's "confirm ... Grok Build desktop" (V6) is still listed as not run in the overview's "Your actions". Landing these edits as they stand would archive a passed review for a superseded commit. The rest of the edits match the code: system-map, `diagram.json` (`node scripts/check-architecture.mjs` passes), project-overview and the Grok naming all name the seven agents, their config files, `readEntry` and the `agent-connect` workflow correctly.
**Suggested fix:** Do not land the current archive. After F-85 and F-88 are resolved, re-run `/complete` from the final HEAD so the archive, its completion marker and receipt, the overview's counts and review line, and the build-plan check-off are regenerated for that commit.
**Resolution:** Sequenced, not accepted: the archive, its receipt, the overview counts and the build-plan check-off can only be regenerated once F-85 is decided. Left uncommitted on the branch; `/complete` re-runs its logging from the final HEAD then. Fixed 2026-12-06 in 12f: 12e landed as 7a5a207 with this archive and receipt (a64e3f6), and F-85 and F-88 are now closed. blueprint/history/features/12e-more-agents.md Open checks gains a "Review coverage (F-89)" line: its review covers a64e3f6, not 7a5a207, and F-85..F-89 archive with 12f. The 12e build-plan check-off stands, since its only blocker (F-85) is closed. The archive's spec and receipt bytes stay as landed (history is not rewritten). Not closed 2026-12-06 by independent review of cc3dfdc (fresh subagent, claude-opus-5-5): the approach is adequate (12e is on main as 7a5a207; rewriting the landed spec, completion marker or receipt would rewrite history, and a dated note in the archive's Open checks is the honest record; the completion marker `head` and the Independent review `Target commit` are both a64e3f6, which `git branch -a --contains` finds on no branch, and 7a5a207 is the squash on main; the 12e build-plan check-off stands with F-85 closed by 32fc697), and the note's first sentence is true. But the repair introduced a new defect: its second sentence says 12f resolved and closed F-85..F-89, while F-86, F-87 and F-88 were already `closed` in the ledger 7a5a207 landed (`git show 7a5a207:blueprint/context/findings.md`; F-87 and F-88 closed by the re-review of 931fc4d on the 12e branch). Recorded as F-122; close F-89 together with F-122. Reopened 2026-12-06 by independent review of a0bc604 (fresh subagent, claude-opus-5-5): F-122 is repaired and closed, and the note's first sentence and its new closure sentence are true, but its "The commits after a64e3f6 drew F-85..F-89" is not: F-85, F-86 and F-87 were raised against a64e3f6 itself, so the repair still carries a defect. Recorded as F-123; close F-89 together with F-123. Closed 2026-12-06 by independent review of 081f725 (fresh subagent, claude-opus-5-5): F-123 is repaired and closed, and every clause of the "Review coverage (F-89)" note (blueprint/history/features/12e-more-agents.md:848-852) now checks out against Git and the ledgers (evidence under F-123). The F-89 defect itself, a passed a64e3f6 receipt archived for the landed 7a5a207 without saying so, is now stated in the archive; the 12e build-plan check-off stands with F-85 closed. No new defect.

### 12f/F-90 [P2] closed - No browser test asserts the header Beta badge, the Command Palette hint or the logo

**File:** tests/browser/sidebar.spec.ts
**Found:** 2026-12-06 by /audit (scope: current; lens: all; found by: literalist)
**Why it matters:** The spec's header contract (`Badge` accent "Beta", the hint "Also in the Command Palette: Vibeboard: Open Artboard", the `alt=""` logo from `data-logo-src`) is rendered by `Sidebar.svelte:42-55`, but `grep` finds neither "Beta" nor "Command Palette" in the spec file: deleting any of them passes every test.
**Suggested fix:** In the row-kinds test assert the Beta badge text, the hint text (command name included), and that the logo `img` has `alt=""` and loads (`naturalWidth > 0`).
**Resolution:** Row-kinds test (tests/browser/sidebar.spec.ts:48-58) now asserts the header text `Vibeboard v0.5.0 Beta` via the `banner` role, the logo `img` has `alt=""` and loads (`complete && naturalWidth > 0`, polled), and the hint's full text `Also in the Command Palette: Vibeboard: Open Artboard`; the first test (:35) asserts `Vibeboard Beta` before any state. `pnpm exec playwright test -c tests/browser tests/browser/sidebar.spec.ts`: 9 passed. Mutation probes (rebuilt each time, restored): removing the Beta badge fails both header asserts (:35, :49); a shortened command name fails :56; `alt="Vibeboard logo"` fails :52; a broken logo src fails :54. Closed 2026-12-06 by fresh re-review (fresh subagent, claude-opus-5-5, high): repaired code re-read, the original defect is gone and no new defect; Vitest 57 passed on the touched files.

### 12f/F-91 [P3] closed - Footer URLs are no longer pinned to package.json `bugs.url` / `homepage`

**File:** src/webview/sidebar/Sidebar.svelte:13-14
**Found:** 2026-12-06 by /audit (scope: current; lens: tests; found by: literalist)
**Why it matters:** The deleted `sidebarPages.test.ts` case tied the welcome footer links to `bugs.url` and `homepage`. The URLs now live as constants in `Sidebar.svelte`; the browser test pins literal hrefs, so a repo move updated in `package.json` would leave the sidebar pointing at the old place.
**Suggested fix:** One Vitest case that reads `Sidebar.svelte` text and checks it contains `package.json`'s `bugs.url` and the changelog under `homepage`.
**Resolution:** New Vitest case "the sidebar footer links follow package.json bugs.url and homepage" (src/host/sidebarPages.test.ts:247-253; `Manifest` gains `homepage` and `bugs.url`, :201-202) reads `Sidebar.svelte` as text and asserts `ISSUES_URL` equals `bugs.url` and `CHANGELOG_URL` starts with `homepage` + `/`. Sidebar.svelte unchanged. `pnpm exec vp test src/host/sidebarPages.test.ts`: 19 passed. Probe: the same regex over a copy of Sidebar.svelte with the repo owner changed fails both checks. Closed 2026-12-06 by fresh re-review (fresh subagent, claude-opus-5-5, high): repaired code re-read, the original defect is gone and no new defect; Vitest 57 passed on the touched files.

### 12f/F-92 [P3] closed - Weak spots in the listed sidebar browser cases

**File:** tests/browser/sidebar.spec.ts
**Found:** 2026-12-06 by /audit (scope: current; lens: tests; found by: literalist)
**Why it matters:** "posts sidebar:ready exactly once" counts right after load, so a late duplicate passes; row labels for Codex, Gemini CLI and Copilot CLI, the Codex Install / Connect anyway row text and the D9 trailing period after "add it to your agent by hand" are not asserted.
**Suggested fix:** Count `sidebar:ready` again after a state round-trip; assert each row's text with `toHaveText`; assert the unavailable line's full text.
**Resolution:** The first test (tests/browser/sidebar.spec.ts:36-41, helper `readyCount` :17) counts `sidebar:ready` after load and again after two `sidebar:state` round-trips (registered, then unavailable). Every row is asserted whole with `toHaveText` (:60-69: MCP note with Quick start, Claude Code, Codex `CLI not found Install Connect anyway`, Gemini CLI `Out of date Reconnect`, Copilot CLI `Not connected Connect`, Other agents); the unavailable row's full text, trailing period included, at :102-104. Mutation probes: posting `sidebar:ready` on every state fails :41; dropping the D9 period fails :102; the Copilot button text changed fails :68; rendering `row.agent` instead of `row.label` fails the row asserts. 9 of 9 sidebar cases pass. Closed 2026-12-06 by fresh re-review (fresh subagent, claude-opus-5-5, high): repaired code re-read, the original defect is gone and no new defect; Vitest 57 passed on the touched files.

### 12f/F-93 [P3] closed - The sidebar spec re-declares locators instead of importing them from the harness

**File:** tests/browser/sidebar.spec.ts:13-19
**Found:** 2026-12-06 by /audit (scope: current; lens: quality; found by: literalist)
**Why it matters:** Rule 09: shared locators and helpers live in `harness.ts`; a spec imports them. The gallery drives the same sidebar and would need the same locators.
**Suggested fix:** Move `card`, `button`, `link` into `harness.ts` next to `openSidebarHarness` and import them.
**Resolution:** `sidebarCard`, `sidebarButton`, `sidebarLink` now live in tests/browser/harness.ts:571-578 next to `openSidebarHarness`; the spec imports them (tests/browser/sidebar.spec.ts:3-13) and declares no locator of its own (`grep -n "const card\|const button\|const link" tests/browser/sidebar.spec.ts` finds nothing). `pnpm exec vp check`: pass; sidebar spec 9 passed. Closed 2026-12-06 by fresh re-review (fresh subagent, claude-opus-5-5, high): repaired code re-read, the original defect is gone and no new defect; Vitest 57 passed on the touched files.

### 12f/F-94 [P3] closed - Spec and system map miss two shipped choices: Link's own focus ring and the `sidebar.post` log scope

**File:** src/webview/ui/Link.svelte:30-40; src/host/sidebarHomeView.ts:44
**Found:** 2026-12-06 by /audit (scope: current; lens: quality; found by: literalist)
**Why it matters:** Code is the source of truth and the spec must record deliberate divergences (rule 00). The spec says Link uses "the global focus ring", the code adds `.link:focus-visible` because the host's `a:focus` outranks it; the spec and the system-map Sidebar paragraph name only `sidebar.message` and `sidebar.action`, the code also logs `sidebar.post`.
**Suggested fix:** Add both to spec Note 12f-D9 (or a D10) and the `sidebar.post` scope to the system-map Sidebar paragraph.
**Resolution:** Spec: new Note 12f-D10 (blueprint/context/current-feature.md:490-494) records Link's own `.link:focus-visible` ring (the host's `a:focus` outranks the global `:focus-visible`) and the `sidebar.post` log on a rejected `sidebar:state` post; the Link bullet (:143) now says "its own focus ring (12f-D10)" instead of "the global focus ring". System map: the Sidebar paragraph names `sidebar.post` (blueprint/context/system-map.md:138-139). The architecture gate then asked for a review of `#runtime-map`: it was green with that sentence removed, and `docs/architecture/diagram.json` names no `sidebar.*` log scope, so the diagram still matches; no render, `pnpm architecture:reviewed` recorded it. `node scripts/check-architecture.mjs`: exit 0. Closed 2026-12-06 by fresh re-review (fresh subagent, claude-opus-5-5, high): repaired code re-read, the original defect is gone and no new defect; Vitest 57 passed on the touched files.

### 12f/F-95 [P3] closed - Plan lines still say native vs webview is undecided

**File:** blueprint/context/project-overview.md:36; blueprint/build-plan.md:33
**Found:** 2026-12-06 by /audit (scope: current; lens: quality; found by: literalist)
**Why it matters:** Both still read "native views or a webview view decided at spec"; 12f-D1 decided it (webview view). An agent reading the plan gets a false open question.
**Suggested fix:** Reword both to "a webview view (12f-D1); the Pages tree stays native". The build-plan checkbox stays for `/complete`.
**Resolution:** Both lines now read "a webview view (12f-D1, with its own CSP and messages); the Pages tree stays native" (blueprint/context/project-overview.md:36, blueprint/build-plan.md:33); the build-plan checkbox stays unchecked for `/complete`. Check: `grep -n "decided at spec\|decide native views" blueprint/context/project-overview.md blueprint/build-plan.md` finds nothing. Closed 2026-12-06 by fresh re-review (fresh subagent, claude-opus-5-5, high): repaired code re-read, the original defect is gone and no new defect; Vitest 57 passed on the touched files.

### 12f/F-96 [P3] closed - Sidebar state length bounds are untested

**File:** src/webview/sidebar/sidebarMessages.test.ts
**Found:** 2026-12-06 by /audit (scope: current; lens: tests; found by: literalist)
**Why it matters:** The `version` (1-32), `agent` (1-32) and `label` (1-64) caps are guards on an untrusted-ish boundary with no case that fails when one is removed.
**Suggested fix:** Add a 33-char version, a 33-char agent and a 65-char label to the rejected list.
**Resolution:** src/webview/sidebar/sidebarMessages.test.ts:50-52 rejects a 33-char `version`, a 33-char `agent` and a 65-char `label`; :57-63 accepts each at its cap (32, 32, 64) plus 16 rows. `pnpm exec vp test src/webview/sidebar/sidebarMessages.test.ts src/webview/ui/theme.test.ts`: 38 passed. Mutation probes: raising each cap by one in sidebarMessages.ts fails the matching rejected case. Closed 2026-12-06 by fresh re-review (fresh subagent, claude-opus-5-5, high): repaired code re-read, the original defect is gone and no new defect; Vitest 57 passed on the touched files.

### 12f/F-97 [P3] closed - The sidebar paints the Side Bar colour even when the view is moved to another container

**File:** src/webview/ui/theme.css:322-324
**Found:** 2026-12-06 by /audit (scope: current; lens: quality; found by: breaker)
**Why it matters:** `html[data-surface='sidebar'] body { background: var(--cd-bg-chrome) }` and `--cd-bg-chrome` is `--vscode-sideBar-background`. A user can drag the view into the bottom Panel or the secondary side bar; there it shows a Side Bar-coloured block in any theme where `panel.background` differs. Webview views are transparent and take their container's colour.
**Suggested fix:** `background: transparent` in that rule (it still overrides the panel's card body background); give the browser and gallery harness the sidebar container colour on the page behind it so the contrast sweep still measures against it.
**Resolution:** src/webview/ui/theme.css:316-326: the sidebar body is `background: transparent` (comment says why), so the view takes its container's colour; it still overrides the panel's `--cd-bg-card` body, and the panel's `<html>` has no `data-surface`, so the panel chrome is untouched. The sidebar harness page (tests/browser/harness.ts:497-507) paints `html { background: var(--vscode-sideBar-background) }` with the harness nonce, standing in for the Side Bar VS Code paints behind the view; the gallery uses the same page, so its shots and the contrast sweep measure against the real surface (computed: body `rgba(0, 0, 0, 0)`, html `rgb(248, 248, 248)` in light). Before/after 300 px shots of the full card are byte-identical in dark and light. `pnpm test:browser`: 249 passed (gallery and showcase skipped as usual); `pnpm gallery`: 226 passed, no sidebar sweep failure (the only failing pairs are the three accepted 2.87:1 Dark Modern inset focus rings in the panel, unchanged). Closed 2026-12-06 by fresh re-review (fresh subagent, claude-opus-5-5, high): repaired code re-read, the original defect is gone and no new defect; Vitest 57 passed on the touched files.

### 12f/F-98 [P3] closed - Duplicate agent keys in `sidebar:state` are not rejected

**File:** src/webview/sidebar/sidebarMessages.ts:29; src/webview/sidebar/AgentCard.svelte:60
**Found:** 2026-12-06 by /audit (scope: current; lens: quality; found by: breaker)
**Why it matters:** The card renders `{#each agents as row (row.agent)}`; a duplicate key throws Svelte's `each_key_duplicate` and breaks the card instead of the strict schema refusing the state. No producer does it today (rows come from `CONNECT_AGENTS`), but the schema is the contract that should make it impossible.
**Suggested fix:** A `z.refine` on the `agents` array for unique `agent` values, plus one rejected case in `sidebarMessages.test.ts`.
**Resolution:** src/webview/sidebar/sidebarMessages.ts:29-36: the `agents` array gains `z.refine` (unique `agent` values, message "Each agent may appear only once."), so a duplicate rejects the whole state and the sidebar keeps its last one. Rejected case at src/webview/sidebar/sidebarMessages.test.ts:49 (two `claude` rows). Mutation probe: making the refine always true fails that case. 38 of 38 unit tests pass. Closed 2026-12-06 by fresh re-review (fresh subagent, claude-opus-5-5, high): repaired code re-read, the original defect is gone and no new defect; Vitest 57 passed on the touched files.

### 12f/F-99 [P3] invalid - The sidebar view may stay blank until `activate()` finishes

**File:** src/extension.ts:91-92
**Found:** 2026-12-06 by /audit (scope: current; lens: quality; found by: breaker)
**Why it matters:** The old static `viewsWelcome` "Open Vibeboard" showed before activation. A webview view resolves after `activateByEvent('onView:vibeboard.home')`, which waits for `activate()`'s promise, and `activate` awaits `syncHostRuntime` (legacy-folder migration and MCP registration). On a slow disk or a long first migration the view shows only a progress bar. Not reproduced in a live editor.
**Suggested fix:** Confirm at F5 with an artificial delay in the migration; if it reproduces, stop awaiting `syncHostRuntime` in `activate` (run it with a `.catch`), keeping its ordering guarantees.
**Resolution:** Premise false on the harm, code unchanged. The mechanism is real (confidence high, from VS Code source knowledge, not re-read here): `WebviewViewPane` awaits `extensionService.activateByEvent('onView:<id>')` inside its progress bar before `webviewViewService.resolve`, and the ext host's activator waits on the in-flight activation and on `activate()`'s promise. But the await is not long: `syncHostRuntime` awaits only `migrateLegacyDesignFolders`, which per folder is one `lstat`, plus a second `lstat` and one same-volume `rename` only when `.cursor-design/` exists (src/disk/layoutFs.ts:371-384, no walk or copy); `registerVibeboardMcp` is synchronous and every other step is `void`. So there is no "long first migration"; the delay is a few syscalls, the normal webview-view load. The await also carries an ordering guarantee: every command (Open Artboard, the sidebar's `sidebar:open`) is registered after it, so Open Artboard, which creates a fresh `.vibeboard/` (`createIfFresh`), cannot run before the rename. Fire-and-forget would let it create `.vibeboard/` first, and the migration would then return `both` and ignore the user's old designs. Keeping that guarantee would need every command gated on the sync promise, which is more code for a millisecond gain. If a slow network mount is ever reported, F5 check: wrap `migrateLegacyDesignDir` in a 3 s delay, reload with the Vibeboard container open, and see whether the home view shows its progress bar for 3 s. Confirmed invalid 2026-12-06 by fresh re-review (claude-opus-5-5, high): the wait is real but bounded to one or two lstat calls and a same-folder rename per folder; the await keeps Open Artboard from creating `.vibeboard/` before the legacy migration.

### 12f/F-100 [P3] closed - The footer-URL case text-scans a .svelte file from a host unit test

**File:** src/host/sidebarPages.test.ts:247-253
**Found:** 2026-12-06 by fresh re-review (scope: current; lens: tests; claude-opus-5-5)
**Why it matters:** Rule 09 names `src/webview/ui/theme.test.ts` as the one sanctioned static scan of chrome files. A later agent following the rule would delete this case as a stray Svelte unit test and bring F-91 back.
**Suggested fix:** Move the case into `src/webview/ui/theme.test.ts`, reading `package.json` there.
**Resolution:** Moved the case into `src/webview/ui/theme.test.ts` ("sidebar footer links", the sanctioned static scan) and removed it plus the `homepage` / `bugs` manifest fields from `src/host/sidebarPages.test.ts`. Probe: changing `ISSUES_URL` in Sidebar.svelte fails it; restored, 36 passed. Closed 2026-12-06 by fresh re-review (claude-opus-5-5, high): case at theme.test.ts:627-641 fails on a URL drift or a renamed constant; nothing left in sidebarPages.test.ts; 54 tests and lint pass.

### 12f/F-101 [P3] closed - The spec still prescribes the Side Bar fill and omits the unique-agents rule the code ships

**File:** blueprint/context/current-feature.md:37, :138, :298
**Found:** 2026-12-06 by independent review (scope: current; lens: quality; found by: breaker; fresh subagent, claude-opus-5-5)
**Why it matters:** Rule 00: shipped code is the source of truth and a deliberate divergence is recorded in the spec in the same work item. Two repairs changed the code but not the spec. F-97 made the sidebar body `background: transparent` (src/webview/ui/theme.css:324-326), yet Step 2 (:138) still says `html[data-surface='sidebar'] body` sets `background: var(--cd-bg-chrome)` and the Design reference (:37) still names the page surface `--cd-bg-chrome`. F-98 added a unique-`agent` refine to `sidebar:state` (src/webview/sidebar/sidebarMessages.ts:32-37), yet the Data / contracts table (:298) and the system-map message table (blueprint/context/system-map.md:1268) say only "at most 16 rows" (they do record uniqueness for `moreAgents`). A later builder working from the spec would put the Side Bar colour back (re-opening F-97 when the view is moved to the Panel) or treat duplicate rows as valid wire data.
**Suggested fix:** Spec :37 and :138: transparent body, the container's colour shows through (F-97); spec :298 and system-map :1268: `agents` rows have unique `agent` values (an F-98 duplicate rejects the whole state). Docs only, no code change; the system-map edit may need `pnpm architecture:reviewed` if the gate asks.
**Resolution:** Docs only. blueprint/context/current-feature.md:37-38 (Layout: transparent page surface, the container's colour shows through) and :138-139 (Step 2: `html[data-surface='sidebar'] body` sets `background: transparent`); new note 12f-D12 at :534 records F-97's transparent body and that `tests/browser/harness.ts` `sidebarPage` paints `--vscode-sideBar-background` behind the page so shots and the contrast sweep measure the real surface. Data / contracts `agents` row :299 and blueprint/context/system-map.md:1268 now say each `agent` is unique and a duplicate rejects the whole state (F-98). `node scripts/check-architecture.mjs` asked for a review of the message contract; docs/architecture/diagram.json names no `sidebar:state` fields (only the message), so it needs no change; `pnpm architecture:reviewed` recorded, gate exit 0; `pnpm verify` green. Closed 2026-12-06 by independent review of 32fc697 (fresh subagent, claude-opus-5-5): spec :37-38 and :138-139 say transparent, 12f-D12 (:534) records it, and it matches src/webview/ui/theme.css:324-326; spec :299 and system-map :1268 name the unique-`agent` rule that src/webview/sidebar/sidebarMessages.ts:32-37 enforces. Docs only; `node scripts/check-architecture.mjs` passes inside `pnpm verify`.

### 12f/F-102 [P3] closed - The sidebar host glue has no automated check, so losing the `sidebar:ready` repost passes every test

**File:** src/host/sidebarHomeView.ts:48-71, :86-133
**Found:** 2026-12-06 by independent review (scope: current; lens: tests; found by: breaker; fresh subagent, claude-opus-5-5)
**Why it matters:** The view is reloaded on every collapse, activity switch or hide (no `retainContextWhenHidden`), and 12f-D7 makes `sidebar:ready` → `postSidebarState()` the only thing that repaints it. Only the pure rules (`sidebarHome.test.ts`) and the webview side (`sidebar.spec.ts`, whose harness stubs `acquireVsCodeApi` and never runs the host) are tested. Deleting the `sidebar:ready` branch, posting to a disposed view (the `currentView === view` guard), running `executeCommand` for an unknown agent, or dropping the `sidebar.message` log all keep `pnpm verify` and `pnpm test:browser` green; the regression would show only at F5 V5 as a card-less sidebar after the first collapse. The panel's equivalent glue has a colocated test with a mocked `vscode` (src/panel/openArtboardPanel.test.ts), so the pattern exists. Rule 03: non-trivial logic leaves one runnable check.
**Suggested fix:** One colocated `src/host/sidebarHomeView.test.ts` with `vi.mock('vscode')` (as `sidebarHtml.test.ts` does) and a fake `WebviewView`: resolve it, deliver `{ type: 'sidebar:ready' }` → exactly one `postMessage` whose payload passes `parseSidebarState`; `{ type: 'sidebar:connect', agent: 'nope' }` → no `executeCommand`, one `sidebar.message` log; a malformed message → one `sidebar.message` log with a `cause`; after `onDidDispose`, `setSidebarAgents` posts nothing.
**Resolution:** New src/host/sidebarHomeView.test.ts (mocked `vscode` commands and `registerWebviewViewProvider`, mocked `../panel/sidebarHtml`, fake `WebviewView` through `fake<T>`; no seam or export added, module state is reset by `registerSidebarHome` per test): `sidebar:ready` posts exactly one state that `parseSidebarState` accepts (:103); a malformed message logs `sidebar.message` once with the zod error as `cause` and runs nothing (:113); an unknown agent logs and runs nothing (:128); a valid connect runs `AGENT_SPECS[agent].commandId` and a rejected command logs `sidebar.action` (:137); a disposed view gets no post and an older view's dispose keeps the newer one current (:148). Mutation probes on src/host/sidebarHomeView.ts, each failing exactly its test: deleting the `sidebar:ready` branch, `currentView === view` → `true`, dropping the dispose clear, dropping the unknown-agent guard, dropping the `sidebar.action` log, dropping the `sidebar.message` malformed log; restored, 5 passed. Spec Testing list names the file (current-feature.md:437). Closed 2026-12-06 by independent review of 32fc697 (fresh subagent, claude-opus-5-5): src/host/sidebarHomeView.test.ts covers `sidebar:ready` (one post that `parseSidebarState` accepts), the malformed log with the zod error as `cause`, the unknown agent, a valid connect and the rejected-command `sidebar.action` log, and the dispose guard for an older and a newer view; it uses `fake<T>` and `vi.mock` as rule 09 asks and adds no seam to the module. Passes in `pnpm verify` (1113 tests).

### 12f/F-103 [P3] closed - Spec contract omits the `sidebar.post` log and the footer-link scan

**File:** blueprint/context/current-feature.md:316-323 (Host handling), Testing list
**Found:** 2026-12-06 by independent review (scope: current; lens: quality; found by: literalist, fresh subagent claude-sonnet-5-5)
**Why it matters:** The shipped code logs a rejected state post as `sidebar.post` (src/host/sidebarHomeView.ts:44) and theme.test.ts:627-641 pins the footer URLs to package.json, but the spec's Host handling paragraph names only `sidebar.message` / `sidebar.action` (the post scope is only in note 12f-D10) and the Testing list does not name the footer-link scan. Code is SoT; the contract sections must say what ships.
**Suggested fix:** Add the `sidebar.post` clause to Host handling and one Testing line for the footer-link scan.
**Resolution:** Docs only. blueprint/context/current-feature.md Host handling (:324-327) now states a rejected `sidebar:state` post is logged `ports.log('sidebar.post', error)` and repaired by the next post or `sidebar:ready`. Testing list: the `theme.test.ts` "sidebar footer links" scan (:453), the new `sidebarHomeView.test.ts` (:437), and the shipped cases it omitted (sidebarHome: trusted with MCP unreported; sidebarMessages: duplicate `agent`, the per-field caps and at-cap parses, unknown `type`; sidebarHtml: no inline style, no `acquireVsCodeApi`, no remote resource, fresh nonce). Proof: each named case exists (`grep -n '^test(' ...`); `pnpm verify` green. Closed 2026-12-06 by independent review of 32fc697 (fresh subagent, claude-opus-5-5): Host handling (spec :325-327) names the `sidebar.post` log, which matches src/host/sidebarHomeView.ts:43-45, and the Testing list names the footer-link scan (:453) that exists at src/webview/ui/theme.test.ts:627-641 and the new `sidebarHomeView.test.ts` (:437).

### 12f/F-104 [P3] closed - `process.env.VIBEBOARD_VERSION ?? '0.0.0'` is read in four places

**File:** src/host/sidebarHomeView.ts:41 (new); src/host/agentConnectView.ts:58; src/mcp/vibeboardMcpServer.ts:16; src/mcp/registerVibeboardMcp.ts:27
**Found:** 2026-12-06 by independent review (scope: current; lens: quality; found by: literalist, fresh subagent claude-sonnet-5-5)
**Why it matters:** Rule 05: one owner per fact. 12f adds a fourth copy of the version read and its fallback; a change to the fallback or the env name would need four edits and could drift.
**Suggested fix:** One exported constant next to the env names in `src/mcp/mcpIdentity.ts` (the owner rule 04 names for env names), used by all four; update the rule 05 catalog line.
**Resolution:** src/mcp/mcpIdentity.ts:12 exports `VIBEBOARD_VERSION = process.env.VIBEBOARD_VERSION ?? '0.0.0'`, used at src/host/sidebarHomeView.ts:42, src/host/agentConnectView.ts:59, src/mcp/vibeboardMcpServer.ts:16, src/mcp/registerVibeboardMcp.ts:28 and the two contract tests (artboardTools / commentTools); `grep -rn process.env.VIBEBOARD_VERSION src` hits only mcpIdentity.ts. Rule 05 MCP catalog and rule 04 single-source line name it. Both `vp pack` entries keep their `define` (vite.config.ts:217, :223); after `pnpm verify`, dist/extension.js and dist/mcp.js each contain `VIBEBOARD_VERSION = "0.5.0"` and no `process.env.VIBEBOARD_VERSION` read. `pnpm verify` green. Closed 2026-12-06 by independent review of 32fc697 (fresh subagent, claude-opus-5-5): `grep -rn process.env.VIBEBOARD_VERSION src` hits only src/mcp/mcpIdentity.ts:10-12; the two `vp pack` entries keep their `define` (vite.config.ts:217, :223), so the module-level constant is a literal in both bundles; the sidebar bundle never imports it. Rules 04 and 05 name the owner. No new defect.

### 12f/F-105 [P3] closed - A failed config read lists Claude Code or Codex as "Also supported when installed"

**File:** src/host/sidebarHome.ts (`moreAgentLabels`)
**Found:** 2026-12-06 by independent review of 32fc697 (scope: current; lens: quality; found by: literalist, claude-sonnet-5-5)
**Why it matters:** The spec says Claude Code and Codex are never listed (a missing CLI is their Install row). The code lists any agent with no row and `cli: 'missing'`; when Claude Code's config read fails its `entry` stays unset, so it gets no row and is named in the line, losing the Install link the spec promises. No test pins it.
**Suggested fix:** Exclude agents that have an `installUrl` from `moreAgents`; add the `claude: { cli: 'missing' }` (entry unset) case.
**Resolution:** src/host/sidebarHome.ts:71-79 `moreAgentLabels` also requires `AGENT_SPECS[agent].installUrl === undefined`, so Claude Code and Codex are never named (a failed entry read shows nothing, as before 12f). New case src/host/sidebarHome.test.ts:126 (`claude: { cli: 'missing' }`, entry unset → no row, `moreAgents: []`); probe: reverting the code change fails exactly that case. Spec rule blueprint/context/current-feature.md:378-383, 12f-D11 :541-542 and the Testing line :436-438 say so. `vp build -c vite.sidebar.config.ts` + `playwright test tests/browser/sidebar.spec.ts` 10 passed; `pnpm verify` green. Closed 2026-12-06 by independent review of 8bac649 (Breaker, fresh subagent, claude-opus-5-5): src/host/sidebarHome.ts:71-79 `moreAgentLabels` requires `cli === 'missing'`, `installUrl === undefined` and no row, so Claude Code and Codex are never named, and the new case src/host/sidebarHome.test.ts:126 (`claude: { cli: 'missing' }`, entry unset) expects `agents: []` and `moreAgents: []`; removing the `installUrl` clause would name 'Claude Code' and fail it. The extra clause only narrows the list (no agent gains or loses a row). No new defect; `pnpm verify` green (1117 passed).

### 12f/F-106 [P3] closed - The Claude Code and Codex install URLs are not pinned to the spec's literals

**File:** src/host/sidebarHome.test.ts:81
**Found:** 2026-12-06 by independent review of 32fc697 (scope: current; lens: tests; found by: literalist, claude-sonnet-5-5)
**Why it matters:** The case compares `AGENT_SPECS.claude.installUrl` with itself, so a changed URL passes; the spec fixes `https://code.claude.com/docs/en/setup` and `https://learn.chatgpt.com/docs/codex/cli`.
**Suggested fix:** Assert both literals.
**Resolution:** src/host/sidebarHome.test.ts:69-91 asserts the literals `https://code.claude.com/docs/en/setup` (Claude Code) and `https://learn.chatgpt.com/docs/codex/cli` (Codex) on their `missing` rows, no longer `AGENT_SPECS.claude.installUrl`; the unused `AGENT_SPECS` import is gone. Spec Testing line blueprint/context/current-feature.md:433-434. `vp test` green. Closed 2026-12-06 by independent review of 8bac649 (Breaker, fresh subagent, claude-opus-5-5): src/host/sidebarHome.test.ts:69-91 asserts the two spec literals on the `missing` rows, so a changed `installUrl` in `AGENT_SPECS` fails it; Gemini (no `installUrl`) still yields no row. Test-only change, no new defect.

### 12f/F-107 [P3] closed - Three sidebar host paths have no test: the `sidebar.post` log, the folder state, and refresh on re-show

**File:** src/host/sidebarHomeView.test.ts
**Found:** 2026-12-06 by independent review of 32fc697 (scope: current; lens: tests; found by: both)
**Why it matters:** A rejected `postMessage` logging `sidebar.post`, `currentFolder` (`workspaceRoot()` undefined gives `mcp: null`; untrusted gives no agents) and `onDidChangeVisibility` visible calling `onVisible` (the agent-status refresh on re-show, live check V5) are only covered live or through the pure rule; deleting any of them passes every test.
**Suggested fix:** One case each in `sidebarHomeView.test.ts`.
**Resolution:** src/host/sidebarHomeView.test.ts:183 a rejected postMessage logs `['sidebar.post', error]`; :191 `workspaceRoot: () => undefined` posts `mcp: null` and untrusted posts `agents: []` (with the trusted post showing the row as contrast); :209 visibility false keeps `onVisible` at 1, visible again makes it 2. `openView` gained `postError` and `changeVisibility`; ports read mutable `trusted` / `root`. Mutation probes on src/host/sidebarHomeView.ts, each failing only its case and restored after: drop the `sidebar.post` log; drop the `workspaceRoot() === undefined` guard; replace `isTrusted()` with `'trusted'`; drop the `view.visible` → `onVisible()` handler. Spec Testing blueprint/context/current-feature.md:449-451. `vp test` green. Closed 2026-12-06 by independent review of 8bac649 (Breaker, fresh subagent, claude-opus-5-5): src/host/sidebarHomeView.test.ts:183 (rejected post logs `['sidebar.post', error]` after a flush), :191 (post order mcp, agents, no-folder ready, untrusted ready: `mcp: null` with no folder, `mcp: 'registered'` and `agents: []` untrusted, one row trusted) and :209 (hidden keeps `onVisible` at 1, shown again makes 2) each target one host path in src/host/sidebarHomeView.ts (:43-45, :24-29, :108-112). No seam was added to the module; tests reuse `fake<T>` and `vi.mock`. All pass in `pnpm verify`. No new defect (the store is module state shared across cases, but every assertion is relative to its own view's posts).

### 12f/F-108 [P3] closed - CHANGELOG misses the "Also supported" line and the spec misses the README pitch edit

**File:** CHANGELOG.md (Unreleased, "Redesigned sidebar"); blueprint/context/current-feature.md Step 4
**Found:** 2026-12-06 by independent review of 32fc697 (scope: current; lens: quality; found by: literalist, claude-sonnet-5-5)
**Why it matters:** 12f-D11 (Bombic's request) is user-visible but not in the CHANGELOG; README line 42 ("Any agent, one click", made at Bombic's request in chat 2026-12-06) is not in the spec's Step 4 doc list, so the spec does not say what ships.
**Suggested fix:** Add the D11 clause to the CHANGELOG entry; record the README pitch edit (and Bombic's request) in Step 4 / a note.
**Resolution:** CHANGELOG.md:14 "Redesigned sidebar" now names the "Also supported when installed" line. Spec Step 4 blueprint/context/current-feature.md:241-245 records README line ~42's "**Any agent, one click.**" pitch rewrite (Bombic's request in chat 2026-12-06) and the CHANGELOG clause. `pnpm verify` green. Closed 2026-12-06 by independent review of 8bac649 (Breaker, fresh subagent, claude-opus-5-5): CHANGELOG.md:14 names the "Also supported when installed" line; spec Step 4 (current-feature.md:239-243) records the README:42 pitch rewrite at Bombic's request, and README.md:42 matches it. Docs only, no new defect.

### 12f/F-109 [P3] closed - The 12e archive still lists sidebar checks for the welcome view 12f removed

**File:** blueprint/history/features/12e-more-agents.md:844 (and the V-rows ~536-550)
**Found:** 2026-12-06 by independent review of 32fc697 (scope: current; lens: quality; found by: literalist, claude-sonnet-5-5)
**Why it matters:** "Not run: V1, V2, V3, V5, V7 sidebar checks" describes welcome lines that no longer exist; a reader thinks they are still owed.
**Suggested fix:** One line: superseded by 12f's V1-V6 and the `sidebarState` unit tests (stale wins over found CLI, missing CLI rows).
**Resolution:** blueprint/history/features/12e-more-agents.md:844-847: the V1, V2, V3, V5, V7 welcome-line checks are marked superseded by 12f's V1-V6 and the `sidebarState` unit tests (stale wins over a found CLI, missing CLI rows); the V6 Grok Build desktop item stays "Not run". Docs-only. Closed 2026-12-06 by independent review of 8bac649 (Breaker, fresh subagent, claude-opus-5-5): blueprint/history/features/12e-more-agents.md "Open checks" marks V1, V2, V3, V5, V7 superseded by 12f's V1-V6 and the `sidebarState` tests and keeps V6 Grok Build desktop as not run; matches the code (no `vibeboard.home` welcome lines remain, `sidebarPages.test.ts:228`). Docs only, no new defect.

### 12f/F-110 [P3] closed - Spec says `Object.hasOwn` and lists cap checks that two caps lack

**File:** blueprint/context/current-feature.md (Data / contracts `actionCommand`, Testing); src/webview/sidebar/sidebarMessages.test.ts
**Found:** 2026-12-06 by independent review of 32fc697 (scope: current; lens: tests; found by: literalist, claude-sonnet-5-5)
**Why it matters:** The code's own-key guard is `CONNECT_AGENTS.find` (same result, tested), but the contract names `Object.hasOwn`; the Testing list claims "each cap itself parses" while the 200-char `installUrl` cap and the 64-char `moreAgents` label cap have no at-cap / over-cap case.
**Suggested fix:** Reword the `actionCommand` line to the shipped guard; add the two cap cases.
**Resolution:** Spec `actionCommand` contract blueprint/context/current-feature.md:333-337 now names the shipped guard (`CONNECT_AGENTS.find((known) => known === agent)`, own keys only). src/webview/sidebar/sidebarMessages.test.ts:69-70 rejects a 201-char `installUrl` and a 65-char `moreAgents` label; :80-81 accept 200 and 64 (helpers `installUrl(length)`, `missingRow` at :29-35). Probes on src/webview/sidebar/sidebarMessages.ts (installUrl cap 199 and 201, moreAgents label cap 63 and 65) each fail the test; restored. Spec Testing :455-458. `vp test` green. Closed 2026-12-06 by independent review of 8bac649 (Breaker, fresh subagent, claude-opus-5-5): spec current-feature.md:333-337 names the shipped guard `CONNECT_AGENTS.find((known) => known === agent)`, matching src/host/sidebarHome.ts actionCommand; src/webview/sidebar/sidebarMessages.test.ts:69-70 rejects a 201-char `installUrl` and a 65-char `moreAgents` label and :80-81 accept 200 and 64 (`installUrl(length)` builds exactly `length` chars). Test and spec only; no new defect.

### 12f/F-111 [P3] closed - project-plan.md still describes the 0.5.1 sidebar as native with no webview

**File:** blueprint/project-plan.md:27
**Found:** 2026-12-06 by independent review of 8bac649 (scope: current; lens: quality; found by: breaker; fresh subagent, claude-opus-5-5)
**Why it matters:** 12f-D1 made `vibeboard.home` a webview view (package.json `"type": "webview"`, src/host/sidebarHomeView.ts, src/panel/sidebarHtml.ts), and this work item updated project-overview.md (UI/UX "Sidebar" line, now "a webview view ...") and build-plan.md:33. The project plan's "0.5.1 Front door" paragraph still says "An Activity Bar icon opens a native sidebar (view container, tree view, welcome content; no webview, ...)". project-overview.md is generated from the plans (`/overview`, `blueprint:source-hash`), so the next `/overview` run can write "No webview" back into the overview, and an agent reading the plan finds a rule the shipped code breaks (rule 00: code > plan; a deliberate divergence is recorded where the plan states the opposite).
**Suggested fix:** Docs only: reword the clause to "a sidebar: a webview view (12f-D1, own CSP and messages) above a native Pages tree; no canvas, frame preview or chat (D14)". No code change; no current requirement is lost.
**Resolution:** Fixed: blueprint/project-plan.md:27 now says a webview view (12f-D1) plus the native Pages tree, no canvas, frame preview or chat; spec Changed list names project-plan.md. Closed 2026-12-06 by independent review of 21bc43f (Breaker, fresh subagent, claude-opus-5-5): blueprint/project-plan.md:27 reads "a webview view for the header, Open button and agent connect card per 12f-D1, and a native Pages tree; no canvas, frame preview or chat", matching package.json `"type": "webview"` and src/host/sidebarHomeView.ts; no "native sidebar ... no webview" wording left. Docs only; no new defect.

### 12f/F-112 [P3] closed - `SidebarHomePorts` twins the private `SidebarPorts`

**File:** src/host/sidebarHomeView.ts:17; src/host/sidebarPages.ts:14
**Found:** 2026-12-06 by independent review of 8bac649 (scope: current; lens: quality; found by: literalist, claude-sonnet-5-5)
**Why it matters:** Rule 05 / spec "Reuse, never twin": two identical `Pick<PanelPorts, 'isTrusted' | 'workspaceRoot' | 'log'>` types.
**Suggested fix:** Export `SidebarPorts` from sidebarPages.ts and import it.
**Resolution:** `SidebarPorts` is exported from src/host/sidebarPages.ts:14 and imported by src/host/sidebarHomeView.ts; the twin and its now-unused `PanelPorts` import are gone. `vp check` clean, `vp test src/host` 280 passed. Closed 2026-12-06 by independent review of 21bc43f (Breaker, fresh subagent, claude-opus-5-5): one `SidebarPorts` (src/host/sidebarPages.ts:14, exported) imported by src/host/sidebarHomeView.ts:14; `rg SidebarHomePorts src` finds nothing; the 8bac649..21bc43f diff is a type-only rename, behaviour unchanged; `pnpm verify` green (knip, svelte-check, 1117 tests). No new defect.

### 12f/F-113 [P3] closed - Spec names the module-private schemas where the code uses the parsers

**File:** blueprint/context/current-feature.md:110-113, :168
**Found:** 2026-12-06 by independent review of 8bac649 (scope: current; lens: quality; found by: literalist, claude-sonnet-5-5)
**Why it matters:** Step 1 lists `sidebarStateSchema` / `sidebarActionSchema` as module exports and the harness line says it checks with `sidebarActionSchema`; both schemas are module-private and the harness uses `parseSidebarAction`.
**Suggested fix:** Name the parsers.
**Resolution:** Step 1 now says "module-private host → sidebar and sidebar → host schemas"; the harness line says `parseSidebarAction`. Closed 2026-12-06 by independent review of 21bc43f (Breaker, fresh subagent, claude-opus-5-5): spec current-feature.md:110-113 says "module-private host → sidebar and sidebar → host schemas" with `parseSidebarState` / `parseSidebarAction`, and :167-168 says the harness checks with `parseSidebarAction`, matching src/webview/sidebar/sidebarMessages.ts (schemas not exported) and tests/browser/harness.ts `sidebarActions`. No new defect.

### 12f/F-114 [P3] closed - Spec file list omits the F-104 files and still says "Unchanged: MCP server"

**File:** blueprint/context/current-feature.md:251-268
**Found:** 2026-12-06 by independent review of 8bac649 (scope: current; lens: quality; found by: literalist, claude-sonnet-5-5)
**Why it matters:** `src/mcp/mcpIdentity.ts`, `vibeboardMcpServer.ts`, `registerVibeboardMcp.ts` and two contract tests changed (one `VIBEBOARD_VERSION` constant), and `sidebarHomeView.test.ts` is new, but the spec lists neither and says the MCP server is unchanged.
**Suggested fix:** List them; narrow "Unchanged" to MCP tools and behaviour.
**Resolution:** New list gains `sidebarHomeView.test.ts`; Changed gains the five `src/mcp` files (version constant only, F-104) and `project-plan.md`; Unchanged now reads "disk, MCP tools and their behaviour". Closed 2026-12-06 by independent review of 21bc43f (Breaker, fresh subagent, claude-opus-5-5): spec current-feature.md:251-271 lists `sidebarHomeView.test.ts` as new, the five `src/mcp` files (version constant only) and project-plan.md as changed, and "Unchanged" names disk and MCP tools and behaviour; `git diff 7a5a207..21bc43f --stat` confirms the src/mcp change is only the `VIBEBOARD_VERSION` constant and its four readers (dist/extension.js inlines "0.5.0"). No new defect.

### 12f/F-115 [P3] closed - The sidebar webview options have no test

**File:** src/host/sidebarHomeView.ts:96-100; src/host/sidebarHomeView.test.ts:29-32
**Found:** 2026-12-06 by independent review of 21bc43f (scope: current; lens: tests; found by: literalist, claude-sonnet-5-5)
**Why it matters:** Spec Step 3 and rule 07: `enableScripts: true` and `localResourceRoots` exactly `dist/sidebar` and `media`. The test mocks `sidebarResourceRoots` to `[]` and never reads `options`, so widening the roots to the extension root or dropping `enableScripts` passes.
**Suggested fix:** Record `options` on the fake webview and assert `enableScripts === true` and roots equal to `sidebarResourceRoots(extensionUri)`.
**Resolution:** src/host/sidebarHomeView.test.ts now uses the real `sidebarResourceRoots` (partial mock keeps only `buildSidebarHtml` faked; `vscode.Uri.joinPath` faked as path join), `openView` returns the fake webview, and the new test at :132 asserts `options.enableScripts === true` and `localResourceRoots` deep-equal `[/ext/dist/sidebar, /ext/media]`. Probes, each restored: appending `extensionUri` to the roots in sidebarHomeView.ts:99, `enableScripts: false` at :98, and emptying `MEDIA_SEGMENTS` in src/panel/sidebarHtml.ts each fail that test. Spec Testing list names it. `vp test` 1120 passed, `pnpm verify` green. Closed 2026-12-06 by independent review of 7721ccf (Breaker, fresh subagent, claude-opus-5-5): src/host/sidebarHomeView.test.ts:132-139 reads the `options` the real `resolveWebviewView` assigned (src/host/sidebarHomeView.ts:97-100) and pins `enableScripts: true` and roots exactly `[/ext/dist/sidebar, /ext/media]` from the real `sidebarResourceRoots` (the partial mock at :34-37 fakes only `buildSidebarHtml`); widening or dropping a root or `enableScripts` fails it. The repair adds no defect: the `Uri.joinPath` fake and the returned `webview` touch only the test; `pnpm verify` green (1120 passed).

### 12f/F-116 [P3] closed - The refresh's reads-to-updates mapping is untested

**File:** src/host/agentConnectView.ts:182-201
**Found:** 2026-12-06 by independent review of 21bc43f (scope: current; lens: tests; found by: both)
**Why it matters:** The spec's rule (every agent's `cli`, `entry` only when its read did not fail, one `setSidebarAgents` call) lives in a vscode-bound function with no test; dropping the failed-read guard would overwrite a stored entry and pass every test.
**Suggested fix:** Extract the mapping into a pure helper in `sidebarHome.ts` and test the failed-read case.
**Resolution:** New pure `agentUpdatesFromReads(reads, clis)` at src/host/sidebarHome.ts:39 (no `vscode`); `refreshOnce` (src/host/agentConnectView.ts:188-195) still logs each failed read and calls `setSidebarAgents` once with its result. Tests src/host/sidebarHome.test.ts:168 (a failed read omits `entry`, keeps `cli`, and the merge keeps the stored entry) and :178 (a good read sets both). Probe: a failed read mapped to `entry: 'none'` fails :168; restored. Added to rule 05's `sidebarHome.ts` catalog line and to the spec's Step 3 and Testing list. `vp check`, knip and knip --production clean in `pnpm verify` (green). Closed 2026-12-06 by independent review of 7721ccf (Breaker, fresh subagent, claude-opus-5-5): `agentUpdatesFromReads` (src/host/sidebarHome.ts:39-50) is pure (type-only `EntryRead` import, no `vscode`), keeps the old rule exactly (every agent's `cli`, defaulting to `missing`; `entry` only for a read that is neither `undefined` nor `failed`), and `refreshOnce` (src/host/agentConnectView.ts:188-195) still logs only the failure reason and calls `setSidebarAgents` once after the generation check. src/host/sidebarHome.test.ts:168 fails if the failed-read guard goes. The repair adds no defect; its tests exercise only index 0, recorded separately as F-118.

### 12f/F-117 [P3] closed - README says every agent row needs an installed CLI

**File:** README.md (Sidebar section, "Vibeboard" bullet)
**Found:** 2026-12-06 by independent review of 21bc43f (scope: current; lens: quality; found by: literalist, claude-sonnet-5-5)
**Why it matters:** "a row shows when the CLI is installed or already connected" is applied to all seven agents; Claude Code and Codex always get a row (Install when the CLI is missing), only the other five need the CLI or an entry (12e-D2).
**Suggested fix:** Apply the condition to the five agents only.
**Resolution:** README.md:72 now says Claude Code and Codex always get a row (**Install** when their CLI is not found); Gemini CLI, Copilot CLI, Qwen Code, OpenCode and Grok Build CLI get one when their CLI is installed or already connected, otherwise they are named in "Also supported when installed". Matches `agentRowStatus` / `moreAgentLabels` in src/host/sidebarHome.ts (12e-D2, 12f-D11). `vp check` formatting pass. Closed 2026-12-06 by independent review of 7721ccf (Breaker, fresh subagent, claude-opus-5-5): README.md:72 matches the code: Claude Code and Codex (the only `installUrl` agents, src/host/agentConnect.ts:172, :188) get a `missing` row with Install when their entry is `none` and the CLI is missing (src/host/sidebarHome.ts:54-68), the other five get a row only with a found CLI or an entry and are otherwise listed by `moreAgentLabels` (:85-93). "Always" is read in the usual trusted-folder case (no row while an entry read fails, as before 12f); the repair is one README sentence and adds no defect.

### 12f/F-118 [P3] closed - The `agentUpdatesFromReads` tests pass with the reads or CLIs paired to the wrong agent

**File:** src/host/sidebarHome.test.ts:168-181; src/host/sidebarHome.ts:43-49
**Found:** 2026-12-06 by independent review of 7721ccf (scope: current; lens: tests; found by: breaker; fresh subagent, claude-opus-5-5)
**Why it matters:** The helper's only logic besides the failed-read guard is pairing `reads[index]` and `clis[index]` with `CONNECT_AGENTS[index]`. Both tests pass one-element arrays and assert only `updates.claude` (index 0), so a mutation reading `reads[0]` / `clis[0]` for every agent, or an order slip, still passes (reasoned from the code, not run). That bug would show Claude Code's status on Codex's row with every test green.
**Suggested fix:** In the good-read case, pass two reads and two CLIs (`claude` good, `codex` failed or different) and assert `updates.codex` too. No code change.
**Resolution:** Fixed: the good-read case at src/host/sidebarHome.test.ts:178 now passes Claude Code and Codex reads and CLIs and asserts both agents. Probe: `reads[index]` → `reads[0]` fails it; restored, 19 passed. Closed 2026-12-06 by independent review of 9be3124 (Breaker, fresh subagent, claude-opus-5-5): src/host/sidebarHome.test.ts:178-188 passes two reads (`stale`, `current`) and two CLIs (`found`, `missing`) and asserts `updates.claude` and `updates.codex`. Re-ran both probes on src/host/sidebarHome.ts:45 and :48: `reads[index]` → `reads[0]` and `clis[index]` → `clis[0]` each fail exactly that test (1 failed, 18 passed); restored with `git checkout`, 19 passed, tree clean apart from the two review files. The repair is test-only and adds no defect.

### 12f/F-119 [P3] closed - README says Claude Code and Codex "always" get a row

**File:** README.md:72
**Found:** 2026-12-06 by independent review of 7721ccf (scope: current; lens: quality; found by: literalist, claude-sonnet-5-5)
**Why it matters:** They get no row before the first status check or while their entry read failed (entry unset, F-105); "always" overstates the rule in `agentRowStatus`.
**Suggested fix:** "get a row even when their CLI is not found (Install)".
**Resolution:** README.md:72 now reads "Claude Code and Codex get a row even when their CLI is not found (**Install**)". Closed 2026-12-06 by independent review of 9be3124 (Breaker, fresh subagent, claude-opus-5-5): the sentence no longer claims a row in every state and matches `agentRowStatus` (src/host/sidebarHome.ts:54-68): an `installUrl` agent (Claude Code, Codex only, src/host/agentConnect.ts) with entry `none` and a missing CLI gets the `missing` row with Install; with no entry reported yet or a failed read it gets none, which the new wording does not contradict. One README sentence, no code; adds no defect.

### 12f/F-120 [P3] closed - coding-standards names the module-private sidebar schemas as value-imported

**File:** blueprint/context/coding-standards.md:16
**Found:** 2026-12-06 by independent review of 9be3124 (scope: current; lens: quality; found by: literalist, claude-sonnet-5-5; observed below the converging bar, recorded so it is closed)
**Why it matters:** The sentence says `sidebarStateSchema` / `sidebarActionSchema` are value-imported, but both are module-private (only `parseSidebarState` / `parseSidebarAction` are exported), and placed before "Those two are the chrome bundle's zod" it makes "those two" read as the sidebar schemas.
**Suggested fix:** Name the exported parsers and move the sidebar sentence after "Those two …".
**Resolution:** The sidebar sentence now follows "Those two are the chrome bundle's zod …" and reads "module-private strict schemas in `src/webview/sidebar/sidebarMessages.ts`; the host and the sidebar bundle value-import its `parseSidebarState` / `parseSidebarAction`". Closed 2026-12-06 by independent review of c00de21 (fresh subagent, claude-opus-5-5): src/webview/sidebar/sidebarMessages.ts exports only the two parsers and three types (`sidebarStateSchema` / `sidebarActionSchema` are module `const`s); src/host/sidebarHomeView.ts:5 value-imports `parseSidebarAction` and src/webview/sidebar/sidebarBridge.svelte.ts:1 value-imports `parseSidebarState`, so together they value-import both, as the sentence says. "Those two are the chrome bundle's zod" again follows the `hostMessageSchema` (src/webview/hostMessageGuard.ts, value-imported by the chrome) and `frameMessageSchema` (src/webview/frame/frameMessageSchema.ts, chrome-only) clause, word-for-word as on main 7a5a207; no chrome file imports sidebarMessages. Docs-only; adds no defect.

### 12f/F-121 [P3] closed - Rule 02 says all four sidebar actions go through `actionCommand`

**File:** .claude/rules/02-mcp-webview.md:52
**Found:** 2026-12-06 by independent review of 9be3124 (scope: current; lens: quality; found by: literalist, claude-sonnet-5-5; observed below the converging bar, recorded so it is closed)
**Why it matters:** `sidebar:ready` never goes through `actionCommand` (it re-sends the state; the spec and the `actionCommand` type say so), so the rule misstates the dispatch.
**Suggested fix:** Say `sidebar:ready` re-sends the state and the other three run commands through `actionCommand`.
**Resolution:** Rule 02 point 6 now reads "the four sidebar → host actions are fire-and-forget (no request ids, no answers): `sidebar:ready` gets the state re-sent, the other three run commands through `actionCommand`". Closed 2026-12-06 by independent review of c00de21 (fresh subagent, claude-opus-5-5): src/host/sidebarHomeView.ts `handleSidebarMessage` returns after `postSidebarState()` on `sidebar:ready` and sends every other parsed action to `actionCommand` then `vscode.commands.executeCommand` (an unknown `sidebar:connect` agent is logged and dropped); `actionCommand`'s parameter type is `Exclude<SidebarAction, { type: 'sidebar:ready' }>` (src/host/sidebarHome.ts:117-118), and the four action types match the discriminated union in sidebarMessages.ts. Agrees with the spec (current-feature.md:189-190, 328). `.cursor/rules/02-mcp-webview.mdc` is still the symlink; the agent rules check passes. Docs-only; adds no defect.

### 12f/F-122 [P3] closed - The 12e archive's F-89 note says 12f resolved and closed F-85..F-89

**File:** blueprint/history/features/12e-more-agents.md:849
**Found:** 2026-12-06 by independent review of cc3dfdc (scope: current; lens: quality; fresh subagent, claude-opus-5-5)
**Why it matters:** The note added for F-89 exists to make the 12e archive's record truthful, yet it says "12f resolved and closed them" of F-85..F-89. Only F-85 (P1) and F-89 were still `open` when 12e landed: the ledger committed in 7a5a207 shows F-86, F-87 and F-88 `closed` (F-87 and F-88 by the fresh re-review of 931fc4d on the 12e branch). It also leaves unsaid that 7a5a207 landed with F-85 (P1) still open, which is the gap between the "passed" a64e3f6 receipt above it and what landed. A reader of history would attribute the -0 test repair (F-88) and the F-86/F-87 work to 12f.
**Suggested fix:** Reword the second sentence, for example: "The commits after a64e3f6 drew F-85..F-89 (F-85 and F-88 P1). F-86..F-88 closed on the 12e branch before it landed; F-85 and F-89 were still open in 7a5a207 and 12f closed them. All five archive in `12f-sidebar-design.md` with its review." Docs only; no current requirement is lost.
**Resolution:** The note's second sentence now reads "F-86..F-88 closed on the 12e branch before it landed; F-85 and F-89 were still open in 7a5a207 and 12f closed them. All five archive in `12f-sidebar-design.md` with its review." (blueprint/history/features/12e-more-agents.md:849-851). Closed 2026-12-06 by independent review of a0bc604 (fresh subagent, claude-opus-5-5): `git diff cc3dfdc a0bc604` touches only blueprint/history/features/12e-more-agents.md (lines 849-851, the suggested wording verbatim). Checked against `git show 7a5a207:blueprint/context/findings.md`: F-85 [P1] `open`, F-86 [P3] `closed` (by the independent review of f57b856), F-87 [P3] and F-88 [P1] `closed` (by the re-review of 931fc4d), F-89 [P3] `open`; f57b856 and 931fc4d are wip commits on the 12e branch (`feature/more-agents`, the completion marker's branch) that 7a5a207 squashes, so "F-86..F-88 closed on the 12e branch before it landed; F-85 and F-89 were still open in 7a5a207" is true. 12f closed F-85 (independent review of 32fc697); F-89 closes with F-123, and "All five archive in `12f-sidebar-design.md`" is the `/complete` forward reference the ledger contract describes. The defect F-122 named is gone and its repair adds none; the separate inaccuracy in the preceding clause, unchanged from cc3dfdc, is F-123.

### 12f/F-123 [P3] closed - The 12e archive's F-89 note says the commits after a64e3f6 drew F-85..F-89

**File:** blueprint/history/features/12e-more-agents.md:848
**Found:** 2026-12-06 by independent review of a0bc604 (scope: current; lens: quality; fresh subagent, claude-opus-5-5)
**Why it matters:** The note reads "the Independent review above covers a64e3f6, not the landed 7a5a207. The commits after a64e3f6 drew F-85..F-89". That attributes all five findings to later commits, implying the passed a64e3f6 receipt was sound for a64e3f6. It was not: f57b856, the first commit after a64e3f6 (its only parent), already repairs F-86 and F-87 (commit subject "wip: linear TOML strings, stripper property test (F-86, F-87)"), and F-85's Resolution says it was "re-examined ... by independent review of f57b856: still open", so F-85..F-87 were raised by a second independent review with HEAD at a64e3f6 (F-89: "the next independent review requested changes (F-85, now F-88)"). F-86 (quadratic TOML scan) and F-87 (missing property test) are defects in a64e3f6's own code, and F-85 (P1) in its Copilot record plus the uncommitted `/complete` output. Only F-88 and F-89 came from the review of f57b856. The note exists to make the archive's review record truthful, so it should not misplace where the passed receipt fell short.
**Suggested fix:** Reword the clause, for example: "A later review of a64e3f6 drew F-85..F-87 and the review of f57b856 F-88 and F-89 (F-85 and F-88 P1)." Keep the rest of the note. Docs only; no current requirement is lost.
**Resolution:** The note now reads "Later reviews on the 12e branch raised F-85..F-89 (F-85 and F-88 P1): F-85..F-87 against a64e3f6 itself, so its passed receipt missed them, and F-88 and F-89 against f57b856." (blueprint/history/features/12e-more-agents.md:848-852), matching the evidence above (f57b856, whose only parent is a64e3f6, repairs F-86 and F-87; F-85 was re-examined by the review of f57b856). Closed 2026-12-06 by independent review of 081f725 (fresh subagent, claude-opus-5-5): `git diff a0bc604 081f725` touches only blueprint/history/features/12e-more-agents.md (the note, now lines 848-852). Each clause checked: "covers a64e3f6, not the landed 7a5a207": the archive's completion marker `head` and Independent review `Target commit` are a64e3f6 (Reviewed at 2026-12-05T20:53:30Z), 7a5a207 is the squash on main (parent ed95fcf). "Later reviews on the 12e branch": the marker's branch is `refs/heads/feature/more-agents`; `git log --oneline 931fc4d` gives a64e3f6 -> f57b856 -> 931fc4d (wip). "F-85..F-87 against a64e3f6 itself, so its passed receipt missed them": all three were found 2026-12-06, after that receipt; `git rev-list --parents -n1 f57b856` names a64e3f6 as its only parent and f57b856 ("wip: linear TOML strings, stripper property test (F-86, F-87)") repairs F-86 and F-87, and F-85's Resolution re-examines it at f57b856 as still open, so HEAD was a64e3f6 when they were raised; the passed receipt reviewed `c7ec8b9..a64e3f6` in full and raised none. "F-88 and F-89 against f57b856": F-87's Resolution records F-88 from the review of f57b856, and F-89's Why names HEAD f57b856. "F-85 and F-88 P1": both headings. "F-86..F-88 closed on the 12e branch before it landed; F-85 and F-89 were still open in 7a5a207": `git show 7a5a207:blueprint/context/findings.md` (F-86 closed by the f57b856 review, F-87 and F-88 by the 931fc4d re-review; F-85 and F-89 open). "12f closed them": F-85 closed by the review of 32fc697, F-89 by this review. "All five archive in `12f-sidebar-design.md` with its review": all five are `closed` in this ledger, the `/complete` forward reference. No new defect.

## Independent review

**Status:** passed
**Target commit:** 081f725c22e8129a98b2a61268e08a7b3e145e85
**Base commit:** 7a5a207f382ed8cc23195d991245bb28c45caaed
**Base ref:** main
**Spec hash:** 3ddb124918f3b34fdfb91793997d6c4f02caefa990ab302ccd336f03c060c418
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-opus-5-5
**Requested execution:** automatic
**Requested at:** 2026-12-06T12:17:48Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-opus-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-06T12:19:08Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Commands

- `git rev-parse HEAD` / `git merge-base HEAD main`: pass (081f725…, 7a5a207…)
- `git status --short` and `git diff --stat 081f725`: pass (only blueprint/context/review.md and blueprint/context/findings.md differ)
- `shasum -a 256 blueprint/context/current-feature.md`: pass (3ddb1249…c418, matches the request)
- `git diff a0bc604 081f725`, `git diff --stat 9be3124 081f725`: pass (a0bc604..081f725 touches only blueprint/history/features/12e-more-agents.md, the F-89 note; since the dual-reviewed 9be3124 only that file, .claude/rules/02-mcp-webview.md and blueprint/context/coding-standards.md changed, all docs)
- `git show 7a5a207:blueprint/context/findings.md`, `git rev-list --parents -n1 f57b856`, `git log --oneline 931fc4d`, `git show -s --format='%ci %s' a64e3f6 f57b856 931fc4d`, `git branch -a --contains a64e3f6`: pass (used as F-89 and F-123 evidence)
- `pnpm verify`: pass (vp check, agent rules, architecture gate, knip, knip --production, svelte-check, tsc, vp test 89 files / 1120 tests passed, 36 skipped; vp pack and both Vite builds)

### Evidence

- Delta 7a5a207..081f725: P0-P2 across all four lenses relies on the passing dual review of 9be3124 and the passing reviews of c00de21, cc3dfdc and a0bc604 (no P0-P2) for unchanged content; `git diff a0bc604 081f725` is one docs file (no code, test, config or spec). No P0-P2 in the delta.
- P3 scope a0bc604..081f725: every clause of the reworded "Review coverage (F-89)" note checked. The archive's completion marker `head` and Independent review `Target commit` are a64e3f6 (Reviewed at 2026-12-05T20:53:30Z, `c7ec8b9..a64e3f6` reviewed in full, passed); 7a5a207 is the squash on main. The marker's branch is `feature/more-agents`; a64e3f6 -> f57b856 -> 931fc4d are its wip commits. F-85..F-87 were found 2026-12-06 with HEAD at a64e3f6 (f57b856's only parent is a64e3f6 and it repairs F-86 and F-87; F-85 was re-examined at f57b856), so the passed receipt missed them. F-88 (from the review of f57b856, per F-87's Resolution) and F-89 (HEAD f57b856) came from f57b856. F-85 and F-88 are P1. The 7a5a207 ledger shows F-86..F-88 closed and F-85, F-89 open; F-85 was closed by the review of 32fc697 and F-89 is closed by this review, so "12f closed them" holds and all five are `closed` for the `/complete` archive.
- F-123 and F-89 closed with this evidence in findings.md.
- Security, performance and tests lenses: no reachable change in a0bc604..081f725 (docs only).

### Findings

- F-123 (P3): fixed -> closed, blueprint/history/features/12e-more-agents.md:848, the note now attributes F-85..F-87 to a64e3f6 and F-88, F-89 to f57b856.
- F-89 (P3): fixed -> closed, the 12e archive now states that its passed receipt covers a64e3f6, not the landed 7a5a207.
- No new findings.

### Remaining risk

- `pnpm test:browser` and F5 checks were not rerun for this docs-only delta (local only, not in Verify); the 9be3124 review covers the unchanged code.
- The coding-standards sentence pairs "the host and the sidebar bundle" with "`parseSidebarState` / `parseSidebarAction`" without "respectively"; each side imports one parser (host: Action, sidebar: State). Accurate as a set, judged not a defect (carried from the c00de21 receipt).
- The reviews after a64e3f6 left no receipt in Git: a64e3f6, f57b856 and 931fc4d (on no local branch) carry the reset review stub and a ledger ending at F-84, so the F-85..F-87 attribution rests on the 7a5a207 ledger text, commit parents, subjects and dates, which agree.

## Try it now

Install this build (a window reload restarts the extension host, no Cursor quit):

```sh
pnpm vsix
```

Then in Cursor or VS Code: **Extensions: Install from VSIX...** on `vibeboard-0.5.0.vsix`, **Developer: Reload Window**, open the Vibeboard activity-bar icon.

Expected: the Vibeboard view shows the logo, `v0.5.0` and a Beta badge, a full-width **Open Vibeboard** button with the Command Palette hint, a **Connect your agent** card (MCP server status, one row per detected agent, "Also supported when installed: ..." for the agents whose CLI is missing, **Copy MCP setup**) and footer links Report an issue and Changelog. Open Vibeboard opens the panel; Connect types the `mcp add` command into a terminal without running it, and once it ends the row reads "Set up"; switching the color theme restyles the view; collapsing and expanding the view keeps the rows. Wrong: a CSP error in **Developer: Open Webview Developer Tools**, an empty view, a command that runs by itself, or a link that does nothing.

This proves: the sidebar is a webview view under its own strict CSP that draws the host's status and runs only the existing commands.
