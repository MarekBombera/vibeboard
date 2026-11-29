# Fix: Frames flash as provisional white boxes - Overview for review

Source of truth: `blueprint/history/fixes/frames-flash-as-provisional-white-boxes-on-page-open.md`. This file is the steering summary, not the build spec.

## TL;DR

Every page mount starts each frame at 800 px with a white iframe, then resizes it when the frame
reports its height. The fix does two things:

- It remembers measured heights per page in webview state, each with the content hash and width it
  was measured at (safe `Map`s, frozen runaway heights never saved), and seeds one into a new frame
  record only for unchanged content at the same width (within 1 px).
- It keeps each iframe frame, and its pins, transparent until the first height report, then fades
  it in over 120 ms. A 2 s safety reveal covers a frame that never reports.

Chrome webview only. No host, MCP or disk change; `cd:frame-height` gains `width` (the width
the frame measured at).

## Key loop

```mermaid
sequenceDiagram
  participant State as webview state
  participant Chrome as chrome (CanvasState + Stage)
  participant Frame as artboard iframe
  Chrome->>State: readSavedFrameHeights(pageId) on mount
  Chrome->>Chrome: new record: measuredHeight = seed ?? 800, heightReported false
  Note over Chrome: Stage: not revealed, so frame and its pins at opacity 0
  Chrome->>Frame: blob document loads (transparent, still renders)
  Frame->>Chrome: cd:frame-height {height, width}
  Chrome->>Chrome: applyFrameHeight, heightReported true: fade in (120 ms)
  Chrome->>State: saveFrameHeights(pageId, frameHeightsToSave) if changed
```

## What you will see

- Revisit a page, or come back to the panel tab: frames fade in at their final size, with pins,
  and nothing jumps.
- First visit: frames fade in one by one as they load, with no white placeholder boxes. The fit
  may still use 800 px heights (out of scope).
- Edits reload a frame without hiding it. Under reduced motion, frames appear without the fade.

## Risks

- A frame that never reports stays transparent for 2 s, then shows as it does today.
- Browser tests click by coordinates, so `untilHeightReported` now also waits for the reveal, and
  failing tests get that wait added.
- Cursor F5 check passed (Bombic, 2026-11-29): no white boxes, reveals well under 2 s.
