# Change Log

All notable changes to the "vibeboard" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [0.5.6]

- Upgrading: an MCP server you added by hand (Claude Code, Codex, ...) points at the old extension folder. Change `bombic.vibeboard-0.5.5` to `bombic.vibeboard-0.5.6` in that agent's config. Entries made with **Connect** point at `~/.vibeboard/server/` and need nothing.
- Design skills show when they are installed: a skill found in the project, in your user folder or among your Claude Code plugins gets an **Installed** badge and **Install again**, and **Vibeboard: Design Skills** marks it. The card updates when the install command ends, the terminal closes or the window gets focus.
- Four more design skills: Taste (Leonxlnx, MIT), Hallmark (Nutlope and Together AI, MIT), Emil Design Engineering (Emil Kowalski, MIT) and Interfaces (Jakub Krehel, MIT; one command installs its UI polish, typography, color and layout skills).

## [0.5.5]

- Upgrading: an MCP server you added by hand (Claude Code, Codex, ...) points at the old extension folder. Change `bombic.vibeboard-0.5.4` to `bombic.vibeboard-0.5.5` in that agent's config. Entries made with **Connect** point at `~/.vibeboard/server/` and need nothing.
- Install from the Extensions view: Vibeboard is on the VS Code Marketplace and on Open VSX (Grok Build, Windsurf). The README and the install docs link both listings and put building the `.vsix` last.
- Cursor is now Grok Build: the README and docs say "Grok Build (Cursor)" on first mention, and Cursor Agent is now the Grok Build agent.
- Known limits: `extract_images` moves every embedded image in `src`, `poster` and `<style>` `url()`, not only those over 8 KB, and lists the ones it leaves.

## [0.5.4]

- Upgrading: an MCP server you added by hand (Claude Code, Codex, ...) points at the old extension folder. Change `bombic.vibeboard-0.5.3` to `bombic.vibeboard-0.5.4` in that agent's config. Entries made with **Connect** point at `~/.vibeboard/server/` and need nothing.
- Agents reach the tools on a fresh connection: Cursor answers `roots/list` with plain folder paths, which the MCP server now accepts, so `list_artboards` no longer returns `NO_WORKSPACE` there. Every workspace refusal says what to do (open the folder in the editor, or set `VIBEBOARD_WORKSPACE_ROOT(S)`), to retry once, and never to edit `.vibeboard/` files by hand.
- Resize frames only in Edit mode: the width handles show only in Edit, and Alt+← / Alt+→ change a frame's width only there (elsewhere the key passes through). Switching mode mid-resize reverts it, like Esc. Moving frames and agent-set widths are unchanged.
- Copy and paste text in a frame: select text in Interact mode (or while editing text in place in Edit) and Cmd/Ctrl+C copies it. Cmd/Ctrl+V in a frame's text field pastes plain text, in a trusted workspace while the panel has focus; the first paste in a workspace asks first (**Allow Paste**), then you press Cmd/Ctrl+V again.
- Middle-mouse panning that starts inside a frame tracks the pointer 1:1 at any editor zoom, also across frame edges, and stops on release.
- Move earlier / Move later show what they do and their shortcut after a short hover or on keyboard focus, and hide at once on leave, click, blur or Esc.
- Embedded images: `set_artboard`, `update_artboard` and `edit_artboard` warn when a write adds a `data:image` over 8,192 decoded bytes. New MCP tool `extract_images` (16 tools) moves a frame's embedded images into `.vibeboard/assets/` (one file per image, named by its content hash, shared across frames) and rewrites the frame in one write; images it cannot move are listed, not changed.
- Section reads: `read_artboard({ artboardId, selector })` returns only the one element the CSS selector matches, as its source markup with `start`, `end` and `occurrences`, so an agent can edit it with `edit_artboard` without reading the whole frame. No match is `SELECTOR_NOT_FOUND`, more than one `SELECTOR_AMBIGUOUS`; a section larger than one read returns `tooLarge` with its range.

## [0.5.3]

