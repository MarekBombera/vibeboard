# Feature 13b: No focus stealing - Overview for review

Source of truth: `blueprint/history/features/13b-no-focus-stealing.md`. This file is the steering summary, not the build spec. Open in Markdown preview to render the diagrams.

## TL;DR

An Agent's write never brings the Vibeboard tab forward or moves the user's view. Today every
`set_artboard` (and `create_page`) leaves an `.ensure-panel` marker, and the watcher reveals the
existing panel, which jumps over the user's file or chat in that group. After 13b the marker opens
a panel only when none exists (beside the editor, without focus) and otherwise just refreshes. The
user finds new work through a stage chip with **Show**, dots on frame titles, a dot on the Pages
button and page row, and a badge on the Vibeboard activity-bar icon while the panel is not
visible.

## What you will see

- The Agent adds six frames while you type in a file: your tab stays in front, the caret keeps
  typing.
- Panel visible: new or changed frames get a purple dot on their title. If any is off screen, a
  chip at the bottom of the stage says `Agent added 6 frames` with **Show** (centres the newest,
  flashes its outline; press again for the next) and a close button.
- Dots clear once the frame is on screen while you are in the panel, or when Show lands on it.
- Changes on another page (any page file: frames, layout, comments): a dot on the Pages button and
  on that page's row.
- Panel hidden or closed: a badge on the Vibeboard activity-bar icon (pages with changes the panel
  has not shown). Those rows say `updated` in the sidebar's Pages list until the page is shown.
- No panel at all: the first Agent write opens it to the right, without focus (one split).

## Data flow

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP
  participant D as Disk
  participant W as Watcher (host)
  participant P as openArtboardPanel (host)
  participant S as Sidebar Pages view (host)
  participant C as Chrome
  A->>M: set_artboard
  M->>D: html + meta + manifest, then .ensure-panel (open page only, 13c)
  D-->>W: fs events, 200 ms debounce, settle
  W->>S: refreshSidebarPages (every settle)
  S->>D: readSidebarPages over listPages (updatedAt, openPageId)
  alt empty list or an error row
    S->>S: seen and badge unchanged
  else panel visible
    S->>S: nextPagesSeen, the open page counts as shown, no badge, other unseen rows stay updated
  else panel hidden or closed
    S->>S: seen frozen, pagesBadge sets TreeView.badge, unseen rows updated
  end
  W->>W: stepWatch markerChecked {exists, panelExists}
  alt marker and no panel (openPanel)
    W->>P: openArtboardPanel preserveFocus (Beside, no focus)
    P->>S: onViewState, refreshSidebarPages
  else marker and a panel exists (clearMarker)
    Note over W,P: no reveal, the tab stays where it is
  end
  W->>P: refreshPanel (when a panel exists)
  W->>D: delete .ensure-panel (marker path only)
  P->>C: canvas:updated {pageId, frames[hash], pages[updatedAt]} (unchanged message)
  C->>C: mergeCanvasFrames, then frameChanges on merged records (own saves, stale posts, unreadable frames never count)
  C->>C: title dots, chip if unseen work is off screen, page dots via unseenPageIds
  C->>C: save agentWork and seenPages to webview state
  Note over C: user presses Show
  C->>C: revealFrame, flashFrame, setStop, mark seen, focusStop(id, reveal false) when the chip is gone
  Note over P,S: panel becomes visible or hidden or closes
  P->>S: onViewState, refreshSidebarPages (visible clears the badge)
```

No host ↔ chrome or sidebar message changes: the chrome reads frame `hash` and `pages[].updatedAt`
it already gets; the badge is native (`TreeView.badge`).

## In / out at a glance

- In: the watcher guard, the chip (`ui/Toast.svelte`, reused by 13l / 13m), title dots
  (`ui/Dot.svelte`), the frame flash, page dots, the sidebar badge, one skill sentence, docs.
- Out: any MCP or message change, "Follow agent", keys for Show, telling Agent edits from hand
  edits, frame dots on a page first opened after its work happened.

## Locked in the spec

- One guard in the watcher (`stepWatch` gains `panelExists`, new effect `clearMarker`); user opens
  still reveal.
- "Agent work" is decided on the merged frame records, so your own edits, undo and a stale refresh
  never count.
- One shared pure module `agentWork.ts` for both the chrome dots and the host badge.
- Builds on 13g1's `revealFrame`, `setStop` and `focusStop(id, { reveal })`; adds the frame flash
  13g2 planned (`flashFrame`, `frameFlashOutline`).
- A failed, untrusted or empty page list never wipes or sets a "seen" baseline (chrome and host).
- The frame-seen state starts from `document.hasFocus()`; browser tests stub it to model blur.

## Decisions locked

All approved by Bombic as recommended (2026-12-06):

- **D15:** an Agent write never brings an existing panel forward; the first open with no panel goes beside the editor without focus (splits a single group once).
- **D18:** the view never moves by itself; only Show moves it. "Follow agent" is later.
- **13b-D1:** a dot clears when the frame is on screen while the panel has focus, or on Show.
- **13b-D2:** badge on the native Pages view while the panel is hidden or closed, counting pages with any change the panel has not shown; rows say `updated` until shown.
- **13b-D3:** any change not made in the panel counts as agent work (hand edits too).
- **13b-D4:** closing the chip hides it until the next change; dots stay.
- Built differently from the plan (recorded in the spec): `frameChanges` takes `adopted` (the records before the post), whose hashes overwrite the known ones first, so your own saves and their echo never count; the saved known hashes merge the records' current hashes, so an own edit survives a hidden-panel reload before its echo (F-323).

## Your actions

Pending — batched F5 on main, including the F-335 check (does VS Code or Cursor hand focus to the webview), the activity-bar badge and the tab-focus / editor-group checks.


VS Code and Cursor, six `set_artboard` calls while typing in a file: (a) panel in another group,
(b) panel hidden behind your file (badge, `open, updated`), (c) no panel (opens right, no focus),
(d) after 13c a `pageId` write to another page, (e) an artboard with `autofocus` and `focus()`,
(f) clicking into the panel clears on-screen dots.

## Done means

Landed on local main as one squash commit; `pnpm verify`, one full `pnpm test:browser` and `pnpm gallery` green; F-321 to F-340 closed (F-333 invalid); F5 pending.
