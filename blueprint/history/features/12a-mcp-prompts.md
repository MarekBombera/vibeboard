# Feature: MCP prompts

**From build-plan:** feature 12a
**Build attempt:** 1
**Branch:** feature/mcp-prompts
**Status:** verified

## Goal

The vibeboard MCP server registers two MCP prompts, `design` and `handoff`. Clients that support
MCP prompts show them as slash commands, so a user can start a Vibeboard session or a handoff
without knowing the tools. Each prompt is a short fixed text that points the agent to the vibeboard
skill (already sent as the server's `instructions`). It never repeats the skill. The skill names
both prompts, and the skill guard test fails when a registered prompt is missing from it.

Source: build-plan 12a and the Notion roadmap proposal v5, section "0.5.1 Front door" → "FD3. MCP
prompts" (https://app.notion.com/p/427500344e08819cb6c8d57c00068af9). The 0.6a line there ("in 0.6a
`design` also says to call `get_design_system()` first") is out of scope: that tool does not exist
yet.

Baseline: `main` at `84b7914`, `pnpm verify` green (80 files, 1012 tests). Spec revised by
`/feature-review-fix` (Breaker NEEDS-FIXES, Literalist NEEDS-FIXES; every finding applied).

## In scope

1. **Prompt module.** New `src/mcp/prompts.ts` exports `registerVibeboardPrompts(server: McpServer):
   void`. It calls `server.registerPrompt` twice with the exact names, titles, descriptions and
   message text in Data / contracts. There are no arguments (`argsSchema` omitted), and each
   callback takes no parameters and returns one `user` text message.
2. **Factory.** `createVibeboardMcpServer` (`src/mcp/vibeboardMcpServer.ts`) calls
   `registerVibeboardPrompts(server)` after the three tool registrations. Nothing else changes in
   the factory or in `server.ts`.
3. **Skill.** `skills/vibeboard/SKILL.md` gains one bullet at the end of `## Background` (exact text
   in Data / contracts). Essentials is unchanged, so the 2 KB essentials test still holds.
4. **Guard tests** in `src/mcp/agentSkill.test.ts` (Testing): a shared `withClient` helper (the
   existing instructions test moves onto it), and four new tests. Every listed prompt is named in
   the skill, prompt text names only real tools, and each prompt stays within the length cap, and
   the `handoff` text names only real result fields. The file's header comment gains "prompt": "a
   tool, prompt, Agent-visible error code, frame limit or sandbox change that lands without the
   skill fails here."
5. **Docs and rules, same change.** Exact text is in Data / contracts → Doc text.
   - **`README.md`:** a short paragraph and a two-item bullet list in `## MCP tools`, placed after
     the tool table and before the `> **Tip:**` blockquote. The badge, the tool count and the table
     stay as they are.
   - **`CHANGELOG.md`:** one bullet under `## [Unreleased]`.
   - **`.claude/rules/02-mcp-webview.md`:** one bullet at the end of `## MCP tools`.
   - **`.claude/rules/05-single-job.md`:** in the **MCP** catalog line, the factory entry and a new
     `prompts.ts` entry.
   - **`AGENTS.md`:** in the "Agent skill" paragraph, add prompts to the list of changes that update
     the skill and to the list of guards.
6. **System map** (`blueprint/context/system-map.md`): update the Runtime map at `/complete`, from
   the built code. It holds shipped flows only.
   - In the `Tools` node label, insert the line `prompts: design, handoff (12a, static, no disk)<br/>`
     **before** the last line `serialized by enqueueDiskOp`, so the map never says prompts are
     queued.
   - The `Agent --> Tools` edge label becomes `"MCP tool calls, prompts/list, prompts/get"`.
   - **Architecture gate (decided):** add no diagram node or edge and do not edit
     `docs/architecture/diagram.json`. The `mcp-tools` component ("MCP tools") and the
     `agent-calls-tools` edge stay accurate. `mcp-tools` already cites three sources, the maximum,
     so `prompts.ts` is not cited. The gate does not compare label text. After the map edit, check
     the diagram against the changed Runtime map section and run `pnpm architecture:reviewed`. No
     render.

## Out of scope

- Prompt arguments (for example a `request` text). Decision: none in 12a. The user types the request
  in chat, and `design` asks for it when it is missing. Adding an optional argument later is
  backward compatible.
- `get_design_system()` in the `design` text (0.6a).
- MCP resources, completions, `prompts/list_changed` notifications, and any change to tools, tool
  schemas, error codes or the `instructions` body beyond the one Background bullet.
- Sidebar, connect buttons, Open VSX (12b–12d).
- Claims about how a specific client spells the slash command. Clients differ, so the skill and
  README say "slash commands in clients that support MCP prompts" and name no syntax.

## Build loop

`workflow.stepReview` is `feature`: build all steps, then one review of the whole diff. Checkpoint
commits are disabled, and `/complete` makes the one feature commit. After each step, run the step's
narrow check. Run `pnpm verify` once at the end.

## Build steps

- [x] **1. Prompts, skill bullet, guard tests.** Add `src/mcp/prompts.ts`, the factory call, the
  SKILL.md Background bullet, the `withClient` helper with the instructions test moved onto it, the
  four new tests (Testing) and the test file's header comment.
  **Done when:** `pnpm exec vp test src/mcp/agentSkill.test.ts` passes, and each mutation probe
  below fails the named test. Run each probe, then revert it.
  - remove `` `handoff` `` from the SKILL.md bullet: fails "every registered prompt is named in the
    skill";
  - change `export_artboard()` to `export_artboards()` in the `handoff` text: fails "prompt text
    names only real tools";
  - pad the `design` text past 600 characters: fails "each prompt stays short";
  - comment out the factory's `registerVibeboardPrompts(server)` call: fails all four new tests
    (each asserts a non-empty list).
- [x] **2. Docs and rules.** README, CHANGELOG, rules 02 and 05, `AGENTS.md` (In scope 5, Doc text).
  **Done when:** `pnpm verify` is green, including `knip`, where `registerVibeboardPrompts` is used
  only by the factory.
- [x] **3. Bundled-server check.** Run `pnpm compile`. Then, from the repo root, run a one-off
  probe with `node --input-type=module -e '<code>'`: in `--eval`, bare specifiers resolve from the
  cwd, so the repo's `node_modules` is found. Write no file and commit nothing. The probe:
  - imports `Client` from `@modelcontextprotocol/client` and `StdioClientTransport` from
    `@modelcontextprotocol/client/stdio`;
  - creates a fresh `mkdtemp(join(tmpdir(), 'vibeboard-prompts-'))` folder;
  - connects over `new StdioClientTransport({ command: process.execPath, args:
    [join(process.cwd(), 'dist/mcp.js')], env: { ...process.env, VIBEBOARD_WORKSPACE_ROOT: <temp> }
    })`. The client declares no `roots` capability, so the server would take the env fallback;
    prompts never read roots anyway;
  - closes the client in `finally`, then removes the temp folder.

  **Done when:**
  - `listPrompts()` returns exactly `design` and `handoff` with the titles and descriptions in Data /
    contracts;
  - `getPrompt({ name })` for each returns the exact text;
  - `getPrompt({ name: 'nope' })` rejects with an error whose `code` is `-32602` (InvalidParams),
    not an `isError` tool result;
  - before removal, the temp folder has no `.vibeboard/`.

Manual (Bombic, at `/check`): this repo's Claude Code runs `node dist/mcp.js` from the repo
(`~/.claude.json`, project `mcpServers.vibeboard`). After `pnpm compile` and a Claude Code restart,
typing `/` lists a vibeboard `design` prompt. Running it makes the agent call `list_artboards`.
Note whether text typed after the command reaches the agent. This is information only and changes
nothing in 12a.

## Files / areas

- New: `src/mcp/prompts.ts`.
- Edit: `src/mcp/vibeboardMcpServer.ts`; `src/mcp/agentSkill.test.ts` (`withClient`, the
  instructions test moved onto it, four tests, header comment); `skills/vibeboard/SKILL.md`;
  `README.md`; `CHANGELOG.md`; `.claude/rules/02-mcp-webview.md` and
  `.claude/rules/05-single-job.md` (their `.cursor/rules/*.mdc` symlinks follow); `AGENTS.md`.
- At `/complete`:
  - `blueprint/context/system-map.md`: the Runtime map and the "Last verified" line;
  - `docs/architecture/stamp.json`, only through `pnpm architecture:reviewed`;
  - `blueprint/build-plan.md` 12a: its "slash commands such as `/vibeboard/design`" example becomes
    "slash commands where clients support prompts", which matches the no-syntax decision;
  - the Notion proposal page: FD3 shipped, the no-arguments decision, and the handoff text's
    two-branch folder rule.
- Not touched: tool files, `mcpToolResult.ts`, the disk lib, host, webview, `agentInstructions.ts`,
  `docs/architecture/diagram.json`, `architecture.html`.

## Data / contracts

Prompts are MCP `prompts/list` and `prompts/get` on the existing stdio connection, between the agent
client and the MCP process. They are served by the SDK's `McpServer.registerPrompt` (from
`@modelcontextprotocol/server` 2.4.0, no new dependency). Registering a prompt makes the SDK install
the `prompts/list` and `prompts/get` handlers and declare `prompts: { listChanged: true }`.

