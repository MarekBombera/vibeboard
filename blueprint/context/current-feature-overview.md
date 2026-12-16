# Fix: Paste focus gate in a panel moved to a new window - Overview for review

Source of truth: `blueprint/history/fixes/paste-focus-gate-in-a-panel-moved-to-a-new-window.md`. This file is the steering summary, not the build spec.

## TL;DR

Shipped, with no gate change. Your F5 check showed paste works in a panel moved with Open in New Window (macOS). A new test pins the focus check. F-596 is closed.

## Goal

Close F-596. Make sure Cmd/Ctrl+V in a frame still pastes after Vibeboard: Open in New Window
moves the panel to its own window, and pin the focus check with a test.

## What you will see

Nothing new when it works: paste in a moved panel behaves like paste in the main window.

## In / out of scope

- In: one test for the focus check (both parts, and no panel), an F5 check of both sides in a
  moved panel, and F-596's resolution.
- Out: any change to the check, messages, the frame, the chrome, MCP, disk, CSP or docs. A change
  to the check only follows a failed F5 check and your decision.

## Data flow

No flow change. The host still answers `clipboard:read` only when the workspace is trusted, the
panel is active, its window is focused and paste is allowed.

## Done means

- `pnpm verify` green (1697 passed); full `pnpm test:browser` green (505 passed); two mutation
  probes killed.
- Your F5 check (macOS 26.6.2, Cursor 3.35.4): paste works in the main window and in the moved
  panel.
- Not checked: Windows and Linux, and the logpoint check that the panel stops being active when a
  main-window editor has focus.
