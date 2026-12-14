# Feature: Reorder tooltips, drag and drop

**From build-plan:** feature 15a
**Build attempt:** 1
**Branch:** feature/reorder-tooltips-drag-and-drop
**Status:** verified

## Goal

The inspector's Move earlier and Move later buttons say what they do and their shortcut after
500 ms of hover or keyboard focus, and drag to reorder (13n2, shipped as `7de70c5`) is confirmed in
real Cursor.

Done when (Notion, QoL 1): "each reorder button shows a tooltip with what it does and its shortcut
after a short delay (about 500 ms, no flicker when the pointer just passes over) and hides right away
when the pointer leaves; 13n2 is merged and its F5 checks pass; dragging shows a drop line and saves
the new order; drag still refuses where visual order differs from file order."

Plan: `blueprint/reference/0.5.4/build-plan.md` section 15a, decisions D1, D2 and D6 (defaults).

## In scope

- An opt-in `delayedTooltip` boolean on `ui/IconButton.svelte`, turned on for Move earlier and Move
  later only (D1). No second tooltip component.
- Escape hides a visible tooltip and is not consumed.
- A browser test, and a gallery state so both themes and the contrast check see the tooltip.
- The six 13n2 F5 checks, run by Bombic.

## Out of scope

- Tooltips on any other button; every other `IconButton` keeps its native `title`, gets no
  `anchor-name` and no tooltip listeners. The `?` shortcut sheet is unchanged.
- A drag preview or any change to drag, the drop line, the saved order or the CSS-order refusal,
  unless a 13n2 check fails (see Notes).
- A hoverable tooltip (the pointer moving onto it). It hides when the pointer leaves the button.

## Build loop

One branch, steps in order, review at the end of the feature (`workflow.stepReview: feature`), no
checkpoint commits. `/complete` makes the commit. Every `.svelte` edit follows rule 08 (Svelte MCP
docs, then `svelte-autofixer`).

## Build steps

