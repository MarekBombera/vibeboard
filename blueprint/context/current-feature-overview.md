# 11g4 Disk schemas - Overview for review

Source of truth: `blueprint/history/features/11g4-disk-schemas.md`. This file is the steering summary, not the build spec.

## TL;DR

The last 11g slice, shipped. `canvas.json` is parsed by one `zod/mini` schema with `CanvasFrame` /
`CanvasLayout` inferred from it, `Comment` / `CommentReply` are inferred from the existing
`comments.json` schema, and the silent "corrupt file reads as missing" paths now log the file and
the reason before they swallow. Error codes, messages and on-disk bytes are unchanged.

## Key loop

```mermaid
sequenceDiagram
  participant Agent
  participant MCP as MCP server (disk lib)
  participant Disk as .vibeboard/pages/<id>/
  Agent->>MCP: list_artboards / read_artboard / handoff_status
  MCP->>Disk: read manifest.json, *.meta.json, canvas.json
  Disk-->>MCP: corrupt or unreadable file
  MCP->>MCP: logStderr: "<path> read failed: <reason>" (one safe line)
  MCP-->>Agent: same result as before (file treated as missing)
```

## What you will see

Nothing in the panel or the Agent's results. New stderr lines when a manifest or meta is corrupt
or unreadable, one per swallow, such as
`vibeboard: .vibeboard/pages/page-1/artboards/hero.meta.json read failed: <reason>` (MCP stderr;
the Extension Host log in Cursor). One `handoff_status` or add-comment call over a corrupt meta
prints its line once. Every `logStderr` line and every Output channel `cause:` line is now one
safe line: whitespace, control and format characters collapse to one space.

## Decisions locked

- Disk stays lenient on unknown keys (stripped, as before); D3 kept: `comments.json` reads stay lenient.
- `buildFrame` stays the one key-order and empty-group rule, now the schema's last step.
- Each log line names the file and prints the underlying reason (the error's `cause`), not the authored text.
- `logDiskError` never throws, even on an odd cause.
- A corrupt file logs on every read (`ponytail:` names the upgrade: log once per path and mtime).

## Out of scope

Error codes or messages, on-disk format, rejecting unknown disk keys (D1 is wire-only), log
de-duplication, webview, MCP tool surface, Agent skill, system-map flows.

## Glossary

| Term | Why it exists |
| --- | --- |
| `zod/mini` | Small schema library: one schema parses the file and gives the TypeScript type, so no hand guard drifts from a hand type |
| Lenient read | A corrupt optional file is treated as missing so one bad file does not break the whole page |
| `logStderr` | The disk lib's one diagnostics channel; MCP stderr, shown in the Extension Host log |

## Your actions

None required. F-11 (advertised 2020-12 schema in real clients) stays open as `unverified` until a `/check` in Cursor.

## Done means

`pnpm verify` green (961 tests); audit F-12..F-35 closed; 11g and 11g4 checked off in the build plan.
