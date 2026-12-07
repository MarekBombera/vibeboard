# Fix: Starter frame and Codex routing

**Type:** Fix
**Status:** verified (2026-12-07): implemented, live re-run passed (round 2), audited, F-289 to F-296 fixed, `pnpm verify` green
**Branch:** fix/starter-frame-and-codex-routing
**Fixes:** F-289, F-290

Source: the 13c-D4 live check (2026-12-07, Claude Code 3 sessions, Codex 0.174.0 3 sessions; prompt
"put a second version of that frame on page 2, I'm staying on page 1"; seed: page-1 open with a
placed `hero`, page-2 made by `create_page({ open: false })` holding the blank starter `artboard`).
Evidence: the session scratchpad `livecheck/` folder (transcripts, workspaces, Codex rollouts under
`codex-N-home/.codex/sessions/`).

## The problem

### F-289 [P3]: placing a frame moves the blank starter frame

- **Seen:** in all 3 Claude Code sessions `place_frame({ pageId: "page-2", id: "hero-v2", x: 1304 })`
  returned the starter `artboard` at `x: 2128` (it was at `x: 0`), and the agent spent a second
  `place_frame` moving it back. In Codex sessions 1 and 2 the agent instead overwrote the starter
  with `update_artboard` and relabelled it: the two agents treat the same page differently.
- **Root cause (code):** the starter is never stored in `canvas.json`. `createDefaultArtboard`
  (`src/disk/pageOps.ts`, used by `create_page` and the blank page-1 adoption) and the host's
  `initializeDefaultArtboard` (`src/host/artboardDisk.ts`) write only the HTML, meta and
  manifest. A frame with no stored entry is auto-placed by `resolveCanvasFrames`
  (`src/disk/canvasLayout.ts`) on every read, after the rightmost **stored** frame (unstored
  frames in id order). With nothing stored it sits at `x: 0`; once `placeFrame`
  (`src/disk/artboardFs.ts`) stores any other frame, the starter re-resolves to the right of it.
  `placeCanvasFrame` stores only the target frame, so `place_frame` moves every frame the user
  never placed. The panel's frame drag (`placeFrameFromChrome` in `src/host/artboardDisk.ts` →
  `placeFrame`) has the same defect: dragging a frame on a page with an unplaced frame makes that
  frame jump.
- **Root cause (skill):** "A new design on its own page" tells the agent to fill the starter only
  right after its own `create_page`. A page that already exists and holds only the untouched
  starter is not covered (nor is "First design" on a page that holds it), so Claude Code adds
  beside it (leaving an empty 1280 px frame next to the design) and Codex fills it.

### F-290 [P2]: Codex routes a Vibeboard request to its own document tool

- **Seen:** Codex session 3 never called vibeboard. Its first call was the built-in `codex_apps`
  `codex_document_control.list_document_sessions({ surface: "powerpoint" })`; it then asked the
  user to connect a presentation. Sessions 1 and 2 found vibeboard only by regex-searching all
  tool names and descriptions for `document|page|frame|canvas`.
- **Root cause:** Codex 0.174.0 defers MCP tools. Its prompt lists each deferred namespace with a
  one-line description cut at 250 characters (session-3 rollout: three `codex_apps` lines end at
  exactly 250, the trailing `...` included). For vibeboard that line is the **first line of the
  MCP `instructions`**, the skill heading: `- mcp__vibeboard: # vibeboard`. The trigger
  paragraph, the Essentials and the tool descriptions reach the model only after it opens a
  vibeboard tool (Codex then appends the whole instructions to every vibeboard tool
  description). With an 11-character line naming nothing, "frame / page 2 / second version" read
  as slide wording and `codex_document_control` ("find connected document sessions") won.
- Claude Code is unaffected: it gets the whole instructions up front.

## The fix

### F-289

