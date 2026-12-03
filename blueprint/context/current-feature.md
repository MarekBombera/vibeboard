# Feature: More agents

**From build-plan:** feature 12e
**Build attempt:** 1
**Status:** reviewed (`/feature-review` 2026-12-02, both NEEDS-FIXES; rewritten by `/feature-review-fix`)
**Branch:** feature/more-agents

## Goal

Give five more agent CLIs the 12d one-click Connect / Reconnect: **Gemini CLI**, **GitHub Copilot
CLI**, **Qwen Code**, **OpenCode** and **Grok Build CLI** (`grok`, the terminal half of Grok
Build; this spec's name for what build-plan 12e calls "Grok Build TUI"). Same contract as 12d:
Connect opens a terminal in the folder with the agent's own `mcp add` command typed in; the user
presses Enter. The extension never writes an agent config. The sidebar reads each agent's config
file (read only) to show "set up", "out of date" or a Connect button. The entry points at the
stable copy `~/.vibeboard/server/dist/mcp.cjs` and names no folder.

Also confirm the extension still registers its MCP server in **Grok Build desktop**: Cursor was
renamed Grok Build on 2026-11-30 and its Agents Window was rewritten. This is a live check (V6,
Bombic's own), not new code; a break becomes a `/fix`.

Sources: build-plan 12e (added 2026-12-02 on Bombic's call, after 12d landed; the sidebar redesign
moved to 12f). Research 2026-12-02 (web docs and `npm view`, nothing probed):

- Gemini CLI: npm `@google/gemini-cli` (0.72.0 on 2026-12-02, bin `gemini`).
  `gemini mcp add [--scope user|project] <name> <command> [args...]`, default scope `project`;
  user file `~/.gemini/settings.json`, key `mcpServers.<name>` (`command`, `args`, `env`, `cwd`).
  Its client declares `roots: { listChanged: true }` (`packages/core/src/tools/mcp-client.ts`).
  https://github.com/google-gemini/gemini-cli (docs/tools/mcp-server.md).
- Copilot CLI: npm `@github/copilot` (1.0.118, bin `copilot`, an npm loader).
  `copilot mcp add <name> -- <command> [args...]`, writes the user file
  `~/.copilot/mcp-config.json`, key `mcpServers.<name>` (`type: "local"`, `command`, `args`).
  Roots unknown.
  https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers
- Qwen Code: npm `@qwen-code/qwen-code` (0.29.2, bin `qwen`), a Gemini CLI fork;
  `qwen mcp add --scope user <name> <command> [args...]`, file `~/.qwen/settings.json`, key
  `mcpServers`. Roots unknown. https://qwenlm.github.io/qwen-code-docs/en/users/features/mcp/
- OpenCode: npm `opencode-ai` (1.19.6, bin `opencode`, a native binary fetched by the package).
  `opencode mcp add <name> --global -- <command> [args...]` appears only in its v2 docs; older
  releases prompt interactively. Config JSONC, `mcp.<name> = { type: "local", command: [..] }`,
  global path believed `~/.config/opencode/opencode.json`. Roots unknown.
  https://opencode.ai/docs/mcp-servers/
- Grok Build CLI: official installer `curl -fsSL https://x.ai/cli/install.sh | bash` (Windows:
  `irm https://x.ai/cli/install.ps1 | iex`). `grok mcp add <name> -- <command> [args...]`, default
  scope user, file `~/.grok/config.toml`, table `[mcp_servers.<name>]` (`command`, `args`), the
  Codex shape. `--scope project` writes `.grok/config.toml`. Third-party guides say Grok also loads
  MCP servers from `~/.claude.json`, `.cursor/mcp.json` and `.mcp.json`. Roots unknown.
  https://docs.x.ai/build/features/mcp-servers
- Grok Build rebrand: https://www.techrepublic.com/article/news-cursor-grok-build-changes-existing-users/

None of the five CLIs is installed on this machine; Step 1 probes each before any code relies on
it. Bombic approved the Step 1 installs in chat on 2026-12-02 (scratch prefix, scratch `HOME`,
never the real home, never a global install).

## In scope

- Step 1 fact probes for the five CLIs (exact add / remove syntax, written file and shape, env
  override for the config folder, comments in JSON configs, MCP roots reply and server `cwd`).
- One agent table that both the rules module and the view read; Claude Code and Codex move into it
  with no behavior change.
- Entry readers for the new config shapes: `mcpServers` JSON (Gemini, Qwen, Copilot), OpenCode's
  `mcp` JSONC, and Grok's TOML through the Codex reader.
- Connect commands, sidebar lines and context keys for every kept agent.
- Linux, macOS and Windows: Step 1 probes on macOS and in a Linux Docker container; Step 5 adds a
  permanent GitHub Actions check that runs every agent's real Connect command on all three (D7).
- README, CHANGELOG, rules 05 and 07.

## Out of scope

- Writing any agent config, or one-click for agents without a non-interactive `mcp add` (Amp,
  Kiro, Kilo, Zed, Windsurf, Roo Code, Cline): they keep **Copy MCP setup**.
- Project-scope entries for the five new agents (`.gemini/settings.json`, `.qwen/settings.json`,
  `.mcp.json` / `.github/mcp.json` for Copilot, a project `opencode.json`, `.grok/config.toml`):
  not read, not removed. Ponytail, see D3.
- Logging in to any CLI during Step 1 or in Actions (no OAuth, no API key, nothing in the
  keychain).
- `cmd.exe` as the connect terminal (12d ponytail: `; ` does not chain there); VS Code's Windows
  default is PowerShell.
- Gemini Code Assist in VS Code (may share `~/.gemini/settings.json`; unverified).
- Code changes for Grok Build desktop (only the V6 check), the sidebar's look (12f), a release.

## Build loop

Per config: `workflow.stepReview` is `feature` (one review of the whole feature after the last
step) and `workflow.checkpointCommits` is `disabled` (no commits until `/complete`). For each step:
build it, run `pnpm test <file>` while iterating, then `pnpm verify` at the step's end. No browser
tests: the sidebar, terminal and agent CLIs are outside the webview Playwright drives. The V-rows
under Testing run once after the last step in `/check`: agent-run first, the user only for what an
agent cannot drive (sidebar clicks, logged-in CLIs, Grok Build desktop).

Step 2 needs no probe data and may run before or alongside Step 1. Steps 3-5 wait for Step 1.
Step 5's first Actions run needs a push of `feature/more-agents`, which needs Bombic's separate yes
in chat at that moment; until then Step 5 runs only in Docker and on macOS.

## Build steps

- [ ] **Step 1. Probe the five CLIs.**
  Setup (all under one scratch folder `$S` in the session scratchpad, never the repo):
  - Install: `npm install --prefix "$S/prefix" <package>@<version>` for the four npm packages above,
    each pinned to the version `npm view` shows that day. Grok: download `install.sh` to `$S`, read
    it, then run it with the scratch env below; stop and ask Bombic if it writes outside `$HOME`.
  - Run every install and probe under `env -i` with only `HOME=$S/home`,
    `PATH=$S/prefix/bin:<node's bin folder>:/usr/bin:/bin`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`,
    `XDG_CACHE_HOME`, `XDG_STATE_HOME` under `$S/home`, `npm_config_cache=$S/npm-cache`, and `TERM`.
    No login step of any kind.
  - Before the first install and after each CLI, record the mtimes of the real `~/.gemini`,
    `~/.copilot`, `~/.qwen`, `~/.config/opencode`, `~/.grok`, `~/.claude.json` and
    `~/.codex/config.toml` (missing is fine); any change stops Step 1 and is reported.
  - A probe server: a short Node stdio MCP server in `$S` that logs to a file its `initialize`
    params, its `process.cwd()`, and the client's reply to a `roots/list` request it sends after
    `initialized` (or the error / a 5 s timeout).

  - Linux: the same probes in a throwaway `node:22` Docker container (start Docker Desktop if it
    is not running; mount only `$S`, never the home folder). Record any fact that differs from
    macOS in the table cell (for example `macOS: …; Linux: …`).

  For each CLI, fill the Data / contracts table, replacing every "probe" cell:
  1. Version probed (`<cli> --version`).
  2. The exact non-interactive add that writes a **user-scope** stdio entry `vibeboard` →
     `node <path>`. Try without `--` first and keep that form when it writes the right entry (D5).
     When `--` is required, record it and also try `'--'` (quoted): keep `'--'` when it writes the
     same entry (D5). Note from the docs whether Windows installs an npm `.ps1` shim or a native
     binary; Step 5's Windows run confirms it.
  3. The file and exact JSON / TOML shape it wrote, and whether `env` / `environment` / `cwd` keys
     appear.
  4. The remove command for that entry, targeting the same user scope as the add (scope flag
     included when the CLI has scopes); what remove prints and its exit status when no entry
     exists; and whether add over an existing entry fails or replaces. Run the full typed form
     `remove; add` once with and once without an existing entry and record the resulting file.
  5. The env variable that moves its config folder, if any (as `CLAUDE_CONFIG_DIR`, `CODEX_HOME`),
     and for OpenCode: every global file name it reads, which wins when several exist, which one
     `mcp add` writes, and whether `XDG_CONFIG_HOME` / `OPENCODE_CONFIG` move it.
  6. For JSON configs: whether the CLI itself accepts `//` and `/* */` comments and trailing commas
     in that file.
  7. Roots and start folder: run the CLI's `mcp list` (or its doctor / health check) from a project
     folder `$S/proj` against the probe server; record whether `capabilities.roots` is declared,
     the `roots/list` reply, and the server's `cwd`. A value that cannot be observed without a login
     is recorded as `unknown (needs login)`.
  8. Grok only: whether a `vibeboard` entry in `$HOME/.claude.json` also shows in `grok mcp list`,
     and which one wins when both exist.

  Classify each agent from items 7:
  - **roots**: `roots/list` returned `$S/proj`.
  - **cwd**: no usable roots, and the server's `cwd` was `$S/proj`.
  - **unknown**: not observable without a login. Kept, treated as no roots; V4 must show the
    project folder before `/complete`, or the agent is dropped then.

  Drop an agent from 12e (it keeps Copy MCP setup) when: it has no non-interactive user-scope add
  in the probed release; or its server starts in a folder other than the launch folder with no
  usable roots; or (Grok) its written shape does not match the Codex header and block rules: in
  that last case stop and ask Bombic (extend `tomlEntryFromText`, or drop Grok). Record each drop
  and why here and in the Notion note at `/complete`. If all five drop, stop and ask Bombic before
  Step 3.
  **Done when:** the table has no "probe" cell for any kept agent (`unknown (needs login)` is
  allowed only in the roots column), the dropped list (possibly empty) is recorded, and the real
  config mtimes are unchanged. No product code changes in this step.

- [ ] **Step 2. One agent table, no behavior change.**
  `agentConnect.ts` gains `AGENT_SPECS: Record<ConnectAgent, AgentSpec>` with two records,
  `claude` and `codex`; `ConnectAgent` stays `'claude' | 'codex'` and grows in Step 4. `AgentSpec`
  fields: `label`, `cliName`, `commandId`, `configPath({ env, home })`, `entryContextKey`,
  `cliContextKey`, `terminalName` (always `Vibeboard: Connect <label>`), `format`
  (`'claude' | 'toml'` now; Step 3 adds `'mcpServersJson'`, `'mcpServersJsonc'`, `'opencodeJsonc'`)
  and `command({ status, scopes, pathArg })`. Claude Code and Codex keep their context key names,
  command ids and strings. `claudeConfigPath`, `codexConfigPath` and `connectCommand` become those
  records' fields. `AGENT_LABEL`, the view's `AGENTS` and the `'claude' | 'codex'` `name` union of
  `findOnPath` go away (`name: string`).
  New `src/host/agentEntries.ts` takes the entry readers out of `agentConnect.ts`, unchanged:
  `claudeEntryFromText`, `codexEntryFromText` renamed `tomlEntryFromText`, `findProjectRoot`,
  `projectKey` (still exported), `stdioEntrySchema`, `isStablePath`, `claudeEntryStatus`,
  `vibeboardEntry`, `CODEX_HEADER`, `CODEX_SUBTABLE_PREFIXES`, `TOML_STRING`, `tomlStrings`, and the
  types `EntryStatus`, `ClaudeRead`, `CodexRead` (renamed `TomlRead`), `ClaudeScope`, `EntryKind`.
  Dependency direction: `agentEntries.ts` imports values (`stableServerPath`, the `mcpIdentity`
  constants) and never imports from the view; `agentConnect.ts` imports only types from
  `agentEntries.ts`. Their tests move to `agentEntries.test.ts`.
  `agentConnectView.ts` loops over `AGENT_SPECS` in `refreshOnce`, `readAgent`, `cliStatus` and
  command registration instead of naming two agents, and picks the reader by `format`.
  Rule 05 in this step: the agentConnect catalog line names `AGENT_SPECS`; a new `agentEntries`
  line owns the readers (moved off the agentConnect line); `agentEntries` joins the "no `vscode`
  in ..." list.
  **Done when:** the moved Claude / Codex tests keep the same assertions (only imports and file
  location change); `pnpm verify` green; `package.json` unchanged in this step.

- [ ] **Step 3. Readers for the new config shapes.**
  In `agentEntries.ts`, pure and not yet wired:
  - `stripJsonComments(text)`: drops a leading UTF-8 BOM; removes `//` line and `/* */` block
    comments outside strings and a comma directly before `}` or `]` (whitespace and comments
    between allowed), keeping string contents (escaped quotes, `//` inside a URL) byte for byte.
    Nothing else is changed: a comma anywhere else, single quotes or unquoted keys still fail
    `JSON.parse` (D4).
  - `mcpServersEntryFromText({ text, home, jsonc })` for Gemini, Qwen and Copilot (`jsonc` true for
    the `'mcpServersJsonc'` format, which Step 1 item 6 picks per agent; the BOM is always
    dropped): `none` when the file is missing or has no `mcpServers.vibeboard`, or the root is not
    a record; `{ failed }` on an empty or unparsable file (as Claude). Otherwise the entry is
    checked with its own schema `{ command: string, args: string[], env?: Record<string, string>,
    cwd?: string }` (no `type` check: Copilot writes `type: "local"`; other keys such as `tools`
    and `trust` ignored). `current` only when the schema parses, `args` is exactly one string that
    is the stable path (`isStablePath`), `env` has no `VIBEBOARD_WORKSPACE_ROOT(S)` key, and `cwd`
    is absent or empty; anything else, including a `vibeboard` value that is not a record
    (`null`, a string) or a `url`-only entry, is `stale`. `command` is not checked (a user may name
    an absolute `node`).
  - `opencodeEntryFromText({ text, home })`: always JSONC; entry `mcp.vibeboard`; `current` only
    when `command` is a two-string array whose second item is the stable path and `environment`
    has no folder key; else `stale`. `enabled` is ignored on purpose (as the Codex reader ignores
    it: an entry the user switched off stays theirs).
  - Grok reads through `tomlEntryFromText` unchanged: like Codex it never returns `failed` (an
    empty file reads `none`).
  **Done when:** U1-U4 pass; `pnpm verify` green.

- [ ] **Step 4. Records, commands, sidebar lines, docs.**
  - `AGENT_SPECS` gains one record per kept agent, each complete at once (`configPath` from Step 1
    item 5: env override first, else the home default; `format`; `command`). Ids and literals:

    | id | commandId | entryContextKey | cliContextKey |
    | --- | --- | --- | --- |
    | gemini | `vibeboard.connectGemini` | `vibeboard.geminiEntry` | `vibeboard.geminiCli` |
    | copilot | `vibeboard.connectCopilot` | `vibeboard.copilotEntry` | `vibeboard.copilotCli` |
    | qwen | `vibeboard.connectQwen` | `vibeboard.qwenEntry` | `vibeboard.qwenCli` |
    | opencode | `vibeboard.connectOpenCode` | `vibeboard.opencodeEntry` | `vibeboard.opencodeCli` |
    | grok | `vibeboard.connectGrok` | `vibeboard.grokEntry` | `vibeboard.grokCli` |

    The command id is camel-cased (`connectOpenCode`); the context keys use the lower-case id.
  - `commandIds.ts`: the five command ids; registered by the view's loop.
  - `package.json` `commands`: titles `Connect Gemini CLI`, `Connect Copilot CLI`,
    `Connect Qwen Code`, `Connect OpenCode`, `Connect Grok Build CLI` (category Vibeboard).
  - `viewsWelcome` on `vibeboard.home`, after the Codex lines and before "Other agents", in the
    agent order above, three entries per new agent (no "CLI not found" line, D2), each `when`
    starting `workspaceFolderCount > 0 && isWorkspaceTrusted && `:
    - `<entryKey> == none && <cliKey> == found`: `<Label> found.\n[Connect <Label>](command:<id>)`
    - `<entryKey> == stale`: `<Label>: the Vibeboard entry is out of date.\n[Reconnect <Label>](command:<id>)`
    - `<entryKey> == current`: `<Label>: set up for Vibeboard.`
  - Each `command` (pure) returns, joined with `; `: the agent's remove when `status` is not `none`,
    then its add, both exactly as Step 1 recorded, with `pathArg` from `terminalPathArg`.
  - `findOnPath`'s ponytail comment states the new cost: one lookup per agent per refresh, seven
    CLIs (up to one `access` per PATH entry per missing CLI, times PATHEXT on Windows).
  - README "Use with any agent": the Connect table row lists all kept agents; one `<details>` per
    new agent with its macOS/Linux and PowerShell add line (PowerShell lines follow D5; Step 5's
    Windows run proves them), and, for every agent not classified
    **roots**, "start it in your project folder"; the env-variable sentence names every override
    Step 1 found; one line says Connect for the new agents is also in the Command Palette when the
    sidebar shows no line (D2); the Commands table gains the new rows. CHANGELOG Unreleased: one
    line. Rule 07 only if a connect note names two agents.
  **Done when:** U5-U9 pass; `pnpm verify` green; every command string in the README's new
  `<details>` blocks equals the table's add / remove cell (checked with a grep per string).

- [ ] **Step 5. Cross-platform live check (Linux, macOS, Windows).**
  - `src/host/agentConnect.live.test.ts` (Vitest, colocated; skipped unless
    `VIBEBOARD_LIVE_AGENTS=1`, so `pnpm test` and `pnpm verify` never run it). It uses the real
    `AGENT_SPECS`, `command` builders and readers, never a copy of their strings. Per run it makes a
    temp home and sets `HOME`, `USERPROFILE` and the `XDG_*` folders to it for every child process
    (safe even if run by hand on a dev machine), places a probe server at that home's
    `stableServerPath`, and makes a temp project folder.
  - Per agent whose CLI is on PATH (every kept agent in CI; a missing one fails the CI run, is
    skipped locally):
    - L1 `none`: type `command({ status: 'none' })` into each shell of the OS, as a script, not
      typed text: `bash` and `zsh` (where present) on Linux and macOS; `pwsh` and Windows PowerShell
      5.1 (`powershell.exe -NoProfile -EncodedCommand`) on Windows. The config then reads
      `current` through the agent's reader.
    - L2 `stale`: write a versioned-path entry with the agent's own `add`, run
      `command({ status: 'stale' })`, read `current`.
    - L3 roots and start folder: run the agent's recorded list / health command with the project
      folder as `cwd`; the probe server's log shows the `roots/list` reply or its `cwd` matching the
      agent's Step 1 class (`roots` or `cwd`; `unknown` is not asserted).
    - L4 Claude Code and Codex get L1 and L2 too (12d strings, now proven on Windows).
  - `.github/workflows/agent-connect.yml`: matrix `ubuntu-latest`, `macos-latest`,
    `windows-latest`; `contents: read`; triggers `workflow_dispatch`, `pull_request` and `push` to
    `main` with a `paths` filter on `src/host/agent*`, `src/host/stableServer*`, `package.json` and
    the workflow itself, and a weekly `schedule` so a CLI update that breaks Connect shows up
    without a code change. Steps: checkout, pnpm install, global install of the kept CLIs (npm
    packages; Grok through its official installer for the OS), then
    `VIBEBOARD_LIVE_AGENTS=1 pnpm exec vp test src/host/agentConnect.live.test.ts`. No secrets, no
    login. Pinned action versions as `verify.yml` pins them.
  - Locally: the same test in a `node:22` Docker container (Linux) and on macOS before the push.
  - `AGENTS.md` Commands and `CONTRIBUTING.md`: one line each naming the workflow and how to run
    the live test.
  - A Windows-only failure is fixed in this step (the command builder, D5, or a Windows
    `configPath`); an agent that cannot work on Windows is dropped from 12e with the reason.
  **Done when:** the live test passes in Docker and on macOS; after Bombic's yes to push, the
  `agent-connect` workflow is green on all three runners; `pnpm verify` green.

## Files / areas

- `src/host/agentConnect.ts` + `.test.ts`, new `src/host/agentEntries.ts` + `.test.ts`,
  `src/host/agentConnectView.ts`, `src/commands/commandIds.ts`, `package.json`.
- `src/host/agentConnect.live.test.ts`, `.github/workflows/agent-connect.yml`.
- `README.md`, `CHANGELOG.md`, `AGENTS.md`, `CONTRIBUTING.md`, `.claude/rules/05-single-job.md`,
  maybe `.claude/rules/07-vscode-extension.md`.
- Unchanged: `stableServer.ts`, `resolveWorkspaceRoot.ts`, `registerVibeboardMcp.ts`,
  `skills/vibeboard/SKILL.md` (no MCP tool, prompt, error code, limit or CSP change).
- At `/complete`: `blueprint/context/system-map.md` (the Connect and AgentConfigs nodes name the
  kept agents and their files), then the architecture gate per `docs/architecture/README.md` (the
  Connect component can now cite `src/host/agentConnectView.ts`, since 12d is on `main`);
  build-plan 12e and `project-overview.md` say "Grok Build CLI" instead of "Grok Build TUI";
  Notion FD2 "Built (12e)" note with the dropped list.

## Data / contracts

Agent table (Step 1 fills every "probe"):

| id | label | CLI | version | user config | add (typed) | remove | roots |
| --- | --- | --- | --- | --- | --- | --- | --- |
| claude | Claude Code | `claude` | 2.1.326 (12d) | `~/.claude.json` (`CLAUDE_CONFIG_DIR`) | `claude mcp add --scope user vibeboard node <p>` | per scope (12d) | roots |
| codex | Codex | `codex` | 12d | `~/.codex/config.toml` (`CODEX_HOME`) | `codex mcp add vibeboard node <p>` | `codex mcp remove vibeboard` | cwd |
| gemini | Gemini CLI | `gemini` | probe | `~/.gemini/settings.json` (env: probe) | `gemini mcp add --scope user vibeboard node <p>` (probe) | probe | probe (declared in source) |
| copilot | Copilot CLI | `copilot` | probe | `~/.copilot/mcp-config.json` (env: probe) | probe (docs: `copilot mcp add vibeboard -- node <p>`) | probe | probe |
| qwen | Qwen Code | `qwen` | probe | `~/.qwen/settings.json` (env: probe) | `qwen mcp add --scope user vibeboard node <p>` (probe) | probe | probe |
| opencode | OpenCode | `opencode` | probe | probe (`~/.config/opencode/opencode.json`?) | probe (v2 docs: `opencode mcp add vibeboard --global -- node <p>`) | probe | probe |
| grok | Grok Build CLI | `grok` | probe | `~/.grok/config.toml` (env: probe) | probe (docs: `grok mcp add vibeboard -- node <p>`) | probe | probe |

`<p>` is `terminalPathArg(stableServerPath(home))`: single-quoted, refused on a quote or control
character (12d, unchanged). Roots values: `roots`, `cwd`, `unknown (needs login)` (Step 1 rules).

Context keys: Claude Code and Codex keep `vibeboard.claudeCodeEntry` / `vibeboard.claudeCodeCli`
and `vibeboard.codexEntry` / `vibeboard.codexCli`. New keys: the Step 4 table (`...Entry`:
`none` | `current` | `stale`; `...Cli`: `found` | `missing`). An entry key stays unset until the
first successful read, as in 12d (no line shows).

Entry status rules (new readers):

- Missing file or no `vibeboard` entry: `none`. JSON readers only: an empty file, or unparsable
  after BOM and comment stripping, is `{ failed }`, logged with `configReadFailedLine` (reason only,
  never contents), key unchanged; Connect refuses with `configReadFailedMessage(agent)` (as 12d).
  The TOML reader (Codex, Grok) never fails.
- `current`: the one server argument is the stable path, no folder env, and (JSON) no `cwd`. Any
  other `vibeboard` entry: `stale`.

Refresh: one `refreshOnce` reads every agent's config (through the existing per-agent
`createReadCache`, keyed by config stamp) and PATH lookup in parallel; triggers unchanged (sync
end, home view shown, window focus, connect terminal end or close).

Messages: the 12d messages are reused; `configReadFailedMessage` and `configReadFailedLine` take
the label from `AGENT_SPECS`. No new user-facing message.

## Testing

Unit (Vitest, colocated):

- U1 `stripJsonComments`: line and block comments removed; `"http://x"`, `"a // b"` and
  `"\"/*\""` kept byte for byte; trailing commas before `}` and `]` removed, a comma inside a
  string kept; a leading BOM dropped; an unterminated block comment leaves text that fails
  `JSON.parse` (reads `failed`).
- U2 `mcpServersEntryFromText`: none (missing file, no entry, non-record root); failed (empty,
  invalid, a comment when `jsonc` is false); current (the Step 1 shape for each of Gemini, Qwen and
  Copilot, including Copilot's `type: "local"`, extra keys ignored); stale (versioned path, two
  args, folder env, non-empty `cwd`, a `null` entry, a `url`-only entry, literal `~`); Windows
  backslashes match.
- U3 `opencodeEntryFromText`: the same four outcomes on the Step 1 OpenCode shape, with comments;
  `enabled: false` on a current entry stays `current`.
- U4 Grok's recorded TOML through `tomlEntryFromText`: none (missing, empty), current, stale.
- U5 every new `configPath` honors its env override (an empty value counts as unset).
- U6 the moved Claude / Codex tests: same assertions, only imports and file location change
  (Step 2).
- U7 each agent's `command`: `none` gives the add only; `stale` / `current` give remove then add,
  joined with `; `; the exact Step 1 strings.
- U8 `AGENT_SPECS` completeness, reading `package.json`: every agent's `commandId` is in
  `contributes.commands`, with a Connect welcome line naming that command, a Reconnect line and a
  "set up" line, whose `when` clauses use its two context keys; Claude Code and Codex still have
  their "CLI not found" line, the new agents none.
- U9 `connectRefusal` and `configReadFailedLine` name each new agent's label.

Live V-rows (`/check`, after Step 4):

- V1 Agent, per kept CLI in the Step 1 scratch env: type the `command` output for `none` into a
  shell, then read the written file through the agent's reader: `current`. Then user (or agent if
  it can drive it): an Extension Development Host started with `HOME` set to the scratch home
  shows "<Label> found.", Connect types exactly that command, and Enter turns the line to "set up
  for Vibeboard." after the terminal ends or closes.
