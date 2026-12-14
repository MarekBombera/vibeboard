# 15a: Reorder tooltips, drag and drop - Overview for review

Source of truth: `blueprint/history/features/15a-reorder-tooltips-drag-and-drop.md`. This file is the
steering summary, not the build spec.

## TL;DR

Move earlier and Move later show what they do and their shortcut after 500 ms of hover or keyboard
focus. Drag to reorder was confirmed in Cursor.

## What you will see

- A small tooltip under the button.
- It goes away when you leave, click, tab away, switch window or press Escape.

## Decisions locked

- An opt-in on `IconButton`; other buttons keep the native title.
- Placed with CSS anchor positioning, like the colour picker.
- Escape hides the tooltip and still deselects.

## Out of scope

- Tooltips on other buttons, a hoverable tooltip, any change to drag.

## Done means

F5 passed (2026-12-14). Open lead: F-555, a Tab-focused tooltip may return after an app switch.