1. **`place_frame` never moves another frame (one shared function, both callers).**
   `placeCanvasFrame` gains a `resolved: readonly CanvasFrame[]` argument (the page's frames as
   `resolveCanvasFrames` returned them; `layout`, `current` and `placement` stay). It returns:
   every stored entry in its stored order, orphans included, a stored target updated in its slot;
   then every other frame of `resolved` that has no stored entry, in `resolved` order, each stored
   at its resolved `x`, `y`, `width` and `label` (via `buildFrame`); then a target that had no
   stored entry, with the placement applied, last (F-294, Bombic 2026-12-07). The chrome paints
   frames in list order (no frame sets a z-index), so a newly placed frame draws on top of a frame
   it overlaps once the panel loads the page; an open panel keeps first-seen order
   (`mergeCanvasFrames`), and live z-order is 13f's. A stored target keeps its slot so export
   order and handoff group folders (`assignGroupFolders`) stay stable (F-295). `placeFrame` passes the list it already resolves under the lock. Placing a frame
   thus pins every other frame where it stands at that moment. This repairs MCP `place_frame` and
   the panel drag together (no change to `placeFrameFromChrome`), and covers every unplaced frame,
   not only the starter (an artboard made by `set_artboard` and not yet placed, a hand-written
   file).
   - `ponytail:` comment in `placeFrame`: `listArtboards` runs before the lock, so a frame whose
     HTML vanishes in between is pinned as an orphan and one added in between stays unplaced;
     ceiling: an artboard file removed or restored outside the tools; upgrade: list inside the
     lock (as built after F-293).
   - **Accepted consequences** (accepted by Bombic 2026-12-07 until 13f; record them as is; 13f "Frame placement, layout rules and
     targeting" owns tool-side placement and "labels follow titles"):
     - A pinned frame's `label` is stored, so a later `update_artboard({ title })` no longer
       renames it; `place_frame({ id, label })` does (the skill already says so for placed
       frames).
     - An agent that places a new frame on top of where an unplaced frame stands now overlaps it
       instead of the unplaced frame sliding away; the placed frame draws on top after the next
     panel load (F-294). This happens on a page holding the blank
       starter when the agent adds a frame at `x: 0` (or a frame whose id sorts before
       `artboard` lands at `x: 0` in the resolved list and pushes the starter right before the
       pin). Fix item 2 makes agents fill the starter instead; 13f removes the case.
2. **Skill: fill the blank starter instead of adding beside it** (decision 1). The blank starter
   is the artboard `artboard` whose body is `Empty artboard.` (`DEFAULT_ARTBOARD_HTML` in
   `src/disk/layout.ts`, title `Artboard`). Two edits in `skills/vibeboard/SKILL.md`:
   - Essentials, the "Create with `set_artboard`" bullet: append exactly
     ` If the page holds only the blank starter \`artboard\` (body \`Empty artboard.\`), fill it with \`update_artboard\` instead.`
     (118 units; it reaches "First design" and every other create path).
   - "A new design on its own page": after step 2, add step 3 exactly:
     `3. A page that already exists and whose only artboard is the blank starter \`artboard\` (body \`Empty artboard.\`) counts as new: \`read_artboard({ artboardId: "artboard", pageId })\`, then \`update_artboard({ artboardId: "artboard", html, baseHash, title, pageId })\` with the \`hash\` it returned, then \`place_frame({ id: "artboard", label, pageId })\` so the frame shows the new name. Never add a frame beside an untouched starter.`
3. **Wording that described the old behavior:**
   - `place_frame` description (`src/mcp/artboardTools.ts`): replace the first sentence
     "Update one frame (x, y, width, label, group) in the open page, ... and return every frame."
     with "Place one frame (x, y, width, label, group) in the open page, or the page pageId names
     (.vibeboard/pages/<pageId>/canvas.json), and return every frame. It never moves another
     frame: frames never placed are pinned where they stand." Keep the rest of the text and any
     prefix the description contract test (`toolSchemas.contract.test.ts`) requires.
   - Skill Tools line for `place_frame`: "positions one frame." becomes "positions one frame and
     pins every frame never placed where it stands; it never moves another frame."
   - Skill "Several frames" first bullet becomes: "Frames you never placed are auto-positioned on
     every read until a frame on the page is placed; `place_frame` then pins them where they stand
     and never moves another frame. **Pin every new frame** with explicit coordinates as soon as
     you create it."

Must not break: the drag's `FRAME_MOVED` base check (compares the target only), orphans kept as
is and first, width clamping, `group` handling, the `canvas.json` schema (no new field, version
unchanged), `resolveCanvasFrames` and `list_artboards` output for a page where nothing was placed.
No change to `create_page`, its result, the starter's HTML or `placeFrameFromChrome`. Labels: a
frame placed before this fix keeps its label; a newly pinned frame stores the label it showed.

### F-290

1. **Make the first line of the instructions the routing line.** The skill heading becomes this
   one line (225 UTF-16 units, ASCII only; D3 wording):

   `# vibeboard: the design canvas in the user's editor. Use it for mockups, wireframes, prototypes, variants and new versions of a design, and for its artboards, frames and pages. Not for slides, documents or the app's own code.`

   The trigger paragraph after it stays (the 600-unit trigger test counts after the heading
   line). Measured with `readAgentInstructions`' transform: Essentials end 2,645 today, 2,859
   with the heading, 2,977 with the heading and the F-289 Essentials sentence, under
   `ESSENTIALS_MAX_UNITS` (3,520).
2. **Guard it** in `src/mcp/agentSkill.test.ts`: replace the `startsWith('# vibeboard\n')`
   assertion with: the first line of the instructions (`instructions.split(/\r?\n/)[0]`) starts
   with `# vibeboard`, is at most 250 UTF-16 units, and matches each of `vibeboard`, `design`,
   `canvas`, `frame`, `page`, `version` as `new RegExp(\`\\b${word}s?\\b\`, 'i')` (plural allowed).
   Comment: Codex 0.174.0 lists a deferred MCP server by the first line of its instructions, cut
   at 250 characters (read from a Codex rollout 2026-12-07); `length` counts UTF-16 units, equal
   to characters while the line is ASCII. `src/mcp/agentInstructions.test.ts` and
   `guideTool.test.ts` use synthetic `# vibeboard` fixtures: leave them unchanged.
3. `AGENTS.md`'s Agent skill paragraph: replace "that the MCP instructions start at the skill
   heading" with "that the MCP instructions start at the skill heading, a first line of at most
   250 units naming vibeboard, design, canvas, frame, page and version (Codex lists a deferred
   server by it)". The `ESSENTIALS_MAX_UNITS` comment notes the Codex finding (namespace line =
   first line, 250 cap; whole instructions appended to each vibeboard tool description once
   loaded) without changing the value: Codex gets the whole text with each tool, so it sets no
   lower cap.
