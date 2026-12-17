---
title: Known limits
description: 'The known limits of Vibeboard, from the five most often met to the full lists for setup, workspace, writes and locking, and artboards, handoff and comments.'
sidebar:
  order: 3
---

This page lists what Vibeboard does not do, or does with a catch. These are facts, not a roadmap.

## The ones you'll most likely meet

- **Trusted folders only.** Design HTML is executable workspace content, so untrusted workspaces are unsupported.
- **First folder only.** In a multi-root workspace the panel shows the first folder. MCP tools see every folder and take an optional `rootPath` when more than one is open.
- **Self-contained frames.** No external scripts, images, fonts or stylesheets, and no inline event handlers. Images and videos load from `.vibeboard/assets/` through static references only (`src`, `srcset`, `poster`, `url()` in `<style>`); one set from script or in a `style="..."` attribute does not load. A write that adds a `data:` image over 8 KB returns a warning. `extract_images` moves a frame's embedded images in `src`, `poster` and `<style>` `url()` into `.vibeboard/assets/`, and lists the ones it leaves (in `srcset`, a `style="..."` attribute or a script, for example).
- **Restart after an update.** The old MCP server runs until the editor quits. In Grok Build (Cursor), MCP settings may also show **0 tools** until you toggle the server off and on.
- **Direct file edits can be lost.** A write that skips the tools also skips the workspace lock, and an `update_artboard` or `edit_artboard` can overwrite it.

## Setup

