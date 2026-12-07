# Feature 13l: Frame rename and delete - Overview for review

Source of truth: `blueprint/history/features/13l-frame-rename-and-delete.md`. This file is the steering summary, not the build spec.

## TL;DR

The user and the agent can tidy a canvas. Rename a frame with `F2` or a double-click on its title; delete it with `Backspace` / `Delete` on its focused title or the right-click menu; an Undo toast puts it back exactly. The agent gets `delete_artboard`. Nothing is ever destroyed: a delete moves the files to `.vibeboard/deleted/`, and a restore never overwrites an existing artboard.

## What you will see

- A frame title turns into a text field on `F2` or double-click. Enter or clicking away saves; Escape cancels and sends nothing. A bad name shows an error under the field.
- `Delete` on a focused title (or right-click → Delete Frame) removes the frame. A toast says `Deleted "Hero v2"` with **Undo**, next to the agent chip if that is showing. Tab reaches it after the frame and its pins. It stays 10 s, longer while you hover or focus it; Escape closes it.
- Undo brings back the HTML, its place, width, group, label, active state and comments, and puts focus back on the frame.
- If the agent changed the frame since you last saw it, the delete is refused: "This frame changed since you last saw it. Nothing was deleted."
- Right-click a frame title: Rename Frame, Delete Frame (native menu, no Cut / Copy / Paste).
- The `?` sheet and the title's tooltip list `F2` and `Delete`.

## In / out of scope

- **In:** disk delete and restore, `delete_artboard` (with 13c's `pageId`), three panel requests, the native title menu, two key-table rows, the Undo toast on 13b's toast, skill and docs.
- **Out:** restore after the toast, a trash view, an agent restore tool, agent-delete awareness (13b), renaming ids or meta titles, duplicate and move (0.6), element delete (13m).

## Key loop

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome (Stage, FrameActions, Toast)
  participant H as Host (panelFrames, refreshPanel, frameTitleMenu)
  participant D as .vibeboard/
  participant M as MCP process
  participant A as Agent
  Note over C,H: One frame request in flight, every other entry point is a no-op meanwhile. Each answer is frame:saved or ui:error, then refreshPanel.
  alt rename
    U->>C: F2 or double-click on a frame title, type, Enter or blur (window focused)
    C->>H: frame:rename {requestId, pageId, id, label}
    H->>D: resolveRequestedPage, parsePageTitle, placeFrame label under .lock (HTML re-checked inside)
    H->>C: frame:saved {requestId}, field closes, label set at once. Or ui:error {requestId, message} under the field
  else delete
    U->>C: Backspace or Delete on the frame stop (not with an Edit pick)
    C->>H: frame:delete {requestId, pageId, id, hash (omitted when the posted hash is empty)}
    H->>D: deleteArtboard under .lock. Reads first: HTML and hash compare, canvas.json strict, next active id. Then deleted/frame-page-stamp-id/ with frame.json, move the HTML (commit). Then meta, canvas entry, manifest active (logged on failure)
    alt hash differs, id gone, corrupt canvas, busy
      H->>C: ui:error {requestId, message}, shown in the toast
    else moved
      H->>H: forgetHistory for that frame
      H->>C: frame:saved {requestId, deletionId}
      C->>U: toast Deleted label, Undo
    end
  end
  H->>C: canvas:updated (frame gone or renamed), comments:updated (its comments flagged frame missing)
  C->>C: an id left the frames: its rename field and pick close, the stop moves on
  opt Undo in the toast
    U->>C: Tab to Undo, Enter
    C->>H: frame:restore {requestId, pageId, deletionId}
    H->>D: restoreArtboard under .lock. Checks: name and frame.json agree, regular files, page exists, id free. Copy the HTML no-clobber (commit), then meta, canvas entry at its old index, active, remove the bundle
    H->>C: frame:saved {requestId} or ui:error (exists again, page gone, cannot restore)
    C->>C: after canvas:updated lists the frame, it becomes the stop and takes focus
  end
  opt right-click a frame title
    U->>H: native menu Rename Frame or Delete Frame (webview/context, frameTitle section, context frameId and pageId)
    H->>C: frame:action {pageId, frameId, action}, posted only while the chrome is ready
    C->>C: dropped for another page or a missing frame, else the same flow as F2 or Delete
  end
  A->>M: delete_artboard {artboardId, pageId}
  M->>D: runOnPage, deleteArtboard under .lock, no base, no .ensure-panel
  M-->>A: {artboardId, deletedTo, activeArtboardId, page} or ARTBOARD_NOT_FOUND
  D-->>H: watcher (200 ms), refreshPanel
  H->>C: canvas:updated without the frame. A later panel edit on it answers the no-longer-exists copy.
```

## Decisions locked (approved by Bombic 2026-12-06)

- **D1** Rename changes the frame's label only, not the artboard id or its stored title.
- **D2** A deleted frame's comments stay where they are, flagged frame missing, and come back on Undo.
- **D3** The title menu is the editor's native right-click menu (the Cursor check is in the pending F5).
- **D4** The Undo toast reuses 13b's toast unchanged, beside 13b's chip; 13l owns its timer, Escape and "Restoring…".
- **D5** The rename field saves on blur.
- **D6** The agent's delete takes no base and agents get no restore tool.
- **D7** Undo lasts as long as the toast and restores everything including the active frame; deleting a page's last frame is allowed.

## Your actions

Batched F5 on main (pending): right-click a frame title shows only Rename Frame and Delete Frame, and each reaches the panel; `F2` and `Delete` / `Backspace` work inside Cursor; Undo restores place, label and active state; an agent `delete_artboard` drops the frame from an open panel; an inspector edit in flight on a deleted frame answers "no longer exists".

## Done means

`pnpm verify` and a full `pnpm test:browser` green on the merged tree; the six F5 checks above pass.
