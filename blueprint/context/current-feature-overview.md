# 11g2 Chrome ↔ host messages - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/11g2-chrome-host-messages.md`. This file is the steering summary, not the build spec.

## TL;DR

Every message between the panel chrome and the extension host is now checked by one strict
zod/mini schema per direction, and the TypeScript message types are inferred from those schemas.
An unknown key or one bad entry rejects the whole message. Nothing changes in the panel UI.

## Key loop

```mermaid
sequenceDiagram
    participant C as Chrome (webview)
    participant H as Extension host
    participant D as .vibeboard disk
    C->>H: artboard:ready, frame:place, comment:*, artboard:edit, artboard:history, page:*
    Note over H: parseChromeMessage (strict chromeMessageSchema)
    alt malformed or unknown key
        H->>H: logDiskError with the zod issue as cause
        H-->>C: ui:error {requestId, message}
    else valid
        H->>D: disk lib write
        H-->>C: comment:added, comment:saved, ui:copied, artboard:edited, page:saved
    end
    H-->>C: canvas:updated, comments:updated, ui:status, artboard:error
    Note over C: parseHostMessage (strict hostMessageSchema)
    alt one bad entry or unknown key
        C->>C: drop whole message
    else valid
        C->>C: render
    end
```

## What you will see

Nothing new in the panel. The Output channel names the field of a malformed panel request. Frames
placed beyond ±100 000 px (allowed by MCP and `canvas.json`) now drag and resize in place.

## Decisions locked

- Unknown keys rejected both ways (D1); one bad entry rejects the whole message (D2).
- `comments.json` reads stay lenient (D3); comment field rules shared disk ↔ wire via `commentFields.ts`.
- Frame `x` / `y` are never capped (panel, MCP, disk); width stays clamped.
- The chrome has no log channel: a bad host message is dropped. Host senders are round-tripped
  through the guard in tests; the browser harness checks every chrome post.
- chrome.js +7.9 kB gzip; the frame runtime has no zod.

## Out of scope

Frame → chrome parse and the zod lint guard (11g3), disk schemas (11g4), MCP changes.

## Glossary

| Term | Why it exists |
|---|---|
| Chrome | The panel UI (Svelte webview) around the artboard frames |
| Host | The extension process that owns disk writes |
| Strict object | A schema that rejects any key it does not name |

## Done means

`pnpm verify` green (945 tests), full browser run green, dual audit and two independent reviews
passed, F-12..F-19 closed.
