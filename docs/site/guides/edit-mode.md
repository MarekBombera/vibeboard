---
title: Edit mode
description: 'Pick an element, change it in the Inspector, edit text, move or delete it and undo, with the rules for what a save writes and what is not editable.'
sidebar:
  order: 4
---

This page shows how to change a design yourself in Edit mode: the short version first, then every field, rule and edge case.

![Edit mode with a headline selected and the Inspector showing its text, appearance, spacing and border fields](../../../media/screenshot-edit.png)

## The short version

Choose **Edit** in the toolbar and click an element. The Inspector shows the sections that fit it, and each save writes only what you changed to the frame's file.

| Section        | What you can change                                                         |
| -------------- | --------------------------------------------------------------------------- |
| **Text**       | Content, size, colour, weight, style, alignment, leading, tracking and case |
| **Appearance** | Background, radius, overflow and opacity                                    |
| **Spacing**    | Padding, margin and gap                                                     |
| **Border**     | Width, style and colour                                                     |

- **Type in place.** Double-click any text in a frame to type where it sits, links and bold included. Enter or clicking away saves only the words you changed; Esc cancels.
- **Delete.** Backspace or Delete, or the Inspector's **Delete element**, removes the selected element, with an **Undo** toast.
- **Move.** Alt+↑ / Alt+↓ (Option on macOS), or the Inspector's **Move earlier** / **Move later**, moves the selected element one place among its siblings. It stays selected. You can also drag the selected element anywhere among its siblings: a line shows where it lands, and Undo puts it back.
- **Undo.** **Undo** and **Redo** are in the Inspector, or press Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z. Each frame keeps 20 steps, shared with that frame's moves and resizes.

## Keys

The sections below give each key in context. In short:

- `E` switches to Edit, and back to Interact.
- Enter on a frame picks its first element.
- Alt+click or ↑ picks the parent, ↓ the child. ← and → pick the previous and next sibling.
- Double-click text to type in place. Enter saves; Esc cancels. Shift+Enter does nothing.
- Backspace or Delete deletes the selected element.
- Alt+↑ / Alt+↓ (Option on macOS) moves the selected element one place among its siblings.
- Cmd/Ctrl+Z undoes and Cmd/Ctrl+Shift+Z redoes.
- Esc ends typing in place first, then deselects the element. With nothing selected, it goes back to Interact. In a field, it drops the unsaved change; during a drag, it cancels the drag.
- `?` shows every shortcut.

## Start editing

Pick **Edit** in the toolbar's mode switch, or press `E`. Press `E` again to go back to Interact. Then click an element, or press Enter on a frame to pick its first element.

Esc ends typing in place first, then deselects the element. With nothing selected, Esc goes back to Interact. Press `?` for every shortcut.

## Picking an element

As in Comment mode, links and buttons don't fire.

- Alt+click or ↑ picks the parent, ↓ the child. With nothing to step back down to, ↓ picks the first child.
- ← and → pick the previous and next sibling.
- The Inspector's arrow buttons do the same.
- Clicking empty space in a frame selects its `body`.

## Inspector sections

