# Feature Review

> **Generated file.** Dual-reviewer packet for the active spec. Written by
> `/feature-review` after both Breaker and Literalist reports validate. Consumed
> by `/feature-review-fix`. Reset by `/feature`, `/fix`, and `/complete` like
> other current-* files.

Review target: the 0.5.4 release plan `blueprint/reference/0.5.4/build-plan.md` at `127c527` (branch `docs/0.5.4-plan`), not `current-feature.md`. Kept here instead of `blueprint/context/feature-review.md` because that file belongs to the active spec and is reset by `/feature`. Packet: the Notion page export (2026-12-13T16:30Z), `blueprint/build-plan.md` (0.5.3 and 0.5.4 sections), `project-overview.md`, `coding-standards.md`, rules 00, 02, 05, 06, 08, 09. Reviewers read no source. 2026-12-13.

**Title:** 0.5.4 Quality of life fixes - build plan
**From build-plan:** 15 (15a-15g)
**Branch:** docs/0.5.4-plan
**Type:** release plan

## Breaker

### Model

claude-opus-5-5

### Verdict

NEEDS-FIXES

### Findings

- [P1] 15g3 Approach, "Reuse `selectMatches`, the source ranges and 14d's outer-HTML helper" — According to rule 02, 14d's `get_comment` source is returned "at most `MAX_COMMENT_SOURCE_CHARS`, only when its flags say current and it has no element child". `section.agents` has element children and is far over that cap, so reusing the helper as it is will refuse the exact case the acceptance check names. — Say the helper is generalized: an uncapped mode, with element children allowed and a source-range end. Or name the new function and keep the comment path's limits as they are. Add a test that reads a section with nested children.
- [P1] 15g1 Approach, rewritten reference — The plan never says what URL string the rewrite writes (for example `assets/<hash>.webp`, relative to what?). Rule 02 says `stampArtboardHtml` rewrites only "static `assets/` references" through `assetUrls.ts`. The plan doesn't confirm that this covers each position it rewrites: `<img src>`, every candidate in `<source srcset>`, `<video poster>` and `url(...)` inside `<style>`. The frame CSP is `data:`/`blob:` only, so any position the stamper skips stops rendering. That breaks "the footer preview renders the same", and the footer preview may well be a CSS background. — Pin the exact reference form the stamper and export already resolve. Make step 1 check each of the four positions against `assetUrls.ts`. Drop any position it doesn't handle, or extend the stamper in the same item.
- [P1] 15g1 Approach, "The asset file is written before the HTML" — There's no atomic-write or existing-file contract. A crash mid-write leaves a truncated `<hash>.ext`. The next extraction, by itself or from a second frame with the same hash, sees that the file exists and skips it, so the image stays broken for good. Two agents extracting the same image at the same time race on one path. — Write to a temp file and rename, or use `wx` with EEXIST handled as "compare the bytes or size, accept only an identical file". Hash-check any existing file before reusing it.
- [P1] 15g1 Approach, "Every artboard write ... scans the HTML it is about to save" against Notion "When a write adds a data:image/...;base64 value" — Built as written, every small `edit_artboard` on a frame that already holds an image warns again. That adds tokens to every result on exactly the heavy frames this item exists to make cheaper, and it drifts from the source-of-truth wording. — Warn only for images that are new in this write (not in the base bytes), and test that an edit leaving an existing image alone gets no warning.
- [P1] Order / cut order, 15e Risks "15a's F5 checks then re-verify the drag" against the cut order "15f, then 15a" — 15e changes the shared `screenPoint` that 13n2's drag threshold uses. If 15a is cut, nothing re-verifies drag, and a regression in shipped drag goes out unnoticed. — Move a 13n2 drag smoke check (threshold, drop line, saved order) into 15e's F5 and Playwright, so it survives a cut of 15a.
- [P2] 15b Approach vs 15g1 Repo facts — The 15b refusal says "word for word, never to edit `.vibeboard/` by hand". Meanwhile "No MCP tool writes `.vibeboard/assets/`: agents copy files there with their own tools", and the skill sends images there. The two instructions contradict each other, and agents will either stop adding assets or start ignoring the rule. — Word the refusal and the skill to carve out `assets/` (or "artboard HTML, comments, canvas and meta"), and pin that carve-out in `agentSkill.test.ts`.
- [P2] 15g1 Approach, threshold and refusal scope — "Above 8 KB" doesn't say whether it means the base64 length in UTF-16 units or the decoded bytes, and the just-under/just-over test needs one. "Refuse an image over the asset size cap ... without writing anything" plus "all or nothing" is ambiguous: does one oversize image block the whole extraction or only itself? — Define the unit, and say whether one bad image refuses the whole call or is skipped and listed.
- [P2] 15g1 Approach, decode and naming — Node's `Buffer.from(s, 'base64')` silently drops invalid characters, so malformed base64 becomes a garbage asset. The file extension's source isn't stated, and the declared MIME is untrusted HTML text. — Validate strictly (re-encode and compare). Take the extension only from a fixed MIME-to-extension table of the served types, never interpolate it, and sniff magic bytes against the declared type.
- [P2] 15g1 Approach, rewrite mechanism — The plan doesn't say whether `embeddedImages.ts` finds values through parse5 source locations or a regex. A raw regex also rewrites `data:` strings inside `<script>` and comments, which the plan says to leave alone, and risks breaking Pristine byte-equality outside the rewritten values. — Name parse5 `sourceCodeLocation` for attribute values and a `url()` scan limited to `<style>` text, and splice only those ranges.
- [P2] 15g1, per-frame asset cap — Extraction can push a frame past `MAX_FRAME_ASSETS` (rule 02), and the assets beyond the cap then don't render. — Refuse, or report, when the resulting distinct asset count would go over the cap.
- [P2] 15g1 Risks, "check that `export_artboard` already carries referenced assets" — Today an export of an inlined frame is self-contained. After extraction it depends on asset copying. Left as a "risk", it can surface after the build. — Make it a step 1 gate, and add an export test of an extracted frame whose handoff renders the image.
- [P2] 15g1 Approach, "the 14a benchmark's large fixtures gain one embedded image" — Changing the baseline fixtures breaks comparability with 14a. Verdicts run "vs 14a and the previous candidate". — Add a new fixture or flow variant and leave the 14a fixtures as they are.
- [P2] 15g3 Tests, "a section over `MAX_READ_UNITS` still slices" — First, the contract never says whether `offset`/`limit` together with `selector` count from the element or from the document, or what "its offset" is measured in. Second, the acceptance check is "read the Agents section ... in one call", so a section over 22,528 units fails it. — Define the units and what offsets are relative to. Measure the landing Agents section before `/feature`, or state the ceiling.
- [P2] 15e Approach (a), "a ratio the chrome measures and sends along with `cd:zoom`" — `cd:zoom` follows stage zoom, and a Cursor window zoom change (Cmd+=) doesn't change it, so the ratio goes stale mid-session. The plan also never says how the chrome measures the editor zoom apart from display DPR. — Specify what is measured, and resend on a `devicePixelRatio`/resolution `matchMedia` change and on resize. Add the message change to the system-map "Message contract" table (and the architecture review), not only `frameMessages.ts`.
- [P2] 15d Approach / D5, "selection and copy in Interact" — If the lead holds (the editor copies from the chrome document), the same bug breaks Cmd/Ctrl+C inside Edit's in-place text editing, which the plan says "already works" for selection only. — Either run the trusted-keydown copy whenever the frame holds a non-empty selection, in any mode, or record Edit in-place copy as a known gap.
- [P2] 15c Approach, mode switch mid-resize — The plan says `releaseOnRemove` ends the gesture but not whether the partial width is committed (persisted to `canvas.json`) or reverted. Two implementers will differ. — Pick one (revert is the safer choice) and assert it in the "Pressing `V` mid-resize" test.
- [P2] 15a Approach, "Hide at once on ... Escape" — A hover-only tooltip (focus elsewhere) needs a document-level Escape listener. That is a second key dispatcher (rule 08: `PageKeys` is the one), and if it stops propagation it eats Escape's existing deselect. — Route Escape through `PageKeys`, or handle it only on the focused button without stopping propagation, and test that Escape still deselects in Edit.
- [P2] 15a Approach, "Position it inside the inspector" — An absolutely positioned tooltip inside a scrolling or overflow-clipped inspector gets clipped, which is the risk the plan already names. — Use the native top layer (`popover="manual"`, positioned with `style:` directives or CSS anchor positioning) and say so.
- [P2] 15a Approach, "split out as 15a2 ... and the rest of 15a lands" against "Bump to 0.5.4 only when every item is done" — 15a's Done when includes "its F5 checks pass", so a split leaves 15a unmet, and cut items in general block the version bump. — State that a split or cut item needs Bombic's yes and moves to the QoL list before the bump.
- [P3] 15d Approach — Making Cmd/Ctrl+C reach the clipboard lets a design's own `copy` listener rewrite the clipboard on a user's copy (pastejacking from agent-written, possibly prompt-injected HTML). Browsers have the same exposure. — Record it as an accepted risk in the spec.
- [P3] 15g3 Approach — The selector is a new untrusted string. — Add a length cap to the strict zod schema, and say what happens with no `artboardId` (the active artboard, as today).
- [P3] Cut order — 15g1, the largest new surface (2-3 days), is never cut, while the smaller 15d can be. — Confirm with Bombic that this is intended.