| Name | `title` | `description` |
|------|---------|---------------|
| `design` | `Design in Vibeboard` | `Design UI as live HTML artboards on the Vibeboard canvas.` |
| `handoff` | `Hand off a Vibeboard design` | `Export the open Vibeboard page and implement it from IMPLEMENT.md.` |

`getPrompt` result for each: `{ messages: [{ role: 'user', content: { type: 'text', text } }] }`
with no `description` field. `text` is exactly:

- `design`: ``Use Vibeboard for this: design the UI as live HTML artboards on the Vibeboard canvas, following the vibeboard skill. Start with `list_artboards()`. If I have not said what to design yet, ask me.``
- `handoff`: ``Hand off the open Vibeboard page to code, following the vibeboard skill. Call `handoff_status()` and check that its `page` is the design I mean; if not, call `open_page` first. If `stale` is true, call `export_artboard()`. Then open `IMPLEMENT.md` in that export's folder (`handoffPath` from `export_artboard()`, else `.vibeboard/handoff/<lastExport.exportId>/`) and follow it.``

The tool names in both texts are literals, not templated from `toolNames.ts`. Test 2 keeps them
real, and literals keep the text byte-exact with this contract. Rule 04 covers code that calls
tools, not this prose.

The `handoff` text rests on these shipped facts:

