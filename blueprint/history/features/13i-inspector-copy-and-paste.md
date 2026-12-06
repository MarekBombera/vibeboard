# Feature: Inspector copy and paste

**From build-plan:** feature 13i
**Build attempt:** 1
**Status:** verified (`/implement` 2026-12-06: full `pnpm test:browser` 242 passed, `pnpm verify` green; M1 open for Bombic)
**Branch:** feature/inspector-copy-and-paste

## Goal

LT-2: in the inspector, a value can be selected, copied (Cmd/Ctrl+C), cut and pasted
(Cmd/Ctrl+V) in every text field (D3), and the commit model stays as it is: Enter or blur saves.

### Root cause (`/debug`, 2026-12-06, browser harness)

**Verdict: confirmed for select and copy in the harness. Copy, cut and paste in real Cursor are
not proven here (manual F5 check M1).**

An inherited value (not set inline on the element) is shown as the input's **placeholder**, not
its value: `editInspector.ts` `fieldView` gives every text and colour field
`value: inlineValue(edit.style, field)` (empty when not inline) and
`placeholder: computed` (or `colorDisplay(computed).text`), and `ui/Field.svelte` renders
`value={props.value} placeholder={props.placeholder}`. A browser never lets you select or copy
placeholder text. Most designs style elements from a `<style>` block, so in practice almost
every field the user sees shows a placeholder, which looks like "select and copy do not work".

Evidence (scratch Playwright spec against the built chrome, `fixtures/edit.html`, clipboard
permissions granted; nothing in the repository changed):

- Inherited field (`#title`, Background, placeholder `None`): after a click and Cmd/Ctrl+A,
  `selectionStart = selectionEnd = 0`, `getSelection()` is empty and Cmd/Ctrl+C leaves the
  clipboard empty. Pasting `#123456` into it works and Enter commits it.
- Set field (`#title`, Size, value `32px`): double-click selects `0..4` and Cmd/Ctrl+C copies
  `32px`; a mouse drag selects too; select-all plus Cmd/Ctrl+V replaces it with `20px`. The same
  in the Content textarea (`Title`).
- The harness clipboard is per browser, not the macOS clipboard: the scratch run wrote
  `#123456` and the system clipboard did not change.

The plan's other leads are ruled out by the same run:

- **Pick re-post collapsing the selection.** Focus sends `cd:pick-refresh` and the frame
  re-posts the pick (observed: one more pick after the double-click), yet the selection stayed
  `0..4` and focus stayed in the field: Svelte's `set_value` writes nothing when the value did
  not change.
- **Inspector focus handoff** (`inspectorFocus.svelte.ts`): it only moves focus when the
  focused element left the DOM; the field stays mounted (keyed `{#each}`), focus never moved.
- **Cmd/Ctrl+Z history** (`undoRedo.ts`): returns early in text entry; it handles only Z.
- **Chrome keydown handlers**: `handleHistoryKeydown` takes only Z, `modeKeyAction` ignores
  text entry and any Ctrl/Cmd chord; no chrome code handles `copy`, `paste` or C/V/X.

**Editor clipboard routing (not provable here).** Cursor's webview host
(`Cursor.app/.../webview/browser/pre/index.html`, read only) calls `preventDefault` on
Cmd/Ctrl+C/V/X in Electron and posts `did-keydown`; the workbench is meant to answer with an
`execCommand` that the host runs as `contentDocument.execCommand('copy' | 'paste' | 'cut')` on
the chrome document. That path should reach a focused chrome input, but only real Cursor shows
whether it does (M1).

## In scope

- `ui/Field.svelte`, text and colour text boxes (`control: 'text' | 'color'`, the shared
  `<input type="text">` branch): while focused, an inherited value is real input text, selected
  whole, so it can be copied, cut, pasted over or typed over. At rest the field looks and reads
  as today (empty value, computed placeholder).
- Two browser tests in `tests/browser/editMode.spec.ts`: the copy and paste flow, and the
  no-op guard (leaving an inherited value unchanged saves nothing).
- Rule 08's catalog: no change expected (the Field line still fits).

## Out of scope

- Selects (Opacity, Overflow, Weight, ...) and segment buttons: no text to select by nature.
- The Content textarea: always has a real value and already works (it has no placeholder).
- Changing what is set vs inherited, the draft model, the commit model, `editInspector.ts` or
  `editDrafts.ts`.
- Any webview clipboard workaround (custom `copy` / `paste` handlers, `navigator.clipboard`):
  only if M1 fails, and then as its own required `/fix` (see Testing).

## Build loop

