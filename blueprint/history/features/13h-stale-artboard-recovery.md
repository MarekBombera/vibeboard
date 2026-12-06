# Feature: Stale artboard recovery

**From build-plan:** feature 13h
**Build attempt:** 1
**Status:** verified 2026-12-06 by /implement. Written 2026-12-06 by /feature, dual review and /feature-review-fix the same day; approved 2026-12-06 15:34 by Bombic (D4, 13h-D1..D3 as recommended). Step 4's Notion record is a /complete step.
**Branch:** feature/stale-artboard-recovery

## Goal

A panel whose comment pick is behind disk recovers in place. LT-3 (Notion "Live-test issues",
logged 2026-12-01): Bombic tried to add a comment, was told the artboard changed, and the only
recovery he found was closing and reopening the panel. After 13h:

1. A comment draft whose frame changed on disk says so at once, keeps the typed text, and takes a
   new click on the element; it never loops on the same refusal (the reproduced cause, below).
2. `addComment` compares the hash as well as the generation, so a pick on stale HTML is refused
   even when two hand edits left the same effective generation.
3. A `PICK_OUTDATED` answer reloads the panel from disk (every frame, past `isStalePreWrite`),
   keeps the text, and shows the plan's copy with a **Reload from disk** action.
4. **Vibeboard: Reload from Disk** is a palette command: it re-reads the open page and reloads
   every frame, so a panel that is behind disk (whatever the cause) recovers without closing.

Sources: build-plan 13h; `blueprint/reference/0.5.2-quality-of-life-plan.md` (13h, Repo facts
"Stale (LT-3)", D4); Notion LT-3 requirements: recover without closing the panel, and afterwards
adding the comment succeeds or fails with a different, visible error.

### Root cause (the plan's `/debug` step, done 2026-12-06, read-only)

**Proven (reproduced in the browser harness):** the comment draft pins the frame's `generation` at
pick time (`draftFromPick`, `commentPopover.ts`) and never updates it. When the frame changes on
disk while the popover is open (an Agent write, a hand edit), the panel refreshes correctly: the
record moves to the new generation and the iframe reloads. The open draft keeps the old one (shipped
on purpose in 8f1: "the popover keeps its text ... the next Add gets Pick it again"). Then:

- every Add sends the old generation, `addComment` throws `PICK_OUTDATED`, and `answerDraft` keeps
  the draft and its old generation, so a retry fails the same way, forever;
- the draft, generation included, is saved to webview state (`savedDraft`, `savedState.ts`) and
  restored after a tab switch (the webview reloads on hide; no `retainContextWhenHidden`), with the
  error dropped: the user sees a clean draft, presses Enter, and gets the same refusal;
- only a new click on the element (a user `cd:pick` takes the record's current generation) or
  closing the panel (webview state is lost on dispose) ends it. The copy says "Pick it again", a
  word the UI uses nowhere else.

Probe (a temporary Playwright spec, deleted after the run): open the popover on frame `a`
(generation 1), type, post `canvas:updated` with frame `a` at generation 2 (the frame reloads),
press Enter: `comment:create` carries generation 1; answer `ui:error`, press Enter again:
generation 1; the saved draft holds generation 1; reload the webview, re-post the canvas at
generation 2, press Enter: generation 1. `src/disk/comments.test.ts` already proves the host refuses
a generation mismatch. This matches every observed fact: the refusal, its persistence, and
reopening as the only fix found. The Step 2 browser case re-proves it, inverted.

**Not reproduced, still hypotheses** (no log or repro):

- H1, a missed watcher refresh: the plan's leads (first folder only and the `sameFolder` drop; the
  watcher replaced on folder or trust change, and `onDidGrantWorkspaceTrust` runs no
  `refreshPanel`; OS event coalescing under bursts; `files.watcherExclude` in Cursor). Read-only
  evidence against it as the LT-3 cause: any later write under `.vibeboard/**`, a hide and show
  (`onVisible`), or Open Artboard on an open panel all refresh, so a missed event heals on the next
  one. Not proven absent.
- H2, `isStalePreWrite` holding a stale record: only when the disk generation goes *down* to a hash
  the user's own save replaced (an outside revert of both the HTML and its meta, e.g. a git
  checkout). Narrow; not proven.

13h fixes the proven cause (Step 2) and recovers from H1 and H2 whatever their source: the
`PICK_OUTDATED` answer and Reload from disk both run a reload refresh, which re-reads disk and
bypasses `isStalePreWrite` (Step 3).

## In scope

- Chrome: the draft records the frame's `hash` with its `generation`. A draft whose live frame
  record has another generation or hash is outdated: the popover shows the outdated copy, Add is
  disabled, the text is kept, and a click on an element in the frame retargets it (existing
  `draftFromPick`). Saved drafts carry the hash; a saved draft without a valid one restores as
  outdated.
- Wire: `comment:create` gains a required `hash`. `addComment` refuses with `PICK_OUTDATED` when
  generation or hash differs. `PickOutdatedError`'s copy becomes the plan's copy.
