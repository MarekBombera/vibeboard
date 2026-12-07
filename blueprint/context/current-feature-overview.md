# Side panels (13k) - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13k-side-panels.md`. This file is the steering summary, not the build spec.

## TL;DR

Shipped 2026-12-07 (LT-5, LT-6). The comments panel and the inspector are one family that fits the screen. The toolbar toggle reads "Comments" with its count; both panels share one header with a close button whose tooltip names its key; both get a resize handle on their inner edge, usable by mouse and keyboard; the canvas keeps at least 320 px while the panels can stay at their minimums; each panel's width is kept while the Vibeboard tab stays open. Chrome only: no message, disk, MCP or CSP change. `pnpm verify` 1314 passed; full `pnpm test:browser` 347 passed; gallery reviewed; `/audit current` passed (three P3s fixed).

## What you will see

- Toolbar: `[comments icon] Comments 3` instead of a bare icon with a badge.
- Comments panel header: "COMMENTS", the open / sent / resolved line, an × "Close comments (⇧C)". Closing puts focus on the canvas.
- Inspector header: "INSPECTOR", Undo / Redo / parent / child, an × "Close inspector (E)", then `Frame › tag`. Closing leaves Edit. At its narrowest the title ellipsizes; the buttons stay.
- A thin handle just inside each panel's left edge: drag it; or Tab to it and use ← / → (8 px, Shift 64 px), Home / End (narrowest / widest); double-click resets. A plain click changes nothing.
- Narrow window: the comments panel shrinks first, then the inspector, so the canvas keeps 320 px; neither panel goes below its minimum. Widen the window again and the panels return to the widths you chose.
- Widths come back after the tab is hidden or reloaded, and on every page; closing the tab forgets them.

## Scope at a glance

- **In:** labelled toggle (the count badge moves from `IconButton` to `Button`); shared `PanelHeader` and `ResizeHandle` primitives; one pure width rule (`panelWidths.ts`); widths in webview state; two key-table rows (also in the `?` sheet); `PageKeys.toggleCommentsPanel` shared by `Shift+C` and the close button; gallery shots; docs, plus the plan's 13k line and D6 note at `/complete`.
- **Out:** any MCP, disk, host-message or CSP change; widths across a tab close (host `globalState`); the agent skill; collapsing or docking panels; palette commands (13g2); new Escape rungs.

## Data flow (built, 13k, chrome only)

```mermaid
flowchart LR
  U[User] -->|"pointerdown / move / up"| H[ResizeHandle<br/>owns pointer capture]
  U -->|"keydown on handle"| H
  H -->|"onDragStart(x), onDragMove(x)"| S[PanelWidthsState<br/>created once by App]
  H -->|"onDragEnd()"| S
  H -->|"onDragCancel(): pointercancel,<br/>lost capture, unmount mid-drag"| S
  H -->|"ondblclick → reset(panel)"| S
  H -->|"onkeydown → handleKey: matchHandleKey"| S
  S -.->|"no match: key not prevented"| K[PageKeys dispatcher<br/>E, Shift+C, ?]
  W[".workspace attachment<br/>clientWidth + ResizeObserver"] -->|workspace| S
  S -->|"fitted(): fitPanels with drag width<br/>stage ≥ 320, comments yields first"| P[CommentsPanel / Inspector<br/>style:width]
  P --> V["Stage ResizeObserver →<br/>canvas.handleViewportSize"]
  S -->|"savePanelWidths → setState<br/>(key step, reset, drag end that moved)"| WS[(webview state<br/>panelWidths)]
  WS -->|"readSavedPanelWidths on load"| S
  C[PanelHeader close] -->|"comments: toggleCommentsPanel"| K
  C -->|"inspector: handleChooseMode('interact')"| M[CommentPicker]
```

No arrow crosses into the host, the MCP server or disk. A click without movement and a cancelled drag write nothing; a window resize never writes.

## Decisions (approved by Bombic 2026-12-07)

- **D1.** Widths live in webview state only: survive hide, reload and page switches; lost when the tab closes. The plan's D6 (host `globalState`) is not built; the plan is patched at `/complete`.
- **D2. Limits.** Comments 280 / 320 / 640 px, inspector 240 / 296 / 480 px (min / default / max); steps 8 and 64 px.
- **D3. Too narrow for both** (under ~840 px): both panels stay at their minimum and the canvas goes below 320; no auto-close. Narrower than the two minimums, the right edge clips.
- **D4.** Handle keys listed in the `?` sheet.

## Your actions

- F5 (batched with the other 0.5.2 checks): drag a handle across a live frame in Cursor; widths survive hiding the panel tab and a webview reload; the close tooltips show the right key on your OS.

## Done means

- `sidePanels.spec.ts` (handles by key and drag, stage floor, yielding, persistence, headers, close focus) and the gallery shots pass; `pnpm verify` green.
