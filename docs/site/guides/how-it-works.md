---
title: How it works
description: 'Designs live on disk in .vibeboard/, your agent is the brain with no chat in the panel and no model calls, and every frame is sandboxed.'
sidebar:
  order: 1
---

This page explains how Vibeboard fits together: where your designs live, who does the designing, and how frames run.

![You chat with your agent. The agent writes designs to .vibeboard/ on disk through MCP tools. The Vibeboard panel reloads them live, and you review, comment and tweak.](../../../media/how-it-works.png)

## Disk is the source of truth

Everything lives in `.vibeboard/` in your workspace. The folder holds a short `README.md` that tells agents to use the Vibeboard tools. Vibeboard writes it once; delete it and it comes back.

Add `.vibeboard/` to your `.gitignore`, unless you want your designs in git.

## The agent is the brain

Your agent does the designing, over MCP. The panel has no chat, and the extension never calls a model. You need no model API keys.

## Frames are sandboxed

Each frame is a real HTML page that runs in a sandboxed iframe under a strict content security policy. A frame uses inline CSS and JavaScript only and loads nothing from the network. Images and videos come from `.vibeboard/assets/` (`src="assets/photo.png"`) or `data:` URLs.

For every rule a frame follows, see [Known limits](/docs/reference/limits/#artboards-handoff-and-comments).

## Agent work never steals focus

Vibeboard never moves your view and never brings an open panel forward on its own. With no panel open, the agent's first frame opens one beside your editor without taking focus. A chip, dots and a sidebar badge show you the new work: see [Find new work](/docs/getting-started/first-design/#find-new-work).

## The `.vibeboard/` folder

Each workspace folder has one open page. `project.json` names it, and each page keeps its files in its own folder:

```text
.vibeboard/
├── README.md
├── project.json
├── pages/
│   └── <pageId>/
│       ├── artboards/
│       ├── comments.json
│       └── canvas.json
├── handoff/
├── assets/
└── deleted/
```

Each file in `artboards/` is one frame on that page's canvas.

:::caution
Never edit `.vibeboard/` by hand. Agents may read and search the artboard HTML files with their own tools, but they write only through the Vibeboard tools. The tools check for conflicts and keep the page and canvas layout valid. A write that skips them can be lost.
:::