### Nits

- Decisions — D7 is listed after D11. Put them in order.
- 15g1 — The tool count goes from 15 to 16. Add `project-overview.md` ("15 tools") and the README to the Files list.
- 15c — Overview UI/UX says "resized by the right handle". Update it to "in Edit".
- 15g1 Tests — "a copy of the landing frame's structure": build it synthetically in the test (rule 03, no fixtures).
- 15e Approach step 1 — Mark the dev-build frame logging as temporary and removed before commit.
- 15g1 — Specify the result for a frame with no image over the threshold (`changed: false`, no write) and the warning field's name and shape.

### Not reviewed

- Repo facts I couldn't confirm from the packet: line numbers in `Inspector.svelte` and `Stage.svelte`, whether `aria-keyshortcuts` already exists, `stampArtboardHtml`/`assetUrls.ts` coverage of `srcset`/`poster`/`url()`, whether export copies assets, the `MAX_READ_UNITS` value, and the `selectMatches` feature subset.
- The state of the `feature/restore-workspace-discovery` branch (15b steps 1-4 and 6), and whether the frame resize handle is the `ResizeHandle.svelte` primitive.
- Whether `execCommand('copy')` works in a sandboxed opaque-origin iframe nested in a Cursor webview. The plan's F5 step 1 gates this.
- Whether the landing frames named in 15f and 15g are available to the implementer; they're in a user workspace, not the repo.

