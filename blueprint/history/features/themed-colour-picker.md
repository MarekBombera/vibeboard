# Feature: Themed colour picker

**From build-plan:** none (ad-hoc, Bombic 2026-12-10: no build-plan entry; part A of a two-part split, part B is the page palette and `var(--token)` writes, specced later)
**Build attempt:** 1
**Branch:** feature/themed-colour-picker
**Status:** verified

## Goal

The Edit-mode inspector's colour fields (Color, Background, Border color) open a picker drawn by the chrome, in the panel's theme, instead of the OS colour panel (a white macOS sheet today). It adds alpha, shows modern colour spaces (`oklch()`, `color()`) correctly instead of a black swatch, and keeps the last 8 picked colours one click away. No message, disk, MCP or CSP change: the picker produces the same `#rrggbb` / `#rrggbbaa` values the field's text box already accepts and saves through the same draft and commit path.

## In scope

- A swatch button in each colour field (replaces `<input type="color">` in `src/webview/ui/Field.svelte`) that opens a picker popover.
- Picker contents: a saturation / brightness square, a hue slider, a colour-opacity slider over a checkerboard, an eyedropper button (only where `window.EyeDropper` exists), and a recent-colours row (up to 8).
- The swatch paints the field's real colour, alpha included (checkerboard behind), for any computed colour the browser can paint, not just `rgb()`.
- Recent colours: the last 8 distinct colours this chrome saved through a colour field, newest first, kept in webview state.
- Removing the two `ponytail:` ceilings this closes (no alpha in the picker, `Field.svelte`; black swatch for modern colour spaces, `editInspector.ts`); both comments go with the code they describe.

## Out of scope

- Part B: page palette (colours and custom properties the artboard uses), writing `var(--name)`, any frame-runtime message or disk validation change. Its own spec later.
- A hex / RGB / HSL text input inside the popover: the field's own text box already is the hex input (one draft, one validation, one error row).
- Format switching (hex, rgb, hsl, oklch), gradients, saved swatch libraries, per-page recents.
- Any change to what disk accepts: colours stay hex (3, 4, 6, 8 digits) or `transparent` (`normalizeStyleValue`, `src/disk/editValues.ts`).
- The text box's behaviour (fill on focus, Enter / blur commit, Escape reverts (Rung 2), errors) is unchanged.
- What happens to an open text-field draft when Edit mode is left (shipped behaviour, untouched).

## Build loop

`workflow.stepReview` is `feature`: build all steps, then present the whole feature for review. `workflow.checkpointCommits` is `disabled`: no commits per step; `/complete` makes the one commit. Per step: the Svelte MCP loop (rule 08: `list-sections` + `get-documentation` before writing, `svelte-autofixer` after every `.svelte` / `.svelte.ts` edit until clean), the step's focused test, then the next step. Browser iteration: `vp build -c vite.webview.config.ts`, then `playwright test -c tests/browser editMode.spec.ts --grep "<test>"`; one full `pnpm test:browser` at the end. `pnpm verify` at the end; `pnpm gallery` once at the end (the chrome's look changed).

**Gate before any edit:** `main` holds Bombic's uncommitted changes in `src/webview/ui/Field.svelte` (textarea label layout) and `blueprint/build-plan.md`. Step 4 rewrites `Field.svelte`. Before branching, ask Bombic whether to commit them first; never discard them or fold them into this feature silently.

## Build steps