- `handoff_status` runs through `runOnOpenPage`, so its success result carries `page: { id, title }`.
  It returns `stale`, `activeArtboardId`, `activeHash` and optional `lastExport` (`exportId`,
  `artboardId`, `artboardHash`, `exportedAt`, `frames`), and no `handoffPath`
  (`readHandoffStatus`, `src/disk/exportFs.ts`).
- A page never exported reports `stale: true`, so the first `handoff` exports.
- `export_artboard` returns `handoffPath`, which is `.vibeboard/handoff/<exportId>` (`handoffDirSegments`).
  When the page is not stale, `lastExport.exportId` names the same folder. That is why the text
  gives both branches.
- `handoff_status` needs an active artboard. Without one, it returns its existing `isError` code
  and fix hint, and the skill's Errors section covers that. The prompt adds no copy for it.

Behavior:

- No arguments. The SDK's handler for a prompt without `argsSchema` drops any `arguments` a client
  sends and calls the callback with only its context. The callback takes no parameters.
- An unknown prompt name gets the SDK's `InvalidParams` protocol error (`Prompt <name> not found`,
  code `-32602`; rule 06: protocol errors stay protocol-layer).
- Both prompts are registered before `connect` and never change, so no list-changed notification
  is sent.
- No disk, no workspace roots, no `runQueued` and no `enqueueDiskOp`. A prompt works with no folder
  open, in an untrusted workspace, and while the lock is held. The tools it names apply their own
  rules when the agent calls them.
