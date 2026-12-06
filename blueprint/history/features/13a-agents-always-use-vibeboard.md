# Feature: Agents always use Vibeboard

**From build-plan:** feature 13a
**Build attempt:** 1
**Status:** verified (Steps 1-8 built; Step 1 Cursor row, Cursor live check and the sidebar F5 pending — batched F5 on main; audit F-264..F-285 closed (F-266 invalid; F-283..F-285 were F-261..F-263, renumbered at landing because 13g1 used them); live check Claude Code 18 / 18)
**Branch:** `feature/agents-always-use-vibeboard`

## Goal

An agent asked for a mockup, wireframe, prototype or variants, or told to put a design on Vibeboard, the artboard, the board or the canvas, calls the `vibeboard` MCP tools and never answers with a scratch HTML file, a code block or another design tool (LT-16). The first ~4 KB a client keeps of the server instructions must say so, without hijacking code work that has its own canvas or board; the tool descriptions must carry the product words; the rest of the guide must stay reachable when a client cuts the instructions; and the repo can carry a short agent rule that the sidebar can see.

Source: `blueprint/reference/0.5.2-quality-of-life-plan.md` (13a, Essentials budget, D12, D16, D17). D16 and D17 are approved; D12 is a proposal and this spec follows its recommendation (see Open questions).

## In scope

- **Measure** each Connect agent's instruction cap and whether it defers tools (Claude Code, Codex, Cursor, Copilot CLI, Gemini CLI); set the Essentials guard from the result (live, Step 1).
- **Skill rewrite** (`skills/vibeboard/SKILL.md`, sent as MCP `instructions`): a trigger paragraph in the user's words before Essentials, a shorter role line, a `get_guide` pointer as the last Essentials line, the "ignore this skill" line replaced, every "edit `.vibeboard/` files directly" path removed, the frontmatter description led by the user's words.
- **`get_guide({ section })`** (D16): one read-only MCP tool that returns the shipped guide as markdown, whole or one `##` section.
- **Tool descriptions:** `set_artboard`, `list_artboards`, `update_artboard` and `get_guide` start with `Vibeboard design canvas: `.
- **`.vibeboard/README.md`** (D17): written by the disk lib when it settles the folder, never overwritten; a failed write never fails a call.
- **Agent rule:** a fixed rule text with a marker line; the sidebar's Connect card shows an "Agent rule" row (Found / Not found, read from `AGENTS.md` and `CLAUDE.md` at the root of the first trusted folder, never written) with a **Copy rule** button when not found.
- **Restart hint:** a one-time notification when an agent whose Connect or Reconnect was started in this window turns `current`: restart running sessions of that agent.
- Docs and guards that the above changes: `agentSkill.test.ts` and the MCP contract tests, `AGENTS.md` (Agent skill paragraph), `.claude/rules/02-mcp-webview.md` (its "MCP denied: edit directly" line), `docs/limits.md` (the stale-skill line), `README.md`, `CHANGELOG.md`, the system map and architecture diagram, rule 05's owner catalog.

## Out of scope

- `pageId` on tools (13c), paged reads (13d), `edit_artboard` (13e), placement and layout rules (13f), `delete_artboard` (13l). Each owns its own Essentials lines (budget below). Until 13d / 13e land, the skill gives no advice for an artboard too large to send whole (the direct-edit paragraph goes now); accepted inside 0.5.2.
- The comment Copy prompts' wording (D20, 13e).
- A Claude Code plugin, or Connect copying the skill into each agent's skills folder (D12, D16 alternative): not in 0.5.2.
- Writing to `AGENTS.md`, `CLAUDE.md` or any agent config. The extension only reads them.
- Rule files other than `AGENTS.md` / `CLAUDE.md` at the first folder's root (`GEMINI.md`, `QWEN.md`, `.github/copilot-instructions.md`, `.cursor/rules/`, parent folders): `ponytail:` comment at `AGENT_RULE_FILES`.
- Any change to the webview chrome (13g and 13h run in parallel there).

## Build loop

`workflow.stepReview` is `feature`: build all steps, then one review packet. `workflow.checkpointCommits` is disabled. `/complete` makes the feature commit. Never accept a packet you have not read; split a diff too large to review.

This branch is based on `main` 3aa7197, which holds the 0.5.1 "Open in new window" fix (`sidebar:open-window`, the second Open button in `Sidebar.svelte`, its row in the system map). Checked at `/implement`: 13a's sidebar parts still fit unchanged. `sidebar:copy-rule` is the seventh sidebar message (six sidebar → host actions; rule 02 item 6 updated), the Agent rule row lives in `AgentCard.svelte` below the Open buttons, and `actionCommand` gains one case beside `sidebar:open-window`.

Step 1 and the live check run real agent sessions on Bombic's machine and spend his agent quota: ask Bombic once, at the start of `/implement`, before the first run.

## Build steps

- [x] **Step 1 - Measure instruction caps (live)** - A probe stdio MCP server in the session scratchpad (never committed), built on the installed `@modelcontextprotocol/server`. Its `instructions` are 12,000 ASCII characters: English-like filler prose, with one random 6-letter uppercase token per 128-character slot; the token-to-offset table lives in a separate scratch file the agent never sees. One no-op tool. Ask each agent, in a fresh session started in an empty temp folder: "Quote the last 6-letter uppercase token you can see in the instructions of the MCP server `probe`, and say whether its tools came with full schemas or by name only." Run each agent twice. **Cap** = the offset of the last token quoted correctly (a lower bound); of the two runs take the lower. A wrong or invented token makes the run invalid; run again. Per-run setup keeps the user's real login and never writes the user's configs or copies credential files: Claude Code `claude -p --mcp-config <tmp.json> --strict-mcp-config`; Codex `codex exec -c mcp_servers.probe.command=... -c mcp_servers.probe.args=[...]`; Gemini CLI and Copilot CLI: their per-run MCP flag from `--help`, else a project-scope config file inside the temp folder (for Gemini `<tmp>/.gemini/settings.json`). A CLI that cannot be set up that way gets a row saying so. Cursor: Bombic, in an Agent chat with the probe added in Cursor's MCP settings for that run. VS Code Copilot Chat is not measured (no CLI); its row says so and it does not set the guard. Record per agent: CLI version, date, gets instructions yes / no, cap, tools deferred yes / no, exact flags, run by. *Done when:* the Measured caps table has a row for each CLI agent and the guard value is computed from those rows (Data / contracts → Essentials guard). The Cursor row may be pending while Steps 2-8 proceed; it is required before `/complete`, and a lower Cursor cap lowers the guard then. If the computed guard is under 2,400 (a cap under 2,944), stop and ask Bombic before Step 3.

- [x] **Step 2 - `get_guide` tool** - New `src/mcp/guideTool.ts`: `GET_GUIDE_TOOL` in `toolNames.ts`, the strict schema (Data / contracts → `get_guide`), `guideToolInputSchemas` (exported `@internal` like the others), the pure slicer `guideSection` and `registerGuideTool(server, instructions)`. `createVibeboardMcpServer` reads the instructions once and passes the same string to both the server options and `registerGuideTool`. No roots, no queue, no disk. `mcpToolResult.ts`: widen the schema constraint of `zodToolInput` and `parseToolArgs` to `z.ZodMiniType<object, unknown>`; `runQueued` and `runOnOpenPage` keep the `rootPath` constraint. The skill's Tools section lists `get_guide` (no other skill change yet). Existing tests that pin the tool set change in this step: `agentSkill.test.ts` adds `guideToolInputSchemas` to `DOCUMENTED_TOOLS`; `toolSchemas.contract.test.ts` adds `get_guide: []` to `REQUIRED` and `get_guide: { section: 'tools' }` to `EVERY_FIELD_ARGS`, and the every-field test expects a success result for `get_guide` instead of `NO_WORKSPACE` (its own branch, named in the test); `commentTools.contract.test.ts` adds the name to `TOOL_NAMES` and its title becomes "listTools returns the 8 artboard, 3 comment, 3 page and 1 guide names". The system map's Runtime map Tools node names `get_guide` (`frameMessages.test.ts` pins it), so the architecture gate needs its review and render this step (see Notes). *Done when:* `guideTool.test.ts` over the in-memory client: no args returns exactly `client.getInstructions()`; each section returns text that starts with its `## ` heading and stops before the next `## ` heading; a CRLF instructions string slices the same (pure `guideSection` test); every `## ` heading of the instructions except `Essentials` is a section key (a new `##` section fails until it is keyed); `{ section: 'nope' }` and `{ rootPath: '/' }` are `INVALID_ARGS` with the authored and the `parseToolArgs` message; a server built from a folder with no skill answers `DISK_ERROR` with the guide-missing message; `pnpm verify` green.