- Host: a `PICK_OUTDATED` answer is `ui:error { requestId, message, action: 'reload' }`, followed
  by a reload refresh (`refreshPanel({ reload: true })`).
- Reload from disk: palette command `vibeboard.reloadFromDisk` ("Vibeboard: Reload from Disk"); a
  chrome message `panel:reload`; a reload refresh posts `canvas:updated` with `reload: true`; the
  chrome then reloads every iframe frame and drops each record's `replacedHashes`. The popover
  shows a **Reload from disk** button under a `PICK_OUTDATED` answer.
- An edit answer adopted after its frame was rebuilt reloads that frame (closes a race `reload`
  would otherwise open).
- Docs in the same change: README command table, CHANGELOG, `blueprint/context/system-map.md`,
  the architecture diagram sources and review, the rule 05 and rule 08 owner catalog lines.

## Out of scope

- Fixing H1 or H2 at their source (no evidence; recovery covers them). Any watcher change.
- A permanent toolbar Reload button (D4).
- Keeping the draft's target through a frame change (re-resolving the selector in the new
  document): the user clicks again.
- The pick-during-reload window in `draftFromPick`'s ponytail (a pick from the old document between
  `canvas:updated` and the iframe reload gets the new generation): unchanged.
- Storing the hash on the comment on disk (`comments.json` keeps `version` only); MCP tools, their
  errors and the Agent skill (`PICK_OUTDATED` stays host-only: `HOST_ONLY_CODES`).
- 13g's keyboard table and palette commands other than Reload from Disk; a keybinding for it.
- 13i's inspector `Field`.

## Build loop

