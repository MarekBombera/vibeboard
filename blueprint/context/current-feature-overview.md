# Fix: Runtime comment names the paste consent - Overview for review

Source of truth: `blueprint/history/fixes/runtime-comment-names-the-paste-consent.md`. This file is the steering summary, not the build spec.

## TL;DR

Close F-597: a comment in the frame runtime said the host's clipboard read is gated on trust and
panel focus only. It now also names the workspace's one-time paste consent.

## What you will see

Nothing: the change is a comment. No code, flow, message or doc changes.

## Done means

- `pnpm verify` green (1696 passed); full `pnpm test:browser` green (505 passed).