1. [x] **Colour math rule module.** New `src/webview/colorMath.ts` (pure, no DOM; a rule module, so flat in `src/webview/`, not in the `ui/` kit) with a colocated `colorMath.test.ts`:
   - `Rgba = { red, green, blue, alpha }` (channels 0-255 integers, alpha 0-1) and `Hsva = { hue 0-360, saturation 0-1, value 0-1, alpha 0-1 }`; `rgbaToHsva`, `hsvaToRgba` (round channels). The picker holds `Hsva` as its state and never re-derives hue from a grey, so dragging the square to black and back keeps the hue.
   - `parseHex(text): Rgba | undefined`: `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, any case.
   - `formatHex(rgba): string`: lowercase `#rrggbb` when `Math.round(alpha * 255) === 255`, else `#rrggbbaa` with that alpha byte. Every output passes `normalizeStyleValue('color', …)` unchanged (asserted in the test).
   - `canonicalHex(text): string | undefined` = `formatHex(parseHex(text))` when it parses (so `#ABC` → `#aabbcc`, `#11223380` stays).
   - `stepValue({ value, key, shift, min, max }): number | undefined` on integer display units (step 1): ArrowLeft / ArrowDown −1, ArrowRight / ArrowUp +1, Shift + arrow ±10, PageDown / PageUp ±10 (Shift adds nothing more), Home → min, End → max; the result is rounded, then clamped to `[min, max]`; any other key → `undefined`. The caller routes keys to axes (step 4).
   - `pushRecent(list, hex): string[]`: `hex` (already canonical) first, an equal entry removed, at most `MAX_RECENT_COLORS` (8, exported here) entries.
   - **Done when:** `vp test src/webview/colorMath.test.ts` passes: round-trips for pure red, mid grey, black with a kept hue, an 8-digit alpha, the 3/4-digit forms, `canonicalHex('#ABC')`, the clamp, Shift ×10, Home / End, the push de-duplication and the cap.

2. [x] **Paint any colour, read any colour.**
   - `editInspector.ts`: `colorDisplay` stops converting to hex for the swatch. It returns `{ text, swatch, none }`, `swatch` being the computed colour string as the frame posted it (`''` when absent or `None`). `text` is unchanged (lowercase hex when opaque `rgb()`, the computed string otherwise, `None` for alpha 0). Remove `FALLBACK_HEX` and the black-swatch `ponytail:`; keep `toHexColor` only for `text`. The `FieldView` comment says `swatch` is "a CSS colour to paint, or empty".
   - `editDrafts.ts`: `swatchValue` shows the draft when `sameElement` and `normalizeStyleValue(draft.field, draft.value)` is non-empty (any hex form or `transparent`), else the pick's swatch. A shown draft also clears `none` for that field (the slash never paints over a picked colour): return `{ swatch, none }`, or add a sibling `swatchNone`. Pick the smaller diff and keep one function per job. Drop `SWATCH_HEX`.
   - New `src/webview/cssColor.ts` (DOM, chrome only, flat in `src/webview/`): `readCssColor(css): Rgba | undefined` uses one reused 1×1 `<canvas>` 2D context (`willReadFrequently: true`). Validity: set `fillStyle = '#000000'`, assign `css`, read A; set `fillStyle = '#ffffff'`, assign `css`, read B. When A and B differ, the assignment was ignored → `undefined`. Otherwise `clearRect`, `fillRect(0, 0, 1, 1)`, `getImageData` → `Rgba` (alpha byte / 255). `ponytail:` ceilings: wide-gamut colours clip to sRGB, and canvas storage is premultiplied 8-bit, so very low alpha quantizes the channels and alpha 0 loses them. Upgrade: a `display-p3` canvas and a CSS Color 4 parser once disk takes non-hex colours.
   - **Done when:** `vp test src/webview/editInspector.test.ts src/webview/editDrafts.test.ts` passes with the colour tests updated (an `oklch(...)` computed value gives `swatch: 'oklch(...)'`, not `#000000`; a `#11223380` draft is shown by `swatchValue` and clears `none`). `readCssColor` is covered by step 5's oklch browser test.

