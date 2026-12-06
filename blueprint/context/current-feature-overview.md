# Stale artboard recovery (13h) - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13h-stale-artboard-recovery.md`. Shipped 2026-12-06; this file is the steering summary, not the build spec.

## TL;DR

LT-3: a comment failed with "the artboard changed" and only closing the panel fixed it. The cause
is reproduced: the comment popover remembers the frame version from the moment you clicked the
element. If the Agent rewrites that frame while you type, every Add (and every retry, even after a
tab switch) sends the old version and is refused. 13h makes the popover notice at once ("This frame
was updated while you were commenting. It is current now and your text is kept: click the element
again."), compares the file hash as well as the version on the host, reloads the panel from disk when
the host still refuses, and adds **Vibeboard: Reload from Disk** (palette, and a button in that
refusal) that re-reads the page and reloads every frame.

## What you will see

- Typing a comment while the Agent edits that frame: the popover says the frame was updated, Add
  is disabled, your text stays. Click the element once, press Enter: the comment is added.
- If the host still finds the pick out of date (the panel was behind disk): the same message, a
  **Reload from disk** button, and every frame reloads from disk by itself.
- Command Palette: **Vibeboard: Reload from Disk**. With the panel open it reloads every frame in
  place (comment text, view and undo stay; an unsaved inspector edit on a reloaded frame is
  dropped, as on an Agent write); with no panel it opens one (Open Artboard).

## Scope at a glance

- In: draft hash and the outdated rule, `addComment` hash compare, the `PICK_OUTDATED` answer with
  a reload action and a refresh, Reload from Disk (command, popover button, frame reload), README,
  CHANGELOG, system map, architecture review.
- Out: watcher changes (the missed-refresh theory has no evidence), a toolbar button, keeping the
  target through a frame change, MCP tools and the Agent skill, 13g's keys, 13i's `Field`.

## Root cause

- Proven by a harness probe: the draft pins `generation` at pick time; retries and a tab switch
  (the draft is saved in webview state) keep sending it; only a new click or closing the panel ends
  it.
- Hypotheses, not proven: a missed watcher refresh (H1), `isStalePreWrite` keeping a record after
  an outside revert (H2). Reload from Disk recovers from both.

## Data flow (13h, as built, on top of the shipped 8f1 flow)

```mermaid
sequenceDiagram
  participant U as User
  participant C as Chrome (CommentPicker, CommentPopover)
  participant H as Host (panelComments, refreshPanel, outbox)
  participant D as Disk (.vibeboard, open page)
  U->>C: click element in Comment mode
  Note over C: draft keeps generation and hash of the frame record
  D-->>H: watcher (Agent wrote the frame)
  H->>C: canvas:updated (frame at new generation and hash)
  Note over C: draft outdated. Copy shown, Add disabled, text kept
  alt user clicks the element again
    U->>C: click element
    C->>H: comment:create {..., generation, hash, body}
    H->>D: addComment (generation and hash match)
    H->>C: comment:added {requestId}
  else disk ahead of the panel (missed or in-flight refresh)
    C->>H: comment:create {..., generation, hash, body}
    H->>D: addComment refuses PICK_OUTDATED, writes nothing
    H->>C: ui:error {requestId, message, action reload}
    Note over C: copy and Reload from disk button, text kept
    H->>D: refreshPanel reload, reads the open page
    H->>C: canvas:updated {..., reload true}
  end
  alt Reload from disk (popover button, after a PICK_OUTDATED answer)
    U->>C: click Reload from disk
    C->>H: panel:reload
  else Vibeboard Reload from Disk (palette)
    U->>H: command vibeboard.reloadFromDisk
  end
  H->>D: refreshPanel reload, reads the open page
  H->>C: canvas:updated {..., reload true}
  Note over C: every frame iframe reloads, replacedHashes dropped, draft text kept
```

## Decisions (approved 2026-12-06 15:34 as recommended)

- D4: fix the cause, hash compare, refresh on `PICK_OUTDATED`; Reload from disk as a palette command
  and an action in the message, no toolbar button. Recommend approve.
- 13h-D1: the fixed cause is the chrome draft, not the watcher. Recommend approve.
- 13h-D2: Reload from Disk with no panel open runs Open Artboard (which can create `.vibeboard/`
  in a fresh folder). Recommend.
- 13h-D3: reload frames in place, keep the webview (comment text, view, undo survive; an unsaved
  inspector edit on a reloaded frame is dropped). Recommend.

## Parallel lanes

Shared with 13g (land 13g first): `package.json`, `commandIds.ts`, `extension.ts`, README command
table, CHANGELOG, `openArtboardPanel.ts`, both message schemas, `hostBridge.svelte.ts`,
`frameMessages.test.ts`, the comment popover files, `editState.svelte.ts`, rules 05 and 08, the
system map and the architecture diagram (a `stamp.json` conflict is re-rendered, never merged). 13h owns `vibeboard.reloadFromDisk`. Shared with 13i:
CHANGELOG (and rule 08 or `editState.svelte.ts` only if 13i's fix lands there).

## Your actions (F5 — pending, batched on main)

Have the Agent rewrite a frame while you type a comment on it; click the element once and press
Enter. Run **Vibeboard: Reload from Disk** with the panel open and with it closed.