## Literalist

### Model

claude-sonnet-5-5

### Verdict

NEEDS-FIXES

### Findings

I read the plan, the Notion export, the build-plan.md 0.5.4 and 0.5.3 sections, the overview, the standards, and rules 00, 02, 03, 05, 06, 08 and 09. All seven "Done when" lines match the Notion export word for word. I did not open source. Repo facts I could not confirm are in "Not reviewed".

- [P1] 15a Approach, last bullet — "A check that fails is fixed in this item if it is small. If it is not small, it is split out as 15a2, reported, and the rest of 15a lands." This waives the Notion done-when "13n2 is merged and its F5 checks pass". "Small" has no definition, and the split is not in the D1-D11 list. Two implementers will land different 15a states. — Either drop the escape hatch, or add a D-number for it, define "small" (for example a size or time bound), and say 15a is not "done" until Bombic accepts the split.

- [P1] 15b Approach, open step 5 — "It also says, word for word, never to edit `.vibeboard/` by hand." The plan gives no words. It also says "set the CLI server's workspace env" without naming the variable; overview and rule 02 say `VIBEBOARD_WORKSPACE_ROOT(S)`. "agentSkill.test.ts pins the recovery wording", but nothing says what is pinned. Two implementers will write different refusals, and the Notion done-when ("tells the agent exactly what to do") is untestable. — Put the exact refusal text and env name(s) in the plan. Say whether every `NO_WORKSPACE` path (no roots, rejected roots, bad env) uses the same text or a variant.