- Edit text in place: in Edit mode, double-click any text in a frame (or press **Edit text** in the Inspector) and type where it sits. A sentence with links, bold, `<code>` or other inline elements is edited as a whole, and the save rewrites only the words you changed: every tag and attribute stays byte for byte. Enter or clicking away saves, Esc cancels, paste is plain text, and deleting all of a link's text removes the link (Undo brings it back). Text mixed with a block element, a comment or an SVG still asks the Agent.
- Upgrading: an MCP server you added by hand (Claude Code, Codex, ...) points at the old extension folder. Change `bombic.vibeboard-0.5.0` to `bombic.vibeboard-0.5.3` in that agent's config.
- Fewer tools, smaller results (15 MCP tools): `list_artboards` returns one `frames` list (each entry has `artboardId`, the layout, `title`, `size`, `hash` and `generation`) plus `pages` and `openPageId`, so `list_pages` is gone and the `artboards` array and per-entry `active` are dropped. `export_artboard` returns the last export with `reused: true`, writing nothing, while it is still current (no frame's HTML, layout, tokens or page title changed), so `handoff_status` is gone. `viewport` is no longer an argument of `set_artboard` / `update_artboard` nor in any result (artboard meta files keep it). Scripts that call the removed tools or read the removed fields must move to `list_artboards` and `export_artboard`.
- Smaller prefix for every agent: `get_guide` takes two more sections, `edit` and `comments` (those workflows alone), and the guide now ends with the line `End of guide.`, so an agent can tell it arrived whole; the `get_guide` description says the call is not needed then. The `get_comment` and `edit_artboard` descriptions are shorter (the tool list shrinks by about 1.2k characters), and the guide's first steps start designs and edits, not comment work, at `list_artboards()`.
- `resolve_comment` now returns only `id`, `status` and `page`. Scripts that read `replies` or other comment fields from its result must call `get_comment`.
- Fixing a comment takes one call fewer: `edit_artboard` takes an optional `resolve: { commentId, note }` and, after the edit writes, resolves that comment of the same frame with the note as the agent's reply. Every check runs before the write; a resolve that fails after it comes back as `resolveError` with the next step, never as a failed edit. Copied comment prompts now ask for `get_comment`, then `edit_artboard` with `resolve`. `resolve_comment` stays for fixes on another frame and comments an earlier edit already fixed.
- Comments carry the source: `get_comment` returns the target element's exact markup from the file (`source`, whole, up to 2000 characters) how often it occurs there (`sourceCount`) and which occurrence it is (`sourceOccurrence`), or `noSource` saying why there is none. With one occurrence the agent fixes a comment with no read or search: `get_comment`, then `edit_artboard` with `find` set to `source` (and `resolve`, above).
- Native reads: tool results carry the artboard file's absolute `path`, and agents read and search that file with their own tools instead of paying for the whole document through `read_artboard` (still the fallback when a reader cuts long lines). `edit_artboard`'s `baseHash` is optional: without it the edits apply to the bytes on disk now, and a write that lands meanwhile is a `conflict`, never lost. Writes stay on the tools.
- Design skills: the sidebar's **Design skills** card and **Vibeboard: Design Skills** list Impeccable (Paul Bakaus, Apache-2.0), Frontend Design (Anthropic, Apache-2.0) and Web Design Guidelines (Vercel, MIT), each with its creators, maintainers, license and GitHub link. **Install** types the skill's own install command into a terminal for you to review and run; Vibeboard never downloads or bundles a skill.
- Drag to reorder: in Edit mode, drag the selected element among its siblings; a line shows where it lands, release moves it, Undo puts it back. It is refused, pointing at **Move earlier** / **Move later**, where the page's CSS decouples the visual order from the file's.
- Move element: in Edit mode, Alt+↑ / Alt+↓ (in the frame or on its title) or the Inspector's **Move earlier** / **Move later** swaps the selected element with the element next to it in the same parent. It stays selected, so you can press again; Undo puts it back.
- Delete element: in Edit mode, Backspace or Delete (in the frame or on its title) or the Inspector's **Delete element** removes the selected element from the file, with an **Undo** toast that also says when comments lost their target. Undo restores it and selects it again.
- Go to: **Vibeboard: Go to...** (`G` or Cmd/Ctrl+Shift+O in the panel) jumps to any page or frame; a frame jump opens its page, centres and flashes the frame. **Vibeboard: Open Page** is in the Command Palette. While the panel is the active editor, the palette also lists Fit All, the three modes, Toggle Comments Panel, Copy Open Comments for Agent and Keyboard Shortcuts.
- Frame placement: `set_artboard` places every new frame itself, never on top of another: `after` puts it at the end of that frame's row (a new version or state), `group` at the end of that group's row, neither in a new row below every frame; `width` sets its width. `place_frame` takes `after` and reports the frames it now `overlaps`. Rows use real heights: the panel keeps each frame's last measured height as a hint in the page's `frame-heights.json`, and `list_artboards` reports it.
- New MCP tool `edit_artboard`: a small change to an artboard of any size is one small call of exact find-and-replace edits (all or nothing, checked against `baseHash`), and the result carries the new `generation` and `hash`, never the HTML. Copied comment prompts now name it and open with a line saying they come from Vibeboard.
- MCP prompts `design` and `handoff`: clients that support MCP prompts show them as slash commands. Each one points the agent to the vibeboard skill.
- One-click agent connect: the sidebar's **Connect Claude Code** / **Connect Codex** open a terminal with the `mcp add` command typed in, **Reconnect** replaces an out-of-date entry, and **Copy MCP setup** covers other agents. Entries point at a stable server copy in `~/.vibeboard/server/`, refreshed on every activation, so they survive extension updates.
- Connect for more agents: Gemini CLI, Copilot CLI, Qwen Code, OpenCode and Grok Build CLI get the same **Connect** / **Reconnect** as Claude Code and Codex, shown in the sidebar when their CLI is on `PATH` or an entry exists, and always in the Command Palette.
- MCP server: a client without roots support and without `VIBEBOARD_WORKSPACE_ROOT(S)` now uses the folder it started the server in (never the home folder or a filesystem root).
- Sidebar: a Vibeboard icon in the Activity Bar with an Open Vibeboard button, the agent connection status, the issue tracker and changelog links, and a Pages list that opens a page in the panel.
- Stale comments recover in place: a comment whose frame changed while you typed keeps its text and asks for one more click, and **Vibeboard: Reload from Disk** (also offered when a comment is refused as out of date) re-reads the open page and reloads every frame.
- Redesigned sidebar: a logo header with the version and a Beta badge, a full-width **Open Vibeboard** button, a **Connect your agent** card with the MCP server status and one row per agent (status and its Connect, Reconnect or Install action), an "Also supported when installed" line naming the other supported agents whose CLI was not found, and footer links with icons. The Pages list is unchanged.
- Agents always use Vibeboard: the server instructions open with when to use Vibeboard (mockups, wireframes, prototypes, variants, "the artboard / board / canvas") and never to answer with a scratch HTML file; the key tool descriptions start with "Vibeboard design canvas"; a new `get_guide` tool returns the whole guide for clients that cut instructions (15 tools); `.vibeboard/README.md` tells agents to use the tools; the sidebar's **Agent rule** row shows whether `AGENTS.md` or `CLAUDE.md` holds the Vibeboard rule and copies it; after a Connect, a one-time hint says to restart that agent's running sessions. The guide no longer tells agents to edit `.vibeboard/` files directly.
- Agents can work on any page without moving your panel: the artboard tools and `list_comments` take an optional `pageId`, comment tools find the comment's page, and `create_page` takes `open: false`.
- First run: the empty panel shows whether an agent can reach Vibeboard (with **Connect an agent**), a starter prompt with **Copy prompt**, "press C to comment" and **Take the tour**; a six-step Get started walkthrough opens from the sidebar's **Get started**, the panel and **Vibeboard: Get Started**; **Vibeboard: Copy Starter Prompt** copies the prompt.
- Open in new window: a second sidebar button (and **Vibeboard: Open Artboard in New Window**) opens the panel and moves it into its own OS window.
- Fixed: an Agent's write no longer brings an open Vibeboard panel's tab to the front, visible or hidden (LT-14). With no panel open, the first write still opens one beside your editor without taking focus.
- Agent work awareness: a chip with **Show** for Agent frames off screen, a dot on each frame label the Agent added or changed until you see it, a dot on the Pages button and row for changes on another page, and a badge on the Vibeboard Activity Bar icon (with `updated` Pages rows) while the panel is not visible.
- Placing or dragging a frame never moves another frame: frames nobody placed are pinned where they stand. Agents fill a page's blank starter frame instead of adding beside it, and Codex finds Vibeboard from its first instruction line.
- Frame rename and delete: F2 or a double-click on a frame's title renames it; Delete or Backspace on its focused title (or the title's right-click menu) deletes it, with an **Undo** toast. Deleted files move to `.vibeboard/deleted/` and are never destroyed. New MCP tool `delete_artboard` (16 tools).
- Side panels: the toolbar's comments toggle reads **Comments** with its unresolved count; the comments panel and the inspector share one header with a close button (its tooltip names the key: `Shift+C`, `E`); drag a panel's left edge, or focus it and use `←` / `→` (Shift: 64 px), `Home` / `End`, to resize it (double-click resets). The canvas keeps at least 320 px, and each panel's width is kept while the Vibeboard tab stays open.
- Middle-button pan: hold the middle mouse button and drag to pan the canvas in every mode, from the empty canvas, a frame title, a resize handle, a pin or inside a frame (the design never sees the middle button). The exported `canvas.html` scrolls the same way.
- Frame titles read at a glance: larger, full-contrast text, no icon until you hover or focus the title, and a long title keeps its ending ("…v3", "…v4"). A frame written without a title is now called `Frame`.
- Changed: **Vibeboard: Open Artboard** is now **Vibeboard: Open**, and **Vibeboard: Open Artboard in New Window** is **Vibeboard: Open in New Window** (same command ids, so keybindings keep working). The panel tab reads `Vibeboard · <page title>`, and everything the panel, sidebar and notifications say calls them frames on a canvas; disk errors in the panel get plain panel copy. New frames written without a title are called `Frame`; existing frames keep their `Artboard` title. Agent tool names keep "artboard".

