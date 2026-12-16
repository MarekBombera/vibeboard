# Feature 15g1: Embedded images - Overview for review

Source of truth: `blueprint/history/features/15g1-embedded-images.md`. This file is the steering summary, not the build spec.

## TL;DR

Frames stop carrying base64 images. An agent write that adds a `data:image` over 8 KB gets a
warning; the new `extract_images` tool (the sixteenth) moves a frame's embedded images into
`.vibeboard/assets/` and rewrites the references, without the base64 passing through the agent.
Exports copy each frame's assets next to its `index.html`, and `canvas.html` inlines the images
(Chromium blocks `file://` images in its sandboxed preview frames), so handoffs show them.
Notion check: the landing frames drop about 114 K units each and the footer preview renders the
same. That check is the F5 step, still untested.

## System map

```mermaid
flowchart LR
  Agent -->|"set / update / edit_artboard"| MCP
  MCP -->|"embeddedImages warning (never an error)"| Agent
  Agent -->|"extract_images"| MCP
  MCP -->|"writeAsset (outside the lock)"| Assets[".vibeboard/assets/"]
  MCP -->|"rewriteArtboard (hash read, under the lock)"| HTML["artboard HTML"]
  Agent -->|"export_artboard"| MCP
  MCP -->|"readFrameAssets: one read per name, one parse per frame"| Assets
  MCP -->|"index.html, assets/ copies, canvas.html (images inlined)"| Handoff["handoff/exportId/"]
  HTML -->|"watcher, asset:read"| Panel["Panel frame (same picture)"]
```

## Key loop

```mermaid
sequenceDiagram
  participant Agent
  participant MCP as MCP server
  participant Disk as .vibeboard/
  Agent->>MCP: extract_images { artboardId, pageId }
  MCP->>Disk: read HTML + hash (no lock)
  Note over MCP: planImageExtraction: images, skips by reason
  MCP->>Disk: writeAsset per image: written / reused / conflict (name-conflict)
  MCP->>Disk: rewriteArtboard against the hash read
  alt HTML changed meanwhile
    MCP-->>Agent: conflict (HTML untouched, retry)
  else
    MCP-->>Agent: changed, extracted, skipped, path, page
  end
```

## What you will see

- An agent write that **adds** an image over 8 KB returns `embeddedImages: { count, images, next }`;
  `next` names `extract_images` with that frame's ids. The write still succeeds.
- `extract_images` returns `extracted` (asset path, bytes, references) and `skipped` (a count per
  reason). The frame looks the same; a second call changes nothing.
- A handoff holds `<folder>/<id>/assets/<name>` per frame; `canvas.html` in Chrome shows the images
  (videos stay references; images past a 256 M-unit budget show broken there only).

## Decisions locked

- 8,192 decoded bytes, estimated from the base64 length (D9); only images not already in the base.
- New tool, not a write option (D10); no `baseHash` arg (conflict means retry).
- Content-hash asset names with a fixed extension table, magic bytes and strict base64 checked.
- Over the frame's asset cap: that image is skipped as `asset-cap` (the plan said refuse the call).
- Assets copied into each frame folder; the preview inlines images only (Bombic, 2026-12-16;
  F-583, F-592).

## Out of scope

`srcset`, `style=""`, script, template and noscript images (counted, left); video and font `data:`;
panel Edit saves; a stale badge when an asset file changes (documented); 15g2 to 15g4.

## Glossary

| Term | Why it exists |
| --- | --- |
| `data:` image | Base64 inside the HTML: every read of the frame pays for it in tokens |
| Asset | A file under `.vibeboard/assets/` the panel loads in place of the base64 |
| Leaf | One export folder, `handoff/<exportId>/` |
| `canvas.html` | The export's preview page, opened from disk in a browser |

## Your actions

- F5 on a copy of Landing — Final: extract both frames' images, check each drops about 114 K units
  and the footer looks the same, then export and open `canvas.html`.
- Later `/fix` candidates (open P3s): F-613 (unclosed `<style>` hides its assets), F-611, F-612,
  F-614, plus F-585, F-589, F-590.

## Done means

Steps 1-8 built and tested (`pnpm verify` and the full browser suite green), three independent
reviews passed with no P0-P2 open; the Notion acceptance check waits on F5.
