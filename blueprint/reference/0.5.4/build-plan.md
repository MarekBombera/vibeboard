# 0.5.4 Quality of life fixes - build plan

Draft 2026-12-13 against `main` at `33c54ec`: 0.5.3, with only docs commits after `fd4ffd6`, so the code is as at `fd4ffd6`. Revised the same day after a dual review (Breaker Opus 5.5, Literalist Sonnet 5.5; reports and repo checks in `plan-review.md` beside this file).

Source of truth: the Notion release page https://app.notion.com/p/435500344e08816ebd38df330ca52420 (QoL items 1, 4, 5, 6, 7, 8, plus 15g, agent feedback on frame size and edit cost, added 2026-12-13). Background: the QoL list https://app.notion.com/p/431500344e0881d68d1dc5a1a69a872a and 0.5.2 item 13n https://app.notion.com/p/42d500344e0881879742ed643095002a.

Ids 15a-15g follow the Notion page; 15g's sub-ids 15g1-15g4 follow its four proposals. Each item's **Done when** is quoted from Notion word for word and is its acceptance check. Decisions are listed at the end with a default: Bombic's calls block `/feature` of their item, while Tech's calls (Notion: "Tech picks") are recorded with reasons, and Bombic can overrule them.

This replaces the 2026-12-12 draft of this file, which numbered the items differently (its 15a is this plan's 15b), had no panning item, and added a drag preview the Notion page does not ask for.

## Release rules

From Notion: say "frame" in the UI, never "artboard". One commit per item, tests included (Vitest, plus Playwright where there is UI). No publish.

- **Bump.** Bump to 0.5.4 only when every item kept in scope is done. An item moved out of scope (deferred by D8, or cut under the cut order) needs Bombic's yes, goes back on the Notion QoL list, and is marked deferred in `blueprint/build-plan.md`. It does not block the bump.
- **Per-item report** (Notion), given at `/complete`: what changed, the commit, the F5 check and its result (passed, failed, or untested with the reason), the decisions made, and each Done-when clause with its evidence.
- **Agent skill.** The skill's Essentials must end within `ESSENTIALS_MAX_UNITS` (3,520 units; `src/mcp/agentSkill.test.ts`), and they are close to that today. Only 15b may add Essentials lines; it measures the headroom at its `/feature` and trims to fit. 15g1 and 15g3 document their tools only in the reference sections below the Essentials. Skill edits land one item at a time.
- **Generated overview.** `blueprint/context/project-overview.md` is generated from `project-plan.md` (`blueprint:source-hash`). An item that changes an overview fact edits `project-plan.md` and re-runs `/overview`. It never edits the overview by hand.
- **Contracts.** A new or changed message, tool or disk write path updates `blueprint/context/system-map.md` and gets an architecture review (`docs/architecture/README.md`) in the same item.
- **Probes.** Mutation probes count toward AGENTS.md's 1-3 per item.

## Order and cut order

1. **15b** first. Agents cannot use the tools without it, and 15c's MCP resize check needs a working connection. Most of it is built on its branch already.
2. **15e** next: a bug, small, in the frame runtime. It changes the `screenPoint` that 13n2's drag threshold uses, so 15e re-checks drag itself.
3. **15c**, then **15d**: small chrome changes. 15c and 15e both touch `Stage.svelte` / `stageGestures.svelte.ts`, so they are built one after the other in one tree.
4. **15a** last of the chrome builds: the tooltip plus 13n2's six F5 checks.
5. **15g1**, then **15g3**, after 15b: MCP, disk and skill changes, so they need a working connection.
6. **15f** any time, in parallel: a report, no code.

Cut order if it runs long: 15f (a report, nothing shipped depends on it), then 15a, 15g3, 15d, 15g1. Never cut 15b, 15c or 15e: two are bugs and 15c is the smallest item. 15g2 and 15g4 are recommended for later (D8) and are only in the order if Bombic keeps them.

Parallel lanes: 15b already has its own worktree, and 15f needs none. The chrome items (15a, 15c, 15d, 15e) run serially in one tree (one browser-running agent per tree, AGENTS.md). Once 15b has landed, 15g1 and 15g3 can run in a second tree beside the chrome lane.

Items whose cause is a lead (15d, 15e) carry the reproduction as their first `/implement` step, with a gate. The step records its numbers in the spec, then picks the fix by the rule the spec states. If the cause turns out different, the step stops and reports for a spec revision. Nobody has to run Cursor before `/feature`.

## 15a. Reorder tooltips, and drag and drop (QoL 1)

**Done when:** each reorder button shows a tooltip with what it does and its shortcut after a short delay (about 500 ms, no flicker when the pointer just passes over) and hides right away when the pointer leaves; 13n2 is merged and its F5 checks pass; dragging shows a drop line and saves the new order; drag still refuses where visual order differs from file order.

**Repo facts.**

- 13n2 is already on `main` (`7de70c5` is an ancestor of `fd4ffd6`); Notion's "not merged" is stale (D7). Drag, the drop line and the CSS-order refusal ship today. What is open is 13n2's six F5 checks (`blueprint/history/features/13n2-drag-to-reorder.md`, "Try it now").
- The buttons are `IconButton`s in `Inspector.svelte` (Move earlier / Move later, beside Undo, Redo and Delete). Their native `title` comes from `shortcutTitle(...)`, and the buttons are `aria-disabled` when there is nothing to move. `ariaKeyshortcuts(...)` already exists in `shortcuts.ts`; `Toolbar.svelte` pairs the two.
- A native title cannot be timed, shows after the OS delay (about a second or more in Electron) or not at all, and cannot be styled.

**Approach.**

- `ui/IconButton.svelte` gets an opt-in boolean prop `delayedTooltip`; there is no second tooltip component. When it is set, the button drops its native `title`, so only one tooltip ever shows. The text is the `title` the caller passes: Inspector passes `shortcutTitle(...)` (for example "Move earlier (⌥↑)" on macOS, "Move earlier (Alt+↑)" elsewhere) and `aria-keyshortcuts` from `ariaKeyshortcuts(...)`, the way `Toolbar.svelte` does. `aria-label` is unchanged.
- It shows after 500 ms of continuous hover, or after 500 ms of keyboard focus (`:focus-visible`, D2). Leaving before then cancels the timer.
- It hides at once on pointer leave, pointerdown, blur, Escape and unmount. After a pointerdown it stays hidden until the pointer leaves and comes back.
- Moving from one button to the next starts a fresh 500 ms timer, with no instant hand-off.
- An `aria-disabled` button still shows its tooltip, since the tooltip says what the button does.
- Escape: the existing key dispatcher (`PageKeys` and the Escape ladder, rule 08) hides a visible tooltip without consuming Escape, so the deselect that follows still runs. `IconButton` compares no `event.key` itself.
- Placement: below the button, in the top layer (`popover="manual"`), placed with Svelte `style:` directives from the button's rect. That way the inspector's overflow cannot clip it. No inline `style` attributes (webview CSP). Colours and type come from `--cd-*` tokens.
- Turned on for Move earlier and Move later only (D1).
- Run the six 13n2 F5 checks. A check that fails is fixed in this item. If the fix is larger than the tooltip work, stop and ask Bombic; 15a stays open until the checks pass or Bombic moves the failing part out of scope (release rules).

**Files.** `src/webview/ui/IconButton.svelte`, `src/webview/Inspector.svelte`, and the Escape ladder's owner (`PageKeys` / `shortcuts.ts`).

**Tests.** Playwright (inspector spec) with `page.clock`:

- Hover for 499 ms: no tooltip. At 500 ms: visible, with the right text.
- A quick pass never shows it.
- It is not visible after the leave event, and not after pointerdown.
- Keyboard focus shows it after 500 ms. Escape hides it, and with an element picked, the same Escape still deselects.
- No `title` attribute is left on the two buttons, and `aria-keyshortcuts` is present.
- The 13n1 and 13n2 specs stay green.

No Vitest: there is no new pure logic. Run `pnpm gallery` once for both themes and WCAG contrast, since the chrome's look changes.

**F5.** Hover each reorder button: the tooltip appears after about half a second, with the shortcut, and is gone the moment the pointer leaves. Sweep quickly across the inspector header: nothing flickers. Tab to a button: the tooltip shows, and Escape hides it. Then run the six 13n2 checks.

**Risks.** The 13n2 checks may fail in real Cursor and grow the item; that is why 15a runs after 15e and has the stop-and-ask rule.

## 15b. MCP returns NO_WORKSPACE, so agents cannot use the frame tools (QoL 4)

**Done when:** the root cause is found, including why passing rootPath doesn't help; a freshly connected agent (Cursor Agent plus at least one CLI agent) can list and edit frames right away with no restart; when there truly is no workspace, the error tells the agent exactly what to do and agents don't fall back to hand-editing `.vibeboard/`; a test covers the case that failed.

**Root cause** (reproduced 2026-12-12 on `feature/restore-workspace-discovery`; evidence in that branch's spec, "Reproduction evidence"):

- Cursor declares the MCP roots capability. It answers `roots/list` with the project as a plain absolute path, not a `file://` URI.
- The SDK's result validator rejects the whole answer, and `fetchClientRoots` (`src/mcp/resolveWorkspaceRoot.ts`) turns that into `NO_WORKSPACE`.
- A client that declares roots is treated as the only authority, so there is no env or working-folder fallback. Every tool call fails the same way, so restarting does not help either.
- **Why `rootPath` doesn't help:** `resolveWorkspaceRoot` only picks `rootPath` out of the allowed roots, and after the rejection there are none. Page selection (`pageId`) comes even later.
- Marek confirmed that both Grok 4.6 and 4.7 ran inside Cursor Agent. Grok Build in a terminal (no roots capability, cwd fallback) works on the 0.5.3 build.

**Approach.** Finish the branch; do not start over.

- Steps 1-4 and 6 of its spec are checked: native absolute paths are accepted, but only from the same authoritative roots answer, with the shapes and normalisation the branch spec's Data / contracts section defines (absolute only). Discovery is bound to the connection, superseded lookups are rejected, and F-539 to F-543 are fixed.
- **Open: step 5, an actionable refusal.** Each workspace refusal ends with the same two sentences. The texts below are the plan's wording; that spec's review may tune it, but each part must stay:
  - Roots from the client are empty, rejected or timed out: "No project folder came from your editor. Ask the user to open the project folder in the editor window you are connected to, then call list_artboards again."
  - Client without roots, no env set, working folder not eligible: "No project folder is set. Start your agent in the project folder, or set VIBEBOARD_WORKSPACE_ROOT (one absolute path) or VIBEBOARD_WORKSPACE_ROOTS (a JSON array of absolute paths) in the vibeboard server env, then call list_artboards again."
  - Malformed env: the branch's existing messages, naming the variable and the fix.
  - Common ending: "If it fails again, stop and tell the user. Never create or edit artboard HTML, comments or layout files under .vibeboard/ yourself."
  - The ending names those three file kinds rather than all of `.vibeboard/`, because copying image files into `.vibeboard/assets/` stays allowed (skill, images line).
- Step 5 also updates the skill and README. It corrects the "or `.vibeboard/**` files if MCP is denied" passage at its source in `project-plan.md`, then runs `/overview`.
- **Open: the Cursor Agent live check**: an authenticated edit with preview, and windows opened in reverse order.
- Then the critical dual audit and `/complete`.
- Before `/complete`, renumber that spec from "15a" to "15b". Its link to this file's old `#15a--restore-workspace-discovery` anchor becomes `#15b-mcp-returns-no_workspace-so-agents-cannot-use-the-frame-tools-qol-4`, in this file.

**Files** (already changed on the branch): `src/mcp/resolveWorkspaceRoot.ts`, `mcpToolResult.ts`, `registerVibeboardMcp.ts` and their tests, `src/disk/errors.ts` messages, `src/mcp/agentSkill.test.ts`, `skills/vibeboard/SKILL.md`, `README.md`, `project-plan.md`, `blueprint/context/system-map.md` and the architecture review.

**Tests.**

- `src/mcp/resolveWorkspaceRoot.test.ts` covers the failing case through the real SDK client and server over the in-memory transport (rule 09): a client whose roots answer holds a plain absolute path. This must go through the SDK's own validator, not a stubbed `listRoots`. It runs through both `list_artboards` and `edit_artboard` on a fresh connection, and it fails on 0.5.3.
- It also covers recovery on the same connection, two-window isolation in both orders, and refusal with no writes.
- `agentSkill.test.ts` pins each refusal's recovery sentence, the common ending, and the `assets/` carve-out.
- No Playwright: there is no UI.

**F5.**

- From a fresh Cursor Agent and one CLI agent (Grok preferred), list the landing page and edit one FAQ sentence each, with no restart. The preview and the file change only there. Repeat with a second window open.
- Which server copy ran (F-135): the server's stderr line "vibeboard MCP: workspace roots from ..." and its `serverInfo.version`, compared with the bundle under test.
- Separately, a CLI started with no project folder gets the second refusal and does not touch `.vibeboard/`.

**Risks.**

- Trust boundary: accepting paths that are not URIs must stay limited to the client's own roots answer, never a tool argument.
- The branch also tightens env validation. A malformed `VIBEBOARD_WORKSPACE_ROOTS` is now rejected whole, and Cursor's registration sets it to `[]`. Someone with a hand-set env that worked loosely before can now get a refusal; the README says so.
- The refusal lines compete for the Essentials budget (release rules).

## 15c. Resize frames only in Edit mode (QoL 5)

**Done when:** outside edit mode, dragging can't resize a frame (Tech picks hidden or disabled handles); in edit mode it works as before; agent resizes through MCP still work.

**Repo facts.**

- `Stage.svelte` renders one `.resize-handle` per frame at its right edge in every mode. It is wired to `stageGestures.startFrameGesture` with kind `resize`.
- The `frame-width` key row (Alt+←/→ on a focused frame stop) resizes in every mode too (`handleLabelKeydown`).
- In `stageGestures.svelte.ts`, Escape reverts a pointer gesture and a release commits it. `releaseOnRemove` drops the capture when the handle unmounts.
- Agent widths go through the host (`set_artboard` / `place_frame` / `update_artboard` width), not the chrome.

**Approach.**

- Render the handles only when `mode === 'edit'` (hidden, D3). In Interact and Comment there is no ew-resize cursor and no hit zone over the frame's edge, so a click there reaches the design.
- The `frame-width` key matches only in Edit (D4). Outside Edit, Alt+←/→ on a frame stop is not consumed, like any unbound key, so the editor's own binding (for example Alt+← "Go back") still works. The shortcut sheet marks it Edit only.
- A mode change during a resize reverts it to the start width, the same as Escape. Nothing is written to `canvas.json`, and no capture or cursor is left behind.
- Frame moves by the title chip stay in every mode; Notion asks only about resizing.
- Copy: grep the 13p walkthrough and the first-run text for resizing and correct any mention. The overview's "resized by the right handle" becomes "in Edit", through `project-plan.md` and `/overview`. No new Edit-mode hint text.

**Files.** `src/webview/Stage.svelte`, `src/webview/stageGestures.svelte.ts` (mode-change revert, key path), `src/webview/shortcuts.ts` and `ShortcutSheet.svelte` (row mode), plus walkthrough or first-run copy only if it mentions resizing, and `project-plan.md`.

**Tests.** Vitest: the `frame-width` row matches only in Edit (`shortcuts.test.ts`). Playwright (`stage.spec.ts`):

- An edge drag and Alt+→ change nothing in Interact or Comment, and change the width in Edit.
- Pressing `V` mid-resize reverts to the start width and writes nothing.
- A host width change, as MCP sends it, still applies in Interact.
- An Edit resize persists after reload.

**F5.** Try the same frame edge and Alt+←/→ in Interact, Comment and Edit: only Edit resizes. Back in Interact, have the agent change the frame's width: the frame follows.

**Risks.** Users used to resizing in Interact lose it, which is intended.

## 15d. Copy text out of a frame (QoL 6)

**Done when:** Marek can select text in a frame, copy it with Cmd/Ctrl+C and paste it elsewhere; click-to-select elements in edit mode still works. Tech picks which modes allow text selection and explains it.

**Repo facts.**

- In Interact the design gets the pointer, so native text selection should already work. In Edit and Comment, capture listeners stop presses (`frame/commentPicking.ts`) so that a click picks an element.
- Frames are `sandbox="allow-scripts"` (opaque origin, `Frame.svelte`), nested inside the editor's webview frame.
- The frame forwards only listed keys (`frame/forwardKeys.ts`), and Cmd/Ctrl+C is not one of them. The frame runtime is also embedded in handoff canvas HTML (`handoffCanvasHtml.ts`).

**Lead (not proven).** The selection works, but Cmd/Ctrl+C runs the editor's copy command against the webview's own document (the chrome), not the nested frame that holds the selection, so nothing reaches the clipboard.

**Approach.**

1. **Gate (first `/implement` step).** In F5, find out whether a selection appears in Interact, and which document gets the copy key. Record the answer in the spec.
   - Lead holds: go to step 2.
   - Selection never appears: find what blocks it (CSS or a listener in the chrome) and remove that at its owner, then do step 2 if copy still fails.
   - Anything else: stop and report.
2. **Fix.** The frame runtime handles a trusted Cmd/Ctrl+C keydown, whenever the frame holds a non-empty selection, by running copy in the frame itself, inside the user's key press. "Any mode" covers Edit's in-place text editing too. Design scripts cannot trigger it: trusted events only. No async Clipboard API, no new `allow` on the iframe, no change to saved HTML.
3. Record whether right-click Copy works in Cursor; it is a bonus, not required.

Modes (D5, Tech's call): **text selection in Interact.** In Edit, selection exists only inside in-place text editing; a click picks and a drag reorders. Comment keeps click to target. This matches how a browser behaves and needs no new mode.

**Files.** `src/webview/frame/runtime.ts` (key handling), `frame/forwardKeys.ts` only if the chrome must hear the key, and `Frame.svelte` only if the gate proves a sandbox flag necessary (avoid).

**Tests.**

- **Fails before the fix:** Vitest (`runtime.test.ts`) on the copy decision: copy runs for a trusted mod+C with a non-empty selection, and never for an untrusted event or an empty selection. A Playwright spy confirms the frame's copy call runs on Cmd/Ctrl+C. Both fail on 0.5.3, where no handler exists.
- Playwright: drag-select part of a paragraph in Interact, press Cmd/Ctrl+C, paste into a field in the test host, and assert the exact substring.
- Playwright: in Edit, a click still picks and a drag still reorders.
- The handoff embedded-runtime size test stays green.

**F5.** Select a sentence in a frame in Interact, press Cmd/Ctrl+C, paste it into an editor tab: the exact text. Links in the frame still work on click. In Edit, clicks still select elements, text still edits in place, and Cmd/Ctrl+C copies selected text while editing it.

**Risks.**

- Playwright may not reproduce Cursor's copy routing, so F5 is the real check.
- A design that cancels keydown blocks the copy.
- `execCommand('copy')` is deprecated but still supported in Chromium.
- Accepted risk: a design's own `copy` listener can rewrite what the user copies, as on any web page.

## 15e. Middle-mouse panning slides and accelerates when it starts inside a frame (QoL 8)

**Done when:** middle-mouse panning that starts inside a frame tracks the mouse 1:1 with no drift or acceleration, also when the pointer crosses onto or off frames mid-pan, and stops on release; a test covers it.

**Repo facts.**

- Starting outside a frame, the chrome pans from its own pointer events (`stageGestures.svelte.ts`).
- Starting inside, the frame owns the middle button (`frame/middlePan.ts`). Each move posts `cd:pan` with a delta between two `screenPoint`s (`frame/stageZoom.ts`): `screenX - clientX + clientX * zoom`. The chrome applies it (`canvasState.handleFramePan`).
- `cd:zoom` is sent on the frame's `cd:ready` and on stage zoom changes.
- The formula was measured in Playwright Chromium at editor zoom 100% (13n2 Step 7). 13j left "pan rate with Cursor's zoom level at +1 and -1" as an untested F5 check, and `middlePan.ts` carries a `ponytail:` naming the same ceiling.
- 13n2's drag threshold uses the same `screenPoint`.

**Likely cause (lead).** The frame's pointer point is meant to stay fixed when the stage pans under a still mouse. If Cursor's window zoom is not 100%, or its out-of-process frame reports `screenX` differently from Playwright's, the point moves when the iframe moves. Each `cd:pan` moves the iframe, which produces another delta on the next move, so the error feeds back: the canvas slides, and speeds up as the stage zoom moves away from 1. Starting outside a frame never uses this math, which fits the report.

**Approach.**

1. **Gate (first `/implement` step).** Reproduce in F5 at `window.zoomLevel` 0, +1 and −1, and at stage zoom 25%, 100% and 200%. Temporary logging inside the frame records `screenX`, `clientX`, `devicePixelRatio` and the posted delta, and is removed before commit. Record the numbers in the spec.
   - Error grows with editor zoom: the lead holds, go to step 2.
   - No error at any zoom: stop and report.
   - Another pattern: stop and report.
2. **Fix the shared `screenPoint` once**, so 13n2's drag threshold gets the same fix. Rule for picking:
   - If `movementX/Y` in the frame equals the pointer's movement in the chrome at every zoom in step 1, use deltas from `movementX/Y`, scaled to chrome px by the measured ratio.
   - Otherwise keep the screen point and apply the ratio.
   - The ratio is screen px per chrome CSS px. The chrome measures it from its own pointer events (the change in `screenX` over the change in `clientX`), or from `window.outerWidth / window.innerWidth` if that matches in step 1.
   - The chrome sends the ratio with `cd:zoom`, and sends `cd:zoom` again when the ratio changes: on a `matchMedia` resolution change and on window resize, so a Cmd+= mid-session cannot leave it stale.
   - Remove the `ponytail:` once the ceiling is gone.
3. **Crossing frame edges.** Confirm that a pan which leaves the frame mid-drag keeps its pointer capture, and that the chrome never pans the same move twice (the chrome's middle path plus `cd:pan`). Releases misrouted to the chrome keep working (F-429, F-436).
4. **Drag re-check, inside 15e** so that it survives a cut of 15a: 13n2's threshold, drop line and saved order at stage zoom 25% and 100%.

**Files.** `src/webview/frame/stageZoom.ts`, `frame/middlePan.ts`, `frame/frameMessages.ts` and `frameMessageSchema.ts` (the ratio on `cd:zoom`), `src/webview/canvasState.svelte.ts` (measure and send), `frame/dragMove.ts` (only to confirm it shares the fix), `blueprint/context/system-map.md` (message contract) and the architecture review.

**Tests.**

- **Fails before the fix:** Vitest on the pure point math. After a pan under a still pointer, the next delta is 0 for editor ratios 0.8, 1 and 1.25 at stage zoom 0.25, 1 and 2, and a moving pointer yields exactly its own movement. Valid as the regression test once the gate confirms the cause.
- Playwright (`stage.spec.ts`, extending the 13j test): a middle drag that starts inside a frame, at stage zoom 0.25 and 2, crossing off the frame and back mid-drag. The frame moves by the mouse delta within 1 px, and nothing moves after release.
- Playwright, if it can be emulated (CSS `zoom` on the chrome root, or CDP): the same drag at a non-1 editor ratio, which also fails before the fix. If it cannot be emulated, the Vitest model and F5 carry that case, and the report says so.
- The existing 13n2 drag specs stay green, and the handoff embedded-runtime size test stays green.

**F5.** At Cursor zoom 0, +1 and −1 and stage zoom 25% and 200%, press the middle button inside a frame and drag in a slow circle, onto and off frames: the canvas stays under the pointer 1:1 and stops dead on release. Change Cursor's zoom mid-session and pan again. Then the step 4 drag re-check.

**Risks.** Chromium has reported `movementX` in physical px on some Windows setups. If the `movementX` branch is picked, Windows is an F5 check or a recorded gap.

## 15f. Investigate only: combining section frames into one full-page frame (QoL 7)

**Done when:** nothing is built; a short recommendation is reported: (a) a native "combine frames into a page" feature with safe CSS scoping, (b) guidance and tool descriptions that stop agents from writing their own merge scripts, or (c) both, with rough effort for each. Marek decides what comes next.

**Repo facts.** Each frame is a full HTML document in its own sandboxed iframe, so section frames freely reuse short class names. Nothing in the skill or the tool descriptions mentions combining frames or one full-page frame. There is no CSS parser among the dependencies (only `parse5` for HTML).

**Evidence.** The reported landing page lives in Marek's workspace, not the repo (`.vibeboard/` is gitignored). The report uses two sources:

- The agent's quote on the Notion page, which names the colliding classes and the self-descendant selector.
- A small synthetic pair of section frames built to show those collisions.

If Marek shares a copy of the real section frames, the report checks against them too.

**Approach.** Write `blueprint/reference/0.5.4/15f-combine-frames.md` (about one page) and report it to Marek. It covers:

- What breaks in a naive merge: class collisions (`.close`, `.stage`, `.agents`), selectors that target the section root, `html` / `body` / `:root` rules, duplicate ids and anchors, `@keyframes` and custom property clashes, scripts, asset URLs, and differing widths.
- For (a): scoping by wrapping each section in a unique wrapper with its CSS inside `@scope`, which Cursor's Chromium supports and which needs no selector rewriting or parser, against rewriting selectors with a new CSS parser dependency. Check `@scope` support in exported HTML (Pristine export, browsers the user ships to) and what Edit mode and handoff do with the combined frame.
- For (b): the skill and `set_artboard` description lines that send agents to write one new frame through the tools, never a merge script, and their cost against the skill budget.

No code, no skill or description change, and no merge script in this item.

**Preliminary recommendation** (to confirm in the report): (c), guidance first. (b) is about half a day of work, in whatever release Marek picks. (a) is a planned item of its own, scoped to static sections: about 3-5 days with `@scope`, 5-10 days with selector rewriting. Scripted sections are estimated separately.

## 15g. Frame size and agent edit cost (agent feedback, 13 Dec 2026)

**Done when:** each proposal's acceptance check above is met for the proposals Marek keeps in scope. The plan says which proposals it recommends for 0.5.4 and which should move later, with reasons.

**Evidence (Notion, from the Landing — Final page).**

- The desktop frame is 377,031 UTF-16 units and the mobile frame 294,247.
- One embedded WebP is 113,571 units in each. CSS is 126,947 and 78,195.
- 305 CSS rules are identical in both frames, and the desktop frame repeats 120 rules within itself.
- A full `read_artboard` of the desktop frame takes 17 slices.
- The two handoff agents cost about $26 together, mostly spent locating code and making exact-match edits.

**Repo facts.**

- The skill already says `data:` images "work but cost tokens", but nothing checks it. No MCP tool writes `.vibeboard/assets/`; agents copy files there with their own tools.
- `src/disk/assets.ts` serves assets with `MAX_ASSET_MB` (64), a type list (`ASSET_MIME_TYPES`) and symlink checks. A frame loads at most `MAX_FRAME_ASSETS` (256).
- `stampArtboardHtml.ts` resolves static `assets/` references in `img`/`video`/`source` `src`, `video` `poster`, `img`/`picture > source` `srcset`, and `url(...)` inside `<style>`, never in a `style=""` attribute. Its `srcset` splitter breaks on a URL that holds a comma (a `ponytail:`), and every `data:` URL holds one.
- Export does not copy assets. `IMPLEMENT.md` tells the implementer that `assets/...` resolves against `.vibeboard/assets/` and to copy them by hand (`src/disk/handoff.ts`). An extracted frame therefore exports like any frame that uses assets today.
- `read_artboard` slices at `MAX_READ_UNITS` (22,528). `list_artboards` already reports each frame's size and hash.
- `selectMatches` (`src/disk/selectorMatch.ts`) supports the grammar `@medv/finder` and the nth-of-type fallback emit (tag, `#id`, `.class`, `[attr=value]`, `:nth-child` / `:nth-of-type`, descendant and child combinators). Source ranges come from `src/disk/sourceTags.ts`.
- 14d's `get_comment` source (`commentViews.ts`) returns an element's outer HTML only for a leaf with no element children, capped at `MAX_COMMENT_SOURCE_CHARS`.
- 14f "Shared page layer" was cut at its gate on 2026-12-10, for the reasons quoted under 15g2.

### Recommendation per proposal

| Proposal | Recommend | Rough effort |
| --- | --- | --- |
| 15g1 Embedded images: warning plus extraction | 0.5.4 | 2-3 days |
| 15g2 Page-level stylesheet | Later (0.6) | 5-8 days |
| 15g3 Section reads by selector | 0.5.4 | 1-2 days |
| 15g4 Frame weight report | Later | about 1 day |

### 15g1. Embedded images: a warning on write, and extraction to assets

The biggest single saving (about 30% of desktop and 39% of mobile), and it needs no new concept: assets already exist.

**Warning.**

- MCP writes only (`set_artboard`, including `from` with edits, `update_artboard`, `edit_artboard`). The panel's Edit saves never warn: they have nowhere to show one.
- It warns about images **added by this write**: a `data:image/...;base64` value in the new HTML whose exact value is not in the base HTML. An edit that leaves an existing image alone gets no warning.
- The threshold is `EMBEDDED_IMAGE_WARN_BYTES = 8192` decoded bytes, in `src/disk/layout.ts` (D9). It is estimated from the base64 length (length × 3 / 4), so no write has to decode.
- Result field: `embeddedImages: { count, images: [{ mime, bytes }] }`, listing at most 5 images. Its `next` names `extract_images`.
- The write still succeeds; it is a warning, not a refusal.

**Extraction tool.** `extract_images({ artboardId, pageId? })` (D10):

- **Positions:** exactly the stamper's static positions, from one shared list that both `stampArtboardHtml.ts` and the extractor import (rule 05: one owner; the list moves to a module both can import). Attribute values are found through parse5 `sourceCodeLocation`, and `url(...)` only inside `<style>` text. Only those ranges are spliced, so every other byte of the document stays the same.
- **Skipped and listed:** `data:` values in `srcset` (the comma problem above), in a `style=""` attribute, in script or in comments, and non-base64 `data:` URLs (for example `;utf8,` SVG).
- **Per image:**
  - Check the size from the base64 length before decoding; over `MAX_ASSET_MB` is skipped.
  - Decode strictly: re-encode and compare, and skip on mismatch.
  - Take the extension only from a fixed MIME-to-extension table of `ASSET_MIME_TYPES`; an unlisted type is skipped. Check the magic bytes against the declared type, and skip on mismatch.
  - Every skip is listed with its reason; the other images still extract.
- **Naming:** `assets/<first 16 hex of the SHA-256>.<ext>`, relative, the form the stamper resolves. The same image in two frames becomes one file.
- **Writing:**
  - Asset files are written first, outside the lock: a temporary file in `assets/`, then a rename. An existing file with that name is reused only if its bytes hash to the same name; otherwise that image is skipped as a conflict.
  - Path and symlink checks reuse `assets.ts`.
  - Then one compare-and-write of the HTML under the lock (`editArtboard`'s template, base hash).
  - On a conflict the HTML is untouched, and a left-over asset file is harmless (content-named).
- **Asset cap:** refuse the whole call, writing nothing, if the frame's distinct assets would go over `MAX_FRAME_ASSETS`.
- **Nothing to extract:** `changed: false`, no write.
- **Errors:** existing codes only (artboard not found, conflict, `WORKSPACE_BUSY`, `INVALID_ARGS`). Skips are listed in the result, not raised.
- **Docs:** the skill's images line and tools section name the tool, outside the Essentials. The tool count goes from 15 to 16 in `project-plan.md` (then `/overview`) and the README. The new disk write path goes into the system map, with an architecture review.

**Files.** `src/disk/assets.ts` (write side, next to the read side), a new pure `src/disk/embeddedImages.ts` (find, decode, check, rewrite), the shared position list (with `src/webview/stampArtboardHtml.ts`), `src/disk/layout.ts`, `src/disk/artboardEditFs.ts` (the write path), `src/mcp/artboardTools.ts`, `src/mcp/toolNames.ts`, `skills/vibeboard/SKILL.md`, `src/mcp/agentSkill.test.ts`, `README.md`, `project-plan.md`, `blueprint/context/system-map.md`.

**Tests.** Vitest, with HTML built in the test (no fixture files):

- **Warning:** 8,191 bytes gets none and 8,193 gets one. An image already in the base gets none. Results list at most 5.
- **Extraction:** every stamper position is rewritten. `srcset`, `style=""`, script, comment and `;utf8,` values are left and listed. Bad base64, a magic-byte mismatch, an unlisted type and an oversize image are each skipped and listed, while the others extract. The same image in two frames gives one file. An existing file with the same name but different bytes is a skipped conflict. Going over `MAX_FRAME_ASSETS` refuses and writes nothing. A hash conflict leaves the HTML untouched. Every byte outside the rewritten ranges is unchanged.
- **Renders the same:** the extracted HTML run through `stampArtboardHtml` resolves every rewritten reference (`stampArtboardHtml.test.ts`).
- **Size:** a synthetic frame holding a 113 K-unit image shrinks by about that much.

**F5.** On a copy of Landing — Final, ask the agent to extract the images from both frames:

- Each frame drops by about 114 K units (`list_artboards` size).
- The footer preview renders the same.
- `.vibeboard/assets/` holds one new file.
- An export's `IMPLEMENT.md` asset step finds it.

**Risks.**

- A new tool grows the tool surface 14e slimmed. Its description stays short and is listed after the existing tools, so the prompt cache holds.
- Writing into `assets/` is a new disk write path. It must keep the hardening from `fix/assets-symlink-escape` (F-501 to F-522); check that branch's merge state at `/feature`.

### 15g2. Page-level stylesheet: recommend later

The 14f reasons still hold, and this feedback does not answer them:

- Pristine export needs a frame to stand alone.
- Handoff staleness, panel reload, undo and native reads all key on one frame's hash.

Building it properly means a page hash folded into each of those, which is a design-system feature (0.6). The measured case is real, but 15g1 removes the largest cost first, and 14c's frame copies already cut breakpoint output. Re-measure the landing frames after 15g1, then decide with that number.

**Effort:** about 5-8 days with export, staleness, reload and undo. Its acceptance check ("changing a token updates both frames in one write") is not met in 0.5.4 if it moves.

### 15g3. Section reads by selector

**Contract.**

- `read_artboard({ artboardId, selector, pageId? })`. The `artboardId` rule is the same as today. `selector` is a string of at most 512 characters in the strict zod schema. (Shipped 2026-12-17: 1,000, the existing `MAX_SELECTOR_CHARS` that stored comment selectors and `selectMatches` already use, so a selector copied from a comment is never refused; a match with no exact source range is `SELECTOR_NOT_FOUND` with its own message. Archive: `blueprint/history/features/15g3-section-reads-by-selector.md`.)
- `selector` cannot be combined with `offset` / `limit`; together they return `INVALID_ARGS`.
- **One match:** `{ artboardId, page, path, hash, selector, html, start, end, occurrences }`. `html` is the element's outer HTML from source. `start` and `end` are UTF-16 offsets into the whole document, so `read_artboard({ offset: start, limit })` reaches the same text. `occurrences` counts how often `html` occurs in the document, so `edit_artboard` can quote it as `find` when it is 1.
- **Larger than `MAX_READ_UNITS`:** no `html`. The result says `tooLarge`, with `start`, `end` and a `next` to read that range in slices. The acceptance check therefore holds for a section up to 22,528 units. The landing Agents section is expected to fit: the whole desktop frame has about 57,900 units of markup outside CSS, SVG, JS and the image. This is checked at F5.
- **New error codes** (`src/disk/errors.ts` subclasses, listed in the skill's error list): `SELECTOR_NOT_FOUND` (no match) and `SELECTOR_AMBIGUOUS` (more than one, with the count). Unsupported selector syntax is `INVALID_ARGS`, naming the supported grammar.
- An element made by script is not in the source, so it is `SELECTOR_NOT_FOUND`, and the message says the source is searched, not the live page.

**Approach.**

- Extract one helper from `commentViews.ts` that turns an element's source range into outer HTML and its occurrence count. `get_comment` keeps its leaf-only rule and `MAX_COMMENT_SOURCE_CHARS` at its own call site, so 14d does not change.
- `read_artboard` uses the same helper with `selectMatches` and the source ranges; no new parser.
- Scoped edits (replace by selector, or a `find` unique within a section) are not included (D11).
- Docs: the skill's tools section and error list, outside the Essentials.

**Files.** `src/disk/readSlice.ts` (or a sibling owner of reads), `src/disk/commentViews.ts` (the helper moves out, the behaviour stays), `src/disk/errors.ts`, `src/mcp/artboardTools.ts`, `skills/vibeboard/SKILL.md`, `src/mcp/agentSkill.test.ts`.

**Tests.** Vitest:

- A section with nested children returns exactly its source text, its `start` / `end` and `occurrences`.
- No match gives `SELECTOR_NOT_FOUND`, and two matches give `SELECTOR_AMBIGUOUS` with count 2.
- Unsupported syntax and `selector` with `offset` give `INVALID_ARGS`. A 513-character selector is refused by the schema.
- A section over `MAX_READ_UNITS` gives `tooLarge` with its range.
- The existing 14d `get_comment` tests stay unchanged and green.
- At most one mutation probe, on the match-count rule.

**F5.** Ask an agent to read the Agents section of the desktop landing frame: one `read_artboard` call with a selector returns only that section, within 22,528 units.

**Risks.** Native reads (14b) already let file-capable agents search, so the win is mostly for agents without file access and for unique `find` text.

### 15g4. Frame weight report: recommend later

`list_artboards` already reports size, and 15g1's warning names embedded images at write time, which is where the cost starts. A breakdown per frame (images, CSS, SVG, JS) is cheap, but every `list_artboards` call pays for it in tokens. Flagging duplicate CSS rules needs a CSS parser, which no dependency provides. Revisit with 15g2.

## Decisions

In number order. "Blocks" is the item whose `/feature` waits on the decision; the default applies if there is no answer by then.

Bombic accepted every default on 2026-12-13 (D1, D6, D8 and D11 included), at 15e's `/feature`.

| Id | Item | Whose | Blocks | Default |
| --- | --- | --- | --- | --- |
| D1 | 15a | Bombic | 15a | Reorder buttons only |
| D2 | 15a | Tech | none | Yes |
| D3 | 15c | Tech | none | Hidden |
| D4 | 15c | Tech | none | Edit only |
| D5 | 15d | Tech | none | Interact |
| D6 | 15a | Bombic | none | No preview |
| D7 | process | Bombic | none | Correct Notion at approval |
| D8 | 15g | Bombic | 15g1, 15g3 | 15g1 and 15g3 in, 15g2 and 15g4 later |
| D9 | 15g1 | Tech | none | 8,192 decoded bytes |
| D10 | 15g1 | Tech | none | New tool |
| D11 | 15g3 | Bombic | none | Read only |

- **D1 Which buttons get the delayed tooltip?** Recommend Move earlier and Move later only, as asked; every other icon button keeps its native title. Option: all icon buttons in one go, which is consistent but changes the whole toolbar's feel.
- **D2 Tooltip on keyboard focus too?** Yes, with the same delay, dismissed with Escape, so keyboard users get the shortcut as well.
- **D3 Hidden or disabled handles?** Hidden outside Edit: no cursor change, and nothing steals clicks near a frame's edge. Disabled handles still need a hit zone and explain nothing.
- **D4 Alt+←/→ width keys follow the same rule?** Yes, Edit only, so there is one rule for resizing. Outside Edit the key is not consumed.
- **D5 Which modes allow text selection?** Interact. Edit needs a click to pick and keeps selection inside in-place text editing, where copy works too. Comment needs a click to target.
- **D6 Add a drag preview (a ghost of the dragged element)?** The 2026-12-12 draft proposed one; Notion's done-when does not ask for it. Recommend no for 0.5.4. If the 13n2 F5 checks show the drag feels invisible, it goes on the QoL list.
- **D7 Notion is stale on 13n2.** It is merged (`7de70c5`). Recommend correcting 15a's "Today" line and linking this plan from the Notion page's "Build plan" section once Bombic approves the plan.
- **D8 Which 15g proposals ship in 0.5.4?** Recommend 15g1 (embedded images) and 15g3 (section reads). Move 15g2 (page stylesheet) to 0.6: the 14f reasons stand, and it should be re-measured after 15g1. Move 15g4 (weight report) to later. Option: also pull in 15f's (b) guidance (about half a day) if Bombic wants agents stopped from writing merge scripts in this release.
- **D9 Warning threshold.** 8,192 decoded bytes per image (the feedback's "for example 8 KB"), a warning only, never a refused write.
- **D10 Extraction as a new tool or as an option on an existing write?** A new tool (`extract_images`): one job, a short description, and it works on frames that already exist without an edit.
- **D11 Scoped edits too?** Recommend no for 0.5.4: only the read, which is what the acceptance check asks for. Scoped `find` or replace by selector goes on the QoL list.
