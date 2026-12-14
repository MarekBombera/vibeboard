# Feature: Combining section frames, investigate only

**From build-plan:** feature 15f
**Build attempt:** 1
**Branch:** `feature/combining-section-frames-investigate-only`
**Status:** verified

## Goal

Answer Notion 0.5.4 item 15f (QoL 7): an agent asked to assemble stacked section frames into one
full-page frame wrote its own merge script, and the combined CSS broke. Recommend whether
Vibeboard should (a) get a native "combine frames into a page" feature with safe CSS scoping,
(b) add guidance and tool descriptions that stop agents writing merge scripts, or (c) both, with
rough effort for each. Nothing is built. The report recommends; Bombic chooses.

## In scope

- One report of about one page: `blueprint/reference/0.5.4/15f-combine-frames.md`.
- Observed evidence for how a naive merge breaks and for what CSS `@scope` does and does not fix,
  from throwaway fixtures in the session scratchpad.
- Draft wording for (b), inside the report only.
- Plan: `blueprint/reference/0.5.4/build-plan.md` section 15f.

## Out of scope

- Any change to `src/`, `skills/`, tool descriptions, prompts, tests, dependencies or the schemas.
- Any merge script or combine tool, throwaway ones included. Merged fixtures are written by hand.
- 15g (frame size) and 15h (the Codex review items added to Notion on 2026-12-14). The report
  names the overlap with 15h "section extraction and integration" in one line and does not assess
  it.
- Choosing (a), (b) or (c) for Bombic.
- Writing to Notion before `/complete`. `/complete` posts the per-item report there, with any
  change from the plan's preliminary answer (plan "Release rules", rule 00).

## Build loop

One step at a time. No checkpoint commits (`workflow.checkpointCommits: disabled`); step review
is per feature. `/complete` creates the one commit.

## Build steps

- [x] **1. Observe the breakage.** In the scratchpad, write by hand two small section documents
      that reuse the class names from the Notion quote (`.close`, `.stage`, `.agents`, a `.foot`
      section that styles its own root class), a naive merge of the two, and an `@scope`-wrapped
      merge. The first section is 1440 px wide; the second is 390 px wide with a
      `max-width: 500px` rule. Measure each alone at its own width and each merge at 1440 px.
      The probe is a `.mjs` file in the scratchpad that gets `chromium` through
      `createRequire(<repo>/package.json)('@playwright/test')` and launches it as a library (no
      test runner, no dev server); all output stays in the scratchpad. It compares computed
      styles and behavior. A bare page has no frame sandbox, CSP, asset stamping or runtime, so
      results cover CSS and DOM merging only; the asset URL row comes from
      `src/webview/stampArtboardHtml.ts`, labelled "from code".
      Done when: each row of the breakage list has a result for the naive merge and for the
      `@scope` merge, labelled "observed", "from code" or "not run" with the reason, and
      `git status --short` shows what it showed before the probe.
- [x] **2. Write the report** with the sections under Data / contracts.
      Done when: the file exists, answers all three options with a rough effort and its basis,
      states one recommendation, marks every claim not observed or sourced as unverified,
      `git status --short` shows only blueprint files, and `pnpm verify` passes.
- [x] **3. Repair audit findings F-556 to F-566** in the report. Bombic chose short (b) guidance
      (2026-12-14): rebuild one new frame, no hand-merge rules.
      Done when: the drafts give no merge rules, each new table row was observed, and
      `pnpm verify` passes.

## Files / areas

