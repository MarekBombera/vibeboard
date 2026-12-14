# Edit mode reference

The short version is in the [README](../README.md#edit-mode). This page has every detail.

Pick **Edit** in the toolbar's mode switch or press **E** (pressing it again goes back to Interact), then click an element, or press Enter on a frame to pick its first element. Esc ends typing in place first, then deselects the element; with nothing selected it goes back to Interact. Press **?** for every shortcut.

## Picking an element

As in Comment mode, links and buttons don't fire, Alt+click or ↑ picks the parent and ↓ the child (with nothing to step back down to, ↓ picks the first child); the Inspector's arrow buttons do the same. ← and → pick the previous and next sibling. Clicking empty space in a frame selects its `body`.

## Inspector sections

- **Text**: **Content**, **Size**, **Color**, **Weight**, **Text style** (Italic, Underline, Strikethrough), **Align** (left, center, right, justify), **Leading**, **Tracking** and **Case**. A sentence with links, bold, `<code>` or other inline elements gets an **Edit text** button in place of the Content box (see [Editing text](#editing-text)). An element that mixes text with a block element, an HTML comment, an SVG or an element a script made gets **Typography** instead: the same fields without Content, and a hint to ask the Agent.
- **Appearance**: **Background**, **Radius**, **Overflow** and **Opacity**.
- **Spacing**: **Padding** and **Margin**, each one shorthand box, and **Gap** when the element is a flex or grid container (or already has a gap).
- **Border**: **Width**, **Style** and **Color** when the element has a border; otherwise **Add border**, which saves `1px` `solid` (the colour stays the text colour).
- An element that holds only other elements, an `img` and the like get Appearance, Spacing and Border only.

## Editing text

Double-click text in a frame, or press **Edit text** in the Inspector (the cursor starts at the end of the text), and type where the text sits. A double-click on a link's or a bold phrase's words edits the whole sentence around it. Enter or clicking away saves; Esc cancels and puts the text back. Links, bold and the other inline tags stay exactly as they are in the file: only the words between and inside them change, and only the words you changed are rewritten. Deleting all of a link's or a bold phrase's text removes that element (the frame reloads; Undo brings it back). Pasted text arrives as plain text; text that grows past 5,000 characters goes back to how it was, unsaved; and no shortcut makes new bold, links or line breaks (Shift+Enter does nothing). Text inside a button, a label or a form control is not typed in place: use the Content box when it holds plain text. One save is one Undo step. If the Agent writes the frame while you type, the frame reloads and your typing is lost.

## Fields and saving

- A blue dot and full-strength text mark a value set on this element's `style` attribute; grey text is the value the design's CSS computes.
- Text boxes (Content, the lengths, the colours) preview as you type and save on Enter or when the field loses focus; Esc drops the unsaved change and returns focus to the frame; an empty style box removes the declaration.
- A colour field pairs its text box with a picker that saves when you release it.
- Selects (Weight, Case, Overflow, border Style) and the Text style and Align toggles save on click (a select as soon as you choose), and always show the computed value.
- Each section's **Reset** removes every value of that section from the `style` attribute in one save (one Undo step); it is greyed out when nothing is set.

## Values

- A bare number gets `px` in a length (Size, Tracking, Radius, Padding, Margin, Gap, border Width), and a value the browser ignores (`abc`) is saved as typed.
- Colours take a hex such as `#1a2b3c` or `transparent`.
- Opacity takes a number from 0 to 1; Leading a number such as `1.5` or a length.
- A refused value, or one over 200 characters, shows an error under its field and is not saved.

## What a save writes

A save writes only that element's text, or the properties it changed in its `style` attribute, to `.vibeboard/pages/<pageId>/artboards/<id>.html`, or, for a delete, removes that element's source (and its own line when it stood alone on it), or, for a move, re-orders that element's source among its siblings'. A shorthand box replaces its longhands (`padding-left` and so on), and Reset on Border also removes a `border` shorthand; Reset never removes an inline `font`, `text-decoration` or `background` shorthand (ask the Agent). Your own text or style save does not reload the frame; a delete or a move does.

## Delete

With an element selected, press Backspace or Delete in the frame or on the frame's title, or use the Inspector's **Delete element** button. The element is removed from the file with everything inside it; nothing else changes and there is no confirm. A toast names what went (for example "Deleted section.hero"), says when comments lost their target, and offers **Undo**; it closes after 10 seconds, on Esc inside it, or when the frame changes again. Undo (the toast, the Inspector or Cmd/Ctrl+Z) restores the element, selects it again and scrolls the canvas to it. The whole frame (the page pick), `html`, `head` and `body`, an element whose end tag the file leaves out (an open `<li>` or `<p>`) and an element a script created or copied cannot be deleted here: ask the Agent. Focus goes to the frame afterwards, so a second Backspace never deletes the frame.

## Move

With an element selected, press Alt+↑ or Alt+↓ (Option on macOS) in the frame or on the frame's title, or use the Inspector's **Move earlier** and **Move later** buttons. The element swaps places with the element next to it inside the same parent; comments and blank lines between them stay where they were, and nothing else in the file changes. The frame reloads, the element stays selected and focus stays where it was, so you can press the key again; Undo puts it back. A move never goes into another parent. It is refused when there is no element in that direction, when visible text sits between the two, and for the whole frame, `html`, `head`, `body`, an element whose end tag the file leaves out, a `script`, `style`, `title` or `textarea` neighbour, and an element a script created or copied: ask the Agent.

**Drag.** Press the selected element and drag it past 4 screen pixels (at any zoom); a line shows the edge of the sibling it would land next to, and releasing moves it there. The same rules apply as for the keys: the element stays in its parent, the siblings between shift one place, comments and blank lines between them stay where they were, and Undo puts it back. Esc, a lost pointer or a mode change cancels the drag, and the keys do nothing while it runs. A short press still just picks. The drag offers no place across visible text or an element it cannot move, and none that would leave the order unchanged. It is refused, with a note that points at Move earlier / Move later, when the page's CSS makes the visual order differ from the file's order (a reversed flex row or column, `order`, explicit grid placement, a column-flow or dense grid, absolute or fixed position, floats, a right-to-left row): a drop line there would show the wrong place. Move earlier and Move later are also the way to move without a pointer.

## What is not editable

Text is editable when the element holds plain text, or text with inline elements (links, bold, `<code>` and the like). Text mixed with a block element, an HTML comment, an SVG or an element a script made gets the Typography hint, as does text with inline elements inside a button or a form control, and text over 5,000 characters a hint to ask the Agent in place of Content; the style fields still work. A `style` attribute over 5,000 characters replaces the style fields with a hint. An element a script created or copied shows "Not editable": ask the Agent.

## Undo and Redo

**Undo** and **Redo** in the Inspector, or Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z from the panel (outside a text field or an open menu, thread or sheet) or the focused frame, step through your saves and your moves and resizes in the frame you last picked in or moved. In Interact and Comment mode the panel's keys step only when there is something to step; otherwise the editor gets them. A text step rewrites the file and reloads the frame; a move or resize step moves the frame back without a reload. History is 20 steps per frame, text and placement together, and each page keeps its own (the same frame id on two pages has two histories). It stays in memory until the panel closes, the workspace folders change or its page is deleted. An outside change (the Agent, an editor) clears only that kind of history: a changed file the text steps, a moved or resized frame the placement steps. After the panel reloads (for example when you switch to another tab and back) or you switch pages, Undo and Redo stay disabled until you pick an element in that frame again in Edit mode, or move or resize it.

## Edits and comments

A comment on an element you edited, or on an element that contains it, reads `stale` until the element is back as it was, for example after Undo. The panel numbers elements in its own copy only (`data-cd-src`); the file on disk, `read_artboard` and the export never get those tags.
