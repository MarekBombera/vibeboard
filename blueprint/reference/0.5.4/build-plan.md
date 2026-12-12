# 0.5.4 build plan — Quality of life

Proposed against `main` at `fd4ffd6` (0.5.3). Based on Marek's handoff from “Quality of life list (after 0.5.2)”, Notion items 1, 4, 5, 6 and 7. The numbers below refer to the handoff. Keep `blueprint/build-plan.md` unchanged. Marek owns the version bump and release.

Start with workspace discovery because a broken connection blocks agent edits and the MCP resize check. Then improve reorder before changing frame gestures and text selection. Work through one spec and review at a time. The investigation can proceed independently.

- [ ] 15a — Restore workspace discovery (2)
- [ ] 15b — Show the dragged element and its destination (1)
- [ ] 15c — Restrict manual frame resizing to Edit (3)
- [ ] 15d — Copy frame text in Interact (4)
- [ ] 15e — Recommend how to combine sections (5, report only)

## 15a — Restore workspace discovery

**Start from committed 0.5.3.** Use a clean worktree for this fix. Discard the previous attempt as an implementation candidate. Keep unrelated issue notes and the separate geometry work out of the change.

**Known failure path.** In `src/mcp/mcpToolResult.ts`, `runQueued` awaits `allowedWorkspaceRoots` before applying `rootPath`. That argument selects an allowed folder. It cannot grant access. Page selection happens later. On 0.5.3, a client advertising roots that returns no usable folders or fails to answer gets `NO_WORKSPACE`. A client without that capability uses configured roots or an eligible working directory. Either path can fail. The report alone does not establish which path Grok took.

**Prove the cause before choosing a fallback.** Reproduce the FAQ edit on a test copy of “Landing — full page” with the Grok connection used in the report (4.6 and 4.7 where available). Trace the launched server copy, capabilities, initial and first-call root discovery, errors, environment and working folder. Compare with Cursor Agent. Capture the failing exchange in a regression test against the clean baseline. Record the observed cause and distinguish it from an authentication problem.

**Fix and recovery.** Repair the failing discovery path so a fresh connection works immediately and a temporarily unavailable folder can recover in the same session. Preserve multi-root selection and isolation between editor windows. Never silently write to another window's folder. If no safe root exists, return specific action for the observed cause, such as opening the project folder in the connected editor or correcting the CLI server's workspace configuration. Tell the agent to retry `list_artboards` after correction and stop if still blocked. Explicitly forbid hand edits to `.vibeboard/` in the error and shipped agent skill. Preserve supported native reads.

**Proof.** Vitest exercises the reproduced client behavior through list and edit, recovery on the same connection, and refusal without writes for missing or unauthorized roots. Check the shipped skill and update the runtime map and architecture review if affected. In F5, connect Cursor Agent and one CLI (prefer Grok) to the test workspace. From each fresh connection list the intended page and edit a distinct FAQ sentence. Confirm the preview and disk change only there, without restarting the editor or agent. Repeat with a second window open. Check the genuine no-folder response separately.

## 15b — Show the dragged element and its destination

**Current behavior.** Drag already shipped in 13n2 (`7de70c5` is an ancestor of `fd4ffd6`). In `frame/dragMove.ts` the runtime only posts changes to the insertion line. Over the original position or before a valid move exists, the pointer can travel with no visible feedback. Even within a valid slot, the line stays still. Track the dragged element independently of slot changes.

**Drag experience in Edit**

1. Keep a click as a pick. Once a drag of the selected element crosses the existing 4 screen-pixel threshold, immediately show a translucent, recognizable copy of the element with a soft shadow and a grabbing cursor. Preserve the point where the user grabbed it at every zoom level. A rectangle alone is insufficient.
2. Keep the original space reserved and visually mute the source. Follow the pointer on every animation frame that has movement, even before crossing another sibling. Avoid easing, jumps, layout shifts and intercepting pointer events. Keep the preview isolated from saved HTML, script execution and hit testing.
3. Draw a high-contrast insertion line above the preview across the exact gap where the element will land, horizontal for stacks and vertical for rows. Keep one stable line per gap as the pointer crosses whitespace. Show no line for the original position or an invalid drop. Check slow boundary crossings and fast reversals for flicker or lag.
4. Release commits the indicated sibling move once, keeps selection and supports Undo. Escape, lost capture, leaving Edit or release outside the valid area clears all feedback without a write. Where CSS controls order, show the existing button guidance without a misleading preview or line.