`workflow.stepReview`: feature (one review at the end). `workflow.checkpointCommits`: disabled.
Iterate narrowly: build the chrome (`vp build -c vite.webview.config.ts`), then
`playwright test -c tests/browser editMode.spec.ts` (Step 1) or
`--grep "inherited value"` (Step 2). Full `pnpm test:browser` once, at the end.

**Before Step 1 (Bombic, F5, optional but cheap):** the set-field half of M1 needs no code:
in Cursor, Edit mode, pick `#title` in an artboard like `fixtures/edit.html`, double-click Size
(`32px`), Cmd+C, paste into another app; Cmd+V a copied `20px` over it. If that already fails,
the webview routing is broken too and the follow-up `/fix` is certain.

## Build steps

1. [x] **Fill, select, map back, restore (`ui/Field.svelte`, the text / colour input
       branch only).** Local view state, rule 08 "tiny visual state": `fill: string | undefined`
       (the inherited text written into the DOM, undefined when none) and `pointerFocus: boolean`.
   - **Fill on focus.** `onfocus`: when `props.value === ''`, the DOM value is `''` and
     `props.placeholder !== ''`, set `currentTarget.value = props.placeholder` (no `input` event
     fires) and `fill = props.placeholder`. Read `props.placeholder` at event time, never a value
     captured at mount; if TypeScript needs narrowing, use the select branch's
     `{const ... = $derived(props)}` pattern.
   - **Select all after a fill.** Keyboard or programmatic focus (`pointerFocus` false): call
     `currentTarget.select()` right after the fill. Pointer focus: `onpointerdown` on the
     unfocused input sets `pointerFocus = true`; the first `onpointerup` after a fill calls
     `select()` only when the selection is collapsed (a drag keeps its own selection), then clears
     `pointerFocus`. Chromium places the click caret after the focus handler runs, so a `select()`
     in `onfocus` alone would be collapsed; that is why the pointer path waits for `pointerup`.
     Decided (reviews, both P1): a click then typing or pasting replaces the inherited value, as
     an empty box did before; it never inserts into it.
   - **Map the fill back to empty.** `oninput`: when `fill !== undefined` and the DOM value equals
     `fill`, call `props.oninput('')`; otherwise `props.oninput(value)` as today. So any path
     that lands back on the inherited text (type then Backspace, paste then Cmd/Ctrl+Z, cut then
     undo) is a draft of `''`, which `commitDraft` reads as unchanged against the empty inline
     value: nothing is saved. An emptied field (draft `''`) that is focused again fills too; that
     is consistent, since empty means inherited.
   - **Secondary colour.** Class `inherited` on the input while `fill !== undefined` and the DOM
     value equals `fill` (keep a `$state` copy of the DOM value updated on fill and on every
     `input`, or an equivalent boolean). Style in `Field.svelte`:
     `.field input.inherited { color: var(--cd-fg-2); }`. Typed text reads full colour.
   - **Re-fill on a fresh computed value.** One `$effect`: while focused, `fill !== undefined`
     and the DOM value still equals `fill`, when `props.placeholder` changes write the new value,
     set `fill` to it and `select()` again. This covers the focus's own `cd:pick-refresh` (a
     pick taken under `:hover` styles) and a script pick of another element while the field
     stays mounted.
   - **A real value arrives.** When `props.value !== ''` while focused (a save's answer, an
     outside write), clear `fill`: Svelte writes the real value, which reads full colour.
   - **Restore on blur.** `onblur`: call `props.oncommit()` as today, then, if `fill !== undefined`
     and the DOM value equals `fill`, set the DOM value to `''`; clear `fill` and `pointerFocus`.
     Never write the DOM when it holds typed text: after a valid commit Svelte still holds the
     typed value as its last write, so a manual reset there would not be undone when the pick
     re-post brings the same value (the field would stay blank).
   - Enter without input: `commitOnEnter` runs as today; no draft, nothing saved, focus stays.
   - One `ponytail:` comment next to the `onfocus` handler: (a) retyping exactly the inherited
     value no longer pins it inline (the selects share this ceiling); upgrade: a "pin" action.
     (b) The fill survives a pick re-post only because Svelte's `set_value` skips a write when the
     value prop did not change; the Step 2 tests catch a Svelte upgrade that changes this.
   - Svelte MCP: `list-sections`, `get-documentation` for event handlers, `$state` and `$effect`
     first; `svelte-autofixer` on the full file until clean. `theme.test.ts` must stay green.
   - **Built (2026-12-06), two refinements found while building:** (1) Svelte's `set_value`
     writes `''` into the box when the draft goes from typed text back to `''` (the map-back), so
     the same `$effect` re-writes the fill when the DOM no longer shows it (probe P4 below).
     (2) "A real value arrives" excludes the echo of typed text (a draft is `props.value` too):
     it clears `fill` only when `props.value` differs from the box's last known text, or arrives
     while the box shows the fill. `shown` is that `$state` copy of the DOM value.
   - Done when: the chrome builds, `editMode.spec.ts` passes unchanged in full. Known focused-
     field behaviour change in it: `C typed in a field stays in Edit mode` now types `c` over a
     selected `0px` (an invalid draft `c` instead of `c` into an empty box); it still passes.

