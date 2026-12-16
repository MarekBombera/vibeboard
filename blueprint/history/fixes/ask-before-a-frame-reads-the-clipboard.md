# Fix: Ask before a frame reads the clipboard

**Type:** Fix
**Status:** verified
**Branch:** fix/ask-before-a-frame-reads-the-clipboard
**Fixes:** follow-up to 15d `15d/F-595` (archived in
`blueprint/history/features/15d-copy-text-out-of-a-frame.md`) and the push security review of
`6d35845`

## The problem

15d paste: a trusted Cmd/Ctrl+V in a frame's text field sends `cd:paste-request` over the frame's
key port; the chrome posts `clipboard:read`; `answerClipboardRead` (`src/host/panelClipboard.ts`)
reads `vscode.env.clipboard.readText` when the workspace is trusted and the panel is the focused
editor. A design that tampers with the frame's built-ins (`MessageEvent` getters, the runtime's
`ponytail:`) can capture the key port and poll the clipboard silently while the panel has focus,
then write it back into the artboard over the same port. Nothing ever asks Bombic first, so such
a read is invisible.

The chrome cannot tie a request to a real key press (keys in a nested frame never reach it), so a
per-press token is not possible.

## The fix

Ask once per workspace, with the native modal, before any clipboard read. A read nobody started
then shows up as a prompt nobody expected.

Decision (judge, reversible): the request that triggers the prompt pastes nothing. The host
answers it with `null` at once and shows the prompt without waiting on it; after **Allow Paste**,
Bombic presses Cmd/Ctrl+V again. This keeps the chrome's 5 s timeout, never reads after a
focus change, and needs no frame runtime change. Cost: one extra key press, once per workspace.

- New in `panelClipboard.ts`:
  - `export const PASTE_ALLOWED_KEY = 'vibeboard.pasteAllowed';`
  - `createPasteConsent({ memento, confirm, log })` returning `isPasteAllowed: () => boolean`
    (sync), with these deps (structural, so `panelClipboard` stays free of a `vscode` import,
    rule 05):
    - `memento: { get: (key: string) => unknown; update: (key: string, value: unknown) => Thenable<void> }`
      (VS Code `context.workspaceState` fits);
    - `confirm: PanelPorts['confirmModal']`, the shipped
      `(prompt: { message: string; detail: string; action: string }) => Promise<boolean>`, `true`
      only when the action is picked (Cancel and Escape are `false`);
    - `log: PanelPorts['log']`.
  - State in the closure: `allowed`, `refused`, `asking` (booleans, all `false` at start).
  - `isPasteAllowed()` checks, in order:
    1. `allowed` → `true`;
    2. `refused` → `false`;
    3. `memento.get(PASTE_ALLOWED_KEY) === true` → set `allowed`, `true`;
    4. `asking` → `false` (one prompt at a time; a polling design cannot stack modals);
    5. otherwise set `asking`, start the prompt without awaiting it, and return `false`.
  - The prompt: `confirm` with
    - message: `Let frames paste from your clipboard?`
    - detail: `A frame in this workspace asked to paste. Allow only if you just pressed
      Cmd/Ctrl+V in a frame, then press it again. Once allowed, frames in this workspace can read
      the clipboard while the Vibeboard panel has focus.`
    - action: `Allow Paste`
  - When the prompt settles: `asking = false`, then
    - `true`: `allowed = true` first, then `memento.update(PASTE_ALLOWED_KEY, true)`; a rejected
      update is logged (`panel.clipboard`) and `allowed` stays `true` for the session;
    - `false`: `refused = true` (no more prompts until the window reloads);
    - a rejected `confirm`: logged (`panel.clipboard`) and treated as `false`.
  - Copy stays in `panelClipboard.ts`, as the page-delete modal's copy stays in `panelPages.ts`:
    `panelRequestCopy.ts` owns answer and `ui:error` copy, not modal prompts.
- `answerClipboardRead` gains `isPasteAllowed: () => boolean`, called only after the trust and
  focus gates pass and before `readText`. `false` answers `clipboard:text` with `text: null`
  without reading. A throwing `isPasteAllowed` is logged and answers `null`. It still answers
  exactly once and never rejects.
