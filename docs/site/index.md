---
title: Overview
description: 'Vibeboard gives your coding agent a design canvas in Grok Build (Cursor) and VS Code, where the agent designs, you comment or edit, and you hand off, with designs kept in .vibeboard/ and no model calls or API keys.'
---

Vibeboard is an agent design canvas for Grok Build (Cursor) and VS Code. Your AI agent designs live HTML frames, and you review, comment on and tweak them on a canvas, right next to your code.

This page explains what Vibeboard does and where to start.

**Start here:** [Install](/docs/getting-started/install/) → [Connect your agent](/docs/getting-started/connect-your-agent/) → [Your first design](/docs/getting-started/first-design/).

## Why Vibeboard

Coding agents write good UI, but you only see it after it lands in your app. Vibeboard gives the agent a canvas first:

1. Your agent designs frames on the canvas.
2. You point at what to change: leave a comment for the agent, or change text, colours, spacing and borders yourself in Edit mode.
3. When you like the result, you hand it off: Vibeboard exports every frame plus an `IMPLEMENT.md`, so an agent can build the real page.

![You chat with your agent. The agent writes designs to .vibeboard/ on disk through MCP tools. The Vibeboard panel reloads them live, and you review, comment and tweak.](../../media/how-it-works.png)

## Any agent

The panel runs in Grok Build or VS Code. Any agent that speaks MCP can drive it. The Grok Build agent and GitHub Copilot connect on their own. The Vibeboard sidebar detects Claude Code, Codex, Gemini CLI, Copilot CLI, Qwen Code, OpenCode and Grok Build CLI and connects each in one click. Any other MCP client works too.

## Local and private

- **Disk is the source of truth.** Your designs live in `.vibeboard/` in your workspace.
- **The agent is the brain.** The panel has no chat, and the extension never calls a model. You need no API keys.
- **Frames are sandboxed.** Each frame is a real HTML page that runs under a strict security policy and loads nothing from the network.

## Next steps

- [Install](/docs/getting-started/install/) Vibeboard in Grok Build or VS Code.
- [Connect your agent](/docs/getting-started/connect-your-agent/) to the canvas.
- Ask for [your first design](/docs/getting-started/first-design/).