## [0.5.0]

- Upgrading: an MCP server you added by hand (Claude Code, Codex, ...) points at the old extension folder. Change `bombic.vibeboard-0.1.0` to `bombic.vibeboard-0.5.0` in that agent's config.
- Pages: several designs per workspace, each with its own frames, layout and comments. A Pages menu switches the stage; new MCP tools `list_pages`, `create_page` and `open_page` (14 tools). An existing `.vibeboard/` moves into `pages/page-1/` once.
- Quality pass (11a–11h): one panel refresh path, host code on small ports with real-disk tests, a smaller comments module, zod parsing at every trust boundary, and a gated architecture diagram.
- Renamed from cursor-design to Vibeboard Design (extension id `bombic.vibeboard`): commands `vibeboard.*`, MCP server `vibeboard`, env `VIBEBOARD_WORKSPACE_ROOT(S)`, Agent skill `skills/vibeboard/`, workspace folder `.vibeboard/`. On activation a trusted workspace's `.cursor-design/` is moved to `.vibeboard/` once; when both exist, `.vibeboard/` is used and a warning says the old folder was ignored.
- README: setup for agents other than Cursor and VS Code.
- Agent-agnostic: any MCP-capable agent drives the artboard. VS Code now registers the MCP server itself (`mcpServerDefinitionProviders`, Cursor keeps its own API, never both); the server sends the Agent skill as MCP instructions to every agent; panel copy says "your agent" instead of Cursor Agent.
- MCP server takes the workspace folder from the client (MCP roots), so with several Cursor windows open the agent writes into its own window's folder; `VIBEBOARD_WORKSPACE_ROOT(S)` is now the fallback for clients without roots support. A window with no folder open no longer replaces the server registration, and closing a Cursor window no longer unregisters the server the other windows use.
- Upgrading from cursor-design: uninstall the old `cursor-design.cursor-design` extension and quit Cursor first (an old extension or MCP process recreates `.cursor-design/`), delete `~/.cursor/skills/cursor-design/`, and allowlist the `vibeboard` MCP server. If you committed `.cursor-design/`, commit the move to `.vibeboard/`.

## [0.4] - 2026-11-20

- Edit mode: click an element and change its text, font size, colour, padding or margin in the inspector; the save changes only that spot of the artboard HTML.
- Undo / Redo for panel edits.
- 11 MCP tools, unchanged.

## [0.3] - 2026-11-18

- Svelte chrome, frame drag and resize.
- Comments for the Agent: Comment mode, pins, Comments panel, Copy for Agent.
- MCP tools `list_comments`, `get_comment`, `resolve_comment` (11 tools).

## [0.2] - 2026-10-18

- Multi-frame canvas: many fixed-width frames on a zoomable, pannable stage.
- MCP tool `place_frame`; `list_artboards` returns the layout.
- Export writes every frame, an `IMPLEMENT.md` index and a view-only `canvas.html`.

## [0.1.0] - 2026-09-13

- Artboard panel (host chrome + sandboxed HTML iframe)
- Seven MCP tools against disk SoT (`set_artboard`, `update_artboard`, `read_artboard`, `list_artboards`, `set_active_artboard`, `export_artboard`, `handoff_status`)
- Generation/hash conflict on `update_artboard`
- MCP-unavailable banner
- Export handoff + stale badge
- `.vsix` build (`pnpm vsix`)
