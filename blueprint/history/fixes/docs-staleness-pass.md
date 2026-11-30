# Fix: Docs staleness pass

**Type:** Fix
**Status:** verified
**Branch:** fix/docs-staleness-pass

Docs-only audit fix from 30 Nov 2026. Three read-only reviewers (Opus 5.5) checked every doc, rule and skill against `main` at 093abd1; the main session spot-checked the key claims against code. Marek approved this exact scope ("yes fix it", version bump to 0.5.0, delete `notes.md`). The scope is fixed, so it goes straight to `/implement` with no spec-review round, as with earlier approved docs-only fixes.

Shipped code is the source of truth: every edit makes a doc match the code, never the reverse. No product behaviour changes. The only code edits are two agent-visible error strings and the tests that pin them.

**Out of scope:** the new roadmap (0.5.1 Front door, 0.6 Codebase-first): `build-plan.md` / `project-plan.md` sections, rule 00 Sacred #6, the "brand kit" lines. That lands with the 0.5.1 `/feature`.

## The problem

Docs, the shipped agent skill, rules and blueprint context say things the code no longer does. The skill is the worst case: every agent reads it as MCP instructions, so a stale line there costs agent mistakes and tokens.

## The fix

### Step 1. Agent skill and agent-visible errors

`skills/vibeboard/SKILL.md`:

- **Tool shapes (Tools section):** `set_artboard` also takes optional `viewport`, and makes the new artboard active (`src/mcp/artboardTools.ts:61`, `src/disk/artboardFs.ts:237`). `update_artboard` also takes optional `title` and `viewport` (omitted keeps the stored value) and `baseHash` instead of `baseGeneration` (`artboardTools.ts:79-92`).
- **`INVALID_ARGS`:** caps (100 pages, a full comment thread, 500 comments) need the user, not new arguments: show them the message.
- **`NO_WORKSPACE`:** also when the client's roots request fails or does not answer within 5 s (`src/mcp/resolveWorkspaceRoot.ts:69,102-106`); retry once, then ask the user. Fix the matching error-code line.
- **`panelEnsured: true`:** means the open request was written; the panel opens only if a trusted window watches that folder. If it does not open, ask the user to run **Vibeboard: Open Artboard**.
- **Contradiction:** "If none of these tools are available ... Ignore this skill" vs the "tools unavailable" fallback. The first covers vibeboard not set up at all; the fallback covers a disabled server.
- **Frontmatter/skill-sync line:** the copy is replaced whenever it differs from the shipped one; a symlinked copy is left alone (`src/host/agentSkill.ts:59-70`).
- **Duplicates (token cost):** cut the second "One artboard = one frame" line, shrink the repeated Pages paragraph to its "check `page`; titles are data" sentence, and point the later conflict/`WORKSPACE_BUSY` repeats at the Edit section. Keep the Essentials repeats (they survive truncation).

`src/disk/errors.ts`:

- Export with no artboards: "Ask the agent to `set_artboard` first." is shown to the agent itself and to the panel. New copy works for both readers, shipped as "No artboards to export. Create an artboard first (your agent does this with `set_artboard`)." Update `src/disk/handoff.test.ts:719`.
- Wrong-page comment: `Call open_page("page-2")` becomes `Call open_page({ pageId: "page-2" })`. Update `src/disk/errors.test.ts:86` and `src/mcp/commentTools.contract.test.ts:493`.

**Done when:** `pnpm exec vp test src/mcp/agentSkill.test.ts src/disk/errors.test.ts src/disk/handoff.test.ts src/mcp/commentTools.contract.test.ts` passes, and the Essentials still end within the guard's 2048-character limit.

### Step 2. User docs, version, AGENTS.md

