---
description: One job per function, module ownership, reuse before writing a helper, and the disk / host / MCP invariants (chrome in rule 08).
globs: src/extension.ts,src/commands/**,src/host/**,src/panel/**,src/mcp/**,src/disk/**,src/types/**
paths:
  - src/extension.ts
  - src/commands/**
  - src/host/**
  - src/panel/**
  - src/mcp/**
  - src/disk/**
  - src/types/**
alwaysApply: false
---

# Single job: host, MCP, disk

A function does **one job**; its name is that job. A module that grows a second hero (disk write vs MCP tool vs panel HTML) extracts a real job, never a forwarder. Process-global I/O policy (write serialization) lives in the write leaf, not a parse module.

| Kind | Lives in | Owns |
|------|----------|------|
| Extension host | `src/extension.ts`, `src/commands/`, `src/host/`, `src/panel/openArtboardPanel.ts`, `src/mcp/registerVibeboardMcp.ts` | activate, commands, panel, watchers, MCP registration, `postMessage` |
| MCP process | rest of `src/mcp/` | stdio tool handlers over the disk lib; no UI, no `vscode` |
| Disk SoT | `src/disk/` | `.vibeboard/` CRUD, parse, hash; no MCP transport, DOM, `vscode` |
| Webview chrome | `src/webview/`; shells `src/panel/artboardChromeHtml.ts`, `src/panel/sidebarHtml.ts` | render what the host posts; no MCP, no fs (rule 08) |

## Reuse before writing

Before writing a helper, grep `src/` for the job (`rg "export (const|function) <verb>" src`) and read the owner's exports; extend it, never add a twin. `src/exportNames.test.ts` fails when two modules export the same name; a twin under a new name is still a bug.

Invariants ("the one X": no second implementation anywhere):

- Disk: artboard HTML edits go through `rewriteArtboard` (compare-and-write); the manifest active id through `writeManifestActive` (required `setBy`); every `comments.json` write through `changeCommentsFile` (`comments.ts`). An id reaches a path only after `isPageId` / `isArtboardId` / `isArtboardHash`; never a second regex. Disk JSON uses `isJsonRecord` (rejects arrays); frame messages use `isRecord`. A new failure is a new `errors.ts` subclass with a `code`; panel UI copy of a disk error goes through `toSafeArtboardErrorMessage`. `layout.ts`, `editValues.ts`, `commentFields.ts` and `patchEdits.ts` stay node- and parse5-free (the chrome imports them). Constants the frame runtime or chrome import live in `layout.ts`, never in a parse5 module. `commentFields.ts` is never value-imported by `layout.ts`, `frameMessages.ts` or the frame runtime. `handoffCanvasHtml.ts` embeds `frame/runtime.ts?iife` and `stageGeometry.ts?iife`; never hand-copy either.
- Host: never re-implement disk I/O; go through `artboardDisk.ts` or `src/disk`. Every panel snapshot post goes through `refreshPanel`. Every chrome request handler and `placeFrameFromChrome` start with `panelRequest`; the one exception is `answerClipboardRead` (`panelClipboard.ts`), which reads no disk and gets a parsed `requestId`. Panel handlers never reject and answer once per attempt. `panelRequestCopy.ts` owns all panel answer copy, never Agent copy. Every host request and refresh handler takes `PanelPorts`, never imports its I/O. CSP nonces come only from `createCspNonce` (both shells).
- Host modules with no `vscode` import: `chromeMessageSchema`, `chromeMessages`, `panelRequestCopy`, `editHistory`, `commentPrompt`, `panelOutbox`, `panelRequest`, `panelEdit`, `panelComments`, `panelPages`, `panelAssets`, `panelClipboard`, `artboardDisk`, `refreshPanel`, `watchStep`, `sidebarPages`, `sidebarHome`, `agentConnect`, `agentEntries`, `designSkillStatus`, `stableServer`. `chromeMessageSchema` stays node-free.
- MCP: every tool but `get_guide` resolves its root through `runQueued`, and its page through `runOnPage`. `vibeboardMcpServer.ts` is the one server factory. Never read `process.env.VIBEBOARD_VERSION` outside `mcpIdentity.ts`.