- **Text**: **Content**, **Size**, **Color**, **Weight**, **Text style** (Italic, Underline, Strikethrough), **Align** (left, center, right, justify), **Leading**, **Tracking** and **Case**.
  - A sentence with links, bold, `<code>` or other inline elements gets an **Edit text** button in place of the Content box (see [Editing text](#editing-text)).
  - An element that mixes text with a block element, an HTML comment, an SVG or an element a script made gets **Typography** instead: the same fields without Content, and a hint to ask the agent.
- **Appearance**: **Background**, **Radius**, **Overflow** and **Opacity**.
- **Spacing**: **Padding** and **Margin**, each one shorthand box, and **Gap** when the element is a flex or grid container (or already has a gap).
- **Border**: **Width**, **Style** and **Color** when the element has a border. Otherwise **Add border**, which saves `1px` `solid`; the colour stays the text colour.

An element that holds only other elements, an `img` and the like get Appearance, Spacing and Border only.

## Editing text

Double-click text in a frame, or press **Edit text** in the Inspector, and type where the text sits. With **Edit text**, the cursor starts at the end of the text. A double-click on the words of a link or a bold phrase edits the whole sentence around it.

- Enter or clicking away saves. Esc cancels and puts the text back.
- Links, bold and the other inline tags stay exactly as they are in the file. Only the words between and inside them change, and only the words you changed are rewritten.
- Deleting all of a link's or a bold phrase's text removes that element. The frame reloads; Undo brings it back.
- Pasted text arrives as plain text.
- Text that grows past 5,000 characters goes back to how it was, unsaved.
- No shortcut makes new bold, links or line breaks. Shift+Enter does nothing.
- Text inside a button, a label or a form control is not typed in place. Use the Content box when it holds plain text.
- One save is one Undo step.

:::caution
If the agent writes the frame while you type, the frame reloads and your typing is lost.
:::

## Fields and saving

- A blue dot and full-strength text mark a value set on this element's `style` attribute. Grey text is the value the design's CSS computes.
- Text boxes (Content, the lengths, the colours) preview as you type and save on Enter or when the field loses focus. Esc drops the unsaved change and returns focus to the frame. An empty style box removes the declaration.
- A colour field pairs its text box with a picker that saves when you release it.
- Selects (Weight, Case, Overflow, border Style) and the Text style and Align toggles save on click, a select as soon as you choose. They always show the computed value.
- Each section's **Reset** removes every value of that section from the `style` attribute in one save (one Undo step). It is greyed out when nothing is set.

## Values

- A bare number gets `px` in a length (Size, Tracking, Radius, Padding, Margin, Gap, border Width). A value the browser ignores (`abc`) is saved as typed.
- Colours take a hex such as `#1a2b3c`, or `transparent`.
- Opacity takes a number from 0 to 1. Leading takes a number such as `1.5`, or a length.
- A refused value, or one over 200 characters, shows an error under its field and is not saved.

## What a save writes

Every save goes to the frame's file, `.vibeboard/pages/<pageId>/artboards/<id>.html`, and changes only what you did:

- A text or style save writes only that element's text, or the properties it changed in its `style` attribute.
- A delete removes that element's source, and its own line when it stood alone on it.
- A move re-orders that element's source among its siblings'.

A shorthand box replaces its longhands (`padding-left` and so on), and Reset on Border also removes a `border` shorthand. Reset never removes an inline `font`, `text-decoration` or `background` shorthand: ask the agent.

Your own text or style save does not reload the frame. A delete or a move does.

## Delete

With an element selected, press Backspace or Delete in the frame or on the frame's title, or use the Inspector's **Delete element** button. The element is removed from the file with everything inside it. Nothing else changes, and there is no confirm.

A toast names what went (for example "Deleted section.hero"), says when comments lost their target, and offers **Undo**. It closes after 10 seconds, on Esc inside it, or when the frame changes again. Undo (the toast, the Inspector or Cmd/Ctrl+Z) restores the element, selects it again and scrolls the canvas to it.

These can't be deleted here; ask the agent:

- the whole frame (the page pick), `html`, `head` and `body`,
- an element whose end tag the file leaves out (an open `<li>` or `<p>`),
- an element a script created or copied.

Focus goes to the frame afterwards, so a second Backspace never deletes the frame.

## Move

With an element selected, press Alt+↑ or Alt+↓ (Option on macOS) in the frame or on the frame's title, or use the Inspector's **Move earlier** and **Move later** buttons. The element swaps places with the element next to it inside the same parent. Comments and blank lines between them stay where they were, and nothing else in the file changes. The frame reloads, the element stays selected and focus stays where it was, so you can press the key again. Undo puts it back.

A move never goes into another parent. It is refused:

- when there is no element in that direction,
- when visible text sits between the two,
- for the whole frame, `html`, `head`, `body` and an element whose end tag the file leaves out,
- next to a `script`, `style`, `title` or `textarea`,
- for an element a script created or copied: ask the agent.

### Drag

Press the selected element and drag it past 4 screen pixels, at any zoom. A line shows the edge of the sibling it would land next to, and releasing moves it there. The same rules apply as for the keys: the element stays in its parent, the siblings between shift one place, comments and blank lines between them stay where they were, and Undo puts it back.

- Esc, a lost pointer or a mode change cancels the drag, and the keys do nothing while it runs.
- A short press still just picks.
- The drag offers no place across visible text or an element it cannot move, and none that would leave the order unchanged.

The drag is refused, with a note that points at **Move earlier** / **Move later**, when the page's CSS makes the visual order differ from the file's order: a reversed flex row or column, `order`, explicit grid placement, a column-flow or dense grid, absolute or fixed position, floats, or a right-to-left row. A drop line there would show the wrong place. **Move earlier** and **Move later** are also the way to move without a pointer.

## What is not editable

Text is editable when the element holds plain text, or text with inline elements (links, bold, `<code>` and the like).

- Text mixed with a block element, an HTML comment, an SVG or an element a script made gets the Typography hint. So does text with inline elements inside a button or a form control. The style fields still work.
- Text over 5,000 characters gets a hint to ask the agent in place of Content.
- A `style` attribute over 5,000 characters replaces the style fields with a hint.
- An element a script created or copied shows "Not editable": ask the agent.

## Undo and Redo

Use **Undo** and **Redo** in the Inspector, or Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z from the panel or the focused frame. In the panel the keys work outside a text field or an open menu, thread or sheet. They step through your saves, moves and resizes in the frame you last picked in or moved.

- In Interact and Comment mode, the panel's keys step only when there is something to step; otherwise the editor gets them.
- A text step rewrites the file and reloads the frame. A move or resize step moves the frame back without a reload.
- History is 20 steps per frame, text and placement together. Each page keeps its own, so the same frame id on two pages has two histories.
- History stays in memory until the panel closes, the workspace folders change or its page is deleted.
- An outside change (the agent, an editor) clears only that kind of history: a changed file clears the text steps, a moved or resized frame the placement steps.
- After the panel reloads (for example when you switch to another tab and back) or you switch pages, Undo and Redo stay disabled until you pick an element in that frame again in Edit mode, or move or resize it.

## Edits and comments

A comment on an element you edited, or on an element that contains it, reads `stale` until the element is back as it was, for example after Undo. The panel's own element numbering never reaches the file on disk, `read_artboard` or the export.