- [P1] 15g1 Approach, warning scope — "scans the HTML it is about to save" and "Every artboard write". The Notion proposal says "When a write **adds** a data:image…". As written, every `edit_artboard` on an already-bloated Landing frame (the 113 K image is already in it) would warn every time, which is noise and token cost on the exact frames the feedback is about. Also missing: the result field name and shape, a cap when there are many images, whether `set_artboard({from})` warns, and whether the panel's Edit-mode writes through `artboardEditFs.ts` are in scope (they have nowhere to show a warning). — Decide "added by this write" or "present after this write", and name the result field and the MCP-only boundary.

- [P1] 15g1 D9 and Tests — "Above 8 KB each" and "an image just under 8 KB gets none, one just over gets one". The unit is undefined (base64 characters or decoded bytes; 8000 or 8192). The boundary test cannot be written the same way twice. The Notion text itself says "(for example 8 KB)". — Name a constant (for example `EMBEDDED_IMAGE_WARN_BYTES`), its unit, and where it lives.

- [P1] 15g1 Risks, last bullet — "Export must copy the new asset (check that `export_artboard` already carries referenced assets)". This is the product's headline flow (export, then implement), and the plan treats it as a check with no stated outcome. If export does not carry assets, extraction produces handoffs with broken images, and the item silently grows. — State the requirement and the fallback: if export does not carry them, either 15g1 includes it (with a test) or the extraction is not shippable. Do not leave it as "check".

- [P1] 15g3 Approach and Files — "reuse… 14d's outer-HTML helper". Rule 02 says `get_comment` source is returned "only when… it has no element child" and is capped at `MAX_COMMENT_SOURCE_CHARS`. A section like `section.agents` has children and is large, so the helper as described cannot serve it. The plan says "share the outer-HTML helper rather than copy it" without noting that the helper's limits must change, or that 14d's behavior must not regress. This is unconfirmed against source; the claim comes from rule 02. — Say what the shared helper's contract becomes (leaf-only and cap move to the `get_comment` caller), and add a test that pins 14d's current behavior.

- [P1] 15g3 Approach — the result contract is missing. "Returns the outer HTML… plus its offset and how often that exact text occurs": no field names, and "offset" collides with the existing input arg `offset`. The plan does not say whether the existing `offset` / `limit` / `tooLarge` slice the element's HTML or the document, and the test "a section over `MAX_READ_UNITS` still slices" depends on this. The refusals ("Zero matches or more than one", "a selector the matcher does not support") name no error codes. Rule 05 requires a new `errors.ts` subclass with a `code` for each new failure, and AGENTS.md requires Agent-visible codes in the skill. — Name the result fields, the slice semantics, and one code per refusal. Also name the selector features supported, since the plan only says "a subset of CSS".

- [P1] 15e Approach vs workflow, and 15d Lead — 15e step 1 is an F5 reproduction, and step 2 says "picked at `/feature` from step 1's numbers". But `/feature` writes the spec before `/implement`, so the numbers cannot exist yet unless someone runs Cursor first. 15d says "Step 1 confirms this in F5", but its Approach has no numbered steps, and nothing says what to do if the lead fails (selection never appears, or copy goes somewhere else). Both items would leave the spec writer guessing. — For both, say whether the repro runs before `/feature` (and who runs it) or the spec carries both branches. For 15d, add a fallback plan or an explicit "stop and report" outcome.

- [P2] 15c Approach and Tests — "Pressing `V` mid-resize ends it cleanly", "Check that it leaves no stuck capture or cursor". The observable outcome is undefined: does the width reached so far persist to disk, or revert? Two implementers diverge on persisted data. — State commit or cancel, and assert it.