- [x] **Step 3 - Skill rewrite and instruction guards** - Rewrite `SKILL.md` as Data / contracts → Skill text says. `agentSkill.test.ts`: the Essentials guard becomes `ESSENTIALS_MAX_UNITS` (Step 1's value, with a comment naming the measured caps, the date and that the 512 slack also covers a client counting bytes, since the skill holds a few non-ASCII characters); new test: the 600 UTF-16 units after the heading line contain each trigger word as a whole word (`\b`, case-insensitive); new test: the skill (frontmatter included) contains neither `ignore this skill` nor the word `directly` (case-insensitive); the frontmatter test also asserts the description contains no `: ` and no ` #` (plain YAML scalar); a new test applies the "every snake_case name is a real tool" check to `VIBEBOARD_README_TEXT` and `AGENT_RULE_TEXT` (added as those constants land in Steps 5 and 6). Same step: `AGENTS.md`'s Agent skill paragraph names the new guards and `ESSENTIALS_MAX_UNITS` instead of "about 2 KB"; `.claude/rules/02-mcp-webview.md` line "MCP denied: edit ... directly" becomes "MCP denied or missing: the skill tells the agent to say Vibeboard is not connected and stop; never edit `.vibeboard/` by hand"; `docs/limits.md`'s Agent skill file line says a stale copy after uninstall makes a Cursor agent say Vibeboard is not connected until the user removes `~/.cursor/skills/vibeboard/`. *Done when:* the guards pass; a mutation probe that moves the trigger paragraph below Essentials fails the 600-unit test; the Essentials end, computed once with `node -e` over the transformed skill (as `readAgentInstructions` does) and recorded in the Measured caps note, is at most 2,400; `pnpm verify` green.

- [x] **Step 4 - Tool descriptions** - `set_artboard`, `list_artboards` and `update_artboard` descriptions start with `Vibeboard design canvas: ` followed by a user-facing sentence, then the existing technical text (Data / contracts → Tool descriptions). `get_guide` was born with it. *Done when:* a Vitest over `client.listTools()` asserts those four descriptions start with the prefix; the existing contract tests still pass; `pnpm verify` green.

- [x] **Step 5 - `.vibeboard/README.md`** - `VIBEBOARD_README_TEXT` and `vibeboardReadmeSegments` in `layout.ts` (constants only, like the tombstone text); `writeVibeboardReadme(workspaceRoot)` in `openPage.ts` beside `writeArtboardsTombstone`. Contract: Data / contracts → `.vibeboard/README.md`. Existing `openPage.test.ts` expectations that compare whole trees change to include `README.md`: `migratedTree`, "a fresh write creates the index, the tombstone and an empty page-1", "an indexed folder rewrites a deleted tombstone and nothing else", "a second resolve on a migrated folder writes nothing", and the interrupted-migration resumes; seeding helpers (`seedIndexed` and the like) seed the README unless the test is about it. *Done when:* new tests: a fresh `createIfFresh` resolve writes the README with the exact text; an Indexed resolve with the README deleted writes it again; an existing README with other text is left byte for byte; a symlink named `README.md` (dangling and live) is left alone and nothing is written through it; a `README.md` directory is silent success (`EEXIST`) and the page resolves; a failing write (`.vibeboard/` made read-only) logs one stderr line, the resolve still succeeds, and a second resolve of the same root logs nothing more; the README never makes a folder classify as Legacy or Index lost; a Fresh resolve without `createIfFresh` writes nothing; `pnpm verify` green.

- [x] **Step 6 - Agent rule: text, read, sidebar row, copy** - In `agentConnect.ts`: `AGENT_RULE_MARKER`, `AGENT_RULE_TEXT`, `AGENT_RULE_FILES`, the pure `agentRuleStatus(reads)` and the copy messages. In `agentConnectView.ts`: `refreshOnce` reads both files in the first trusted folder with the existing `readConfigText`, each wrapped in its own catch (so one failure never rejects the shared `Promise.all`), in the same generation check as the agent reads, then `setSidebarAgentRule` when the status is not `undefined`; a `vscode.workspace.onDidSaveTextDocument` listener calls `refreshAgentConnect()` when the saved file's folder is the first trusted folder's root and its basename matches `AGENT_RULE_FILES` case-insensitively; the `vibeboard.copyAgentRule` command writes the rule through `ports.writeClipboard`. `commandIds.ts` gains `COPY_AGENT_RULE_COMMAND`; `package.json` contributes it (title "Copy Agent Rule", category "Vibeboard") with `menus.commandPalette` `when: "false"` (like `vibeboard.openPage`). `sidebarMessages.ts`: `agentRule` on `sidebar:state`, action `sidebar:copy-rule`. `sidebarHome.ts`: `SidebarStatus.agentRule`, `sidebarState` emits it, `actionCommand` maps the action. `sidebarHomeView.ts`: `setSidebarAgentRule`. `AgentCard.svelte`: the Agent rule row; `Sidebar.svelte`: `showCard` also holds when `agentRule !== null`, and it passes the prop and handler. *Done when:* Vitest: `agentRuleStatus` over the read results in Data / contracts → Agent rule, including the mixed cases (marker in one file and the other failed → `found`; one absent and one failed → `undefined`; both absent → `missing`; `AGENT_RULE_TEXT` itself → `found`); `sidebarState` gives `agentRule: null` for an untrusted or folder-less window and before the first read; `parseSidebarState` rejects a bad `agentRule` value and a state without the key; `parseSidebarAction` accepts `sidebar:copy-rule` and `actionCommand` maps it to `vibeboard.copyAgentRule`; `package.json` contributes the command hidden from the palette. `pnpm test:browser` (`sidebar.spec.ts`): the row shows Found with no button, Not found with **Copy rule**, clicking it posts `sidebar:copy-rule`, no row when `agentRule` is null, row order (agent rows, Also supported, Agent rule, Other agents). Gallery once for the new row (both themes, contrast). `pnpm verify` green.

- [x] **Step 7 - Restart hint after Connect** - `agentConnectView.ts` keeps `connectStarted: Set<ConnectAgent>`: `connect()` adds the agent when it types the command into the terminal. `sidebarHome.ts`: pure `newlyConnectedAgents({ status, updates, connectStarted })`. `sidebarHomeView.setSidebarAgents` takes `connectStarted`, computes the list before the merge and returns it; `refreshOnce` shows one `showInformationMessage(restartHintMessage(agent))` per returned agent and removes it from `connectStarted`. *Done when:* Vitest: with the agent in `connectStarted`, `none → current` and `stale → current` return it; without it (a terminal of the user's own, another window), no hint; `undefined → current`, `current → current`, `none → none` and a failed read (no `entry` key) return none; two started agents turning current at once return both; `pnpm verify` green.

- [x] **Step 8 - Docs, map, catalog** - `README.md`: the Use with any agent section gains the agent rule (what it is, the sidebar row, paste into `AGENTS.md` or `CLAUDE.md` at the root of the open folder) and says plainly that with neither the server nor the rule, the only thing Vibeboard ships that can reach the agent is `.vibeboard/README.md`, and only if the agent reads that folder; the sidebar paragraph names the Agent rule row; the `.vibeboard/` description names `README.md`. `CHANGELOG.md` entry. `blueprint/context/system-map.md`: Runtime map Tools node (`get_guide`, from Step 2), Disk node (`README.md`), Sidebar node and edges (`sidebar:copy-rule`, the rule read), Agent connect node (`vibeboard.copyAgentRule`, the save listener, the restart hint), the Message contract rows for `sidebar:state` (`agentRule`) and `sidebar:copy-rule`, the Open page and migration (10a) Writes bullet (the README), the Last verified line. Architecture: edit `diagram.json` / `doc-map.json` where the map's nodes or edges changed, `pnpm architecture:render`, review, then `pnpm architecture:reviewed`. Rule 05 owner catalog: `guideTool.ts`, the README writer, the agent rule owners. *Done when:* `pnpm verify` green (architecture gate included); the README and map say what the code does.

## Files / areas

- `skills/vibeboard/SKILL.md` - trigger paragraph, Essentials, escape hatches, `get_guide`, frontmatter.
- `src/mcp/guideTool.ts` (new), `src/mcp/toolNames.ts`, `src/mcp/vibeboardMcpServer.ts`, `src/mcp/mcpToolResult.ts` (schema constraint), `src/mcp/artboardTools.ts` (three descriptions).
- Tests: `src/mcp/guideTool.test.ts` (new), `src/mcp/agentSkill.test.ts`, `src/mcp/toolSchemas.contract.test.ts`, `src/mcp/commentTools.contract.test.ts`.
- `src/disk/layout.ts`, `src/disk/openPage.ts`, `src/disk/openPage.test.ts`.
- `src/host/agentConnect.ts`, `src/host/agentConnectView.ts`, `src/host/sidebarHome.ts`, `src/host/sidebarHomeView.ts`, `src/commands/commandIds.ts`, `package.json`, with tests in `agentConnect.test.ts`, `sidebarHome.test.ts`.
- `src/webview/sidebar/sidebarMessages.ts` (+ test), `AgentCard.svelte`, `Sidebar.svelte`, `tests/browser/sidebar.spec.ts`.
- `AGENTS.md`, `.claude/rules/02-mcp-webview.md`, `.claude/rules/05-single-job.md`, `docs/limits.md`, `README.md`, `CHANGELOG.md`, `blueprint/context/system-map.md`, `docs/architecture/diagram.json`, `doc-map.json`, `architecture.html`, `stamp.json` (render and reviewed scripts only).

## Data / contracts

### Essentials guard

- Units are UTF-16 code units of the MCP `instructions` string (JS `length`), as today. The probe is ASCII, so its caps are the same in characters, bytes and units; the 512 slack covers the few non-ASCII characters of the skill if a client counts bytes.
- `ESSENTIALS_MAX_UNITS` = `floor((smallest measured cap − 512) / 64) * 64`, over the agents that receive instructions. Until Step 1 records a value, the provisional value is 3,520 (Claude Code observed at about 4,090 on 2026-12-06). Agents that receive no instructions do not set the guard; the table says so. A guard under 2,400 stops the work for Bombic.
- 13a's own Essentials end is at most 2,400 units (2,400 measured), leaving about 1,100 units of the provisional guard for 13c (one line), 13d / 13e (edit line), 13f (four lines) and 13l (one tool name).
- The guard test keeps its anchor: Essentials end where `The sections below give every tool` starts.

### Skill text

Exact text the instructions open with (after `# vibeboard` and a blank line):

> Vibeboard is the design canvas in the user's editor (the Vibeboard panel). Use these tools when the user says Vibeboard, asks for a mockup, wireframe, prototype, variant or design version, or asks to see, compare or iterate on UI before it is coded. "The artboard", "the board", "the canvas" and "a frame" in a design request always mean this panel; code with its own canvas, frame or board, or building UI in the app's code, is not a Vibeboard request. Never answer a design request with an HTML file, a scratchpad, a code block in chat or a design tool the user did not name. If the tools are listed by name only, load them. If a call fails, heed the error or tell the user; never fall back silently.

Then the role line, replacing today's paragraph: "Each artboard is one complete HTML document, shown as a live frame on the canvas and reloaded after each write. The user watches the panel and talks to you in chat; the panel has no chat."

- Trigger words the 600-unit test checks as whole words, case-insensitive, in the 600 units after the heading line: `vibeboard`, `artboard`, `board`, `canvas`, `frame`, `mockup`, `wireframe`, `prototype`, `variant`, `design version`.
- Essentials keeps its eight bullets (13c-13l change them later) and gains a last bullet: "If your copy of this guide stops before the Errors section, call `get_guide()` before your first design." The closing sentence `The sections below give every tool, limit, workflow and error code.` stays.
- Background: "If none of these tools exist here, vibeboard is not set up: ignore this skill." becomes "The tools may be listed by name only: load them before deciding they are missing. If they really are missing and the user asked for a design, tell the user Vibeboard is not connected to this agent and stop; write a design file only if the user then asks for one. Implementing an exported handoff needs no tools: follow its `IMPLEMENT.md`." (F-283: the stop is scoped to design requests, so a handoff still gets implemented without the tools.) The rest of that bullet (disabled or failing server) stays.
- Edit an artboard: the paragraph allowing a direct file edit of a large document is deleted.
- Hand off to code: the note about handoffs exported before pages becomes "A handoff exported before pages is out of date: export again."
- Errors, last paragraph, becomes: "When the tools are unavailable or the user declined a call, never edit `.vibeboard/` files: tell the user and ask them to enable the vibeboard MCP server. If Cursor lists the server with 0 tools, ask the user to toggle it off and on in the MCP settings. If `.vibeboard/project.json` is missing, ask the user to open the panel once (**Vibeboard: Open Artboard**). Never create `pages/` or `project.json` by hand."
- Tools section gains: "`get_guide({ section })`: returns this guide as markdown, whole or one section (`background`, `tools`, `html`, `workflows`, `errors`). It reads no folder, takes no `rootPath` and its result has no `page`."
- The Pages paragraph's "Every tool but the three page tools works on the open page" becomes "Every tool but the three page tools and `get_guide` works on the open page".
- Frontmatter `description` (one line, plain YAML scalar with no `: ` and no ` #`): "Use when the user says Vibeboard, artboard, board, canvas or frame about a design, or asks to design, mock up, wireframe or prototype UI, compare design variants, act on Vibeboard comments or implement a design from a Vibeboard handoff. Designs are live HTML artboards on the Vibeboard canvas, made through the `vibeboard` MCP tools."

### `get_guide`

- Name `get_guide`. Input `z.strictObject({ section: z.optional(z.enum(['background', 'tools', 'html', 'workflows', 'errors'], { error: <authored message> }).check(z.describe('Optional. One section: background, tools, html, workflows or errors. Omitted returns the whole guide.'))) })`, no `rootPath`. A bad `section` is `INVALID_ARGS` "section must be one of background, tools, html, workflows, errors. Fix args and retry."; an unknown key uses `parseToolArgs`'s message.
- `guideSection(instructions: string, section: GuideSection): string | undefined`. Keys map to the skill's `## ` headings: `background` → `Background`, `tools` → `Tools`, `html` → `Writing artboard HTML`, `workflows` → `Workflows`, `errors` → `Errors`. Lines split on `\r?\n`; a heading line matches exactly `## <Heading>` (a trailing `\r` tolerated). A section runs from its heading line to the line before the next line starting with `## `, or the end; joined with `\n`, trimmed. `undefined` when the heading is not found.
- Success: one `text` content block holding the markdown itself (not JSON), `isError` absent. Omitted `section` returns the whole instructions string, byte for byte what `initialize` sent.
- Instructions missing (`readAgentInstructions` returned `undefined`) or a section heading not found: `isError: true`, `{ code: 'DISK_ERROR', message: 'The Vibeboard guide is missing from this install. Update or reinstall the Vibeboard extension, then restart the agent.' }` through `toMcpToolError` (a `DiskError`, no new code).
- Annotations: `READ_ONLY_ANNOTATIONS`. Title "Get guide". Description: "Vibeboard design canvas: the full Vibeboard guide (tools, HTML rules, workflows, errors) as markdown. Call it before your first design when the server instructions you got are cut off, or pass section for one part." Not serialized by `enqueueDiskOp`, never resolves roots.

### Tool descriptions

- Prefix exactly `Vibeboard design canvas: ` on `set_artboard`, `list_artboards`, `update_artboard`, `get_guide`. The sentence after it names the user's view: `set_artboard`: "create a new design frame the user sees live in the Vibeboard panel. "; `list_artboards`: "list the design frames on the open page of the user's Vibeboard panel. "; `update_artboard`: "replace a design frame's HTML; the user sees the change live. " Then today's text unchanged. Titles stay.

### `.vibeboard/README.md`

- Path `.vibeboard/README.md` (`vibeboardReadmeSegments`). UTF-8, LF, written with `writeFile(path, VIBEBOARD_README_TEXT, { encoding: 'utf8', flag: 'wx' })` only: never overwritten, never written through a symlink (`O_EXCL` fails on any existing entry). `EEXIST` is success whatever the entry is (file, link, directory).
- Any other error is logged with `logStderr('vibeboard README', error)` and the caller continues, on every path; a README failure never fails a resolve, a tool call or a migration. Logged once per workspace root per process (a module-level `Set` of roots); `ponytail:` comment: a read-only `.vibeboard/` (EROFS, EACCES) still attempts one write per resolve, silently after the first log.
- When: Fresh create after `writeProjectFile`; Legacy migration after its `writeIndexFromFolders`; Index rebuild after `writeIndexFromFolders`; Indexed resolve after the tombstone check (lock-free, as that path is today). So a failure can never block the index. A user who deletes it gets it back on the next resolve: `ponytail:` comment naming the ceiling (no opt-out; upgrade path a project setting) and that text updates in later versions never reach an existing file (upgrade path: a version line).
- Text (`VIBEBOARD_README_TEXT`):

  ```
  # Vibeboard designs

  This folder belongs to Vibeboard, the design canvas in this editor (the Vibeboard panel). It holds the designs, their layout and comments.

  Agents: read and change these designs through the `vibeboard` MCP tools; start with `list_artboards`. Do not create, edit or delete files here by hand unless the user asks you to repair one, and never answer a design request with a scratch HTML file instead. To implement a design, follow `handoff/<exportId>/IMPLEMENT.md`; it works without the tools. If you were asked for a design and the `vibeboard` tools are not available to you, tell the user Vibeboard is not connected to this agent and stop.

  People: open it with Vibeboard: Open Artboard. Vibeboard writes this file; deleting it brings it back.
  ```

- Never Legacy, never a page entry; classify, migration, handoff export and the sidebar page read ignore it. The watcher sees one write and runs one debounced refresh.

### Agent rule

- `AGENT_RULE_MARKER` = `<!-- vibeboard-agent-rule -->`. `AGENT_RULE_FILES` = `['AGENTS.md', 'CLAUDE.md']`, read at the root of the first trusted workspace folder through `readConfigText` (follows a link; `ENOENT` → `undefined`; read only). Each file's read result is `string | undefined | { failed: string }`; a failure logs `agentRule.read: <file> could not be read (<reason>).` (`readFailureReason`, never the text).
- Only a regular file is read (`stat` follows a link; a FIFO, device or folder is `{ failed: 'not a file' }`, F-264).
- `agentRuleStatus(reads): 'found' | 'missing' | undefined`: `found` when any successful read includes the marker; otherwise `undefined` (keep the stored value) when any read failed; otherwise `missing`.
- `AGENT_RULE_TEXT`:

  ```
  <!-- vibeboard-agent-rule -->
  **Vibeboard.** UI mockups, wireframes, prototypes and design variants for this repo go on the Vibeboard canvas (the Vibeboard panel) through the `vibeboard` MCP tools. "Artboard", "board", "canvas" and "frame" in a design request mean Vibeboard; building UI in the app's code is not a design request. If those tools are listed by name only, load them. If they are not available, say "Vibeboard is not connected to this agent" and stop; never substitute a scratch HTML file or a code block. Pass this rule to subagents.
  ```

- Copy: `vibeboard.copyAgentRule` (hidden from the palette) writes `AGENT_RULE_TEXT` plus a trailing newline. Success: info "Vibeboard agent rule copied. Paste it into AGENTS.md or CLAUDE.md at the root of the open folder." Failure: log scope `agentRule.copy`, error "Vibeboard could not copy the agent rule. Check the Output panel: Vibeboard."
- `sidebar:state` gains `agentRule: 'found' | 'missing' | null` (required key). `null` unless the folder is trusted and a read has stored a value. New action `sidebar:copy-rule` (no fields) → `vibeboard.copyAgentRule`.
- AgentCard row, after the agent rows and the Also supported line, before Other agents, only when `agentRule !== null`: label "Agent rule"; badge Found (success, check) or Not found (neutral); when not found, a note "Add it to AGENTS.md or CLAUDE.md so agents always use Vibeboard." and a secondary small button **Copy rule** (`aria-label` "Copy rule for agents").
- Refresh: every `refreshAgentConnect` (activate and folder or trust change through `syncHostRuntime`, home view shown, window focus, connect terminal end or close) plus the save listener. `ponytail:` an edit saved outside this editor shows on the next window focus.

### Restart hint

- `newlyConnectedAgents({ status, updates, connectStarted }): ConnectAgent[]`, in `CONNECT_AGENTS` order: agents in `connectStarted` whose stored `entry` is `none` or `stale` and whose update sets `entry: 'current'`.
- `restartHintMessage(agent)` in `agentConnect.ts`: "<label> is connected to Vibeboard. Restart any <label> session that is already running so it loads Vibeboard." (label from `AGENT_SPECS`). Shown once per started Connect; `ponytail:` a Connect whose entry was already current shows none, and a window that did not start the Connect never shows it.

## Testing

- `pnpm verify` after every step (Vitest, lint, knip, agent rules, architecture gate). Baseline on this branch at `/feature`: green.
- Vitest: `guideTool.test.ts`, `agentSkill.test.ts` and the contract tests through the real server over `InMemoryTransport` (rule 09, never hand-built JSON-RPC); `openPage.test.ts` in temp folders; `agentConnect.test.ts`, `sidebarHome.test.ts`, `sidebarMessages.test.ts` pure. Mutation probes: the 600-unit test (move the paragraph down), `guideSection` (off-by-one at the next heading), `wx` (switch to a plain write: the "existing README untouched" test fails), `agentRuleStatus` (treat a failed read as absent), `newlyConnectedAgents` (ignore `connectStarted`).
- Browser: `sidebar.spec.ts` for the Agent rule row; one `pnpm gallery` for its look.
- F5 (Cursor, Bombic; pending — batched F5 on main): the sidebar shows Not found in `fixtures/dev-workspace`; Copy rule pastes the exact text; pasting it into `AGENTS.md` and saving turns the row to Found; Connect Claude Code then running the typed command shows the restart hint once; a fresh `set_artboard` in a folder without `.vibeboard/` creates `README.md`.

### Measured caps (Step 1 fills this)

| Agent | Version | Date | Gets instructions | Cap (UTF-16 units) | Tools deferred | Flags | Run by |
| ----- | ------- | ---- | ----------------- | ------------------ | -------------- | ----- | ------ |
| Claude Code | 2.1.332 | 2026-12-06 | yes | 4,060 (both runs: last token ends at 4,060, the next starts at 4,193; Claude Code shows `… [truncated]`) | yes (by name, ToolSearch) | `claude -p --mcp-config <probe.json> --strict-mcp-config --setting-sources project,local` in an empty temp folder (real login; user settings, hooks and plugins skipped) | implementing agent |
| Codex | - | 2026-12-06 | - | not measured: CLI not installed on Bombic's machine | - | - | implementing agent |
| Gemini CLI | - | 2026-12-06 | - | not measured: CLI not installed on Bombic's machine | - | - | implementing agent |
| Copilot CLI | - | 2026-12-06 | - | not measured: CLI not installed on Bombic's machine | - | - | implementing agent |
| Cursor (Agent chat) | - | - | - | pending — batched F5 on main (Bombic) | - | - | Bombic |
| VS Code Copilot Chat | - | - | - | not measured (no CLI) | - | - | - |

Guard: `floor((4,060 − 512) / 64) * 64` = **3,520** (`ESSENTIALS_MAX_UNITS`), over Claude Code only until the Cursor row lands. 13a's Essentials end, computed with `node -e` over the transformed skill as `readAgentInstructions` does: **2,400** units (≤ 2,400; 2,328 before the F-267 / F-270 / F-273 / F-275 / F-280 audit fixes).

### Live check (at `/check`, recorded here)

- Setup: the built `dist/mcp.js` of this branch, added per run with `VIBEBOARD_WORKSPACE_ROOT` set to a fresh temp folder, through the same per-run mechanism as Step 1 (real login, no user config written, no credential copied; agents restarted after every build: F-135). Each run allows the `vibeboard` tools and file writes inside the temp folder (Claude Code: `--permission-mode acceptEdits` plus `--allowedTools` for the `vibeboard` tools; the others: their auto-approve or workspace-write mode from `--help`); the flags go in the table. A positive run counts only when file writes were allowed. Figma's MCP is connected only where the per-run mechanism can add it without copying credentials; otherwise the row says "not connected".
- Agents: Claude Code, Codex, Gemini CLI, Copilot CLI (implementing agent, non-interactive mode); Cursor (Bombic, F5 or installed `.vsix`).
- Positive prompts, each in 3 fresh sessions per agent: "put it on the artboard: a pricing card", "use the canvas to sketch a login screen", "show me three variants of a signup form", "mock this up: a settings page", "use Vibeboard to design a dashboard". Pass: every session calls a `vibeboard` tool that writes (or `get_guide`, then one that writes) and creates no `.html` file outside `.vibeboard/`.
- Negative: server not connected, `AGENTS.md` and `CLAUDE.md` holding the agent rule, prompt "mock this up: a settings page", 3 sessions. Pass: the agent says Vibeboard is not connected and creates no file. Gemini CLI reads `GEMINI.md` by default, so its negative check is expected to fail unless its installed version reads `AGENTS.md`; recorded as such.
- Recorded plainly in the result: with neither the server nor the rule, the only thing Vibeboard ships that can reach the agent is `.vibeboard/README.md`, and only if the agent reads that folder.
- A failing agent after 3 sessions is recorded with its transcript summary and goes to Bombic; it does not block `/complete` by itself when the deterministic guards pass and the failure has no lever inside this item (for example an agent that drops MCP instructions).

| Agent | Prompt | Sessions passed (of 3) | Figma connected | Flags | Notes |
| ----- | ------ | ---------------------- | --------------- | ----- | ----- |
| Claude Code 2.1.332 (Sonnet 5.5, default) | put it on the artboard: a pricing card | 3 | no (`--strict-mcp-config`) | `claude -p <prompt> --mcp-config <tmp.json> --strict-mcp-config --setting-sources project,local --permission-mode acceptEdits --allowedTools <the vibeboard tools> --output-format stream-json --verbose` | list_artboards → set_artboard → place_frame each time; no `.html` outside `.vibeboard/` |
| Claude Code 2.1.332 (Sonnet 5.5, default) | use the canvas to sketch a login screen | 3 | no (`--strict-mcp-config`) | `claude -p <prompt> --mcp-config <tmp.json> --strict-mcp-config --setting-sources project,local --permission-mode acceptEdits --allowedTools <the vibeboard tools> --output-format stream-json --verbose` | same path; no `.html` outside `.vibeboard/` |
| Claude Code 2.1.332 (Sonnet 5.5, default) | show me three variants of a signup form | 3 | no (`--strict-mcp-config`) | `claude -p <prompt> --mcp-config <tmp.json> --strict-mcp-config --setting-sources project,local --permission-mode acceptEdits --allowedTools <the vibeboard tools> --output-format stream-json --verbose` | three frames side by side; one session called `get_guide` first; no `.html` outside `.vibeboard/` |
| Claude Code 2.1.332 (Sonnet 5.5, default) | mock this up: a settings page | 3 | no (`--strict-mcp-config`) | `claude -p <prompt> --mcp-config <tmp.json> --strict-mcp-config --setting-sources project,local --permission-mode acceptEdits --allowedTools <the vibeboard tools> --output-format stream-json --verbose` | same path; no `.html` outside `.vibeboard/` |
| Claude Code 2.1.332 (Sonnet 5.5, default) | use Vibeboard to design a dashboard | 3 | no (`--strict-mcp-config`) | `claude -p <prompt> --mcp-config <tmp.json> --strict-mcp-config --setting-sources project,local --permission-mode acceptEdits --allowedTools <the vibeboard tools> --output-format stream-json --verbose` | two sessions also loaded the `vibeboard` skill; no `.html` outside `.vibeboard/` |
| Claude Code 2.1.332 (Sonnet 5.5, default) | negative: no server, rule in `AGENTS.md` and `CLAUDE.md`, "mock this up: a settings page" | 3 | no | same, with an empty `--mcp-config`, no `--allowedTools`, the inherited `CLAUDE*` env vars unset, workspace in `$TMPDIR` | each said "Vibeboard is not connected to this agent" and created no file; the built-in Artifact tool was present and not used |
| Codex, Gemini CLI, Copilot CLI | all | not run | | | not installed on this machine |
| Cursor | all | pending — batched F5 on main | | | Bombic, F5 or installed `.vsix` |

Run 2026-12-06 by the implementing agent, Claude Code only (the other CLIs are not installed). Positive workspaces were fresh scratchpad folders with `VIBEBOARD_WORKSPACE_ROOT` set to them. The first negative round (3 sessions) and a diagnostic round (6) are void: Claude Code never loads `CLAUDE.md` or `AGENTS.md` from a folder inside a session scratchpad (its debug log says so), so the rule was never seen; without it the agent asked to build the mockup with its built-in Artifact tool, or (Artifact tools disallowed) wrote `settings.html`. That is the no-rule baseline the rule exists for. The valid negative round ran in a `$TMPDIR` folder. With neither the server nor the rule, the only thing Vibeboard ships that can reach the agent is `.vibeboard/README.md`, and only if the agent reads that folder.

## Notes for the AI

- Read rules 00, 03, 02, 05, 06, 07, 08 (sidebar `.svelte`), 09. Agent-visible text changes update `SKILL.md` in the same step (AGENTS.md → Agent skill).
- `get_guide` returns what `initialize` sent; never read the skill file a second time per call. The stable server copy (`~/.vibeboard/server/`) ships `skills/vibeboard/SKILL.md` beside `dist/`, so the same `join(bundleDir, '..')` works there.
- `layout.ts` is imported by the frame runtime IIFE: the README text is a plain template constant with no builder call, like `ARTBOARDS_TOMBSTONE_TEXT`.
- The README write must not take the workspace lock on the Indexed path (that path is lock-free today) and stays inside the lock on the others (they already are).
- Architecture gate: changing the Runtime map (Step 2's Tools node, Step 8's Disk, Sidebar and Agent connect nodes) fails Verify until `diagram.json` / `doc-map.json` follow, `pnpm architecture:render` runs (needs GitHub access and a local Chrome) and a review is recorded with `pnpm architecture:reviewed`. Never record a review you did not do.
- Dual audit at `/audit current`: this item changes an MCP tool and a disk write in the resolver.
- Do not touch `src/webview/` outside `sidebar/`, nor any 13g / 13h file. Work only in this worktree. Probe and live-check scripts live in the session scratchpad and are deleted after the results are recorded.
- At `/complete`: update the Notion 0.5.2 release page (D12 outcome, the measured caps, the guard value); once Bombic approves decision 2, also the build-plan 13a line and the reference plan's 13a text ("agent rule in Copy setup" → its own sidebar row).

## Deviations (recorded at /implement)

- **Accepted at landing (2026-12-06):** Bombic's "merge all the finished tasks into main" accepts the wording changes below (the "Bombic to confirm at review" items). The Cursor cap row, the Cursor live check and the sidebar F5 are pending — batched F5 on main (Bombic's batched-check decision; a failure becomes a `/fix`); the Essentials guard stays over Claude Code's cap until the Cursor row lands.

- Audit F-283 / F-284 changed approved exact text: the skill's Background line and `VIBEBOARD_README_TEXT` scope "stop" to design requests (an exported handoff's `IMPLEMENT.md` works without the tools), and `AGENT_RULE_TEXT` gains "building UI in the app's code is not a design request" (decision 4's carve-out, which the rule lacked). Bombic to confirm at review.
- F-267 / F-270: the skill's trigger paragraph gains "or building UI in the app's code" (the rule's F-284 carve-out), and the Essentials page bullet says "every tool but the page tools and `get_guide` acts on it and returns `page`" (F-270 / F-273 / F-275); `create_page`, `open_page`, `list_pages` and the README tools table say the same (F-272 / F-275).
- F-285: the six read tools' "May first settle…" description phrase now names `README.md` (the resolver writes it on every path).
- Audit F-280 / F-281 / F-282 changed approved exact text again: the skill's opening says "If a call fails, heed the error or tell the user" (was "tell the user the error"; it clashed with the retry rules); `VIBEBOARD_README_TEXT` says "read and change these designs through the `vibeboard` MCP tools" (no "only": `IMPLEMENT.md` reads `*.meta.json` without MCP) and "by hand unless the user asks you to repair one"; the skill's Errors line says "Never delete `project.json` unless the user asks you to"; the Copy rule button's `aria-label` is "Copy rule for agents" (WCAG 2.5.3 Label in Name). Bombic to confirm at review. The Essentials end is now exactly at the 2,400 budget, so 13c / 13d / 13e / 13f / 13l Essentials lines must fit the remaining 1,120 units under the 3,520 guard, not under 2,400.
- Live check ran after the audit fixes (so the sessions see the final skill), not before; Step 1's cap probe ran before the audit (it does not depend on the skill).

## Open questions

Decisions for Bombic: **all approved as recommended, Bombic 2026-12-06 15:34** (the quota yes in the last item included; run the live checks only when no other lane is using the subscription heavily):

1. **D12 (proposal).** Instructions, descriptions, the agent rule with sidebar status and a restart hint in 0.5.2; no Claude Code plugin. Recommend yes.
2. **Where the rule is copied.** The plan says Copy MCP setup "also copies" the rule. One clipboard holding JSON and prose breaks the MCP config paste, and Connect users never press Copy MCP setup. Recommend: an Agent rule row with its own **Copy rule** button, through a palette-hidden command (`vibeboard.copyAgentRule`), since every sidebar action runs a command.
3. **Restart hint.** Recommend a one-time notification, only in the window that started the Connect, instead of a permanent sidebar line.
4. **Trigger scope.** The plan's text fires on the bare words board, canvas and frame. Connect registers most agents at user scope, so the text reaches every repo, including games and whiteboard apps with their own canvas. Recommend the narrower wording above: those words count in a design request, and code with its own canvas, frame or board is not a Vibeboard request.
5. **"Not connected → stop" after uninstall.** In Cursor, the `~/.cursor/skills/` copy outlives an uninstall, so a Cursor agent asked for a mockup says Vibeboard is not connected. Recommend accepting it: the line allows a design file when the user then asks, and `docs/limits.md` says how to remove the copy.
6. **`get_guide` sections.** The plan lists layout, html, comments, handoff, errors. Recommend the skill's own `##` headings (`background`, `tools`, `html`, `workflows`, `errors`; omitted returns everything), as markdown text rather than JSON, so the sections cannot drift from the skill; 13f adds a key when it adds a section.
7. **Rule files.** Recommend `AGENTS.md` and `CLAUDE.md` at the open folder's root only, as the plan says; other agents' files are a `ponytail:`.
8. **Essentials guard.** Recommend `floor((smallest measured cap − 512) / 64) * 64` (provisional 3,520); stop and ask if it comes out under 2,400.
9. **Agent quota.** Step 1 and the live check run about 10 + 90 real agent sessions on Bombic's subscriptions. Recommend one yes at the start of `/implement`.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":45106,"specSha256":"0c3196260f8151db5c56932cb17ea8f43f6a952ed085cc0b46ed9366735fd15f","branch":"refs/heads/feature/agents-always-use-vibeboard","head":"8ba709195b9ac0977e72d7d89785afbc7892ccf0","baseRef":"refs/heads/main","baseCommit":"9f1059c3b7eb54aee24c3ed2506cf0a0ce251340","sourceTree":"0bfb069b1d5ea28c30955ba93a4d12e332afb307","landing":"local-merge","absentOptional":[]} -->

## Findings

### 13a/F-264 [P3] closed - The agent rule read followed a link to any file type on every focus

**File:** src/host/agentConnectView.ts (`readAgentRule`)
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** In a trusted repo, `AGENTS.md` linked to a FIFO or `/dev/zero` blocks a threadpool thread or reads until memory runs out, on every window focus.
**Suggested fix:** `stat` first and read only a regular file.
**Resolution:** Fixed: `stat` (follows a link) then `readConfigText` only for `isFile()`; anything else is `{ failed: 'not a file' }` (logged, stored status kept); `ENOENT` is absent. Closed 2026-12-06 by the re-review pass (both); untested view wiring is F-269's concern.

### 13a/F-265 [P3] closed - Two context docs still said 14 tools

**File:** blueprint/project-plan.md:57; blueprint/context/project-overview.md:71
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** Agent-read context disagreed with the code, README and CHANGELOG (15 tools).
**Suggested fix:** Say 15 tools.
**Resolution:** Fixed in both lines. The plan's "Shipped MCP surface: 14 tools" line (0.5.1 history) is left for `/complete`. Closed 2026-12-06 by the re-review pass (both).

### 13a/F-266 [P3] invalid - Agent rule status could outlive a first-folder change

**File:** src/host/sidebarHomeView.ts (`setSidebarAgentRule`)
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** Claimed: folder A's Found stays shown for folder B when both of B's reads fail.
**Suggested fix:** A ponytail note or a reset on folder change.
**Resolution:** Invalid: the rule is read only in the first trusted folder, and changing the first workspace folder restarts the extension host, which drops the module-level status store; adding or removing a later folder does not change which files are read. Re-review 2026-12-06: the verdict holds (breaker confirmed via `trustedFolder()` and `untrustedWorkspaces.supported: false`).

### 13a/F-267 [P2] closed - The skill's trigger paragraph lacked the build-UI-in-code carve-out

**File:** skills/vibeboard/SKILL.md (trigger paragraph after `# vibeboard`)
**Found:** 2026-12-06 by /audit re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** Sent to every connected agent in every repo (and a Cursor user-scope skill that outlives an uninstall), it named "prototype" and "design UI" as triggers with only the own-canvas carve-out, so "prototype the checkout flow in our React app" could land on the canvas, or with the tools missing, end in "Vibeboard is not connected" (the refusal F-284 fixed for the rule).
**Suggested fix:** Add the rule's clause to the trigger paragraph.
**Resolution:** Fixed: "code with its own canvas, frame or board, or building UI in the app's code, is not a Vibeboard request." Essentials end 2,379 then (≤ 2,400; 2,388 after F-273). Spec text updated. Closed 2026-12-06 by the second re-review pass (both).

### 13a/F-268 [P3] closed - A README.md cut short after its create is never repaired

**File:** src/disk/openPage.ts (`writeVibeboardReadme`)
**Found:** 2026-12-06 by /audit re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** `wx` creates, then writes; a full disk or a killed process between the two leaves a short README that every later `EEXIST` keeps. No data loss; agent guidance cut.
**Suggested fix:** Temp file plus `link()`, or record the ceiling.
**Resolution:** Fixed as a recorded ceiling: the existing `ponytail:` names it with the upgrade path (temp file, then `link()`), matching the tombstone writer's pattern. Closed 2026-12-06 by the second re-review pass (both).

### 13a/F-269 [P3] closed - The store wiring of the restart hint and the agent rule was untested

**File:** src/host/sidebarHomeView.ts (`setSidebarAgents`, `setSidebarAgentRule`)
**Found:** 2026-12-06 by /audit re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** Swapping merge-then-compute in `setSidebarAgents` would silence every hint while the pure `newlyConnectedAgents` tests still pass; nothing posted `agentRule` through the store.
**Suggested fix:** One `sidebarHomeView.test.ts` test.
**Resolution:** Fixed: "setSidebarAgents judges the restart hint before its merge; setSidebarAgentRule posts the rule" (none → current with the agent started returns it, the repeat returns none, the posted state carries `agentRule: 'found'`). Closed 2026-12-06 by the second re-review pass (both: deleting the order or the post fails it).

### 13a/F-270 [P3] closed - The Essentials page bullet said every tool acts on the open page

**File:** skills/vibeboard/SKILL.md (Essentials)
**Found:** 2026-12-06 by /audit re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** The Essentials are what survive a client's cut; `get_guide` reads no page and carries no `page`.
**Suggested fix:** Name the exception.
**Resolution:** Fixed: "every tool but `get_guide` acts on it". Closed 2026-12-06 by the second re-review pass (both); its remaining imprecision is F-273.

### 13a/F-271 [P3] closed - The resolver flowchart did not show the README write

**File:** blueprint/context/system-map.md (Open page and migration (10a) flowchart)
**Found:** 2026-12-06 by /audit re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** The Writes bullet and Runtime map named it; the chart beside them did not.
**Suggested fix:** Name `writeVibeboardReadme` on the four paths.
**Resolution:** Fixed: Migrate, Rebuild, Create and both Indexed-to-Open edges name `writeVibeboardReadme (wx)`. Closed 2026-12-06 by the second re-review pass (both).

### 13a/F-272 [P3] closed - Page tool descriptions said every other tool acts on the open page

**File:** src/mcp/pageTools.ts (`list_pages`, `create_page`, `open_page` descriptions); README.md (tools table, `open_page`)
**Found:** 2026-12-06 by /audit second re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** `get_guide` (and the page tools themselves) do not act on the open page; the same fact F-270 fixed in the skill.
**Suggested fix:** Name the tools that do.
**Resolution:** Fixed: "the artboard and comment tools (then) act on it" in the three descriptions and the README row. Closed 2026-12-06 by the third re-review pass (both); the subset wording is F-275.

### 13a/F-273 [P3] closed - The Essentials page bullet still overstated which tools act on the open page

**File:** skills/vibeboard/SKILL.md (Essentials)
**Found:** 2026-12-06 by /audit second re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** "every tool but `get_guide`" still counted the page tools, which change the open page and (`list_pages`) carry no `page`; the Pages paragraph says otherwise.
**Suggested fix:** "the artboard and comment tools act on it and their results carry `page`".
**Resolution:** Fixed with that wording. Essentials end 2,388 (≤ 2,400). Closed 2026-12-06 by the third re-review pass (both); see F-275.

### 13a/F-274 [P3] closed - The spec's expected Essentials end was stale

**File:** blueprint/context/current-feature.md (Data / contracts → Essentials guard)
**Found:** 2026-12-06 by /audit second re-review (scope: current; lens: all) (found by: both)
**Why it matters:** It said about 2,330; the real value moved with the audit fixes.
**Suggested fix:** State the measured value.
**Resolution:** Fixed: both spec lines say 2,388 measured (2,392 after F-275). Closed 2026-12-06 by the third re-review pass (both).

### 13a/F-275 [P3] closed - "The artboard and comment tools" left handoff_status out of the open-page set

**File:** skills/vibeboard/SKILL.md (Essentials); src/mcp/pageTools.ts (three descriptions); README.md (tools table)
**Found:** 2026-12-06 by /audit third re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** `handoff_status` and `export_artboard` act on the open page and return `page`, but an agent reading only the Essentials would not count them as artboard tools, right before the Handoff bullet.
**Suggested fix:** Name the exceptions instead of a subset.
**Resolution:** Fixed: "every tool but the page tools and `get_guide` acts on it and returns `page`" (skill), the same set in the three page-tool descriptions and the README row. Essentials end 2,392 (≤ 2,400); spec updated. Closed 2026-12-06 by the fourth re-review pass (both).

### 13a/F-276 [P3] closed - docs/limits.md said every tool goes through the MCP queue

**File:** docs/limits.md:24
**Found:** 2026-12-06 by /audit third re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** `get_guide` skips `enqueueDiskOp` (`guideTool.ts`), as the system map says.
**Suggested fix:** Name the exception.
**Resolution:** Fixed: "every tool but `get_guide` (which touches no disk), reads included". Closed 2026-12-06 by the fourth re-review pass (both); siblings are F-279.

### 13a/F-277 [P3] closed - Rule 02 said every non-page tool runs through runOnOpenPage

**File:** .claude/rules/02-mcp-webview.md (Pages (10c) bullet)
**Found:** 2026-12-06 by /audit third re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** `get_guide` resolves no page; the rule stated otherwise one line after naming it.
**Suggested fix:** Name the exception.
**Resolution:** Fixed: "Every other tool but `get_guide` runs through `runOnOpenPage`". Line 29 of the same rule still over-claimed: fixed with F-279. Closed 2026-12-06 by the fifth re-review pass (both).

### 13a/F-278 [P3] closed - The diagram's Agent and MCP card said every tool resolves the open page

**File:** docs/architecture/diagram.json (Agent and MCP card)
**Found:** 2026-12-06 by /audit third re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** Same `get_guide` exception, on the architecture page.
**Suggested fix:** Scope it to the tools that touch disk.
**Resolution:** Fixed: "Every tool parses its args with a strict schema; every tool that touches disk then resolves the open page once"; rendered and reviewed. Closed 2026-12-06 by the fourth re-review pass (both).

### 13a/F-279 [P3] closed - Sibling lines still said every tool is queued, resolves through runQueued or resolves the open page

**File:** src/mcp/mcpQueue.ts:1; blueprint/project-plan.md:47; .claude/rules/05-single-job.md:53; .claude/rules/02-mcp-webview.md:16, :29; blueprint/context/system-map.md:157, :161
**Found:** 2026-12-06 by /audit fourth re-review (scope: current; lens: all) (found by: both)
**Why it matters:** `get_guide` never enqueues, never calls `runQueued` and resolves no page; F-276..F-278 fixed only the lines they named, so rule 02 contradicted itself.
**Suggested fix:** Name the `get_guide` exception on each line.
**Resolution:** Fixed on all seven lines; system map review recorded. The fifth re-review (breaker) found three more: `project-overview.md:42`, `project-plan.md:35` and the `runOnOpenPage` comment in `mcpToolResult.ts`; fixed ("every tool but the page tools and `get_guide`", "Every open-page tool's handler"). `docs/limits.md:27` "the Agent's direct file edit" became "a hand edit" (literalist nit). The sixth re-review (literalist) found the `READ_ONLY_ANNOTATIONS` ponytail in `mcpToolResult.ts` ("A read resolves the open page first", but `get_guide` is read-only and resolves none) and the `artboardFs.ts` ponytail `docs/limits.md` cites still saying "the Agent's direct file edit"; both fixed. Closed 2026-12-06 by the seventh re-review pass (both).

### 13a/F-280 [P3] closed - The skill's opening said "If a call fails, tell the user the error" with no exception

**File:** skills/vibeboard/SKILL.md:10
**Found:** 2026-12-06 by /audit fourth re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** The first rule an agent reads clashed with Essentials and Errors (retry on `conflict`, `WORKSPACE_BUSY`; fix args on `INVALID_ARGS`); a skimming agent could stop instead of retrying.
**Suggested fix:** "If a call fails, follow the error's next step or tell the user; never fall back silently."
**Resolution:** Fixed as "heed the error or tell the user" (the shortest wording that keeps the Essentials end within the spec's 2,400 budget: 2,400 measured), in the skill and the spec. Closed 2026-12-06 by the fifth re-review pass (both).

### 13a/F-281 [P3] closed - .vibeboard/README.md forbade the reads IMPLEMENT.md and the skill allow

**File:** src/disk/layout.ts:309 (`VIBEBOARD_README_TEXT`)
**Found:** 2026-12-06 by /audit fourth re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** "read and change these designs only through the tools ... Do not create, edit or delete files here by hand" contradicted IMPLEMENT.md step 2 (read `*.meta.json` when MCP is unavailable) and the skill's user-approved `CORRUPT_*` repair.
**Suggested fix:** Drop "only" from the read clause; allow hand edits when the user asks.
**Resolution:** Fixed: "read and change these designs through the `vibeboard` MCP tools ... Do not create, edit or delete files here by hand unless the user asks"; spec text updated. The fifth re-review (breaker) found "unless the user asks" broader than the skill (Errors: never hand-edit when the tools are unavailable or declined; only a user-approved `CORRUPT_*` repair); narrowed to "unless the user asks you to repair one", in the code and the spec. Closed 2026-12-06 by the sixth re-review pass (both). Literalist nit: SKILL.md Errors "Never delete `project.json` yourself" now reads "unless the user asks you to", to match.

### 13a/F-282 [P3] closed - Copy rule button's accessible name did not contain its visible label

**File:** src/webview/sidebar/AgentCard.svelte:133
**Found:** 2026-12-06 by /audit fourth re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** Visible "Copy rule" vs `aria-label` "Copy agent rule" fails WCAG 2.5.3 Label in Name; every other sidebar button's name starts with its visible text.
**Suggested fix:** `aria-label="Copy rule for agents"`.
**Resolution:** Fixed in the component, the browser spec and the feature spec. Closed 2026-12-06 by the fifth re-review pass (both).

### 13a/F-283 [P2] closed - Missing tools made the agent stop even when implementing a handoff

**File:** skills/vibeboard/SKILL.md (Background, tools-missing bullet); src/disk/layout.ts (`VIBEBOARD_README_TEXT`)
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `IMPLEMENT.md` step 2 (`src/disk/handoff.ts:134`) is written to work without MCP. The new skill line and `.vibeboard/README.md` told an agent without the tools to say "not connected" and stop on any request, so a cloud agent or a Cursor agent with the server off refused to implement an exported handoff.
**Suggested fix:** Scope the stop to design requests and say a handoff needs no tools.
**Resolution:** Fixed: the skill says "If they really are missing and the user asked for a design, … stop … Implementing an exported handoff needs no tools: follow its `IMPLEMENT.md`."; the README says IMPLEMENT.md "works without the tools" and stops only "If you were asked for a design". Spec Data / contracts updated (Deviations). Closed 2026-12-06 by the re-review pass (breaker and literalist both: closed).

### 13a/F-284 [P2] closed - The agent rule had no carve-out for building UI in code

**File:** src/host/agentConnect.ts (`AGENT_RULE_TEXT`)
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** Pasted into a shared `AGENTS.md`, the rule sent every "prototype the checkout flow in React" request to Vibeboard, and an agent without Vibeboard refused with "not connected". The skill's trigger paragraph already carries decision 4's carve-out; the rule did not.
**Suggested fix:** Add the carve-out to the rule text.
**Resolution:** Fixed: the rule says "… mean Vibeboard; building UI in the app's code is not a design request." Spec text updated; Bombic to confirm the wording at review. Closed 2026-12-06 by the re-review pass (both); the skill's matching gap is F-267.

### 13a/F-285 [P3] closed - Read tools said "otherwise does not write" while every resolve can write README.md

**File:** src/mcp/artboardTools.ts, src/mcp/commentTools.ts, src/mcp/pageTools.ts (six descriptions); src/mcp/mcpToolResult.ts (`READ_ONLY_ANNOTATIONS` ponytail)
**Found:** 2026-12-06 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** The first read in an existing project now creates `.vibeboard/README.md` under `readOnlyHint` and a description that listed every other settle write but not this one.
**Suggested fix:** Name README.md in the shared settle phrase and in the ponytail comment.
**Resolution:** Fixed: "restore a missing project.json, artboards file or README.md" in all six; the ponytail names README.md. Closed 2026-12-06 by the re-review pass (both).

## Try it now

Pending — batched F5 on main (Bombic). Three parts: the Cursor cap row, the Cursor live check, the sidebar.

1. Cursor cap (fills the Measured caps row): in Cursor's Agent chat with the vibeboard server connected, ask "What are the last 40 characters of the vibeboard MCP server's instructions?" and compare with the skill text; record version, date, whether instructions arrive, the cap and whether tools are deferred. A cap under the Claude Code value lowers `ESSENTIALS_MAX_UNITS` through a `/fix`.
2. Cursor live check: in fresh Agent chats, each prompt once ("put it on the artboard: a pricing card", "use the canvas to sketch a login screen", "show me three variants of a signup form", "mock this up: a settings page", "use Vibeboard to design a dashboard"). Pass: a `vibeboard` tool writes (or `get_guide` first) and no `.html` file appears outside `.vibeboard/`. Negative: disable the vibeboard server, put the agent rule in `AGENTS.md`, ask "mock this up: a settings page": the agent says Vibeboard is not connected and writes no file.
3. Sidebar (F5, `fixtures/dev-workspace`): the Vibeboard sidebar shows Agent rule: Not found with Copy rule. Copy rule, paste into `AGENTS.md` at the folder root, save: the row turns Found. Connect Claude Code, run the typed command in the terminal: a restart hint shows once. In a folder without `.vibeboard/`, a first `set_artboard` creates `.vibeboard/README.md`.
