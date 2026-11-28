# 11g3 Frame → chrome + guards - Overview for review

Source of truth: `blueprint/history/features/11g3-frame-chrome-guards.md`. This file is the steering summary, not the build spec.

## TL;DR

The `cd:*` messages an artboard frame posts to the chrome are now checked by one strict
`zod/mini` schema (`frameMessageSchema.ts`), and their TypeScript types come from it. Lint and two
tests keep zod out of the frame runtime and keep zod's compiler (which breaks the chrome CSP) out
of every bundle. Text caps now count UTF-16 units everywhere, as `layout.ts` always said.

## What you will see

Nothing on screen. Picking, hover, pins, wheel zoom, frame height and keys work as before (234
browser tests). A frame message with an extra key, or text over a cap, is now dropped instead of
trimmed or let through. Only a design's own forged message is affected.

## System map

```mermaid
flowchart LR
  subgraph Frame["Artboard iframe (sandboxed)"]
    RT["runtime.ts<br/>(zod-free; hand guard for chrome → frame)"]
  end
  subgraph Chrome["Webview chrome"]
    HB["hostBridge.svelte.ts<br/>route by source window"]
    FS["frameMessageSchema.ts<br/>parseFrameMessage (strict zod/mini)"]
    HG["hostMessageGuard.ts<br/>parseHostMessage (strict zod/mini)"]
    UI["DesignPage / CanvasState / pickers"]
    SS["savedState.ts<br/>draft target via pickFieldsSchema"]
  end
  CF["commentFields.ts<br/>shared pick fields, maxUnits"]
  Host["Extension host<br/>chromeMessageSchema"]

  RT -- "cd:* postMessage (untrusted)" --> HB
  HB -- "frame route" --> FS -- "typed or dropped" --> UI
  HB -- "host route" --> HG --> UI
  UI -- "cd:mode / cd:anchors / cd:edit-apply" --> RT
  UI -- "comment:create" --> Host
  UI <-- "getState / setState" --> SS
  CF -.-> FS
  CF -.-> Host
  CF -.-> SS
```

## Decisions locked

- Unknown keys reject the whole message (D1); one bad anchor entry rejects the list (D2).
- An own `__proto__` key in a style map is dropped by zod, not rejected (same on `comment:create`).
- Chrome → frame stays a hand guard: zod in the runtime would add ~48 kB to every frame copy.
- String caps use one shared `maxUnits` (UTF-16 units, stops before the control-char scan).
  Page titles keep zod's own cap (one rule on read and write).
- Guards: lint bans classic `zod`, `zod/v4/core`, `zod/compile`, `.compile` / `.withParser`;
  `zodImports.test.ts` keeps every zod import the namespace `z`; `runtime.test.ts` keeps the
  runtime zod-free.
- Saved zoom outside 0.05–10 is rejected, so the stage fits instead.

## Out of scope

Chrome → frame to zod; 11g4 disk schemas; logging frame rejects (the chrome has no log channel);
any MCP, CSP, sandbox or Agent skill change.

## Glossary

| Term | Why it exists |
|---|---|
| `cd:*` message | What an artboard frame tells the chrome (pick, hover, height, keys) |
| strict schema | Rejects any key it does not know, so forged extras never get through |
| UTF-16 units | How JavaScript counts string length; the caps in `layout.ts` use it |
| `zod/mini` | Small zod build with no `new Function`, so it runs under the chrome CSP |

## Done means

`pnpm verify` green (79 files, 949 tests), `pnpm test:browser` 234 passed, chrome.js +0.23 kB
gzip, five independent review passes ending clean, findings F-12..F-31 closed.