- New: `blueprint/reference/0.5.4/15f-combine-frames.md`.
- Read only, for the facts the report cites:
  - `src/disk/handoff.ts`, `src/disk/handoffCanvasHtml.ts` (what export writes for a frame);
  - `src/disk/artboardEditInline.ts`, `src/disk/selectorMatch.ts`,
    `src/webview/stampArtboardHtml.ts`, `src/webview/frame/` (what Edit, comments, picking and
    asset loading assume about a frame's HTML);
  - `skills/vibeboard/SKILL.md`, `src/mcp/artboardTools.ts`, `src/mcp/agentSkill.test.ts`,
    `src/mcp/toolSchemas.contract.test.ts` (where (b) wording would go and its limits).

## Data / contracts

No message, tool, disk format or runtime behavior changes.

**Report sections**, in this order:

1. **Recommendation** first: (a), (b) or (c), and what goes first. The plan's preliminary answer
   is (c), guidance first; confirm it or say what the evidence changed.
2. **What breaks in a naive merge** - the breakage list, one short row each, with whether
   `@scope` alone fixes it:
   - class collisions;
   - a selector that targets the section's own root;
   - `html`, `body` and `:root` rules (inside `@scope` they stop matching, so a background or
     base font can be silently dropped);
   - inherited and body-level styles lost or leaked (inheritance from the merged `body`, and
     rules left unscoped);
   - duplicate ids and anchors;
   - `@keyframes` names;
   - custom property names;
   - scripts that query the whole document;
   - asset URLs;
   - media queries when section widths differ.
3. **(a) Native combine** - `@scope` wrappers (no parser, no selector rewriting) against selector
   rewriting with a new CSS parser dependency (the repo has only `parse5`, for HTML). Estimate
   against this assumed shape and state it before any number: one new MCP tool, no panel action,
   that writes one new frame the way `set_artboard` does, leaves the source frames untouched, and
   takes static sections. State:
   - `@scope` support for the exported HTML (both `index.html` per frame and `canvas.html`), per
     browser, from a dated source, or "unverified";
   - `@scope` support in the editor, from an observed or sourced Chromium version, or
     "unverified". Cursor ships its own Electron, so the `vscode ^1.128.0` floor does not set
     Cursor's Chromium, and the probe's Playwright Chromium says nothing about the editor;
   - what Edit, comments and handoff do with a combined frame, from the code;
   - limits a combined frame meets sooner: 20,000 px height, 256 asset files, the 22,528-unit
     read slice and the edit cost in 15g's evidence;
   - scripted sections, estimated separately from static ones.
4. **(b) Guidance** - exact draft wording that sends an agent to write one new frame through the
   tools, never a merge script, with where it goes and its length in UTF-16 units:
   - the `set_artboard` description line comes first: it is the channel a client gets with the
     tool. It keeps the `Vibeboard design canvas: ` prefix;
   - skill lines below the Essentials are secondary. Claude Code keeps about 4,060 units of
     instructions and the Essentials may end at 3,520, so it mostly does not see them;
   - an Essentials line may be listed as an option for a release after 0.5.4 (in 0.5.4 only 15b
     adds Essentials lines), with its cost against the headroom measured then;
   - guidance lowers the risk and cannot prevent a script.
5. **Effort** - days for (a) `@scope`, (a) rewriting, (a) scripted sections and (b), each with
   the files or areas it touches. Plan's starting figures: (b) half a day, (a) 3-5 days with
   `@scope`, 5-10 with rewriting.
6. **Evidence** - the agent's quote on the Notion page
   (https://app.notion.com/p/435500344e08816ebd38df330ca52420) and the synthetic pair, with the
   smallest snippets needed to reproduce. If the page cannot be read, cite the plan's 15f
   "Evidence" bullet and mark the quote unverified. The real landing frames live in Bombic's
   workspace, not the repo. If Bombic shares a copy, check the report against it, keep the copy
   in the scratchpad and put none of its content in the report; else say it was not checked.

## Testing

No product code, so no new tests. `pnpm verify` stays green. `pnpm test:browser` is not needed:
nothing it covers changes. The probe in step 1 is throwaway and is not committed.

## Notes for the AI

- Say "frame", not "artboard", in the report, except in literal tool names and paths.
- The report is written for Bombic, who decides scope; call them Bombic throughout. Keep it to
  about one page; a table for the breakage list and for effort is enough.
- Do not start a dev server, and do not write into `.vibeboard/`.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":8344,"specSha256":"956dbc82fcef6016146e6e347fafa7fd67fcfb6d32a5273e026b0e0ee8d3a49e","branch":"refs/heads/feature/combining-section-frames-investigate-only","head":"525cad70104dbb60bddd1a13ee0f5546ea200249","baseRef":"refs/heads/main","baseCommit":"525cad70104dbb60bddd1a13ee0f5546ea200249","sourceTree":"7efad1c38bf727dce0168a674fc60bbe90e9f8c5","landing":"local-merge","absentOptional":[]} -->

## Findings

### 15f/F-556 [P1] closed - The draft `set_artboard` line tells agents to prefix `:root` / `body`, which drops them

**File:** blueprint/reference/0.5.4/15f-combine-frames.md:74
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** `.s1 :root` and `.s1 body` match nothing, so an agent following the draft loses the background, fonts and custom properties (reproduced in Chromium). The report calls this line the one every client gets.
**Suggested fix:** "prefix its selectors with that class and move its :root / body rules onto it"; re-measure the unit count.
**Resolution:** Fixed 2026-12-14: both drafts now move `:root` / `html` / `body` rules onto the wrapper class. A hand merge following them matched each sample alone (mixed widths aside). Unit counts 421 / 514. Re-review (fresh Opus 5.5 medium) confirmed the repair; new defects it found are F-561 to F-566.

### 15f/F-557 [P2] closed - The guidance drafts leave out failures the report observed

**File:** blueprint/reference/0.5.4/15f-combine-frames.md:73
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** the skill line omits `@property` names, document-wide script queries and `rem`; the tool line also omits ids, `@keyframes` and scripts. A merge that follows the drafts can still break.
**Suggested fix:** add `@property` and "scope script queries to the wrapper" to the skill line, and state what the drafts do not cover.
**Resolution:** Fixed 2026-12-14: both drafts cover ids, `@keyframes`, `@property`, scripts and `rem`; the report states mixed widths and agent behavior are not covered. Re-review (fresh Opus 5.5 medium) confirmed the repair; new defects it found are F-561 to F-566.

### 15f/F-558 [P3] closed - "Section's own root ... works" under `@scope` holds only with a new wrapper

**File:** blueprint/reference/0.5.4/15f-combine-frames.md:19
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** `@scope (.foot) { .foot { ... } }` does not match the root (reproduced), so scoping on a section's existing root would repeat the Notion bug.
**Suggested fix:** "works (new wrapper only)".
**Resolution:** P3, no re-review. Cell reads "works (new wrapper only)" and (a) says why.

### 15f/F-559 [P3] closed - Evidence labels are blanket and two are incomplete

**File:** blueprint/reference/0.5.4/15f-combine-frames.md:30
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** the link jump is "not run" with no reason, and "outer rules leak in" was seen only in the root-rewritten fixture with an added unscoped rule, not in the plain `@scope` one.
**Suggested fix:** give the reason and name the fixture that showed the leak.
**Resolution:** P3, no re-review. Link jump has its reason; the leak names its fixture.

### 15f/F-560 [P3] closed - Scripted sections are missing from section (a)

**File:** blueprint/reference/0.5.4/15f-combine-frames.md:43
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** the spec lists "scripted sections, estimated separately" under (a); the report has them only in the Effort table.
**Suggested fix:** one bullet under (a).
**Resolution:** P3, no re-review. (a) has a scripted sections bullet.

### 15f/F-561 [P1] closed - The `set_artboard` draft leaves an 8 px gutter, and "Tried" never covered it

**File:** blueprint/reference/0.5.4/15f-combine-frames.md:80
**Found:** 2026-12-14 by /audit re-review (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** moving `body { margin: 0 }` onto the wrapper restores the default body margin (reproduced). Only the skill draft keeps one body reset, yet the report says the hand merge followed these rules.
**Suggested fix:** keep one `body { margin: 0 }` in the tool line; say computed styles matched on the sample pair only.
**Resolution:** Fixed 2026-12-14: hand-merge drafts and the "Tried" claim removed; drafts now say rebuild one new frame (Bombic chose short guidance). Re-review (fresh Opus 5.5 medium) confirmed it: no P0-P2.

### 15f/F-562 [P2] closed - A plain wrapper lets margins and positioned elements escape the section

**File:** blueprint/reference/0.5.4/15f-combine-frames.md:16
**Found:** 2026-12-14 by /audit re-review (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** a first-child margin moves the wrapper and an absolute element lands at the page top (both reproduced). Affects both drafts and (a); the table has no row.
**Suggested fix:** wrapper `display: flow-root; position: relative; contain: layout`, plus a table row.
**Resolution:** Fixed 2026-12-14: table row and "Escapes" bullet added; wrapper styles observed to stop both. Re-review (fresh Opus 5.5 medium) confirmed it: no P0-P2.

### 15f/F-563 [P2] closed - Moving root rules onto the wrapper ties their specificity with plain rules

**File:** blueprint/reference/0.5.4/15f-combine-frames.md:82
**Found:** 2026-12-14 by /audit re-review (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** `body .btn` and `.btn` both become `.s1 .btn`, so source order flips the result (reproduced).
**Suggested fix:** double the wrapper class for selectors that had `body` / `html` / `:root`, or say to keep their order.
**Resolution:** Fixed 2026-12-14: hand-merge drafts removed; (a) states that rewriting must keep rule order. Re-review (fresh Opus 5.5 medium) confirmed it: no P0-P2.

### 15f/F-564 [P2] closed - `@font-face` families and `@layer` order also collide and are not listed

**File:** blueprint/reference/0.5.4/15f-combine-frames.md:16
**Found:** 2026-12-14 by /audit re-review (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** the last `@font-face` of a name and the first `@layer` order win for the whole page (reproduced).
**Suggested fix:** add both to the table, the drafts and the rename list in (a).
**Resolution:** Fixed 2026-12-14: table rows and the (a) rename list cover `@font-face` and `@layer`; both observed under `@scope`. Re-review (fresh Opus 5.5 medium) confirmed it: no P0-P2.

### 15f/F-565 [P3] closed - "Ids and their references" and "px instead of rem" are ambiguous

**File:** blueprint/reference/0.5.4/15f-combine-frames.md:83
**Found:** 2026-12-14 by /audit re-review (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** an agent may rename `@keyframes` without their uses, or convert 1rem as 16px.
**Suggested fix:** "and every use"; "1rem = that section's html font-size".
**Resolution:** P3, no re-review. The ambiguous wording is gone with the long drafts.

### 15f/F-566 [P3] closed - The recommendation says scripts need rewriting while (a) refuses scripted sections

**File:** blueprint/reference/0.5.4/15f-combine-frames.md:10
**Found:** 2026-12-14 by /audit re-review (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** the two statements read as contradicting.
**Suggested fix:** say scripted sections are refused.
**Resolution:** P3, no re-review. The recommendation says (a) should refuse scripted sections.

### 15f/F-567 [P3] closed - "Keep their order" is the wrong fix for selector rewriting

**File:** blueprint/reference/0.5.4/15f-combine-frames.md:62
**Found:** 2026-12-14 by /audit re-review (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** keeping source order is what flips the winner; the specificity gap has to survive.
**Suggested fix:** say specificity, with an example.
**Resolution:** P3, no re-review. Fixed 2026-12-14: the bullet says specificity and shows `.s1.s1 .btn`.

### 15f/F-568 [P3] closed - The skill draft can be read as copying a section with `from`

**File:** blueprint/reference/0.5.4/15f-combine-frames.md:99
**Found:** 2026-12-14 by /audit re-review (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** a `from` copy plus pasted edits is the hand merge the draft forbids; "leave the source frames" can read as abandon.
**Suggested fix:** say `html` (not `from`) and "keep".
**Resolution:** P3, no re-review. Fixed 2026-12-14: both drafts reworded and re-counted.

## Completion notes

- **What changed:** one report, `blueprint/reference/0.5.4/15f-combine-frames.md`. No code, skill or
  tool description changed.
- **Recommendation:** (c) both, guidance first, as the plan expected. (a) is estimated at 5-7 days
  with `@scope` (plan: 3-5), because root rules, global names, ids and layout escapes need handling.
- **How to check:** read the report. No F5 check: nothing in the panel changed.
- **Decisions:** (b) guidance is short, rebuild one new frame and give no merge rules (Bombic,
  2026-12-14). Bombic still chooses between (a), (b) and (c).
- **Done when:** nothing built (the diff is blueprint files only); all three options with rough
  effort (report sections (a), (b), Effort); Bombic decides what comes next.
- **Review:** spec reviewed by Breaker only (Literalist skipped at Bombic's request). Audit by
  single Opus 5.5 reviewers, three passes; no open P0-P2.
- **Not verified:** no agent has run the guidance wording; the real landing frames were not shared;
  the merge tests used bare pages, not the panel's frame.