**Button hints.** Use the platform shortcut labels in `Inspector.svelte` for Move earlier (Alt+↑) and Move later (Alt+↓). Show after about 500 ms of continuous hover. Cancel on early exit, hide immediately on leave or removal, and prevent a second native title tooltip. Retain accessible names and keyboard operation.

**Proof.** Vitest covers grab offset, zoom, gap selection and shortcut labels. Extend `tests/browser/dragMove.spec.ts` to check preview movement within one slot, line placement, release versus cancellation, CSS refusal and cleanup. Use controlled time for both button hints and quick passes. In F5 drag a styled card by one corner at 25% and 100% zoom, slowly and quickly across differently sized siblings in both axes. Verify its content stays visible under the pointer, the line stays readable and the saved order matches it. Check both hints and shortcuts, then run all six [13n2 manual checks](../../history/features/13n2-drag-to-reorder.md#try-it-now).

## 15c — Restrict manual frame resizing to Edit

Hide the frame width handles outside Edit so they cannot intercept a drag. Apply the same rule to Alt+←/→ on a focused frame and its shortcut help. Cancel an unfinished resize when leaving Edit. Keep frame movement, panel widths, automatic content height and MCP width changes independent of this UI rule.

**Proof.** Vitest checks mode eligibility. Playwright checks edge drags and keyboard resizing in each mode, switching modes mid-drag and persistence after reload. In F5 try the same frame edge and keys in Interact, Comment and Edit. Only Edit changes the width. Return to Interact, resize via MCP and confirm the new width appears.

## 15d — Copy frame text in Interact

Use Interact for native text selection and Cmd/Ctrl+C. Keep Edit for picking, dragging and inline editing, and Comment for targeting. First test an ordinary paragraph in the nested frame and trace any pointer, selection or shortcut interception. Prefer the browser's selection and copy behavior. Keep right-click Copy if the host offers it. Avoid adding clipboard access for frame scripts or rewriting saved HTML.

**Proof.** Vitest covers affected input routing. Playwright drags across part of a paragraph, checks the exact copied substring by pasting into a separate field, then switches to Edit and checks picking and reorder. In F5 paste the selection into an editor tab, check links still work, and confirm Edit still selects elements and edits text in place. Record whether the native menu works in Cursor.

## 15e — Combine sections, investigation only

**Preliminary recommendation — both, guidance first.** Give agents a safe immediate response and reserve automated composition for a separately approved feature. Estimates are engineering days including tests and review.

| Option | Estimate | Outcome and limits |
| --- | ---: | --- |
| Guidance and tool descriptions | 0.5–1 day | Direct agents to keep sections separate or author a fresh full-page frame via MCP. Warn against concatenating documents, regex prefixing and direct disk writes. Guidance alone cannot ensure visual fidelity. |
| Native combination | 5–10 days | Scope a first version to static HTML and CSS. Create a new frame, preserve inputs and refuse unsupported content with a useful reason. Scripted sections need separate estimation. |
| Both | 5.5–11 days | Deliver guidance first. Later give agents a supported way to combine compatible sections and explain refusals. |

Validate the estimate against the reported sections. Check repeated classes such as `.close` and `.stage`, selectors matching the section itself, document-level styles, duplicate IDs and references, keyframes, URLs and scripts. A distinct wrapper outside each section avoids turning a selector for the section itself into a descendant selector that can never match. Compare any proposed approach against responsive rendering, editing and standalone export. Record remaining limits in the report. **No merge script, tool, prompt or shipped guidance change in this item.**

## Completion and handoff

For each implementation item, land one commit including its tests. Use “frame” throughout the UI. Run `pnpm verify` and, for UI changes, `pnpm test:browser`. Use F5 with `fixtures/dev-workspace` for the host checks above. Record each result as passed, failed or untested with the reason. Browser tests alone cannot establish Cursor behavior.

Report each item's change, commit SHA, decisions, automated results and reproducible F5 steps with outcomes. For 15e report the recommendation and estimates, identifying any report-only commit. Do not bump the version, publish or push.
