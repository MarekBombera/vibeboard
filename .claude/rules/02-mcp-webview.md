---
description: MCP tools, disk layout and lock, webview CSP and message invariants
globs: src/**,package.json
paths:
  - src/**
  - package.json
alwaysApply: false
---

# MCP + webview contracts

## MCP tools

Names: `src/mcp/toolNames.ts`; Agent-facing contract: shipped `skills/vibeboard/SKILL.md` (sync rule: `AGENTS.md`). Non-obvious facts:

- Args (11g1): each tool declares a `zod/mini` `z.strictObject` registered through `zodToolInput` (advertised JSON Schema; its `validate` passes through so the SDK never answers with its own text). `runQueued` parses with `parseToolArgs` first, before roots (`get_guide` calls `parseToolArgs` itself): an unknown key (named even when a required field is missing too; the SDK's `arguments` parse drops a `__proto__` key before ours) or a wrong type is `INVALID_ARGS` with the field's authored message. Rules the schema cannot express run after roots: `parseArtboardId` (`set_artboard` runs it in `beforeResolve`, before a fresh project is created), `requirePageId`, `parsePageTitle`, the comment trim rules, `update_artboard`'s needs-a-base rule.
- No `open_artboard`: `set_artboard` creates and may set active and open the panel.
- `update_artboard` requires `baseGeneration` or `baseHash`; mismatch is a conflict. `read_artboard` defaults to the active artboard.
- `export_artboard` writes every frame to `handoff/<exportId>/` and takes no `artboardId` (a stray one is an unknown key). `handoff_status` is stale when a frame's HTML changed or a frame was added or removed since the last export.
- Pages (10c): `list_pages`, `create_page` (blank `artboard`, opens the page; a never-opened folder's blank page-1 is adopted), `open_page` in `pageTools.ts`, on plain `runQueued`. Every other tool but `get_guide` runs through `runOnOpenPage`, which resolves once, reads the title before the op and adds `page: { id, title } | null` to success results. A malformed `pageId` is `INVALID_ARGS`; an unknown one `PAGE_NOT_FOUND`. `get_comment` / `resolve_comment` name the page that holds a comment missing from the open page.
- `place_frame` returns every frame. `list_comments` defaults to every unresolved comment and returns `replyCount`, not `replies` (`targetMissing: null` = unchecked); `get_comment` has replies, flags checked against disk; `resolve_comment`'s `note` is stored as an agent reply.
- Prompts (12a): `design` and `handoff` in `prompts.ts`, no arguments, fixed text, no disk, roots or `runQueued`. The skill names every prompt (`agentSkill.test.ts`).
- `get_guide` (13a, `guideTool.ts`): read-only, no `rootPath`, roots, queue or disk; returns the instructions `initialize` sent (read once per server), whole or one `##` section (`guideSection`); no `page` in its result. Missing guide: `DISK_ERROR`.

## Disk and lock

`.vibeboard/`: `project.json` (version 1: `openPageId`, `pages`); `pages/<pageId>/` with `manifest.json`, `canvas.json`, `comments.json`, `artboards/<id>.html` + optional meta; `artboards`, a tombstone FILE (never a directory) so a stale server that expects a root `artboards/` folder fails instead of writing (cursor-design 0.4 only uses `.cursor-design/`); and at the root `handoff/<exportId>/`, `deleted/<id>-<stamp>/`, `tokens.json`, `assets/`, `.lock`, `.ensure-panel`, and `README.md` (13a: written `wx` by the resolver, never overwritten, a failure only logged). Multi-artboard per page, one active, no gallery. Users gitignore it.

- Every MCP handler but `get_guide` and every host entry point calls `resolveOpenPage` (`src/disk/openPage.ts`) once per call, after the trust check, and passes the `PageLocation` down; never re-resolve inside an op (`createPage` and `openPage` resolve again by contract, lock-free after the first). It migrates a 0.4 root layout into `pages/page-1/` (resumable, never overwrites; `MIGRATION_CONFLICT` when both copies exist), rebuilds a lost `project.json` from the page folders, and creates a fresh project only with `createIfFresh` (`set_artboard`, `createPage`, Open Artboard). Per-page paths come from the `pageId` builders in `layout.ts`; root files take `page.workspaceRoot`. Panel requests resolve through `resolveRequestedPage` instead: it calls `resolveOpenPage` once, then checks the requested id is indexed with a folder.
- MCP serializes its writes (`enqueueDiskOp`). Every `canvas.json` / `comments.json` read-modify-write, `updateArtboard`'s HTML + meta read-compare-write and the export tail (meta refresh + manifest write, after a re-read) run under the cross-process `withWorkspaceLock` (`.vibeboard/.lock`, `WORKSPACE_BUSY` after 2 s), shared by MCP and the panel.
- Page ops (`src/disk/pageOps.ts`): `createPage` claims `pages/page-<n>` and writes its artboard lock-free (it relies on `createArtboard` staying lock-free), then indexes it under the lock; `deletePage` writes the index first, then moves the folder to `deleted/<id>-<stamp>/`; ids are never reused. `listPages` and `findCommentPage` (`src/disk/comments.ts`) are lock-free readers and never resolve.
- The lock is not re-entrant: never call a disk-lib function that takes it (`resolveOpenPage`, `resolveRequestedPage`, `createPage`, `openPage`, `renamePage`, `deletePage`, `updateArtboard`, `editArtboard`, `exportArtboard`, `placeFrame`, `addComment`, `replyToComment`, `setCommentStatus`, `markCommentsSent`, `resolveComment`) inside `withWorkspaceLock`.
- MCP denied or missing: the skill tells the agent to say Vibeboard is not connected and stop; never edit `.vibeboard/` by hand. No `project.json` yet: the user opens the panel once to migrate; never create `pages/` or `project.json` by hand.

## Webview CSP and messages

Before CSP or webview work: `npx -y modern-web-guidance@latest search "<use case>"`, then retrieve.

1. Never eval artboard HTML in parent chrome.
2. Nested iframe `sandbox="allow-scripts"`; artboard JS is required. The blob frame inherits the chrome CSP, so `stampArtboardHtml` puts the chrome nonce on every artboard script and style, and adds `FRAME_CSP` (inline only, no sources) first in head (after the artboard's meta charset, which moves up): a nonce'd `<script src>`, including one a script injects with the nonce it read at runtime, never loads. The chrome CSP allows style attributes (`style-src-attr 'unsafe-inline'`); inline `on*` handlers stay blocked.
3. Iframe-to-chrome `postMessage` is untrusted.
4. `asWebviewUri` + `localResourceRoots`.
5. Message invariants. Shapes and rules: `src/host/chromeMessageSchema.ts` (chrome → host schema), `src/webview/hostMessageGuard.ts` (host → chrome schema and parse), `src/webview/hostMessages.ts` (host ↔ chrome types, inferred from both schemas), `src/webview/frame/frameMessageSchema.ts` (frame → chrome schema and parse, chrome-only), `src/webview/frame/frameMessages.ts` (frame ↔ chrome types, frame → chrome inferred from that schema; the hand chrome → frame guard) and the "Message contract (shipped)" table in `blueprint/context/system-map.md`, which is the normative contract.
   - Both directions are strict `zod/mini` objects: an unknown key, or one bad entry in a list, rejects the whole message (11g2; frame → chrome too, 11g3; on chrome → host and frame → chrome, an own `__proto__` key in a style map, as in `cd:pick` or `comment:create`, is dropped by zod, not rejected). The chrome only `import type`s `chromeMessageSchema.ts`, so it stays node-free and out of chrome.js; the frame runtime never imports zod (`frameMessages.ts` only `import type`s `frameMessageSchema.ts`; `runtime.test.ts` guards it), and lint bans classic `zod`, `zod/v4/core`, `zod/compile` and any `.compile` / `.withParser` everywhere (`zod/mini` only; `src/zodImports.test.ts` keeps every zod import the namespace `z`).
   - Chrome to host is untrusted: parsed by `parseChromeMessage`; a failure is refused with the request's copy and logged with the zod issue as `cause`. Each attempt with a valid `requestId` is answered once, never replayed.
   - Page-bound chrome requests carry `pageId`. The host acts on that page via `resolveRequestedPage`, never the page open now.
   - `page:open`, `page:rename` and `page:delete` (10d) carry a target `pageId`, not a page-bound one, and `page:create` none (`hostBridge` adds none). Each is answered once by `page:saved` (a cancelled delete included) or `ui:error`, then the host calls `refreshPanel`. The delete confirm is the host's native modal, never chrome UI.
   - Host to chrome state (canvas, status, comments) is held until `artboard:ready` and re-sent on a webview reload.
   - Frame to chrome is allowlisted by source window and typed (`parseFrameMessage`, `frameMessageSchema.ts`). The runtime accepts chrome to frame only from the parent it captured at load (`parseChromeFrameMessage`).
   - The tagged frame copy (`data-cd-src="N"`, `sourceTags.ts`) never reaches disk, export, comment flags or `read_artboard`; frame `hash` is `hashHtml` of the disk HTML, never the tagged copy.
   - Copy for Agent writes `vscode.env.clipboard` before `markCommentsSent`: a failed write marks nothing sent.
   - Undo / redo writes only bytes the host's history holds, never HTML from the chrome. `cd:key` undo / redo counts in Edit and Comment mode, from the history frame while it holds focus; a chrome Cmd/Ctrl+Z always steps in Edit and in Interact or Comment only when the history can step (else it passes on to the editor).
6. Sidebar (12f): the `vibeboard.home` webview view has its own shell (`src/panel/sidebarHtml.ts`) and CSP, exactly `default-src 'none'; style-src 'nonce-N' cspSource; script-src 'nonce-N' cspSource; img-src cspSource` (no `style-src-attr`, frames or connects; command URIs off). Its messages parse through `src/webview/sidebar/sidebarMessages.ts` (strict `zod/mini`, node-free, value-imported by the host and the sidebar): `sidebar:state` host → sidebar is the whole state, re-sent on `sidebar:ready`; the six sidebar → host actions are fire-and-forget (no request ids, no answers): `sidebar:ready` gets the state re-sent, the other five (`sidebar:open`, `sidebar:open-window`, `sidebar:connect`, `sidebar:copy-setup`, `sidebar:copy-rule`) run commands through `actionCommand`; malformed: dropped, the host logs `sidebar.message` with the zod issue as `cause`. Links are plain `https` anchors, never `command:` URIs or messages.
7. A design's own script can post any cd:* message. Chrome renders frame data as text or geometry only, never `{@html}`. cd:pick fields are capped and charset-checked (caps in `layout.ts`, field schemas in `commentFields.ts`, checked by `frameMessageSchema.ts`; `comments.json` reuses them); Edit mode's `edit.*` fields are shown only as field values and placeholders, never put in an Agent prompt. Anything bound for an Agent prompt is sanitized again first (`commentPrompt`, `toOneLine`).