3. [x] **Recent colours in webview state.**
   - `savedState.ts`: `parseSavedRecentColors(state): readonly string[]`: the `recentColors` key as an array of at most `MAX_RECENT_COLORS` strings, each already canonical (`canonicalHex(entry) === entry`); anything else (missing, not an array, too long, a bad entry) reads as `[]`. It is a convenience: never an error, never a partial list.
   - `hostBridge.svelte.ts`: `readSavedRecentColors()` and `saveRecentColors(list)`, next to the other savers, writing a plain snapshot (`[...list]`, never the `$state` proxy) spread over `savedRecord()`.
   - `editState.svelte.ts`: a `recentColors` `$state` seeded from `readSavedRecentColors()`. In `#commit`, when the verdict is `save`, `draft.field` is in `COLOR_FIELDS` and `canonicalHex(draft.value)` is defined, set `recentColors = pushRecent(recentColors, canonicalHex(draft.value))` and save it. Recorded at enqueue: a save the host later refuses still counts (deliberate; recents are a convenience). `transparent`, a clear, and an invalid or unchanged commit add nothing. A typed hex and a picked one count the same.
   - Pass `recentColors` from `DesignPage.svelte` through `Inspector.svelte` to each colour `Field`.
   - **Done when:** `vp test src/webview/savedState.test.ts` covers the parser: a valid list, 9 entries → `[]`, `#ABC` → `[]` (not canonical), a number entry → `[]`, missing → `[]`.

