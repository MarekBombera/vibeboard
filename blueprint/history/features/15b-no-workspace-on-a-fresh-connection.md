# Feature: NO_WORKSPACE on a fresh connection

**From build-plan:** feature 15b
**Build attempt:** 1
**Branch:** feature/no-workspace-on-a-fresh-connection
**Status:** verified

## Goal

On a fresh connection, Cursor Agent and a CLI agent can list the landing page and edit an FAQ sentence in the intended project without a restart. If the server cannot establish a workspace, the agent gets a specific recovery step and stops safely after one unsuccessful retry. No design files are written by hand.

[0.5.4 plan, QoL 4](../reference/0.5.4/build-plan.md#15b-mcp-returns-no_workspace-so-agents-cannot-use-the-frame-tools-qol-4) governs acceptance. The old draft called this 15a. On 2026-12-12 Cursor advertised roots and returned an absolute path in `uri`. The SDK's default file-URI check rejected the whole result before the resolver could use it. A roots-capable connection has no fallback. `rootPath` selects from the allowed set, so it cannot create a missing root. `pageId` is resolved later. The reports for Grok 4.6 and 4.7 came from Cursor Agent. The terminal CLI took a different path through discovery.

## In scope

- Finish the earlier discovery work on top of current `main`. The earlier changes are uncommitted in the worktree `/Users/marekbombera/Library/Application Support/orca/chat-scratch/c3fbc23a7208cd536ef284dad39161c6/vibeboard-15a` (branch `feature/restore-workspace-discovery`, based on `33c54ec`). Each build step below names the part of that diff it ports. Re-establish every acceptance check on this branch, including the repairs tracked as F-539 through F-543.
- Validate the authoritative roots response through the actual SDK, keep windows isolated, reject stale calls when the queued operation starts and recover on the same connection.
- Make every MCP `NO_WORKSPACE` actionable even when the guide is truncated: the refusal text itself carries the full recovery. Align setup, shipped instructions, website docs and project documentation.

## Out of scope

No new tools, arguments, permission grants, client-name heuristics, persisted folder registry, page semantics, UI, authentication changes or transport. Keep the existing disk format, lock, CSP, panel behavior and asset workflow. No other QoL item, version bump, publish or push.

No existence check on roots. Client roots and configured env paths are used as given, without a `stat`, exactly as on 0.5.3. Only implicit start-folder discovery excludes a missing cwd, home and filesystem roots. A stat rule for configured or client roots is a separate `/fix` if Bombic wants one.

No new line in the skill's Essentials. The refusal message carries the recovery, so the Essentials stay byte-identical, within `ESSENTIALS_MAX_UNITS` (3,520). They end at 3,518 on `main` `e5a052b`.

## Build loop

Review the complete feature together. No checkpoint commits. Run focused Vitest checks at each step. After spec review, revision and approval, implement on this branch. Finish with `pnpm verify`, a green full `pnpm test:browser` (AGENTS.md, Before landing), live evidence, `/check` and a critical dual audit of the workspace boundary before `/complete`. One final commit including tests at approved completion.

## Build steps

- [x] 0. **Bring the branch onto `main` and save the old work.** The branch head `3d004a1` is an ancestor of `main`. Run `git merge --ff-only main`. If git refuses because of the uncommitted spec files, stash them, merge, then pop. Save the old worktree's diff to `/Users/marekbombera/projects/personal/vibeboard-15b-restore-workspace-discovery.patch` (`git -C <old worktree> diff > <patch>`). Leave the old worktree untouched. **Done when** `git rev-parse HEAD` equals `main`, the patch file exists and is non-empty, and the spec files are unchanged.
- [x] 1. **Reproduce the first-call failure.** On the current resolver (nothing ported yet), seed two disposable projects with the same IDs and unique surrounding FAQ content. In separate fresh in-memory SDK sessions, return a plain absolute path as a root URI. Try a first list and a first edit, with and without `rootPath`. Keep the new regression assertions. Step 3 makes them pass. **Done when** a focused run of `pnpm exec vp test src/mcp/resolveWorkspaceRoot.test.ts` shows both calls refused with `NO_WORKSPACE` before any page access, while the same test with a `file://` URI control lists and edits.
- [x] 2. **Isolate launch and fallback.** Port from the patch: the Cursor launch in `registerVibeboardMcp.ts` (empty folders under Cursor), `absoluteFolder` with its injectable `paths`, the env parsing rules below, and the F-543 removal of the obsolete relative-root comment in `src/disk/layoutFs.ts`. Verify the actual launch env, including inherited variables, in both window orders. **Done when** `pnpm exec vp test src/mcp/registerVibeboardMcp.test.ts src/mcp/resolveWorkspaceRoot.test.ts` proves four things. A rootless Cursor connection cannot select the other window or cwd. VS Code keeps its folders. A correctly configured CLI works. Invalid configuration refuses without falling through.
- [x] 3. **Validate the complete client answer.** Port the `rootsResult` schema, `localFilePath` and `clientFolder` from the patch. Share the existing warm-up and tool lookup path, timeout and cache. **Done when** the step 1 tests pass through the real SDK for both tools. Mixed valid roots must keep their order, one bad entry must reject the whole answer, and the path cases in Testing must pass in `resolveWorkspaceRoot.test.ts`.
- [x] 4. **Retire stale lookups.** Port `assertCurrent`, the returned roots getter and the `runQueued` change from the patch. Handle late success and failure without replacing or evicting a newer lookup. **Done when** deterministic pending and queued tests in `resolveWorkspaceRoot.test.ts` and `mcpToolResult.test.ts` show no effects from a retired call. They must cover `edit_artboard` plus one other write (`set_artboard` or `create_page`). The next list must use the current roots.
- [x] 5. **Give the agent one safe recovery path.** Put the cause messages below in `resolveWorkspaceRoot.ts` and the common ending in `mcpErrorBody` (`mcpToolResult.ts`). Update the skill's `NO_WORKSPACE` line and Background workspace line, the README's "How the server finds your workspace", `docs/site/troubleshooting.md` ("NO_WORKSPACE, or designs land in the wrong folder"), `docs/site/getting-started/connect-your-agent.md` ("How the server finds your workspace") and `blueprint/project-plan.md` line 16. Then run `/overview`. **Done when** `pnpm exec vp test src/mcp/resolveWorkspaceRoot.test.ts src/mcp/mcpToolResult.test.ts src/mcp/agentSkill.test.ts src/mcp/siteDocs.test.ts` passes. The tests must check that each tool result carries its exact message plus the common ending, and that the message text states the single retry. They must also check that the skill keeps the `.vibeboard/assets/` copy line and that the Essentials still end within `ESSENTIALS_MAX_UNITS`. `get_guide` must answer without roots.
- [x] 6. **Verify the shipped flow.** Reconcile the system map and architecture with the implemented registration, roots and queue behavior. Follow `docs/architecture/README.md` for review and generation. Carry F-539 to F-543 from the old worktree's `blueprint/context/findings.md` into this branch's `findings.md` word for word, as closed entries. Their IDs are free on `main`. Run the live checks below on the verified bundle. **Done when** `pnpm verify` passes, and Cursor Agent and a CLI each list and save in the intended project without restarting. Two Cursor windows share one server that follows the window registered last (F-581); Bombic decided 2026-12-16 to ship a guard instead: the skill tells the agent to write nothing when `artboardsDir` is not its project, and the docs say to use one Cursor window at a time. The no-workspace CLI case must leave disk untouched. Each live check must name the bundle that served it. These live checks block `/complete` unless Bombic says yes. Only the empty-then-usable roots transition may be recorded as pending, when a live SDK stdio check stands in for it.
  - **Evidence so far (2026-12-15).** Step 1 baseline: before the port, both `Cursor absolute roots` tests failed with `NO_WORKSPACE`, while the file-URI seeding in the same tests listed and wrote. Mutation probes: dropping the queue check failed 3 race tests, and treating native paths as URIs failed both Cursor tests. `pnpm verify` passed (1,677 tests); an earlier run timed out 2 `handoff.test.ts` tests at load average 9.4, and they passed 3 of 3 alone. A live stdio check of the built `dist/mcp.js` (serverInfo `vibeboard 0.5.3`, Cursor-shaped env) passed all 12 cases. A native-path root listed, wrote and edited in the reported folder and left the cwd decoy untouched. Empty roots recovered on the same connection after `roots/list_changed`. A rootless CLI started in home got the start-folder message and wrote nothing, and `get_guide` still answered. **Verify (2026-12-16, after the audit fixes, load about 3):** `pnpm verify` green (1,680 passed, 37 skipped); full `pnpm test:browser` green (495 passed, 288 skipped, 0 failed; the `serial` project ran). **Live CLI (2026-12-16, Claude Code 2.1.332, bundle `vibeboard-15b/dist/mcp.js` from the 15b `.vsix` build):** in a project folder Claude Code sent its cwd as an MCP root; `list_artboards`, `set_artboard` and `edit_artboard` (`changed: true`, generation 2) wrote only under that folder's `.vibeboard/`. Started in home, it sent home as a root, so the rootless refusal does not apply to it: `list_artboards` succeeded read-only and nothing was written under `~/.vibeboard/`. The rootless-CLI refusal stays covered by the stdio check above. An earlier Cursor pass (Grok 4.6) ran on the installed 0.5.3 server, not 15b, and does not count. **Cursor, two windows (2026-12-16, Grok 4.6, installed 15b `.vsix`, process `~/.cursor/extensions/bombic.vibeboard-0.5.3/dist/mcp.js`):** window A (`vibeboard`) opened first, then B (`promo-stage`). Opening B restarted the shared server with roots `promo-stage` only, and both agents' `set_artboard` landed in `promo-stage/.vibeboard/`. Isolation fails in Cursor; logged as F-581, guard shipped. **Verify after the guard (2026-12-16):** `pnpm verify` green (1,680 passed, 37 skipped); full `pnpm test:browser` green (495 passed, 288 skipped, 0 failed). **Cursor guard and one window (2026-12-16, Grok 4.6, reinstalled 15b `.vsix` with the guard):** with `promo-stage`, `vibeboard` and `job-crawler` windows restored (server roots in that order), the agent in the `vibeboard` window got `promo-stage`'s `artboardsDir` and wrote nothing (guard pass; no new file on disk). After closing the other windows and reloading `vibeboard`, `list_artboards` returned `vibeboard/.vibeboard/` and `set_artboard` wrote `check-15b-a3.html` there (one-window pass). Preview not confirmed in chat.

## Files / areas

- `src/mcp/registerVibeboardMcp.ts`, `server.ts`, `resolveWorkspaceRoot.ts` and `mcpToolResult.ts` own launch, warm-up, validation, caching and admission. Trace every `runQueued` caller: `runOnPage` (artboard and comment tools) and `pageTools.ts`. Reuse `NoWorkspaceError` and `InvalidRootError` from `src/disk/errors.ts` and keep its default messages, which the host uses. The new messages live in the resolver.
- `src/disk/layoutFs.ts`, for the F-543 comment removal only.
- Colocated registration, resolver, result, agent skill and site docs tests. Check `src/host/agentConnect.ts`, `agentEntries.ts` and `stableServer.ts` for the launched copy. Change a launch owner only for a demonstrated defect.
- `skills/vibeboard/SKILL.md`, `README.md`, `docs/site/troubleshooting.md`, `docs/site/getting-started/connect-your-agent.md`, `blueprint/project-plan.md`, the generated project overview, `blueprint/context/system-map.md`, `blueprint/context/findings.md` and the architecture review. Preserve unrelated work and current map history.

## Data / contracts

### Which folder is authorized

- Keep the trusted-folder guard, no-folder behavior and single registration API per editor. Cursor shares registration across windows. Set both env keys explicitly in its launch: `VIBEBOARD_WORKSPACE_ROOTS` to the string `[]` and `VIBEBOARD_WORKSPACE_ROOT` to the empty string. Never unregister the shared server. VS Code keeps its per-window first root and ordered list. Connect still launches the stable CLI server without a project argument.
- Deliberate: a Cursor client that does not declare roots gets the explicit-empty-list refusal. Cursor declared roots in the 2026-12-12 reproduction. Reading another window's env would be worse than refusing. Say so in a `ponytail:` comment at the Cursor launch and in the README.
- After `initialize` and `notifications/initialized`, warm `allowedWorkspaceRoots` per connection. If the client declared roots, only its `roots/list` response can authorize a directory. Use `server.server.request` with the existing 5 s timeout and a `zod/mini` result schema. The schema requires an object with an ordered `roots` array of objects with a string `uri`, an optional string `name` and an optional object `_meta`; the result may also carry `_meta`. Other unknown keys on entries and result are accepted and dropped (`z.object`'s default). Never use `name` to select a path.
- **Telling URI from path.** An entry whose `uri` starts with `file://` is a file URI. Any other entry is a native path. Any other scheme fails the native-path check and rejects the whole answer.
- **File URIs.** Reject NUL, unpaired surrogates, raw control characters, `?`, `#` and `\` anywhere in the URI. Reject invalid escapes, and any URI whose decoded path changes during `URL` parsing (dot segments, drive repair). Convert the rest with `fileURLToPath`.
- **Native paths.** Keep them literal: no decoding, trimming or normalization. `#`, `?`, backslashes, `.` and `..` segments and trailing separators are kept as sent, and duplicates are kept in order. Reject NUL and unpaired surrogates. The path must be absolute for the server's own `node:path` (`process.platform`). On Windows the parsed root must also be longer than one character: a drive (`C:\proj`), a UNC share (`\\server\share`) or a long path (`\\?\C:\proj`) is accepted, while a rooted `\proj` is rejected. Tests run the Windows rules on macOS through `absoluteFolder(value, path.win32)`.
- One unusable entry rejects the whole reply. Preserve the order and identity of every folder. An empty, malformed, rejected or timed-out reply never authorizes env or cwd.
- Without the capability, check `VIBEBOARD_WORKSPACE_ROOTS` first (a JSON array of absolute native paths, judged by `absoluteFolder`), then `VIBEBOARD_WORKSPACE_ROOT` (one absolute native path), then the eligible absolute start folder. Only absent or exactly empty env values advance. A set variable that is malformed JSON, the wrong shape, blank, relative, holds NUL or unpaired surrogates, or is not Windows-qualified is rejected as a whole. It is never trimmed, filtered or passed over. `[]` turns off every fallback, including a valid `VIBEBOARD_WORKSPACE_ROOT` and the start folder. Exclude a missing or deleted cwd, home and filesystem roots from implicit discovery. Explain the stricter validation and the `[]` rule in the README and both `docs/site/` pages.
- `rootPath` matches an allowed root by `path.resolve` equality (existing behavior). A non-absolute `rootPath` or one outside the set gets `INVALID_ROOT` with the allowed `roots`.

### When a call may run

- Keep one successful lookup per connection: the lookup promise itself is its identity, stored per `McpServer`. Concurrent calls join it. Every non-authorizing outcome (empty, malformed, rejected, timed-out, or a fallback refusal) is a failed lookup. It is never cached, so the next tool call asks again. A failed lookup is dropped only while it is still the current one. `notifications/roots/list_changed` retires the current lookup even if the same paths return later. A late old failure leaves the new lookup intact and gets the superseded message.
- `runQueued` checks the strict tool schema before discovery for that call (`INVALID_ARGS` on a bad shape). It awaits discovery outside `enqueueDiskOp`. Inside the `enqueueDiskOp` callback, as its first action and before `resolveWorkspaceRoot` and any page resolution, it checks that its lookup is still the current one. Then it picks the first allowed root or matches `rootPath`. This applies to every `runQueued` caller. A retired pending or queued call returns `NO_WORKSPACE` with the superseded message, without replay or redirection. An admitted operation finishes against its original folder.
- Refuse before page resolution, migration, writes or panel signaling. Keep `get_guide` and prompts independent of roots. Keep existing page validation, results and edit error codes. An authorized list uses `listArtboards` and the normal page summary. An edit uses `patchArtboard` with the existing exact match, compare and lock checks. Keep first-folder, open-page panel signaling (the `writeEnsurePanelMarker` marker). The existing watcher reloads the changed frame from disk.

### What the agent gets

MCP returns `isError: true` with JSON text `{code:"NO_WORKSPACE",message:string}`. `message` is the cause message, one space, then the common ending. Keep diagnostics, including which cause fired, on stderr (`vibeboard MCP: workspace roots ...`). Never include raw exceptions, env contents, secrets or paths in refusal text.

| Cause | Exact cause message |
| --- | --- |
| Client declared roots; reply empty, malformed, rejected or timed out | `No project folder came from your editor. Ask the user to open the project folder in the editor window you are connected to, then call list_artboards again.` |
| No roots capability, no env set, start folder not eligible | `No project folder is set. Start your agent in the project folder, or set VIBEBOARD_WORKSPACE_ROOT (one absolute path) or VIBEBOARD_WORKSPACE_ROOTS (a JSON array of absolute paths) in the vibeboard server env, then call list_artboards again.` |
| `VIBEBOARD_WORKSPACE_ROOTS` is `[]` | `VIBEBOARD_WORKSPACE_ROOTS is [], which turns off every fallback folder, VIBEBOARD_WORKSPACE_ROOT included. Connect from an editor that shares its folders through MCP roots, start a CLI agent in the project folder with the variable unset, or set it to a JSON array of absolute paths, then call list_artboards again.` |
| `VIBEBOARD_WORKSPACE_ROOTS` malformed | `VIBEBOARD_WORKSPACE_ROOTS must be a JSON array of absolute folder paths. Ask the user to fix it in the vibeboard server env and restart the agent, then call list_artboards again.` |
| `VIBEBOARD_WORKSPACE_ROOT` malformed | `VIBEBOARD_WORKSPACE_ROOT must be one absolute folder path. Ask the user to fix it in the vibeboard server env and restart the agent, then call list_artboards again.` |
| Lookup superseded | `The editor's project folders changed while this call waited, so it did not run. Call list_artboards again and check the project and page before any edit.` |

Common ending, appended by `mcpErrorBody` to every `NO_WORKSPACE`: `rootPath and pageId cannot grant access. If it fails again, stop and tell the user. Never create or edit artboard HTML, comments or layout files under .vibeboard/ yourself.`

The `resolveWorkspaceRoot` guard for an empty roots list uses the first row's message.

Skill, below the Essentials:

- `NO_WORKSPACE` line: `` `NO_WORKSPACE`: the message says what the user must fix. After that, call `list_artboards` once and check the project and page before editing. If it fails again, stop and tell the user; `rootPath` and `pageId` never grant access. ``
- Background workspace line: as in the patch. Cursor requires roots, and only clients without roots support use configured folders or the start folder.

Keep native reads of tool-returned HTML paths and the documented copying of real media files into `.vibeboard/assets/`. Neither is a workaround for denied access. `blueprint/project-plan.md` line 16 "(or disk files if MCP is denied)" becomes "(through MCP only; if MCP is denied, the agent stops and tells the user)". `/overview` then regenerates the overview line.

## Testing

- Use the actual SDK client and server over the in-memory transport with disposable projects. Return native paths as the wire values. A stubbed `listRoots` or a helper converting every value to a file URI misses this regression. Check an independent first list and first edit, with and without selectors. Assert the listed directory, page and exact changed bytes. Verify default and explicit second-root selection, rejection of relative, prefix and unrelated selectors, and wrong types refused before lookup.
- Path cases: mixed native and URI replies, Unicode and percent-encoded URIs, `/a#b` and `/a?b` native paths accepted literally, and a `file://` URI with `#` or `?` rejected. Through `path.win32`: `C:\proj`, `\\server\share` and `\\?\C:\proj` accepted, `\proj` rejected. Also malformed members, empty answers, a non-`file` scheme, exceptions, timeout, and a successful next lookup on the same connection after each failure.
- Use controlled timers and barriers. Hold lookup A pending, invalidate it, complete B, then settle A both ways. Separately, block the disk queue, invalidate a waiting `edit_artboard` and a waiting `set_artboard` (or `create_page`), and release them. Include a replacement with identical paths and concurrent callers. Check the cache afterwards, the call count and the absence of replay.
- Test both window orders, the real registration env, a decoy cwd and inherited env, a malformed plural with a valid singular, an invalid singular with a valid cwd, `[]` with a valid singular, and excluded start folders. Compare absent and seeded projects file by file: HTML, metadata, comments, layout, migration and the panel marker.
- For each row of the table, assert the exact message plus the common ending through a tool result. (Built: these checks, the queued-call races and the literal pin of the table live in `resolveWorkspaceRoot.test.ts`; `mcpToolResult.test.ts` is unchanged.) `agentSkill.test.ts` pins the skill's `NO_WORKSPACE` line, the asset-copy line and the Essentials cap. `siteDocs.test.ts` stays green.
- **F5 and live CLI.** Use `fixtures/dev-workspace` and a disposable second workspace. Identify the bundle by its launch entry, `serverInfo.version` and the `vibeboard MCP: workspace roots ...` stderr source. Tell the extension bundle from the CLI stable copy, even at equal versions. This record separates a rejected-roots failure from missing tools, failed authentication and a stale bundle. From a fresh authenticated Cursor Agent and a CLI (prefer Grok), list the landing page and edit distinct unique FAQ sentences without restarting. Inspect the intended preview and the saved file. Repeat with two windows in both opening orders, and check that the other project stayed intact.
- Verify empty roots followed by usable roots on the same connection. If Cursor cannot produce that transition, record a live SDK stdio check instead. Launch a CLI without roots, env or an eligible cwd, and verify the message, the single retry and no writes. A later configured launch is a separate check. Record the client, version, result and any untested reason, without raw paths or content. No chrome change or Playwright suite is required.

## Notes for the AI

Use the old worktree and its saved patch as evidence and a source of reviewed changes. Its recorded CLI and SDK results do not prove authenticated Cursor editing, preview refresh or reversed opening order. Do not copy its active spec, review packet, generated overview, architecture stamp or unrelated edits. Its `findings.md` entries F-539 to F-543 move over in step 6. Its message texts are replaced by the table above. Keep the build plan unchanged except for ticking 15b at `/complete`. At completion, report the commit, decisions, F5 result and evidence for each QoL 4 acceptance clause.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":24018,"specSha256":"36e7acaf4f11d2a49971814f5fc3902daf829c9039ef13567aac86c536a8a0ee","branch":"refs/heads/feature/no-workspace-on-a-fresh-connection","head":"4dd41fcf99b338f8ac7602a5f5b173763f423d25","baseRef":"refs/heads/main","baseCommit":"e5a052bb8c3e561383327e5b55078d75fdfd319b","sourceTree":"bfc93d90c8efdf1bd7bbe8fc47ab27c0af1602c4","landing":"local-merge","absentOptional":[]} -->

## Findings

### 15b/F-539 [P1] closed - File URI conversion can change the supplied folder

**File:** src/mcp/resolveWorkspaceRoot.ts:142
**Found:** 2026-12-12 by /audit (scope: current, lens: all) (found by: breaker)
**Why it matters:** Node strips raw control characters and trailing spaces before path validation. A malformed reply can resolve a different workspace.
**Suggested fix:** Reject lossy file URI inputs before decoding and test the entire list fails without writes.
**Resolution:** Both reviewers identified additional Unicode and path normalization cases on re-review. Now reject lone surrogates, URI controls, query, fragment and backslash. Compare decoded paths before and after parsing. Expanded regression cases failed before and passed after the repair. Fresh Breaker and Literalist reviews confirmed refusal, unchanged files and same-session recovery.

### 15b/F-540 [P1] closed - A Windows folder can inherit the server drive

**File:** src/mcp/resolveWorkspaceRoot.ts:13
**Found:** 2026-12-12 by /audit (scope: current, lens: all) (found by: both)
**Why it matters:** Windows considers a single rooted slash absolute and resolves it against the current drive, even for a selector.
**Suggested fix:** Require a drive-qualified or UNC root for Windows paths and test with win32 semantics.
**Resolution:** Confirmed in fresh dual re-review. One shared path check requires an explicit Windows volume for configured folders, native roots and selectors. Node win32 cases passed.

### 15b/F-541 [P2] closed - A superseded failed lookup gives obsolete advice

**File:** src/mcp/resolveWorkspaceRoot.ts:210
**Found:** 2026-12-12 by /audit (scope: current, lens: all) (found by: both)
**Why it matters:** A late empty or rejected result from the old workspace tells the user to reopen a folder after switching.
**Suggested fix:** Check lookup identity on failure too, preserving the replacement lookup and workspace-changed guidance.
**Resolution:** Confirmed in fresh dual re-review. An invalidated lookup now gets workspace-changed advice on rejection too. Late empty reply test passed.

### 15b/F-542 [P2] closed - Check the replacement cache and all disk effects

**File:** src/mcp/resolveWorkspaceRoot.test.ts:497
**Found:** 2026-12-12 by /audit (scope: current, lens: all) (found by: literalist)
**Why it matters:** The race test skips the subsequent list and compares only HTML, missing stale cache or metadata effects.
**Suggested fix:** List again after completion and compare project files including panel markers.
**Resolution:** Confirmed in fresh dual re-review. Post-refusal listing still sees B after exactly two lookups. File snapshots cover both projects including metadata and markers.

### 15b/F-543 [P3] closed - Obsolete relative root comment

**File:** src/disk/layoutFs.ts:61
**Found:** 2026-12-12 by /audit (scope: current, lens: all) (found by: literalist)
**Why it matters:** The disk helper still says relative configured roots reach it.
**Suggested fix:** Remove the obsolete sentence.
**Resolution:** P3, no re-review. Removed the outdated relative-root explanation from layoutFs.ts and checked the diff.

### 15b/F-544 [P3] closed - Qualify when queued requests are cancelled

**File:** README.md:338
**Found:** 2026-12-12 by /audit (scope: current, lens: quality) (found by: literalist)
**Why it matters:** The server learns of a folder change through a client notification. The README implies it detects every folder change.
**Suggested fix:** Specify that the client reports the change.
**Resolution:** P3, no re-review. Checked README and overview wording against the notifications/roots/list_changed handler.

### 15b/F-572 [P2] closed - The roots path cases the spec requires have no tests

**File:** src/mcp/resolveWorkspaceRoot.test.ts:266
**Found:** 2026-12-15 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** Step 3 and Testing require mixed native and URI replies to keep their order, Unicode and percent-encoded URIs to be accepted, and `/a#b` and `/a?b` native paths to be kept literally. `connectClient`'s `raw` flag turns every entry into a URI or none, so no successful mixed reply is built. A regression that reorders, decodes or trims roots would pass.
**Suggested fix:** Let the roots source send entries as written, then assert one successful mixed reply's `INVALID_ROOT` `roots` list in order and with the literal strings.
**Resolution:** `a mixed native and URI roots reply keeps its order and every literal path` sends `a#b` and `a?b` natively plus a Unicode and a `%20` file URI, asserts the `INVALID_ROOT` roots in order and literally, and writes to the selected one. A probe reversing the parsed roots failed it. Fresh re-review (Opus 5.5 medium, 2026-12-15) confirmed the gap is covered, the test is deterministic (barriers, ordered transport, no timers), passed 5 of 5 alone, and found no new defect.

### 15b/F-573 [P2] closed - No test that list_changed with identical paths still retires the lookup

**File:** src/mcp/resolveWorkspaceRoot.test.ts:508
**Found:** 2026-12-15 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The contract retires the lookup on `notifications/roots/list_changed` even when the same paths come back. Every race test changes the folder, so a change that compared paths instead of lookup identity would pass.
**Suggested fix:** A queue race where the roots stay the same across `sendRootsListChanged()`: the waiting edit gets the superseded message, the file is unchanged, and the lookup ran twice.
**Resolution:** `list_changed retires a waiting edit even when the same folder comes back` holds an edit in the queue, sends `roots/list_changed` with unchanged roots, and asserts the superseded message, two lookups and unchanged files. A probe that kept the lookup when the folder list was non-empty failed it. Fresh re-review (Opus 5.5 medium, 2026-12-15) confirmed the gap is covered, the test is deterministic (barriers, ordered transport, no timers), passed 5 of 5 alone, and found no new defect.

### 15b/F-574 [P3] closed - The website's MCP tools reference keeps the old NO_WORKSPACE advice

**File:** docs/site/reference/mcp-tools.md:56
**Found:** 2026-12-15 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** It lacks the single `list_artboards` retry, the stop and the no-hand-edit rule that the skill, README and troubleshooting page now give (AGENTS.md: matching `docs/site/` pages change with an Agent-visible error).
**Suggested fix:** Align it with the troubleshooting page.
**Resolution:** P3, no re-review. `docs/site/reference/mcp-tools.md` now gives the fix, the single `list_artboards` retry, the stop and the no-hand-edit rule; `siteDocs.test.ts` green.

### 15b/F-575 [P3] closed - The skill's Background workspace line differs from the wording the spec names

**File:** skills/vibeboard/SKILL.md:34
**Found:** 2026-12-15 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The spec says "as in the patch"; the shipped line rewords it, and `ROOT(S)` hides that ROOTS is checked first.
**Suggested fix:** Use the patch sentence.
**Resolution:** P3, no re-review. The line now reads "Only clients without roots support can use configured folders or the server's working folder.", the patch sentence.

### 15b/F-576 [P3] closed - Project plan line 57 still calls the env an unconditional fallback

**File:** blueprint/project-plan.md:57
**Found:** 2026-12-15 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** "from the client's MCP roots, else `VIBEBOARD_WORKSPACE_ROOT(S)`" contradicts the rule that only clients without roots support use the env.
**Suggested fix:** Say that only clients without roots support use the env or the start folder.
**Resolution:** P3, no re-review. Line 57 now says only clients without roots support use the env or the start folder; the overview line already matched.

### 15b/F-577 [P3] closed - Exact refusal texts are pinned only against the code's own constants

**File:** src/mcp/resolveWorkspaceRoot.test.ts:15
**Found:** 2026-12-15 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** Every assertion imports the `*_MESSAGE` constants and `NO_WORKSPACE_ENDING`, so a wording edit to a constant still passes; the spec names `mcpToolResult.test.ts` for checks that live in the resolver test.
**Suggested fix:** Pin the spec table's text as literals once, and note in the spec where the checks live.
**Resolution:** P3, no re-review. `the refusal texts match the spec table` pins all six messages and the ending as literals; the spec notes the checks live in the resolver test.

### 15b/F-578 [P3] closed - stderr does not say which workspace refusal fired

**File:** src/mcp/resolveWorkspaceRoot.ts:190
**Found:** 2026-12-15 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** The spec keeps "which cause fired" on stderr. The three fallback refusals log the same `from fallback: none` line, and a superseded call logs nothing, so the editor's MCP log cannot tell them apart.
**Suggested fix:** Log the error in the fallback catch, and one line when `assertCurrent` refuses.
**Resolution:** P3, no re-review. The fallback catch logs the refusal message (fixed texts, no paths or env values), and `assertCurrent` logs `lookup superseded` before it refuses; read the changed lines, tests green.

### 15b/F-579 [P3] closed - The troubleshooting page says a Windows path needs a drive, omitting shares

**File:** docs/site/troubleshooting.md:30
**Found:** 2026-12-15 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** The code also accepts UNC shares and `\\?\` long paths, and the README says "drive or share".
**Suggested fix:** "on Windows a path without a drive or share".
**Resolution:** P3, no re-review. Now "on Windows a path without a drive or share", matching the README.

## Independent review

**Status:** passed
**Target commit:** 4dd41fcf99b338f8ac7602a5f5b173763f423d25
**Base commit:** e5a052bb8c3e561383327e5b55078d75fdfd319b
**Base ref:** main
**Spec hash:** 36e7acaf4f11d2a49971814f5fc3902daf829c9039ef13567aac86c536a8a0ee
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-opus-5-5
**Requested execution:** automatic
**Requested at:** 2026-12-16T12:10:52Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-opus-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-16T12:14:30Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Handoff

Review the active spec and the complete `e5a052bb8c3e561383327e5b55078d75fdfd319b..4dd41fcf99b338f8ac7602a5f5b173763f423d25` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

## Commands

- `git rev-parse HEAD`, `git merge-base main HEAD`, `shasum -a 256 blueprint/context/current-feature.md`, `git status --short`: pass (HEAD = target, merge base = base, spec hash matches, only review.md differs)
- `git diff e5a052b..4dd41fc` (all 23 files): reviewed
- `pnpm exec vp test src/mcp/resolveWorkspaceRoot.test.ts src/mcp/registerVibeboardMcp.test.ts src/mcp/mcpToolResult.test.ts src/mcp/agentSkill.test.ts src/mcp/siteDocs.test.ts src/mcp/guideTool.test.ts`: pass (6 files, 90 tests)
- `pnpm run check` (vp check, check-agent-rules, check-architecture): pass
- `node -e` probe of the file-URI round-trip rule (space, localhost, double slash, dot segment, drive): pass (only the dot segment is rejected, as specified)

## Evidence

- `resolveWorkspaceRoot.ts`: explicit `zod/mini` `roots/list` schema through `server.server.request`; `localFilePath` rejects control characters, surrogates, `?`, `#`, `\` and any URI whose decoded path changes in `URL` parsing; native paths kept literal and judged by `absoluteFolder` (Windows root longer than one character); one bad entry refuses the whole reply.
- Lookup identity: the stored promise is its identity; the failure handler calls `assertCurrent` before evicting, so a retired failure never evicts a newer lookup and gets the superseded message; `runQueued` calls the getter as the first action inside `enqueueDiskOp`, before `resolveWorkspaceRoot` and page resolution. Both `runQueued` callers (`runOnPage`, `pageTools.ts`) share it; no other `enqueueDiskOp` user in `src/mcp`.
- Env fallback: ROOTS then ROOT then eligible cwd; set-but-invalid values refuse without falling through; `[]` disables every fallback; Cursor launch sets ROOTS `[]` and ROOT empty (tested in both window orders); VS Code keeps its folders.
- Refusal texts match the spec table word for word (literal pin test) and `mcpErrorBody` appends the common ending only for `NO_WORKSPACE`; no paths, env contents or raw exceptions reach the refusal text (asserted for the invalid-roots cases).
- Skill Essentials unchanged; skill, README, `docs/site/` pages, project plan, system map and diagram agree with the code. Builder evidence in the spec: `pnpm verify` 1,680 passed and full `pnpm test:browser` 495 passed on this tree (not rerun here, per the handoff).

## Findings

- F-582 [P3] open: the skill's `artboardsDir` guard is not scoped to Cursor.
- No P0 or P1 finding is open or fixed. F-581 [P2] stays open (deferred to its own /fix by Bombic).

## Remaining risk

- F-581: two Cursor windows still share one server; only the skill guard and the docs mitigate it.
- F-580 (unverified): Cursor on Windows may send roots in a form the native-path rule refuses; no Windows run.
- Full `pnpm verify` and `pnpm test:browser` were not rerun by this reviewer; the builder's green runs on this tree are relied on.
- Dashboard activity (`run-state.mjs`) was not published: this reviewer was limited to writing findings.md and review.md.
