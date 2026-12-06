# Feature: More agents

**From build-plan:** feature 12e
**Build attempt:** 1
**Status:** verified (all steps built; `pnpm verify` green; live test green on macOS and Linux Docker; `agent-connect` run 47564626246 green on Ubuntu, macOS and Windows, 2026-12-05)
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
moved to 12f). Step 5 and D7 (cross-platform proof, a permanent `agent-connect` workflow) were
added on 2026-12-03 and their full scope approved by Bombic in chat on 2026-12-05 (three OS
runners, weekly run, Grok's official installer in CI). Research 2026-12-02 (web docs and
`npm view`, nothing probed):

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
never the real home, never a machine-wide global install). Windows facts stay "docs only,
unobserved" until Step 5's Windows runner observes them.

## In scope

- Step 1 fact probes for the five CLIs (exact add / remove / list syntax, written file and shape,
  env override for the config folder, comments in JSON configs, first-run prompts, MCP roots reply
  and server `cwd`, Grok next to a Claude Code entry).
- One agent table that both the rules module and the view read; Claude Code and Codex move into it
  with no behavior change. One reader dispatch (`readEntry`) the view and the live test share.
- Entry readers for the new config shapes: `mcpServers` JSON (Gemini, Qwen, Copilot), OpenCode's
  `mcp` JSONC, and Grok's TOML through the Codex reader.
- Connect commands, sidebar lines and context keys for every kept agent.
- Linux, macOS and Windows: Step 1 probes on macOS and in a Linux Docker container; Step 5 adds a
  live test and a permanent `agent-connect` GitHub Actions workflow that runs every agent's real
  Connect command on all three (D7).
- README, CHANGELOG, AGENTS.md, CONTRIBUTING.md, rules 05 and 07.

## Out of scope

- Writing any agent config, or one-click for agents without a non-interactive `mcp add` (Amp,
  Kiro, Kilo, Zed, Windsurf, Roo Code, Cline): they keep **Copy MCP setup**.
