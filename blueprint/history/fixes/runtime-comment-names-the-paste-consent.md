# Fix: Runtime comment names the paste consent

**Type:** Fix
**Status:** verified
**Branch:** fix/runtime-comment-names-the-paste-consent
**Fixes:** F-597

## The problem

The key channel's `ponytail:` in `src/webview/frame/runtime.ts` says the host's clipboard read "is
gated on trust and panel focus". The fix "Ask before a frame reads the clipboard" added a third
gate, the workspace's one-time paste consent (`createPasteConsent` in `panelClipboard.ts`), so the
comment understates the defence against a captured key port.

## The fix

Comment only: name the consent next to trust and panel focus. No code, test or doc change. The
runtime is embedded in the handoff canvas, so the handoff snapshot may need `vp test -u` if the
comment reaches the built bytes.

## Build steps

- [x] 1. Reword the comment in `runtime.ts`. Done when it names trust, panel focus and the
  workspace's paste consent, and `pnpm verify` is green.

## Verify

Runs (2026-12-16): `pnpm verify` green, 1696 passed, 37 skipped; full `pnpm test:browser` green,
505 passed, 288 skipped, `parallel` and `serial` both ran. The handoff snapshot did not change.

- `pnpm verify` and the full `pnpm test:browser` green (a tracked `.ts` file changed).
- No manual try path: the change is a comment.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1270,"specSha256":"79547204761408d2d160e11d9254dda6cfd5539e0ea15d182a8c5cfd16bcbd1d","branch":"refs/heads/fix/runtime-comment-names-the-paste-consent","head":"e064384bbf675f9919a4ff6e435daae49b3c67e4","baseRef":"refs/heads/main","baseCommit":"e064384bbf675f9919a4ff6e435daae49b3c67e4","sourceTree":"d5be82ed4814afb58b1644150c36d4cafc9e4104","landing":"local-merge","absentOptional":[]} -->

## Findings

### runtime-comment-names-the-paste-consent/F-597 [P3] closed - The frame runtime's ponytail still says the host read is gated on trust and focus only

**File:** src/webview/frame/runtime.ts:149
**Found:** 2026-12-16 by /audit independent (scope: current; lenses: all; claude-sonnet-5-5)
**Why it matters:** The `ponytail:` on the key channel says the host's clipboard read "is gated on trust and panel focus, panelClipboard.ts". This fix adds a third gate (the workspace's paste consent, `createPasteConsent`), so the comment next to the threat it describes (a design capturing the key port and posting paste requests) understates the current defense and points a reader at the wrong ceiling. The spec leaves the runtime's behaviour unchanged, so only the comment drifts.
**Suggested fix:** Add "and the workspace's one-time paste consent" to that comment (comment-only edit); rerun `pnpm run check`.
**Resolution:** 2026-12-16, fix/runtime-comment-names-the-paste-consent: the comment now names trust, panel focus and the workspace's one-time paste consent (`runtime.ts:150`). P3, no re-review; checked by reading the changed lines, `pnpm verify` green.
