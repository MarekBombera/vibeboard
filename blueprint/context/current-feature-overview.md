# Fix: Ask before a frame reads the clipboard - Overview for review

Source of truth: `blueprint/history/fixes/ask-before-a-frame-reads-the-clipboard.md`. This file is the steering summary, not the build spec.

## TL;DR

Shipped. The first time a frame asks to paste in a workspace, Cursor asks you once with a native
prompt. A design that reads the clipboard without you pasting now shows up as a prompt you did not
expect. It is the follow-up to 15d/F-595 and the push security review. The independent review
(Sonnet 5.5) passed, and its one P3 (F-597, a stale comment in the frame runtime) stays open.

## What you will see

- First Cmd/Ctrl+V in a frame's text field, in a workspace that never allowed it: the native
  prompt "Let frames paste from your clipboard?" with **Allow Paste**. That press pastes nothing.
- Allow, then press Cmd/Ctrl+V again: the text pastes, and that workspace never asks again (VS
  Code's workspace state, not `.vibeboard/`).
- Cancel: nothing pastes, and no more prompts until the window reloads.

## In / out of scope

- In: the one-time prompt in the host, docs, system map, rule 02.
- Out: the frame runtime, the chrome and its 5 s wait, message shapes, copy, MCP, disk, CSP, the
  Agent skill, a reset command.

## Key loop

```mermaid
sequenceDiagram
  participant F as Frame runtime
  participant C as Chrome
  participant H as Extension host
  participant U as Bombic (modal)
  participant K as Clipboard
  F->>C: cd:paste-request (key port)
  C->>H: clipboard:read {requestId}
  Note over H: trusted workspace and panel focused, else null
  alt not yet allowed in this workspace
    H-->>C: clipboard:text {text: null} (at once)
    H->>U: first time only: "Let frames paste from your clipboard?"
    U-->>H: Allow Paste (saved for the workspace) or Cancel (this session)
  else allowed
    H->>K: readText
    H-->>C: clipboard:text {requestId, text}
  end
  C-->>F: cd:paste-text {text}
```

## Decisions locked

- Once per workspace, not per paste: per-paste prompts would make paste unusable.
- The press that triggers the prompt pastes nothing; you press again after Allow. That keeps the
  5 s wait and avoids a paste landing after focus moved to the modal.
- A refusal lasts for the session, and only one prompt is open at a time, so a polling design
  cannot spam prompts.
- Remaining limits, recorded: after Allow, a hostile design in that workspace can still read the
  clipboard while the panel has focus; there is no reset command.

## Glossary

| Term | Why it exists |
| --- | --- |
| Frame | One design, run as a sandboxed page that cannot read the clipboard itself |
| Key port | The private channel between a frame and the panel that carries paste requests |
| Workspace state | VS Code's per-workspace storage, where the Allow answer is kept (not `.vibeboard/`) |

## Done means

- `pnpm verify` green (1696 passed); full `pnpm test:browser` green (505 passed).
- Bombic's F5 run passed: the prompt shows, Allow then paste works, Cancel holds until reload.
