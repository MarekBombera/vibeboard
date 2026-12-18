---
title: Commands
description: 'Every Vibeboard command, the panel-only palette actions, and where to find the logs in View, Output, Vibeboard.'
sidebar:
  order: 1
---

This page lists every Vibeboard command in the Command Palette, the panel's own palette actions, and where to find the logs.

## Commands

| Command                                        | What it does                                                                                                        |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Vibeboard: Open**                            | Open or reveal the panel                                                                                            |
| **Vibeboard: Open in New Window**              | Open or reveal the panel, then move it into its own window                                                          |
| **Vibeboard: Go to...**                        | Jump to any page or frame (`G` or Cmd/Ctrl+Shift+O in the panel)                                                    |
| **Vibeboard: Open Page**                       | Pick a page to open                                                                                                 |
| **Vibeboard: Reveal Design Folder**            | Reveal `.vibeboard/` if it exists (does not create it)                                                              |
| **Vibeboard: Export Handoff**                  | Export every frame on the open page to `.vibeboard/handoff/<exportId>/`                                             |
| **Vibeboard: Reload from Disk**                | Re-read the open page and reload every frame                                                                        |
| **Vibeboard: Connect Claude Code**             | Open a terminal with the `claude mcp add` command typed in                                                          |
| **Vibeboard: Connect Codex**                   | Open a terminal with the `codex mcp add` command typed in                                                           |
| **Vibeboard: Connect Gemini CLI**              | Open a terminal with the `gemini mcp add` command typed in                                                          |
| **Vibeboard: Connect Copilot CLI**             | Open a terminal with the `copilot mcp add` command typed in                                                         |
| **Vibeboard: Connect Qwen Code**               | Open a terminal with the `qwen mcp add` command typed in                                                            |
| **Vibeboard: Connect OpenCode**                | Open a terminal with the `opencode mcp add` command typed in                                                        |
| **Vibeboard: Connect Grok Build CLI**          | Open a terminal with the `grok mcp add` command typed in                                                            |
| **Vibeboard: Copy MCP Setup for Other Agents** | Copy the JSON MCP entry for any other agent                                                                         |
| **Vibeboard: Get Started**                     | Open the guided tour (the README Quick start where the editor has none)                                             |
| **Vibeboard: Copy Starter Prompt**             | Copy a first prompt to paste into your agent's chat                                                                 |
| **Vibeboard: Design Skills**                   | Pick a design skill from the sidebar's list (installed ones are marked), and type its install command in a terminal |

## Panel actions

While the panel is the active editor, the Command Palette also lists its toolbar actions:

- **Fit All**
- **Interact Mode**
- **Edit Mode**
- **Comment Mode**
- **Toggle Comments Panel**
- **Copy Open Comments for Agent**
- **Keyboard Shortcuts**: the shortcut sheet, also `?` in the panel.
- **Copy Frame Reference**: copies the frame you selected last (with Enter or a click on its title).

Apart from **Copy Frame Reference**, each runs what its key runs.

## Logs

Vibeboard writes its logs to **View → Output → Vibeboard**.