- The text is static: no user, disk or env value is interpolated, so there is nothing to escape.
- **Trust:** the `handoff` text sends the agent to follow `IMPLEMENT.md`, as the skill's "Hand off
  to code" section already does. The trust is the same as the skill's: a file under the user's own
  `.vibeboard/handoff/`. No new boundary.
- A stale server (started before the update) lists no prompts until it restarts. The skill's
  existing "Tool descriptions can be out of date" bullet covers this. No new copy.

SKILL.md bullet, appended as the last bullet of `## Background`:

``- The server also offers two prompts, which clients that support MCP prompts show as slash commands: `design` (start designing in Vibeboard) and `handoff` (run the hand-off workflow). A user who starts with one wants that workflow from this skill.``

The bullet adds no snake_case word and no error code, so the existing skill tests still hold. The
skill has no other backticked `design` or `handoff`. Keep it that way, so the first probe in step
1 stays meaningful.

### Doc text

README, after the tool table and before `> **Tip:**`:

```markdown
The server also offers two prompts, which clients that support MCP prompts show as slash commands:

- `design`: start designing in Vibeboard.
- `handoff`: export the open page and implement it from `IMPLEMENT.md`.
```

CHANGELOG, under `## [Unreleased]`:

```markdown
- MCP prompts `design` and `handoff`: clients that support MCP prompts show them as slash commands. Each one points the agent to the vibeboard skill.
```

Rule 02, last bullet of `## MCP tools`:

```markdown
- Prompts (12a): `design` and `handoff` in `prompts.ts`, no arguments, fixed text, no disk, roots or `runQueued`. The skill names every prompt (`agentSkill.test.ts`).
```

Rule 05, **MCP** catalog line:
- the factory entry becomes `vibeboardMcpServer.ts` → the one server factory `createVibeboardMcpServer` (name, instructions, every tool and prompt);
- insert after the `agentInstructions.ts` entry: `prompts.ts` → `registerVibeboardPrompts` (the `design` and `handoff` prompts and their fixed text; no disk, no `runQueued`);

`AGENTS.md`, "Agent skill" paragraph:
- "a change to an MCP tool or its args, an Agent-visible error code" becomes "a change to an MCP tool or its args, an MCP prompt, an Agent-visible error code";
- "every registered tool named and no unknown snake_case name," becomes "every registered tool named and no unknown snake_case name, every registered prompt named,".

## Testing

All in `src/mcp/agentSkill.test.ts`, through the real server and an in-memory client, never
hand-built JSON-RPC (rule 09).

**Helper:** `const withClient = async (run: (client: Client) => Promise<void>): Promise<void>`. It
builds `createVibeboardMcpServer(join(process.cwd(), 'dist'))`, a `Client`, and
`InMemoryTransport.createLinkedPair()`, then connects both and awaits `run(client)`. In `finally`
it closes the client and the server. The existing test "the server advertises the skill body as MCP
instructions, essentials first" moves onto it, with every assertion unchanged.

Each new test lists the prompts with `client.listPrompts()` and first asserts the list is
non-empty. Without that, a server that registers none would pass with nothing checked.

1. **`every registered prompt is named in the skill`.** The skill contains `` `<name>` `` for each
   listed prompt. The names come from the server, so a prompt added later without a skill line
   fails.