- Project-scope entries for the five new agents (`.gemini/settings.json`, `.qwen/settings.json`,
  `.mcp.json` / `.github/mcp.json` for Copilot, a project `opencode.json`, `.grok/config.toml`,
  and Grok's other project sources `.cursor/mcp.json` and `.mcp.json`): not read, not removed.
  Ponytail, see D3.
- Logging in to any CLI during Step 1 or in Actions (no OAuth, no API key, nothing in the
  keychain, no secrets in the workflow).
- `cmd.exe` as the connect terminal (12d ponytail: `; ` does not chain there); VS Code's Windows
  default is PowerShell.
- Gemini Code Assist in VS Code (may share `~/.gemini/settings.json`; unverified).
- Code changes for Grok Build desktop (only the V6 check), the sidebar's look (12f), a release.

## Build loop

Per config: `workflow.stepReview` is `feature` (one review of the whole feature after the last
step) and `workflow.checkpointCommits` is `disabled` (no commits until `/complete`), with one
exception Bombic approved on 2026-12-05: Step 5 makes one WIP commit on `feature/more-agents`
before its first push, plus one commit per follow-up fix round; `/complete` squashes them all.
For each step: build it, run `pnpm test <file>` while iterating, then `pnpm verify` at the step's
end. No browser tests: the sidebar, terminal and agent CLIs are outside the webview Playwright
drives. The V-rows under Testing run once after Step 5 in `/check`: agent-run first, the user only
for what an agent cannot drive (sidebar clicks, logged-in CLIs, Grok Build desktop).

Step 2 needs no probe data and may run before or alongside Step 1. Steps 3-5 wait for Step 1.

Pushing: when Step 5 passes locally (Docker and macOS), ask Bombic once in chat for the push of
`feature/more-agents`. That one yes covers every push of this branch until the `agent-connect`
workflow is green on all three runners (Windows fix rounds included); it covers no other branch,
no merge and no publish. If Bombic declines, Step 5 is not done and `/complete` is blocked.

## Build steps

- [x] **Step 1. Probe the five CLIs.**
  Setup (all under one scratch folder `$S` in the session scratchpad, never the repo):
  - Install: `npm install -g --prefix "$S/prefix" <package>@<version>` for the four npm packages
    above (a prefix install: bins land in `$S/prefix/bin`; nothing machine-wide), each pinned to
    the version `npm view` shows that day. Grok: download both `install.sh` and `install.ps1` to
    `$S`, read both (Step 5 runs them in CI), then run `install.sh` with the scratch env below;
    stop and ask Bombic if it writes outside `$HOME`. Record where it puts `grok`, whether it can
    pin a version (Step 5 uses that), and add its bin folder to the PATH below.
  - Run every install and probe under `env -i` with only `HOME=$S/home`,
    `PATH=$S/prefix/bin:<Grok's bin folder>:<node's bin folder>:/usr/bin:/bin`, `XDG_CONFIG_HOME`,
    `XDG_DATA_HOME`, `XDG_CACHE_HOME`, `XDG_STATE_HOME` under `$S/home`,
    `npm_config_cache=$S/npm-cache`, and `TERM`. stdin closed for every CLI run. No login step of
    any kind.
  - Before the first install and after each CLI, record the mtimes of the real `~/.gemini`,
    `~/.copilot`, `~/.qwen`, `~/.config/opencode`, `~/.grok`, `~/.claude.json` and
    `~/.codex/config.toml` (missing is fine); any change stops Step 1 and is reported.
  - A probe server: a short dependency-free Node stdio MCP server in `$S` that logs to a file
    beside itself its `initialize` params, its `process.cwd()`, and the client's reply to a
    `roots/list` request it sends after `initialized` (or the error / a 5 s timeout). Step 5 reuses
    its source (see there).
  - Linux: the same probes in a throwaway `node:24` Docker container (start Docker Desktop if it
    is not running; mount only `$S`, never the home folder) with its own prefix and home under
    `$S/linux/` (installs run inside the container; no macOS binary or config is reused). Record
    any fact that differs from macOS in the table cell as `macOS: …; Linux: …` (Step 5 adds
    `; Windows: …`).

  For each CLI, fill the Data / contracts table, replacing every "probe" cell:
  1. Version probed (`<cli> --version`).
  2. The exact non-interactive add that writes a **user-scope** stdio entry `vibeboard` →
     `node <path>`. Try without `--` first and keep that form when it writes the right entry (D5).
     When `--` is required, record it and also try `'--'` (quoted): keep `'--'` when it writes the
     same entry (D5). Note from the docs whether Windows installs an npm `.ps1` shim or a native
     binary (docs only, unobserved; Step 5's Windows run confirms it). Record any first-run prompt
     or download the CLI makes with stdin closed (login, folder trust, telemetry consent, a native
     binary fetched into the home) and whether the add still completes.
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
  7. Roots and start folder: the CLI's `mcp list` (or its doctor / health check), recorded in the
     table's **list** column; run it from a project folder `$S/proj` against the probe server;
     record whether it spawns the server at all without a login, whether `capabilities.roots` is
     declared, the `roots/list` reply, and the server's `cwd`. A value that cannot be observed
     without a login is recorded as `unknown (needs login)`.
  8. Grok only, next to Claude Code (the normal 12d user's setup): with a `vibeboard` entry in
     `$HOME/.claude.json` (written by Claude Code's own 12d add), record whether it shows in
     `grok mcp list` and which wins when both exist; then run Grok's full `remove; add` and record
     whether the add fails ("already exists") and whether the remove edits or deletes the entry in
     `.claude.json` (compare the file bytes). Either one is a collision: stop and ask Bombic
     (drop Grok, or another plan).

  Classify each agent from item 7:
  - **roots**: `roots/list` returned `$S/proj`.
  - **cwd**: no usable roots, and the server's `cwd` was `$S/proj`.
  - **unknown**: not observable without a login. Kept, treated as no roots; V4 must show the
    project folder before `/complete`, or the agent is dropped then.

  Drop an agent from 12e (it keeps Copy MCP setup) when: it has no non-interactive user-scope add
  in the probed release; or its server starts in a folder other than the launch folder with no
  usable roots. Stop and ask Bombic when any kept agent's recorded shape (item 3) would not read
  `current` through its planned Step 3 reader (for Grok: extend `tomlEntryFromText`, or drop; for
  a JSON agent: adjust the reader, or drop), and on a Grok collision (item 8). Record each drop
  and why here and in the Notion note at `/complete`. If all five drop, stop and ask Bombic before
  Step 3.
  **Done when:** the table has no "probe" cell for any kept agent (`unknown (needs login)` is
  allowed only in the roots column), the dropped list (possibly empty) is recorded, and the real
  config mtimes are unchanged. No product code changes in this step.

  **Recorded 2026-12-05** (macOS and `node:24` Linux agree on every fact; full notes in the
  session scratch `RESULTS.md`):
  - Dropped: none. OpenCode kept on Bombic's call (D8).
  - Written shapes: Gemini and Qwen `{ command, args }` (Qwen also adds a root `"$version": 4`);
    Copilot `{ tools: ["*"], type: "local", command, args }` and it rewrites the whole file as
    strict JSON, other entries included; OpenCode `mcp.vibeboard = { type: "local", command:
    ["node", <path>] }`; Grok `[mcp_servers.vibeboard]` with `command`, `args`, `enabled = true`,
    which reads `current` through `tomlEntryFromText` unchanged.
  - Add over an existing entry: Gemini, Qwen, OpenCode, Grok replace it; Copilot fails ("already
    exists", exit 1). Remove of a missing entry: Gemini, Qwen exit 0; Copilot, Grok exit 1. The
    typed `remove; add` works for all four that have a remove, with and without an entry.
  - Comments: Gemini and Qwen accept `//` / `/* */` and keep them on add, reject trailing commas;
    Copilot accepts comments, trailing commas and a BOM; Gemini rejects a BOM, Qwen accepts it.
    All three `mcpServers` agents use the `'mcpServersJsonc'` format.
  - OpenCode: `add` without `'--'` or with `--global` prints help, exits 0 and writes nothing;
    there is no `mcp remove` (prints help, exit 1). `add` writes `opencode.json` when it exists,
    else `opencode.jsonc` (every OpenCode run creates `opencode.jsonc` when no global file
    exists); at runtime `.jsonc` wins; it writes trailing commas even into `.json`.
    `OPENCODE_CONFIG` / `OPENCODE_CONFIG_DIR` do not move the file; `XDG_CONFIG_HOME` does.
  - Gemini disables every MCP server, user-level included, in a folder the user has not trusted,
    and `gemini mcp list` then does not start the server; `GEMINI_CLI_TRUST_WORKSPACE=true` trusts
    the folder for one run.
  - Qwen: `qwen mcp list` declares no roots (the server sees only its start folder); a session
    (`qwen -p`) declares roots and `roots/list` returns the project folder.
  - First-run prompts: none for any `mcp` command with stdin closed.
  - Grok: no collision with Claude Code (item 8): a `.claude.json` entry does not show in
    `grok mcp list`, Grok's own entry wins, and every Grok add / remove left `.claude.json` byte
    for byte unchanged. Installer: pinnable (`bash -s 1.0.104`; `install.ps1 -Version 1.0.104` or
    `$env:GROK_VERSION`); binary under `~/.grok/downloads/`, links `~/.grok/bin/grok` and `agent`
    (`GROK_BIN_DIR` moves them); it also symlinks into `~/.local/bin` or `/usr/local/bin` when one
    is on PATH and writable, and edits the shell rc file; on Windows it adds its folder to the User
    PATH. Grok Build desktop's launcher on this Mac is `/usr/local/bin/grok-build`, not `grok`.
  - Pinned versions (Step 5 CI): `@google/gemini-cli` 0.72.0, `@github/copilot` 1.0.121,
    `@qwen-code/qwen-code` 0.29.4, `opencode-ai` 1.19.6, Grok 1.0.104, `@anthropic-ai/claude-code`
    2.1.337, `@openai/codex` 0.174.0.
  - Docker Desktop on this Mac: a non-interactive `docker run` hangs on the credential helper; set
    `DOCKER_CONFIG` to a scratch folder for Step 5's local Docker run.

- [x] **Step 2. One agent table, no behavior change.**
  `agentConnect.ts` gains `AGENT_SPECS: Record<ConnectAgent, AgentSpec>` with two records,
  `claude` and `codex`; `ConnectAgent` stays `'claude' | 'codex'` and grows in Step 4. `AgentSpec`
  fields: `label`, `cliName`, `commandId`, `configPath({ env, home, exists })` (D6), `entryContextKey`,
  `cliContextKey`, `terminalName` (always `Vibeboard: Connect <label>`), `format`
  (`'claude' | 'toml'` now; Step 3 adds `'mcpServersJsonc'`, `'opencodeJsonc'`),
  `listCommand` (Step 4 fills it for the new agents from the table's list column; Step 5's L3 reads
  it; `undefined` for Claude Code and Codex) and `command({ status, scopes, pathArg })`. Claude
  Code and Codex keep their context key names, command ids and strings. `claudeConfigPath`,
  `codexConfigPath` and `connectCommand` become those records' fields; the four exported context
  key constants (`CLAUDE_CODE_ENTRY_CONTEXT_KEY`, `CODEX_ENTRY_CONTEXT_KEY`,
  `CLAUDE_CODE_CLI_CONTEXT_KEY`, `CODEX_CLI_CONTEXT_KEY`) fold into the records' fields and stop
  being exported. `AGENT_LABEL`, the view's `AGENTS` and the `'claude' | 'codex'` `name` union of
  `findOnPath` go away (`name: string`).
  New `src/host/agentEntries.ts` takes the entry readers out of `agentConnect.ts`, unchanged:
  `claudeEntryFromText`, `codexEntryFromText` renamed `tomlEntryFromText`, `findProjectRoot`,
  `projectKey` (still exported), `stdioEntrySchema`, `isStablePath`, `claudeEntryStatus`,
  `vibeboardEntry`, `CODEX_HEADER`, `CODEX_SUBTABLE_PREFIXES`, `TOML_STRING`, `tomlStrings`, and the
  types `EntryStatus`, `ClaudeRead`, `CodexRead` (renamed `StatusRead`), `ClaudeScope`, `EntryKind`.
  It also exports the one reader dispatch,
  `readEntry({ format, text, home, projectRoot }): EntryRead`, with
  `EntryRead = { status: EntryStatus; scopes: ClaudeScope[] } | { failed: string }` (non-Claude
  readers give `scopes: []`). The view and Step 5's live test both call `readEntry`; neither keeps
  its own format-to-reader map.
  Dependency direction: `agentEntries.ts` imports values (`stableServerPath`, the `mcpIdentity`
  constants) and never imports from the view or `vscode`; `agentConnect.ts` imports only types from
  `agentEntries.ts`. Their tests move to `agentEntries.test.ts`.
  `agentConnectView.ts` loops over `AGENT_SPECS` in `refreshOnce`, `readAgent`, `cliStatus` and
  command registration instead of naming two agents, and reads through `readEntry`.
  Rule 05 in this step: the agentConnect catalog line names `AGENT_SPECS`; a new `agentEntries`
  line owns the readers and `readEntry` (moved off the agentConnect line); `agentEntries` joins the
  "no `vscode` in ..." list.
  **Done when:** the moved Claude / Codex tests keep the same assertions (only imports and file
  location change); U10 passes; `pnpm verify` green; `package.json` unchanged in this step.

- [x] **Step 3. Readers for the new config shapes.**
  In `agentEntries.ts`, pure, wired only through `readEntry`. Both new readers take
  `text: string | undefined` (`undefined` = missing file) and return
  `StatusRead`-shaped `{ status: EntryStatus } | { failed: string }`; `readEntry` adds `scopes: []`.
  - `stripJsonComments(text)`: drops a leading UTF-8 BOM; removes `//` line and `/* */` block
    comments outside strings and a comma directly before `}` or `]` (whitespace and comments
    between allowed), keeping string contents (escaped quotes, `//` inside a URL) byte for byte.
    Nothing else is changed: a comma anywhere else, single quotes or unquoted keys still fail
    `JSON.parse` (D4).
  - `mcpServersEntryFromText({ text, home })` for Gemini, Qwen and Copilot, always JSONC
    (`'mcpServersJsonc'`): Step 1 item 6 put all three on JSONC, so the strict-JSON variant
    (`'mcpServersJson'` and the `jsonc` flag) was removed (audit F-69). `none` when the file is
    missing, the root is not a record, `mcpServers` is missing or not a record, or it has no
    `vibeboard` key; `{ failed }` on an empty or unparsable file (as
    Claude). Otherwise the entry is checked with its own schema `{ command: string, args: string[],
    env?: Record<string, string>, cwd?: string }` (no `type` check: Copilot writes
    `type: "local"`; other keys such as `tools` and `trust` ignored). `current` only when the
    schema parses, `args` is exactly one string that is the stable path (`isStablePath`), `env` has
    no `VIBEBOARD_WORKSPACE_ROOT(S)` key, and `cwd` is absent or empty; anything else, including a
    `vibeboard` value that is not a record (`null`, a string) or a `url`-only entry, is `stale`.
    `command` is not checked (a user may name an absolute `node`).
  - `opencodeEntryFromText({ text, home })`: always JSONC; entry `mcp.vibeboard` (`none` when `mcp`
    is missing or not a record); `current` only when `command` is a two-string array whose second
    item is the stable path and `environment` has no folder key; else `stale`. `enabled` is
    ignored on purpose (as the Codex reader ignores it: an entry the user switched off stays
    theirs).
  - Grok reads through `tomlEntryFromText` unchanged: like Codex it never returns `failed` (an
    empty file reads `none`).
  **Done when:** U1-U4 pass; `pnpm verify` green.

- [x] **Step 4. Records, commands, sidebar lines, docs.**
  - `AGENT_SPECS` gains one record per kept agent, each complete at once (`configPath` from Step 1
    item 5: env override first, else the home default; `format`; `listCommand`; `command`). Ids
    and literals:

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
    then its add, both exactly as Step 1 recorded, with `pathArg` from `terminalPathArg`
    (OpenCode: the add alone, D8).
  - README: Gemini runs MCP servers only in a folder the user trusted in Gemini (one sentence in its
    `<details>`).
  - `findOnPath`'s ponytail comment states the new cost: one lookup per agent per refresh, seven
    CLIs (up to one `access` per PATH entry per missing CLI, times PATHEXT on Windows).
  - README "Use with any agent": the Connect table row lists all kept agents; one `<details>` per
    new agent with its macOS/Linux and PowerShell add line (PowerShell lines follow D5 and are
    provisional until Step 5's Windows run, which corrects them), and, for every agent not
    classified **roots**, "start it in your project folder"; the env-variable sentence names every
    override Step 1 found; one line says Connect for the new agents is also in the Command Palette
    when the sidebar shows no line (D2); the Commands table gains the new rows. CHANGELOG
    Unreleased: one line. Rule 07 only if a connect note names two agents.
  **Done when:** U5-U9 pass; `pnpm verify` green; for every command line in the README's new
  `<details>` blocks, the text before the path argument equals the table's add / remove cell text
  before `<p>` (one grep per line; PowerShell lines compared after D5's quoting).

- [x] **Step 5. Cross-platform live check (Linux, macOS, Windows).**
  - `src/host/agentConnect.live.test.ts` (Vitest, colocated; skipped unless
    `VIBEBOARD_LIVE_AGENTS=1`, so `pnpm test` and `pnpm verify` never run it). It uses the real
    `AGENT_SPECS`, `command` builders, `readEntry`, `terminalPathArg`, `stableServerPath` and
    `findOnPath`, never a copy of their strings or a second reader map. Constants in the file:
    `LIVE_COMMAND_TIMEOUT_MS = 60_000` per child process (a timeout fails the case) and a
    per-test Vitest timeout of 180 s.
  - Which agents run: every agent whose CLI `findOnPath` finds on the child env's `PATH`. With
    `VIBEBOARD_LIVE_REQUIRE_ALL=1` a kept agent whose CLI is missing fails the run; without it,
    the agent is skipped. The workflow and both local done-when runs set it.
  - Isolation, per (agent, shell, case): a fresh temp home and a fresh temp project folder
    (`fs.mkdtempSync`, then `fs.realpathSync.native`, so macOS `/private/var` and Windows 8.3
    names never make a path read `stale`). The child env is built from an allowlist, never by
    overlaying `process.env`: `PATH`; on Windows also `SystemRoot`, `windir`, `ComSpec`, `PATHEXT`;
    `TERM=dumb`; `CI` when set; and, all inside the temp home, `HOME`, `USERPROFILE`,
    `HOMEDRIVE` / `HOMEPATH` (Windows), `APPDATA`, `LOCALAPPDATA`, `TEMP`, `TMP`,
    `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME`, `XDG_STATE_HOME`, and `CODEX_HOME` as the
    temp home's `.codex` (the first Windows run showed Codex ignores `USERPROFILE`, audit F-73).
    Nothing else passes (no `CLAUDE_CONFIG_DIR`, the outer `CODEX_HOME`, `OPENCODE_CONFIG`, `GH_TOKEN`, `GITHUB_TOKEN`). Every
    read uses `configPath({ env: <that child env>, home: <temp home>, exists: <async stat check> })` and
    `projectRoot = <temp project folder>`. Before the first and after the last case, the test
    reads each real config (each record's `configPath` with `process.env`, `os.homedir()` and an
    async `stat` `exists`):
    the `readEntry` result (status and scopes; Claude Code with `projectRoot = process.cwd()`) and
    whether its text contains the unique basename of the run's temp root. Any change fails the
    run, so a run by hand on a dev machine is safe; an agent rewriting its own config mid-run
    (a busy `~/.claude.json`) does not (audit F-67: the mtimes this step first recorded did). The
    temp root is removed even when that check fails (F-70). A config whose read fails (mid-write,
    or a read error other than a missing file) is read once more (F-80); both hooks get a 60 s
    timeout (F-81).
  - Probe server: its source is an inline string in the live test (the Step 1 probe), written to
    `stableServerPath(<temp home>)` per case; dependency-free Node stdio JSON-RPC (the temp home
    has no `node_modules`); it logs one JSON line per event to `probe.log` beside itself, since an
    agent may not pass env through. Rule 09's "not hand-built JSON-RPC" covers tests of Vibeboard's
    own MCP behavior; this probe is a stand-in server for third-party clients, so it is the
    recorded exception.
  - Shells, each run with the project folder as `cwd`, stdin closed (`stdio: ['ignore', 'pipe',
    'pipe']`) and `LIVE_COMMAND_TIMEOUT_MS`: Linux and macOS `bash -c <cmd>` and `zsh -c <cmd>`
    (zsh where present); Windows `pwsh -NoProfile -NonInteractive -Command <cmd>` and
    `powershell.exe -NoProfile -NonInteractive -EncodedCommand <base64 of cmd as UTF-16LE>`. The
    assertion is the reader result; the exit status, stdout and stderr are printed when a case
    fails (a remove of a missing entry may exit non-zero on its own).
  - Cases per agent, in every shell of the OS (fresh home per case):
    - L1 `none`: `pathArg = terminalPathArg(stableServerPath(home))`; read: `none`; run
      `spec.command({ status: 'none', scopes: [], pathArg })`; read: `current`.
    - L2 `stale`: `stalePath = path.join(home, '.cursor', 'extensions',
      'bombic.vibeboard-0.0.1', 'dist', 'mcp.js')`; run
      `spec.command({ status: 'none', scopes: [], pathArg: terminalPathArg(stalePath) })`; read:
      `stale`; run `spec.command({ status: 'stale', scopes: <the read's scopes>, pathArg })`;
      read: `current`.
  - Cases per agent, first shell only:
    - L3 start folder: after L1's setup, run `spec.listCommand` with the project folder as `cwd`;
      `probe.log` shows the project folder, through the `roots/list` reply or, with no roots, the
      server's `cwd`. Skipped for an `unknown` agent and for one whose list command does not spawn
      the server (Copilot). Gemini's L3 adds `GEMINI_CLI_TRUST_WORKSPACE=true` to its child env
      (Step 1: an untrusted folder disables its MCP servers).
    - L5 Grok next to Claude Code (only when Step 1 item 8 found no collision): Claude Code's L1
      first in the same home, then Grok's L1; Grok reads `current` and `.claude.json` is byte for
      byte unchanged by Grok's command.
  - L4: Claude Code and Codex get L1 and L2 too (12d strings, now run on Windows).
  - `.github/workflows/agent-connect.yml`, mirroring `verify.yml`'s pins:
    - `permissions: contents: read` at workflow level; `concurrency` group per event and ref
      (`agent-connect-${{ github.event_name }}-${{ github.ref }}`, so a push never cancels the
      weekly run, audit F-72) with `cancel-in-progress: true`; job `timeout-minutes: 20`; `strategy.fail-fast: false`; matrix
      `ubuntu-latest`, `macos-latest`, `windows-latest`.
    - Triggers: `push` to `main` and, temporarily, `feature/more-agents` (removed before
      `/complete`); `pull_request`; both with `paths`: `src/host/agent*`,
      `src/mcp/mcpIdentity.ts`, `src/disk/layout.ts`, `src/disk/parse.ts`, `src/disk/errors.ts`,
      `src/webview/frame/frameMessages.ts`, `src/commands/commandIds.ts`, `pnpm-lock.yaml`,
      `vite.config.ts`, `.github/workflows/agent-connect.yml` (the files the commands and readers
      import, audit F-71). Also
      `workflow_dispatch` and a weekly `schedule` (`cron: '0 6 * * 1'`).
    - Steps: `actions/checkout@v4` with `persist-credentials: false`; `pnpm/action-setup@v4`
      (version 12); `actions/setup-node@v4` (Node 24); `pnpm install --frozen-lockfile`; then a
      global npm install of seven CLIs: `@anthropic-ai/claude-code`, `@openai/codex`,
      `@google/gemini-cli`, `@github/copilot`, `@qwen-code/qwen-code`, `opencode-ai` (dropped agents
      left out), and Grok through its official installer for the OS (`install.sh` piped with
      `bash -s <version>`, or `install.ps1` with `-Version <version>` on Windows; both read in
      Step 1), then `~/.grok/bin` added to `GITHUB_PATH`. Versions: on `push`, `pull_request` and
      `workflow_dispatch` the Step 1 versions (Claude Code and Codex at the versions `npm view`
      recorded in Step 1); on `schedule`
      `@latest` for all. Then
      `VIBEBOARD_LIVE_AGENTS=1 VIBEBOARD_LIVE_REQUIRE_ALL=1 pnpm exec vp test src/host/agentConnect.live.test.ts`.
      No secrets, no login.
    - A red scheduled run (CLI drift, no code change) becomes a finding for a `/fix`; it never
      blocks a merge by itself.
  - Locally: the same test, with `VIBEBOARD_LIVE_REQUIRE_ALL=1`, in a `node:24` Docker container
    (CLIs installed inside it, as in Step 1's Linux run; `DOCKER_CONFIG` set to a scratch folder) and on macOS (PATH starting with Step 1's
    `$S/prefix/bin` and Grok's bin folder, where Step 1 also installed `claude` and `codex`),
    before the push.
  - Then the WIP commit and the push under the Build loop's single yes.
  - Windows results: Step 5 writes every Windows fact the runner shows back into the Data /
    contracts cells (`; Windows: …`) and corrects the README PowerShell lines. A new agent's
    Windows-only failure is fixed here when the cause is the command builder, D5's quoting or a
    Windows `configPath`; if the agent cannot work on Windows, stop and ask Bombic (drop it from
    12e, reverting its Step 4 record, `package.json` command and welcome lines, README block and
    U8 expectations; or hide it on Windows with a `when` clause). A Claude Code or Codex failure
    on Windows (a 12d agent) is recorded as a finding for a `/fix`, and that agent's Windows cases
    are skipped with a ponytail naming the finding id, so the workflow stays a working gate.
  - `AGENTS.md`: one Commands line (how to run the live test) and one clause under "Automatic
    verification" naming `agent-connect.yml` (its triggers, weekly run, and that a red weekly run
    is a `/fix` finding). `CONTRIBUTING.md`: one line naming the workflow and how to run the live
    test.
  **Done when:** the live test passes with `VIBEBOARD_LIVE_REQUIRE_ALL=1` in Docker and on macOS;
  after Bombic's yes to push, the `agent-connect` workflow is green on all three runners; `pnpm
  verify` green.

## Files / areas

- `src/host/agentConnect.ts` + `.test.ts`, new `src/host/agentEntries.ts` + `.test.ts`,
  `src/host/agentConnectView.ts`, `src/commands/commandIds.ts`, `package.json`.
- `src/host/agentConnect.live.test.ts`, `.github/workflows/agent-connect.yml`.
- `README.md`, `CHANGELOG.md`, `AGENTS.md` (Commands and Automatic verification),
  `CONTRIBUTING.md`, `.claude/rules/05-single-job.md`, maybe `.claude/rules/07-vscode-extension.md`.
- Unchanged: `stableServer.ts`, `resolveWorkspaceRoot.ts`, `registerVibeboardMcp.ts`,
  `skills/vibeboard/SKILL.md` (no MCP tool, prompt, error code, limit or CSP change).
- At `/complete`: remove `feature/more-agents` from the workflow's `push` branches and squash the
  WIP commits; `blueprint/context/system-map.md` (the Connect and AgentConfigs nodes name the kept
  agents and their files), then the architecture gate per `docs/architecture/README.md` (the
  Connect component can now cite `src/host/agentConnectView.ts`, since 12d is on `main`);
  build-plan 12e and `project-overview.md` say "Grok Build CLI" instead of "Grok Build TUI" and
  name the `agent-connect` workflow; Notion FD2 "Built (12e)" note with the dropped list.

## Data / contracts

Agent table (Step 1 fills every "probe"; cells that differ per OS read `macOS: …; Linux: …;
Windows: …`):

| id | label | CLI | version | user config | add (typed) | remove | list | roots |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| claude | Claude Code | `claude` | 2.1.326 (12d) | `~/.claude.json` (`CLAUDE_CONFIG_DIR`) | `claude mcp add --scope user vibeboard node <p>` | per scope (12d) | - | roots |
| codex | Codex | `codex` | 12d | `~/.codex/config.toml` (`CODEX_HOME`) | `codex mcp add vibeboard node <p>` | `codex mcp remove vibeboard` | - | cwd |
| gemini | Gemini CLI | `gemini` | 0.72.0 | `~/.gemini/settings.json` (`GEMINI_CLI_HOME` replaces the home: `$GEMINI_CLI_HOME/.gemini/settings.json`) | `gemini mcp add --scope user vibeboard node <p>` | `gemini mcp remove --scope user vibeboard` | `gemini mcp list` (spawns only in a trusted folder) | cwd |
| copilot | Copilot CLI | `copilot` | 1.0.121 | `~/.copilot/mcp-config.json` (`COPILOT_HOME`) | `copilot mcp add vibeboard node <p>` | `copilot mcp remove vibeboard` | `copilot mcp list` (no spawn) | unknown (needs login) |
| qwen | Qwen Code | `qwen` | 0.29.4 | `~/.qwen/settings.json` (`QWEN_HOME`) | `qwen mcp add --scope user vibeboard node <p>` | `qwen mcp remove --scope user vibeboard` | `qwen mcp list` (start folder only) | roots |
| opencode | OpenCode | `opencode` | 1.19.6 | `$XDG_CONFIG_HOME/opencode/` (default `~/.config/opencode/`): `opencode.json` when it exists, else `opencode.jsonc` (D6) | `opencode mcp add vibeboard '--' node <p>` | none: add replaces (D8) | `opencode mcp list` | roots |
| grok | Grok Build CLI | `grok` | 1.0.104 | `~/.grok/config.toml` (`GROK_HOME`) | `grok mcp add vibeboard node <p>` | `grok mcp remove --scope user vibeboard` | `grok mcp doctor vibeboard` (`list` does not spawn) | cwd |

`<p>` is `terminalPathArg(stableServerPath(home))`: single-quoted, refused on a quote or control
character (12d, unchanged). Roots values: `roots`, `cwd`, `unknown (needs login)` (Step 1 rules).
The list column is the command Step 1 item 7 ran (`AgentSpec.listCommand`), with "no spawn" noted
when it does not start the server without a login.

Context keys: Claude Code and Codex keep `vibeboard.claudeCodeEntry` / `vibeboard.claudeCodeCli`
and `vibeboard.codexEntry` / `vibeboard.codexCli`. New keys: the Step 4 table (`...Entry`:
`none` | `current` | `stale`; `...Cli`: `found` | `missing`). An entry key stays unset until the
first successful read, as in 12d (no line shows).

Reader dispatch: `readEntry({ format, text, home, projectRoot }): EntryRead` in `agentEntries.ts`
(Step 2), `EntryRead = { status: EntryStatus; scopes: ClaudeScope[] } | { failed: string }`.

Entry status rules (new readers):

- Missing file (`text` is `undefined`), no `vibeboard` entry, or a container (`mcpServers`, `mcp`)
  that is missing or not a record: `none`. JSON readers only: an empty file, or unparsable after
  BOM and comment stripping, is `{ failed }`, logged with `configReadFailedLine` (reason only,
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
- U2 `mcpServersEntryFromText`: none (missing file, no entry, non-record root, non-record
  `mcpServers`); failed (empty, invalid, single quotes; Step 1 put all three agents on JSONC, so the strict-JSON
  variant and its comment case were removed, audit F-69); current (the Step 1
  shape for each of Gemini, Qwen and Copilot, including Copilot's `type: "local"`, extra keys
  ignored); stale (versioned path, two args, folder env, non-empty `cwd`, a `null` entry, a
  `url`-only entry, literal `~`); Windows backslashes match.
- U3 `opencodeEntryFromText`: the same four outcomes on the Step 1 OpenCode shape, with comments
  and a non-record `mcp`; `enabled: false` on a current entry stays `current`.
- U4 Grok's recorded TOML through `tomlEntryFromText`: none (missing, empty), current, stale.
- U5 every new `configPath` honors its env override where Step 1 found one (an empty value counts
  as unset).
- U6 the moved Claude / Codex tests: same assertions, only imports and file location change
  (Step 2).
- U7 each agent's `command`: `none` gives the add only; `stale` / `current` give remove then add,
  joined with `; `; the exact Step 1 strings. OpenCode: the add alone for every status (D8).
- U8 `AGENT_SPECS` completeness, reading `package.json`: every agent's `commandId` is in
  `contributes.commands`, with a Connect welcome line naming that command, a Reconnect line and a
  "set up" line, whose `when` clauses use its two context keys; Claude Code and Codex still have
  their "CLI not found" line, the new agents none.
- U9 `connectRefusal` and `configReadFailedLine` name each new agent's label.
- U10 `readEntry`: for each `format`, the same result as that format's reader on one input, with
  `scopes: []` for non-Claude formats.

Live (Step 5): `agentConnect.live.test.ts` L1-L5, in the `agent-connect` workflow on three OSes,
in Docker and on macOS.

Live V-rows (`/check`, after Step 5):

- V1 The live test's L1 covers the typed command per agent. User (or agent if it can drive it):
  an Extension Development Host started with `HOME` set to the Step 1 scratch home shows
  "<Label> found.", Connect types exactly that agent's `command` output, and Enter turns the line
  to "set up for Vibeboard." after the terminal ends or closes.
- V2 A hand-made stale entry (versioned path) shows Reconnect in the sidebar; Reconnect types
  remove then add (the live test's L2 proves the strings).
- V3 A JSON config with a comment (where Step 1 found the CLI tolerates it) reads `current`.
- V4 Every kept agent not classified **roots**: started in a project folder, `list_artboards`
  works and `.vibeboard/` appears there; started in home: `NO_WORKSPACE`. For an `unknown` agent
  this needs a logged-in CLI, so the user runs it; a wrong folder drops that agent before
  `/complete`.
- V5 A new agent whose CLI is not on PATH and has no entry shows no line.
- V6 Grok Build desktop (Bombic only): after updating Cursor to Grok Build, the sidebar connection
  line reads "registered", the Agent sees the `vibeboard` tools, and
  `~/.cursor/skills/vibeboard/SKILL.md` is refreshed (or record where Grok Build reads skills now).
  Also run `which grok` (or `where grok`) after installing the desktop app: if it installed a
  `grok` launcher that does not know `mcp add`, record it against D2. A failure is recorded as a
  finding for a `/fix`, not fixed in 12e.
- V7 Claude Code and Codex lines and commands behave as in 12d.
- V8 The `agent-connect` workflow run on the pushed branch is green on Ubuntu, macOS and Windows
  (link the run in the `/check` evidence).

## Notes for the AI

- Decisions:
  - **D1** One table (`AGENT_SPECS`) owns every per-agent fact; the view and `package.json`
    follow it, and U8 fails when they drift. One reader dispatch (`readEntry`) serves the view and
    the live test.
  - **D2** The new agents show a line only when their CLI is on PATH or an entry exists: seven
    "CLI not found" lines would bury the sidebar. Claude Code and Codex keep 12d's "not found"
    line with Install and "connect anyway" (12f may revisit all of this). ponytail: a new agent
    reachable only through a shell alias or a PATH the editor did not inherit shows nothing (the
    palette command still works, and the README says so); a bare-name match can also be an
    unrelated older `grok` or `opencode` binary (Grok Build desktop's own launcher is
    `grok-build`, Step 1, so it does not collide; V6 rechecks), which would get an `mcp add` it does not know. Upgrade path: a "not
    found" line or a login-shell lookup (12f).
  - **D3** Project-scope entries of the new agents are not read or removed. ponytail: a stale
    project entry (for example `.gemini/settings.json` in the repo, or for Grok a versioned-path
    entry in `.cursor/mcp.json` or `.mcp.json` from the old README) still wins over the user entry
    Connect adds, while the sidebar says "set up". Upgrade path: read the project file per agent
    and remove it on Reconnect, as Claude's local scope does.
  - **D4** JSONC through a small in-house `stripJsonComments`, no new dependency (rule 03, memory
    `fewer-dependencies`). Not a JSON5 parser: single quotes, unquoted keys and hex numbers read
    `failed`, and Connect then refuses as in 12d. ponytail: a JSON5-only file a lenient CLI
    accepts blocks Connect; upgrade path: type remove then add on a failed read.
  - **D5** No `--` when the CLI accepts the form without it. When it needs one, type `'--'`
    (quoted: bash, zsh and fish read it as `--`; PowerShell passes a quoted token through to an
    npm `.ps1` shim instead of eating it, the 12d failure). Step 5 observes it in pwsh 7 and
    Windows PowerShell 5.1. ponytail: still unproven are fish, `cmd.exe`, a user's PowerShell
    profile and a Restricted execution policy; upgrade path: a user report becomes a `/fix`.
  - **D6** OpenCode's `configPath` is the file its `mcp add` writes: `opencode.json` in
    `$XDG_CONFIG_HOME/opencode/` (default `~/.config/opencode/`) when that file exists, else
    `opencode.jsonc` there. `configPath` stays pure: it takes `exists: (path: string) => Promise<boolean>`
    and returns `string | Promise<string>` (only OpenCode's is async; every caller awaits it); the
    view passes an async `stat`-based check, no sync fs on the host thread (rule 07, audit F-68);
    the other records ignore it. Always read as JSONC (OpenCode
    writes trailing commas even into `.json`). ponytail: with both files present, a stale entry in
    `.jsonc` keeps winning at runtime while the sidebar reads the `.json`; upgrade path: read both
    and prefer `.jsonc` (Bombic chose the simpler read on 2026-12-05).
  - **D8** OpenCode has no `mcp remove` and its add replaces an existing entry, so its `command`
    returns the add alone for every status (Bombic, 2026-12-05). U7 expects that.
  - **D7** Linux, macOS and Windows are proven by a permanent `agent-connect` GitHub Actions
    workflow running the real command builders and readers against the real CLIs (Step 5), not
    only by docs. Approved in full by Bombic on 2026-12-05. It runs on agent-connect changes and
    weekly with `@latest` CLIs, so CLI drift shows up within a week as a `/fix` finding instead of
    only through a user's report. ponytail: the sidebar itself (clicks, terminal end, context
    keys) is proven only on macOS by hand (V1); CI runs each command as a non-TTY script with
    `-NoProfile`, and GitHub's Windows runners allow scripts, so a TTY-only prompt or a user
    desktop's Restricted execution policy is not covered; Grok's installer runs unpinned if it has
    no version option. Upgrade path: an Extension Host test on a Windows runner.
- Unchanged from 12d: typed, never run (`sendText(…, false)`); the folder is the terminal `cwd`,
  never typed; config contents never logged; one sync before Connect; PATH lookup only (no CLI
  run).
- The README must not claim roots or a flag for an agent that Step 1 did not observe.
- `agentConnect.ts` is 484 lines; moving the readers out keeps each file to one job.

## Open questions

- None blocking. Push plan and D7 scope settled by Bombic on 2026-12-05 (Build loop, D7). Step 1
  does no logins: a roots value it cannot observe is `unknown (needs login)` and V4 settles it
  with Bombic's own logged-in CLI at `/check`. If Bombic would rather approve a login in the
  scratch `HOME` during Step 1 (tokens may still reach the macOS keychain), say so before
  `/implement`.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":47187,"specSha256":"61f0310b8bac68b416098e9e449723f6c910fb8d39ce917c9be4416a4ea6e7cf","branch":"refs/heads/feature/more-agents","head":"a64e3f6957a390641ddfba08884edf32b6379bbb","baseRef":"refs/heads/main","baseCommit":"c7ec8b921e349ec845d498f45c6581d53cda6c28","sourceTree":"23441037e73887a621d30f76761668ac8610cc3f","landing":"local-merge","absentOptional":[]} -->

## Findings

### 12e/F-67 [P2] closed - Live test's real-config guard fails spuriously on a busy ~/.claude.json

**File:** src/host/agentConnect.live.test.ts:315
**Found:** 2026-12-05 by /audit (scope: current; lens: tests)
**Why it matters:** The guard compares mtimes, and running Claude Code sessions rewrite `~/.claude.json` within a minute (observed: rewritten 67 s before the check), as does any OpenCode run for `opencode.jsonc`. A hand run, which AGENTS.md and CONTRIBUTING.md now document, can fail in `afterAll` with nothing leaked. The spec's Step 5 prescribed the mtime guard.
**Suggested fix:** Compare what a leak would change: per real config, the `readEntry` result (status and scopes; Claude with `projectRoot = process.cwd()`) and whether the text contains the run root's unique `vibeboard-live-…` basename. Update Step 5's wording.
**Resolution:** Mtime guard replaced: `realConfigReads` (src/host/agentConnect.live.test.ts:323) compares per real config the `readEntry` result (Claude with `projectRoot = process.cwd()`) and whether the text names the run root's basename, before (:343) and after (:349). Spec Step 5 reworded. Live macOS run: 33 passed, 3 skipped. Closed 2026-12-05 by /audit re-pass (fresh Opus 5.5 reviewer): repair confirmed, no new defect.

### 12e/F-68 [P2] closed - Sync `existsSync` on the extension-host thread (rule 07)

**File:** src/host/agentConnectView.ts:117
**Found:** 2026-12-05 by /audit (scope: current; lens: performance)
**Why it matters:** Rule 07 bans sync fs on the host thread; this is the only sync fs call in host code. It runs on every refresh (window focus) and Connect; on a hung network home it blocks every extension. Spec D6 prescribed it, so plan and rule conflict.
**Suggested fix:** `exists: (filePath: string) => Promise<boolean>`, `configPath` returns `string | Promise<string>` (only OpenCode's is async), awaited at the call sites; the view passes an async `stat`. Update D6.
**Resolution:** `exists` is `(filePath) => Promise<boolean>` and `configPath` returns `string | Promise<string>` (src/host/agentConnect.ts:132; only OpenCode's is async, :258); the view awaits it with an async `stat` check `pathExists` (src/host/agentConnectView.ts:111, :124); unit and live tests await it. Spec D6 updated. Closed 2026-12-05 by /audit re-pass (fresh Opus 5.5 reviewer): repair confirmed, no new defect.

### 12e/F-69 [P3] closed - `mcpServersJson` format and the `jsonc: false` branch are unused

**File:** src/host/agentEntries.ts:17
**Found:** 2026-12-05 by /audit (scope: current; lens: quality)
**Why it matters:** Step 1 put all three `mcpServers` agents on `'mcpServersJsonc'`; no record uses `'mcpServersJson'`, only tests reach it, and knip cannot flag an unused union member.
**Suggested fix:** Drop the format and the `jsonc` flag (always strip comments), drop the matching tests, one-line spec note in Step 3 / U2.
**Resolution:** `'mcpServersJson'` and the `jsonc` flag removed; `mcpServersEntryFromText` always strips comments (src/host/agentEntries.ts:14, :145, :318); strict-JSON tests dropped, JSONC failed cases (double comma, single quotes) and BOM-plus-comment added. Spec Step 2, Step 3 and U2 note it. Closed 2026-12-05 by /audit re-pass (fresh Opus 5.5 reviewer): repair confirmed, no new defect.

### 12e/F-70 [P3] closed - Live test skips temp cleanup when the guard fails

**File:** src/host/agentConnect.live.test.ts:332
**Found:** 2026-12-05 by /audit (scope: current; lens: tests)
**Why it matters:** The assert runs before the `rm`, so a failed guard leaves the temp root behind (rule 09: temp dirs are removed after).
**Suggested fix:** Remove the root in a `finally`, or before the assert.
**Resolution:** The real-config assert runs in a `try` and the temp root `rm` in its `finally` (src/host/agentConnect.live.test.ts:346-355). Closed 2026-12-05 by /audit re-pass (fresh Opus 5.5 reviewer): repair confirmed, no new defect.

### 12e/F-71 [P2] closed - Workflow `paths` filter misses files the commands and readers depend on

**File:** .github/workflows/agent-connect.yml:12
**Found:** 2026-12-05 by /audit (scope: current; lens: quality)
**Why it matters:** `src/disk/layout.ts` (`VIBEBOARD_DIR` in `stableServerPath`), `src/webview/frame/frameMessages.ts` (`hasControlChars` in `terminalPathArg`), `src/disk/parse.ts` (`isJsonRecord`), `src/commands/commandIds.ts` and `pnpm-lock.yaml` can change Connect behavior, but a change there runs the live check only on the weekly schedule.
**Suggested fix:** Add them to both `paths` lists and to the spec's Step 5 list.
**Resolution:** `src/disk/layout.ts`, `src/disk/parse.ts`, `src/webview/frame/frameMessages.ts`, `src/commands/commandIds.ts` and `pnpm-lock.yaml` added to both `paths` lists (.github/workflows/agent-connect.yml:15-19, :26-30) and to spec Step 5. Closed 2026-12-05 by /audit re-pass (fresh Opus 5.5 reviewer): repair confirmed, no new defect.

### 12e/F-72 [P2] closed - Weekly run and pushes share one concurrency group

**File:** .github/workflows/agent-connect.yml:30
**Found:** 2026-12-05 by /audit (scope: current; lens: quality)
**Why it matters:** `agent-connect-${{ github.ref }}` with `cancel-in-progress: true`: a push to main cancels an in-progress weekly `@latest` run (or the reverse), so CLI drift can go unreported.
**Suggested fix:** Include `${{ github.event_name }}` in the group.
**Resolution:** Concurrency group is `agent-connect-${{ github.event_name }}-${{ github.ref }}` (.github/workflows/agent-connect.yml:41); spec Step 5 updated. Closed 2026-12-05 by /audit re-pass (fresh Opus 5.5 reviewer): repair confirmed, no new defect.

### 12e/F-73 [P3] closed - Codex on Windows ignores `USERPROFILE` for its home

**File:** src/host/agentConnect.live.test.ts
**Found:** 2026-12-05 by /audit (scope: current; lens: tests)
**Why it matters:** codex and grok may resolve the Windows home through `SHGetKnownFolderPath`, writing to the runner's real profile; L1 would then read `none`. Lead only.
**Suggested fix:** Validate on the first Windows workflow run (V8).
**Resolution:** Confirmed by the first Windows run (47563515293): Codex wrote to `C:\Users\runneradmin\.codex\config.toml` and the leak guard caught it; Grok honored `USERPROFILE`. Test-only: real users' home is `USERPROFILE`. Fix: the child env sets `CODEX_HOME` to the temp home's `.codex` (live test `childEnv`), which the Codex `configPath` also reads. Closed 2026-12-05 by independent review (fresh subagent, claude-opus-5-5): `childEnv` (agentConnect.live.test.ts:172) sets `CODEX_HOME` inside the temp home and creates it, every read goes through the same `configPath` with that env, and run 47564626246 (commit da39564, which differs from the target only in spec text and the dropped branch trigger) passed Codex L1/L2 and the leak guard on windows-latest; the repair adds no new defect.

### 12e/F-74 [P3] invalid - A CLI's leftover grandchild can hold the pipe until Vitest's timeout

**File:** src/host/agentConnect.live.test.ts
**Found:** 2026-12-05 by /audit (scope: current; lens: tests)
**Why it matters:** The spawn `timeout` kills only the shell; a daemon left by a CLI holding stdout delays `close` to the 180 s test timeout (slow failure, never a false pass). Not seen on macOS or Linux Docker.
**Suggested fix:** Validate on the CI runs; if seen, kill the process group.
**Resolution:** No hang on Ubuntu, macOS or Windows in run 47563515293 (every case finished well under the 180 s timeout); not observed.

### 12e/F-75 [P3] invalid - OpenCode's Windows config folder is docs-only

**File:** src/host/agentConnect.ts
**Found:** 2026-12-05 by /audit (scope: current; lens: tests)
**Why it matters:** `~/.config/opencode` on Windows is from docs, not observed; a different folder makes the sidebar read `none`.
**Suggested fix:** Validate on the first Windows workflow run (V8).
**Resolution:** Run 47563515293: OpenCode L1, L2 and L3 passed on Windows reading `~\\.config\\opencode\\` (the leak guard also read `C:\\Users\\runneradmin\\.config\\opencode\\opencode.jsonc`), so the docs path holds.

### 12e/F-76 [P3] closed - Workflow `paths` misses `src/disk/errors.ts`

**File:** .github/workflows/agent-connect.yml:12
**Found:** 2026-12-05 by /audit re-pass (scope: current; lens: quality)
**Why it matters:** `agentConnect.ts` and `src/disk/parse.ts` import `DiskError` from it at runtime; Step 5 says the list holds the files the commands and readers import.
**Suggested fix:** Add it to both `paths` lists and to Step 5's list.
**Resolution:** Added `src/disk/errors.ts` to both `paths` lists in agent-connect.yml and to Step 5's list. Closed 2026-12-05 by /audit re-pass 2 (fresh Opus 5.5).

### 12e/F-77 [P3] closed - Spec names `TomlRead`; the code's type is `StatusRead`

**File:** blueprint/context/current-feature.md:240
**Found:** 2026-12-05 by /audit re-pass (scope: current; lens: quality)
**Why it matters:** Spec and code disagree on a type name (Steps 2 and 3).
**Suggested fix:** Rename `TomlRead` to `StatusRead` in the spec.
**Resolution:** Spec Steps 2 and 3 now say `StatusRead`. Closed 2026-12-05 by /audit re-pass 2 (fresh Opus 5.5).

### 12e/F-78 [P3] closed - Steps 2 and 5 show the old `configPath({ env, home })` signature

**File:** blueprint/context/current-feature.md:225
**Found:** 2026-12-05 by /audit re-pass (scope: current; lens: quality)
**Why it matters:** Only D6 shows `exists` and the `string | Promise<string>` return after F-68.
**Suggested fix:** Write `configPath({ env, home, exists })` in Steps 2 and 5.
**Resolution:** Step 2 now shows `configPath({ env, home, exists })` (D6); Step 5 already passes `exists` in its read calls. Re-pass 2 kept it open: Step 5 still named the old signature at two places; both now name `exists`. Step 5 also records F-80 and F-81. Closed 2026-12-05 by /audit re-pass 3 (fresh Opus 5.5).

### 12e/F-79 [P3] closed - Test wrappers `claudeConfigPath` / `codexConfigPath` ignore their `home` argument

**File:** src/host/agentConnect.test.ts:38
**Found:** 2026-12-05 by /audit re-pass (scope: current; lens: tests)
**Why it matters:** They keep old test text alive while silently ignoring an argument, which misleads a reader.
**Suggested fix:** Fold the Claude Code and Codex rows into the env-override `cases` table and drop the wrappers.
**Resolution:** agentConnect.test.ts: wrappers removed; Claude Code and Codex rows joined the env-override `cases` table (same assertions, plus a non-empty override each). Closed 2026-12-05 by /audit re-pass 2 (fresh Opus 5.5).

### 12e/F-80 [P3] closed - Leak guard can still trip on a half-written real config

**File:** src/host/agentConnect.live.test.ts:323
**Found:** 2026-12-05 by /audit re-pass (scope: current; lens: tests)
**Why it matters:** A read that lands mid-write gives `{ failed }`, which differs from the baseline and fails a hand run with nothing leaked.
**Suggested fix:** When either side's read is `failed`, re-read once before comparing.
**Resolution:** agentConnect.live.test.ts: `realConfigReads` re-reads a config once when its first read is `failed`. Closed 2026-12-05 by /audit re-pass 2 (fresh Opus 5.5). Follow-up: a read error other than ENOENT now reads `failed` too, so it gets the re-read.

### 12e/F-81 [P3] closed - `afterAll` runs under Vitest's default 10 s hook timeout

**File:** src/host/agentConnect.live.test.ts:346
**Found:** 2026-12-05 by /audit re-pass (scope: current; lens: tests)
**Why it matters:** The describe-level timeout covers tests, not hooks; seven real-config reads plus a recursive `rm` of ~35 temp homes with retries may exceed 10 s on a slow Windows runner and turn a passing run red.
**Suggested fix:** Pass an explicit hook timeout (for example `afterAll(fn, 60_000)`).
**Resolution:** agentConnect.live.test.ts: `beforeAll` and `afterAll` take `LIVE_HOOK_TIMEOUT_MS` (60 s). Closed 2026-12-05 by /audit re-pass 2 (fresh Opus 5.5).

### 12e/F-82 [P1] closed - `stripJsonComments` trailing-comma lookahead backtracks exponentially and drops real commas

**File:** src/host/agentEntries.ts:123
**Found:** 2026-12-05 by independent review (scope: current; lens: performance, quality, tests; fresh subagent, claude-opus-5-5)
**Why it matters:** The comma branch `,(?=(?:\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*[}\]])` lets `\/\/[^\n]*` match any prefix of a line comment and `\/\*[\s\S]*?\*\/` extend past its first `*/`, so a comma followed by comments has exponentially many ways to fail. Measured with the exact regex in Node: a comma, then a comment line of 30 / 40 slashes (a common `////` banner) takes 11 ms / 1.4 s, and 50 slashes did not finish in 20 s; ` // //` repeated 16 times after a comma did not finish in 120 s. `readEntry` runs synchronously on the extension-host thread for Gemini, Qwen, Copilot and OpenCode on every refresh (activation sync end, home view shown, window focus, Connect), so one such user-owned config (Gemini and Qwen keep comments, Step 1) freezes the whole extension host. Same root cause, second symptom: a comma followed by a comment that contains `}` or `]` (`"a": 1, // see [docs]`) has the comma removed, so a valid JSONC file reads `{ failed: 'invalid JSON' }` and Connect refuses that agent, against U1 / D4 ("nothing else is changed"). U1 has no case for either.
**Suggested fix:** Two linear passes instead of the lookahead: first `/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g` (keep strings, comment to a space), then `/("(?:[^"\\]|\\.)*")|,(?=\s*[}\]])/g` (keep strings, drop the trailing comma). Add U1 cases: `{"a": 1, // see [x]\n "b": 2}` parses to `{a: 1, b: 2}`, and a comma followed by a 200-slash comment line parses (it must return promptly). No current requirement is lost.
**Resolution:** `stripJsonComments` is now two linear passes (strings kept in both): comments to a space, then `,(?=\s*[}\]])` (agentEntries.ts `JSONC_COMMENT`, `JSONC_TRAILING_COMMA`). New U1 test: a comma before `// see [docs]` stays, and a 5000-slash banner parses in under 1 s (the old regex hung past 30 s on it). Closed 2026-12-05 by independent review of 55ee541 (fresh subagent, claude-opus-5-5): re-examined `JSONC_COMMENT` / `JSONC_TRAILING_COMMA` at agentEntries.ts:125-137; neither regex has overlapping alternatives, and a scratch run of the exact regexes parsed a 100,000-slash banner after a comma and ` // //` x10,000 after a comma in under 1 ms, kept the comma before `// see [docs] }`, and handled a comment holding a quote, `/* x } */` before `}`, CRLF, `"x\\"` before a comment and a URL with `//` and `/*` correctly. No new defect introduced.

### 12e/F-83 [P3] closed - Copilot's comment says remove "always" comes first

**File:** src/host/agentConnect.ts:228
**Found:** 2026-12-05 by independent review (scope: current; lens: quality; fresh subagent, claude-opus-5-5)
**Why it matters:** Copilot uses the shared `removeThenAdd`, which types the add alone when the read is `none` (U7 asserts that). The comment claims the remove always comes first, so a reader thinks Copilot is special-cased; it is not, and a `none` read of an existing entry (`COPILOT_HOME` set only in the user's shell, the ponytail above `AGENT_SPECS`) still gets an add that fails with "already exists".
**Suggested fix:** Reword to what the code does, for example "Its add fails when the entry exists, so the remove comes first whenever an entry is read." No current requirement is lost.
**Resolution:** Comment now reads "a stale or current entry is removed first" (agentConnect.ts Copilot record). Closed 2026-12-05 by independent review of 833d19e (fresh subagent, claude-opus-5-5): agentConnect.ts:228 now matches `removeThenAdd` (add alone on `none`, remove then add otherwise; U7 asserts both); comment-only change, no new defect.

### 12e/F-84 [P3] closed - `stripJsonComments` is still quadratic on two malformed inputs; its comment says linear

**File:** src/host/agentEntries.ts:125
**Found:** 2026-12-05 by independent review (scope: current; lens: performance; fresh subagent, claude-opus-5-5)
**Why it matters:** The F-82 repair removed the exponential case, but both passes still rescan to the end of the text from every failed start: the string branch `"(?:[^"\\]|\\.)*"` on an unterminated string followed by many `\"`, and the lazy `\/\*[\s\S]*?\*\/` on an unterminated `/*` followed by more `/*`. Measured with the exact regexes in Node: `"` + `\"` x40,000 (80 KB) takes 3.1 s; `/* x ` x40,000 (200 KB) takes 0.8 s. The parse runs synchronously on the extension-host thread, and a failed read is never cached (`createReadCache`), so such a file would re-block on every window focus. Only a malformed, unusually large user config reaches it (a truncated mid-write file keeps the unterminated tail short), hence P3. The comment ("Two linear passes") and the F-82 test name overstate the guarantee.
**Suggested fix:** Let an unterminated string run to the end as a kept string: `("(?:[^"\\]|\\.)*"?)` in both regexes (verified: the 80 KB case drops to 0 ms, a 20,000-run fast-check identity property on `JSON.stringify` output still holds, and `{"a": "open // x` still fails `JSON.parse`). For the block comment, keep an unterminated `/*` and the rest of the text unchanged, for example `\/\*(?:[\s\S]*?\*\/|[\s\S]*)` with the callback returning the token as-is when it does not end in `*/`, so `{"a": 1 /* open` still reads failed (U1). Add one U1 case per input with a time bound, and optionally a fast-check property that plain JSON passes through unchanged (rule 09: properties for parsing invariants). No current requirement is lost.
**Resolution:** Strings match `"(?:[^"\\]|\\.)*"?` and a block comment `\/\*(?:[\s\S]*?\*\/|[\s\S]*)`: an unterminated one runs to the end once and is kept unchanged (`isClosedBlock`), so the parse still fails. New U1 test: 80 KB of escaped quotes, 200 KB of nested `/*` and `/*/` stay unparsable, all under 1 s. Closed 2026-12-05 by independent review of a64e3f6 (fresh subagent, claude-opus-5-5): re-examined `JSONC_COMMENT`, `JSONC_TRAILING_COMMA` and `isClosedBlock` at agentEntries.ts:126-143. A scratch run of the exact regexes: an unterminated string followed by `\"` x400,000 and an unterminated `/*` followed by `/* x` x400,000 both read failed in 3 ms; 8 MB strings, escaped-quote runs and comma runs finish in 20-30 ms; `{"a": "open // x`, `/*/` and `{"a": 1/**/2}` still fail; `/**/`, `/***/`, `/* // */`, `// x */`, CRLF and `"x\\"` behave correctly; 40,000 random `JSON.stringify` outputs (with `"`, `\`, `/`, `*`, `,`, `}`, `]`, U+2028 inside strings) pass through byte for byte. The comment now matches the code. No new defect introduced.

## Independent review

**Status:** passed
**Target commit:** a64e3f6957a390641ddfba08884edf32b6379bbb
**Base commit:** c7ec8b921e349ec845d498f45c6581d53cda6c28
**Base ref:** main
**Spec hash:** 61f0310b8bac68b416098e9e449723f6c910fb8d39ce917c9be4416a4ea6e7cf
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-opus-5-5
**Requested execution:** automatic
**Requested at:** 2026-12-05T20:47:10Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-opus-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-05T20:53:30Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Commands

- `git rev-parse HEAD`, `git merge-base main HEAD`, `shasum -a 256 blueprint/context/current-feature.md`, `git status --porcelain --untracked-files=all`: pass (HEAD = target, merge base = base, hash matches, only `blueprint/context/review.md` differed)
- `git diff c7ec8b9..a64e3f6` (18 files, +2526 / -829): reviewed in full
- `pnpm verify`: pass (exit 0; 85 test files passed, 1 skipped = the live test; 1084 tests passed)
- `pnpm test src/host/agentEntries.test.ts src/host/agentConnect.test.ts`: pass (33 tests)
- `node rv4/strip.mjs`, `node rv4/f84.mjs` (scratch copies of the exact `JSONC_COMMENT` / `JSONC_TRAILING_COMMA` regexes): pass
- `gh run view 47564626246`: not run here; cited from the request (green on Ubuntu, macOS, Windows at da39564)
- `VIBEBOARD_LIVE_AGENTS=1` live test: not run (excluded by the reviewer brief; network-backed CLIs)

### Evidence

- Not a critical diff under the audit skill's dual-review list: no `src/disk/`, `src/mcp/`, `skills/vibeboard/SKILL.md`, message-contract, CSP or `capabilities` change (`package.json` gains only `commands` and `viewsWelcome`), so one Opus 5.5 reviewer applies.
- Claude Code and Codex: `AGENT_SPECS.claude` / `.codex` `command`, `configPath`, context keys, terminal names and command ids match the base `connectCommand`, `claudeConfigPath`, `codexConfigPath` and view `AGENTS` exactly; `claudeEntryFromText` / `tomlEntryFromText` are the base readers moved unchanged (`parseConfigJson` keeps the same empty / invalid messages). Removed test assertions all reappear in `agentEntries.test.ts` (U6).
- Readers (`agentEntries.ts`) match the spec's status rules: `mcpServersEntryFromText` (none / failed / current only with one stable-path arg, no folder env, empty or absent `cwd`), `opencodeEntryFromText` (two-item `command`, `environment` checked, `enabled` ignored), Grok through the TOML reader. `readEntry` is the one dispatch, used by the view and the live test; `agentEntries` value-imports `agentConnect`, which imports only its types (no runtime cycle).
- `stripJsonComments`: exact regexes probed in scratch: linear up to 8 MB (20-30 ms), F-84 inputs at 400,000 repeats in 3 ms, 40,000 random `JSON.stringify` outputs unchanged, strings kept byte for byte, unterminated string / block still fail.
- View: one loop over `AGENT_SPECS` for reads, PATH lookups, context keys and command registration; OpenCode's `configPath` uses an async `stat`, no sync fs on the host thread; cache key includes the resolved file path.
- U8 ties every record to `package.json` (command title and category, Connect / Reconnect / set-up `when` and `contents`, order, no "not found" line for the new agents); all 15 new welcome lines and 5 commands checked by eye against the Step 4 table.
- Security: commands are still typed, never run (`sendText(..., false)`), path quoting unchanged; the live test's child env is an allowlist (no tokens), temp homes per case, real-config guard before and after; the workflow has `contents: read`, `persist-credentials: false`, no secrets, and its `${{ env.* }}` interpolations are workflow constants. Grok's installers (Step 1 copies) treat an empty version as the latest release, so the weekly `''` / unset `GROK_CLI_VERSION` is valid.
- README `<details>` add lines match the table and `AGENT_SPECS` strings before the path; roots claims only for Qwen and OpenCode (classified `roots`); "start in your project folder" for Gemini, Copilot, Grok.

### Findings

- F-84 [P3] fixed -> closed (`stripJsonComments` repair re-examined, no new defect)
- No new findings

### Remaining risk

- The live agent test (`VIBEBOARD_LIVE_AGENTS=1`) was not run by this reviewer; cross-platform behavior rests on the cited `agent-connect` run 47564626246 at da39564. Later commits touch only `stripJsonComments`, a comment, the spec and the workflow trigger list, and the readers' unit tests cover the regex change.
- The first weekly `schedule` run (`@latest` CLIs, unpinned Grok) has not happened yet; drift there becomes a `/fix` finding per D7.
- Sidebar clicks, terminal end refresh, V1-V8 and Grok Build desktop (V6) are live checks for `/check`, not covered here.
- Deferred to `/complete` per the spec: `blueprint/context/system-map.md` still names only Claude Code and Codex in the Connect and AgentConfigs nodes.
- None identified beyond the above: the audit skill's dual review does not apply (diff not critical), so one reviewer covered it.

## Try it now

Needs at least one of the new CLIs on your PATH (for example `npm i -g @google/gemini-cli`). Install this build in Cursor (a window reload restarts the extension host, no Cursor quit):

```sh
pnpm vsix
```

Then in Cursor: **Extensions: Install from VSIX...** on `vibeboard-0.5.0.vsix`, **Developer: Reload Window**, open the Vibeboard sidebar.

Expected: under the Claude Code and Codex lines, one line per installed new agent, for example "Gemini CLI found." with **Connect Gemini CLI**. Clicking it opens a terminal named "Vibeboard: Connect Gemini CLI" with `gemini mcp add --scope user vibeboard node '<home>/.vibeboard/server/dist/mcp.cjs'` typed but not run; press Enter, and once the command ends the line reads "Gemini CLI: set up for Vibeboard." A new agent whose CLI is not installed and has no entry shows no line (its **Vibeboard: Connect ...** palette command still works). Wrong: a command that runs by itself, a line for an agent you do not have, or the line staying on "found." after the add succeeded.

This proves: each new agent's record drives its sidebar line, its typed command and the read-only status read from its own config file.

## Open checks

- V4 for Copilot CLI: run 2026-12-06 during 12f (F-85), passed. Copilot CLI 1.0.121 declares no
  MCP roots, so the server uses the folder Copilot was started in (cwd): started in a project,
  `list_artboards` works and `.vibeboard/` lands there; started in home, `NO_WORKSPACE`, nothing
  written. Run offline (`COPILOT_OFFLINE` with a local fake model endpoint), no login.
- Superseded: the V1, V2, V3, V5, V7 welcome-line sidebar checks; 12f replaced the welcome view
  and its V1-V6 and the `sidebarState` unit tests cover these rows (stale wins over a found CLI,
  missing CLI rows).
- Not run (Check not required): V6 Grok Build desktop.
- Review coverage (F-89): the Independent review above covers a64e3f6, not the landed 7a5a207.
  Later reviews on the 12e branch raised F-85..F-89 (F-85 and F-88 P1): F-85..F-87 against
  a64e3f6 itself, so its passed receipt missed them, and F-88 and F-89 against f57b856. F-86..F-88
  closed on the 12e branch before it landed; F-85 and F-89 were still open in 7a5a207 and 12f
  closed them. All five archive in `12f-sidebar-design.md` with its review.
