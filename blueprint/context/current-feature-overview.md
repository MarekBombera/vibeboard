# 15d. Copy and paste text in a frame - Overview for review

Source of truth: `blueprint/history/features/15d-copy-text-out-of-a-frame.md`. This file is the
steering summary, not the build spec.

## TL;DR

Cmd/Ctrl+C now copies selected text out of a frame, and Cmd/Ctrl+V pastes into a frame's text
field. Cursor's own copy and paste never reach a nested frame, so the frame copies by itself, and
for paste the extension reads the clipboard and hands the text to the frame. Checked on macOS
(F5, 2026-12-16); Windows and Linux are unverified.

## What you will see

- **Interact:** select text as on any web page and copy it; paste into a design's input or text
  area.
- **Edit:** a click still picks and a drag still reorders. Text you type in place copies and pastes,
  and a paste saves like typing.
- **Comment:** a click still targets a comment.
- **Untrusted workspace:** copy works; paste into a frame does nothing.

## Key loop (paste)

```mermaid
sequenceDiagram
  participant P as Person
  participant F as Frame runtime
  participant C as Chrome (panel)
  participant H as Extension host
  participant K as System clipboard
  P->>F: Cmd/Ctrl+V in a text field (trusted key)
  F->>C: cd:paste-request (private key port)
  C->>H: clipboard:read {requestId}
  H->>K: readText (trusted workspace, panel focused)
  K-->>H: text
  H-->>C: clipboard:text {requestId, text or null}
  C-->>F: cd:paste-text {text} (same key port)
  F->>F: insertText into the field focused at the key
```

Copy needs no message: on a trusted Cmd/Ctrl+C with a selection, the frame runs the browser's own
copy, which writes the system clipboard.

## System map

```mermaid
flowchart LR
  Frames -->|"cd:paste-request (key port, 15d)"| Chrome
  Chrome -->|"clipboard:read (15d)"| Panel
  Clip -->|"readText (15d)"| Panel
  Panel -->|"clipboard:text (15d)"| Chrome
  Chrome -->|"cd:paste-text (key port, 15d)"| Frames
```

## Decisions locked

- Selection only where clicks do not pick: Interact, and text typed in place in Edit.
- A design script cannot copy or paste on its own: only a person's key press counts, and the paste
  request travels on the frame's private port, never a window message.
- The host reads the clipboard only in a trusted workspace while the panel is the focused editor.
  Accepted limit: in a trusted workspace a hostile design that tampers with browser built-ins could
  still read it while the panel has focus; that workspace's agent can read the clipboard anyway.
- A paste the browser already did natively (a plain browser, the handoff canvas) is never inserted
  twice; two quick presses paste twice.

## Out of scope

- Right-click Copy, cut, and pasting images or rich text.
- Fields inside a design's shadow root for copy.

## Glossary

| Term | Why it exists |
| --- | --- |
| Frame | A sandboxed iframe showing one design; Cursor's keys and menus do not act inside it. |
| Key port | A private channel the frame runtime opens before any design code runs, so the panel can tell a person's action from a design's script. |
| Typing in place | Double-click text in Edit to change it directly in the frame. |
| Trusted workspace | VS Code's trust setting; Restricted Mode folders, such as a fresh clone, are not trusted. |

## Done means

- Copy in Interact and while typing in place, and paste into typing in place and design fields, work
  in Cursor (Bombic's F5, macOS: pass).
- `pnpm verify` (1691 tests) and the full `pnpm test:browser` (505) green; an independent review on
  Sonnet 5.5 passed with no P0-P2 findings.