2. **`prompt text names only real tools`.** For each listed prompt, `client.getPrompt({ name })`
   returns exactly one message, with `role` `user` and `content.type` `text`. Every
   `\b[a-z]+(?:_[a-z]+)+\b` word in its text is in `DOCUMENTED_TOOLS`, and at least one is: a
   prompt must point at a real tool.
3. **`each prompt stays short`.** Each prompt's text is at most 600 UTF-16 units (`text.length`).
   Add a `ponytail:` comment on the cap: a length guard, not a duplication check. If a prompt ever
   needs more, raise the cap in the same change with the reason. Today's texts are well under it.

4. **`the handoff prompt names only fields the export and status results carry`** (audit F-37).
   Through `withClient` on a temp `VIBEBOARD_WORKSPACE_ROOT`: `set_artboard`, `export_artboard`,
   `handoff_status`; every camelCase word, bare backticked word and `<a.b>` placeholder part in the
   `handoff` text is a key of one of those results.

There is no exact-text snapshot: the strings are this spec's contract, and review plus step 3
check them byte for byte. No browser test: no chrome or frame change.

## Notes for the AI

- Use `server.registerPrompt(name, { title, description }, () => ({ messages: [...] }))`, the
  no-`argsSchema` overload. Mark literals `as const` where the SDK's `role` / `type` unions need it.
  The callback is synchronous and takes no parameters.
- Prompt names stay string literals in `prompts.ts`. They are not tool names, so they do not go in
  `toolNames.ts`. Only `prompts.ts`, and the client listing in the test, uses them.
- `registerVibeboardPrompts` is the only export from `prompts.ts`. It needs an explicit `: void`
  return type (lint rule on exports).
- The skill test `every snake_case name anywhere in the skill is a real tool` also runs on the new
  bullet. `design` and `handoff` are not snake_case.
- Do not touch `agentInstructions.ts`: the bullet reaches the agent through the existing
  instructions path.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":17502,"specSha256":"edd68797e0166e01719144ca3424b8f474d4c4bd6a72cbb09c87d61a8a986f96","branch":"refs/heads/feature/mcp-prompts","head":"84b7914917d3de5959de94b10a319394c76d6762","baseRef":"refs/heads/main","baseCommit":"84b7914917d3de5959de94b10a319394c76d6762","sourceTree":"ab59754b25a280505a4aa9cb34c57c2d53740d70","landing":"local-merge","absentOptional":[]} -->

## Findings

### 12a/F-35 [P3] closed - Skill hand-off step 2 has no folder when the page is not stale

**File:** skills/vibeboard/SKILL.md:132
**Found:** 2026-11-30 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** Step 2 says to open `IMPLEMENT.md` "in the returned `handoffPath`", but when `stale` is false the agent never calls `export_artboard`, and `handoff_status` returns only `lastExport` (`readHandoffStatus`, `src/disk/exportFs.ts`). The new `handoff` prompt gives both branches and defers to the skill, so the two disagree. Predates 12a; the prompt exposes it.
**Suggested fix:** Step 2: the returned `handoffPath` when you exported, else `.vibeboard/handoff/<lastExport.exportId>/`.
**Resolution:** Fixed: step 2 now names both folders (the returned `handoffPath` after an export, else `.vibeboard/handoff/<lastExport.exportId>/` from `handoff_status`). Skill tests 13/13. Closed 2026-11-30 by a fresh Sonnet 5.5 closing pass: defect gone, no new defect in the repaired lines.

### 12a/F-36 [P3] closed - handoff prompt checks the page but says nothing when it is the wrong one

**File:** src/mcp/prompts.ts:7
**Found:** 2026-11-30 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** The skill says "if not, `open_page` first"; the prompt stops at "check that its `page` is the design I mean". An agent that leans on the prompt text can export the wrong page.
**Suggested fix:** Append "If not, call `open_page` first." to the check, and update the spec's contract text in the same change.
**Resolution:** Fixed: prompt text and spec contract now read "...the design I mean; if not, call `open_page` first." Test 2 accepts `open_page` as a real tool; length well under 600. Closed 2026-11-30 by a fresh Sonnet 5.5 closing pass: defect gone, no new defect in the repaired lines.

