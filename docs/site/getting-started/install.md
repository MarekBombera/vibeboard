---
title: Install
description: 'Vibeboard is not on the Marketplace yet, so you build the vibeboard-0.5.3.vsix from the repository with pnpm, install it in Cursor or VS Code, and open the panel in a trusted folder.'
sidebar:
  order: 1
---

This page shows how to build Vibeboard, install it in Cursor or VS Code, and open its panel.

## Before you start

Vibeboard is not on the Marketplace yet, so you build the `.vsix` file from the repository yourself. You need:

- Git.
- Node.js 24 or later and pnpm 12. Run `corepack enable` and it picks up the pnpm version the repository pins.
- Cursor, or VS Code 1.128.0 or later.

## Build the extension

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

   This writes `vibeboard-0.5.3.vsix` at the root of the repository.

## Install it

1. In Cursor or VS Code, open the Command Palette and run **Extensions: Install from VSIX…**.
2. Pick `vibeboard-0.5.3.vsix`.

You can also install it from a terminal:

```bash title="Cursor"
cursor --install-extension <file>
```

```bash title="VS Code"
code --install-extension <file>
```

## Open the panel

1. Open a trusted folder. Design HTML is executable workspace content, so Vibeboard does not support untrusted workspaces.
2. Run **Vibeboard: Open** from the Command Palette. Or click the Vibeboard icon in the Activity Bar, then **Open Vibeboard**.

To give the panel its own window, click **Open in new window** instead.

## Update

After you update Vibeboard, quit and reopen the editor. Until you do, the old MCP server keeps running.

## Next

[Connect your agent](/docs/getting-started/connect-your-agent/) so it can design on the canvas.
