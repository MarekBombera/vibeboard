---
title: Troubleshooting
description: 'Fixes for common symptoms, from an agent that does not see Vibeboard to NO_WORKSPACE, a failed Connect command and a broken image in a frame.'
---

This page lists common problems, what causes them and how to fix them.

## The agent still uses old tools, or Grok Build (Cursor) shows 0 tools

After an update, the old MCP server keeps running until the editor quits, so the agent's tools run the old code. Quit and reopen the editor. Toggling the server or reloading the window is not enough.

In Grok Build, MCP settings may also show **0 tools** until you toggle the server off and on. That fixes the tool count, not the version: you still need to quit and reopen Grok Build.

## The agent says Vibeboard is not connected, or writes a scratch HTML file

The agent can't reach the Vibeboard MCP server. With the [agent rule](/docs/getting-started/connect-your-agent/#agent-rule) but no server, the agent says Vibeboard is not connected. The rule is what stops it writing a scratch HTML file instead.

Connect the agent (see [Connect your agent](/docs/getting-started/connect-your-agent/)), or enable the vibeboard MCP server if you declined it. In Grok Build, a server listed with **0 tools** needs to be toggled off and on. If `.vibeboard/project.json` is missing, open the panel once with **Vibeboard: Open**.

## The agent doesn't see a new connection

A running agent does not load a new MCP server. After a Connect, restart any session of that agent that was already running.

## NO_WORKSPACE, or designs land in the wrong folder

The server could not tell which folder is your workspace. The error message says what to fix. The agent then calls `list_artboards` once more, and stops and tells you if it still fails. It never writes design files under `.vibeboard/` by hand.

- **In Grok Build:** open the project folder in the editor window the agent is connected to. Grok Build's connection works only through the folders the editor reports (MCP roots). Grok Build runs one server for all its windows, and it follows the window opened or reloaded last, so with two windows open designs can land in the other project. Close the other Grok Build windows, or reload this one (**Developer: Reload Window**).
- **A CLI agent:** start it in your project folder, or set `VIBEBOARD_WORKSPACE_ROOT` (one absolute path) or `VIBEBOARD_WORKSPACE_ROOTS` (a JSON array of absolute paths) in the server env. **Copy MCP setup** includes it. Restart the agent after changing the env.
- **A malformed value:** a set variable that is not valid (malformed JSON, a relative path, on Windows a path without a drive or share) returns `NO_WORKSPACE` and never falls back. `VIBEBOARD_WORKSPACE_ROOTS` set to `[]` turns off every fallback.

The server also returns `NO_WORKSPACE` when it was started in your home folder, a filesystem root or a deleted folder, or when a client that supports roots reports no usable folder. See [How the server finds your workspace](/docs/getting-started/connect-your-agent/#how-the-server-finds-your-workspace).

## A Connect command fails

- **Copilot CLI:** the add fails when a `vibeboard` entry exists. Run `copilot mcp remove vibeboard` first.
- **OpenCode:** without the `--`, OpenCode prints its help and adds nothing. Keep the `'--'` in the command.
- **Gemini CLI:** Gemini runs MCP servers only in a folder you trusted in Gemini. Trust your project folder and start `gemini` there.
- **Any agent:** the commands need Node.js 20 or later on `PATH`.

## An image or video shows broken in a frame

Frames load images and videos only from `.vibeboard/assets/`, and only from static references (`src`, `srcset`, `poster`, `url()` in `<style>`). A path set from script or in a `style="..."` attribute does not load.

An asset also shows broken when it is a symlink, a file type Vibeboard doesn't load, over 64 MB, takes over 30 s to load, or is past 256 different asset files in one frame. **View → Output → Vibeboard** logs `panel.asset` with the reason. A replaced asset shows after **Vibeboard: Reload from Disk**. See [Known limits](/docs/reference/limits/#artboards-handoff-and-comments).

## The panel shows MCP unavailable

Your editor offers neither of the ways Vibeboard registers its MCP server, so it registers nothing. The panel still shows your designs from `.vibeboard/`. Add the server to your agent by hand with **Copy MCP setup** or the commands in [Connect your agent](/docs/getting-started/connect-your-agent/).

## Vibeboard doesn't work in this folder

Vibeboard does not support untrusted workspaces, because design HTML is executable workspace content. Trust the folder.

In a multi-root workspace, the panel shows the first folder only.

## Coming from cursor-design 0.4

In a trusted workspace, Vibeboard renames `.cursor-design/` to `.vibeboard/` in each folder that has only the old one, then moves it into pages on the first tool call or panel open. There is no way back to cursor-design.

Uninstall cursor-design, then quit and reopen Grok Build. Until then its MCP server keeps running and can write a new `.cursor-design/`, which Vibeboard ignores. When both folders exist, Vibeboard uses `.vibeboard/` and warns once per session.

## The sidebar shows Reconnect

An entry from an older README (a path into the versioned extension folder, or a pinned `VIBEBOARD_WORKSPACE_ROOT`) shows **Reconnect**. Click it to replace the entry. See [Upgrading from a hand-added entry](/docs/getting-started/connect-your-agent/#upgrading-from-a-hand-added-entry).

## The agent reports an error code

A failed tool call returns a `code` and a `message`, and the message names the next step. See [MCP tools → Errors](/docs/reference/mcp-tools/#errors) for what each code means.

## Where to look

Vibeboard's logs are in **View → Output → Vibeboard**. To report a problem, open an issue at [github.com/MarekBombera/vibeboard/issues](https://github.com/MarekBombera/vibeboard/issues).