### 12a/F-37 [P3] closed - No test ties the handoff prompt's field names to real tool results

**File:** src/mcp/agentSkill.test.ts:153
**Found:** 2026-11-30 by /audit (scope: current; lens: tests) (found by: breaker)
**Why it matters:** A typo in `handoffPath`, `lastExport` or `exportId` in the prompt text passes every test: they only check snake_case tool names and length.
**Suggested fix:** One test: export through the real server on a temp workspace, then assert every camelCase field the `handoff` text names is a key of the `export_artboard` or `handoff_status` result.
**Resolution:** Fixed: new test runs set_artboard, export_artboard, handoff_status through the real server on a temp root and checks every camelCase word, bare backticked word and placeholder part of the handoff text is a result key. Probes `handoffDir`, `exportID`, `lastexport`, `exportid` and `pages` each fail it. Closed 2026-11-30 by a fresh Sonnet 5.5 closing pass: defect gone, no new defect in the repaired lines.

### 12a/F-38 [P3] closed - vibeboard-build skill describes the server factory without prompts

**File:** .cursor/skills/vibeboard-build/SKILL.md:24
**Found:** 2026-11-30 by /audit (scope: current; lens: quality) (found by: literalist)
**Why it matters:** The wiring skill says what the MCP server sends at startup and omits that the factory now registers prompts; an agent changing the wiring reads an incomplete picture.
**Suggested fix:** Add one clause naming `prompts.ts` and its two static prompts.
**Resolution:** Fixed: `.cursor/skills/vibeboard-build/SKILL.md` server line adds that the factory registers the static `design` and `handoff` prompts (`prompts.ts`). Closed 2026-11-30 by a fresh Sonnet 5.5 closing pass: defect gone, no new defect in the repaired lines.

### 12a/F-39 [P3] closed - Spec still counts three new tests after F-37 added a fourth

**File:** blueprint/context/current-feature.md:36
**Found:** 2026-11-30 by /audit closing pass (scope: current; lens: quality)
**Why it matters:** In scope 4, step 1, its probe 4 and Files / areas said "three new tests"; the Testing section lists four, so the spec contradicts itself at `/complete`.
**Suggested fix:** "three" → "four" in those places; In scope 4 names the fourth test.
**Resolution:** Fixed: all four places say four, and In scope 4 names the handoff-fields test. Probe 4 (factory call commented out) also fails the fourth test, since `getPrompt('handoff')` rejects. Closed 2026-11-30 by a fresh Sonnet 5.5 closing pass.

### 12a/F-40 [P3] closed - Test helper casts parsed tool JSON instead of checking it

**File:** src/mcp/agentSkill.test.ts:181
**Found:** 2026-11-30 by /audit closing pass (scope: current; lens: quality)
**Why it matters:** Rule 04 wants MCP results treated as `unknown` until a guard checks them; `JSON.parse(...) as Record<string, unknown>` skips that.
**Suggested fix:** Return `unknown` after an object assert; `keysDeep` already takes `unknown`.
**Resolution:** Fixed: `toolBody` returns `unknown` after `assert.ok(body !== null && typeof body === 'object')`; no cast left. Closed 2026-11-30 by a fresh Sonnet 5.5 closing pass.

## Try it now

1. `pnpm compile`, then restart Claude Code in this repo (its `mcpServers.vibeboard` runs `node dist/mcp.js`).
2. Type `/`: the list shows `/vibeboard:design (MCP)` and `/vibeboard:handoff (MCP)`.
3. Run `/vibeboard:design`: the agent calls `list_artboards` and asks what to design when no request was given.

Manual check (Bombic, 2026-11-30): both prompts listed in Claude Code as `/vibeboard:design (MCP)` and `/vibeboard:handoff (MCP)`.