- [P2] 15a Approach — the tooltip contract is incomplete:
  - The opt-in prop name and the text source are not named.
  - Placement is not named: "Position it inside the inspector so its right edge does not clip it" gives no side.
  - D2 (show on keyboard focus, recommended "yes") is not in the Approach or Tests, which list only blur and Escape as hide triggers.
  - `aria-keyshortcuts` needs the ARIA key syntax (for example "Alt+ArrowUp"), not the tooltip's "Alt+↑", and the helper is hedged "only if".
  - Disabled Move earlier / Move later (first or last sibling) are not covered (unconfirmed from the packet).
  - Moving between the two adjacent buttons, and re-show after pointerdown, are not specified.
  - Escape handling in `IconButton` must not compare `event.key` outside `shortcuts.ts` and `PageKeys` (rule 08). Who owns Escape, and whether it also deselects, is not stated.
  — Add these to the Approach.

- [P2] 15d and 15e Tests vs Done-when "a test covers it" — the specified Playwright tests run at editor zoom 100% (15e) or in a harness where native copy works (15d). Both likely pass before the fix, so they are not regression tests. 15e's only failing-before test is the Vitest zoom model, which is valid only if step 1 confirms that cause. The Risks mention this but the Tests section does not say which test must fail pre-fix. — Name the one test per item that fails on the bug. For 15d, assert the runtime's copy decision or a spy on the copy call.

- [P2] 15g1 Approach — details two implementers will write differently:
  - Target reference text (`assets/<hash>.<ext>`), hash algorithm and length, and MIME-to-extension map are not stated.
  - The "loading positions" list may twin `stampArtboardHtml`'s asset-reference list (rule 02 / rule 05: one owner). The plan should name and reuse that owner.
  - `srcset` candidates and the comma inside a data URL are not addressed.
  - Non-base64 `data:` URLs (`;utf8,`) are not addressed.
  - Writing the asset file and its dedup are not atomic: the plan does not say "temp file then rename" or "verify an existing hash-named file". A truncated file would be reused forever.
  - "Refuse an image over the asset size cap… without writing anything" under "all or nothing" means one bad image blocks every other one with no per-image skip. Say whether that is intended.
  - Decode-size check before decoding is not stated.
  - The lock holds `WORKSPACE_BUSY` after 2 s, and the plan does not say whether asset writes happen inside the lock.

- [P2] 15g1 Tests and F5 vs Done-when "the footer preview renders the same" — only F5 proves it. The existing asset tests may not cover `srcset` / `poster` / `url()` rewriting. A missed position would be blocked by the frame CSP. — Add a Vitest or browser check that every rewritten position resolves through the frame's asset-stamping path.

- [P2] 15g1 Approach, last bullet, and 15f Preliminary recommendation — "the 14a benchmark's large fixtures gain one embedded image… (optional, local only)" and "(b)… could even join 0.5.4 if Bombic pulls it in" are scope not on the Notion page, and the first is marked optional. Rule 00 and the Notion "Out of this release" section say anything not listed stays out. — Delete the first, and move the second into a numbered decision or delete it.

- [P2] "Order and cut order" and parent build-plan.md — the cut order lists 15f, 15a, 15g3, 15d, but 15g1, 15c and 15e are not mentioned. Are they uncuttable? Cutting 15a also drops the only re-verification of 15e's change to 13n2's drag threshold math (15e Risks). The release rule "Bump to 0.5.4 only when every item is done" conflicts with 15g2 and 15g4, which stay as unchecked children `- [ ]` in blueprint/build-plan.md. — State that deferred items are marked deferred and do not block the bump. Complete the cut order or say the rest are protected. If 15a is cut, say 15e must re-verify drag itself.

- [P2] Skill budget across 15b, 15g1 and 15g3 — each item says its new lines "count toward the Essentials budget", but there is no cumulative figure or plan for the third addition. `agentSkill.test.ts` guards the numbers; the last item can break the budget. — State the remaining headroom or require trimming existing lines.