- `extension.ts` builds one consent at activate with `context.workspaceState`,
  `ports.confirmModal` and `ports.log`, and passes `isPasteAllowed` to every
  `answerClipboardRead`.
- Not changed: the frame runtime, the chrome (`CLIPBOARD_TIMEOUT_MS` stays 5 s), the message
  shapes, copy, MCP, disk, CSP, the Agent skill. Storage is VS Code `workspaceState` only, never
  `.vibeboard/`.
- No browser test drives the paste timeout path (the harness answers every `clipboard:read`), and
  the harness stubs the host, so `copyText.spec.ts` is unaffected.
- Accepted, with a `ponytail:` in `panelClipboard.ts`:
  - after Allow, a hostile design in that workspace can read the clipboard while the panel has
    focus;
  - there is no reset: an Allow lasts until VS Code's workspace state is cleared, a Cancel until
    the window reloads. Upgrade path: a palette command that clears `PASTE_ALLOWED_KEY`.

## Build steps

- [x] Step 1. Consent in the host.
  - `PASTE_ALLOWED_KEY`, `createPasteConsent` and the `isPasteAllowed` parameter in
    `panelClipboard.ts`; the wiring in `extension.ts`.
  - Vitest in `panelClipboard.test.ts`, with a fake memento, confirm and log:
    - allowed in the memento: no prompt, reads;
    - first request: one prompt, answers `null` and `readText` is never called; after Allow, the
      memento is set and the next request reads with no prompt;
    - Allow with a rejected `update`: logged, and the next request reads with no prompt;
    - Cancel: the next request answers `null`, never reads and shows no prompt;
    - a rejected `confirm`: logged, then as Cancel;
    - three requests while the prompt is open: one prompt, all answered `null`;
    - untrusted or unfocused: `isPasteAllowed` is never called;
    - a throwing `isPasteAllowed`: logged, answers `null` once, never reads.
  - **Done when:** those cases pass, and `copyText.spec.ts` passes unchanged.
- [x] Step 2. Contract and docs.
  - System map `clipboard:read` row: the consent and its first-request `null`. Rule 02's
    `clipboard:read` bullet: the same.
  - `docs/site/guides/canvas.md` copy-and-paste bullet: the first paste in a workspace asks once;
    after Allow Paste, press Cmd/Ctrl+V again; the answer is kept for the workspace, and Cancel
    lasts until the window reloads.
  - The message table is a watched section: review the diagram against it per
    `docs/architecture/README.md` (no node or edge changes) and record the review.
  - At `/complete`: a "Last verified against code" line for this fix.
  - **Done when:** `pnpm verify` is green (`siteDocs.test.ts`, the architecture gate).

## Verify

Runs (2026-12-16): `pnpm verify` green, 1696 passed, 37 skipped; full `pnpm test:browser` green,
505 passed, 288 skipped, `parallel` and `serial` both ran. Mutation probes (2), both killed:
dropping the `asking` guard fails "asks once"; never setting `refused` fails the Cancel case.
The diagram review was recorded for the message table change (no node or edge change).

- `pnpm verify` and the full `pnpm test:browser` green.
- Bombic, F5 in a trusted workspace that never allowed paste:
  1. Copy text in an editor tab. In Edit, double-click a paragraph in a frame and press
     Cmd/Ctrl+V: the "Let frames paste from your clipboard?" prompt appears and nothing pastes.
  2. Choose Allow Paste. Double-click the paragraph again and press Cmd/Ctrl+V: the text appears.
  3. Paste again, then reload the window and paste: no prompt either time.
  4. In a second workspace, choose Cancel: nothing pastes, and a second Cmd/Ctrl+V shows no
     prompt. Reload the window: the next paste asks again.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":7589,"specSha256":"7bcd7c183674b3ae793859554594d7642706958beef0aee51117249a11299793","branch":"refs/heads/fix/ask-before-a-frame-reads-the-clipboard","head":"ae0b68165e68246a1dc92f223157c57f15895e18","baseRef":"refs/heads/main","baseCommit":"6d35845680435df4d2cee35673d108e3d4db1283","sourceTree":"3da91ff054f911ea631a65ec7de25372acbd4661","landing":"local-merge","absentOptional":[]} -->