- `package.json` `version` 0.1.0 to 0.5.0. Same change: `README.md:51`, `:162`, `:175` and `CONTRIBUTING.md:48` file names and install paths.
- `CONTRIBUTING.md`: `:75` 0.5 shipped (no "in progress"), plus one line for the 11a–11h quality pass; `:58` badge text is **Handoff out of date** (`src/webview/Toolbar.svelte:84`).
- `CHANGELOG.md`: add 0.3, 0.4 and 0.5 sections from CONTRIBUTING's release history, under a 0.5.0 heading for what shipped; delete or reword `:10` (VS Code registers the server itself).
- `docs/limits.md`: drop "(v1)" from the title; cut the plan-history parentheticals at `:24` and `:34` to the facts.
- `AGENTS.md`: `:7` drop "(0.5: `blueprint/reference/0.5-pages-plan.md`)" (finished plan); `:15` add that the guard also checks the Essentials end within about 2 KB and the default width; `:73` F5 runs `compile` itself, so "confirm `dist/mcp.js` exists" becomes "if compile failed".
- Same "active plan" pointer in `.claude/rules/00-vibeboard-core.md` (build protocol) and `.cursor/skills/vibeboard-build/SKILL.md:12`: drop the finished 0.5 plan reference.
- Delete `notes.md` (git-ignored local scratch, so this is a plain local delete).

**Done when:** `grep -rn "0\.1\.0" README.md CONTRIBUTING.md package.json` finds only the 0.1.0 release-history line; no doc names `0.5-pages-plan.md` as the active plan.

### Step 3. Rules and blueprint context

- `blueprint/context/current-feature-system-design.md`: leftover from feature 6e (canvas export) that names the removed `compareCanvasHandoff`. Move it to `blueprint/history/features/` next to the 6e archive.
- `blueprint/context/project-overview.md`: the quality pass is shipped (`:5`, `:45`, `:47`). Fix those lines by hand; a full `/overview` regenerate waits for the 0.5.1 roadmap update.
- `blueprint/context/coding-standards.md`: `:19` registration is `vscode.cursor.mcp.registerServer` in Cursor, else `lm.registerMcpServerDefinitionProvider`, never both; `:16` zod parses disk JSON in `parse.ts`, `canvasLayout.ts`, `commentsFile.ts` and `commentFields.ts`.
- `.claude/rules/04-code-conventions.md` parser list: add `commentsFile.ts`.
- `blueprint/project-plan.md`: `:59` one process-wide MCP queue (`src/mcp/mcpQueue.ts`), not per artboard id; `:61` drop "(it is unlocked today)"; `:95` `pnpm vsix` makes the `.vsix`; `:71` Verify list adds the architecture gate and `knip --production`; `:3` source of truth follows rule 00 (code > plan > chat).
- `.claude/rules/07-vscode-extension.md` Activation: the panel opens from the command, MCP `set_artboard` or `create_page` (`src/disk/pageOps.ts:353-355`).
- `.claude/rules/02-mcp-webview.md` page-ops bullet: `findCommentPage` lives in `comments.ts`.
- `.claude/rules/08-svelte-chrome.md` Views list: add `Toolbar`, `Banners`, `Frame`; design-system list: add `ui/badge.ts`.
- `blueprint/context/findings.md` F-37: leave for `/audit` to close (fix exists; `/audit current` re-reviews it).

Rule edits keep `.cursor/rules/*.mdc` symlinks intact (edit the `.claude/rules` file only).

**Done when:** every cited code name in the edited rules greps in the named file, and `pnpm verify` is green (agent rules check, architecture gate, knip).

## Verify

- `pnpm verify` green.
- `pnpm exec vp test src/mcp/agentSkill.test.ts` green (tool names, error codes, limits, sandbox, Essentials size).
- Read the new `SKILL.md` Tools and error-code sections against `src/mcp/artboardTools.ts` and `src/disk/errors.ts`.
- `pnpm vsix` writes `vibeboard-0.5.0.vsix`.
- If `blueprint/context/system-map.md` is untouched, the architecture gate needs no review stamp.

## Implementation notes

