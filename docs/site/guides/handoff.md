---
title: Handoff
description: "Export a handoff with Vibeboard: Export Handoff or the agent's export_artboard, then ask the agent to follow IMPLEMENT.md in .vibeboard/handoff/."
sidebar:
  order: 6
---

This page shows how to hand a finished design to your agent so it can build the real page.

## Export the design

When the design is right, run **Vibeboard: Export Handoff**, or let the agent call `export_artboard`. Each page exports on its own.

The export goes to `.vibeboard/handoff/<exportId>/`. It holds every frame plus an `IMPLEMENT.md`. Each frame's `index.html` carries its whole document, CSS and JavaScript included.

If nothing in the design changed since the last export, the agent's export returns the last one instead of writing a new one.

:::note
Each frame's assets are copied into `<folder>/<id>/assets/`, and `canvas.html` shows the images (up to the size limit in [Limits](/docs/reference/limits/)).
:::

## Build the real page

Ask your agent to follow `IMPLEMENT.md` to build the real page. The agent writes the app code; the Vibeboard tools never touch it.

Clients that support MCP prompts show the `handoff` prompt as a slash command. It exports the open page, or the page you name, and implements it from `IMPLEMENT.md`.

## When the handoff is out of date

Change a design after exporting and the panel shows **Handoff out of date**. Export again to refresh it. Replacing an image or video file in `.vibeboard/assets/` does not show the badge; export again after that too.
