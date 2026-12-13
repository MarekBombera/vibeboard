# 0.5.4 Quality of life fixes - build plan

Draft 2026-12-13 against `main` at `33c54ec` (0.5.3, code as at `fd4ffd6`). Source of truth: the Notion release page https://app.notion.com/p/435500344e08816ebd38df330ca52420 (QoL items 1, 4, 5, 6, 7, 8). Background: the QoL list https://app.notion.com/p/431500344e0881d68d1dc5a1a69a872a and 0.5.2 item 13n https://app.notion.com/p/42d500344e0881879742ed643095002a. Ids 15a-15f follow the Notion page. Each item's **Done when** is quoted from Notion word for word and is its acceptance check. Product calls are marked **(Bombic)** with a recommendation; nothing here is approved until Bombic says so.

This replaces the 2026-12-12 draft of this file, which numbered the items differently (its 15a is this plan's 15b), had no panning item, and added a drag preview the Notion page does not ask for. That draft's detail for the workspace fix lives on in the spec on `feature/restore-workspace-discovery`.

Rules from Notion: say "frame" in the UI, never "artboard". One commit per item, tests included (Vitest, plus Playwright where there is UI). Report per item: what changed, the commit, the F5 check and any decision. Bump to 0.5.4 only when every item is done. No publish.

## Order and cut order

1. **15b** first. Agents cannot use the tools without it, and 15c's MCP resize check needs a working connection. Most of it is built on its branch already.
2. **15e** next: a bug, small, in the frame runtime. It touches the same `screenPoint` that 13n2's drag uses, so it lands before 15a's drag checks.
3. **15c**, then **15d**: small chrome changes. 15c and 15e both touch `Stage.svelte` / `stageGestures.svelte.ts`; build them one after the other in one tree.
4. **15a** last of the builds: the tooltip plus 13n2's open F5 checks, which then run on the fixed pan and screen math.
5. **15f** any time, in parallel: a report, no code.

Cut order if it runs long: 15f, then 15a, then 15d. Never 15b.

Parallel lanes: 15b already has its own worktree. 15f needs none. The chrome items (15a, 15c, 15d, 15e) run serially in one tree (one browser-running agent per tree, AGENTS.md).

## 15a. Reorder tooltips, and drag and drop (QoL 1)

**Done when:** each reorder button shows a tooltip with what it does and its shortcut after a short delay (about 500 ms, no flicker when the pointer just passes over) and hides right away when the pointer leaves; 13n2 is merged and its F5 checks pass; dragging shows a drop line and saves the new order; drag still refuses where visual order differs from file order.

**Repo facts.** 13n2 is already on `main` (`7de70c5` is an ancestor of `fd4ffd6`); Notion's "not merged" is stale. Drag, the drop line and the CSS-order refusal ship today. What is open is 13n2's six F5 checks (`blueprint/history/features/13n2-drag-to-reorder.md`, "Try it now"). The buttons are `IconButton`s in `Inspector.svelte` (lines 246-255) with a native `title` from `shortcutTitle(...)`, so the text and shortcut exist already. A native title cannot be timed, shows after the OS delay (about a second or more in Electron) or not at all, and cannot be styled.

**Approach.**

- Add an opt-in delayed tooltip to `ui/IconButton.svelte`, the one owner of icon buttons. No second tooltip component. When on, the button drops its native `title`, so only one tooltip ever shows.
- Show after 500 ms of continuous hover. Leaving before then cancels the timer. Hide at once on pointer leave, pointerdown, Escape, blur and unmount.
- Text: what the button does and its shortcut, reusing `shortcutTitle` (for example "Move earlier (⌥↑)" on macOS, "Move earlier (Alt+↑)" elsewhere). Add `aria-keyshortcuts`. Keep `aria-label` unchanged.
- Turn it on for Move earlier and Move later. Whether other buttons get it is a decision (D1).
- Position it inside the inspector so its right edge does not clip it. Use CSS from the stylesheet only, with no inline `style` attributes (webview CSP).
- Run the six 13n2 F5 checks. A check that fails is fixed in this item if it is small. If it is not small, it is split out as 15a2, reported, and the rest of 15a lands.

**Files.** `src/webview/ui/IconButton.svelte`, `src/webview/Inspector.svelte`, `src/webview/shortcuts.ts` (only if the shortcut text needs a helper for `aria-keyshortcuts`).

**Tests.** Playwright (`tests/browser/`, inspector spec) with `page.clock`. Hover for 499 ms: no tooltip. At 500 ms: visible, with the right text. A quick pass never shows it. Leaving hides it in the same frame. Escape hides it. No `title` attribute is left on the two buttons. The existing 13n1 and 13n2 specs stay green. No Vitest: there is no new pure logic.

**F5.** Hover each reorder button: the tooltip appears after about half a second, with the shortcut, and is gone the moment the pointer leaves. Sweep quickly across the inspector header: nothing flickers. Then the six 13n2 checks.

**Risks.** The 13n2 F5 checks may fail in real Cursor and grow the item; that is why 15a runs after 15e. The tooltip could be clipped at the inspector's edge or cover the field below it.

## 15b. MCP returns NO_WORKSPACE, so agents cannot use the frame tools (QoL 4)

**Done when:** the root cause is found, including why passing rootPath doesn't help; a freshly connected agent (Cursor Agent plus at least one CLI agent) can list and edit frames right away with no restart; when there truly is no workspace, the error tells the agent exactly what to do and agents don't fall back to hand-editing `.vibeboard/`; a test covers the case that failed.

**Root cause** (reproduced 2026-12-12 on `feature/restore-workspace-discovery`; evidence in that branch's spec, "Reproduction evidence"):

- Cursor declares the MCP roots capability. It answers `roots/list` with the project as a plain absolute path, not a `file://` URI.
- The SDK's result validator rejects the whole answer. `fetchClientRoots` (`src/mcp/resolveWorkspaceRoot.ts`) turns that into `NO_WORKSPACE`.
- A client that declares roots is treated as the only authority, so there is no env or working-folder fallback. Every tool call fails the same way, so restarting does not help either.
- **Why `rootPath` doesn't help:** `resolveWorkspaceRoot` only picks `rootPath` out of the allowed roots, and after the rejection there are none. Page selection (`pageId`) comes even later.
- Marek confirmed that both Grok 4.6 and 4.7 ran inside Cursor Agent. Grok Build in a terminal (no roots capability, cwd fallback) works on the 0.5.3 build.

**Approach.** Finish the branch; do not start over.

- Steps 1-4 and 6 of its spec are checked: native absolute paths are accepted, but only from the same authoritative roots answer. Discovery is bound to the connection, superseded lookups are rejected, and F-539 to F-543 are fixed.
- Open: step 5, an actionable refusal. Every `NO_WORKSPACE` says what to do: open the project folder in the editor, or set the CLI server's workspace env, then call `list_artboards` again, and stop if it still fails. It also says, word for word, never to edit `.vibeboard/` by hand. Update the skill, README and the `project-overview.md` passage that allows direct file edits.
- Open: the Cursor Agent live check (authenticated edit with preview, windows opened in reverse order).
- Then the critical dual audit and `/complete`.
- Before `/complete`, renumber that spec from "15a" to "15b". Its link to this file's old `#15a--restore-workspace-discovery` anchor becomes `#15b-mcp-returns-no_workspace-so-agents-cannot-use-the-frame-tools-qol-4`.

**Files** (already changed on the branch): `src/mcp/resolveWorkspaceRoot.ts`, `mcpToolResult.ts`, `registerVibeboardMcp.ts` and their tests, `src/mcp/agentSkill.test.ts`, `skills/vibeboard/SKILL.md`, `README.md`, `blueprint/context/system-map.md` and the architecture review.

**Tests.** `src/mcp/resolveWorkspaceRoot.test.ts` covers the failing case: a roots answer holding a plain absolute path, through both `list_artboards` and `edit_artboard`, on a fresh connection. It also covers recovery on the same connection, two-window isolation in both orders, and refusal with no writes. `agentSkill.test.ts` pins the recovery wording. No Playwright: there is no UI.

**F5.** From a fresh Cursor Agent and one CLI agent (Grok preferred), list the landing page and edit one FAQ sentence each, with no restart. The preview and the file change only there. Repeat with a second window open. Separately, a CLI started with no project folder gets the new refusal and does not touch `.vibeboard/`.

**Risks.**

- Trust boundary: accepting paths that are not URIs must stay limited to the client's own roots answer, never a tool argument.
- The branch also tightens env validation. A malformed `VIBEBOARD_WORKSPACE_ROOTS` is now rejected whole, and Cursor's registration sets it to `[]`. Someone with a hand-set env that worked loosely before can now get a refusal; the README must say so.
- F-135: an old server copy keeps running until a restart, and the stable home copy differs from the editor bundle. The F5 check must confirm which copy ran.
- The new skill lines count toward the Essentials budget (`agentSkill.test.ts`).

## 15c. Resize frames only in Edit mode (QoL 5)

**Done when:** outside edit mode, dragging can't resize a frame (Tech picks hidden or disabled handles); in edit mode it works as before; agent resizes through MCP still work.

**Repo facts.** `Stage.svelte` renders one `.resize-handle` per frame at its right edge in every mode (lines 400-418). It is wired to `stageGestures.startFrameGesture` with kind `resize`. The `frame-width` key row (Alt+←/→ on a focused frame stop) resizes in every mode too (`handleLabelKeydown`). Agent widths go through the host (`set_artboard` / `place_frame` / `update_artboard` width), not the chrome.

**Approach.**

- Render the handles only when `mode === 'edit'` (hidden, D3). In Interact and Comment there is no ew-resize cursor and no hit zone over the frame's edge, so a click there reaches the design.
- Apply the same rule to the `frame-width` key, and mark it Edit only in the shortcut sheet (D4).
- A mode change during a resize unmounts the handle, and `releaseOnRemove` ends the gesture the way F-26 does for a removed frame. Check that it leaves no stuck capture or cursor.
- Frame moves by the title chip stay in every mode; Notion asks only about resizing.

**Files.** `src/webview/Stage.svelte`, `src/webview/stageGestures.svelte.ts` (key path), `src/webview/shortcuts.ts` and `ShortcutSheet.svelte` (row mode), plus the 13p walkthrough copy if it mentions resizing.

**Tests.** Vitest: the `frame-width` row matches only in Edit (`shortcuts.test.ts`). Playwright (`stage.spec.ts`):

- An edge drag and Alt+→ change nothing in Interact and in Comment, and change the width in Edit.
- Pressing `V` mid-resize ends it cleanly.
- A host width change, as MCP sends it, still applies in Interact.
- The width persists after reload.

**F5.** Try the same frame edge and Alt+←/→ in Interact, Comment and Edit: only Edit resizes. Back in Interact, have the agent change the frame's width: the frame follows.

**Risks.** Users used to resizing in Interact lose it, which is intended. A page with very narrow frames may want the handle for discovery; the Edit-mode hint can say so if Bombic wants it.

## 15d. Copy text out of a frame (QoL 6)

**Done when:** Marek can select text in a frame, copy it with Cmd/Ctrl+C and paste it elsewhere; click-to-select elements in edit mode still works. Tech picks which modes allow text selection and explains it.

**Repo facts.** In Interact the design gets the pointer, so native text selection should already work. In Edit and Comment, capture listeners stop presses (`frame/commentPicking.ts`) so a click picks an element. Frames are `sandbox="allow-scripts"` (opaque origin, `Frame.svelte`), nested inside the editor's webview frame. The frame forwards only listed keys (`frame/forwardKeys.ts`), and Cmd/Ctrl+C is not one of them.

**Lead (not proven).** The selection works, but Cmd/Ctrl+C runs the editor's copy command against the webview's own document (the chrome), not the nested frame that holds the selection, so nothing reaches the clipboard. Step 1 confirms this in F5: does a selection appear in Interact, and which document gets the copy key?

**Approach.**

- Modes (D5): selection and copy in **Interact**. Edit keeps click to pick, drag to reorder and in-place text editing, where native selection inside the edited text already works. Comment keeps targeting. This matches how a browser behaves and needs no new mode.
- If the lead holds, the frame runtime handles a trusted Cmd/Ctrl+C keydown in Interact, with a non-empty selection, by running copy in the frame itself, inside the user's key press.
- Design scripts cannot trigger it: trusted events only. No async Clipboard API, no new `allow` on the iframe, no change to saved HTML.
- Record whether right-click Copy works in Cursor; it is a bonus, not required.

**Files.** `src/webview/frame/runtime.ts` (key handling), `frame/forwardKeys.ts` only if the chrome must hear the key, and `Frame.svelte` only if a sandbox flag proves necessary (avoid).

**Tests.**

- Vitest (`runtime.test.ts`): the copy decision runs only for a trusted mod+C in Interact with a non-empty selection.
- Playwright: drag-select part of a paragraph in Interact, press Cmd/Ctrl+C, paste into a field in the test host, and assert the exact substring.
- Playwright: in Edit, a click still picks and a drag still reorders.

**F5.** Select a sentence in a frame in Interact, press Cmd/Ctrl+C, paste it into an editor tab: the exact text. Links in the frame still work on click. In Edit, clicks still select elements and text still edits in place.

**Risks.** Playwright may not reproduce Cursor's copy routing, so the browser test can pass while the bug stays; F5 is the real check. A design that cancels keydown blocks the copy. `execCommand('copy')` is deprecated but still supported in Chromium.

## 15e. Middle-mouse panning slides and accelerates when it starts inside a frame (QoL 8)

**Done when:** middle-mouse panning that starts inside a frame tracks the mouse 1:1 with no drift or acceleration, also when the pointer crosses onto or off frames mid-pan, and stops on release; a test covers it.

**Repo facts.**

- Starting outside a frame, the chrome pans from its own pointer events (`stageGestures.svelte.ts`).
- Starting inside, the frame owns the middle button (`frame/middlePan.ts`). Each move posts `cd:pan` with a delta between two `screenPoint`s (`frame/stageZoom.ts`): `screenX - clientX + clientX * zoom`. The chrome applies it (`canvasState.handleFramePan`).
- That formula was measured in Playwright Chromium at editor zoom 100% (13n2 Step 7). 13j left "pan rate with Cursor's zoom level at +1 and -1" as an untested F5 check, and `middlePan.ts` carries a `ponytail:` naming the same ceiling.

**Likely cause (lead, to prove at step 1).** The frame's pointer point is meant to stay fixed when the stage pans under a still mouse. If Cursor's window zoom is not 100%, or its out-of-process frame reports `screenX` differently from Playwright's, the point moves when the iframe moves. Each `cd:pan` moves the iframe, which produces another delta on the next move, so the error feeds back: the canvas slides, and speeds up as the stage zoom moves away from 1. Starting outside a frame never uses this math, which fits the report.

**Approach.**

1. Reproduce in F5 at `window.zoomLevel` 0, +1 and −1, and at stage zoom 25%, 100% and 200%. In a dev build, log `screenX`, `clientX`, `devicePixelRatio` and the posted delta inside the frame. Name the cause before changing code.
2. Fix the shared `screenPoint` once. 13n2's drag threshold uses it too, so the fix covers both. Two candidates, picked at `/feature` from step 1's numbers:
   - (a) Deltas from `movementX/Y`, which do not depend on where the iframe is, scaled to chrome px by a ratio the chrome measures and sends along with `cd:zoom`.
   - (b) Keep the screen point, with the chrome's measured ratio applied.
   Either way, remove the `ponytail:` once the ceiling is gone.
3. Crossing onto or off a frame: confirm that a pan which leaves the frame mid-drag keeps its pointer capture, and that the chrome never pans the same move twice (the chrome middle path plus `cd:pan`). Releases misrouted to the chrome keep working (F-429, F-436).

**Files.** `src/webview/frame/stageZoom.ts`, `frame/middlePan.ts`, `frame/frameMessages.ts` (if the ratio rides on `cd:zoom`), `src/webview/canvasState.svelte.ts`, and `frame/dragMove.ts` (only to confirm it shares the fix).

**Tests.**

- Vitest on the pure point math: after a pan under a still pointer, the next delta is 0 for editor ratios 0.8, 1 and 1.25 at stage zoom 0.25, 1 and 2. A moving pointer yields exactly its own movement.
- Playwright (`stage.spec.ts`, extending the 13j test): a middle drag that starts inside a frame, at stage zoom 0.25 and 2, crossing off the frame and back mid-drag. The frame moves by the mouse delta within 1 px, and nothing moves after release.
- Playwright, if possible: emulate editor zoom with CSS `zoom` on the chrome root, or with CDP. If it cannot be emulated, the Vitest model and F5 carry that case.

**F5.** At Cursor zoom 0, +1 and −1 and stage zoom 25% and 200%, press the middle button inside a frame and drag in a slow circle, onto and off frames: the canvas stays under the pointer 1:1 and stops dead on release.

**Risks.**

- If step 1 shows a different cause, a test built on the zoom model passes while Cursor still drifts, so step 1 gates the fix.
- Chromium has reported `movementX` in physical px on some Windows setups, so candidate (a) needs that F5 check on Windows or a recorded gap.
- The fix changes 13n2's drag threshold math, and 15a's F5 checks then re-verify the drag.

## 15f. Investigate only: combining section frames into one full-page frame (QoL 7)

**Done when:** nothing is built; a short recommendation is reported: (a) a native "combine frames into a page" feature with safe CSS scoping, (b) guidance and tool descriptions that stop agents from writing their own merge scripts, or (c) both, with rough effort for each. Marek decides what comes next.

**Repo facts.** Each frame is a full HTML document in its own sandboxed iframe, so section frames freely reuse short class names. Nothing in the skill or the tool descriptions mentions combining frames or one full-page frame. There is no CSS parser among the dependencies (only `parse5` for HTML).

**Approach.** Write `blueprint/reference/0.5.4/15f-combine-frames.md` (about one page) and report it to Marek. It covers:

- What breaks in a naive merge, checked against the reported landing page's sections: class collisions (`.close`, `.stage`, `.agents`), selectors that target the section root, `html` / `body` / `:root` rules, duplicate ids and anchors, `@keyframes` and custom property clashes, scripts, asset URLs, and differing widths.
- For (a): scoping by wrapping each section in a unique wrapper with its CSS inside `@scope`, which Cursor's Chromium supports and which needs no selector rewriting or parser, against rewriting selectors with a new CSS parser dependency. Check `@scope` support in exported HTML (Pristine export, browsers the user ships to) and what Edit mode and handoff do with the combined frame.
- For (b): the skill and `set_artboard` description lines that send agents to write one new frame through the tools, never a merge script, and their cost against the Essentials budget.

No code, no skill or description change, and no merge script in this item.

**Preliminary recommendation** (to confirm in the report): (c), guidance first. (b) is about half a day and could even join 0.5.4 if Bombic pulls it in. (a) is a planned item of its own, scoped to static sections: about 3-5 days with `@scope`, 5-10 days with selector rewriting. Scripted sections are estimated separately.

**Risks.** None to the product: report only.

## Decisions for Bombic

Recommendations first; each is cheap to reverse.

- **D1 (15a) Which buttons get the delayed tooltip?** Recommend Move earlier and Move later only, as asked; every other icon button keeps its native title. Option: all icon buttons in one go, which is consistent but changes the whole toolbar's feel.
- **D2 (15a) Tooltip on keyboard focus too?** Recommend yes, with the same delay, dismissed with Escape, so keyboard users get the shortcut as well.
- **D3 (15c) Hidden or disabled handles?** Recommend hidden outside Edit: no cursor change, and nothing steals clicks near a frame's edge. Disabled handles still need a hit zone and explain nothing.
- **D4 (15c) Alt+←/→ width keys follow the same rule?** Recommend yes, Edit only, so there is one rule for resizing.
- **D5 (15d) Which modes allow text selection?** Recommend Interact only. Edit needs a click to pick and keeps selection inside in-place text editing. Comment needs a click to target.
- **D6 (15a) Add a drag preview (a ghost of the dragged element)?** The 2026-12-12 draft proposed one; Notion's done-when does not ask for it. Recommend no for 0.5.4. If the 13n2 F5 checks show the drag feels invisible, add it to the QoL list.
- **D7 (process) Notion is stale on 13n2.** It is merged (`7de70c5`). Recommend correcting the 15a "Today" line and linking this plan from the Notion page's "Build plan" section once you approve it.
