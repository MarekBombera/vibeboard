# Feature: One-click agent connect

**From build-plan:** feature 12d
**Build attempt:** 1
**Status:** verified (pnpm verify green 2026-12-01)
**Branch:** feature/one-click-agent-connect

## Goal

A user of the Claude Code or Codex CLI connects their agent to Vibeboard from the sidebar in one
click, and the entry keeps working after every extension update. Connect opens a terminal with the
exact `mcp add` command typed in; the user reads it and presses Enter. The extension never edits an
agent's config itself. The entry points at a stable copy of the server outside the versioned
extension folder and names no folder: Claude Code's MCP roots name it, and an agent without roots
(Codex) gets the folder it started the server in. An entry left over from the README's hand setup
(versioned path or a pinned folder) shows **Reconnect**, which replaces it. Agents without a
supported CLI get **Copy MCP setup**, a JSON snippet for their MCP config.

Sources: build-plan 12d; Notion roadmap proposal v5, D13, D14 and FD2
(https://app.notion.com/p/427500344e08819cb6c8d57c00068af9). Acceptance there: "Connect for Claude
Code and for Codex results in a working server for the current folder. After an extension update, a
stale entry is detected and Reconnect fixes it." In Cursor and VS Code nothing changes: the server
is still registered on activate from the extension folder (hub lock 4).

This spec rebuilds the stalled 2026-12-01 draft (worktree `huchen`, never committed), folds in its
Breaker and Literalist findings, and then the second dual review's.

Facts checked at spec time (2026-12-01):

- Claude Code 2.1.326 declares the client capability `roots: { listChanged: true }`, so the
  server's existing `roots/list` path names the folder.
- `claude mcp add [options] <name> <commandOrUrl> [args...]` (probed: works without `--` when no
  argument starts with `-`), `-s, --scope <local|user|project>`
  (default `local`); `claude mcp remove [options] <name>` with `-s`. `add` fails when the name
  already exists in the target scope. User scope is `mcpServers.<name>` in `~/.claude.json` (or
  `$CLAUDE_CONFIG_DIR/.claude.json`), local scope is `projects["<key>"].mcpServers.<name>` in the
  same file. Precedence: local, then project, then user. `add` writes
  `{"type":"stdio","command":"node","args":[…],"env":{}}`.
- The project key, probed 2026-12-01 with Claude Code 2.1.326 and an isolated `CLAUDE_CONFIG_DIR`
  on a scratch repo: `claude mcp add --scope local` run in a subfolder of a git repo, in the repo
  root, and in a subfolder of a linked worktree all wrote under one key, the main repo's root (real
  path). In a folder outside any git repo the key is that folder itself. `claude mcp remove --scope
  local` run in the subfolder removed the entry keyed at the root. A linked worktree's `.git` is a
  file `gitdir: <main>/.git/worktrees/<name>`, and that folder's `commondir` file holds `../..`
  (the main `.git`). A second probe (git 2.56.1): a worktree of a bare or `--separate-git-dir` repo
  keys at the git dir itself (`…/repo.git`), a submodule at its own root, a folder nested inside a
  non-git folder at itself, a cwd reached through a symlink at its real path, and a path read from
  a `.git` file as written. Keys on Windows use `/` for `\`. This machine's `~/.claude.json` also has a
  key for a separate worktree (`…/ratfish`), written by an older Claude, and two README-era local
  entries shaped
  `{"type":"stdio","command":"node","args":["<…>/bombic.vibeboard-0.5.0/dist/mcp.js"],"env":{"VIBEBOARD_WORKSPACE_ROOT":…}}`.
- No `~/.claude/.config.json` (legacy config) here.
- Codex (`openai/codex` main, `codex-rs/cli/src/mcp_cmd.rs`): `codex mcp add <NAME> -- <COMMAND>...`;
  the command is a clap positional with `trailing_var_arg` and no `last = true`, so the `--` is
  optional when no argument starts with `-` (source read 2026-12-01; Codex's own tests always pass
  `--`, so V8 confirms it live);
  `codex mcp remove <name>`. Config is `$CODEX_HOME/config.toml` (default `~/.codex`), table
  `[mcp_servers.<name>]` with `command`, `args`, `env`. `mcp add` writes no `cwd`; with no `cwd`
  the stdio server starts in the session's working directory. No `roots` capability was found in
  the client source, so the spec treats Codex as a client without roots. Codex is not installed
  here: its live behavior is a V-row (Testing).
- `dist/mcp.js` is a CJS bundle (`vite.config.ts` `format: 'cjs'`). It finds its skill at
  `join(__dirname, '..', 'skills', 'vibeboard', 'SKILL.md')` (`vibeboardMcpServer.ts`,
  `agentInstructions.ts`).
- `package.json` `capabilities.untrustedWorkspaces.supported: false`: in Restricted Mode the
  extension is disabled, so no command or welcome line of this feature exists there.
- `classifyFolder` (`src/disk/openPage.ts`) looks only at `project.json`, the 0.4 root entries and
  `pages/`, so an unknown `.vibeboard/server/` folder reads as `fresh` and is left alone.
- `vscode.workspace.fs.rename` with `overwrite` is not relied on to be atomic (the file service may
  delete the target first). `src/disk/layoutFs.ts` already owns the `node:fs` file helpers this
  feature needs: `layoutEntryKind` (lstat: `missing` / `symlink` / `file` / `other`),
  `readUtf8IfExists({ filePath, relativePath })` (undefined when missing, throws a `DiskError`
  naming `relativePath` for a symlink or non-file), `writeUtf8({ filePath, contents, relativePath })`
  (refuses a symlink target, writes `<file>.<pid>.tmp` with `wx`, then `rename`, a one-step
  replace) and `ensureDir`. The host already imports `layoutFs.ts` (`hostFs.ts`). The home copy and
  the skill sync reuse these; no new file helper (rule 05). Both copied files are UTF-8 text.
- `knip --production` (in `pnpm verify`) fails an export only tests import; the repo's escape is
  `/** @internal */` (`src/mcp/resolveWorkspaceRoot.ts`). Every such export in this feature carries
  it.
- `src/mcp/agentSkill.test.ts` fails a backticked all-caps `A_B` span in the skill that is not an
  error code; `` `VIBEBOARD_WORKSPACE_ROOT(S)` `` does not match its pattern (the `(S)` breaks it).

## In scope

- **Server folder fallback.** A client without the `roots` capability and with no
  `VIBEBOARD_WORKSPACE_ROOT(S)` env uses the server process's working directory, unless that is the
  user's home folder or a filesystem root. Logged with its source. Agent skill prose updated.
- **Stable server copy.** On every host runtime sync (activate, trust grant, trusted folder change)
  in both Cursor and VS Code, and before each Connect, the host copies the shipped server and skill
  to `~/.vibeboard/server/`, never through a symlink, never over a newer version, atomically per
  file.
- **Entry status per agent.** The host reads Claude Code's and Codex's config files (read only) and
  sets a context key per agent: `none`, `current` or `stale`.
- **CLI detection per agent** (FD2, D3). The host looks for `claude` and `codex` in the folders on
  its `PATH` (no shell spawned, no CLI run) and sets a context key per agent: `found` or
  `missing`. The sidebar shows what it found; a miss still offers Install and "connect anyway".
- **Sidebar connect lines** in the `vibeboard.home` welcome content: Connect Claude Code, Connect
  Codex, their Reconnect variants and "set up" lines, and Copy MCP setup. Three new commands, also in
  the Command Palette.
- **Terminal command.** Connect / Reconnect opens a new terminal in the first workspace folder with
  the command typed in, not run.
- README "Use with any agent", CHANGELOG, Agent skill prose, rule 05 owner catalog, rule 07 note.

## Out of scope

- 12e Sidebar design (the look of the sidebar; a webview view). This item adds welcome-content
  lines in the 12b style only.
- Detecting whether `node` is installed (the README states Node 20+), or which CLI version is
  installed.
- Any write to an agent's config by the extension. Claude Code project scope (`.mcp.json`, a file
  the team shares): never read, never removed.
- Other agents' one-click connect (Cline, Windsurf, Claude Desktop, ...): Copy MCP setup only.
- Changing how Cursor or VS Code register the server (hub lock 4).
- Workspace folders other than the first.
- A version bump or release (0.5.1 ships after 12e with its own yes).

## Build loop

Per config: `workflow.stepReview` is `feature` (one review of the whole feature after the last
step) and `workflow.checkpointCommits` is `disabled` (no commits until `/complete`). For each step:
build it, run `pnpm test <file>` while iterating, then `pnpm verify` at the step's end. A step is
done on its unit rows plus `pnpm verify`. No browser tests: the sidebar, terminal and agent CLIs
are outside the webview Playwright drives. The V-rows under Testing are the live check, run once
after the last step in `/check`: agent-run first (memory `agents-test-first`), the user only for
what an agent cannot drive (sidebar clicks, terminals); `/check guide` carries them and
`/complete` needs the user's pass.

## Build steps

- [x] **Step 1. Server folder fallback (`src/mcp/resolveWorkspaceRoot.ts`).**
  - Rename `parseWorkspaceRootsEnv` to `fallbackWorkspaceRoots({ env, cwd, home })` →
    `{ roots: string[]; source: FallbackSource }` with
    `type FallbackSource = 'env VIBEBOARD_WORKSPACE_ROOTS' | 'env VIBEBOARD_WORKSPACE_ROOT' | 'working folder'`
    (built from the `mcpIdentity.ts` env names). Pure, keeps `/** @internal */`.
  - Rungs: a set, non-empty `VIBEBOARD_WORKSPACE_ROOTS` wins (malformed is still the authored
    `NO_WORKSPACE`, never a fallback; an empty array is still the default `NoWorkspaceError`), then
    a non-empty `VIBEBOARD_WORKSPACE_ROOT`, then `[cwd]` when `cwd` is absolute,
    `path.resolve(cwd) !== path.resolve(home)` and `path.dirname(cwd) !== cwd`; else
    `new NoWorkspaceError({ message: NO_FALLBACK_FOLDER_MESSAGE })` (Data / contracts).
  - `fetchClientRoots`, no-roots branch: call `fallbackWorkspaceRoots` with `env: process.env`,
    `cwd: process.cwd()` and `home` = `realpathSync(os.homedir())` (`os.homedir()` when realpath
    throws; `process.cwd()` is already a real path). On success log
    `from <source> (client has no roots capability): <JSON roots>` and return the roots. A throw
    logs `from fallback: none (NO_WORKSPACE)` and rethrows. A success is cached per connection like
    client roots; a rejection is still not cached (the existing `catch` in `allowedWorkspaceRoots`),
    so a failing fallback logs on each call.
  - Types follow: `fetchClientRoots` returns `Promise<string[]>`; `clientRootsByServer` becomes
    `WeakMap<McpServer, Promise<string[]>>` and its comment drops "undefined = the client has no
    roots capability"; `allowedWorkspaceRoots` returns `await clientRoots` (the
    `?? parseWorkspaceRootsEnv(process.env)` goes) and its doc says "else the env roots, else the
    server's working folder". `server.ts` is unchanged.
  - `// ponytail:` at the cwd rung: any client without roots that starts the server in a non-home
    folder (a GUI host's install folder) gets `.vibeboard/` there; case-insensitive home paths
    (macOS, Windows) compare unequal. Upgrade path: a per-client allowlist or case fold.
  - Existing tests:
    - `src/mcp/resolveWorkspaceRoot.test.ts`: every `parseWorkspaceRootsEnv(env)` call becomes
      `fallbackWorkspaceRoots({ env, cwd: '/', home: '/home/u' })` asserting `.roots` (the
      malformed-ROOTS, valid-ROOTS and "missing roots is NO_WORKSPACE" tests; `cwd: '/'` keeps the
      last one at `NO_WORKSPACE`). "a client without roots: the env roots are used" expects the
      stderr substring `from env VIBEBOARD_WORKSPACE_ROOTS` instead of `env fallback`.
    - `src/mcp/artboardTools.contract.test.ts` "no workspace env returns NO_WORKSPACE" and
      `src/mcp/toolSchemas.contract.test.ts` "every tool parses a call carrying every field it
      advertises" add `vi.spyOn(process, 'cwd').mockReturnValue(path.parse(process.cwd()).root)`:
      a filesystem root is refused on every platform, so they still reach `NO_WORKSPACE` and never
      write `.vibeboard/` anywhere (rule 09). `artboardTools.contract.test.ts`'s `afterEach` does
      not restore mocks, so that test keeps the spy in a `const` and calls `mockRestore()` in a
      `finally`; `toolSchemas.contract.test.ts` already runs `vi.restoreAllMocks()`.
    - Grep `src` for any other `parseWorkspaceRootsEnv` call or no-env `NO_WORKSPACE` test and
      treat it the same way.
  - Agent skill `skills/vibeboard/SKILL.md`: the two lines in Data / contracts, "Skill prose".
  - Wiring: one contract row (Testing row 6a) proves `fetchClientRoots` reaches the cwd rung.
  - Disk guard: one row in `src/disk/openPage.test.ts` (Testing row 7).
  - Done when: Testing rows 1-7 (with 6a) pass, the moved tests and `src/mcp/agentSkill.test.ts`
    pass, `pnpm verify` green.

- [x] **Step 2. Stable server copy.**
  - File I/O reuses `src/disk/layoutFs.ts` (Facts): `layoutEntryKind`, `readUtf8IfExists`,
    `writeUtf8`, `ensureDir`. No new file helper anywhere; `hostFs.ts` is unchanged. A
    `relativePath` for a home file is its `~/…` form (`~/.vibeboard/server/dist/mcp.cjs`), so a
    `DiskError` message never holds an absolute path.
  - `src/host/agentSkill.ts` drops its private `readIfExists`, `isSymlink` and `sameBytes` and every
    `vscode.workspace.fs` call: the bundled skill is read with `node:fs/promises` `readFile(path.join(extensionUri.fsPath, ...SKILL_PATH_SEGMENTS), 'utf8')`;
    on the home side (`path.join(homedir(), '.cursor', 'skills', 'vibeboard', 'SKILL.md')`) a
    `layoutEntryKind` of `'symlink'` for the folder or the file logs the existing symlink line and
    stops, then `readUtf8IfExists`, equal text → done, else `ensureDir` of the folder and
    `writeUtf8`. Same log line and scope; behaves as before except that the write is now atomic.
    `writeUtf8`'s temp name is per pid (`<file>.<pid>.tmp`), so two syncs in one host would race
    on it (one unlinks the other's temp, or hits `EEXIST`); `syncAgentSkill` therefore runs its
    body on a module-level chain (`running = running.then(() => syncOnce(args))`; the body never
    rejects) and returns that promise.
  - New pure module `src/host/agentConnect.ts` (no `vscode` import), this step's part:
    `STABLE_SERVER_SEGMENTS`, `STABLE_SERVER_FILES`, `stableServerPath(home)`, `isNewerVersion`,
    `STABLE_SERVER_SYMLINK_LINE`, `newerStableServerLine` (Data / contracts). Tests in
    `src/host/agentConnect.test.ts`: rows 8-12.
  - New `src/host/stableServer.ts` (no `vscode` import, so Vitest runs it on a temp folder):
    `syncStableServer({ extensionRoot, home, bundled, log }: { extensionRoot: string; home: string; bundled: string; log: (line: string) => void }): Promise<void>`.
    It rejects on any error; the caller logs. Calls are serialized on a module-level chain (each
    call runs after the previous one settles: `const run = queue.then(() => syncOnce(args));
    queue = run.catch(() => undefined); return run;`), because
    `writeUtf8`'s per-pid temp would race between an activate sync still running and a Connect, a
    trust grant or a folder change starting another; a Connect therefore waits for the in-flight
    sync and then sees the copy.
    1. Root = `path.join(home, ...STABLE_SERVER_SEGMENTS)`. If `layoutEntryKind` of
       `path.join(home, VIBEBOARD_DIR)` or of root is `'symlink'`: `log(STABLE_SERVER_SYMLINK_LINE)`,
       return.
    2. `installed` = `readUtf8IfExists` of `<root>/version`. If
       `isNewerVersion({ installed, bundled })`: `log(newerStableServerLine({ installed, bundled }))`
       (installed trimmed), return.
    3. For each `STABLE_SERVER_FILES` entry: `readFile` the source under `extensionRoot` (UTF-8);
       `readUtf8IfExists` the target under root; equal → skip; else `ensureDir` its folder and
       `writeUtf8` it. Then the `version` file with `` `${bundled}\n` `` the same way, last, so a
       failed file copy leaves the old version and the next sync retries. A server starting
       mid-copy never reads half a file (rename replaces in one step).
  - `src/host/agentConnectView.ts` (new; Step 3 adds the rest):
    `installStableServer({ extensionUri, outputChannel }): Promise<void>` calls `syncStableServer`
    with `extensionRoot: extensionUri.fsPath`, `home: homedir()`,
    `bundled: process.env.VIBEBOARD_VERSION ?? '0.0.0'` (the extension bundle defines it,
    `vite.config.ts`) and `log: (line) => outputChannel.appendLine(line)`; a rejection is
    `logDiskError({ scope: 'stableServer.sync', … })`, never a modal, never rethrown.
  - `extension.ts` `syncHostRuntime`: after `reportMcpAvailable`, in every editor and regardless of
    the registration result, `void installStableServer({ extensionUri: context.extensionUri, outputChannel })`.
  - Done when: rows 8-12 and 12a-12e pass; `pnpm verify` green.

- [x] **Step 3. Connect status, commands and sidebar lines.**
  - `src/host/agentConnect.ts` gains the rest of Data / contracts: context keys, config paths,
    `findProjectRoot`, `projectKey`, `findOnPath`, `claudeEntryFromText`, `codexEntryFromText`, `readFailureReason`,
    `configReadFailedLine`, `terminalPathArg`, `connectCommand`, `connectRefusal`, `copySetupText`
    and the message constants. Rows 13-38.
  - `src/commands/commandIds.ts`: `CONNECT_CLAUDE_CODE_COMMAND = 'vibeboard.connectClaudeCode'`,
    `CONNECT_CODEX_COMMAND = 'vibeboard.connectCodex'`,
    `COPY_AGENT_SETUP_COMMAND = 'vibeboard.copyAgentSetup'`.
  - `package.json` `contributes.commands`, category `Vibeboard`: "Connect Claude Code", "Connect
    Codex", "Copy MCP Setup for Other Agents". `viewsWelcome`: the nine lines of Data / contracts,
    inserted after the two `vibeboard.mcpStatus` lines and before the "Report an issue" line, in
    table order.
  - `src/host/sidebarView.ts` `registerSidebar` takes a new `onHomeVisible: () => void` and calls it
    from `homeView.onDidChangeVisibility` when `visible` is true (the listener is pushed to
    `context.subscriptions`).
  - `src/host/agentConnectView.ts` gains
    `registerAgentConnect({ context, outputChannel, ports }): void` and `refreshAgentConnect(): void`.
    `registerAgentConnect` keeps its arguments in module state for the refresh; a
    `refreshAgentConnect` before it is a no-op. Every listener and command it registers is pushed to
    `context.subscriptions`.
    - **Read one agent** (shared by refresh and Connect), through `createReadCache` keyed by the
      config's `stat` `mtimeMs` and `size`, the project root and home (F-51): `node:fs/promises` `readFile` of its
      config path (`claudeConfigPath` / `codexConfigPath` given `process.env` and `homedir()`),
      UTF-8, with ENOENT read as `undefined` (`isErrno`, `src/disk/errors.ts`; inline, not
      `readUtf8IfExists`, which would refuse a config a dotfile manager symlinked), then
      `claudeEntryFromText` / `codexEntryFromText`. Claude also needs `folder` = `realpath` of the
      first folder's `fsPath` (the `fsPath` itself when realpath throws) and
      `projectRoot = await findProjectRoot({ folder, entryKind: layoutEntryKind, readText })`,
      `readText` = `(p) => readUtf8IfExists({ filePath: p, relativePath: path.basename(p) })`
      (both `src/disk/layoutFs.ts`; ENOENT is `missing` / `undefined`, any other error throws).
      Any throw while reading one agent (its config or the project root lookup) becomes that
      agent's `{ failed: readFailureReason(error) }`, so the other agent still updates.
    - **Refresh.** Skipped when there is no first folder or the workspace is untrusted (the lines
      are hidden by `when` then). Otherwise reads both agents and detects both CLIs
      (`findOnPath` with `pathEnv: process.env.PATH ?? ''` (Node's `process.env` ignores case on
      Windows, so a `Path` key is found), `pathExt: process.env.PATHEXT`, `platform: process.platform` and `isRunnable` = `fs.access`
      with `X_OK` then `stat(…).isFile()`, any error → false), then `setContext` each entry key with
      its `status` and each CLI key with `found` / `missing`. Detection never fails, so the CLI keys
      are set on every refresh. A module-level generation counter makes it last-started-wins: a refresh that
      finished after a newer one started sets nothing. A `failed` agent keeps its key as it was and
      writes `configReadFailedLine(...)` with `outputChannel.appendLine`, never `logDiskError` or
      `ports.log` (they print the stack, and a `JSON.parse` message quotes the file); the other agent
      still updates. A failure before the first success leaves that agent's lines hidden; its
      palette command then shows the read error. Any other rejection (including `setContext`):
      `logDiskError` scope `agentConnect.refresh`, no message.
    - **Triggers.** End of each trusted `syncHostRuntime`; `onHomeVisible`;
      `window.onDidChangeWindowState` with `focused` true; `window.onDidEndTerminalShellExecution`
      and `window.onDidCloseTerminal` for a terminal in the module's `Set<vscode.Terminal>` of
      terminals this feature opened (a close also removes it from the set). ponytail: without shell
      integration the status updates only on terminal close, the home view shown again, or a window
      refocus; upgrade path: a timed refresh while a connect terminal is open.
    - **Connect / Reconnect** (one handler, `agent` bound per command): `folder` = first folder;
      `pathArg = terminalPathArg(stableServerPath(homedir()))`; when a trusted folder and `pathArg`
      exist, `await installStableServer(...)` (the same sync as activate: a first install or a
      Connect clicked before activate's sync finished still gets the copy), then `serverExists` =
      `stat(stableServerPath(homedir()))` (follows a link) is a file, any stat error → false (F-53,
      F-59); then read that agent (status may
      have changed since the last refresh). `connectRefusal(...)` returns a message →
      `showErrorMessage(message)`, no terminal. Else `setContext` that agent's key from the read,
      `createTerminal({ name: 'Vibeboard: Connect Claude Code' | 'Vibeboard: Connect Codex', cwd: folder.uri })`
      (Claude resolves the same project root from any folder inside the repo, Facts),
      add it to the set, `show()`, `sendText(connectCommand(...), false)` (typed, not run). Every
      click opens a new terminal. Any unexpected throw in the handler: `logDiskError` scope
      `agentConnect.connect` and `showErrorMessage(CONNECT_FAILED_MESSAGE)`. ponytail: a sync that
      hangs (a slow network home) makes Connect wait with no feedback; upgrade path: a progress
      notification.
    - **Copy MCP setup:** no trusted folder → `showErrorMessage(NO_TRUSTED_FOLDER_MESSAGE)`. Else
      `ports.writeClipboard(copySetupText({ serverPath: stableServerPath(homedir()), folder }))`,
      then `showInformationMessage(COPIED_SETUP_MESSAGE)`; a clipboard failure logs
      (`agentConnect.copy`) and shows `COPY_FAILED_MESSAGE`. It does not sync or check the copy: the
      snippet names the path, which exists once the extension has activated.
  - `extension.ts`: `registerAgentConnect({ context, outputChannel, ports })` after
    `registerSidebar`, whose `onHomeVisible` is `refreshAgentConnect`; `syncHostRuntime` calls
    `refreshAgentConnect()` last.
  - Done when: rows 13-41 (with 24a, 28a) pass; `pnpm verify` green.

- [x] **Step 4. Docs and catalog.**
  - README "Use with any agent": the table row for Claude Code and Codex says "Vibeboard sidebar →
    Connect (or the commands below)". The hand commands use the stable copy, user scope, no folder
    env. macOS or Linux shell:
    `claude mcp add --scope user vibeboard node ~/.vibeboard/server/dist/mcp.cjs` and
    `codex mcp add vibeboard node ~/.vibeboard/server/dist/mcp.cjs` (no `--`: Windows PowerShell can
    drop it before an npm `.ps1` shim, and neither CLI needs it here, Facts). PowerShell (Windows
    PowerShell 5.1 does not expand `~` for a native command):
    `claude mcp add --scope user vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"` and
    `codex mcp add vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"`. The TOML block uses an
    absolute path (`/Users/you/.vibeboard/server/dist/mcp.cjs`, no `~`: Codex does not expand it). Also: "The copy exists once Vibeboard has run in Cursor or
    VS Code." "Needs Node.js 20 or later on PATH." "How the server finds your workspace" gains the
    working-folder rung and its home / filesystem-root rule. An "Upgrading from a hand-added entry"
    line: Reconnect in the sidebar, or `claude mcp remove --scope local vibeboard` from the project
    folder and `codex mcp remove vibeboard`. One line that a Claude Code project-scope entry
    (`.mcp.json`) still wins over the user entry. One line that the sidebar reads
    `CLAUDE_CONFIG_DIR` / `CODEX_HOME` from the editor's environment. The sidebar section names
    Connect and Copy MCP setup. "Adjust the version in the paths below" goes.
  - README "## Commands" table gains three rows: **Vibeboard: Connect Claude Code** (open a terminal
    with the `claude mcp add` command typed in), **Vibeboard: Connect Codex** (the same for
    `codex`), **Vibeboard: Copy MCP Setup for Other Agents** (copy the JSON MCP entry).
  - CHANGELOG `[Unreleased]`: one line for one-click connect and the stable server copy, one for the
    working-folder fallback.
  - Rule 05 owner catalog: `agentConnect.ts` and `stableServer.ts` (both added to the no-`vscode`
    list): `agentConnect.ts` → stable layout, version compare, config paths, project root, entry status,
    terminal command, refusal, copy text, CLI lookup and messages; `stableServer.ts` → `syncStableServer`;
    `agentConnectView.ts` → `installStableServer`, `registerAgentConnect`, `refreshAgentConnect`;
    `resolveWorkspaceRoot.ts` names `fallbackWorkspaceRoots` (env, then working folder);
    `layoutFs.ts`'s read / write helpers also serve the home copies. Rule 07: `agentSkill.ts` leaves
    the `vscode.workspace.fs` list; home files outside the workspace (skill copy, server copy) go
    through `layoutFs.ts`'s `node:fs` helpers, whose write is a temp-then-rename one-step replace;
    agent configs are read with `node:fs` `readFile`.
  - Done when: `pnpm verify` green; `grep -n "bombic.vibeboard-0" README.md` finds nothing.

## Files / areas

- `src/mcp/resolveWorkspaceRoot.ts` + `.test.ts`, `src/mcp/artboardTools.contract.test.ts`,
  `src/mcp/toolSchemas.contract.test.ts`, `src/disk/openPage.test.ts` (one row).
- `src/host/agentSkill.ts`, new `src/host/agentConnect.ts` + `.test.ts`, new
  `src/host/stableServer.ts` + `.test.ts`, new `src/host/agentConnectView.ts`,
  `src/host/sidebarView.ts`. `src/disk/layoutFs.ts` and `src/host/hostFs.ts` are reused unchanged.
- `src/extension.ts`, `src/commands/commandIds.ts`, `package.json` (`commands`, `viewsWelcome`).
- `skills/vibeboard/SKILL.md`, `README.md`, `CHANGELOG.md`, `.claude/rules/05-single-job.md`,
  `.claude/rules/07-vscode-extension.md`.
- At `/complete`: `blueprint/context/system-map.md` Runtime map (the home copy, the agent configs,
  the connect terminal), then the architecture gate per `docs/architecture/README.md` "When the
  gate fails": add each new node and edge to `docs/architecture/diagram.json` (or a `notDrawn`
  entry with its reason) and map each new Mermaid id in `doc-map.json`; `pnpm architecture:render`
  (fetches the pinned Archify commit from GitHub and renders with the local Chrome; Bombic approved
  that fetch for this `/complete` on 2026-12-01, and its prerequisites were checked present that
  day: Google Chrome installed, GitHub reachable, `origin/main` fetched (the script's
  `merge-base HEAD origin/main`); if it still fails, the gate stays red and `/complete` stops
  for the user); then review the diagram against the
  watched sections and `pnpm architecture:reviewed`; `pnpm verify` green. Also the build-plan 12d
  line and the overview's 12d line say `~/.vibeboard/server/dist/mcp.cjs` (D1); the overview's MCP
  roots line gains the working-folder rung; Notion FD2 "Built" note with D1-D6.

## Data / contracts

**Stable server layout** (`os.homedir()` of the extension host; in a remote window that is the
remote home, where the terminal also runs):

```
~/.vibeboard/server/dist/mcp.cjs                 bytes of the extension's dist/mcp.js
~/.vibeboard/server/skills/vibeboard/SKILL.md    bytes of the extension's skills/vibeboard/SKILL.md
~/.vibeboard/server/version                      the bundled version plus "\n", written last
```

- `STABLE_SERVER_SEGMENTS = [VIBEBOARD_DIR, 'server'] as const` (`VIBEBOARD_DIR` from
  `src/disk/layout.ts`).
- `STABLE_SERVER_FILES`: `{ source: ['dist', 'mcp.js'], target: ['dist', 'mcp.cjs'] }` and
  `{ source: ['skills', 'vibeboard', 'SKILL.md'], target: ['skills', 'vibeboard', 'SKILL.md'] }`.
- `stableServerPath(home: string): string` = `path.join(home, ...STABLE_SERVER_SEGMENTS, 'dist', 'mcp.cjs')`.
  The one owner of this path: `stableServer.ts`, the view and every test use it.
- Log lines `STABLE_SERVER_SYMLINK_LINE` and `newerStableServerLine({ installed, bundled })` live in
  `agentConnect.ts` with the other messages (texts under Messages); `stableServer.ts` imports them.
- `.cjs` makes Node load the copy as CommonJS whatever a `package.json` above it says (a
  `~/package.json` with `"type": "module"` would otherwise break a `.js` copy). No sourcemap is
  copied (the bundle's `sourceMappingURL` comment then points nowhere, harmless).
- `isNewerVersion({ installed: string | undefined, bundled: string }): boolean`: trims both,
  matches each against `/^(\d+)\.(\d+)\.(\d+)$/`, compares the three numbers in order. A missing or
  non-matching `installed` → false (the copy proceeds). A non-matching `bundled` → false.
  ponytail: a prerelease (`0.6.0-beta.1`) does not match, so it is overwritten; upgrade path: semver
  prerelease order.

**Server folder rungs** (client without `roots`): `VIBEBOARD_WORKSPACE_ROOTS` →
`VIBEBOARD_WORKSPACE_ROOT` → cwd (absolute, not home, not a filesystem root) → `NO_WORKSPACE`.
`NO_FALLBACK_FOLDER_MESSAGE` (in `resolveWorkspaceRoot.ts`):
`No workspace folder is available. Start your agent in your project folder, or set VIBEBOARD_WORKSPACE_ROOT in the vibeboard server env.`
The `NoWorkspaceError` default message is unchanged for the other throw sites. A client with roots
(Claude Code) started in the home folder still gets the home folder: its `.vibeboard/` design files
then sit beside `server/`, which the disk lib leaves alone (Facts; row 7).

**Skill prose** (`skills/vibeboard/SKILL.md`; each line verbatim, one line in the file; the env
names stay in the single span `` `VIBEBOARD_WORKSPACE_ROOT(S)` `` or `agentSkill.test.ts` fails):

- Workspace paragraph, its first sentence (up to "started with).") is replaced by:

  ```
  The server works in the workspace folders your client reports (MCP roots). A client without roots support uses `VIBEBOARD_WORKSPACE_ROOT(S)` from the server env, else the folder the agent started the server in (never the home folder or a filesystem root).
  ```

- Errors, the whole `NO_WORKSPACE` line becomes:

  ```
  - `NO_WORKSPACE`: retry once (the client may not have answered in time). Then ask the user to open a folder or start the agent in the project folder, or to fix the vibeboard server env the message names.
  ```

**Names.** The server name `vibeboard` and the env names in every entry check, the Codex header
pattern, every terminal command and the copy text are built from `src/mcp/mcpIdentity.ts`
(`VIBEBOARD_MCP_SERVER_NAME`, `VIBEBOARD_WORKSPACE_ROOT_ENV`, `VIBEBOARD_WORKSPACE_ROOTS_ENV`),
never retyped (rule 04). The literals below show the values.

**Context keys** (in `agentConnect.ts`): `CLAUDE_CODE_ENTRY_CONTEXT_KEY = 'vibeboard.claudeCodeEntry'`,
`CODEX_ENTRY_CONTEXT_KEY = 'vibeboard.codexEntry'`, values `type EntryStatus = 'none' | 'current' | 'stale'`.
Unset until the first successful read, so the agent lines stay hidden until then.
`CLAUDE_CODE_CLI_CONTEXT_KEY = 'vibeboard.claudeCodeCli'`, `CODEX_CLI_CONTEXT_KEY = 'vibeboard.codexCli'`,
values `type CliStatus = 'found' | 'missing'`, set on every refresh.

**CLI lookup** `findOnPath({ name, pathEnv, pathExt, platform, isRunnable }: { name: 'claude' | 'codex'; pathEnv: string; pathExt: string | undefined; platform: NodeJS.Platform; isRunnable: (filePath: string) => Promise<boolean> })`
→ `Promise<boolean>`. Split `pathEnv` on `;` when `platform` is `win32`, else `:`; skip empty and
non-absolute entries (`path.win32` / `path.posix` `isAbsolute`; never resolved against the host's
working folder; a quoted Windows entry such as `"C:\Program Files\x"` is therefore skipped, rare
and harmless). Candidates per entry: `name` itself on POSIX; on `win32` only `name + ext` for each
extension of `pathExt` split on `;` (default `.COM;.EXE;.BAT;.CMD` when undefined or empty), joined
with `path.win32.join`; the bare `name` is not tried (npm puts an extensionless shell shim beside
`codex.cmd`, and `X_OK` means only "exists" on Windows). True at the first candidate `isRunnable` accepts; false when none
does. `isRunnable` never throws (the view's catches every error). Cost: up to one `access` per
PATH entry per CLI (times the PATHEXT count on Windows) plus one `stat` per hit, per refresh, no
process spawned: a few ms for 35 entries, small next to the `~/.claude.json` parse. ponytail: a
PATH entry on a slow or unreachable mount (a UNC share, `/mnt/c` under WSL) slows every focus
refresh; upgrade path: cache the result and rescan only on terminal close or a Connect.

**Config locations** (from the extension host's `process.env`):
`claudeConfigPath({ env, home })` = `path.join(env.CLAUDE_CONFIG_DIR || home, '.claude.json')`;
`codexConfigPath({ env, home })` = `path.join(env.CODEX_HOME || path.join(home, '.codex'), 'config.toml')`.
ponytail: a `CLAUDE_CONFIG_DIR` / `CODEX_HOME` set only in the user's shell is not seen, and Claude
Code's legacy `~/.claude/.config.json` is not read; both read as `none`. Upgrade path: read the
shell env, or mirror the legacy rule.

**Read outcome.** `type ClaudeRead = { status: EntryStatus; scopes: ('local' | 'user')[] } | { failed: string }`;
`type CodexRead = { status: EntryStatus } | { failed: string }`.

- `readFailureReason(error: unknown): string` → for a `DiskError` (the `layoutFs.ts` helpers wrap
  every errno into one, `code` `DISK_ERROR`) whose `cause` has a string `code`, that code; else the
  error's `code` when it is a string (`EACCES`), else its `name` when a string, else `unknown`.
  Never the message.
- `configReadFailedLine({ agent: 'claude' | 'codex', reason })` →
  `agentConnect.read: the Claude Code config could not be read (<reason>).` (`Codex` for codex).

**Entry status.** An entry is **current** when it parses, its `args` hold exactly one string `a`
with `projectKey(a) === projectKey(stableServerPath(home))` (so `/` vs `\` and the drive letter's
case do not matter: a hand-added Windows entry reads as current) and its `env` (when present) has
neither `VIBEBOARD_WORKSPACE_ROOT` nor `VIBEBOARD_WORKSPACE_ROOTS`. A literal `~` in `args` is
stale, rightly: node does not expand it, so that entry cannot start. Any other `vibeboard` entry is **stale**; no entry is **none**.
`command` is not checked (a user may name an absolute `node`).

- `claudeEntryFromText({ text: string | undefined, projectRoot: string, home: string })`
  → `ClaudeRead`.
  - `text` undefined (no file) → `{ status: 'none', scopes: [] }`. Empty after trim →
    `{ failed: 'empty file' }` (Claude rewrites the file; a mid-write read must not flip the
    status). `JSON.parse` throws → `{ failed: 'invalid JSON' }` (the error is dropped, never
    logged). A parsed root that is not a record (`isJsonRecord`, `src/disk/parse.ts`) → `none`.
  - Only two paths are read, each level checked with `isJsonRecord`, so a malformed unrelated
    project never hides an entry: user = `root.mcpServers.vibeboard`; local =
    `root.projects[key].mcpServers.vibeboard` for the matched key.
  - Local key: `projectKey(path)` normalizes a path for matching: `\` → `/`, a leading drive letter
    (`c:`) upper-cased, one trailing `/` dropped unless the path is a root. The local key is the
    first key in object order with `projectKey(key) === projectKey(projectRoot)`, the one key
    Claude Code itself reads for this folder (Facts).
  - The entry, when the key holds anything: `zod/mini` `z.object` (unknown keys allowed)
    `{ type?: 'stdio', command: string, args: string[], env?: record<string, string> }`. Does not
    parse (`args` a string, `type: 'http'`, `null`) → that scope is stale.
  - The local entry decides the status when present (it hides the user one); else the user entry.
  - `scopes` lists each scope that holds any `vibeboard` entry, current or not, in the order local,
    user: Reconnect removes all of them, because `claude mcp add` fails when the name exists in the
    target scope. `claude mcp remove --scope local`, run in the first folder, resolves the same
    project root (Facts), so it removes exactly the entry the status read.
  - An entry under any other key (an older Claude's subfolder or worktree key) is ignored: Claude
    Code 2.1.326 never reads it either. ponytail: the rule mirrors 2.1.326's keying (probed
    2026-12-01); a Claude that changes it would read another key. Upgrade path: probe again (Facts
    recipe) and follow.
- `findProjectRoot({ folder, entryKind, readText }: { folder: string; entryKind: (path: string) => Promise<'missing' | 'symlink' | 'file' | 'other'>; readText: (path: string) => Promise<string | undefined> })`
  → `Promise<string>`, the folder Claude Code keys a local entry under. From `folder` upward, the
  first folder `d` whose `d/.git` is not `missing`:
  - `.git` not a `'file'` (a folder, or a link) → `d`.
  - `.git` a file: its text trimmed must start with `gitdir:`, else `d`. `gitdir` = the rest,
    trimmed, resolved against `d`. `readText(gitdir/commondir)` defined → `common` =
    `path.resolve(gitdir, commondir.trim())`; `path.basename(common) === '.git'` →
    `path.dirname(common)` (a linked worktree → the main repo root), else `common` itself (a
    worktree of a bare or `--separate-git-dir` repo, where Claude keys the git dir: probed).
    Undefined → `d` (a submodule, a `--separate-git-dir` main checkout, or a dangling gitdir: all
    probed to key at `d`). The result is not realpath'd: Claude keys a path read from a `.git`
    file as written (probed).
  - No `.git` up to the filesystem root → `folder` itself.
  Any throw from `entryKind` or `readText` propagates.
- `codexEntryFromText({ text: string | undefined, home: string })` → `CodexRead` (never `failed`:
  the read is the only failure). `text` undefined or empty → `none`. Line scan, each line trimmed,
  lines starting with `#` skipped. Header: `/^\[\s*mcp_servers\.("vibeboard"|vibeboard)\s*\]\s*(#.*)?$/`.
  The block runs to the next line starting with `[` that is not a `[mcp_servers.vibeboard.` /
  `[mcp_servers."vibeboard".` sub-table (an array continuation line starts with `"`, not `[`).
  Current when any block line holds a TOML string (`"…"` read with `\\` as `\`, or `'…'` read
  literally) whose value, through `projectKey`, equals `projectKey(stableServerPath(home))`, so a
  multi-line `args = [` array and either slash form count, and no block line contains
  `VIBEBOARD_WORKSPACE_ROOT`; any other block → stale. ponytail: inline-table and dotted-key forms
  read as `none`, and `cwd` / `enabled` keys are not read; upgrade path: a TOML parser if users hit
  it.

**Terminal path.** `terminalPathArg(path: string): string | undefined` = `'` + path + `'`, or
`undefined` when the path holds `'`, one of PowerShell's quote marks `‘ ’ ‚ ‛`, or a control
character (`hasControlChars` from `src/webview/frame/frameMessages.ts`, the reused guard): a newline
in `sendText` text would run. ponytail: fish reads `\\` and `\'` inside single quotes as escapes, so
a Windows path in fish breaks; upgrade path: per-shell quoting.

**Terminal commands** `connectCommand({ agent: 'claude' | 'codex', status, scopes, pathArg })` →
`string`, parts joined with `; ` (POSIX shells, fish, PowerShell; ponytail: not `cmd.exe`). It
takes the already checked `pathArg`. No `--` anywhere: Windows PowerShell can drop it before an
npm `.ps1` shim (`claude.ps1`, `codex.ps1`), and neither CLI needs it because no argument starts
with `-` (Facts).

- Claude ignores `status`; only `scopes` matter: for each of `scopes`, in order,
  `claude mcp remove --scope <scope> vibeboard`; then `claude mcp add --scope user vibeboard node <pathArg>`.
- Codex `none`: `codex mcp add vibeboard node <pathArg>`. Codex `stale` and `current`:
  `codex mcp remove vibeboard; codex mcp add vibeboard node <pathArg>`.

**Refusal order** `connectRefusal({ agent, hasTrustedFolder, pathArg, serverExists, configReadFailed })`
(`pathArg: string | undefined`, the rest booleans) → `string | undefined`, first match wins: no
trusted folder → `NO_TRUSTED_FOLDER_MESSAGE`; `pathArg` undefined → `UNSAFE_PATH_MESSAGE`; server
copy missing → `SERVER_MISSING_MESSAGE`; config read failed → `configReadFailedMessage(agent)`; else
undefined. The handler skips the sync and the reads it no longer needs once an earlier rule fails,
and passes `true` for those.

**Copy MCP setup** `copySetupText({ serverPath, folder })` → `JSON.stringify(value, null, 2)` of:

```json
{
  "mcpServers": {
    "vibeboard": {
      "command": "node",
      "args": ["<serverPath>"],
      "env": { "VIBEBOARD_WORKSPACE_ROOT": "<folder>" }
    }
  }
}
```

The folder is kept here: GUI clients without roots start servers in `/` or their own folder, and a
client with roots ignores it.

**Welcome content** (`vibeboard.home`, in this order; `T` stands for
`workspaceFolderCount > 0 && isWorkspaceTrusted`, written out in full in each `when`; `\n` is a
newline in the JSON `contents` string):

| when | contents |
| --- | --- |
| `T && vibeboard.claudeCodeEntry == none && vibeboard.claudeCodeCli == found` | `Claude Code found.\n[Connect Claude Code](command:vibeboard.connectClaudeCode)` |
| `T && vibeboard.claudeCodeEntry == none && vibeboard.claudeCodeCli == missing` | `Claude Code CLI not found. [Install Claude Code](https://code.claude.com/docs/en/setup) or [connect anyway](command:vibeboard.connectClaudeCode).` |
| `T && vibeboard.claudeCodeEntry == stale` | `Claude Code: the Vibeboard entry is out of date.\n[Reconnect Claude Code](command:vibeboard.connectClaudeCode)` |
| `T && vibeboard.claudeCodeEntry == current` | `Claude Code: set up for Vibeboard.` |
| `T && vibeboard.codexEntry == none && vibeboard.codexCli == found` | `Codex found.\n[Connect Codex](command:vibeboard.connectCodex)` |
| `T && vibeboard.codexEntry == none && vibeboard.codexCli == missing` | `Codex CLI not found. [Install Codex](https://learn.chatgpt.com/docs/codex/cli) or [connect anyway](command:vibeboard.connectCodex).` |
| `T && vibeboard.codexEntry == stale` | `Codex: the Vibeboard entry is out of date.\n[Reconnect Codex](command:vibeboard.connectCodex)` |
| `T && vibeboard.codexEntry == current` | `Codex: set up for Vibeboard.` |
| `T` | `Other agents: [Copy MCP setup](command:vibeboard.copyAgentSetup)` |

A link renders as a button only when alone on its line, so each button line holds only its link;
the "not found" lines keep their links inline, so they render as plain links. The stale and
current lines do not depend on the CLI key (an entry exists whatever PATH says).

**Messages** (exported constants in `agentConnect.ts`; no absolute path in any UI string, rule 06;
an export that only tests import, such as `projectKey`, `UNSAFE_PATH_MESSAGE`,
`SERVER_MISSING_MESSAGE` or `configReadFailedMessage`, carries `/** @internal */` so
`knip --production` passes; the two log lines are imported by `stableServer.ts` and need none):

- `NO_TRUSTED_FOLDER_MESSAGE`: `Open a trusted folder to connect an agent to Vibeboard.`
- `UNSAFE_PATH_MESSAGE`: `Your home folder path cannot be typed into a terminal command. Add the server by hand: see "Use with any agent" in the Vibeboard README.`
- `SERVER_MISSING_MESSAGE`: `Vibeboard could not install its server in ~/.vibeboard/server. Check the Output panel: Vibeboard.`
- `configReadFailedMessage(agent)`: `Vibeboard could not read the Claude Code config. Check the Output panel: Vibeboard.` (`Codex` for codex).
- `CONNECT_FAILED_MESSAGE`: `Vibeboard could not open the connect terminal. Check the Output panel: Vibeboard.`
- `COPIED_SETUP_MESSAGE`: `Vibeboard MCP setup copied. Paste it into your agent's MCP config.`
- `COPY_FAILED_MESSAGE`: `Vibeboard could not copy the MCP setup. Check the Output panel: Vibeboard.`
- Output panel lines (not modal): `configReadFailedLine` above, and
  - `stableServer.sync: ~/.vibeboard/server, or a path in it, is a symlink; leaving it unchanged.`
    (any level from `~/.vibeboard` down to each target file; F-53)
  - `stableServer.sync: ~/.vibeboard/server has version <installed>, newer than <bundled>; leaving it unchanged.`

## Testing

Unit (Vitest; no `vscode`, no module mocks):

`src/mcp/resolveWorkspaceRoot.test.ts`:

1. ROOTS set and valid → those roots, source `env VIBEBOARD_WORKSPACE_ROOTS` (cwd ignored).
2. ROOT set → `[ROOT]`, source `env VIBEBOARD_WORKSPACE_ROOT` (cwd ignored).
3. Neither set, cwd `/work/app`, home `/home/u` → `['/work/app']`, source `working folder`.
4. Neither set, cwd equals home, and home with a trailing slash → `NO_WORKSPACE` with
   `NO_FALLBACK_FOLDER_MESSAGE`.
5. Neither set, cwd `/` → `NO_WORKSPACE`; cwd relative (`app`) → `NO_WORKSPACE`.
6. ROOTS set but malformed, cwd valid → the authored malformed-ROOTS `NO_WORKSPACE`, never the cwd.
6a. Wiring (same file, beside "a client without roots: the env roots are used"): a client without
    roots, both env names stubbed unset (`vi.stubEnv`, restored), `process.cwd` spied to a fresh
    `mkdtemp` folder (restored in `finally`) → `set_artboard` creates `.vibeboard/` in that folder,
    and stderr holds `from working folder`.

`src/disk/openPage.test.ts`:

7. A workspace whose `.vibeboard/` holds only `server/dist/mcp.cjs`: `resolveOpenPage` with
   `createIfFresh` creates `project.json` and page-1, and `server/dist/mcp.cjs` is byte-identical
   after.

`src/host/agentConnect.test.ts`:

8. `isNewerVersion`: `0.5.1` vs bundled `0.5.0` → true; equal → false; `0.4.9` → false.
9. `0.10.0` vs `0.9.0` → true (numeric).
10. `installed` `"0.5.1\n"` vs `0.5.0` → true (trimmed).
11. `installed` undefined, empty, `garbage`, `0.6.0-beta.1` → false.
12. `stableServerPath('/home/u')` → `/home/u/.vibeboard/server/dist/mcp.cjs` (`path.join`).

`src/host/stableServer.test.ts` (a fresh `mkdtemp` folder per test holding a fake `extensionRoot`
with `dist/mcp.js` and `skills/vibeboard/SKILL.md`, and a fake `home`; `log` collects lines;
`bundled` `0.5.0`):

12a. First sync → the three targets exist, `mcp.cjs` and `SKILL.md` text equal their sources,
     `version` is `0.5.0\n`, no `*.tmp` under `home`. A second sync → every target's `mtimeMs`
     unchanged.
12b. `home/.vibeboard/server` a symlink to another temp folder → nothing is written into the link's
     target and `log` got `STABLE_SERVER_SYMLINK_LINE`; the same with `home/.vibeboard` as the link.
12c. `version` holding `9.9.9` → no other target is written and `log` got
     `newerStableServerLine({ installed: '9.9.9', bundled: '0.5.0' })`.
12d. `extensionRoot` without `dist/mcp.js` → the promise rejects and no `version` file exists.
12e. Two `syncStableServer` calls started together on an empty `home` → both resolve, the targets
     match 12a and no `*.tmp` is left; a call after a rejected one (12d's setup, then a fixed
     `extensionRoot`) still runs and copies.
13. Claude: `text` undefined → `none`, `scopes: []`; `{}`, `null`, `[]` → `none`.
14. Claude: empty text → `{ failed: 'empty file' }`; `{"a":` → `{ failed: 'invalid JSON' }`.
15. Claude user entry exactly as `claude mcp add` writes it
    (`{"type":"stdio","command":"node","args":["<stable>"],"env":{}}`) → `current`, `['user']`.
16. Claude user entry with `…/bombic.vibeboard-0.5.0/dist/mcp.js` → `stale`, `['user']`.
17. Claude user entry with the stable path plus `env.VIBEBOARD_WORKSPACE_ROOT` → `stale`.
18. Claude local stale (the README-era shape from Facts) + user current → `stale`, `['local', 'user']`.
19. Claude local current + user stale → `current`, `['local', 'user']`.
20. Claude local entry under another folder's key only → ignored (`none` when no user entry).
21. Claude local entry under `projectRoot`'s key → found; under a subfolder's key of
    `projectRoot` only → ignored (`none` when no user entry); a sibling prefix (`/work/app2` for
    `/work/app`) never matches.
22. Claude Windows key `C:\\work\\app` (JSON-escaped) and `C:/work/app` with `projectRoot` `c:\work\app`
    (lowercase drive, as `fsPath` gives it) → found.
23. Claude: another project's value is `{"mcpServers": null}` or a string → the matched entry and the
    user entry still read.
24. Claude entry of wrong shape (`args` a string; `type: 'http'`) → `stale`.
24a. Claude, `home` `C:\Users\u`: user entry `args` `["c:/Users/u/.vibeboard/server/dist/mcp.cjs"]`
     → `current`; `["~/.vibeboard/server/dist/mcp.cjs"]` → `stale`.
25. `findProjectRoot` with fake `entryKind` / `readText`: a `.git` folder in the folder → the
    folder; in a parent → the parent; none up to `/` → the folder; a `.git` file
    `gitdir: /main/.git/worktrees/wt` with `commondir` `../..` → `/main`;
    `gitdir: /x/repo.git/worktrees/wt` with `commondir` `../..` → `/x/repo.git`; a relative
    `gitdir: ../main/.git/worktrees/wt` resolves against the `.git` file's folder; a `.git` file
    whose gitdir has no `commondir` → that folder; a `.git` file without `gitdir:` → that folder;
    an `entryKind` that throws → rejects.
26. Codex: undefined and empty text → `none`; table with the stable path in `args` → `current`.
27. Codex table with the versioned path → `stale`; a `[mcp_servers.vibeboard.env]` sub-table holding
    `VIBEBOARD_WORKSPACE_ROOT` → `stale`; a later `[mcp_servers.other]` with the stable path does not
    make vibeboard current.
28. Codex multi-line `args = [` / `  "<stable>",` / `]` → `current`.
28a. Codex, `home` `C:\Users\u`: `args = ["C:\\Users\\u\\.vibeboard\\server\\dist\\mcp.cjs"]` and
     `args = ['C:/Users/u/.vibeboard/server/dist/mcp.cjs']` → `current`.
29. Codex `[mcp_servers."vibeboard"]` with a trailing comment is recognized; a commented-out header
    (`# [mcp_servers.vibeboard]`) is not.
30. `readFailureReason`: `{ code: 'EACCES' }` → `EACCES`; a `DiskError` with cause
    `{ code: 'EACCES' }` → `EACCES`; a `DiskError` without a cause → `DISK_ERROR`; a `SyntaxError`
    → `SyntaxError`; a string → `unknown`. `configReadFailedLine` for both agents → the exact lines.
31. `terminalPathArg`: `/home/u/x` → `'/home/u/x'`; a path with `'`, with `’`, with `\n` → undefined.
32. `connectCommand` Claude, `scopes: []` → exactly `claude mcp add --scope user vibeboard node '<p>'` (no `--`).
33. Claude with `['local','user']`, `['local']`, `['user']` → those removes in order, then the add;
    the same `scopes` with `status` `stale` and `current` give the same string.
34. Codex `none`, `stale` and `current` → the exact strings.
35. `connectRefusal` order: every combination of the four failures returns the first in order; none
    → undefined.
36. `copySetupText` parses as JSON with `command`, `args` and `env.VIBEBOARD_WORKSPACE_ROOT`.
37. `claudeConfigPath` / `codexConfigPath` with and without the env variable (an empty string counts
    as unset).
38. `projectKey`: `C:\work\app\` and `c:/work/app` → `C:/work/app`; `/` stays `/`.
39. `findOnPath` POSIX, `pathEnv` `/a:/b`, `isRunnable` true only for `/b/claude` → true; nothing
    runnable → false; `pathEnv` `:relative/bin::/b` with `/b/claude` runnable → true and
    `isRunnable` was never called with a relative or empty-entry path.
40. `findOnPath` `win32`, `pathEnv` `C:\a;C:\b`, `pathExt` `.EXE;.CMD`, only `C:\b\codex.CMD`
    runnable → true; only a bare `C:\b\codex` runnable → false; `pathExt` undefined and `''` →
    the default list is tried (`.COM` first).
41. `findOnPath` checks entries in order and stops at the first runnable candidate (the fake
    records its calls).

Live (V-rows; Extension Development Host on `fixtures/dev-workspace`, agent-run where possible;
V4-V6 on the installed `.vsix`, see V4):

- V1. After activate: `~/.vibeboard/server/{dist/mcp.cjs,skills/vibeboard/SKILL.md,version}` exist,
  bytes equal the repo's `dist/mcp.js` and skill, no `*.tmp` left. A second activate of the same
  build rewrites nothing (mtimes). Note: the dev build and an installed `.vsix` of the same version
  have different bytes, so each activate of either rewrites the copy, and V-rows replace the real
  Claude Code's server copy with the dev build until the installed extension activates again.
- V2. `version` set to `9.9.9` by hand → next activate leaves the copy and logs the newer-version
  line; a symlinked `~/.vibeboard/server` is left alone with its log line. Restore after.
- V3. `node ~/.vibeboard/server/dist/mcp.cjs` with a `~/package.json` holding `"type": "module"`
  (temporary, restored after) starts and answers `initialize` (CJS whatever the parent says).
- V4. Runs on a `.vsix` of the branch build installed in Cursor, with Cursor quit and relaunched
  from the Dock (a user step: the Extension Development Host inherits its parent's env, so it
  cannot prove D3). Agent pre-check: `ps eww` on Cursor's extension-host process shows
  `/opt/homebrew/bin` (where `claude` lives here) in its `PATH`. With no `vibeboard` entry for the
  folder in Claude's config (move this machine's README-era local entries aside first if they are
  keyed there), the sidebar shows "Claude Code found." and Connect Claude Code; the click opens a
  terminal in the folder with the command typed, not run. `claude` here is a symlink, so this row
  is also the one check that `isRunnable` follows links (`stat`, not `lstat`).
- V4a. Codex not installed here: the sidebar shows "Codex CLI not found." with Install (opens the
  Codex CLI page) and "connect anyway" (opens the terminal with the command typed).
- V5. Enter in that terminal (zsh, shell integration on): the sidebar switches to "Claude Code: set
  up for Vibeboard." without a reload.
- V6. `claude` started in the folder: `list_artboards` works and writes under that folder (roots);
  stderr names the client-roots source.
- V7. A README-era local entry (versioned path, folder env) → "out of date" + Reconnect; the typed
  command removes local then adds user; after Enter, set up. Also from a subfolder of a git repo
  opened as the workspace: the entry under the repo root's key is found and removed.
- V8. Codex (where installed): Connect, Enter, `codex` in the folder: tools act on that folder,
  stderr names `working folder`. Codex started in `~` → `NO_WORKSPACE` with the new message.
- V9. Copy MCP setup: the clipboard holds the JSON with the folder; the info message shows.
- V10. No folder open: no connect lines; the palette commands show `NO_TRUSTED_FOLDER_MESSAGE`.
  Restricted Mode disables the whole extension (Facts), so it has no row.
- V11. Cursor's own Agent and VS Code Copilot unchanged: still the extension-folder registration.

## Notes for the AI

- Decisions (record in the Notion FD2 "Built" note at `/complete`):
  - **D1 Layout.** `~/.vibeboard/server/` mirrors the extension (`dist/`, `skills/`) instead of the
    plan's `~/.vibeboard/mcp.js`, so the server's skill lookup needs no change; the server file is
    `mcp.cjs` so a parent `package.json` cannot turn it into ESM. The `server/` subfolder keeps it
    apart from design files if someone opens their home folder as a workspace.
  - **D2 Never downgrade.** Cursor and VS Code can run different Vibeboard versions on one machine,
    both refreshing the one copy; an older server against a newer disk layout is the 10a tombstone
    case. ponytail: an intentional rollback keeps the newer copy (delete `~/.vibeboard/server` to
    reset); two hosts racing the check can let the older write win once, and the next activate of
    the newer one repairs it.
  - **D3 CLI detection by PATH lookup** (FD2; Bombic chose detection on 2026-12-01). Cursor and
    VS Code, launched outside a terminal on macOS or Linux, resolve the user's login-shell
    environment at startup and pass it to the extension host, so the host's `PATH` usually holds
    nvm and Homebrew folders. The lookup only checks files on `PATH`: no shell spawned, no CLI run.
    A miss never blocks: the line offers Install and "connect anyway". ponytail: a shell whose env
    resolution times out, or a CLI reached only through a shell alias or function, reads as
    missing; so does a CLI installed after the editor started into a folder that was not yet on
    PATH (the editor resolves the shell env once; "connect anyway" still works, because a new
    terminal loads the fresh shell PATH). Upgrade path: ask the login shell
    (`$SHELL -ilc 'command -v claude'`) when PATH misses.
  - **D4 Status from config files**, not from running the CLIs (slow, and the status needs no CLI).
  - **D5 `node` on PATH** runs the copy (the README's convention; the MCP SDK needs Node 20+). Not
    the editor's Electron binary: its path has spaces and parentheses on macOS and ties the entry to
    one editor install.
  - **D6 The cwd rung refuses home and filesystem roots**, so an agent without roots started in `~`
    gets `NO_WORKSPACE` instead of a design folder in home. A client with roots is unchanged: it
    names its own folder.
- The extension never runs the typed command (`sendText(…, false)`) and never writes an agent
  config: hub rule "never edits an agent's config silently". Reconnect's `remove` is visible in the
  terminal before Enter.
- `~/.claude.json` is about 200 KB here and is rewritten by running Claude sessions. Each read is
  keyed by the config's `stat` `mtimeMs` and `size` plus the project root (`createReadCache` in
  `agentConnect.ts`, F-51), so a refocus re-parses only a changed file; a failed read is never
  kept. ponytail: a same-tick same-size rewrite reads as unchanged until the next write.
- No new dependency (no TOML parser). `zod/mini` is already in the extension bundle.
- Rule 06: every failure path logs to the Output panel; only user-triggered commands show a message.
  Agent config contents never reach a log: their failures log only `configReadFailedLine`.
- Accessibility: welcome-content buttons and the terminal are native; the status lines are plain
  text.
- Symlink checks cover every level from `~/.vibeboard` down to each target file (F-53): any link
  logs the symlink line and leaves the copy alone. Connect counts a linked `mcp.cjs` as a present
  server.
- A start folder deleted since (a removed worktree) makes `process.cwd()` throw; the server passes
  `''`, which the relative-path rule turns into `NO_FALLBACK_FOLDER_MESSAGE` (F-54).

## Open questions

None. D3 now follows FD2 (detect the CLIs), by Bombic's choice on 2026-12-01.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":59574,"specSha256":"0a554662919c866c5f794e6d50b6be4614bea0bfcf1a641de95fdfd415dd266b","branch":"refs/heads/feature/one-click-agent-connect","head":"4aca5cc039b5924507adb3122220d9f702b773c8","baseRef":"refs/heads/main","baseCommit":"e01dc664ec1c08ea113a6f361fb5c64581002798","sourceTree":"86e2c090f703a3c696f99e677ea6912a3a093069","landing":"local-merge","absentOptional":[]} -->

## Findings

### 12d/F-35 [P2] closed - Spec adds home-file helpers that twin the disk lib's

**File:** blueprint/context/current-feature.md:148
**Found:** 2026-12-01 by /audit (scope: current; lens: all) (found by: opus reviewer)
**Why it matters:** `readFileIfExists`, `isSymlink` and `writeFileIfChanged` in `hostFs.ts` repeat `layoutEntryKind`, `readUtf8IfExists`, `writeUtf8` and `ensureDir` in `src/disk/layoutFs.ts` (rules 03 and 05: a twin helper is a bug).
**Suggested fix:** Reuse the `layoutFs.ts` helpers for the home copy and the skill sync; no new `hostFs.ts` helpers.
**Resolution:** Spec Step 2 reuses `layoutEntryKind`, `readUtf8IfExists`, `writeUtf8`, `ensureDir` from `layoutFs.ts`; the three `hostFs.ts` helpers are gone; Facts and rule 05/07 text updated. Re-review (fresh Opus 5.5) confirmed the spec text against the code; closed.

### 12d/F-36 [P2] closed - Stable server sync has no runnable check

**File:** blueprint/context/current-feature.md:165
**Found:** 2026-12-01 by /audit (scope: current; lens: tests) (found by: opus reviewer)
**Why it matters:** `syncStableServer` calls `homedir()` itself and takes a vscode Uri, so with no module mocks it cannot be unit-tested; copy, no-rewrite, symlink stop and newer-version stop are covered only by live V-rows.
**Suggested fix:** Inject `extensionRoot`, `home`, `bundled`, `log`; keep the module free of `vscode`; add temp-folder Vitest rows.
**Resolution:** `syncStableServer({ extensionRoot, home, bundled, log })` has no `vscode` import and rejects on error; `installStableServer` in `agentConnectView.ts` logs. Rows 12a-12d in `stableServer.test.ts`. Re-review (fresh Opus 5.5) confirmed the spec text against the code; closed.

### 12d/F-37 [P2] closed - Working-folder rung wiring is untested

**File:** blueprint/context/current-feature.md:114
**Found:** 2026-12-01 by /audit (scope: current; lens: tests) (found by: opus reviewer)
**Why it matters:** Rows 1-6 test only the pure `fallbackWorkspaceRoots`; the changed contract tests pin cwd to a filesystem root, so a `fetchClientRoots` that passes the wrong cwd or skips the rung still passes.
**Suggested fix:** One contract row: client without roots, no env, `process.cwd` spied to a temp folder; `set_artboard` creates `.vibeboard/` there and stderr names `working folder`.
**Resolution:** Testing row 6a: no roots, env stubbed unset, `process.cwd` spied to a temp folder; `.vibeboard/` created there and stderr has `from working folder`. Re-review (fresh Opus 5.5) confirmed the spec text against the code; closed.

### 12d/F-38 [P2] closed - Test-only exports fail knip --production

**File:** blueprint/context/current-feature.md:450
**Found:** 2026-12-01 by /audit (scope: current; lens: quality) (found by: opus reviewer)
**Why it matters:** `pnpm verify` runs `knip --production`; exports only tests import (`projectKey`, `UNSAFE_PATH_MESSAGE`, `SERVER_MISSING_MESSAGE`, `configReadFailedMessage`, ...) fail it, so every "`pnpm verify` green" done-when is unreachable as written.
**Suggested fix:** State that an export only tests import carries `/** @internal */` (existing pattern, `resolveWorkspaceRoot.ts:27`).
**Resolution:** Facts and Messages say an export only tests import carries `/** @internal */`. Re-review (fresh Opus 5.5) confirmed the spec text against the code; closed.

### 12d/F-39 [P2] closed - Claude Reconnect can leave a git-root-keyed local entry forever

**File:** blueprint/context/current-feature.md:366
**Found:** 2026-12-01 by /audit (scope: current; lens: quality) (found by: opus reviewer)
**Why it matters:** The status may come from a local entry under the git root's key while the terminal runs `claude mcp remove --scope local` in the subfolder; if Claude keys by working folder the remove misses it and the line stays "out of date". Tie-break between folder and git-root keys is "object order", which is ambiguous.
**Suggested fix:** Return the matched raw key; open the Claude terminal with that key's folder as cwd; the folder key wins over the git-root key.
**Resolution:** `ClaudeRead.localKey`; folder key wins over git-root key; the Claude terminal cwd is `localKey`'s folder; two-key case is a ponytail. Row 21a. Re-review: "under either keying" was false for a subfolder-keyed entry when Claude keys by git root; claim narrowed and that case added to the ponytail. Second re-review (fresh Opus 5.5) confirmed against the code; closed.

### 12d/F-40 [P2] closed - Windows entries compare paths by exact string

**File:** blueprint/context/current-feature.md:352
**Found:** 2026-12-01 by /audit (scope: current; lens: quality) (found by: opus reviewer)
**Why it matters:** `args` must equal `path.join` output exactly, so a Windows entry with `/` separators or a lowercase drive letter reads as stale right after following the README; the README's single POSIX `~` command is offered for PowerShell too, where 5.1 does not expand `~` for native commands.
**Suggested fix:** Compare `args[0]` (and Codex path strings) through `projectKey`; give PowerShell its own `$HOME\...` form in the README.
**Resolution:** Entry `args` and Codex path strings compared through `projectKey`; literal `~` stays stale (cannot start); README gives a PowerShell `$HOME\...` form. Rows 24a, 28a. Re-review (fresh Opus 5.5) confirmed the spec text against the code; closed.

### 12d/F-41 [P2] closed - Architecture gate step at /complete under-specified

**File:** blueprint/context/current-feature.md:279
**Found:** 2026-12-01 by /audit (scope: current; lens: quality) (found by: opus reviewer)
**Why it matters:** New Runtime-map nodes and edges fail `scripts/check-architecture.mjs` until `diagram.json` and `doc-map.json` cover them and `pnpm architecture:render` runs (network + local Chrome); `architecture:reviewed` alone cannot pass the gate.
**Suggested fix:** Name the `diagram.json` / `doc-map.json` edits, the render (needs network: ask first) and then `architecture:reviewed`.
**Resolution:** Files / areas names the `diagram.json` / `doc-map.json` edits, `pnpm architecture:render` (network fetch pre-approved by Bombic on 2026-12-01; gate stays red if it cannot run), then review and `architecture:reviewed`. Re-review (fresh Opus 5.5) confirmed the spec text against the code; closed.

### 12d/F-42 [P3] closed - Live V-rows written into per-step done-whens

**File:** blueprint/context/current-feature.md:177
**Found:** 2026-12-01 by /audit (scope: current; lens: tests) (found by: opus reviewer)
**Why it matters:** Steps 2 and 3 require V1-V11 at step end, while the Build loop puts V-rows in `/check` with the user's pass; the agent cannot drive sidebar clicks or terminals, so the step cannot close.
**Suggested fix:** Step done-whens = unit rows + `pnpm verify`; V-rows only in `/check`.
**Resolution:** Step done-whens are unit rows + `pnpm verify`; Build loop runs V-rows once in `/check`. Re-review (fresh Opus 5.5) confirmed the spec text against the code; closed.

### 12d/F-43 [P3] closed - Rule 07 note contradicts agentSkill's bundled read

**File:** blueprint/context/current-feature.md:158
**Found:** 2026-12-01 by /audit (scope: current; lens: quality) (found by: opus reviewer)
**Why it matters:** Step 2 keeps the bundled skill read on `vscode.workspace.fs` (`agentSkill.ts:47`) while Step 4 drops `agentSkill.ts` from the rule 07 `vscode.workspace.fs` list.
**Suggested fix:** Move the bundled read to `node:fs` too, so the rule 07 edit is true.
**Resolution:** `agentSkill.ts` reads the bundled skill with `node:fs` `readFile`; it drops every `vscode.workspace.fs` call, so the rule 07 edit is true. Re-review (fresh Opus 5.5) confirmed the spec text against the code; closed.

### 12d/F-44 [P3] closed - New process.cwd spy leaks in artboardTools.contract.test.ts

**File:** blueprint/context/current-feature.md:135
**Found:** 2026-12-01 by /audit (scope: current; lens: tests) (found by: opus reviewer)
**Why it matters:** That file's `afterEach` (line 59) has no `vi.restoreAllMocks()`, so the spy stays active for later tests.
**Suggested fix:** Restore the spy in `try/finally` with `mockRestore()`.
**Resolution:** Step 1 restores the spy with `mockRestore()` in `finally` in `artboardTools.contract.test.ts`. Re-review (fresh Opus 5.5) confirmed the spec text against the code; closed.

### 12d/F-45 [P3] closed - Server and env names retyped instead of imported

**File:** blueprint/context/current-feature.md:333
**Found:** 2026-12-01 by /audit (scope: current; lens: quality) (found by: opus reviewer)
**Why it matters:** Entry checks, the Codex header regex and the commands hard-code `vibeboard` and the env names that `src/mcp/mcpIdentity.ts` owns (rule 04).
**Suggested fix:** Build them from `VIBEBOARD_MCP_SERVER_NAME`, `VIBEBOARD_WORKSPACE_ROOT_ENV`, `VIBEBOARD_WORKSPACE_ROOTS_ENV`.
**Resolution:** Data / contracts "Names": built from `mcpIdentity.ts` constants. Re-review (fresh Opus 5.5) confirmed the spec text against the code; closed.

### 12d/F-46 [P3] closed - README Commands table misses the three new commands

**File:** blueprint/context/current-feature.md:244
**Found:** 2026-12-01 by /audit (scope: current; lens: quality) (found by: opus reviewer)
**Why it matters:** Step 4 adds three palette commands but not their rows in README "## Commands" (README.md:230).
**Suggested fix:** Add the three rows in Step 4.
**Resolution:** Step 4 adds the three README Commands rows. Re-review (fresh Opus 5.5) confirmed the spec text against the code; closed.

### 12d/F-47 [P3] closed - findGitRoot non-ENOENT lstat error rejects the whole refresh

**File:** blueprint/context/current-feature.md:204
**Found:** 2026-12-01 by /audit (scope: current; lens: quality) (found by: opus reviewer)
**Why it matters:** Only a thrown config read becomes `{ failed }`; an EACCES from `exists` rejects the refresh so Codex's status does not update either.
**Suggested fix:** Any throw while reading one agent (config or git root) becomes that agent's `{ failed: readFailureReason(error) }`.
**Resolution:** "Read one agent": `exists` rethrows non-ENOENT; any throw in one agent's read (config or git root) becomes its `{ failed }`. Re-review (fresh Opus 5.5) confirmed the spec text against the code; closed.

### 12d/F-48 [P2] closed - Concurrent home syncs race on writeUtf8's per-pid temp

**File:** blueprint/context/current-feature.md:175
**Found:** 2026-12-01 by /audit re-review (scope: current; lens: quality) (found by: opus re-reviewer)
**Why it matters:** `writeUtf8` names its temp `<file>.<pid>.tmp` (`src/disk/layoutFs.ts:206`); the host has no write queue, and `syncHostRuntime` runs unserialized (activate, trust grant, folder change, `src/extension.ts:81-100`) while Connect awaits its own sync. Two syncs in one pid unlink each other's temp or hit `EEXIST`; on a first install Connect then shows `SERVER_MISSING_MESSAGE` though the copy lands a moment later. `syncAgentSkill` moves to `writeUtf8` too.
**Suggested fix:** Serialize `syncStableServer` and `syncAgentSkill` on module-level chains; add a concurrency row.
**Resolution:** `syncStableServer` and `syncAgentSkill` each run on a module-level chain; row 12e (two concurrent calls, and a call after a rejection). Second re-review (fresh Opus 5.5) confirmed against the code; closed. Its two wording slips (undefined `run`; overview said one chain) fixed after that review.

### 12d/F-49 [P3] closed - Stable-server log lines had two owners

**File:** blueprint/context/current-feature.md:339
**Found:** 2026-12-01 by /audit re-review (scope: current; lens: quality) (found by: opus re-reviewer)
**Why it matters:** Data / contracts put the two log lines in `stableServer.ts`, Messages in `agentConnect.ts`; the owner decides whether they need `@internal`.
**Suggested fix:** One owner: `agentConnect.ts`.
**Resolution:** Both lines live in `agentConnect.ts` (Step 2 list, Data / contracts, Messages); `stableServer.ts` imports them, so no `@internal`. Second re-review (fresh Opus 5.5) confirmed against the code; closed.

### 12d/F-50 [P3] closed - PowerShell may drop `--` before npm .ps1 shims

**File:** blueprint/context/current-feature.md:470
**Found:** 2026-12-01 by /audit re-review (scope: current; lens: quality) (found by: opus re-reviewer, listed unverified)
**Why it matters:** If PowerShell swallows `--` for `claude.ps1` / `codex.ps1`, the typed commands and the README PowerShell commands fail on Windows.
**Suggested fix:** Mark it as a ponytail and add a Windows V-row.
**Resolution:** `connectCommand` ponytail names the risk and its upgrade path; V12 checks it on Windows where available. Second re-review (fresh Opus 5.5) confirmed against the code; closed.

### 12d/F-51 [P2] closed - Every window focus re-reads and parses ~/.claude.json

**File:** src/host/agentConnectView.ts:100
**Found:** 2026-12-01 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** `refreshAgentConnect` runs on each window focus and parses the whole Claude config on the extension host thread; heavy users' files reach many MB (rule 07: no sync CPU on the host thread). The spec's own `ponytail:` for it was also missing.
**Suggested fix:** Cache the last read per config path, keyed by `stat` `mtimeMs` and `size` (and the project root for Claude); skip read and parse when unchanged.
**Resolution:** `createReadCache` (`agentConnect.ts`) keeps one read per agent keyed by config `stat` mtime + size, project root and home; a failed read is never kept; `readAgent` goes through it. Unit test added. Spec Notes updated. pnpm verify green (1071 tests). Fresh dual re-review (Opus 5.5 breaker, Sonnet 5.5 literalist) confirmed against the code; closed.

### 12d/F-52 [P3] closed - Never-downgrade and CLI-detection ceilings carry no ponytail; versions can race across editors

**File:** src/host/stableServer.ts:60
**Found:** 2026-12-01 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** Spec D2 and D3 name ceilings (an intentional rollback keeps the newer copy; two editors racing can leave older bytes under a newer `version` until the newer editor's next sync; a CLI reached only through an alias, or installed after the editor started, reads as missing). The code marks neither, so the next reader cannot see them.
**Suggested fix:** `ponytail:` comments at the version gate and at `cliStatus`, each naming the ceiling and upgrade path.
**Resolution:** `ponytail:` at the D2 version gate (rollback keeps the newer copy; cross-process race repaired by the newer editor's next sync) and at `cliStatus` (alias / late install reads missing; upgrade: ask the login shell). pnpm verify green (1071 tests). Fresh dual re-review (Opus 5.5 breaker, Sonnet 5.5 literalist) confirmed against the code; closed.

### 12d/F-53 [P3] closed - A symlink below ~/.vibeboard/server is written through, or reads as a missing server

**File:** src/host/stableServer.ts:48
**Found:** 2026-12-01 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** Only `~/.vibeboard` and `~/.vibeboard/server` are lstat'd: a linked `dist/` or `skills/vibeboard/` makes `ensureDir` / `writeUtf8` write into the link's target; a linked `dist/mcp.cjs` makes the sync reject and Connect show `SERVER_MISSING_MESSAGE` although a server is there.
**Suggested fix:** lstat every level from `~/.vibeboard` down to each target file; any link → log the symlink line and leave the copy alone. Connect counts a linked `mcp.cjs` as present.
**Resolution:** `syncStableServer` lstats every level from `~/.vibeboard` to each target file and logs the (reworded) symlink line on any link; Connect counts a linked `mcp.cjs` as present. Test added for a linked `server/dist`. Spec Messages updated. pnpm verify green (1071 tests). Fresh dual re-review (Opus 5.5 breaker, Sonnet 5.5 literalist) confirmed against the code; closed.

### 12d/F-54 [P3] closed - A deleted start folder gives a generic error instead of NO_WORKSPACE

**File:** src/mcp/resolveWorkspaceRoot.ts:128
**Found:** 2026-12-01 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** `process.cwd()` throws `ENOENT` when the folder the agent started in was removed (a deleted worktree); that plain `Error` is not a `VibeboardError`, so the agent gets a generic failure without the "start the agent in the project folder" hint.
**Suggested fix:** Read `process.cwd()` in a try; on a throw pass `''`, which the relative-path rule turns into `NO_FALLBACK_FOLDER_MESSAGE`.
**Resolution:** `currentFolder()` reads `process.cwd()` in a try and passes `''` on a throw, reaching `NO_FALLBACK_FOLDER_MESSAGE`. Contract test added (cwd throws ENOENT → NO_WORKSPACE with the message). pnpm verify green (1071 tests). Fresh dual re-review (Opus 5.5 breaker, Sonnet 5.5 literalist) confirmed against the code; closed.

### 12d/F-55 [P3] closed - Working-folder rung can put designs in a GUI client's versioned install folder

**File:** src/mcp/resolveWorkspaceRoot.ts:58
**Found:** 2026-12-01 by /audit (scope: current; lenses: all) (found by: breaker; client behavior unverified)
**Why it matters:** A hand-added entry without env for a GUI client lacking roots that starts servers in its own versioned folder writes `.vibeboard/` there; the next client update deletes the designs. The `ponytail:` names the folder but not the loss; the README does not warn.
**Suggested fix:** Name the loss in the `ponytail:` and tell GUI-client users in the README to set `VIBEBOARD_WORKSPACE_ROOT` (Copy MCP setup already does).
**Resolution:** `ponytail:` names the loss in a versioned install folder; README "How the server finds your workspace" tells GUI-client users to set `VIBEBOARD_WORKSPACE_ROOT` (Copy MCP setup includes it). pnpm verify green (1071 tests). Fresh dual re-review (Opus 5.5 breaker, Sonnet 5.5 literalist) confirmed against the code; closed.

### 12d/F-56 [P3] closed - NO_FALLBACK_FOLDER_MESSAGE retyped in the test

**File:** src/mcp/resolveWorkspaceRoot.ts:29
**Found:** 2026-12-01 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The test copies the whole message string, so code and test can drift silently.
**Suggested fix:** Export it with `/** @internal */` and import it in the test.
**Resolution:** Exported with `/** @internal */`; the test imports it. pnpm verify green (1071 tests). Fresh dual re-review (Opus 5.5 breaker, Sonnet 5.5 literalist) confirmed against the code; closed.

### 12d/F-57 [P3] closed - Row 17 misses the VIBEBOARD_WORKSPACE_ROOTS case; tests retype env names

**File:** src/host/agentConnect.test.ts:90
**Found:** 2026-12-01 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Deleting the ROOTS half of the current-entry env check fails no test. Tests retype `'VIBEBOARD_WORKSPACE_ROOT'` instead of importing it.
**Suggested fix:** Add a ROOTS case to row 17; import the env names from `mcpIdentity.ts`.
**Resolution:** Row 17 loops over both env names; tests import the env names from `mcpIdentity.ts`. pnpm verify green (1071 tests). Fresh dual re-review (Opus 5.5 breaker, Sonnet 5.5 literalist) confirmed against the code; closed.

### 12d/F-58 [P3] closed - stableServerRoot uncatalogued; 'server' retyped; syncAgentSkill rewrite untested

**File:** src/host/stableServer.ts:22
**Found:** 2026-12-01 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** `homeRelative` retypes the `server` segment `STABLE_SERVER_SEGMENTS` owns; `stableServerRoot` is missing from the rule 05 catalog; the rewritten `syncAgentSkill` (atomic write, serialized chain, symlink skip) has no runnable check (rule 03).
**Suggested fix:** Derive `homeRelative` from the segments; add `stableServerRoot` to the catalog; one small `agentSkill.test.ts` (copy, unchanged skip, symlink skip).
**Resolution:** `homeRelative` derives from `STABLE_SERVER_SEGMENTS` (now exported); `stableServerRoot`, `STABLE_SERVER_SEGMENTS` and `createReadCache` added to the rule 05 catalog; new `agentSkill.test.ts` (copy, concurrent calls, unchanged skip, symlink skip) via an optional `home` arg. pnpm verify green (1071 tests). Fresh dual re-review (Opus 5.5 breaker, Sonnet 5.5 literalist) confirmed against the code; closed.

### 12d/F-59 [P3] closed - A dangling mcp.cjs symlink counts as an installed server

**File:** src/host/agentConnectView.ts:272
**Found:** 2026-12-01 by /audit re-review (scope: current; lenses: all) (found by: both)
**Why it matters:** After the F-53 repair Connect used `lstat`, so a link to a deleted build read as present and Connect typed a command to a dead path instead of showing `SERVER_MISSING_MESSAGE`.
**Suggested fix:** Check with `stat` (follows the link) and require a file.
**Resolution:** `serverExists` = `stat(serverPath)` is a file; any stat error reads as missing. Spec Step 3 updated. Fresh Opus 5.5 re-review confirmed against the code; closed.

### 12d/F-60 [P3] closed - Claude's one-arg guard has no test

**File:** src/host/agentConnect.ts:155
**Found:** 2026-12-01 by /audit re-review (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Deleting `args.length === 1` fails no test.
**Suggested fix:** A wrong-shape case with two args.
**Resolution:** `entry([STABLE, 'extra'])` → `stale` added to the wrong-shape test. Fresh Opus 5.5 re-review confirmed against the code; closed.

### 12d/F-61 [P3] closed - agentSkill's file-level symlink guard has no test

**File:** src/host/agentSkill.ts:31
**Found:** 2026-12-01 by /audit re-review (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Only a linked folder is tested; deleting the `SKILL.md` link check fails nothing.
**Suggested fix:** A test with a linked `SKILL.md`.
**Resolution:** Test added: the user's linked file keeps its bytes and the symlink line is logged. Fresh Opus 5.5 re-review confirmed against the code; closed.

### 12d/F-62 [P3] closed - Spec Step 3 text stale after F-51 / F-53

**File:** blueprint/context/current-feature.md:278
**Found:** 2026-12-01 by /audit re-review (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Step 3 still said `serverExists` is `layoutEntryKind(...) === 'file'` and never named `createReadCache`.
**Suggested fix:** Patch both spots.
**Resolution:** Step 3's Connect and "Read one agent" bullets now name the `stat` check and `createReadCache`. Fresh Opus 5.5 re-review confirmed against the code; closed.

### 12d/F-63 [P3] closed - A throwing homedir() default would wedge the skill-sync chain

**File:** src/host/agentSkill.ts:21
**Found:** 2026-12-01 by /audit re-review (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The `home = homedir()` default ran outside the `try`; a throw would leave `running` rejected and block every later sync.
**Suggested fix:** Resolve the home inside the `try`.
**Resolution:** `home ?? homedir()` now runs inside the `try`. Fresh Opus 5.5 re-review confirmed against the code; closed.

### 12d/F-65 [P3] closed - Skill-sync symlink log names the folder when only SKILL.md is linked

**File:** src/host/agentSkill.ts:34
**Found:** 2026-12-01 by /audit re-review (scope: current; lenses: all) (found by: opus re-reviewer)
**Why it matters:** A user whose `SKILL.md` alone is a link is pointed at the wrong path.
**Suggested fix:** Name both in the line.
**Resolution:** Line now reads `agentSkill.sync: ~/.cursor/skills/vibeboard (or its SKILL.md) is a symlink; leaving it unchanged.`; both test expectations follow. Fresh Opus 5.5 re-review confirmed against the code; closed.

## Independent review

**Status:** passed
**Target commit:** 4aca5cc039b5924507adb3122220d9f702b773c8
**Base commit:** e01dc664ec1c08ea113a6f361fb5c64581002798
**Base ref:** refs/heads/main
**Spec hash:** 0a554662919c866c5f794e6d50b6be4614bea0bfcf1a641de95fdfd415dd266b
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-opus-5-5
**Requested execution:** automatic
**Requested at:** 2026-12-02T09:26:37Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-opus-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-02T09:33:30Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Commands

- `git rev-parse HEAD`, `git merge-base main HEAD`, `shasum -a 256 blueprint/context/current-feature.md`, `git status --porcelain`: pass (HEAD, merge base and spec hash match the request; only `blueprint/context/review.md` differed)
- `pnpm verify` (first run): fail (one timeout in `src/webview/frame/selectorMatch.oracle.test.ts`, outside the delta; recorded as F-66)
- `pnpm exec vp test src/webview/frame/selectorMatch.oracle.test.ts`: pass (alone, about 1 s)
- `pnpm verify` (rerun): pass (vp check, agent rules, architecture gate, knip, knip --production, svelte-check, tsc, 84 files / 1072 tests, vp pack, webview build)
- Probe: built `dist/mcp.js` copied to a temp HOME as `.vibeboard/server/dist/mcp.cjs` beside a `{"type":"module"}` `package.json`, started over stdio with a client without roots and no workspace env: pass (`initialize` answered, `set_artboard` wrote `.vibeboard/` in the start folder, stderr `from working folder`)
- Probe: same server started in the temp HOME, and via a symlinked HOME path: pass (`NO_WORKSPACE` with `NO_FALLBACK_FOLDER_MESSAGE`, nothing written)
- `grep` of `dist/mcp.js` for non-builtin `require(`: pass (only ajv codegen template strings; the bundle is self-contained, so the home copy runs without `node_modules`)

### Evidence

- Terminal command construction (`src/host/agentConnect.ts` `terminalPathArg`, `connectCommand`): the only variable text typed is the home-derived server path, single-quoted and refused when it holds `'`, the PowerShell quote marks or any `\p{Cc}` / U+2028 / U+2029; scopes are fixed literals; the workspace folder is passed only as the terminal `cwd`, never typed; `sendText(..., false)` never runs it. No injection path found for POSIX shells or PowerShell (fish and cmd.exe ceilings carry ponytails).
- Home writes (`src/host/stableServer.ts`): lstat symlink check at every level from `~/.vibeboard` to each target (tests cover the root, `~/.vibeboard` and a below-root `dist` link), never over a newer `version`, per-file temp-then-rename via `layoutFs.writeUtf8`, `version` written last, one in-process queue; `agentSkill.ts` moved to the same helpers on its own chain (different files, no temp collision).
- MCP root fallback (`src/mcp/resolveWorkspaceRoot.ts`): editor registrations always pass `VIBEBOARD_WORKSPACE_ROOTS` as a JSON array (`src/mcp/registerVibeboardMcp.ts:40`), so Cursor and VS Code never reach the cwd rung (`[]` still throws the default `NoWorkspaceError`); malformed ROOTS stays authored; home (realpath) and filesystem roots are refused; a deleted cwd maps to the fallback message.
- Disk guard: `classifyFolder` / `legacyRootEntries` only consider `PAGE_ENTRIES`, so `.vibeboard/server/` is never migrated or moved (row 7 test in `src/disk/openPage.test.ts`).
- Spec conformance: welcome `when` / `contents`, every message constant, both skill prose lines, command ids, `connectCommand` strings and the refusal order match `blueprint/context/current-feature.md` verbatim; rules 05 / 07, README and CHANGELOG updated as Step 4 lists.
- Performance: refresh runs per focus / view show / connect-terminal command; the config parse is cached by `stat` mtime+size, project root and home; the PATH scan is `access`+`stat` only, no process spawned; the 1.3 MB server copy is compared as text once per activation or Connect.
- Tests: no focused or skipped tests in the delta; the pure rules (`agentConnect.ts`), the sync (`stableServer.ts`), the skill sync and the fallback rungs plus their MCP wiring have direct tests with exact assertions.

### Findings

- F-66 [P3] unverified (outside the delta: the oracle property test timed out once under full parallel load)
- No new finding in the 12d delta; no P0 or P1 is `open` or `fixed`.

### Remaining risk

- `/check` and the live V-rows (V1-V11: sidebar clicks, connect terminal, shell-integration refresh, real Claude Code and Codex CLIs, Cursor relaunch from the Dock) were not run: Check was not required and they need the Extension Development Host or the user.
- `src/host/agentConnectView.ts` (the `vscode` shell: refresh generation, Connect sequencing, read cache key) has no unit test; only the V-rows cover it.
- Claude Code's local-scope keying and Codex's TOML shape rest on the spec's 2026-12-01 probes and source reading; not re-probed here (no writes to the real `~/.claude.json` or `~/.codex` allowed). Codex is not installed on this machine.
- Windows, fish and cmd.exe behavior unverified (ponytails in code; F-64 lead stays open).
- `pnpm test:browser` and `pnpm gallery`: not run (excluded by the review brief; the delta has no webview change).
- `pnpm verify` needed one rerun after a timeout outside the delta (F-66).

## Try it now

Install this build in Cursor and look at the sidebar (no Cursor quit needed; a window reload restarts the extension host):

```sh
pnpm vsix
```

Then in Cursor: **Extensions: Install from VSIX...** on `vibeboard-0.5.0.vsix`, **Developer: Reload Window**, open the Vibeboard sidebar.

Expected: `~/.vibeboard/server/` holds `dist/mcp.cjs`, `skills/vibeboard/SKILL.md` and `version`. Under the connection line the sidebar shows one of "Claude Code found." with **Connect Claude Code**, "Claude Code: the Vibeboard entry is out of date." with **Reconnect Claude Code** (your README hand-setup entry), or "Claude Code: set up for Vibeboard.", the same kind of line for Codex, then **Copy MCP setup**. Clicking Connect or Reconnect opens a terminal with the `claude mcp ...` command typed but not run. Wrong: no agent lines, a command that runs by itself, or an empty `~/.vibeboard/server/`.

This proves: the stable server copy is written on activate and the sidebar reads each agent's entry and offers the matching connect action.