`workflow.stepReview` is `feature`: build all steps in order, each green on its own `Done when`,
then one review at the end. `workflow.checkpointCommits` is `disabled`: no commit per step;
`/complete` makes the feature commit. Each step leaves `pnpm verify` green. Every edit to a
watched architecture section (`system-map.md` Runtime map and Message contract) happens in Step 3,
together with the `frameMessages.test.ts` update, the diagram sources, the render and the review,
because the message-name tests and `check-architecture.mjs` fail on any of them alone. Steps 1-2
leave the Message contract's payload column one step behind the code; Step 3 brings it current.
Browser work iterates narrowly (AGENTS.md "Agent test runs": `vp build -c vite.webview.config.ts`,
then one spec with `--grep`); the full `pnpm test:browser` runs once, at the end of Step 3;
`pnpm gallery` once, in Step 3 (the popover's look changes).

Fixture rule for every step: each existing test, fixture or helper that builds a `NewComment`, a
`comment:create`, a `CommentDraft` or a saved draft gains a valid `hash` (`hashHtml` of its HTML, or
a fixed `sha256:` + 64 hex), including `src/disk/comments.test.ts` (`pick()`),
`src/host/panelComments.test.ts`, `src/mcp/commentTools.contract.test.ts`,
`src/webview/commentPopover.test.ts` (`draftOf`), `src/webview/savedState.test.ts` and the browser
specs. A browser case that posts a changed frame changes its `hash` too, not only `html` and
`generation`.

## Build steps

- [x] **Step 1. The pick carries its hash and the host compares it.**
  - `src/disk/layout.ts`: `PICK_OUTDATED_MESSAGE` (the outdated copy, Data / contracts); one string,
    imported by `errors.ts` and the chrome.
  - `src/disk/errors.ts` `PickOutdatedError`: its message is `PICK_OUTDATED_MESSAGE`.
  - `src/webview/commentPopover.ts`: `CommentDraft` gains `hash: string` (the frame record's hash
    when the pick arrived); `draftFromPick({ draft, frameId, pick, generation, hash })` sets both on
    a user pick (a repost keeps the draft's); `submitDraft` sends `hash: draft.hash`.
    `commentPicker.svelte.ts` `#applyPickToDraft` passes `frame.hash`.
  - `src/webview/savedState.ts` `parseSavedDraft`: reads `hash`; a value that is not a string or
    fails `isArtboardHash` reads as `''` (a 0.5.1 draft) and never drops the draft.
  - `src/host/chromeMessageSchema.ts` `comment:create`: `hash: z.string().check(z.refine(isArtboardHash))`,
    required. `src/disk/commentsFile.ts` `NewComment` gains `hash: string`;
    `src/host/chromeMessages.ts` `toNewComment` copies it.
  - `src/disk/comments.ts` `addComment`: throw `PickOutdatedError` when
    `comment.generation !== read.generation || normalizeHash(comment.hash) !== normalizeHash(read.hash)`
    (`read.hash` can carry the stored meta's hex case). Nothing is written.
  - Done when: the Step 1 cases in Testing pass and `pnpm verify` is green.

- [x] **Step 2. An outdated draft says so at once (the root cause).**
  - `src/webview/commentPopover.ts` (positional, like `canSubmit` today):
    - `isDraftOutdated(draft, frame)`, `frame` being the draft frame's committed record
      (`Pick<FrameRecord, 'generation' | 'hash'> | undefined`): true when `frame !== undefined` and
      its generation or hash differs from the draft's.
    - `blockedTargetCopy(draft, frame)`: after the `generation < 1` rule and before the selector and
      out-of-view rules, an outdated draft returns `PICK_OUTDATED_MESSAGE`.
    - `canSubmit(draft, body, frame)` and `submitDraft({ draft, body, requestId, frame })`: Add is
      disabled while outdated.
  - `commentPicker.svelte.ts`: one `$derived.by` `draftFrame` (the record of `draft.frameId` in
    `canvas.frames`, the committed record, not the gesture preview), passed to `submitDraft` and to
    `CommentPopover` (new prop `frame`).
  - `CommentPopover.svelte`: `blocked` and `canSubmit` use `frame`. The existing status region shows
    it (tone `info`); `draft.error` still wins when set.
  - Done when: the Step 2 cases in Testing pass (Vitest and the narrow browser spec) and
    `pnpm verify` is green.

- [x] **Step 3. Reload from disk, the PICK_OUTDATED answer, and the contract docs.**
  - Host refresh:
    - `src/host/refreshPanel.ts`: `refreshPanel({ ports, initialize?, errorMessage?, reload? })`.
      `pendingReload = reload === true || pendingReload`, held like `pendingErrorMessage` until the
      next post (a newer refresh that supersedes this one still posts the reload) and also cleared
      in the `catch` (a failed read never turns a later unrelated refresh into a reload; the user
      can press Reload again). It calls `ports.postSnapshot(snapshot, { reload: true })` only when
      `pendingReload`, otherwise `ports.postSnapshot(snapshot)` exactly as today.
    - `src/panel/openArtboardPanel.ts`: `PanelPorts.postSnapshot(snapshot, options?: { reload?:
      true })`; `createPanelPorts` forwards `options` to `outbox.postSnapshot`.
      `src/host/panelOutbox.ts` keeps `reload: true` on the pending view only when given and posts
      `canvas:updated` with `reload: true`; otherwise the key is omitted, so every other post is
      identical to today. A replay of that view after `artboard:ready` posts it again (harmless: a
      fresh chrome has no records).
  - `PICK_OUTDATED` answer: `src/host/panelComments.ts` `answerCommentRequest({ value, ports,
    onPickOutdated })`, `onPickOutdated: () => void` required (update every existing call). In its
    catch, a `PickOutdatedError` is logged (same scope as `refuse`), posts `ui:error { requestId,
    message: error.message, action: 'reload' }`, then calls `onPickOutdated()`; every other error is
    unchanged (`refuse`). `src/extension.ts` passes `() => { void refreshPanel({ ports, reload: true
    }); }` (a callback: `refreshPanel.ts` already imports `panelComments.ts`).
  - Chrome merge:
    - `src/webview/hostMessageGuard.ts`: `canvas:updated` gains `reload: z.optional(z.literal(true))`;
      `ui:error` gains `action: z.optional(z.literal('reload'))`.
    - `src/webview/canvasFrames.ts` `mergeCanvasFrames({ records, frames, seedHeights, reload })`
      and `mergeRecord(record, entry, reload)`: with `reload`, `isStalePreWrite` is skipped, the
      merged record's `replacedHashes` is `[]`, and an iframe result always reloads (`reloads =
      true`: `documentHtml = entry.html`, `documentVersion + 1`, guard reset), even with unchanged
      HTML. A tile result is as today. New and removed records are as today.
      `canvasState.svelte.ts` `applyCanvasUpdated` passes `message.reload === true`.
    - What else a frame reload does is unchanged and applies to every reloaded frame: the comment or
      Edit pick on it is dropped; an open Edit draft on it is dropped (`EditState.handleFrameReady`),
      as on an Agent write; the comment draft and its text stay on a live frame; undo history is
      host-side and untouched.
  - Edit race (introduced by `reload`): `src/webview/editRequests.ts` stores the frame record's
    `documentVersion` on the in-flight request at send (`baseVersion`) and returns it on `adopt`.
    `editState.svelte.ts`: after a successful adopt with `previewed: true`, if the record's
    `documentVersion` before adopting differs from `baseVersion` (the iframe was rebuilt from the
    base while the edit was in flight), reload the frame (`canvas.reloadFrame`), as a written step
    does.
  - Chrome → host `panel:reload`: `src/host/chromeMessageSchema.ts` (strict, no other field; no
    `requestId`, no answer). `src/webview/hostBridge.svelte.ts` exports `postPanelReload()` (posts
    `{ type: 'panel:reload' }` raw, like `artboard:ready`; no `pageId`). `openArtboardPanel.ts` routes
    a parsed `panel:reload` to a new `ArtboardPanelHandlers.onReload`.
  - Command: `src/commands/commandIds.ts` `RELOAD_FROM_DISK_COMMAND = 'vibeboard.reloadFromDisk'`;
    `package.json` `contributes.commands` entry (title "Reload from Disk", category "Vibeboard"),
    not hidden from the palette. `src/commands/reloadFromDisk.ts` (rule 05: one file per command
    handler) exports `reloadFromDisk({ context, ports })`: with a panel
    (`hasCurrentArtboardPanel()`), `refreshPanel({ ports, reload: true })` with no reveal and no
    focus change (a hidden panel gets the view on its next show: `markReady` replays it and
    `onVisible` refreshes); with none, `handleOpenArtboard({ context, ports })` (13h-D2).
    `src/extension.ts` registers the command and wires `onReload` to the same function. No pending
    state: each press is one page read (last started wins).
  - Popover: `CommentDraft` gains `errorAction?: 'reload'`. `answerDraft` on a matching `ui:error`
    rebuilds both from the answer: `error: answer.message` and `errorAction` set only when
    `answer.action === 'reload'` (a later answer without `action` removes it). A user pick builds a
    fresh draft without either; `savedDraft` strips `errorAction` like `error`.
    `CommentPopover.svelte`, inside Composer's `message` snippet, after the `.status` div (not
    inside it): a `ui/Button` (secondary, small) **Reload from disk**, shown only when
    `draft.errorAction === 'reload'`. It calls a new `onReload` prop; `DesignPage.svelte` wires it to
    `postPanelReload()`. Focus stays on the button; the draft and its text stay.
  - Contract docs (all watched-section edits live here):
    - `src/webview/frame/frameMessages.test.ts` `CHROME_TO_HOST` gains `'panel:reload': true`.
    - `blueprint/context/system-map.md` "Message contract (shipped)": a `panel:reload` row;
      `comment:create` payload gains `hash`; `canvas:updated` gains `reload?`; `ui:error` gains
      `action?` (and the row's copy note).
    - Runtime map: `panel:reload` on the `Chrome --> Panel` edge; the `Cmds` node names Reload from
      Disk.
    - `docs/architecture/diagram.json` (hand-written): the Commands card's sublabel and sources name
      Reload from Disk (`src/commands/reloadFromDisk.ts`); `docs/architecture/doc-map.json` (hand-
      written): the `User --> Cmds` `notDrawn` reason no longer says "three commands".
    - `pnpm architecture:render` (needs GitHub access and Chrome), then `pnpm architecture:reviewed`
      only after reading the diagram against both changed watched sections. Never edit
      `architecture.html` or `stamp.json` by hand. If render cannot run in this environment, stop
      and say so (Bombic runs it).
  - README "Commands" table: a row for **Vibeboard: Reload from Disk** ("Re-read the open page and
    reload every frame"). CHANGELOG `[Unreleased]`: the line in Data / contracts.
  - Owner catalogs (rule 05 asks for it in the same change): `.claude/rules/05-single-job.md` names
    `PICK_OUTDATED_MESSAGE` under `layout.ts` and `reloadFromDisk.ts` under `src/commands/`;
    `.claude/rules/08-svelte-chrome.md` names `postPanelReload` under `hostBridge.svelte.ts` and
    `isDraftOutdated` under `commentPopover.ts`.
  - Gallery: one popover state with the outdated answer and the button
    (`tests/browser/gallery/states/popover.ts`).
  - Done when: the Step 3 cases in Testing pass, the full `pnpm test:browser` and `pnpm gallery`
    are green (both themes, contrast), and `pnpm verify` is green (it runs the message-name tests and
    `check-architecture.mjs`).

- [x] **Step 4. The unwatched map sections and plan records.**
  - `blueprint/context/system-map.md` (not watched): "Comment mode and popover (8f1)" chart and
    bullets (the outdated draft, `hash` on `comment:create`, the `PICK_OUTDATED` answer with
    `action`, then the reload refresh; the "Pick it again" bullet goes); "Panel open and handshake"
    refresh triggers gain the command and `panel:reload`; "Agent edit to live frame" notes that a
    `reload` post reloads identical frames; the "Last verified" line. Run the Chart checklist on
    every changed chart.
  - Notion: at `/complete`, record D4 and 13h-D1..D3 on the 0.5.2 release page as decided.
  - Done when: `pnpm verify` is green.

## Files / areas

Changed (product): `src/disk/layout.ts`, `src/disk/errors.ts`, `src/disk/comments.ts`,
`src/disk/commentsFile.ts`, `src/host/chromeMessageSchema.ts`, `src/host/chromeMessages.ts`,
`src/host/panelComments.ts`, `src/host/refreshPanel.ts`, `src/host/panelOutbox.ts`,
`src/panel/openArtboardPanel.ts`, `src/commands/commandIds.ts`, `src/commands/reloadFromDisk.ts`
(new), `src/extension.ts`, `src/webview/commentPopover.ts`, `src/webview/commentPicker.svelte.ts`,
`src/webview/CommentPopover.svelte`, `src/webview/DesignPage.svelte`, `src/webview/savedState.ts`,
`src/webview/canvasFrames.ts`, `src/webview/canvasState.svelte.ts`,
`src/webview/hostMessageGuard.ts`, `src/webview/hostBridge.svelte.ts`,
`src/webview/editRequests.ts`, `src/webview/editState.svelte.ts`, `package.json`.

Changed (tests): `src/disk/comments.test.ts`, `src/host/panelComments.test.ts`,
`src/host/chromeMessages.test.ts`, `src/host/refreshPanel.test.ts`, `src/host/panelOutbox.test.ts`,
`src/host/sidebarPages.test.ts` (manifest case), `src/mcp/commentTools.contract.test.ts` (fixture),
`src/webview/commentPopover.test.ts`, `src/webview/savedState.test.ts`,
`src/webview/canvasFrames.test.ts`, `src/webview/hostMessageGuard.test.ts`,
`src/webview/editRequests.test.ts`, `src/webview/frame/frameMessages.test.ts`,
`tests/browser/commentPopover.spec.ts`, `tests/browser/gallery/states/popover.ts`.

Changed (docs): `README.md`, `CHANGELOG.md`, `blueprint/context/system-map.md`,
`docs/architecture/diagram.json` and `doc-map.json` (hand-written), `docs/architecture/architecture.html`
and `stamp.json` (generated by the render and review scripts only),
`.claude/rules/05-single-job.md`, `.claude/rules/08-svelte-chrome.md`.

Unchanged: the MCP server and tools, `skills/vibeboard/SKILL.md`, the frame runtime and
`frameMessages.ts`, the watcher (`watchArtboardDisk.ts`, `watchStep.ts`), `effectiveMeta.ts`,
`ui/Field.svelte`.

**Shared with parallel lanes** (merge order: 13g, then 13h, then 13i, as the plan orders them;
whoever lands second rebases and resolves):

- 13g (keyboard model): `package.json` (`contributes.commands`; 13g adds `keybindings`),
  `src/commands/commandIds.ts`, `src/extension.ts` (command registrations, panel handlers),
  `README.md` command table, `CHANGELOG.md`, `src/panel/openArtboardPanel.ts` (message routing),
  `src/host/chromeMessageSchema.ts`, `src/webview/hostMessageGuard.ts`,
  `src/webview/hostBridge.svelte.ts`, `src/webview/frame/frameMessages.test.ts` (if 13g adds
  messages), `src/webview/commentPopover.ts`, `commentPicker.svelte.ts`, `CommentPopover.svelte`
  (13g's Escape ladder and popover keys), `src/webview/editState.svelte.ts`,
  `blueprint/context/system-map.md`, `docs/architecture/*` (two branches that render conflict in
  `stamp.json`: delete it, render, review, as `docs/architecture/README.md` says),
  `.claude/rules/05-single-job.md`, `.claude/rules/08-svelte-chrome.md`. The plan's 13g palette
  list names "Reload from disk": 13h owns `vibeboard.reloadFromDisk`; 13g must not register a
  second one and only lists it in its shortcut sheet.
- 13i (inspector copy and paste): `CHANGELOG.md`; possibly `.claude/rules/08-svelte-chrome.md` and
  `editState.svelte.ts` if its fix lands there. 13h does not touch `ui/Field.svelte`.
- 13a (MCP instructions and tool descriptions): none (`PICK_OUTDATED` is host-only).

## Data / contracts

**Copy** (exact):

- Outdated (`PICK_OUTDATED_MESSAGE`: `PickOutdatedError.message` and the chrome's outdated
  status): "This frame was updated while you were commenting. It is current now and your text is
  kept: click the element again."
- Popover button: "Reload from disk".
- Command: title "Reload from Disk", category "Vibeboard" (palette: "Vibeboard: Reload from Disk").
- CHANGELOG: "Stale comments recover in place: a comment whose frame changed while you typed keeps
  its text and asks for one more click, and **Vibeboard: Reload from Disk** (also offered when a
  comment is refused as out of date) re-reads the open page and reloads every frame."

**Chrome → host**

- `comment:create`: today's fields plus `hash: string`, required, `isArtboardHash` (`sha256:` + 64
  hex; the canvas posts lowercase, and host compares normalize). Strict object as today.
- `panel:reload`: `{ type: 'panel:reload' }`, strict, nothing else. Not a request: no `requestId`,
  no answer. Handled whatever the trust state (the refresh itself posts the untrusted snapshot).

**Host → chrome**

- `ui:error`: today's `{ message, requestId? }` plus `action?: 'reload'`, sent only with a
  `PICK_OUTDATED` answer.
- `canvas:updated`: today's fields plus `reload?: true`, present only on the post of a refresh
  started with `reload` (or of the refresh that superseded it). Without it, merging is unchanged.

**Disk**: no format change. `addComment` refuses (`PICK_OUTDATED`, writes nothing) when
`generation !== read.generation` or `normalizeHash(hash) !== normalizeHash(read.hash)`. Both values
come from `effectiveArtboardMeta`, as the canvas snapshot's do; the canvas posts
`hashHtml(disk HTML)`, which equals the normalized effective hash.

**Webview state**: the saved draft gains `hash: string`; a value that is not a string or fails
`isArtboardHash` parses as `''` (outdated against any live record, so it asks for a click; the
text survives). `error` and `errorAction` are never saved.

**Rules**

- Outdated: `frame !== undefined && (frame.generation !== draft.generation || frame.hash !==
  draft.hash)`, `frame` being the committed record of `draft.frameId`. A change to another frame
  never marks the draft outdated. A title-only `update_artboard` keeps the HTML, the generation and
  the hash, so it never does either. A whole-frame draft (`isPage`) is reached again the way it was
  first reached (a click, then ↑).
- The Reload from disk button shows only when `draft.errorAction === 'reload'` (the host found the
  panel behind disk). A draft the chrome itself flags as outdated is already on a current record:
  its fix is a click, so it shows the copy without the button.
- `reload` merge: see Step 3. Every reloaded frame follows the existing frame-reload rules (picks
  and Edit drafts on it are dropped; the comment draft and text stay; undo is untouched).

## Testing

Step 1 (Vitest):
- `src/disk/comments.test.ts`: same generation, other hash (two hand edits) throws
  `PickOutdatedError` and writes nothing; matching generation and hash adds; a stored meta hash in
  upper-case hex with matching HTML adds (normalization).
- `src/host/chromeMessages.test.ts`: `comment:create` without `hash`, or with a malformed one, is
  refused as malformed; `toNewComment` copies `hash`.
- `src/webview/commentPopover.test.ts`: `draftFromPick` records `hash` on a user pick and keeps it
  on a repost; `submitDraft` sends it.
- `src/webview/savedState.test.ts`: a saved draft without `hash`, or with a non-hash string,
  restores with `''` and keeps its body.

Step 2:
- `src/webview/commentPopover.test.ts` (through `popoverStatus`, as built: `isDraftOutdated` and
  `blockedTargetCopy` are module-private): outdated for another generation, another hash, not for
  both equal or `frame` undefined; the order (generation < 1 first, outdated before the selector and
  out-of-view rules) and that it returns `PICK_OUTDATED_MESSAGE`; `canSubmit` false while outdated.
- Browser (`tests/browser/commentPopover.spec.ts`): extend "an Agent edit to the picked frame keeps
  the popover and its text" (the posted frame gets a new `hash` with generation 2): the status shows
  the outdated copy, no Reload button, and Add is disabled; a click on `#a-title`, then Enter, posts
  one `comment:create` with generation 2 and the new hash (the reproduced case no longer loops). A
  tab switch (`reload`) with the canvas re-posted at generation 2 restores the generation-1 draft as
  outdated, text kept. An Agent edit to frame `b` leaves a draft on `a` submittable.

Step 3:
- `src/host/refreshPanel.test.ts`: a `reload` refresh superseded by a plain one still posts
  `reload: true` once; the next post has none; a plain refresh calls `postSnapshot` with one
  argument; a `reload` refresh whose read throws leaves the next refresh plain.
- `src/host/panelOutbox.test.ts`: `reload: true` only when given; absent otherwise.
- `src/host/panelComments.test.ts` (real temp workspace, as the file's other cases): a hand edit
  after the pick makes `comment:create` answer `ui:error` with `action: 'reload'` and the outdated
  copy, then calls `onPickOutdated` once, and `comments.json` is unchanged; another failure (busy)
  posts no `action` and never calls it; success never calls it.
- `src/webview/canvasFrames.test.ts`: with `reload`, an identical post bumps `documentVersion` on
  every iframe record and clears `replacedHashes`; a stale pre-write post (the H2 shape) is taken
  instead of held; a tile stays a tile; without `reload`, an identical post reloads nothing
  (existing case).
- `src/webview/editRequests.test.ts`: the in-flight request keeps `baseVersion` and the adopt step
  returns it.
- `src/webview/commentPopover.test.ts`: `answerDraft` with `action: 'reload'` sets `errorAction`;
  a later matching answer without `action` (busy) removes it; `savedDraft` drops it.
- `src/host/chromeMessages.test.ts`: `panel:reload` parses; an extra key is refused.
- `src/webview/hostMessageGuard.test.ts`: `canvas:updated` with `reload: true` parses,
  `reload: false` is refused; `ui:error` with `action: 'reload'` parses, another value is refused.
- `src/host/sidebarPages.test.ts` (extend its manifest cases; no new manifest test file):
  `package.json` contributes `RELOAD_FROM_DISK_COMMAND` with title "Reload from Disk" and category
  "Vibeboard", and no `commandPalette` entry hides it.
- `src/webview/frame/frameMessages.test.ts`: the existing message-name and Runtime map tests pass
  with `panel:reload` added.
- Browser: post `ui:error { requestId, message, action: 'reload' }` to a pending draft: the copy and
  the button show, the text is kept; click the button: one `panel:reload` is posted and focus is on
  the button; post `canvas:updated` with `reload: true` and identical frames: `loadsOf` for each
  frame goes up by one and the popover stays with its text; a click on the element, then Enter,
  posts `comment:create`. Edit race: in Edit mode, send an edit, post `canvas:updated` with
  `reload: true` and the base HTML before answering `artboard:edited`: after the answer the frame
  loads once more (it shows the edit).
- F5 — pending — batched F5 on main (Bombic, 2026-12-06: the finished 0.5.2 items land with their manual checks pending and he runs them together on main; a failure becomes a `/fix`; not claimed here): an Agent writes the frame while a comment is
  being typed; the popover says so; one click and Enter adds the comment; Reload from Disk from the
  palette with the panel open, hidden behind another tab, and closed (13h-D2 is F5-only).

## Notes for the AI

- Rules 00, 03 and 08 apply; Svelte files go through the Svelte skill or `svelte-file-editor`.
- The root cause is the chrome's pinned draft generation. Do not change the watcher; H1 and H2
  have no evidence (Goal).
- Keep the `PICK_OUTDATED` branch narrow: only `PickOutdatedError` gets `action` and the reload.
- `refreshPanel` never rejects; keep it so.
- Panel-lane finding IDs for this item start at F-221 (13i uses F-201..F-220).
- System map: shipped code only; Step 3 updates the watched sections as the code lands, Step 4 the
  rest.

## Implementation notes (2026-12-06, /implement)

Decisions made while building, recorded here as the spec now owns them:

- **Architecture diagram source.** The render validates every cited path at the merge base with
  `origin/main` (a branch commit would vanish on a squash merge), so `src/commands/reloadFromDisk.ts`
  cannot be cited until it lands on main. The Commands component keeps its three existing sources;
  only its sublabel gains "Reload". Cite `reloadFromDisk.ts` in a later render after the merge.
- **`isDraftOutdated` is module-private.** knip (Verify) fails an export used only by tests; its
  cases are covered through `popoverStatus`, `canSubmit` and `submitDraft`.
- **`savedDraft` is a pure function in `commentPopover.ts`.** The picker's `savedDraft` getter
  calls it, so the "drops `error` and `errorAction`" rule has a Vitest case.
- **Reload button wrapper.** The button sits in a plain `<div>` inside Composer's `message`
  snippet, so the grid does not stretch it to full width; no new style.
- **Audit F-223: the outdated copy wins over an older error.** Step 2 said `draft.error` still
  wins; with Add now disabled while outdated, a leftover busy error would hide the click that fixes
  it. `popoverStatus` (pure, `commentPopover.ts`) picks the one status line: the error, unless the
  draft is outdated and the error is not the host's own `PICK_OUTDATED` answer (that one keeps its
  error tone and the Reload from disk button, F-226). `blockedTargetCopy` became module-private
  (knip).
- **Audit F-222: only the latest refresh's failure drops a held reload** (`token ===
  refreshGeneration` in `refreshPanel`'s catch), so an older refresh that fails cannot cancel a
  newer reload.
- `openArtboardPanel.test.ts` gains the `panel:reload` routing case (and a malformed one) beside
  the existing per-handler routing test.

## Open questions

None. Bombic approved the four decisions below as recommended on 2026-12-06 15:34.

## Decisions for Bombic

- **D4 (plan, still a proposal).** Fix the cause, compare the hash in `addComment`, refresh on
  `PICK_OUTDATED`; "Reload from disk" is a palette command and an action in the stale message, not
  a permanent toolbar button. Recommendation: approve as written. **Approved 2026-12-06.**
- **13h-D1.** The fixed cause is the chrome draft (proven), not the watcher (unproven); a draft
  whose frame changed is blocked at once with the plan's copy instead of waiting for a refused Add.
  Recommendation: approve. **Approved 2026-12-06.**
- **13h-D2.** Reload from Disk with no panel open runs Open Artboard. Like Open Artboard, that can
  create `.vibeboard/` and the default artboard in a fresh folder (a write). Alternative: do
  nothing without a panel. Recommendation: run Open Artboard. **Approved 2026-12-06.**
- **13h-D3.** Reload keeps the webview: it re-reads disk and reloads every frame iframe, so the
  comment text, view, frame heights and undo stay; an unsaved Edit-mode inspector draft on a
  reloaded frame is dropped, as on an Agent write. Alternative: rebuild the webview HTML (what
  closing and reopening did; whether webview state survives an `html` reset is unverified, so the
  typed text could be lost). Recommendation: keep the webview. **Approved 2026-12-06.**


<!-- blueprint:completion {"schemaVersion":2,"specBytes":33537,"specSha256":"797dcdbde59336cc5b5a1a804833ecd98fed42159247410dbc479447e3fed431","branch":"refs/heads/feature/stale-artboard-recovery","head":"0d4880e6df86e9258a23bed8fac038ecdde6ec35","baseRef":"refs/heads/main","baseCommit":"8a4352afaa9d18298c94349a7bdfeb004df2313e","sourceTree":"6e7e91c349b4eb80fbf84d132af2bd509da1a633","landing":"local-merge","absentOptional":[]} -->

## Findings

### 13h/F-221 [P2] closed - System map Edit chart still said an adopted edit never reloads

**File:** blueprint/context/system-map.md ("Edit fields + save (9e)" chart, the `adoptEditAnswer` line)
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** 13h reloads a frame after a previewed adopt when a reload post rebuilt it from the base while the edit was in flight (`editState.svelte.ts`); the chart said "no reload" unconditionally, so the chart and the "Agent edit to live frame" text disagreed (Chart checklist item 6).
**Suggested fix:** Add the conditional reload to the chart.
**Resolution:** Added an `opt` block (`C->>F: reloadFrame`) after the adopt line; all 18 charts parse (mermaid 11). Closed 2026-12-06 by a fresh Opus re-review (matches `handleEditAnswer`, valid syntax); the sibling 9i chart got the same block (F-228).

### 13h/F-222 [P3] closed - An older refresh's failure could cancel a newer held reload

**File:** src/host/refreshPanel.ts (the `catch`)
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** The catch cleared `pendingReload` unconditionally, so a superseded refresh that failed after a newer reload refresh started would make that refresh post a plain `canvas:updated`. Barely reachable (the loaders catch their own errors), but it breaks last-started-wins for the held flag.
**Suggested fix:** Clear only when `token === refreshGeneration`.
**Resolution:** Guarded as suggested; the spec's "a failed read leaves the next refresh plain" test still passes (there the failing refresh is the latest). No dedicated test: the path needs a loader that rejects, which the shipped loaders never do. Recorded in the spec's Implementation notes. Closed 2026-12-06 by a fresh Opus re-review; the missing test is F-227.

### 13h/F-223 [P3] closed - A leftover error answer hid the outdated copy while Add was disabled

**File:** src/webview/CommentPopover.svelte (status region), src/webview/commentPopover.ts
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** After a non-reload refusal (busy), an Agent write to the draft's frame made the draft outdated: Add went disabled but the status kept the old error, so nothing named the click that fixes it, the LT-3 confusion this item exists to remove.
**Suggested fix:** Show the outdated copy over a non-reload error.
**Resolution:** New pure rule `popoverStatus` (error wins unless the draft is outdated); the popover renders it; Vitest case added; `blockedTargetCopy` made module-private (knip). Spec deviation recorded in Implementation notes. Closed 2026-12-06 by a fresh Opus re-review; the tone change it caused in the PICK_OUTDATED flow is F-226.

### 13h/F-224 [P3] closed - Tests still quoted the retired "Pick it again" copy

**File:** tests/browser/commentPopover.spec.ts:353, :411; src/host/panelOutbox.test.ts; src/webview/commentPopover.test.ts; src/webview/savedState.test.ts
**Found:** 2026-12-06 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** The copy is arbitrary in those tests, but it kept the retired wording alive in the tree.
**Suggested fix:** Use neutral or current copy.
**Resolution:** Replaced with the busy copy ("Another Vibeboard write is in progress. Retry in a moment."); `grep "Pick it again"` over src and tests finds nothing. Closed 2026-12-06 by a fresh Opus re-review.

### 13h/F-226 [P3] closed - The F-223 repair turned the host's PICK_OUTDATED answer into info tone

**File:** src/webview/commentPopover.ts (`popoverStatus`)
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** After a PICK_OUTDATED answer the reload refresh moves the frame on, so the draft is outdated too; `popoverStatus` then showed the same text in info tone instead of the answer's error tone, beside the Reload from disk button. Untested path.
**Suggested fix:** Keep the error when `draft.errorAction === 'reload'`.
**Resolution:** `popoverStatus` lets the outdated copy win only over an error without `errorAction`; Vitest case for the answer-then-reload shape; mutation probe (drop the `errorAction` clause) fails that test. Closed 2026-12-06 by a fresh Opus re-review (cases traced; its own probe failed the test).

### 13h/F-227 [P3] closed - The F-222 guard had no test

**File:** src/host/refreshPanel.ts (`catch`)
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Removing the `token === refreshGeneration` guard failed no test.
**Suggested fix:** A test with a mocked loader whose superseded read rejects late.
**Resolution:** New `src/host/refreshPanel.reload.test.ts` (mocks `./artboardDisk` and `./panelComments`, deferred reads: the older read fails after the newer reload refresh started, then the newer posts `reload: true`); probe (unconditional clear) fails it. Closed 2026-12-06 by a fresh Opus re-review (ordering, mocks and file isolation checked).

### 13h/F-228 [P3] closed - The 9i chart and a spec note drifted beside the repairs

**File:** blueprint/context/system-map.md ("Choices, Reset and Add border (9i)" chart); blueprint/context/current-feature.md (Implementation notes)
**Found:** 2026-12-06 by /audit re-review (scope: current; lenses: all) (found by: breaker)
**Why it matters:** Choices, Reset and Add border are previewed edits, so the 13h reload applies there too, but the chart said "no frame reload"; the spec note still named `blockedTargetCopy` as the test surface after it went module-private.
**Suggested fix:** Same `opt` block as F-221; reword the note.
**Resolution:** Both done; all 18 charts parse. Closed 2026-12-06 by a fresh Opus re-review; its two wording nits are F-229.

## Try it now

Pending — batched F5 on main (Bombic). F5 opens `fixtures/dev-workspace`; open the Vibeboard panel with at least one frame.

1. Comment mode: click an element, start typing a comment. Have the Agent update that artboard (or edit its HTML under `.vibeboard/pages/<page>/` through `update_artboard`). The popover says the pick is out of date, Add is disabled, the text stays. Click the element again, Enter: the comment is added.
2. Command Palette, **Vibeboard: Reload from Disk** with the panel open: every frame reloads. Again with the panel hidden behind another editor tab: nothing jumps to the front; switching back shows the fresh view. Again with the panel closed: it runs Open Artboard.
