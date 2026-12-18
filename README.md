<p align="center">
  <img src="media/logo-long.png" alt="Vibeboard" width="560">
</p>

<p align="center">
  <strong>Agent design canvas for Grok Build (Cursor) and VS Code.</strong><br>
  Your AI agent designs live HTML frames. You review, comment and tweak them on a canvas, right next to your code.
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-5af39a?style=flat-square" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/Grok%20Build-supported-0d1925?style=flat-square" alt="Grok Build supported">
  <img src="https://img.shields.io/badge/VS%20Code-supported-0d1925?style=flat-square" alt="VS Code supported">
  <img src="https://img.shields.io/badge/MCP-16%20tools-0d1925?style=flat-square" alt="16 MCP tools">
</p>

<p align="center">
  <img src="media/screenshot-canvas.png" alt="The Vibeboard panel with three frames on a canvas: a money app's landing page and two phone screens" width="900">
</p>

## Contents

- [Why Vibeboard](#why-vibeboard)
- [Quick start](#quick-start)
- [Sidebar](#sidebar)
- [How it works](#how-it-works)
- [Comments for the agent](#comments-for-the-agent)
- [Edit mode](#edit-mode)
- [Pages](#pages)
- [Handoff](#handoff)
- [Use with any agent](#use-with-any-agent)
- [MCP tools](#mcp-tools)
- [Commands](#commands)
- [Limits](#limits)
- [Contributing](#contributing)
- [License](#license)

## Why Vibeboard

Coding agents write good UI, but you only see it after it lands in your app. Vibeboard gives the agent a canvas first: it designs, you point at what to change, and when you like the result you hand it off to build.

- **Any agent, one click.** The Grok Build agent and GitHub Copilot connect on their own. The sidebar detects Claude Code, Codex, Gemini CLI, Copilot CLI, Qwen Code, OpenCode and Grok Build CLI and connects each in one click. Any other MCP client works too.
- **Live canvas.** Every frame is a real HTML page, sandboxed. Pan (drag the empty canvas, or hold the middle mouse button anywhere, frames included), zoom and drag frames; in Edit mode, resize a frame's width by its right edge or Alt+←/→. Cmd/Ctrl+Z undoes a move or resize. Rename a frame with F2 or a double-click on its title; delete it with Delete (or right-click the title), with Undo.
- **Pages.** Keep several designs per project and switch from the Pages menu.
- **Comments.** Click an element, leave a comment, copy it to your agent. The agent fixes it and replies.
- **Edit mode.** Change text, colours, spacing and borders yourself, with Undo / Redo.
- **Handoff.** Export every frame plus an `IMPLEMENT.md`, so an agent can build the real page.
- **Local and private.** Designs live in `.vibeboard/` in your workspace. No model calls, no API keys.

## Quick start

1. **Install.** Search for **Vibeboard** in the Extensions view and install **Vibeboard: Agent Design Canvas**. VS Code installs it from the [Marketplace](https://marketplace.visualstudio.com/items?itemName=Bombic.vibeboard), Grok Build and Windsurf from [Open VSX](https://open-vsx.org/extension/bombic/vibeboard). To build it yourself, run `pnpm vsix` in this repo, then **Extensions: Install from VSIX…** and pick `vibeboard-0.5.6.vsix`.
2. **Open the panel.** Open a trusted folder and run **Vibeboard: Open** from the Command Palette, or click the Vibeboard icon in the Activity Bar and then **Open Vibeboard** (or **Open in new window** to give the panel its own window).
3. **Connect your agent.**
   - Grok Build: allowlist `vibeboard` in Settings → MCP.
   - VS Code: start the **Vibeboard** server when asked.
   - Anything else: see [Use with any agent](#use-with-any-agent).
4. **Ask for a design** in your agent's chat:

   ```text
   Use vibeboard to design a pricing page: a desktop frame at 1280 px and a mobile frame at 390 px, side by side.
   ```

The frames appear in the panel as the agent writes them. An empty panel shows whether an agent can reach Vibeboard, a starter prompt with a **Copy prompt** button, and **Take the tour**. For a short guided tour, click **Get started** in the sidebar or run **Vibeboard: Get Started**.

> **Updating?** Quit and reopen the editor afterwards. Until then the old MCP server keeps running.

## Sidebar

The Vibeboard icon in the Activity Bar opens a sidebar with two sections:

- **Vibeboard**: a header with the version, an **Open Vibeboard** button (also in the Command Palette: **Vibeboard: Open**), an **Open in new window** button that opens the panel and moves it into its own window (**Vibeboard: Open in New Window**), a **Get started** button that opens the guided tour (**Vibeboard: Get Started**), and a **Connect your agent** card. The card shows whether the Vibeboard MCP server is registered in this editor, then one row per agent with its status and action: **Connect**, or **Reconnect** for an out-of-date entry. Claude Code and Codex get a row even when their CLI is not found (**Install**); Gemini CLI, Copilot CLI, Qwen Code, OpenCode and Grok Build CLI get one when their CLI is installed or already connected, otherwise they are named in one line, "Also supported when installed" (see [Use with any agent](#use-with-any-agent)). An **Agent rule** row says whether `AGENTS.md` or `CLAUDE.md` at the root of the open folder holds the Vibeboard agent rule; when not, **Copy rule** copies it (see [Use with any agent](#use-with-any-agent)). **Copy MCP setup** covers other agents. A **Design skills** card lists open-source skills that handle design quality inside a frame: [Impeccable](https://github.com/pbakaus/impeccable) (created and maintained by Paul Bakaus, Apache-2.0), [Frontend Design](https://github.com/anthropics/skills/tree/main/skills/frontend-design) (Anthropic, Apache-2.0), [Web Design Guidelines](https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines) (Vercel, MIT), [Taste](https://github.com/Leonxlnx/taste-skill) (Leonxlnx, MIT), [Hallmark](https://github.com/Nutlope/hallmark) (Nutlope and Together AI, MIT), [Emil Design Engineering](https://github.com/emilkowalski/skills) (Emil Kowalski, MIT) and [Interfaces](https://github.com/jakubkrehel/skills) (Jakub Krehel, MIT; one command installs four skills). **Install** types the skill's own install command into a terminal in your project; review it and press Enter to run it. A skill found in this project, in your user folder or among your Claude Code plugins shows **Installed**, and **Install again** types the same command, for example for another agent. Two of them run code of their own: Taste adds a check that runs when Claude Code stops, and Hallmark has your agent run the scripts it ships. Vibeboard never downloads, bundles or updates a skill. Links at the bottom report an issue and open the changelog.
- **Pages**: the pages of your design, the open one marked `open`, a page with changes the panel has not shown marked `updated`. Click a page, or select it and press Enter, to open it in the panel.

The sidebar is a launcher only: the canvas, the frames and the Pages menu stay in the panel.

## How it works

<p align="center">
  <img src="media/how-it-works.png" alt="You chat with your agent. The agent writes designs to .vibeboard/ on disk through MCP tools. The Vibeboard panel reloads them live, and you review, comment and tweak." width="900">
</p>

- **Disk is the source of truth.** Everything lives in `.vibeboard/` in your workspace, with a short `README.md` that tells agents to use the Vibeboard tools (written once; delete it and it comes back). Add the folder to `.gitignore` unless you want designs in git.
- **The agent is the brain.** The panel has no chat, and the extension never calls a model.
- **Frames are sandboxed.** Each frame runs in an `allow-scripts` iframe under a strict CSP: inline CSS and JS only, nothing loaded from the network. Images and videos come from `.vibeboard/assets/` (`src="assets/photo.png"`) or `data:` URLs.
- **Agent work never steals focus.** Vibeboard never moves your view and never brings an open panel forward on its own; with no panel open, an Agent's first frame opens one beside your editor without taking focus. You find the new work in one step:
  - **Chip.** While Agent frames on this page are off screen, a chip at the bottom of the stage says what changed ("Agent added Pricing v4"). **Show** centres the newest one and flashes it; the close button hides the chip until the next change.
  - **Title dots.** A frame the Agent added or changed has a dot on its label until you have seen it (on screen while the panel has focus).
  - **Page dots.** Changes on another page put a dot on the Pages button and on that page's row.
  - **Sidebar badge.** While the panel is hidden or closed, the Vibeboard icon in the Activity Bar counts pages with changes the panel has not shown, and their Pages rows say `updated`. A page counts as changed for any change to its files, comments and layout included.

## Comments for the agent

<p align="center">
  <img src="media/demo.gif" alt="Commenting on a headline, copying the comment for the agent, and the agent shortening the headline and replying in the thread" width="900">
</p>

1. **Pick.** Press `C` (or choose **Comment** in the toolbar) and click an element. Clicking empty space comments on the whole frame.
2. **Write.** Type your comment and press Enter. Its pin follows the element.
3. **Send.** **Copy for Agent** copies one comment, **Copy N open comments for Agent** copies all open ones. Paste into your agent's chat.
4. **Done.** The agent changes the design and resolves the comment with a one-line reply in the thread.

<details>
<summary><strong>Keys and details</strong></summary>

- The hover outline shows what a click will target. Alt+click or ↑ picks the parent, ↓ the child.
- Links and buttons in the design don't fire in Comment mode.
- In the popover, Shift+Enter adds a newline and Esc cancels.
- **Comments** in the toolbar opens the panel: Reply, Resolve, Reopen, and click a comment's target to jump to its pin.
- Comments are saved to `.vibeboard/pages/<pageId>/comments.json`. Copied comments are marked `sent`.
- The agent calls `get_comment`, then changes the target with `edit_artboard` (with `find` set to the comment's `source` when its `sourceCount` is 1) and passes `resolve`, which resolves the comment in the same call. `resolve_comment` covers the rest (a fix on another frame, a comment an earlier edit already fixed).

</details>

## Edit mode

<p align="center">
  <img src="media/screenshot-edit.png" alt="Edit mode with a headline selected and the Inspector showing its text, appearance, spacing and border fields" width="900">
</p>

Choose **Edit** in the toolbar and click an element. The Inspector shows the sections that fit it, and each save writes only what you changed to the frame's file.

| Section        | What you can change                                                         |
| -------------- | --------------------------------------------------------------------------- |
| **Text**       | Content, size, colour, weight, style, alignment, leading, tracking and case |
| **Appearance** | Background, radius, overflow and opacity                                    |
| **Spacing**    | Padding, margin and gap                                                     |
| **Border**     | Width, style and colour                                                     |

Double-click any text in a frame to type in place, links and bold included; Enter or clicking away saves only the words you changed, Esc cancels.

Backspace or Delete (or the Inspector's **Delete element**) removes the selected element, with an **Undo** toast.

Alt+↑ / Alt+↓ (Option on macOS; or the Inspector's **Move earlier** / **Move later**) moves the selected element one place among its siblings; it stays selected. Drag the selected element to put it anywhere among its siblings: a line shows where it lands, and Undo puts it back.

**Undo** and **Redo** are in the Inspector, or use Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z: 20 steps per frame, shared with that frame's moves and resizes. Esc deselects the element, then goes back to Interact.

Every field, value rule and edge case: [Edit mode reference](./docs/edit-mode.md).

## Pages

The page button at the left of the toolbar shows the open page. Click it for the Pages menu: every page, with when it was last edited.

- **Open.** Click a page. The panel and the agent's tools both move to it.
- **New blank page.** Adds a page with one blank frame, titled `Page <n>` (the next never-used page number), and opens it. A project holds up to 100 pages.
- **Rename.** The pencil turns the title into a field: Enter saves; Esc or clicking elsewhere cancels. A title is 1 to 80 characters after trimming, with no control characters.
- **Delete.** The trash button asks first, then moves the page's files to `.vibeboard/deleted/` (Vibeboard never empties it). Deleting the open page opens the page above it (below, for the first page). The last page cannot be deleted.
- **Agent.** `open_page` and `create_page` move your panel to that page too (for the first workspace folder, the one the panel shows), except `create_page` with `open: false`. An Agent can also work on another page by passing `pageId`: your panel stays where it is.

<details>
<summary><strong>Keys</strong></summary>

- Enter or Space on the page button opens the menu, with focus on the open page.
- ↑ and ↓ move between the pages and **New blank page**, wrapping around. Home and End jump to the first and the last.
- Esc closes the menu and returns focus to the page button (not while a page change is still saving). In the rename field, Esc cancels only the rename.

</details>

## Handoff

When the design is right, run **Vibeboard: Export Handoff** (or let the agent call `export_artboard`). It writes every frame plus an `IMPLEMENT.md` to `.vibeboard/handoff/<exportId>/`. Ask your agent to follow `IMPLEMENT.md` to build the real page.

Change a design after exporting and the panel shows **Handoff out of date**. Export again to refresh it. Replacing an image or video file in `.vibeboard/assets/` does not show the badge; export again after that too.

## Use with any agent

Any MCP-capable agent can drive the canvas. The panel itself runs in Grok Build (Cursor) or VS Code.

| Agent                                                                                | Setup                                                                              |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| **Grok Build agent**                                                                 | Automatic. Allowlist `vibeboard` in Settings → MCP.                                |
| **VS Code** (GitHub Copilot)                                                         | Automatic. Start or trust the **Vibeboard** server when VS Code asks.              |
| **Claude Code, Codex, Gemini CLI, Copilot CLI, Qwen Code, OpenCode, Grok Build CLI** | Vibeboard sidebar → **Connect** (or the commands below).                           |
| **Cline, others**                                                                    | Vibeboard sidebar → **Copy MCP setup**, then paste it into the agent's MCP config. |

**Connect** opens a terminal in your folder with the `mcp add` command typed in; read it and press Enter. Vibeboard never edits an agent's config itself. The entry points at a stable copy of the server, `~/.vibeboard/server/dist/mcp.cjs`, which Vibeboard refreshes on every activation, so it keeps working after updates. The copy exists once Vibeboard has run in Grok Build or VS Code. Needs Node.js 20 or later on `PATH`.

The sidebar reads `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GEMINI_CLI_HOME`, `COPILOT_HOME`, `QWEN_HOME`, `XDG_CONFIG_HOME` (OpenCode) and `GROK_HOME` from the editor's environment, not your shell's.

Gemini CLI, Copilot CLI, Qwen Code, OpenCode and Grok Build CLI get a row in the sidebar's agent card only when their CLI is on the editor's `PATH` or the entry exists. Otherwise run **Vibeboard: Connect …** from the Command Palette.

After a Connect, restart any session of that agent that was already running: a running agent does not load a new MCP server.

**Agent rule.** Agents use Vibeboard when you ask for a mockup, a wireframe, a prototype or design variants, or say "the artboard", "the board" or "the canvas". To make that hold in every session of a repo (and in subagents), paste the agent rule into `AGENTS.md` or `CLAUDE.md` at the root of the open folder: the sidebar's **Agent rule** row shows **Found** or **Not found**, and **Copy rule** copies the text. Vibeboard only reads those two files, never writes them. With the rule but no server, an agent says Vibeboard is not connected instead of writing a scratch HTML file. With neither the server nor the rule, the only thing Vibeboard ships that can reach the agent is `.vibeboard/README.md`, and only if the agent reads that folder.

<details>
<summary><strong>Claude Code</strong></summary>

macOS or Linux:

```bash
claude mcp add --scope user vibeboard node ~/.vibeboard/server/dist/mcp.cjs
```

Windows PowerShell:

```powershell
claude mcp add --scope user vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

Claude Code tells the server your folder (MCP roots). A project-scope entry (`.mcp.json`) still wins over this user entry.

</details>

<details>
<summary><strong>Codex CLI</strong></summary>

macOS or Linux:

```bash
codex mcp add vibeboard node ~/.vibeboard/server/dist/mcp.cjs
```

Windows PowerShell:

```powershell
codex mcp add vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

Or in `~/.codex/config.toml` (an absolute path: Codex does not expand `~`):

```toml
[mcp_servers.vibeboard]
command = "node"
args = ["/Users/you/.vibeboard/server/dist/mcp.cjs"]
```

Start `codex` in your project folder: the server uses the folder it was started in.

</details>

<details>
<summary><strong>Gemini CLI</strong></summary>

macOS or Linux:

```bash
gemini mcp add --scope user vibeboard node ~/.vibeboard/server/dist/mcp.cjs
```

Windows PowerShell:

```powershell
gemini mcp add --scope user vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

Gemini CLI runs MCP servers, user-level ones included, only in a folder you trusted in Gemini. Start `gemini` in your project folder: the server uses the folder it was started in.

</details>

<details>
<summary><strong>Copilot CLI</strong></summary>

macOS or Linux:

```bash
copilot mcp add vibeboard node ~/.vibeboard/server/dist/mcp.cjs
```

Windows PowerShell:

```powershell
copilot mcp add vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

The add fails when a `vibeboard` entry exists: run `copilot mcp remove vibeboard` first. Start `copilot` in your project folder: the server uses the folder it was started in.

</details>

<details>
<summary><strong>Qwen Code</strong></summary>

macOS or Linux:

```bash
qwen mcp add --scope user vibeboard node ~/.vibeboard/server/dist/mcp.cjs
```

Windows PowerShell:

```powershell
qwen mcp add --scope user vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

Qwen Code tells the server your folder (MCP roots).

</details>

<details>
<summary><strong>OpenCode</strong></summary>

macOS or Linux:

```bash
opencode mcp add vibeboard '--' node ~/.vibeboard/server/dist/mcp.cjs
```

Windows PowerShell:

```powershell
opencode mcp add vibeboard '--' node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

Without the `--` OpenCode prints its help and adds nothing. It has no `mcp remove`: the add replaces an existing entry. OpenCode tells the server your folder (MCP roots).

</details>

<details>
<summary><strong>Grok Build CLI</strong></summary>

macOS or Linux:

```bash
grok mcp add vibeboard node ~/.vibeboard/server/dist/mcp.cjs
```

Windows PowerShell:

```powershell
grok mcp add vibeboard node "$HOME\.vibeboard\server\dist\mcp.cjs"
```

Start `grok` in your project folder: the server uses the folder it was started in.

</details>

<details>
<summary><strong>Upgrading from a hand-added entry</strong></summary>

An entry from an older README (a path into the versioned extension folder, or a pinned `VIBEBOARD_WORKSPACE_ROOT`) shows **Reconnect** in the sidebar, which replaces it. By hand: `claude mcp remove --scope local vibeboard` from the project folder, and `codex mcp remove vibeboard`, then add as above.

</details>

<details>
<summary><strong>How the server finds your workspace</strong></summary>

- The server asks the connected client for its workspace folders (MCP roots). It accepts `file://` URIs and plain absolute paths (the Grok Build agent sends paths). One unusable entry refuses the whole answer. The first folder is the default; `rootPath` selects another reported folder. A page ID never selects a project.
- Grok Build shares one MCP registration across windows, so its launch sets `VIBEBOARD_WORKSPACE_ROOTS` to `[]`: a Grok Build connection works only through its MCP roots and never uses the start folder. That one server follows the folders of the Grok Build window opened or reloaded last, so with two windows open an agent can see the other window's project: use one Grok Build window at a time (the agent skill stops when `artboardsDir` is not its project). A Grok Build client that does not send roots gets `NO_WORKSPACE`. When the client reports a folder change, calls still waiting to start are refused, never redirected.
- Only clients without roots support use `VIBEBOARD_WORKSPACE_ROOTS` (a JSON array of absolute paths; the first is the default), then `VIBEBOARD_WORKSPACE_ROOT` (one absolute path). An unset or empty variable is skipped. A set value that is not valid (malformed JSON, a relative or blank path, on Windows a path without a drive or share) returns `NO_WORKSPACE` and never falls back. `[]` turns off every fallback, `VIBEBOARD_WORKSPACE_ROOT` and the start folder included. Paths are used as given, without checking that the folder exists.
- A client without roots support and with neither variable set uses the folder the agent started the server in, unless that is your home folder, a filesystem root or a deleted folder (then `NO_WORKSPACE`). GUI clients without roots support often start servers in their own install folder, where an app update would delete your designs: give them `VIBEBOARD_WORKSPACE_ROOT` (**Copy MCP setup** includes it).
- Every `NO_WORKSPACE` message says what to fix and tells the agent to retry `list_artboards` once, then stop and tell you. The agent never writes artboard HTML, comments or layout under `.vibeboard/` by hand.

</details>

On connect, the server sends its agent skill ([`skills/vibeboard/SKILL.md`](./skills/vibeboard/SKILL.md)) as MCP instructions, so the agent learns the workflow. If your agent ignores server instructions, add that file to its instructions.

## MCP tools

Server name: `vibeboard`, 16 tools. Exact arguments and error codes are in the [agent skill](./skills/vibeboard/SKILL.md).

| Tool                  | What it does                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `list_artboards`      | One list of the page's frames (layout, measured `height`, `size`, `hash`) and the pages (`pages`, `openPageId`)                            |
| `set_artboard`        | Create a new artboard from HTML, or copy one (`from`), and place its frame (`after`, `group`, `width`)                                     |
| `read_artboard`       | Read an artboard's HTML and meta (defaults to the active one); a big one in slices (`offset`, `limit`), or one element by `selector`       |
| `update_artboard`     | Replace an artboard's HTML; needs `baseGeneration` and/or `baseHash`                                                                       |
| `edit_artboard`       | Change part of an artboard with exact find-and-replace edits, all or nothing; `baseHash` optional; `resolve` resolves the comment it fixes |
| `set_active_artboard` | Switch the active artboard                                                                                                                 |
| `delete_artboard`     | Move an artboard's files to `.vibeboard/deleted/` and take its frame off the canvas                                                        |
| `place_frame`         | Move one frame (`x` / `y` or `after`, `width`, `label`, `group`); returns `overlaps`                                                       |
| `export_artboard`     | Write the handoff to `.vibeboard/handoff/<exportId>/`; returns the last one (`reused: true`) when nothing in it changed                    |
| `list_comments`       | List comments on the open page, or the page `pageId` names (every unresolved one unless `status` set)                                      |
| `get_comment`         | Read one comment with its replies and its target's markup                                                                                  |
| `resolve_comment`     | Resolve a comment with a one-line note, shown as the agent's reply                                                                         |
| `create_page`         | Create a page with one blank artboard and open it (`open: false`: create only)                                                             |
| `open_page`           | Open a page in the panel; tools called without `pageId` then act on it                                                                     |
| `get_guide`           | Return the agent guide (the server instructions), whole or one section                                                                     |
| `extract_images`      | Move a frame's embedded base64 images (`src`, `poster`, `<style> url()`) into `.vibeboard/assets/` and point the frame at them             |

The artboard tools and `list_comments` take an optional `pageId`; `get_comment` and `resolve_comment` find the comment's page themselves.

The server also offers two prompts, which clients that support MCP prompts show as slash commands:

- `design`: start designing in Vibeboard.
- `handoff`: export the open page (or the page you name) and implement it from `IMPLEMENT.md`.

> **Tip:** agents may read and search artboard files with their own tools (results give each file's `path`), but they write only through the tools, never by editing `.vibeboard/` files. The tools check conflicts, take the workspace lock and keep the page and canvas layout valid. If MCP is denied or not connected, allowlist or connect the server; the agent tells you instead of editing `.vibeboard/` by hand.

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

While the panel is the active editor, the palette also lists its toolbar actions: **Fit All**, **Interact Mode**, **Edit Mode**, **Comment Mode**, **Toggle Comments Panel**, **Copy Open Comments for Agent**, **Keyboard Shortcuts** (the shortcut sheet, also `?` in the panel) and **Copy Frame Reference**, which copies the frame last selected (Enter or a click on its title). Each of the others runs what its key runs.

Logs: **View → Output → Vibeboard**.

## Limits

Facts, not a roadmap. The ones you are most likely to meet:

- **Trusted folders only.** Design HTML is executable workspace content, so untrusted workspaces are unsupported.
- **First folder only.** In a multi-root workspace the panel shows the first folder. MCP tools see every folder and take an optional `rootPath`.
- **Self-contained frames.** No external scripts, images, fonts or stylesheets, and no inline event handlers. Images and videos load from `.vibeboard/assets/` through static references only (`src`, `srcset`, `poster`, `url()` in `<style>`); one set from script or in a `style="..."` attribute does not load. A write that adds a `data:` image over 8 KB returns a warning. `extract_images` moves a frame's embedded images in `src`, `poster` and `<style>` `url()` into `.vibeboard/assets/`, and lists the ones it leaves (in `srcset`, a `style="..."` attribute or a script, for example).
- **Restart after an update.** The old MCP server runs until the editor quits. In Grok Build, MCP settings may also show **0 tools** until you toggle the server off and on.
- **Direct file edits can be lost.** A write that skips the tools also skips the workspace lock, and an `update_artboard` or `edit_artboard` can overwrite it.

The full list, with the locking and sandbox details: [Known limits](./docs/limits.md).

## Contributing

Building, debugging (F5), tests and the manual checks are in [CONTRIBUTING.md](./CONTRIBUTING.md). Agents start at [`AGENTS.md`](./AGENTS.md).

## License

[MIT](./LICENSE)
