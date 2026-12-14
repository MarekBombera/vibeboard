---
title: Comments
description: 'Pick an element, write a comment, send it to the agent and mark it done, with the keys, the details and what the agent does.'
sidebar:
  order: 3
---

This page shows how to leave comments on a design and hand them to your agent to fix.

## Comment on a design

1. **Pick.** Press `C`, or choose **Comment** in the toolbar, and click an element. Click empty space to comment on the whole frame.
2. **Write.** Type your comment and press Enter. Its pin follows the element.
3. **Send.** **Copy for Agent** copies one comment. **Copy N open comments for Agent** copies all the open ones. Paste them into your agent's chat.
4. **Done.** The agent changes the design and resolves the comment with a one-line reply in the thread.

![The Vibeboard panel with a landing page frame with numbered comment pins, and the Comments panel listing five open comments, one with an agent reply, each with Reply, Resolve and Copy for Agent buttons](../../../media/screenshot-comments.png)

## Keys and details

- The hover outline shows what a click will target. Alt+click or ↑ picks the parent, ↓ the child.
- Links and buttons in the design don't fire in Comment mode.
- In the comment popover, Shift+Enter adds a new line and Esc cancels.
- **Comments** in the toolbar opens the Comments panel. There you can Reply, Resolve and Reopen, and click a comment's target to jump to its pin.

## Where comments are stored

Comments are saved to `.vibeboard/pages/<pageId>/comments.json`. Comments you copy for the agent are marked `sent`.

## Comments after an edit

A comment on an element you edited in Edit mode, or on an element that contains it, reads `stale` until the element is back as it was, for example after Undo.

## What the agent does

The agent calls `get_comment` to read the comment. It then changes the target with `edit_artboard`, using the comment's `source` as its `find` when the `sourceCount` is 1, and passes `resolve`, which resolves the comment in the same call. `resolve_comment` covers the rest: a fix on another frame, or a comment an earlier edit already fixed.