- **MCP registration.** In Grok Build, Vibeboard registers its MCP server through Grok Build's own MCP API. Otherwise it uses VS Code's MCP server API. It never uses both. An editor with neither registers nothing: Output → Vibeboard logs a line, the panel shows MCP unavailable, and the panel still shows `.vibeboard/` from disk. Add the server to your agent by hand (see [Connect your agent](/docs/getting-started/connect-your-agent/)).
- **Agent skill.** Every agent gets the agent skill as MCP instructions. Only in Grok Build is it also copied to `~/.cursor/skills/`.
- **Distribution.** VS Code installs Vibeboard from the Marketplace; Grok Build and Windsurf install it from Open VSX. A `.vsix` you build yourself installs with **Extensions: Install from VSIX…**.
- **Updating in Grok Build.** MCP settings may show **0 tools** until you toggle the server off and on. That fixes the tool count, not the version: after updating the extension, quit and reopen Grok Build. Toggling the server or reloading the window keeps the old MCP server process running, so the agent's tools run the old code, with the old descriptions, until Grok Build quits.
- **Coming from cursor-design 0.4.** In a trusted workspace, Vibeboard renames `.cursor-design/` to `.vibeboard/` in each workspace folder that has only the old one. It does this when it starts, when you grant trust and whenever the workspace folders change. The first tool call or panel open then moves it into pages (see **Pages** under [Workspace](#workspace)). When both folders exist, Vibeboard uses `.vibeboard/` and warns once per session. cursor-design is a separate extension: uninstall it, then quit and reopen Grok Build. Until then its MCP server keeps running and can write a new `.cursor-design/`, which Vibeboard ignores.
- **Agent skill file.** When it starts in Grok Build, Vibeboard copies its agent skill to `~/.cursor/skills/vibeboard/` if the copy differs. In a remote window that is the remote home, which Grok Build may not read. Two Vibeboard versions running at once (a development build plus an installed `.vsix`) overwrite each other's copy; the last window started wins. Uninstalling leaves the file, so a Grok Build agent asked for a mockup says Vibeboard is not connected until you remove `~/.cursor/skills/vibeboard/`.
- **Brain.** Your agent, over MCP. There is no chat in the panel and no model API keys. Vibeboard uses none of the editor's model, chat or tool APIs, only its MCP server registration.

## Workspace

- **Workspace folders.** The panel uses the first workspace folder only. MCP tools see every open folder and take an optional `rootPath` when more than one is open.
- **Trust.** Untrusted workspaces are unsupported, because artboard HTML is executable workspace content.
- **Shared server in Grok Build.** Grok Build shares one server across windows, so a window's agent can write `.vibeboard/` into its own folder even when that window's workspace is untrusted. The writes stay inside `.vibeboard/`, and symlinks there are rejected.
- **Server runtime.** Grok Build and VS Code start the server with their own Electron binary (with `ELECTRON_RUN_AS_NODE=1`). With a plain `node` command that variable is not needed.
- **Pages.** Each workspace folder has one open page. `.vibeboard/project.json` names it, and its files live in `.vibeboard/pages/<pageId>/`: `manifest.json`, `canvas.json`, `comments.json`, `frame-heights.json` (the panel's measured height hint, written without the lock) and `artboards/`. Handoffs, `tokens.json`, `assets/` and the lock stay at the `.vibeboard/` root.
  - The first call or panel open moves a 0.4 folder into `pages/page-1/` once. It leaves a file named `artboards` at the root, so a stale server that still expects a root `artboards/` folder fails instead of writing there (see **Older server** below). There is no way back: cursor-design 0.4 reads neither `.vibeboard/` nor `pages/`.
  - Every artboard file on the open page is a frame on its canvas. `set_active_artboard` still picks the frame that `read_artboard` defaults to.

## Writes and locking

- **Queue.** One process-wide MCP queue handles every tool, reads included, except `get_guide`, which touches no disk.
- **Lock.** These run under a cross-process lock (`.vibeboard/.lock`) shared by every MCP process and the panel: `update_artboard`, `edit_artboard`, panel edits and Undo / Redo (HTML and meta), `set_active_artboard` and the panel's title click or pick (`manifest.json`), and every read-modify-write of `canvas.json` and `comments.json`.
- **Older server.** After an update, until Grok Build is quit, the older MCP server keeps running (see **Updating in Grok Build** under [Setup](#setup)). A cursor-design server writes only to `.cursor-design/`. A stale server that still expects a root `artboards/` folder in `.vibeboard/` (a development build) fails on the `artboards` file there (`DISK_ERROR`) instead of writing artboards.
- **Unlocked writes.** A write that skips the lock (an editor save or a hand edit) can still land between `update_artboard`'s check and its write, and be overwritten. `set_artboard`'s `manifest.json` write takes no lock: across windows, the last writer wins.
- **Export.** Export's meta refresh and manifest write run under the lock and re-read first, so the meta refresh never overwrites a newer locked meta write. An unlocked `set_artboard` manifest write is reverted only if it lands during the locked end of the export.
- **Failures.** A failed multi-file write leaves partial files; there is no journal or rollback. Orphan handoff folders are never deleted. A hand-saved file that is not valid UTF-8 reads with U+FFFD in place of the bad bytes, and any successful write (`update_artboard`, `edit_artboard`, a panel edit) saves those replacements back.

## Artboards, handoff and comments

- **Artboard sandbox.** Each frame is an iframe with `sandbox="allow-scripts"`.
  - Its content security policy blocks inline event handlers and external subresources. `style=""` attributes render.
  - Each frame also gets a second policy: inline scripts and styles only, and images and media from `data:` and `blob:` only. Even a `<script src>` that carries the frame's nonce, or one the artboard's JavaScript adds at runtime, never loads, and the frame makes no request at all.
  - Images and videos under `.vibeboard/assets/` load because the extension reads each one and hands the frame a `data:` copy; the panel itself serves no workspace folder. Only static references are rewritten (`src`, `srcset`, `poster`, `url()` in `<style>`), not one set from script or in a `style="..."` attribute.
  - An asset shows as a broken image when it is a symlink (at any level under `.vibeboard/`), a type outside the list (png, jpg, gif, webp, avif, svg, ico, bmp, webm, mp4, ogv and a few aliases), over 64 MB, takes over 30 s to load, or is past 256 different asset files in one frame. The Output channel logs `panel.asset` with the reason.
  - A replaced asset shows after **Vibeboard: Reload from Disk**.
  - Chromium's content security policy does not govern WebRTC or DNS prefetch hints.
  - The exported `canvas.html` preview opens in your own browser and is not restricted.
- **Reads.** `read_artboard` returns at most 22,528 UTF-16 units of HTML per call. A bigger frame is read in slices with `offset` and `limit`. Without `limit`, a frame over the cap returns no HTML at all, only `tooLarge`, its size and its hash: it fails closed and is never truncated. A `selector` read returns one element up to 22,528 units, else `tooLarge` with its range (`start`, `end`); it searches the file's source, not the live page. Sizes count UTF-16 units (JavaScript string length), not bytes.
- **Edits.** `edit_artboard`, and `set_artboard`'s copy `edits`, take at most 50 edits per call. Each `find` is 1 and each `replace` 0 up to 22,528 UTF-16 units.
  - Matching is exact: whitespace and line endings (`\r\n` or `\n`) count, and each `find` must occur exactly once in the document as the edits before it left it.
  - All or nothing: any miss or repeat writes nothing, and a call writes at most once.
  - There is no cap on the result. Repeated edits can grow a frame past the panel's cap of 1,500,000 UTF-16 units, and the panel then shows it as a tile that Edit mode cannot use.
- **Handoff.** Each frame's `index.html` carries its whole document, with no CSS or JavaScript split. Each frame's assets are copied next to its `index.html`. `canvas.html` embeds images up to 256 M characters in total across its frames; an image that no longer fits shows broken in the preview only. `tokens.json` is passed through without validation.
- **Comment flags** are checked against the static artboard HTML on disk. A target that the artboard's own script creates at runtime reads as unchecked (`null`), never guessed.