- [P2] 15b Approach and Tests:
  - `project-overview.md` (Users bullet: "or `.vibeboard/**` files if MCP is denied") carries a `blueprint:source-hash` header, so it is generated from `project-plan.md` by `/overview`. Editing it by hand will be overwritten. Name the source file to edit and the `/overview` re-run.
  - Rule 09 requires MCP behavior to go through the real handlers or the InMemoryTransport contract test. The plan's "a roots answer holding a plain absolute path" must run through the real SDK client/validator, or it will pass while Cursor still fails. Say so.
  - Which plain-path shapes are accepted (relative, `~`, Windows drive or UNC, trailing slash, nonexistent directory) is not stated. Say it, or point to the branch spec's contract.
  - "The F5 check must confirm which copy ran" (F-135) names no mechanism, such as a version string in the result.

- [P2] 15f Approach — "checked against the reported landing page's sections". That page lives in Marek's workspace, not the repo (`.vibeboard/` is gitignored), so the implementer cannot check it. — Name where the evidence comes from.

- [P3] Order of D-numbers — D7 is last and D6 is in the middle. It is unclear which decisions block which item's `/feature`, and what the default is if Bombic is silent. D3 and D5 are framed as Bombic's calls though Notion says "Tech picks". — Add a "blocks" column and a default.

- [P3] 15c — Alt+←/→ outside Edit: it is unspecified whether the key is swallowed or passed to the editor (Alt+Left is "Go back" in VS Code). The "walkthrough copy if it mentions resizing" and "the Edit-mode hint can say so if Bombic wants it" are conditional with no owner. The overview line "resized by the right handle" needs updating via its source plan.

- [P3] 15a Tests — "Leaving hides it in the same frame" is not testable as worded; assert "not visible after the leave event". The tooltip also needs `--cd-*` tokens and a gallery contrast pass in both themes (rule 08, AGENTS.md "gallery only when look changed"); the plan is silent.

- [P3] Cross-cutting paperwork — 15e's `cd:zoom` change, 15g1's new tool (the overview says "15 tools", it becomes 16) and 15g1's disk write path need the system-map message table, the architecture review stamp, and the tool-count updates. 15g1 lists "the system map if…" but not the stamp, and 15e lists none. 15d and 15e change runtime code that `handoffCanvasHtml.ts` embeds; the embedded-runtime byte budget (AGENTS.md mutation note) is not mentioned.

- [P3] Header baseline — "main at `33c54ec`" is a docs commit on this branch per the recent log; Notion says main is `fd4ffd6`. The 15b anchor link does not say which file it lives in. The selector length for 15g3 and the base64 size for 15g1 have no stated bound (small hardening).

### Nits

- 15f cut-first rationale is missing (it is the cheapest item and a Notion deliverable).
- 15g3 "Optional mutation probe" and 15a "No Vitest" are consistent with rule 09, but say whether the probe counts toward the "1-3 probes" budget.
- The plan's "Report per item" rule from Notion is in the header, but there is no per-item reporting template (what, commit, F5, decision) for the spec writers.

### Not reviewed

- Source facts the packet cannot confirm: `Inspector.svelte` lines 246-255, the `IconButton` API, `shortcutTitle`, `7de70c5` being an ancestor of `fd4ffd6`, `Stage.svelte` lines 400-418, `handleLabelKeydown`, `screenPoint` formula, `selectMatches` subset, `commentViews` helper limits (taken from rule 02 only), `readSlice`/`MAX_READ_UNITS` values, `fix/assets-symlink-escape` merge state, and `export_artboard` asset carrying.
- The `feature/restore-workspace-discovery` spec and its checked steps, and `blueprint/history/features/13n2-drag-to-reorder.md` (six F5 checks).
- `project-plan.md`, rules 04 and 07, `system-map.md`, `model-policy.md`.
- The live Notion page (only the exported copy was read).
