# Delete element (13m) - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13m-delete-element.md`. This file is the steering summary, not the build spec. Shipped 2026-12-08 on top of 13j (`c28b3bc`).

## TL;DR

In Edit mode, `Backspace` or `Delete` removes the selected element, and the inspector gets a Delete button. The element's own lines are cut from the frame's HTML through the same checked write as every other Edit change, so nothing else in the file moves and Undo puts it back. A toast says "Deleted section.hero" with an Undo button, and adds "· 2 comments lost their target" when that is true. No confirm dialog.

This changes the 0.4 rule "Edit never adds, removes or moves tags": Edit may now remove one whole element. It still never adds or moves tags (moving is 13n). The Notion 0.4 page is patched at `/complete`.

## What you will see

- Click an element in Edit, press `Backspace`: it is gone, the selection clears, focus is in the frame, and a toast offers Undo for 10 s (paused while you hover or focus it).
- The same key on the frame's title works when that frame holds the selection; focus then moves into the frame, so a second `Backspace` does nothing (it never deletes the frame). With focus in the inspector, toolbar or comments panel the keys never delete (D1); the inspector's trash button does.
- Selecting the whole frame (the page) and pressing `Backspace` shows "The whole frame cannot be deleted here. Use Delete Frame on its title." An element the editor cannot cut cleanly (an open `<li>`, a cut that would move other elements, a number a script changed) says "This element cannot be deleted here. Ask the Agent to remove it."
- Undo (toast, inspector or Cmd/Ctrl+Z) brings the element back, selects it, and pans to it if it is off-screen. Redo flashes the frame.
- The toast counts open comments on the deleted element or inside it. In the comments panel they show "target missing" (or "stale" when the selector now lands on other markup).

## In / out

In: the edit core's delete (with a tag check and a parent-aware structure check), the message variant, the comments count, one key row, the inspector button, the toast, undo/redo feedback, a guard against a design's script deleting on its own.
Out: moving or adding elements (13n), multi-select, deleting in Comment or Interact, any MCP tool or skill change, rewriting comment selectors, counting ancestor or sibling comments, a `deleted/` copy of the element, any `runtime.ts` change.

## Data flow (13m, as built)

```mermaid
sequenceDiagram
  actor U as User
  participant S as Design script (in the frame)
  participant F as Frame runtime
  participant C as Chrome (PageKeys, Stage, Inspector, EditState)
  participant H as Host (panelEdit)
  participant D as Disk (.vibeboard)
  alt key with focus in the frame (Edit)
    U->>F: Backspace / Delete
    F->>F: forwardKeys row element-delete, design blocked from the key
    F->>C: cd:key {key: 'element-delete'} over the key port its cd:ready transferred, only for a trusted keydown
    C->>C: handleFrameKey: sender holds focus, mode edit, no popover. Else dropped
  else key on the frame's title stop
    U->>C: Backspace / Delete (zone frame-stop, Edit pick in that frame; no pick: 13l frame-delete)
  else inspector Delete button
    U->>C: click trash
  end
  opt forged by a design script (even right after a real click)
    S->>C: window cd:key {key: 'element-delete'}, synthetic keydown, forged cd:ready with its own port (also after document.open, even in its first parse, or a blob: self-navigation)
    C->>C: window cd:key element-delete dropped; a synthetic key is not trusted; a forged cd:ready's port is ignored (only the cd:ready carrying the blob URL the chrome just loaded counts, even while the previous document spams during a reload)
  end
  C->>C: handleDelete: page pick, no number or shared number → refusal copy, nothing sent
  C->>C: drafts of the element end silently, picker.clearPick(), focus to the iframe, enqueueEdit
  C->>H: artboard:edit {requestId, pageId, frameId, sourceNumber, hash, field: 'delete', tagName}
  H->>D: readCommentsFile (any rejection: logged, no count)
  H->>D: editArtboard → removeElement, then updateArtboard {html, baseHash} under the lock
  alt conflict, busy, not-removable (unknown or shared number, tag mismatch, no own range, tree changed)
    H->>C: ui:error {requestId, message}
    C->>F: reloadFrame (inspector shows the copy, no toast)
  else written
    H->>H: recordEdit (one undo step), lostTargetCount on the pre-delete parse (over budget: no count)
    H->>C: artboard:edited {requestId, frameId, hash, generation, html, canUndo, canRedo, lostComments?}
    alt adopted
      C->>F: reloadFrame (numbers after the cut shifted)
      F->>C: cd:ready
      C->>F: cd:mode {edit}
    else a newer post won
      C->>C: no reload (that post already reloaded the frame)
    end
    C->>U: toast "Deleted section.hero" (+ "· N comments lost their target")
    D-->>H: watcher echo (200 ms)
    H->>C: canvas:updated (same hash: nothing reloads, toast stays)
    H->>C: comments:updated (targetMissing or stale on the lost comments)
  end
  U->>C: toast Undo, inspector Undo or Cmd/Ctrl+Z
  C->>H: artboard:history {requestId, pageId, frameId, step: 'undo'}
  H->>D: updateArtboard {html: base snapshot, baseHash} under the lock
  H->>C: artboard:edited {requestId, frameId, hash, generation, html, canUndo, canRedo}
  C->>C: toast closes (frame hash changed); adopted undo of the latest delete: pendingRepick
  C->>F: reloadFrame
  F->>C: cd:ready
  C->>F: cd:mode {edit}
  alt still Edit, live iframe, frame hash unchanged since the undo
    C->>F: cd:pick-source {sourceNumber}
    F->>C: cd:pick {..., edit, repost: false} (none or several matches: no answer)
    C->>C: select it; pan when its rect is off-screen
  else mode left, tile, page switched, hash moved on
    C->>C: latches dropped, no pick, no pan
  end
  U->>C: Redo
  C->>H: artboard:history {step: 'redo'}
  H->>C: artboard:edited (hash equals the delete's)
  C->>C: flashFrame, revealFrame when off-screen (the toast does not reopen)
```

