# Frame targeting (13f2) - Overview for review

Source of truth: `blueprint/history/features/13f2-frame-targeting.md`. This file is the steering summary, not the build spec.

## TL;DR

The agent edits the frame you meant. Your own click, Enter or pick makes a frame the active one, and the agent sees that you set it (`activeSetBy: "user"`). You can copy a frame reference into chat. Labels follow titles until someone renames them by hand. The toolbar names the active frame by its label.

## What you will see

- Click a frame title, press Enter on it, or pick an element in Edit or Comment: the toolbar switches to that frame's label. A drag, a resize handle, a right-click or a macOS Ctrl+click does not.
- Hover the toolbar label: `id <id> · gen <N>`. Screen readers hear the same facts.
- Right-click a frame title: **Copy Frame Reference** copies `frame "Pricing v3" (id pricing-v3, page "Marketing")`.
- Say "change this one" to the agent: it edits the frame you set last. With no user-set frame it matches by label, and asks when two labels are close.

## Key loop

```mermaid
sequenceDiagram
  actor U as User
  participant C as Chrome (webview)
  participant H as Extension host
  participant D as .vibeboard/ disk
  participant A as Agent (MCP)
  U->>C: click title / Enter / new pick
  C->>H: frame:activate {pageId, id} (no answer)
  H->>D: setActiveArtboard setBy user (under lock; skip if unchanged)
  H->>C: canvas:updated (only when the manifest changed)
  C->>U: toolbar shows the frame label
  A->>D: list_artboards / read_artboard
  D-->>A: activeSetBy user, agent or null
  A->>D: update_artboard {title}
  D-->>A: label (renamed while it still matched the old title)
```

## Decisions locked

- `activeSetBy` is an optional manifest key; old manifests read as `"agent"` when an active frame exists. Only the user's targeting writes `"user"`; create, delete, restore and export write `"agent"` (export keeps the stored value when it keeps the id).
- `set_active_artboard` now takes the workspace lock (it can answer `WORKSPACE_BUSY`), re-checks the frame exists, and writes nothing when nothing changed.
- The chrome posts on every activation; the host's compare under the lock is the only dedup. A failure is only logged: the toolbar just doesn't change.
- An arrow-key step inside a frame is the user moving their pick, so it activates. The panel's Parent / Child buttons do not.
- The copied reference JSON-quotes both the label and the page title.

## Out of scope

Go to, `N` / `Shift+N` and Tab focus don't set the active frame. No palette command or key for Copy Frame Reference. No "who set it" UI. Title styling (13j).

## Glossary

| Term | Why it exists |
|---|---|
| Active artboard | The one frame the agent treats as "this one" |
| `activeSetBy` | Tells the agent whether the user or an agent picked the active frame |
| Label | The frame's visible name on the canvas; follows the title until renamed by hand |
| `frame:activate` | The panel's one-way message telling the host the user targeted a frame |

## Your actions (F5, batched)

1. Click a frame title: the toolbar changes, and `list_artboards` from the agent shows `activeSetBy: "user"`.
2. Copy Frame Reference, then paste it: the text matches.
3. macOS Ctrl+click a title: the menu opens and the toolbar does not change.
4. Live checks: the agent made v5, you click v3 and say "change the heading here", and the agent edits v3. With "Pricing v3" and "Pricing v3 / Empty" and no user-set frame, "edit pricing v3" hits the right id or the agent asks.

## Done means

`pnpm verify` green (1381 tests), full `pnpm test:browser` green (369), gallery green, dual audit plus fresh re-review with no open P0-P2 findings, and the F5 checks above passing in Cursor.