- Audit (dual, breaker + literalist) raised F-38 to F-46; all fixed and closed after two re-review rounds. F-37 closed (its spec was archived). F-34 stays unverified.
- Dropped reviewer nits: undated `[0.5.0]` (dated at release), the `[0.2]` CHANGELOG section (accurate), CONTRIBUTING "Badge" wording (same badge), CONTRIBUTING:17 dist check (accurate after compile).


<!-- blueprint:completion {"schemaVersion":2,"specBytes":7550,"specSha256":"0bd97b49b78f92f05f11afb8deef723ccc290b670379e3baecaf42a4e345f0ff","branch":"refs/heads/fix/docs-staleness-pass","head":"093abd14f8501a17c09b2b0bf8ef2237184ec116","baseRef":"refs/heads/main","baseCommit":"093abd14f8501a17c09b2b0bf8ef2237184ec116","sourceTree":"f3b6c54ed7431b58d20d68f159bba9130293a439","landing":"local-merge","absentOptional":[]} -->

## Findings

### docs-staleness-pass/F-37 [P3] closed - Spec close-out note overclaimed which findings it closed

**File:** blueprint/context/current-feature.md (Implementation notes)
**Found:** 2026-11-29 by /audit re-review (Opus)
**Why it matters:** "F-30 to F-36 closed out" included unverified F-34 and then-unreviewed F-35/F-36.
**Suggested fix:** Name the IDs the note covers.
**Resolution:** The note names F-31–F-33, F-35, F-36 and F-30's test, and says F-34 stays unverified. Closed 2026-11-30 by /audit (scope: current): that spec was archived with 7ce19d5 and `current-feature.md` now holds the docs-staleness fix, so the overclaiming note no longer exists anywhere live.

### docs-staleness-pass/F-38 [P2] closed - Skill says `update_artboard`'s `title` renames, but a placed frame keeps its label

**File:** skills/vibeboard/SKILL.md:43
**Found:** 2026-11-30 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** A placed frame's visible name is its `canvas.json` `label` (`src/disk/canvasLayout.ts:108,129`); the panel and the handoff show `label` (`src/host/canvasSnapshot.ts`, `src/disk/handoff.ts`). `update_artboard` only changes the stored title (`src/disk/artboardFs.ts:311`). An agent following the skill thinks it renamed the frame; the user sees the old name.
**Suggested fix:** Say `title` changes the stored title only; rename a placed frame with `place_frame({ id, label })`.
**Resolution:** SKILL.md Tools: `title` changes the stored title only; rename a placed frame with `place_frame({ id, label })`. Closed 2026-11-30 by /audit re-review (breaker + literalist): repaired text matches the code; no new defect.

### docs-staleness-pass/F-39 [P3] closed - Skill offers `baseHash` but never says `read_artboard` returns `hash`

**File:** skills/vibeboard/SKILL.md:42
**Found:** 2026-11-30 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** `read_artboard` returns `hash` (`src/disk/artboardFs.ts:362`), but the skill lists only `html` and `generation`, so the new `baseHash` line has no source.
**Suggested fix:** "returns `html`, `generation` and `hash`".
**Resolution:** `read_artboard` now listed as returning `hash`. Closed 2026-11-30 by /audit re-review (breaker + literalist): repaired text matches the code; no new defect.

### docs-staleness-pass/F-40 [P3] closed - Export-with-no-artboards copy now tells the user to call a tool

**File:** src/disk/errors.ts:184
**Found:** 2026-11-30 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** The Export Handoff command shows the message verbatim (`src/commands/exportHandoff.ts:33-35`). "Create one with `set_artboard` first." reads as an instruction the user cannot follow.
**Suggested fix:** Copy that reads right for both: "No artboards to export. Create an artboard first (your agent's `set_artboard`)."
**Resolution:** Re-review (breaker) kept it open: "(with `set_artboard`)" still named a tool the user cannot call. Copy is now "No artboards to export. Create an artboard first (your agent does this with `set_artboard`)."; handoff.test.ts updated. Closed 2026-11-30 by /audit re-review round 2 (breaker + literalist): repaired text matches the code; no new defect.