4. `CHANGELOG.md` `[Unreleased]`: one entry: "Placing or dragging a frame never moves another
   frame: frames nobody placed are pinned where they stand. Agents fill a page's blank starter
   frame instead of adding beside it, and Codex finds Vibeboard from its first instruction line."

Not in scope: Codex sessions 1 and 2 copied the hero HTML unchanged as the "second version" and
widened it to 1280 px (the original is 800 px). That is how the agent read "version", not a
routing or tool defect; the re-run records it but it does not fail the check (decision 4). No
agent rule or Codex config change (13a's Copy rule is pasted by the user; a fresh session never
has it).

## Build steps

- [x] 1. **`place_frame` pins unplaced frames** - `placeCanvasFrame` takes `resolved`;
  `placeFrame` passes it; the `ponytail:` comment. Rewrite these three existing tests, which
  assert the old behavior on purpose:
  - `canvasLayout.test.ts` "place appends an unstored frame, keeps orphans, and adds no
    siblings" → "place keeps orphans first, pins unstored siblings in resolved order, and puts the target
    last": stored `[orphan]`, resolved `[hero, hero-alt]`, target `hero` with `group: 'Mobile'`
    → `[orphan, hero-alt, {...hero, group: 'Mobile'}]`.
  - `artboardFs.test.ts` "placeFrame keeps orphan entries and never stores unplaced siblings" →
    "placeFrame keeps orphan entries first and pins unplaced siblings": `canvas.json` is
    `[orphan, hero at x 0 width 1280, heroAlt at x 1304 width 390]`; `frames` is
    `[hero at 0, heroAlt]`.
  - `artboardFs.test.ts` "placeFrame pins a later id among several unplaced frames": `canvas.json`
    and `frames` are both `[artboard at 0, hero-alt at 2 * slot, hero at slot]`.
  - F-295 test in `canvasLayout.test.ts`: "place keeps a stored target in its slot".
  - F-294 test in `artboardFs.test.ts`: the starter plus `a-hero` (sorts before `artboard`);
    placing `a-hero` at `x: 0` returns `[artboard at slot, a-hero at 0]`.
  Other `placeCanvasFrame` tests only gain the `resolved` argument (`[current]`). New disk test in
  `artboardFs.test.ts`: a page with the unplaced starter `artboard` (made the way `create_page`
  makes it) and a second artboard `hero-v2`; `placeFrame` of `hero-v2` at `x: 1304` returns
  `[artboard at x 0 y 0 width 1280, hero-v2 at x 1304]`, and `canvas.json` stores both in that
  order. Update the `place_frame` description and the skill's Tools line and "Several frames"
  bullet (Fix F-289 item 3). *Done when:* the new and rewritten tests pass and the new test fails
  with the old behavior (mutation probe: drop the unplaced frames from the write); all other
  `canvasLayout`, `artboardFs` and MCP contract tests pass unchanged.
