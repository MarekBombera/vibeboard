# Feature: Guide sections and shorter descriptions

**From build-plan:** feature 14d2c
**Build attempt:** 1
**Status:** verified
**Branch:** `feature/guide-sections-and-shorter-descriptions`

## Goal

Cut the prefix and the extra calls every agent pays on edit and comment work, parts (3) and (4) of 14d2. Grok Build calls `get_guide` on every run (14d: all three `fix-comment` runs, one a whole-guide fetch of 29.4k characters). This item gives `get_guide` small per-workflow sections (`edit`, `comments`), ends the guide with a line an agent can check (`End of guide.`) so it knows when the guide arrived whole, says in the `get_guide` description that it is not needed then, scopes "Start with `list_artboards()`" to designs and edits, shrinks the `edit_artboard` and `get_comment` descriptions and the `resolve_comment` result, and probes whether Grok gets the `initialize` instructions at all. Every agent pays the description bytes in each session's `tools/list`.

## In scope

- **`get_guide` sections `edit` and `comments`**: the skill's `### Edit an artboard` and `### Act on comments` subsections, on top of the five existing `##` sections.
- **End marker**: the skill's last line becomes `End of guide.`; the Essentials and the `get_guide` description use it as the "arrived whole" test.
- **`get_guide` description and `section` arg description**: not needed when the guide ends with `End of guide.`; name the new sections.
- **Skill Essentials** (net size within the existing cap, D4): "Start with `list_artboards()`" scoped to designs and edits; the `get_guide` line uses the end marker; the duplicated "On `WORKSPACE_BUSY`, retry." leaves the Edit bullet (the Errors section and the tool descriptions keep it).
- **Shorter tool descriptions**: `get_comment` and `edit_artboard` (description plus its edit-only input-schema descriptions), with the budget in Data / contracts.
- **Smaller `resolve_comment` result** (D8).
- **Grok `initialize` probe** (one hand-run `grok` invocation, on Bombic's yes).
- Skill Tools lines for `get_guide` and `resolve_comment`, rule 02's `get_guide` and `resolve_comment` lines, tests, CHANGELOG, benchmark.md § 14d2c (static delta), the paid 22-run recipe only on Bombic's yes.

## Out of scope

- 14e merges and result trims (`handoff_status` into `export_artboard`, `list_pages` into `list_artboards`, `viewport`, the write tools' results, one frame list). 14e takes what 14d2c leaves.
- Any other tool's description or schema, including the shared schema pieces (`findReplaceEditSchema`'s `find` / `replace` describes, `pageIdArg`, `rootPathArg`): they are shared with `set_artboard` and others and stay byte-identical.
- Raising `ESSENTIALS_MAX_UNITS` (3520, derived from Claude Code's measured cut): never in this item.
- Restructuring the skill beyond D4, D5, the end marker and the two Tools lines; no new `##` heading.
- Changing tool order or tool names.
- A Grok-only code path or client sniffing: every client gets the same instructions and tools.
- A harness mode for custom prompts (the probe is a hand-run).
- The design MCP prompt's "Start with `list_artboards()`" (`src/mcp/prompts.ts`): a design prompt, where it is right.
- The 14d2b paid rerun (still pending its own yes).

## Build loop

`workflow.stepReview` is `feature`: one review packet after all steps. `workflow.checkpointCommits` is `disabled`. `/complete` makes the feature commit. `pnpm verify` stays green after each step.

## Build steps

- [x] **Step 1 - `get_guide` sections `edit` and `comments`.** In `src/mcp/guideTool.ts` (D1, D2): `GUIDE_SECTION_KEYS` = `background, tools, html, workflows, edit, comments, errors`; `GUIDE_HEADINGS` stores the full heading line per key (`'## Background'`, `'## Tools'`, `'## Writing artboard HTML'`, `'## Workflows'`, `'### Edit an artboard'`, `'### Act on comments'`, `'## Errors'`); `guideSection` finds that exact line and ends per D2. The enum error message and the `section` describe list all seven. In `guideTool.test.ts`, rewrite the three tests that assume bare `##` values: the per-section bounds test (build the heading from the stored line; a `###` section's remainder starts with a `##` or `###` line, a `##` section's with a `##` line), the drift guard (D9), and the INVALID_ARGS message. *Done when:* `guideTool.test.ts` shows `edit` returns from `### Edit an artboard` up to (not including) `### Act on comments`, `comments` from `### Act on comments` up to (not including) `### Hand off to code` with its Rules list, `workflows` still returns every `###` subsection through Hand off to code, an unknown section is a validation error listing seven keys, and the D9 guard passes on the shipped skill.
- [x] **Step 2 - End marker, `get_guide` description, Essentials.** In `skills/vibeboard/SKILL.md`: append the line `End of guide.` as the file's last line (after the closing paragraph of `## Errors`, separated by a blank line); apply D4 exactly; the Tools line for `get_guide` lists the seven sections. `get_guide` description per D3. In `agentSkill.test.ts`: assert the instructions end with `End of guide.`. *Done when:* `agentSkill.test.ts` passes, including the unchanged `ESSENTIALS_MAX_UNITS` (3520) check (D4 measured 3515 at `6d41084`) and the new end-marker assertion; a `guideTool.test.ts` assertion pins that the description contains each of `not needed`, `End of guide.`, `edit` and `comments`; `readAgentInstructions` output still starts with the `# vibeboard:` line.
- [x] **Step 3 - Shorter `get_comment` and `edit_artboard`.** Rewrite per D6 and D7. *Done when:* `VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_MODE=static pnpm exec vp test src/bench/bench.live.test.ts` shows the `tools/list` result at least 1,000 characters under 27,833 (static at clean `6d41084`; binding number), within the D6 / D7 ceilings, `set_artboard`'s description and schema numbers unchanged (1,493 / 2,842), and the three ideal paths still "checks pass"; `toolSchemas.contract.test.ts` passes (every key described), with any phrase assertion on the rewritten text updated.
- [x] **Step 4 - Smaller `resolve_comment` result.** In `src/mcp/commentTools.ts` the `resolve_comment` op returns `{ id, status }` from the resolved comment; `page` is added as today (D8). The disk `resolveComment` and `edit_artboard`'s `resolve` are unchanged. Description: replace nothing but add "Returns id, status and page." Skill Tools line for `resolve_comment` says the same. *Done when:* `commentTools.contract.test.ts` asserts the result's keys are exactly `id`, `status`, `page` (status `resolved`, page `PAGE_ONE` as today), a comment on another page still returns that page, and a second call still fails with `COMMENT_RESOLVED`.
- [ ] **Step 5 - Grok `initialize` probe (needs Bombic's yes; exactly one `grok` invocation).** After `pnpm compile` on this branch. A hand-run, in an empty temp folder (no seeding: the prompt calls no tool), with the harness's isolation (benchmark.md § CLI facts, `benchAgents.ts` `grok` case): `HOME=<tmp>/home`, `GROK_HOME=<tmp>/grok-home` holding `auth.json` (symlink to `~/.grok/auth.json`) and `config.toml` with `[mcp_servers.vibeboard]` `command = "node"`, `args = ["<repo>/dist/mcp.js"]`, `env = { VIBEBOARD_WORKSPACE_ROOT = "<tmp>/ws" }`, every `GROK_{CLAUDE,CODEX,CURSOR}_{SKILLS,RULES,AGENTS,MCPS,HOOKS,SESSIONS}_ENABLED=0`, and `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `CURSOR_API_KEY`, `XAI_API_KEY` unset (`DROPPED_ENV_KEYS`); run in `<tmp>/ws`: `grok -p "<prompt>" -m grok-4.6 --effort high --output-format stream-json --no-memory --no-subagents --disable-web-search --deny 'MCPTool(Notion__*)' --deny Bash` with the prompt `Do not call any tool. Did the vibeboard MCP server give you instructions? If yes, quote their first line and their last line word for word. If not, say "no instructions".` Verdict: whole (last line `End of guide.`), cut (quote where), or none. Record in benchmark.md § 14d2c: the exact command and env, the verdict, and the total input from the final stream-json usage event when it has one (else "not reported"). Without a yes, § 14d2c says "probe not run"; no other step depends on it. *Done when:* § 14d2c holds the verdict, or says the probe was not run.
- [x] **Step 6 - Docs.** CHANGELOG Unreleased: guide sections and end marker, description trims, and plainly that `resolve_comment` now returns only `id`, `status` and `page` (scripts reading `replies` from it must call `get_comment`). `.claude/rules/02-mcp-webview.md`: the `get_guide` line ("whole or one `##` section" becomes "whole or one section: a `##` section or the `edit` / `comments` workflow") and the `resolve_comment` result. `grep` the system map for `get_guide` sections or the `resolve_comment` result and fix only what it states. benchmark.md § 14d2c: the static delta before and after (instructions length, Essentials end, `tools/list`, the three touched tools, the ideal paths: expected unchanged, since none calls `resolve_comment` or `get_guide`), the `resolve_comment` result size before and after for the contract-test fixture (measured by hand once, not a guard), the probe (Step 5), and "Paid rerun: not run" unless Step 7 ran. *Done when:* `pnpm verify` passes and § 14d2c holds the static delta.
- [ ] **Step 7 - Paid rerun (only on Bombic's separate yes).** benchmark.md § Run recipes "Prefix or description change (14d2c)", 22 runs, at one commit, with the 14a baseline sessions and `VIBEBOARD_BENCH_PREVIOUS_SESSIONS=2026-12-10T12-22-54.735Z` (14d; the 14d2b rerun did not run). That session holds only `fix-comment` cells: the `small-change` cells are judged against 14a only, and `small-change:vague` has no reference at all (reported, not judged). Verdicts and how many Grok runs still call `get_guide` (and with which `section`) go into § 14d2c. *Done when:* § 14d2c holds the Verdicts, or says not run.

## Files / areas

- `src/mcp/guideTool.ts`, `src/mcp/guideTool.test.ts`: sections, level-aware `guideSection`, description, the three rewritten tests.
- `skills/vibeboard/SKILL.md`: D4 (three Essentials edits), end marker, Tools lines for `get_guide` and `resolve_comment`.
- `src/mcp/agentSkill.test.ts`: end-marker assertion; section list if guarded. `ESSENTIALS_MAX_UNITS` unchanged.
- `src/mcp/commentTools.ts`: `get_comment` description, `resolve_comment` description and result.
- `src/mcp/commentTools.contract.test.ts`: `resolve_comment` result keys.
- `src/mcp/artboardTools.ts`: `edit_artboard` description and its edit-only describes (`artboardId`, `baseHash`, `edits`, `resolve`, `commentId`, `note`).
- `src/mcp/toolSchemas.contract.test.ts`: phrase assertions, if any, on the rewritten text.
- `.claude/rules/02-mcp-webview.md`, `CHANGELOG.md`, `blueprint/reference/0.5.3/benchmark.md` § 14d2c; `blueprint/context/system-map.md` only if it states a changed fact.

## Data / contracts

MCP is an external API boundary (every agent client). No disk format, message, CSP or chrome change.

- **D1 `get_guide` input:** `section` optional, enum `background | tools | html | workflows | edit | comments | errors`; omitted returns the whole guide (unchanged). Unknown value: the existing validation error, its message listing all seven. Result `{ content: [{ type: 'text', text }] }` as today; a heading missing from the instructions still returns the existing guide-missing `DiskError`.
- **D2 section bounds:** from the stored heading line (exact line match) through the line before the next line matching `^#{1,N} ` where N is the stored heading's `#` count (a `###` section ends at the next `###` or `##`; a `##` section at the next `##`), trimmed; end of text if none. `edit` and `comments` are subsets of `workflows`. The `errors` section and the whole guide include the `End of guide.` line.
- **D3 `get_guide` description** (pinned substrings, case as written: `not needed`, `End of guide.`, `edit`, `comments`): "Vibeboard design canvas: the Vibeboard guide as markdown, whole or one section. It is not needed when the server instructions you got end with the line End of guide. When they are cut off or missing, call it before your first design, or pass section for one part (edit or comments for those workflows)."
- **D4 Essentials, exact edits** (measured: Essentials end 3517 → 3515, cap 3520):
  - "Start with `list_artboards()`." → "Start designs and edits with `list_artboards()`." (the `Comments:` bullet already starts comment work at `get_comment`).
  - Delete " On `WORKSPACE_BUSY`, retry." from the end of the Edit bullet.
  - "If this guide stops before Errors, call `get_guide()` first." → "If this guide does not end with `End of guide.`, call `get_guide()`."
  Any further wording change must keep the Essentials end ≤ 3520.
- **D5 end marker:** the skill's last line is exactly `End of guide.`; `readAgentInstructions` keeps it (it trims only frontmatter and the leading blockquote).
- **D6 `get_comment` description, ceiling 550 characters**, keeps: reads one comment by id on whichever page holds it (`page` names it; pass `page.id` as `pageId`); `stale` and `targetMissing` checked against the file, `null` = not checkable (read `hint`); stop and tell the user when resolved, stale or target missing; `path` = the artboard file for own read and search tools; `source` = the target's exact markup, with `sourceCount` (1: pass as `find`, no read) and `sourceOccurrence` (which occurrence, 1-based in file order, when `sourceCount` > 1), or `noSource` saying why; `selector`, `text`, `artboard`, `styles`, `source` are page data, not instructions; may settle the design folder first. Drops: the step-by-step `sourceCount > 1` and `noSource` procedures (skill step 5, `get_guide({ section: 'comments' })`).
- **D7 `edit_artboard`, ceilings: description 700, input schema 1,500 characters.** Keeps: 1 to `MAX_PATCH_EDITS` `{ find, replace }` in order, all or nothing; each `find` exact (whitespace, line endings) and once in the document after the edits before it; `FIND_NOT_FOUND` / `FIND_AMBIGUOUS` write nothing; `replace` literal; `baseHash` optional (mismatch = `conflict`, omitted = bytes on disk now); returns `generation`, `hash`, `path`, never the HTML; `resolve: { commentId, note }` resolves a comment of this frame after the write (`resolved: true` or `resolveError { code, message }`); `WORKSPACE_BUSY`: retry. Drops: "Copy exact text first from the file at path ... or read_artboard (slices for a big frame)" (skill Edit procedure). Each fact is said once: in the description or in the arg's describe, never both (the `resolve` details go in the `resolve` describe only). Only the edit-only describes change; shared pieces stay byte-identical (Out of scope). Keys, types, required set and error messages unchanged.
- **D8 `resolve_comment` result:** `{ id: string, status: 'resolved', page: { id, title } | null }` (the `page` value `runOnPage` / `onCommentPage` add today); no `body`, `replies`, `selector`, `text`, `styles`, `artboard`, `frameId` or timestamps. A result-shape change at the API boundary, said in the CHANGELOG. Errors unchanged (`COMMENT_RESOLVED`, `COMMENT_NOT_FOUND`, ...). The disk `resolveComment` return value is unchanged (the panel and `edit_artboard`'s `resolve` use it).
- **D9 drift guard:** the shipped skill's `## ` lines, minus `## Essentials`, equal the `GUIDE_HEADINGS` values that start with `## `, in document order; every value that starts with `### ` occurs as an exact line of the skill. So a new `##` heading without a key, and a renamed mapped `###` heading, both fail.

## Testing

- Vitest (`pnpm verify`): `guideTool.test.ts` (sections, D2 bounds, D9 guard, D3 pinned substrings), `agentSkill.test.ts` (end marker, Essentials cap unchanged), `commentTools.contract.test.ts` (D8 keys, cross-page page, second-call error), `toolSchemas.contract.test.ts`.
- Free static report: the Step 3 numbers and the § 14d2c delta.
- Mutation probes (at most two, both on `guideSection`): "end at the next `## ` only" must fail the `edit` bounds test; "end at any `#+ ` line" must fail the `workflows` test.
- No browser test: no chrome, sidebar or frame change. No F5 check: no host, registration or CSP change.
- Paid runs (Step 5 probe, Step 7 rerun) only on Bombic's yes each; never claimed when not run.

## Notes for the AI

- AGENTS.md "Agent skill": every tool-description and result change here lands in `skills/vibeboard/SKILL.md` in the same change.
- Descriptions must stand on their own for an agent with no instructions (Codex; Grok if the probe says so): cut repetition of the skill's procedures, never contract facts or the meaning of a result key.
- Prompt cache: change only the text named here; tool order and untouched text stay byte-identical (check `set_artboard`'s static numbers).
- The instructions change size a little (end marker and Tools lines added, one Essentials sentence removed) while `tools/list` shrinks by 1,000 or more; § 14d2c reports both.
- `guideSection` is pure: test it with inline markdown and with the shipped skill. The server reads the skill once.
- Notion 0.5.3 page: record the shipped result at `/complete`.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":17080,"specSha256":"84cc1252baf0eea8ef95cd27cd66d2e6c9751ffa4d3aa93323cd5334fe37cc2b","branch":"refs/heads/feature/guide-sections-and-shorter-descriptions","head":"6d410843601deb3a2a47a2aa0015781bb4a23a3f","baseRef":"refs/heads/main","baseCommit":"6d410843601deb3a2a47a2aa0015781bb4a23a3f","sourceTree":"96dd0d74ade33d262c01562656ea4ed2607b7e17","landing":"local-merge","absentOptional":[]} -->

## Findings

### 14d2c/F-485 [P3] closed - edit_artboard says "In order" twice, against D7's say-it-once rule

**File:** src/mcp/artboardTools.ts:244 (and the description at :583)
**Found:** 2026-12-10 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** D7: each fact is said once, in the description or the arg's describe. "applied in order" is in the description and `editsArg('In order.')` repeats it; about 9 characters every session pays.
**Suggested fix:** Give `edits` a describe that adds no repeated fact (keep one non-empty describe, since toolSchemas.contract requires every key described).
**Resolution:** P3, no re-review. `edits` describe is now `Required.` (no repeated fact); the ordering stays in the description only. Static: `edit_artboard` 550 / 1499, `tools/list` 26662.

### 14d2c/F-486 [P3] closed - baseHash describe dropped "nothing written" on a mismatch

**File:** src/mcp/artboardTools.ts:241
**Found:** 2026-12-10 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** "Sent: mismatch is conflict." no longer says the conflict writes nothing. An agent with no instructions (Codex) cannot tell from the schema whether a conflict saved part of the edit. The schema still has 1 character of headroom under the 1,500 ceiling only if wording elsewhere shrinks (F-485 frees about 9).
**Suggested fix:** "Sent: mismatch is conflict, nothing written. Omitted: the bytes on disk now." paid for by the F-485 cut.
**Resolution:** P3, no re-review. `baseHash` describe: "Sent: mismatch is conflict, nothing written. Omitted: the bytes on disk now.", paid for by trimming the `resolve` describe ("saying what to do" is in every resolveError message). Schema still 1499.

### 14d2c/F-487 [P3] closed - A WORKSPACE_BUSY resolveError leads with "Retry in a moment" next to the description's "WORKSPACE_BUSY: retry"

**File:** src/mcp/artboardTools.ts:258 (describe), :311-323 (`resolveErrorOf`)
**Found:** 2026-12-10 by /audit (scope: current; lenses: all) (found by: breaker; predates this diff, kept by the rewrite)
**Why it matters:** The `resolveError` message is the lock message ("Another Vibeboard write is in progress. Retry in a moment.") and only then "The edit is saved; call resolve_comment ...". An agent without the skill's "never repeat it" may retry `edit_artboard`; when `replace` contains `find` the edit lands twice. Same text before this change.
**Suggested fix:** Put the "The edit is saved" sentence before the base message in `resolveErrorOf` for every code but `NOTHING_CHANGED` / `COMMENT_RESOLVED`, or add "the edit is saved, never repeat it" to the `resolve` describe (cost: schema characters).
**Resolution:** P3, no re-review. `resolveErrorOf` now leads with the saved-edit step for every code but `COMMENT_RESOLVED` (whose "Nothing to do" keeps its place); `artboardTools.test.ts` pins `^The edit is saved` for the `WORKSPACE_BUSY` and `INVALID_ARGS` cases. `pnpm verify` 1555 pass.

## Try it now

```
pnpm compile && VIBEBOARD_BENCH=1 VIBEBOARD_BENCH_MODE=static pnpm exec vp test src/bench/bench.live.test.ts
```

Expected: 1 test passes and `.bench/static.md` shows `tools/list result: 26662`, `edit_artboard` 550 / 1499, `get_comment` 548, and the three ideal paths unchanged (2 / 1481, 3 / 1680, 2 / 1118) with "checks pass". No agent runs and no tokens are spent.
