---
title: Canvas and frames
description: 'Pan, zoom, move, resize, rename and delete frames, jump with Go to, and find your way around the sidebar and the shortcut sheet.'
sidebar:
  order: 2
---

This page covers the canvas: moving around it, working with frames, and the sidebar that opens it.

![The Vibeboard panel with three frames on a canvas: a money app's landing page and two phone screens](../../../media/screenshot-canvas.png)

Every frame on the canvas is a real HTML page, sandboxed.

## Move around

- **Pan.** Drag the empty canvas, or hold the middle mouse button anywhere, frames included.
- **Zoom** in and out of the canvas.
- **Fit All** is in the toolbar, and in the Command Palette while the panel is the active editor.
- **Go to.** Run **Vibeboard: Go to...**, or press `G` or Cmd/Ctrl+Shift+O in the panel, to jump to any page or frame.

## Work with frames

- **Move.** Drag a frame.
- **Resize.** In Edit mode, drag a frame's right edge to change its width, or press Alt+←/→.
- **Undo.** Cmd/Ctrl+Z undoes a move or resize.
- **Rename.** Press F2, or double-click the frame's title.
- **Delete.** Press Delete, or right-click the frame's title. You can undo it.
- **Copy Frame Reference** copies the frame you selected last. Select a frame with Enter or a click on its title.
- **Copy and paste text.** In Interact mode, select text in a frame and press Cmd/Ctrl+C. Press Cmd/Ctrl+V in a frame's text field to paste. The first paste in a workspace asks whether frames may paste from your clipboard: choose **Allow Paste**, then press Cmd/Ctrl+V again. The answer is kept for that workspace; Cancel lasts until you reload the window. In Edit mode, text you type in place copies and pastes the same way.

## Shortcuts and palette actions

Press `?` in the panel for the shortcut sheet. You can also open it with **Keyboard Shortcuts** in the Command Palette.

While the panel is the active editor, the Command Palette lists its toolbar actions: **Fit All**, **Interact Mode**, **Edit Mode**, **Comment Mode**, **Toggle Comments Panel**, **Copy Open Comments for Agent**, **Keyboard Shortcuts** and **Copy Frame Reference**, which copies the frame last selected. Each of the others runs what its key runs. See [Commands](/docs/reference/commands/) for the full list.

## The sidebar

The Vibeboard icon in the Activity Bar opens a sidebar with two sections. The sidebar is a launcher only: the canvas, the frames and the Pages menu stay in the panel.

### Vibeboard

- A header with the version.
- **Open Vibeboard** opens the panel (also **Vibeboard: Open**).
- **Open in new window** opens the panel and moves it into its own window (also **Vibeboard: Open in New Window**).
- **Get started** opens the guided tour (also **Vibeboard: Get Started**).
- The **Connect your agent** card shows whether the Vibeboard MCP server is registered in this editor, then one row per agent with its status and its action: **Connect**, or **Reconnect** for an out-of-date entry. Its **Agent rule** row and **Copy MCP setup** button are there too. See [Connect your agent](/docs/getting-started/connect-your-agent/).
- The **Design skills** card lists open-source skills that handle design quality inside a frame: [Impeccable](https://github.com/pbakaus/impeccable) (created and maintained by Paul Bakaus, Apache-2.0), [Frontend Design](https://github.com/anthropics/skills/tree/main/skills/frontend-design) (Anthropic, Apache-2.0), [Web Design Guidelines](https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines) (Vercel, MIT), [Taste](https://github.com/Leonxlnx/taste-skill) (Leonxlnx, MIT), [Hallmark](https://github.com/Nutlope/hallmark) (Nutlope and Together AI, MIT), [Emil Design Engineering](https://github.com/emilkowalski/skills) (Emil Kowalski, MIT) and [Interfaces](https://github.com/jakubkrehel/skills) (Jakub Krehel, MIT; one command installs four skills). **Install** types the skill's own install command into a terminal in your project; review it and press Enter to run it. A skill found in this project, in your user folder or among your Claude Code plugins shows **Installed**, and **Install again** types the same command, for example for another agent. Two of them run code of their own: Taste adds a check that runs when Claude Code stops, and Hallmark has your agent run the scripts it ships. Vibeboard never downloads, bundles or updates a skill.
- Links at the bottom report an issue and open the changelog.

### Pages

The pages of your design. The open one is marked `open`, and a page with changes the panel has not shown is marked `updated`. Click a page, or select it and press Enter, to open it in the panel. See [Pages](/docs/guides/pages/).