- A forwarded delete acts only from the frame holding focus and only on that frame's pick, and it arrives only over a private channel the chrome hands the frame, sent only for a real key press; a design's script cannot delete with messages or synthetic keys, even right after a click. Known ceiling: a design that rewrites the frame's own built-in prototypes could still get through.
- The host refuses a delete whose tag no longer matches the pick's, and one that would move any other element to a new parent.
- A delete or edit queued against the pre-delete document is dropped (document version changed), never sent with a stale number.
- The toast closes when the frame changes again (any edit, step or outside write), and its Undo is sent only while the frame still holds the delete's version (a field saved on blur by the same click goes first; then the Undo says "Not undone: the frame changed after the delete."), so it never undoes anything but the delete.

## Locked decisions

- `artboard:edit` gets a third strict variant `field: 'delete'` with the pick's `tagName`; no new request type. The delete is one undo step in the shipped history.
- Range: start tag through end tag; a void or self-closing foreign element is its start tag; anything with an implied end tag is refused. When the element stood alone on its line (not inside `pre`), that line goes too, CRLF included.
- `html`, `head`, `body` are refused; the page pick is refused in the chrome; a delete's unknown or shared number reads "cannot be deleted", not "cannot be edited".
- Comments: nothing is written to `comments.json`; the count is the deleted element and its descendants only; the shipped flags show the rest. A positional selector that now lands on a byte-identical sibling is a recorded limit.
- Keys: one new table row `element-delete`, frame-forwarded in Edit and matched on a stop; 13l's frame delete keeps its rule (a stop with no Edit pick).
- The element toast and its timer live in `EditState`, separate from the frame toast.
- User-facing strings say "frame" or "canvas", never "artboard" (13j is changing the vocabulary in parallel). The Runtime map edge and Message contract rows change, so the architecture diagram is re-rendered and reviewed in this item.

## Defaults Bombic kept

- Remove the element's own line too (chosen), or only the exact tag range?
- Resolved, ancestor and sibling comments are not counted in the toast's "lost their target".
- Identical-neighbour comments: recorded limit (chosen) rather than a stale flag.
- The empty stage viewport is not a delete zone; only the frame and its title stop are.
- Script-forged deletes: blocked by the user-activation check (chosen), with the ~5 s window as a recorded ceiling, rather than a runtime token (would need `runtime.ts`, 13j's file).
- After a delete focus goes into the frame, also from the title stop (chosen), so a double tap never deletes the frame.

## Your actions (F5, batched)

1. In Cursor, Edit mode: delete a section, a heading and a button from the keyboard alone; each comes back with the toast's Undo and with Cmd+Z. This also proves a real key reaches the chrome over the frame's key port.
2. Delete from the frame's title stop, then press `Backspace` again: the frame stays.
3. Focus an inspector select and press Backspace: nothing is deleted.
4. Diff the artboard file after a delete: only the element's lines are gone.

## Done means

`pnpm verify` green (architecture gate included), full `pnpm test:browser` green once, gallery reviewed, dual audit with no open P0-P2 findings, the F5 checks above, and the Notion 0.4 page carrying the new own-edit rule.
