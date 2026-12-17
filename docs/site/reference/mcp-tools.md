---
title: MCP tools
description: 'The vibeboard MCP server offers 16 tools and two prompts, supports pageId, and reports errors as a code and a message.'
sidebar:
  order: 2
---

This page lists the tools and prompts the Vibeboard MCP server gives your agent, and what its error codes mean.

The server is named `vibeboard` and offers 16 tools. For exact arguments, see the [agent skill](https://github.com/MarekBombera/vibeboard/blob/main/skills/vibeboard/SKILL.md).

## Tools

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

The artboard tools and `list_comments` take an optional `pageId`. `get_comment` and `resolve_comment` find the comment's page themselves.

## Prompts

The server also offers two prompts. Clients that support MCP prompts show them as slash commands.

- `design`: start designing in Vibeboard.
- `handoff`: export the open page (or the page you name) and implement it from `IMPLEMENT.md`.

## Reading and writing files

Agents may read and search artboard files with their own tools; results give each file's `path`. They write only through the tools, never by editing `.vibeboard/` files. The tools check for conflicts, take the workspace lock and keep the page and canvas layout valid.

If MCP is denied or not connected, allowlist or connect the server. The agent tells you instead of editing `.vibeboard/` by hand.

## Errors

A failed tool call returns a JSON object with a `code` and a `message`. The message names the next step, and your agent usually acts on it. Here is what each code means for you.

- **`conflict`, `FIND_NOT_FOUND`, `FIND_AMBIGUOUS`**: the agent's edit didn't line up with the file. The agent re-reads it and retries.
- **`SELECTOR_NOT_FOUND`, `SELECTOR_AMBIGUOUS`**: the agent read one element by `selector`, and the selector matched nothing in the file's source (an element a script adds is never found), one element without an exact range in the file, or more than one. The agent searches the file or narrows the selector.
- **`WORKSPACE_BUSY`**: another write was in progress. The agent retries the same call. After a crashed write, it can last 30 seconds.
- **`ARTBOARD_NOT_FOUND`, `ARTBOARD_EXISTS`, `INVALID_ARTBOARD_ID`**: the agent used a frame id that doesn't exist, already exists or has bad characters. For a missing id it looks up the real ids; for an existing one it updates that frame or picks a new id.
- **`INVALID_ARGS`**: the agent sent wrong arguments. When the message names a cap (100 pages, a full comment thread, 500 comments on a page), the agent shows it to you. When it says the server is older than the extension, restart the agent or the editor.
- **`INVALID_ROOT`**: the agent named a folder that isn't one of your workspace folders. It retries with one of the folders the error lists.
- **`NO_WORKSPACE`**: the server can't tell which folder to use. The message says what to fix (open the project folder in the connected editor window, start the agent in your project, or fix the server setting it names). The agent then calls `list_artboards` once more, and stops and tells you if it still fails; it never writes design files under `.vibeboard/` by hand. See [How the server finds your workspace](/docs/getting-started/connect-your-agent/#how-the-server-finds-your-workspace).
- **`COMMENT_NOT_FOUND`, `COMMENT_RESOLVED`**: the agent can't find the comment (it lists comments one page at a time), or it is already resolved.
- **`PAGE_NOT_FOUND`**: the page id is wrong. If the message names a missing folder, the agent tells you.
- **`CORRUPT_MANIFEST`, `UNSUPPORTED_SCHEMA_VERSION`, `CORRUPT_META`, `CORRUPT_CANVAS`, `UNSUPPORTED_CANVAS_VERSION`, `CORRUPT_COMMENTS`, `UNSUPPORTED_COMMENTS_VERSION`, `CORRUPT_PROJECT`, `UNSUPPORTED_PROJECT_VERSION`, `MIGRATION_CONFLICT`**: a `.vibeboard/` file is broken, comes from a newer version, or exists in two places. The agent tells you which file and doesn't overwrite it unless you agree. For `MIGRATION_CONFLICT`, it never moves or deletes either copy.
- **`DISK_ERROR`**: reading or writing a file failed. The details are in **View → Output → Vibeboard**.

When the tools are unavailable, or you declined a tool call, the agent never edits `.vibeboard/` files. Instead it asks you to enable the vibeboard MCP server. In Grok Build (Cursor), a server listed with **0 tools** needs to be toggled off and on. If `.vibeboard/project.json` is missing, open the panel once with **Vibeboard: Open**.