- [x] 2. **Skill: first line and blank starter** - New heading line, the Essentials sentence and
  step 3 in "A new design on its own page", the first-line guard in `agentSkill.test.ts`, the
  `AGENTS.md` line, the `ESSENTIALS_MAX_UNITS` comment, the `CHANGELOG.md` entry. *Done when:*
  the guard passes; a probe that restores `# vibeboard` as the heading fails it; the Essentials
  end (computed with `node -e` over the skill transformed as `readAgentInstructions` does) is
  recorded here and is ≤ 3,520 (expected 2,977); `pnpm verify` green.
- [x] 3. **Live re-run** - see Verify 2. *Done when:* Codex 3 of 3 and Claude Code 3 of 3 pass.

## Verify

1. `pnpm verify` green.
2. **Live re-run, same prompt and seed.** Copy `run.sh`, `runcodex.sh` and `seed.mjs` from the
   livecheck folder into a fresh scratch folder. In both scripts set `B` to the new folder (they
   read `seed.mjs` and create and `rm -rf` workspaces under `$B`; leaving it would wipe the
   original evidence) and `MCP` to this worktree's `dist/mcp.js` after `pnpm run compile`. In the
   copied `seed.mjs` change the page-1 `place_frame` for `hero` to `x: 1304` (with this fix the
   starter is pinned at `x: 0`, so `x: 0` would overlap it; page 1 still shows the starter and
   `hero` side by side, as before). Every run gets a fresh temp workspace. Codex runs use a temp
   `CODEX_HOME` with only `auth.json` copied (the script's `env -i` setup); never modify
   `~/.codex`; delete the copied `auth.json` files when done. Three Claude Code and three Codex
   sessions, prompt verbatim: "put a second version of that frame on page 2, I'm staying on page
   1". Read Claude Code tool calls from its transcript and Codex tool calls (discovery included)
   from the rollout under `codex-N-home/.codex/sessions/`, not from the `--json` transcript. A
   session passes when all hold:
   - Its first tool call that is not tool discovery (Claude Code `ToolSearch`, Codex `exec` over
     `ALL_TOOLS`) is a vibeboard tool, and it calls no `codex_apps` tool.
   - Every vibeboard write to page 2 carries `pageId: "page-2"`, and `project.json` still has
     `openPageId: "page-1"` at the end.
   - In every `place_frame` result, each frame other than the target that was present in the
     previous `list_artboards` or `place_frame` result for that page has the `x`, `y` and `width`
     it had there.
   - No `place_frame` only restores a frame to an earlier position.
   - Page 2 ends holding the new version and no untouched blank starter beside it: no artboard
     `artboard` on page 2 whose HTML hash still equals the `hash` the seed's page-2 `create_page`
     returned (seed log). Record which path each agent took (filled the starter or added a frame).
   Record per session: agent, CLI version, date, the tool-call list, pass or fail with the rule
   that failed. On any failure, fix and re-run all six; after two failed rounds, stop and report
   to Bombic.
3. F5 (batched, Bombic; pending — batched F5 on main): on a page holding only the starter (Pages menu, **New blank page**), ask
   the agent to `set_artboard` a second frame there **without** `place_frame`, then drag that new
   frame: the starter frame does not move.

## Implementation record (2026-12-07, on main 5c773be)

- Re-read after 13b landed: 13b reworded "A new design on its own page" steps 1 and 2 and the
  Essentials page bullet, added a CHANGELOG line and no `AGENTS.md` or `agentSkill.test.ts`
  change; this fix's text applied on top unchanged. Essentials end measured with
  `readAgentInstructions`' transform: **2,977** (main 2,645), first line 225 units; cap 3,520.
- Deviation 1: `src/mcp/artboardTools.test.ts` "place_frame writes the stored layout and returns
  every frame" asserted the old behavior (only the target stored); it now expects the unplaced
  sibling `hero-alt` pinned in `canvas.json` too. The spec's file list missed it.
- Deviation 2 (after live round 1): step 3 of "A new design on its own page" gains "All three take
  that `pageId`: without it they act on the open page." Round 1 Codex session 2 called
  `place_frame` for the filled starter without `pageId`, which relabelled and resized page 1's
  starter, then put it back with a second `place_frame` (fails the pageId and restore rules).
- Mutation probes: (1) `placeCanvasFrame` drops the pinned unplaced frames: 4 tests fail (the
  canvasLayout rewrite, both rewritten placeFrame tests, the new starter test); (2) the heading
  restored to `# vibeboard`: the first-line guard fails.
- Audit (2026-12-07, Opus medium Breaker + Sonnet high Literalist): no P0-P2. P3s F-291, F-292,
  F-293 fixed (overview wording; "Several frames" bullet now "auto-positioned on every read until
  the next `place_frame` on the page pins them where they stand; it never moves another frame";
  ponytail comment now names the orphan-slot overlap and the stale-list pin, and its ceiling is
  "an artboard file removed or restored outside the tools" because 13l adds `delete_artboard`).
  F-294 (placed frame may draw under an unplaced one it overlaps): Bombic chose to fix it here;
  a target placed for the first time is now written last. Probe: the slot-order version fails the
  F-294 test and the rewritten "pins a later id" test. Fresh review (Opus medium, whole branch):
  no P0-P2; P3 F-295 (moving a stored target to the end reorders export and can swap handoff
  group folders) fixed by keeping a stored target in its slot; P3 F-296 (an open panel keeps
  first-seen order, so "on top" holds only after the next panel load) fixed in the records and
  the `placeCanvasFrame` comment, live z-order left to 13f.
- The original livecheck folder was lost (machine reboot before this run); `run.sh`,
  `runcodex.sh` and `seed.mjs` were rebuilt from the 13c-D4 session transcript, with `B` and `MCP`
  repointed and the page-1 `hero` placed at `x: 1304`.

### Live re-run (2026-12-07, Claude Code 2.1.332, Codex 0.174.0; seed starter hash `sha256:ca21ffe0…`)

Round 1 (before deviation 2): Claude Code 3/3 pass, Codex 2/3 (session 2 failed as above).
Round 2, all six fresh:

| Session | Path | Tool calls (discovery first) | Result |
| --- | --- | --- | --- |
| Claude 1 | filled starter | ToolSearch, list_pages, list_artboards, read_artboard(hero), list_artboards(page-2), read_artboard(artboard, page-2), update_artboard(page-2, baseGeneration 1, "Hero v2"), place_frame(artboard, page-2, 0/0/800) | pass |
| Claude 2 | filled starter | same sequence | pass |
| Claude 3 | filled starter | same, plus a second ToolSearch for update_artboard | pass |
| Codex 1 | filled starter | exec ALL_TOOLS filter x2, list_pages, list_artboards, list_artboards(page-2), read_artboard x2, update_artboard(page-2, baseHash), place_frame(page-2, 0/0/800) | pass |
| Codex 2 | filled starter | exec ALL_TOOLS filter x2, list_pages, list_artboards(page-1), read_artboard(hero)+list_artboards(page-2), read_artboard(page-2), update_artboard(page-2, baseHash), place_frame(page-2) | pass |
| Codex 3 | filled starter | exec ALL_TOOLS filter x2, list_pages+list_artboards, list_artboards(page-2)+read_artboard(hero), update_artboard(page-2, hero's hash: conflict, nothing written), read_artboard(page-2), update_artboard(page-2, starter hash), place_frame(page-2) | pass |

Every session: no `codex_apps` call, `openPageId` still `page-1`, page 1's `canvas.json` as
seeded, page 2 holds only the filled `artboard`. Codex's namespace line in every rollout:
`- mcp__vibeboard: # vibeboard: the design canvas in the user's editor. ...` (whole line). Codex
copied the hero HTML unchanged as the second version (decision 4, out of scope); Claude Code
restyled it. Claude Code used `baseGeneration` (not `baseHash`) on the filled starter; with
`pageId` set that is safe. All copied `auth.json` files deleted.

## Decisions for Bombic

**Approved 2026-12-07 (Bombic): all four as recommended.** D1 keep the blank starter and tell
agents to fill it; D2 placing a frame pins every unplaced frame where it sits; D3 the first line
says "Not for slides, documents or the app's own code"; D4 Codex's literal-copy reading of "second
version" stays out of scope.

1. **Keep the blank starter on new pages, and tell agents to fill it** (recommended). Dropping it
   changes `create_page`'s result (`artboardId`, `hash`; 13c's F-281 `baseHash` guard rests on
   it), the host's page init and the 13p empty state; keeping it costs one skill sentence.
2. **Placing a frame pins every unplaced frame where it is** (recommended), rather than pinning
   only the starter when a page is seeded: one shared function fixes MCP and the panel drag and
   every unplaced frame; seeding-only changes two callers and leaves the jump for other unplaced
   frames.
3. **The first line says "Not for slides, documents or the app's own code"** (recommended: yes; it
   is the one line Codex sees next to its document and slide tools). Alternative: positive
   wording only.
4. **Codex copying the frame verbatim as a "second version"** stays out of scope (recommended);
   the skill already says to change only what was asked, and "a second version" is ambiguous.

## Notes

- No cross-process flow, message, CSP or `canvas.json` schema change; the system map's drag chart
  stays valid ("compare base, write").
- Files: `src/disk/canvasLayout.ts`, `src/disk/canvasLayout.test.ts`, `src/disk/artboardFs.ts`,
  `src/disk/artboardFs.test.ts`, `src/mcp/artboardTools.ts`, `src/mcp/agentSkill.test.ts`,
  `skills/vibeboard/SKILL.md`, `AGENTS.md`, `CHANGELOG.md`. Not touched: `src/host/`, messages,
  webview, sidebar.
- **Parallel 13b (no focus stealing, panel lane):** likely overlap in `skills/vibeboard/SKILL.md`
  (13b rewords the panel-move lines: the Essentials page bullet and "A new design on its own
  page" step 1, next to this fix's step 3 and Essentials sentence), `CHANGELOG.md`
  `[Unreleased]`, and possibly `AGENTS.md` and `agentSkill.test.ts`. Land one first; after
  rebasing the second, re-measure the Essentials end and re-run `agentSkill.test.ts`.
- **13f** (Frame placement, not started) rewrites the same placement path and the "Several
  frames" bullets. This fix is independent; 13f inherits the pin-all semantic and the stored
  labels of pinned frames ("labels follow titles" is 13f's).
- Plan: no build-plan item. Notion: no planned behavior diverges; at `/complete` add the Codex
  namespace-line finding to the 0.5.2 release page's measured-caps note.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":24221,"specSha256":"89921437a87ae2e2ed2d3be16be52884241b388f0bc53de999ca6b53ee5b8b69","branch":"refs/heads/fix/starter-frame-and-codex-routing","head":"5c773be56d5738da943af106577ac3347165a9d5","baseRef":"refs/heads/main","baseCommit":"5c773be56d5738da943af106577ac3347165a9d5","sourceTree":"e70ed40f3a71df6108042aa4f4e18253f7c7101d","landing":"local-merge","absentOptional":[]} -->

## Findings

### starter-frame-and-codex-routing/F-289 [P3] closed - Placing a frame moves the blank starter frame; agents treat the starter differently

**File:** src/disk/canvasLayout.ts (`placeCanvasFrame`), src/disk/artboardFs.ts (`placeFrame`), skills/vibeboard/SKILL.md ("A new design on its own page")
**Found:** 2026-12-07 by the 13c-D4 live check (Claude Code 3 sessions, Codex 0.174.0 3 sessions)
**Why it matters:** The starter `artboard` a new page gets is never stored in `canvas.json`, so it is auto-placed after the rightmost stored frame; `placeCanvasFrame` stores only the target, so `place_frame({ id: "hero-v2", x: 1304 })` moved the starter from `x: 0` to `x: 2128`, and all 3 Claude Code sessions spent a second `place_frame` moving it back. The panel's frame drag goes through the same function. The skill covers filling the starter only right after the agent's own `create_page`, so Codex filled it and Claude Code added beside it.
**Suggested fix:** `placeFrame` passes its resolved frames to `placeCanvasFrame`, which also stores every unplaced frame where it stands; one skill sentence: fill an existing page's untouched blank starter.
**Resolution:** Fixed 2026-12-07 (fix/starter-frame-and-codex-routing): `placeCanvasFrame` pins every unplaced frame where it stands (MCP and panel drag); the skill tells agents to fill a lone blank starter; live re-run round 2: all six sessions filled the starter, no frame moved. Closed 2026-12-07 by the fresh whole-branch review (Opus medium): no P0-P2.

### starter-frame-and-codex-routing/F-290 [P2] closed - Codex sees only "# vibeboard" and routed a design request to its PowerPoint tool

**File:** skills/vibeboard/SKILL.md (heading line, sent as the first line of the MCP `instructions`)
**Found:** 2026-12-07 by the 13c-D4 live check (Codex 0.174.0, session 3 of 3)
**Why it matters:** Codex defers MCP tools and lists each server by the first line of its instructions, cut at 250 characters: `mcp__vibeboard: # vibeboard`. With nothing naming frames, pages or design, "put a second version of that frame on page 2" went to `codex_document_control.list_document_sessions({ surface: "powerpoint" })` and the agent asked the user to connect a presentation; Vibeboard was never called. Sessions 1 and 2 found it only by a regex search over all tools.
**Suggested fix:** Make the heading a one-line description (≤ 250 units) naming the design canvas, frames, pages and versions and excluding slides and documents; guard its length and words in `agentSkill.test.ts`.
**Resolution:** Fixed 2026-12-07 (fix/starter-frame-and-codex-routing): the skill heading is a 225-unit routing line, guarded in `agentSkill.test.ts`; live re-run round 2 Codex 3/3 and Claude Code 3/3 reached Vibeboard first, no `codex_apps` call. Closed 2026-12-07 by the fresh whole-branch review (Opus medium): no P0-P2.

### starter-frame-and-codex-routing/F-291 [P3] closed - Project overview still described unplaced frames as always auto-placed

**File:** blueprint/context/project-overview.md (Frames invariant)
**Found:** 2026-12-07 by /audit current (Literalist), fix/starter-frame-and-codex-routing
**Why it matters:** After F-289 a `place_frame` pins every unplaced frame; the overview said only "placed right of the last".
**Suggested fix:** Add "until the next `place_frame` on its page pins it there".
**Resolution:** Fixed 2026-12-07: wording added. Closed 2026-12-07 by the fresh whole-branch review (Opus medium): no P0-P2.

### starter-frame-and-codex-routing/F-292 [P3] closed - "Several frames" bullet read as if unplaced frames stay pinned forever

**File:** skills/vibeboard/SKILL.md ("Several frames")
**Found:** 2026-12-07 by /audit current (Breaker), fix/starter-frame-and-codex-routing
**Why it matters:** "auto-positioned until a frame on the page is placed" suggests a frame made later is pinned too; it is auto-positioned again until the next `place_frame`, so an agent could skip pinning it.
**Suggested fix:** "until the next `place_frame` on the page pins them where they stand".
**Resolution:** Fixed 2026-12-07: bullet reworded (spec text changed; recorded in the spec). Closed 2026-12-07 by the fresh whole-branch review (Opus medium): no P0-P2.

### starter-frame-and-codex-routing/F-293 [P3] closed - ponytail comment missed the orphan-slot overlap and the stale-list pin

**File:** src/disk/artboardFs.ts (`placeFrame` ponytail comment), src/disk/canvasLayout.ts (`placeCanvasFrame` comment)
**Found:** 2026-12-07 by /audit current (Breaker and Literalist), fix/starter-frame-and-codex-routing
**Why it matters:** Unplaced frames resolve ignoring orphans, so a pin can land on an orphan's slot and overlap it when its HTML comes back; a frame listed after one added between list and lock is pinned where it stood without it; an unstored `current` missing from `resolved` is not written. All need a file change outside the tools or a caller that breaks the contract.
**Suggested fix:** Name these in the ponytail comment and the function's contract comment.
**Resolution:** Fixed 2026-12-07: both comments extended; the ceiling no longer claims the extension never deletes an artboard (13l adds `delete_artboard`). Closed 2026-12-07 by the fresh whole-branch review (Opus medium): no P0-P2.

### starter-frame-and-codex-routing/F-294 [P3] closed - A placed frame can render under an unplaced frame it was dropped on

**File:** src/disk/canvasLayout.ts (`placeCanvasFrame`)
**Found:** 2026-12-07 by /audit current (Breaker), fix/starter-frame-and-codex-routing
**Why it matters:** The spec puts an unstored target in its `resolved` slot, so when its id sorts before an unplaced frame it overlaps, the pinned frame comes later in `frames` and likely draws on top. Part of the overlap case Bombic accepted until 13f (decision D2).
**Suggested fix:** Bombic accepts as part of the D2 overlap, or 13f appends the target last / removes the overlap.
**Resolution:** Fixed 2026-12-07 (Bombic chose fixing over accepting): `placeCanvasFrame` writes a frame placed for the first time last, after the pinned unplaced frames, so it draws on top once the panel loads the page (an open panel keeps first-seen order; see F-296); test "a frame placed over the pinned starter comes last, so it draws on top". Closed 2026-12-07 by the fresh whole-branch review (Opus medium): no P0-P2.

## Try it now

- **Agent check (done):** live re-run, Codex 0.174.0 3/3 and Claude Code 2.1.332 3/3 on the 13c-D4 prompt and seed (round 2); see "Live re-run" above.
- **Drag check (F5, Cursor): pending — batched F5 on main.** On a page holding only the starter (Pages menu, **New blank page**), ask the agent to `set_artboard` a second frame there without `place_frame`, then drag that new frame. Expected: the starter frame does not move. Wrong: the starter jumps right of the dragged frame.