2. [x] **Two browser tests (`tests/browser/editMode.spec.ts`, placed after the `historyPosted`
       helper).** Both start with `openEditStage`, `enterEditMode`, and
       `page.context().grantPermissions(['clipboard-read', 'clipboard-write'])`. Blur with
       `field(page, name).blur()`. Colour checks reuse the probe pattern of `a set field shows the
       dot, full text and the set name` (resolve `var(--cd-fg-2)` on a probe span, compare with
       the input's computed `color`).
   - **Test A: `an inherited value can be selected, copied and pasted; Enter or blur commits`.**
     1. Write the sentinel `sentinel` to the clipboard. `clickElement(page, '#padded')`
        (Background comes from the fixture's `<style>`: inherited, placeholder `#eeeeee`).
     2. Click Background: value `#eeeeee`, `selectionStart` 0, `selectionEnd` 7, computed colour
        equals `--cd-fg-2`. `ControlOrMeta+c`: `navigator.clipboard.readText()` is `#eeeeee`.
     3. Blur: value `''`, placeholder `#eeeeee`, `editsPosted` is empty.
     4. Write `#123456` to the clipboard. Click Background, `ControlOrMeta+v` (no Cmd/Ctrl+A):
        value `#123456`, its colour is not `--cd-fg-2`, the frame's `#padded` has
        `background-color: #123456` in its `style`, nothing posted. `Enter`: exactly one edit,
        `styles: [{ field: 'background-color', value: '#123456' }]`. Answer it with
        `postToChrome(page, editedAnswer({ request, change, hash: hashHtml('bg'), generation: 2 }))`
        as `every text-box field previews and saves exactly one change` does, so the queue is free.
     5. `clickElement(page, '#row')`. Focus Gap with `field(page, 'gap').focus()` (programmatic,
        the keyboard path): value `12px`, selection `0..4`. Blur. Click Gap and type `20px` (no
        Cmd/Ctrl+A); blur: `editsPosted` has length 2 and the last is
        `styles: [{ field: 'gap', value: '20px' }]`.
   - **Test B: `an inherited value left unchanged saves nothing`.** On `#row`, Gap:
     1. Click, blur. 2. Click, type `x`, `Backspace`, blur. 3. Click, `ControlOrMeta+x`, blur:
     value `''`, placeholder `12px`. 4. Write `20px` to the clipboard; click, `ControlOrMeta+v`,
     `ControlOrMeta+z`: the value is `12px` again; blur. If Chromium's native undo does not return
     to `12px` here, assert what it shows and drop this leg's no-op claim with a one-line comment
     (the value then is a real edit, not a data risk). After each leg `editsPosted` is empty and
     the frame's `#row` has no `gap` in its `style`.
     5. `saveTitleEdit(page)` (an answered save, so Undo is possible); `clickElement(page,
     '#title')`; focus Padding (inherited `0px`) and press `ControlOrMeta+z`:
     `historyPosted` is empty (0.4: the field's own undo wins).
   - Run `--grep "inherited value" --repeat-each=3` (rule 09).
   - Mutation probes (rebuild, run only the target test, restore): delete the `onfocus` fill →
     Test A fails; delete the fill-to-`''` mapping in `oninput` → Test B fails; delete the
     pointer `select()` → Test A step 5 fails.
   - Done when: both tests pass three times, and each probe fails its target test.
   - **Built (2026-12-06):** Test A opens the harness with `vscodeHost: 'light'` (an optional
     argument to `openEditStage`): without Cursor's theme variables `--cd-fg-2` and the input
     colour resolve the same and the colour check proves nothing. Probes: no `onfocus` fill →
     Test A fails (value); no map-back → Test B fails (an edit posts); no pointer `select()` →
     Test A fails at the first click's selection (step 2, before step 5); P4, no fill re-write
     after Svelte empties the box → Test B fails (Cmd/Ctrl+Z leg shows `''`).

3. [x] **Gates.** Full `pnpm test:browser` once; `pnpm verify` green. No gallery run: the look at
       rest does not change. Hand M1 to Bombic.

## Files / areas

- `src/webview/ui/Field.svelte`: the only product file that changes.
- `tests/browser/editMode.spec.ts`: two new tests.
- Unchanged, read for context: `src/webview/Inspector.svelte` (passes `value` and
  `placeholder`), `src/webview/editInspector.ts` (`fieldView`, `colorDisplay`),
  `src/webview/editDrafts.ts` (`startDraft`, `isUnchanged`, `commitDraft`),
  `src/webview/editState.svelte.ts` (`handleFieldFocus`, `handleFieldInput`,
  `handleFieldCommit`), `src/webview/editRequests.ts` (one edit in flight per page),
  `fixtures/edit.html`.

## Data / contracts

- No message, schema, disk or MCP change. No Agent skill change.
- `Field` props unchanged: text and colour variants already receive `placeholder`.
- Draft contract unchanged in `editDrafts.ts`. What Field sends to `oninput`: the DOM value,
  except the fill text itself, which it sends as `''`. A draft starts on the first `input` event.
- Commit unchanged: Enter or blur, through `oncommit`; the colour swatch still commits on
  `change`. A cut leaves a `''` draft, unchanged against the empty inline value: nothing posts,
  and the preview (if any) reverts through the existing `unchanged` path.
- What a copy gives is the text the field shows: a hex (`#eeeeee`), a length (`12px`), or for
  colours `None` (transparent), `rgba(...)` (alpha below 1) or another computed text. Pasting a
  non-hex colour back is refused with the existing `invalid-color` copy (Open question 1).

## Testing

- Browser: Tests A and B (Step 2) plus the whole `editMode.spec.ts`, which still asserts `''` and
  the placeholder at rest.
- Vitest: none. The change is DOM event wiring in a view with no pure rule to extract.
- **Manual (F5, Bombic), M1 — pending — batched F5 on main** (Bombic, 2026-12-06: the finished 0.5.2 items land with their manual checks pending and he runs them together on main; a failure becomes a `/fix`, so 13i is checked off now): in the Extension Development Host in Cursor, Edit mode, pick an
  element whose background comes from a stylesheet: click Background (the value is selected),
  Cmd+C, paste into another app; copy `#123456` elsewhere, click Background, Cmd+V (the frame
  previews it), Enter (saved). Also Cmd+X (the field empties, nothing saves on blur). Pass: all
  three work. **If M1 fails:** 13i stays unchecked in the build plan and LT-2 open; the follow-up
  `/fix` for the webview clipboard routing is required before 13i can complete.
- `/complete` records in the 0.5.2 plan (13i, the LT-2 repo fact) and the Notion version page
  that the cause was the placeholder display, not the plan's leads (rule 00).

## Notes for the AI

- Rule 08: Field is a `ui/` primitive; control-state and colour styles may live there. No
  `style="..."`; no `:global(`. `theme.test.ts` guards this.
- Do not change `value={props.value}`: the fill survives a pick re-post only because Svelte's
  `set_value` skips a write when the value prop is unchanged.
- The fill must not fire `input`; set `currentTarget.value` directly.
- On blur, restore after `props.oncommit()`, and only when the DOM still shows the fill (see
  Step 1, "Restore on blur", for why typed text must never be reset by hand).
- The textarea branch and the select branch are untouched.
- The edit queue holds one request in flight per page: answer a posted edit before expecting
  the next one in a test.

## Open questions

1. **Non-hex inherited colours.** Decided (Bombic, 2026-12-06 14:18, with the spec approval):
   keep "copy what you see". A copy gives what the field shows (`None`, `rgba(...)`, or other
   computed text), and pasting those back into a colour field is refused with the existing
   `invalid-color` copy. Rejected: fill `transparent` for `None`, or no fill for non-hex colours.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":17511,"specSha256":"ef9d4e165f7eac72988f6d7fd43d960d1f6e714668281e88edd07b6c3b8c111a","branch":"refs/heads/feature/inspector-copy-and-paste","head":"377f8c63f3d8261dbdc517c8d1be5fd45e71c2d0","baseRef":"refs/heads/main","baseCommit":"37ea28e345c5ca0db010765a8900cc8973242c3b","sourceTree":"e67e0d6ce3e29cb1214c3e91235befbad24c2851","landing":"local-merge","absentOptional":[]} -->

## Try it now

Pending — batched F5 on main (Bombic). F5 opens `fixtures/dev-workspace`; open the Vibeboard panel, switch to Edit mode, pick an element whose background comes from a `<style>` block (for example `#title` in an artboard like `fixtures/edit.html`).

1. Click Background: the inherited value is selected in secondary colour. Cmd+C, paste into another app: the value arrives.
2. Copy `#123456` in another app, click Background, Cmd+V: the frame previews it. Enter: saved.
3. Click Background, Cmd+X, click away: the field shows the placeholder again and nothing saves.

Pass: all three work. A failure becomes a `/fix` for the webview clipboard routing.