4. [x] **The picker popover.** New `src/webview/ui/ColorPicker.svelte` (a view: props in, callbacks out; `ui/` because `Field.svelte`, the inspector's one field primitive, renders it), in place of the native input for `control: 'color'`. Before writing, run `npx -y modern-web-guidance@latest search "popover anchor positioning"` and retrieve (rule 02), and confirm at F5 that Cursor's webview supports CSS anchor positioning (Chromium ≥ 125): `CSS.supports('anchor-name: --x')`. If it does not, position the popover from the swatch's `getBoundingClientRect` on open (fixed `top` / `left` through `style:` directives) instead of the anchor CSS below. Nothing else changes.
   - **Props** (from `Field`): `swatch` (CSS colour or `''`), `none`, `value` (the field's draft or inline text), `pickerName`, `recentColors`, `pickKey` (string, `${frameId}:${sourceNumber}` of the picked element, from `Inspector`), `oninput`, `oncommit`.
   - **Swatch button:** a native `<button type="button">` with `aria-label={pickerName}` (the shipped names stay: "Color picker", "Background picker", "Border color picker") and `popovertarget` = the popover's id (native open / close and the expanded state in the accessibility tree; no manual `aria-expanded`). Structure: the button carries the checkerboard (`background-image` from two new tokens `--cd-checker-a` / `--cd-checker-b`, the same in both themes), an inner `<span>` paints the colour (`style:background-color={swatch}`, rule 08: no `style=` attribute) and draws today's inset 1px `--cd-frame-edge` ring. With `none`, the span shows today's slash (the existing gradient, moved from `::-webkit-color-swatch` to the span). Size and radius are unchanged (`--cd-swatch`, `--cd-kbd-radius`). Recent buttons use the same checkerboard-plus-span structure.
   - **Popover look and place:** `popover="auto"`. Reset the UA defaults (`margin: 0; inset: auto`). The swatch gets `anchor-name` and the popover `position-anchor`, both through `style:` directives set to `--cd-color-anchor-<id>`, where `<id>` is the field id with every character outside `[A-Za-z0-9_-]` replaced by `-`. Then `position-area: block-end span-inline-start`, `position-try-fallbacks: flip-block, flip-inline`, `margin-block-start: var(--cd-space-2)`. Tokens in `theme.css`: `--cd-picker-width: 224px`, `--cd-picker-area-height: 144px`, `--cd-picker-track-height: 12px`, `--cd-picker-thumb: 14px`. Surface: `--cd-*` widget background, `--cd-shadow-widget`, `--cd-space-*`. No hardcoded colour; `theme.test.ts` stays green. Add new tokens only; never weaken a guard.
   - **State on open** (`toggle`, `newState === 'open'`): the start colour is `parseHex(value)` when it parses. Else, when `none` is false, `readCssColor(swatch)`. Else (no colour, `None`, or unpaintable) opaque black. Hold it as `Hsva` in `$state` and remember `startHex = formatHex(start)` and `changed = false`. Focus the square (`autofocus` on it, or `.focus()` in the toggle handler).
   - **Controls**, each a focusable element with `role="slider"`, `aria-label`, `aria-valuemin`, `aria-valuemax`, `aria-valuenow` and `aria-valuetext`. Display units are integers: square 0-100 (%), hue 0-360 (°), opacity 0-100 (%). A key step reads the current value rounded to its display unit, calls `stepValue`, and writes the result back into `Hsva` (÷100 for percents).
     - Square: `aria-label="Saturation and brightness"`, `aria-valuenow` = saturation %, `aria-valuetext="Saturation N%, brightness M%"`. ArrowLeft / ArrowRight / Home / End act on saturation. ArrowUp / ArrowDown / PageUp / PageDown act on brightness (value). Pointer down / move with pointer capture sets saturation (x) and brightness (y, top = 100%).
     - Hue: `aria-label="Hue"`, 0-360, every `stepValue` key; pointer drag along x.
     - Opacity: `aria-label="Colour opacity"` (the inspector already has an "Opacity" field), 0-100, every `stepValue` key; pointer drag along x. Its track shows the current colour from transparent to opaque over the checkerboard.
     - Eyedropper: an `IconButton` "Pick a colour from the screen", rendered only when `'EyeDropper' in window`. `new EyeDropper().open()` → `parseHex(result.sRGBHex)`, keeping the current alpha. A rejection (the user pressed Escape, or the platform refused) changes nothing. Mark it `ponytail:` (no chrome log channel; upgrade: a chrome log message). New icon `eyedropper` in `icons.ts`.
     - Recent row: one `<button>` per entry, `aria-label="Use <hex>"`; hidden when empty. A click sets that colour, alpha included.
   - **Every change** (pointer move, key step, eyedropper, recent click) updates `Hsva`. When `formatHex` of it differs from `startHex`, `changed = true` (a step that lands on the start colour, such as Hue on a grey, saves nothing). Then it schedules the preview. **Coalescing:** at most one `oninput(formatHex(…))` per animation frame (`requestAnimationFrame`; the shipped `handleFieldInput` posts one `cd:edit-apply` per call, uncoalesced). **Flush rule:** any close or teardown first cancels a pending frame and calls `oninput` with the latest value synchronously, then commits. Key steps, the eyedropper and recent clicks call `oninput` at once, not through the frame.
   - **Keys inside the popover** (one `keydown` handler on the popover root; the page dispatcher, `PageKeys.handleKeydown`, ignores a `defaultPrevented` event, and without this a slider is zone `chrome`, so Escape would deselect the pick, letters would switch modes, and adding the popover to `OVERLAYS` would hit `#revertField`'s Rung 2 revert instead):
     - A key a slider uses (the `stepValue` keys): `preventDefault()` (also stops page scroll).
     - Escape (not while composing): `preventDefault()`, `hidePopover()`, focus the swatch button. The close commits (below): **Escape in the picker commits, unlike Escape in the text box (Rung 2), which reverts.** Intended: the picker is a direct-manipulation surface and Undo reverts it.
     - Cmd/Ctrl+Z or Cmd/Ctrl+Shift+Z / Cmd/Ctrl+Y: the page's window-capture handler has already run (it commits every draft with ending `step` and steps history, as for a text field). The picker sets `changed = false`, cancels any pending frame, and calls `hidePopover()`; nothing more is committed.
     - Tab / Shift+Tab: default. Every other key: `stopPropagation()` so no page shortcut fires from inside the picker.
   - **Close commits** (`toggle`, `newState === 'closed'`, whatever closed it: Escape, a click outside, the swatch again, the focus-out rule): run the flush rule, then when `changed` call `oncommit()` once and reset `changed`. One open = at most one save = one undo step.
   - **Focus out:** `focusout` on the popover whose `relatedTarget` is outside both the popover and the swatch → `hidePopover()`.
   - **Pick change:** an effect on `pickKey`. When it differs from the value at open while the popover shows → `hidePopover()`. Compare only `pickKey`, never the pick object: every preview and every `onfocusin` refresh re-posts the same element. Order: `handlePick` → `#settleDrafts` commits the old element's draft synchronously (`draftFate` 'commit'). The later close then finds no draft, so `oncommit` is a no-op. Either way the old element gets exactly one save. Clicking the already-picked element in the frame keeps the picker open (no light dismiss crosses into an iframe; accepted).
   - **Teardown** (the inspector unmounts while open, e.g. leaving Edit mode): in the component's destroy cleanup, when `changed`, run the flush rule, then `oncommit()` synchronously (no `toggle` fires on removal).
   - **Field focus ring:** extend the `.field` `:focus-within` exception in `Field.svelte` (`:not(:has(.swatch:focus-visible))`) so focus inside the popover does not light the field ring.
   - `pageKeys.svelte.ts`: update the `INSPECTOR_FIELD` comment (the swatch is a button). No other change.
   - **Done when:** `svelte-autofixer` is clean on `ColorPicker.svelte` and `Field.svelte`; `pnpm exec vp check` and `svelte-check` pass; `<input type="color">` is gone from `src/webview/`.

5. [x] **Browser coverage** in `tests/browser/editMode.spec.ts`, on the shipped harness. Colours: `#title` is seeded `color: #ff0000` (red). The oklch case uses a test-local copy of the seeded `EDIT_FRAME` HTML with one element styled `color: oklch(0.6 0.15 250)` (a test-time inline style, not a new fixture file).
   - **Migrate** the two tests that drive the native input: line ~602 (`getByLabel('Color picker').fill('#00ff00')`) and line ~1499 (`swatch.value = …` + `input`). Each opens the picker on `#title`'s Color and drives Hue by keyboard. In 1499, one Hue step leaves the draft open before the choice. Keep each test's intent and assertions on what was posted.
   - **Open:** clicking `#title`'s "Color picker" shows the popover (`:popover-open`) with the sliders "Saturation and brightness", "Hue", "Colour opacity", and focus is on the square.
   - **Keyboard preview and one commit:** focus Hue, press ArrowRight 30 times → while open, `lastPick(page, 'a').edit.style` contains a `color: #` value other than `#ff0000`. Press Escape → the popover is closed, focus is on the swatch, the pick is still selected, the draft was not reverted, and exactly one `artboard:edit` was posted with a `color` `#rrggbb` value ≠ `#ff0000`.
   - **Flush:** drag on the square, then press Escape in the same task → the posted value equals the colour of the last pointer position (the `aria-valuenow` / `aria-valuetext` at close).
   - **Alpha:** lower "Colour opacity" with ArrowDown ×20, press Escape → the posted value is `#rrggbbaa`, and the swatch span's computed `background-color` has alpha < 1.
   - **Modern colour space:** on the oklch element, the swatch span's computed `background-color` is not `rgb(0, 0, 0)`, and opening the picker shows a Hue `aria-valuenow` between 180 and 300.
   - **Recent:** after a commit, opening any colour field shows that hex as the first "Use #…" button. Clicking it and pressing Escape posts it.
   - **No change, no save:** open and press Escape → no `artboard:edit`. Hue steps on a grey element (Background, `#cccccc`), then Escape → no `artboard:edit`.
   - **Pick change closes:** with the picker open on `#title` after one Hue step, click another element in the frame → the popover is closed, and exactly one `artboard:edit` was posted, for `#title`.
   - **No page shortcuts:** with focus on Hue, a mode letter shortcut (from `SHORTCUTS`) does not change the mode.
   - **Eyedropper:** with `EyeDropper` deleted from `window` before the chrome loads, the button is absent. Where Chromium has it, it is present.
   - **Gallery:** add an "inspector colour picker open" state to `tests/browser/gallery/states/inspector.ts` (swatch painted, picker open, a recent row), in both themes.
   - **Done when:** each test passes alone (`--grep`), then the full `pnpm test:browser` passes.

6. [x] **Docs and gates.** Update any person-facing mention of the native colour picker (grep `README.md`, `docs/`). `skills/vibeboard/SKILL.md` stays untouched (no MCP, error code, limit or CSP change). `pnpm verify` passes. `pnpm gallery` passes its WCAG contrast check for the new state in both themes; Bombic reviews the images.
   - **Done when:** `pnpm verify` green, full `pnpm test:browser` green, gallery contrast green.

7. [x] **Audit repairs (F-485, F-486, F-487).** F-485: undo / redo inside the picker also calls a new `onrevert` prop, wired to the shipped `EditState.revertField` (the text box's Escape path): when the page's capture handler stepped, it already committed the draft and `revertField` finds none; when nothing could step, the draft ends unsaved and its preview reverts. F-486: the eyedropper's result is dropped unless the picker is still open on the same pick. F-487: a pick-change close cancels the pending drag preview and clears `changed` before hiding (the old element's draft was already committed by `#settleDrafts`).
   - **Done when:** a browser test (fresh frame, no history: change the hue, Cmd/Ctrl+Z, then pick another element → the frame is back to `#ff0000`, no `artboard:edit`) passes; the picker tests and `pnpm verify` pass.

## Files / areas

- New: `src/webview/colorMath.ts` + `colorMath.test.ts`, `src/webview/cssColor.ts`, `src/webview/ui/ColorPicker.svelte`.
- Changed: `src/webview/ui/Field.svelte` (swatch → `ColorPicker`, focus-ring exception, props `recentColors`, `pickKey`), `src/webview/ui/icons.ts` (`eyedropper`), `src/webview/ui/theme.css` (picker size tokens, `--cd-checker-a` / `--cd-checker-b`), `src/webview/editInspector.ts` (+ test), `src/webview/editDrafts.ts` (+ test), `src/webview/savedState.ts` (+ test), `src/webview/hostBridge.svelte.ts`, `src/webview/editState.svelte.ts`, `src/webview/Inspector.svelte` (`pickKey`, `recentColors`), `src/webview/DesignPage.svelte`, `src/webview/pageKeys.svelte.ts` (comment only), `tests/browser/editMode.spec.ts`, `tests/browser/gallery/states/inspector.ts`.
- Not touched: `src/disk/**`, `src/host/**`, `src/mcp/**`, `src/webview/frame/**`, message schemas, both CSPs, `skills/vibeboard/SKILL.md`.

## Data / contracts

- **Saved value:** unchanged contract. The picker writes `formatHex` output: lowercase `#rrggbb`, or `#rrggbbaa` when alpha < 1. Both pass `normalizeStyleValue` for every `COLOR_FIELDS` field; disk stays the authority on every save.
- **Messages:** none added or changed. The preview is the shipped `cd:edit-apply` from `handleFieldInput`, now at most once per animation frame from the picker. The save is the shipped `artboard:edit` from `handleFieldCommit`.
- **Save count:** one picker open saves at most once (close, teardown, or the old element's `draftFate` commit on a pick change); a history step while open saves through the shipped step path and the picker adds nothing.
- **Webview state:** new key `recentColors: string[]` (≤ 8, each canonical lowercase hex, newest first), global to the panel, not per page. Read through `parseSavedRecentColors`, written by `saveRecentColors` (snapshot, other keys kept). Lost when the panel closes, like the other webview state.
- **Field props:** the colour variant's `swatch` becomes "a CSS colour string to paint, or empty" (was "always #rrggbb"). New props: `recentColors: readonly string[]` and `pickKey: string`.
- **Untrusted input:** `swatch` comes from the frame's `edit.computed` (capped and charset-checked by `frameMessageSchema.ts`). It reaches the DOM only through CSSOM (`style:background-color`) and a canvas `fillStyle`; neither can set another property or load a resource from a colour value. Never through `{@html}` or a `style=` string.

## Testing

- Vitest: `colorMath.test.ts` (new), `editInspector.test.ts`, `editDrafts.test.ts`, `savedState.test.ts` (updated).
- Browser: step 5 in `editMode.spec.ts`, plus the gallery state.
- Mutation probes (1-3, on `colorMath.ts`): flip `formatHex`'s opaque check, drop `pushRecent`'s de-duplication, drop `stepValue`'s clamp; each must fail `colorMath.test.ts`.
- F5 (Cursor, manual, not claimed until run): anchor positioning is supported (else the JS fallback was built); the eyedropper exists in Cursor's webview and picks a pixel from an artboard frame; the popover stays inside the panel near the bottom and right edges.

## Notes for the AI

- `EyeDropper` is Chromium desktop only and may be missing in some Electron builds: feature-detect, never assume.
- Keep `ColorPicker.svelte` a view: math in `colorMath.ts`, the canvas read in `cssColor.ts`, recents in `editState.svelte.ts`. Rule 08: no hardcoded colour, no `:global(`, control-state styles only in `ui/`.
- `isEditableOrigin` is the frame runtime's test, not the chrome's; the chrome's key zones are `PageKeys.#zone` (`isTextEntry`, `OVERLAYS`). The picker stays out of both: it owns its keys through `preventDefault` / `stopPropagation` (step 4).
- Implementation decisions (Implement, 2026-12-10): open setup and the close commit run on `beforetoggle`, not `toggle`: Chromium queues `toggle`, so it can land after the first key step (the step then started from the stale state); `beforetoggle` runs synchronously inside `showPopover` / `hidePopover` / a light dismiss. Only the focus move to the square waits for `toggle` (the popover is not shown during `beforetoggle`). The popover root is `role="dialog"` named like its swatch, with `tabindex="-1"` so a click on its padding keeps focus inside (the focus-out rule). The undo / redo close runs in a second window capture listener (registered after the page's, so it runs even though the page's stops propagation), matched through `matchShortcut`. Anchor positioning sits inside `@supports (position-area: block-end)` (modern-web-guidance) so a browser without it keeps the centred popover; F5 still confirms Cursor has it. A grey from the eyedropper or a recent colour keeps the current hue. Focus moving into a frame (any click on an artboard) closes the picker through the focus-out rule, so clicking the already-picked element closes it too (one save either way).
- Decisions recorded here: no hex input in the popover; Escape in the picker commits (Undo reverts), unlike the text box's Rung 2 revert; one save per open; a step that lands on the start colour saves nothing; `None` / unpaintable starts at opaque black; recents are global, canonical lowercase, recorded at enqueue, kept in webview state only; wide-gamut and very-low-alpha colours lose precision (sRGB 8-bit hex is what disk takes); clicking the already-picked element keeps the picker open.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":26146,"specSha256":"bc0d77708c25389e063e23442e16a515c789ccd9956fb2fc7a012c817dc02521","branch":"refs/heads/feature/themed-colour-picker","head":"792c21ac7c740d6f7c24cffdbba3dc8b6c750c99","baseRef":"refs/heads/main","baseCommit":"792c21ac7c740d6f7c24cffdbba3dc8b6c750c99","sourceTree":"83f33de773817ca8c32b89a2d59afae1ef0f3a02","landing":"local-merge","absentOptional":[]} -->

## Findings

### themed-colour-picker/F-485 [P1] closed - Undo / redo in the picker with nothing to step leaves a previewed colour draft that the next pick saves

**File:** src/webview/ui/ColorPicker.svelte:169 (with src/webview/editState.svelte.ts:575)
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: reviewer, Sonnet 5.5 high)
**Why it matters:** In Edit mode `PageKeys.handleCaptureKeydown` always routes Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z to `handleHistoryStep` (`historyKeyStep` ignores `canStep` in Edit), but `handleHistoryStep` returns before its draft-commit loop when `!canStep(target, step)`. The picker's window listener then sets `changed = false`, drops `pending` and closes, so nothing commits or reverts. A fresh frame (no history) or a redo with nothing to redo leaves the colour draft open and previewed; the next pick of another element commits it (`draftFate` 'commit'), saving a colour the user meant to undo. Spec step 4 assumes the page already committed the draft.
**Suggested fix:** Make the picker's undo branch end the draft when no step ran, or (smaller, one owner) have `handleHistoryStep` revert open drafts silently (`#endDraftSilently`) when the step cannot run. Add a browser test: picker change on a frame with no history, Cmd+Z, then pick another element → no `artboard:edit`.
**Resolution:** 2026-12-10: picker undo / redo also calls `onrevert` → `EditState.revertField` (Inspector `onFieldRevert`, DesignPage `edit.revertField`): no draft after a real step, else the draft ends unsaved and its preview reverts. Browser test "undo in the picker with nothing to step…" (fails with `onrevert()` removed). Re-audit 2026-12-10 (/audit current, fresh reviewer Sonnet 5.5 high): defect gone on every traced path, no new defect.

### themed-colour-picker/F-486 [P2] closed - A late eyedropper result writes into a closed picker

**File:** src/webview/ui/ColorPicker.svelte:289
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: reviewer, Sonnet 5.5 high)
**Why it matters:** `pickFromScreen`'s `.then` calls `update(..., 'now')` with no check that the popover is still open on the same pick. If it closed while `open()` was pending (a script pick change, the window losing focus), the result sets `changed` and calls `oninput`, starting a previewed draft no close will commit; a later pick change or teardown saves it.
**Suggested fix:** In the `.then`, return unless `isOpen() && openKey === pickKey`.
**Resolution:** 2026-12-10: `pickFromScreen`'s result returns unless `isOpen() && openKey === pickKey`. Re-audit 2026-12-10 (/audit current, fresh reviewer Sonnet 5.5 high): defect gone on every traced path, no new defect.

### themed-colour-picker/F-487 [P2] closed - A pick-change close flushes a pending drag preview onto the new element

**File:** src/webview/ui/ColorPicker.svelte:149
**Found:** 2026-12-10 by /audit (scope: current; lens: all) (found by: reviewer, Sonnet 5.5 high)
**Why it matters:** The `pickKey` effect runs after `handlePick` has settled the old element's draft and moved the pick. Its `hide()` runs the close's `flush()`, so a rAF-pending preview calls `oninput(old colour)` against the new pick, then `oncommit` saves it there. Reachable when a `cd:pick` arrives mid-drag without a focus-out first (a design script's pick).
**Suggested fix:** In the effect, `cancelFrame(); pending = undefined; changed = false;` before `hide()`: the old element's draft was already committed by `#settleDrafts`.
**Resolution:** 2026-12-10: the pick-change effect runs `cancelFrame()`, `pending = undefined`, `changed = false` before `hide()`. Re-audit 2026-12-10 (/audit current, fresh reviewer Sonnet 5.5 high): defect gone on every traced path, no new defect.

## Try it now

Press F5 (opens `fixtures/dev-workspace` in the Extension Development Host), open the Vibeboard panel, switch to Edit and click a heading in a frame. Click the swatch in its Color field: a popover in the panel's theme opens (not the OS colour sheet) with a saturation / brightness square, Hue and Colour opacity sliders. Press the right arrow on Hue a few times: the frame recolours live. Press Escape: the picker closes and one save is made (Undo reverts it). Reopen it: the colour you saved is the first recent colour.
