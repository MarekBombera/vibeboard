# Images and videos in frames - Overview for review

Source of truth: `blueprint/history/features/images-and-videos-in-frames.md`. This file is the steering summary, not the build spec.

## TL;DR

Frames show images and videos. A design writes `src="assets/hero.jpg"` (or `url(assets/…)` inside `<style>`), and the file lives in `<workspace>/.vibeboard/assets/`. The panel fetches each file once and puts a `data:` copy into the frame's document. Nothing loads from the network, and the frame itself still requests nothing. Disk, export and `read_artboard` keep `assets/…` exactly as written. Ad-hoc feature, no build-plan entry.

## System map

```mermaid
flowchart LR
  Agent["Agent"] -->|"cp or curl into assets/"| Assets[".vibeboard/assets/"]
  Agent -->|"set_artboard: src=assets/x.png"| MCP["MCP server"]
  MCP -->|"writes the artboard"| Disk[".vibeboard/pages/"]
  Disk -->|"watcher, canvas:updated + assetsBase"| Chrome["Panel chrome"]
  Assets -->|"fetch through the webview, once per panel"| Chrome
  Chrome -->|"blob document with data: copies"| Frame["Sandboxed frame"]
```

## Key loop

```mermaid
sequenceDiagram
  participant Host as Extension host
  participant Chrome as Panel chrome
  participant Assets as .vibeboard/assets/
  participant Frame as Frame
  Host->>Chrome: canvas:updated (cspNonce, assetsBase, frames)
  Chrome->>Assets: fetch assetsBase + x.png (no-store, 30 s, at most 64 MB)
  Assets-->>Chrome: bytes, or a failure (the reference stays as written)
  Chrome->>Chrome: data: copy cached per asset; stamp rewrites the reference
  Chrome->>Frame: iframe src = stamped document
  Frame->>Chrome: cd:frame-height (grows once the image loads)
  Note over Host,Chrome: canvas:updated with reload true clears the cache first
```

## What you will see

- `<img>`, `<picture><source>`, `<video>` (and `poster`) and `<style>` backgrounds that point at `assets/<file>` render.
- A remote `https://` image stays empty; `data:` images work.
- A path in `style="..."` or one set from script does not load.
- A replaced file shows after **Reload from disk**; a file over 64 MB, or one that takes over 30 s, shows as a broken image.

## Architecture decisions

- **`data:` copies, not `blob:` URLs.** Chromium refuses a chrome-made `blob:` URL inside the opaque-origin frame ("Not allowed to load local resource"); the spec's fallback switched to `FileReader.readAsDataURL`.
- **The frame never loads the `vscode-resource` URL.** Its `+` host cannot go in a CSP, and the sandboxed frame is not served by the webview's service worker. `FRAME_CSP` names no origin.
- **Rewrite, no `<base>`.** Only static markup in the frame copy changes; inline `style` attributes never do, because Edit saves their text to disk.

## Decisions locked

- Bombic 2026-12-10: local files only; one folder, `.vibeboard/assets/`; no new MCP tool (the agent copies files with its own tools).
- Bombic 2026-12-11: merged with the F5 checks deferred and the independent review waived.

## Out of scope

Remote images and video, web fonts, `<audio>`, an asset MCP tool, inline-style or script-set paths, export changes, refreshing a replaced file without Reload from disk.

## Glossary

| Term | Why it exists |
| --- | --- |
| `assetsBase` | The webview address of `.vibeboard/assets/`, sent with each canvas update |
| Stamp | The panel's copy of an artboard with its policy, runtime and asset copies added; never saved |
| `FRAME_CSP` | The frame's own security policy, on top of the panel's |

## Your actions

Deferred F5 checks in Cursor (`fixtures/dev-workspace`):
1. A panel-devtools `fetch` of `<assetsBase>dot.png` returns a non-empty image.
2. `.png`, `.jpg`, `.svg`, `.webp`, `.gif`, a file over 2 MB and a WebM clip over 10 s render; the clip seeks; try an H.264 `.mp4`.
3. A remote image stays blank; **Reload from disk** shows a replaced file; export is byte-equal; the chrome logs no CSP errors.

## Done means

`pnpm verify` and `pnpm test:browser` green (done); F-491 to F-499 closed; the F5 list above passes (deferred).