- V2 A hand-made stale entry (versioned path) shows Reconnect; Reconnect types remove then add,
  and the file reads `current` after it runs (agent can run the typed string in the scratch env).
- V3 A JSON config with a comment (where Step 1 found the CLI tolerates it) reads `current`.
- V4 Every kept agent not classified **roots**: started in a project folder, `list_artboards`
  works and `.vibeboard/` appears there; started in home: `NO_WORKSPACE`. For an `unknown` agent
  this needs a logged-in CLI, so the user runs it; a wrong folder drops that agent before
  `/complete`.
- V5 A new agent whose CLI is not on PATH and has no entry shows no line.
- V6 Grok Build desktop (Bombic only): after updating Cursor to Grok Build, the sidebar connection
  line reads "registered", the Agent sees the `vibeboard` tools, and
  `~/.cursor/skills/vibeboard/SKILL.md` is refreshed (or record where Grok Build reads skills now).
  A failure is recorded as a finding for a `/fix`, not fixed in 12e.
- V7 Claude Code and Codex lines and commands behave as in 12d.
- V8 The `agent-connect` workflow run on the pushed branch is green on Ubuntu, macOS and Windows
  (link the run in the `/check` evidence).

## Notes for the AI

- Decisions:
  - **D1** One table (`AGENT_SPECS`) owns every per-agent fact; the view and `package.json`
    follow it, and U8 fails when they drift.
  - **D2** The new agents show a line only when their CLI is on PATH or an entry exists: seven
    "CLI not found" lines would bury the sidebar. Claude Code and Codex keep 12d's "not found"
    line with Install and "connect anyway" (12f may revisit all of this). ponytail: a new agent
    reachable only through a shell alias or a PATH the editor did not inherit shows nothing (the
    palette command still works, and the README says so); a bare-name match can also be an
    unrelated older `grok` or `opencode` binary, which would get an `mcp add` it does not know.
    Upgrade path: a "not found" line or a login-shell lookup (12f).
  - **D3** Project-scope entries of the new agents are not read or removed. ponytail: a stale
    project entry (for example `.gemini/settings.json` in the repo) still wins over the user entry
    Connect adds, while the sidebar says "set up". Upgrade path: read the project file per agent
    and remove it on Reconnect, as Claude's local scope does.
  - **D4** JSONC through a small in-house `stripJsonComments`, no new dependency (rule 03, memory
    `fewer-dependencies`). Not a JSON5 parser: single quotes, unquoted keys and hex numbers read
    `failed`, and Connect then refuses as in 12d. ponytail: a JSON5-only file a lenient CLI
    accepts blocks Connect; upgrade path: type remove then add on a failed read.
  - **D5** No `--` when the CLI accepts the form without it. When it needs one, type `'--'`
    (quoted: bash, zsh and fish read it as `--`; PowerShell passes a quoted token through to an
    npm `.ps1` shim instead of eating it, the 12d failure). ponytail: the PowerShell behavior is
    from documentation, not observed on Windows; upgrade path: a Windows probe.
  - **D7** Linux, macOS and Windows are proven by a permanent `agent-connect` GitHub Actions
    workflow running the real command builders and readers against the real CLIs (Step 5), not
    only by docs. It runs on agent-connect changes and weekly, so CLI drift fails a run instead of
    a user's Connect. ponytail: the sidebar itself (clicks, terminal end, context keys) is proven
    only on macOS by hand (V1); upgrade path: an Extension Host test on a Windows runner.
  - **D6** OpenCode's `configPath` is the one file Step 1 found `mcp add` writes. ponytail: an
    entry in another global file OpenCode also reads (`opencode.jsonc`, `OPENCODE_CONFIG`) is not
    seen and reads `none`; upgrade path: read the candidates in OpenCode's own order.
- Unchanged from 12d: typed, never run (`sendText(…, false)`); the folder is the terminal `cwd`,
  never typed; config contents never logged; one sync before Connect; PATH lookup only (no CLI
  run).
- The README must not claim roots or a flag for an agent that Step 1 did not observe.
- `agentConnect.ts` is 484 lines; moving the readers out keeps each file to one job.

## Open questions

- Push of `feature/more-agents` for Step 5's first Actions run: asked in chat when Step 5 is
  ready (separate yes, per AGENTS.md).
- None blocking. Step 1 does no logins: a roots value it cannot observe is `unknown (needs login)`
  and V4 settles it with Bombic's own logged-in CLI at `/check`. If Bombic would rather approve a
  login in the scratch `HOME` during Step 1 (tokens may still reach the macOS keychain), say so
  before `/implement`.
