---
title: Install
description: 'Install Vibeboard from the Extensions view: Grok Build (Cursor) gets it from Open VSX, VS Code from the Marketplace. Then open its panel in a trusted folder, or build the vibeboard-0.5.6.vsix yourself.'
sidebar:
  order: 1
---

This page shows how to install Vibeboard in Grok Build (Cursor) or VS Code and open its panel.

## Install from the Extensions view

You need Grok Build, or VS Code 1.128.0 or later.

1. Open the Extensions view: **Cmd+Shift+X** on macOS, **Ctrl+Shift+X** on Windows and Linux.
2. Search for **Vibeboard**.
3. Install **Vibeboard: Agent Design Canvas**.

Grok Build and Windsurf install it from [Open VSX](https://open-vsx.org/extension/bombic/vibeboard), VS Code from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=Bombic.vibeboard).

## Open the panel

1. Open a trusted folder. Design HTML is executable workspace content, so Vibeboard does not support untrusted workspaces.
2. Run **Vibeboard: Open** from the Command Palette. Or click the Vibeboard icon in the Activity Bar, then **Open Vibeboard**.

To give the panel its own window, click **Open in new window** instead.

## Update

Your editor installs new versions from Open VSX or the Marketplace, as its extension auto-update setting allows. A `.vsix` you built yourself does not update: build and install the new file. After an update, quit and reopen the editor. Until you do, the old MCP server keeps running.

## Build it yourself

To run the latest code from the repository, build the `.vsix` file and install it. You need Git, Node.js 24 or later and pnpm 12. Run `corepack enable` and it picks up the pnpm version the repository pins.

1. Clone the repository:

   ```bash
   git clone https://github.com/MarekBombera/vibeboard.git
   cd vibeboard
   ```

2. Install the dependencies:

   ```bash
   pnpm install
   ```

3. Build the package:

   ```bash
   pnpm vsix
   ```

   This writes `vibeboard-0.5.6.vsix` at the root of the repository.

4. In Grok Build or VS Code, open the Command Palette, run **Extensions: Install from VSIX…** and pick `vibeboard-0.5.6.vsix`. Or install it from a terminal:

   ```bash title="Grok Build"
   cursor --install-extension vibeboard-0.5.6.vsix
   ```

   ```bash title="VS Code"
   code --install-extension vibeboard-0.5.6.vsix
   ```

## Next

[Connect your agent](/docs/getting-started/connect-your-agent/) so it can design on the canvas.