- [x] 1. **The tooltip.** `IconButton` gets `delayedTooltip` (contract below) and Inspector passes it
  on the two move buttons. Add the tests under Testing to `tests/browser/moveElement.spec.ts`, except
  the two Escape ones. In `tests/browser/keyboard.spec.ts` ("every mapped control has the title and
  aria-keyshortcuts of the table"), the two move buttons now assert no `title` and the tooltip's text;
  their `aria-keyshortcuts` assertion stays.
  Done when: those tests pass, and `moveElement.spec.ts`, `dragMove.spec.ts` and `keyboard.spec.ts`
  are green.
- [x] 2. **Escape.** `PageKeys` hides tooltips on the Escape row without consuming the key.
  Done when: the two Escape tests pass and `keyboard.spec.ts` and `keyboardOnly.spec.ts` stay green.
- [x] 3. **Gallery.** An inspector state named "move tooltip" that hovers Move later and waits for the
  tooltip to be visible (a gallery-only real-time wait, rule 09), and a contrast measure labelled
  "body text (tooltip)".
  Done when: `pnpm gallery` passes in both themes; then `pnpm verify` and one full
  `pnpm test:browser` pass.
  Result 2026-12-14: the new state passes in both themes; `pnpm verify` passes. Not clean, and not
  from this change: `pnpm gallery` fails on stage and pages-menu states on `main` too (7 there), and
  its contrast test stops at the pages menu (the tooltip pair passed with that block skipped). Full
  `pnpm test:browser` had load flakes that pass alone (`commentsPanel.spec.ts:221`,
  `stage.spec.ts:1316`, `:1562`, `deleteElement.spec.ts:412`).
- [x] 4. **F5 (Bombic).** The checks under Testing.
  Done when: all pass and the result is recorded here.
  Result 2026-12-14: Bombic reports all F5 checks passed (tooltips and the six 13n2 drag checks).

## Files / areas

- `src/webview/ui/IconButton.svelte`: the prop, the timer, the popover and its look.
- `src/webview/ui/tooltipDismiss.ts` (new): the one hide-all list `PageKeys` calls.
- `src/webview/Inspector.svelte`: `delayedTooltip` on the two move buttons (their `title` and
  `aria-keyshortcuts` are already passed).
- `src/webview/pageKeys.svelte.ts`: hide on Escape.
- `tests/browser/moveElement.spec.ts`, `tests/browser/keyboard.spec.ts`,
  `tests/browser/gallery/states/inspector.ts`, `tests/browser/gallery.spec.ts`.

## Data / contracts

No message, MCP, disk, skill or CSP change.

**`delayedTooltip` (boolean, default false).** Unset: the button renders as today. Set:

- `title` is taken out of the rest props. The button gets no `title` attribute, so only one tooltip
  ever shows; the tooltip text is the caller's `title`, else `label`. `aria-label` and
  `aria-keyshortcuts` are unchanged.
- The tooltip is a `<span>` **sibling** of the button (never a child: it must not inherit the
  disabled text colour), `popover="manual"` (top layer, so the inspector's `overflow: hidden` cannot
  clip it, and opening it closes no other popover), `data-cd-tooltip`, `aria-hidden="true"` (its
  words are already the button's name and key shortcut).
- Behaviour lives in one Svelte attachment on the button (`{@attach}`), so no caller handler in the
  rest props is overwritten. It calls `togglePopover(true)` and `hidePopover()` directly: there is no
  mirrored "open" state.
- A 500 ms timer starts on `pointerenter`, and on `focus` when the button matches `:focus-visible`
  (D2). It shows the tooltip when it fires. A new start replaces the running timer.
- **Dismiss** means cancel the timer and hide at once. It runs on `pointerleave`, `pointerdown`,
  `blur`, window `blur`, Escape and unmount. Nothing restarts the timer until the next
  `pointerenter` or keyboard focus.
- Each button has its own timer: moving to the next button waits 500 ms again.
- An `aria-disabled` button shows its tooltip too.
- Placement: CSS anchor positioning as `ui/ColorPicker.svelte` does it, inside the same
  `@supports (position-area: block-end)` guard: `inset: auto; margin: 0; margin-block-start:
  var(--cd-space-2); position-area: block-end span-inline-start; position-try-fallbacks: flip-block,
  flip-inline, flip-block flip-inline`. The anchor name is unique per instance (from `$props.id()`),
  set with `style:anchor-name` / `style:position-anchor`. This replaces the plan's "placed from the
  button's rect": no measuring code. No `style="..."` attribute (webview CSP).
- Look: `background: var(--cd-bg-widget)`, `color: var(--cd-fg)`, `border: 0`,
  `border-radius: var(--cd-radius-sm)`, `box-shadow: var(--cd-shadow-widget)`,
  `padding: var(--cd-space-4) var(--cd-space-6)`, `font-size: var(--cd-fs-xs)`,
  `white-space: nowrap`, `pointer-events: none`, no animation.

**Escape.** `ui/tooltipDismiss.ts` keeps the dismiss callbacks of the mounted tooltips (register
returns the unregister) and exports one dismiss-all. A pending timer is dismissed too, so a tooltip
never appears after Escape.

- `PageKeys.handleCaptureKeydown`, before its undo / redo early return: dismiss all when
  `matchShortcut(event, this.#context('chrome', 'bubble')) === 'escape'`. The capture-phase match
  alone never returns `escape` (the row is bubble phase). The zone is `'chrome'` on purpose, so it
  also runs with focus in a field. No `preventDefault`, no `stopPropagation`, no `event.key`
  comparison.
- A frame's forwarded Escape: `handleFrameKey` dismisses all when `id === 'escape'`, after its guard.

## Testing

Playwright in `tests/browser/moveElement.spec.ts`, with `page.clock.install()` before `openHarness`
(as `commentsPanel.spec.ts` does), in Edit mode with a pick. Expected text is
`shortcutTitle('Move earlier', 'element-move-earlier', platform)`, not a literal.

- Hover 499 ms: no tooltip. At 500 ms: visible with that text.
- Enter and leave inside 500 ms: it never shows.
- Visible, then leave: hidden. Visible, then pointerdown: hidden, and still hidden 500 ms later.
- Keyboard focus on Move later shows it after 500 ms; blur hides it.
- With nothing picked (aria-disabled), hover still shows it.
- Neither move button has a `title` attribute; both have `aria-keyshortcuts`.
- Escape: focus a frame stop (not the iframe, never the button), then show the tooltip by **hover**.
  One press hides it, with the pointer still on the button, and deselects the element. Also: Escape at
  300 ms of hover, then 500 ms more, shows nothing.
- With focus in the frame and the pointer on a move button, the frame's forwarded Escape hides the
  visible tooltip.

No Vitest: `tooltipDismiss.ts` is a list, covered by the Escape tests.

F5 (`fixtures/dev-workspace`):

1. Hover each reorder button: the tooltip appears after about half a second, with the shortcut, and
   is gone the moment the pointer leaves. It stays inside the window.
2. Sweep quickly across the inspector header: nothing flickers.
3. Tab to a move button: the tooltip shows, and Escape hides it.
4. With the tooltip showing under a resting pointer, switch to another app and back: it is gone. Note what happens for a Tab-focused
   button (F-555).
5. The six checks in "Try it now" of `blueprint/history/features/13n2-drag-to-reorder.md`.

## Notes for the AI

- A 13n2 F5 check that fails is fixed in this item. If the fix is larger than the tooltip work, stop
  and ask Bombic; 15a stays open until the checks pass or Bombic moves the failing part out of scope.
- 15c changed the Alt+←/→ width keys and 15e the frame's middle drag since 13n2 shipped; neither
  changes reorder.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":9310,"specSha256":"fc49cad8dad56754a8fa4fc38a55e3672d1c9fb9c670a69ba48510af3fdc588f","branch":"refs/heads/feature/reorder-tooltips-drag-and-drop","head":"f4d6d26b1536815c993059e1aba6e728c24f71a4","baseRef":"refs/heads/main","baseCommit":"f4d6d26b1536815c993059e1aba6e728c24f71a4","sourceTree":"5feebae7e295c92b061313c17236b6af58975a66","landing":"local-merge","absentOptional":[]} -->

## Findings

### 15a/F-553 [P3] closed - Spec names showPopover, the code uses togglePopover

**File:** src/webview/ui/IconButton.svelte:41
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** The spec's contract and the code disagreed on the call; behaviour is the same, and `togglePopover(true)` does not throw when already open.
**Suggested fix:** Correct the spec line.
**Resolution:** Spec line corrected. P3, no re-review.

### 15a/F-554 [P3] closed - keyboard.spec picked the tooltip assertion by label prefix

**File:** tests/browser/keyboard.spec.ts:659
**Found:** 2026-12-14 by /audit (scope: current; lenses: all) (found by: single reviewer, claude-opus-5-5 medium)
**Why it matters:** A later control named "Move …" without a delayed tooltip would take the wrong branch.
**Suggested fix:** Branch on the two exact names.
**Resolution:** Done; the test passes. P3, no re-review.

## Completion notes

- Gates: `pnpm verify` passed (1651 tests); the move and keyboard browser specs passed (89). The full
  `pnpm test:browser` and `pnpm gallery` had failures that move between runs, outside this change
  (see Build step 3). Spec review: one reviewer (claude-opus-5-5), Literalist waived by Bombic.
  Audit: one reviewer (claude-opus-5-5, medium), no P0-P2. Independent review not selected.
- F5 (Step 4): passed, reported by Bombic (2026-12-14).
- Left in the ledger: F-555 (P3, unverified).

## Try it now

1. Press F5 to open `fixtures/dev-workspace`, open the Vibeboard panel, press E and click an element.
2. Hover Move earlier or Move later: after about half a second its tooltip shows the shortcut.
3. Leave the button, or press Escape: the tooltip is gone.
4. Drag the element above a sibling: a drop line shows, and release saves the new order.