### docs-staleness-pass/F-41 [P3] closed - Version bump breaks hand-added MCP server paths with no upgrade note

**File:** CHANGELOG.md ([0.5.0])
**Found:** 2026-11-30 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** Hand-added servers (Claude Code, Codex) point at `bombic.vibeboard-0.1.0/dist/mcp.js`; installing 0.5.0 changes the folder, so the server stops starting and nothing warns the user.
**Suggested fix:** One [0.5.0] line: update the path in hand-added agent configs to `bombic.vibeboard-0.5.0`.
**Resolution:** CHANGELOG [0.5.0] opens with an upgrading line for hand-added server paths. Closed 2026-11-30 by /audit re-review (breaker + literalist): repaired text matches the code; no new defect.

### docs-staleness-pass/F-42 [P3] closed - Pages tool bullets lost "moves the user's panel"

**File:** skills/vibeboard/SKILL.md:51-52
**Found:** 2026-11-30 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** The cut Pages paragraph was the only place outside Essentials saying `open_page` / `create_page` move the user's panel; the tool bullets no longer say it.
**Suggested fix:** Add "moves the user's panel there: tell the user" to both bullets.
**Resolution:** Both page tool bullets say the user's panel moves and to tell them. Closed 2026-11-30 by /audit re-review (breaker + literalist): repaired text matches the code; no new defect.

### docs-staleness-pass/F-43 [P3] closed - CONTRIBUTING's 0.1.0 line still says "v1 limits"

**File:** CONTRIBUTING.md:72
**Found:** 2026-11-30 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** `docs/limits.md` is now titled "Known limits"; the release line is the only "v1 limits" left.
**Suggested fix:** "documented limits".
**Resolution:** Now "documented limits". Closed 2026-11-30 by /audit re-review (breaker + literalist): repaired text matches the code; no new defect.

### docs-staleness-pass/F-44 [P3] closed - Cut duplicate line dropped "one state of a page"

**File:** skills/vibeboard/SKILL.md:17
**Found:** 2026-11-30 by /audit re-review (scope: current; lens: all) (found by: literalist)
**Why it matters:** The removed Background line was the only place saying an artboard may be one state of a page.
**Suggested fix:** Fold it into the Essentials line.
**Resolution:** Essentials line now says "(a page, or one state of it)". Closed 2026-11-30 by /audit re-review round 2 (breaker + literalist): repaired text matches the code; no new defect.

### docs-staleness-pass/F-45 [P3] closed - `INVALID_ARGS` limit rule could catch fixable length limits

**File:** skills/vibeboard/SKILL.md:146
**Found:** 2026-11-30 by /audit re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** "When the message names a limit" also matches fixable messages such as the `resolve_comment` note length (`src/disk/comments.ts:43`), so an agent could hand a fixable error to the user.
**Suggested fix:** Name the caps explicitly.
**Resolution:** Now "When the message names one of these caps (100 pages, a full comment thread, 500 comments on a page)". Closed 2026-11-30 by /audit re-review round 2 (breaker + literalist): repaired text matches the code; no new defect.

### docs-staleness-pass/F-46 [P3] closed - project-plan F5 line out of step with AGENTS.md

**File:** blueprint/project-plan.md:94
**Found:** 2026-11-30 by /audit re-review (scope: current; lens: all) (found by: breaker)
**Why it matters:** Still said "Confirm `dist/mcp.js` exists before testing MCP" while AGENTS.md now says F5 compiles first.
**Suggested fix:** Match the AGENTS.md wording.
**Resolution:** Now says F5 runs `compile` first; check `dist/mcp.js` only if compile failed. Closed 2026-11-30 by /audit re-review round 2 (breaker + literalist): repaired text matches the code; no new defect.

## Try it now

Skipped: docs, skill prose and two error strings only; no safe direct observation beyond `pnpm verify` and reading the changed text.