## Independent review

**Status:** passed
**Target commit:** ae0b68165e68246a1dc92f223157c57f15895e18
**Base commit:** 6d35845680435df4d2cee35673d108e3d4db1283
**Base ref:** main
**Spec hash:** 7bcd7c183674b3ae793859554594d7642706958beef0aee51117249a11299793
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-sonnet-5-5
**Requested execution:** automatic
**Requested at:** 2026-12-16T16:52:58Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-sonnet-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-16T17:00:00Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git rev-parse HEAD`, `git merge-base HEAD main`, `shasum -a 256 blueprint/context/current-feature.md`, `git status --porcelain`: pass (HEAD equals target, merge base equals base, spec hash matches, only `blueprint/context/review.md` differs)
- `pnpm exec vp test src/host/panelClipboard.test.ts src/mcp/siteDocs.test.ts src/mcp/agentSkill.test.ts`: pass (3 files, 40 tests)
- `pnpm run check`: pass (format, lint and types on 390 files, agent rules, architecture gate)

## Evidence

- Full `git diff 6d35845..ae0b681` reviewed across quality, security, performance and tests: `src/host/panelClipboard.ts`, `src/host/panelClipboard.test.ts`, `src/extension.ts` (single `answerClipboardRead` call site passes `isPasteAllowed`; the parameter is required, so a missed caller fails typecheck), the system-map rows, rule 02's `clipboard:read` bullet, `docs/site/guides/canvas.md`, and `docs/architecture/stamp.json`.
- Security: the consent runs only after the trust and focus gates; one prompt at a time, a Cancel or failed prompt holds until reload, an Allow is set in the closure before the memento write, so a rejected write keeps the session allowed. The request that opens the prompt answers `null` at once, so the chrome's 5 s timeout and focus-change reads are not involved. `ports.confirmModal` is the shipped native modal (`showWarningMessage` with `modal: true`).
- Performance: a sync closure with one `memento.get` per request until allowed; no timers, no unbounded queue, no stacked modals under polling.
- Tests: the spec's cases are covered (stored allow, ask once with three requests, Allow stores, rejected `update`, Cancel, rejected `confirm`, gates never reach `isPasteAllowed`, throwing `isPasteAllowed`). The builder's two recorded probes target the `asking` guard and `refused`.
- Docs: no other docs page, README or Agent skill text describes frame paste; the canvas guide bullet matches the shipped flow.

## Findings

- F-597 [P3] open: the frame runtime's `ponytail:` comment omits the new consent gate (comment-only drift)

## Remaining risk

- `pnpm test:browser` and `pnpm verify` were not rerun by this reviewer; the spec's Verify section records `pnpm verify` green (1696 passed, 37 skipped) and a full `pnpm test:browser` green (505 passed, 288 skipped, `parallel` and `serial` both ran) on 2026-12-16.
- The modal and focus return after Allow Paste, and the "Cancel holds until reload" behaviour, are F5-only checks (Verify steps 1 to 4) and were not exercised here.
- After Allow, a hostile design in that workspace can still read the clipboard while the panel has focus (accepted by the spec, recorded as a `ponytail:`); a design can also time its one prompt to a real key press, which the prompt text asks Bombic to check.
- F-596 (paste gate in a panel moved to a new window) stays unverified.

## Try it now

1. In Cursor, press F5 (or install the build) in a trusted workspace that never allowed paste, and open the Vibeboard panel on a page with a frame.
2. Copy text in an editor tab. In Edit mode, double-click a paragraph in a frame and press Cmd/Ctrl+V: the "Let frames paste from your clipboard?" prompt appears and nothing pastes.
3. Choose Allow Paste, double-click the paragraph again and press Cmd/Ctrl+V: the text appears at the caret. Reload the window and paste again: no prompt.
4. In a second workspace, choose Cancel: nothing pastes, and a second Cmd/Ctrl+V shows no prompt. Reload the window: the next paste asks again.
5. Wrong results: text pastes before you choose Allow Paste, the prompt shows again after Allow, or a second prompt opens while the first is still up.
