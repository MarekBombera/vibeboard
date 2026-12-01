# Feature: Open VSX publishing

**From build-plan:** feature 12c
**Build attempt:** 1
**Branch:** feature/open-vsx-publishing
**Status:** verified

## Goal

Cursor and Windsurf install extensions from Open VSX, not the VS Code Marketplace. This item
makes Vibeboard publishable there: the `bombic` namespace exists on open-vsx.org with an ownership
claim filed, and one repo script publishes the exact `.vsix` that `pnpm vsix` built and Bombic
installed and tried. Publishing is outward-facing: the script never runs without Bombic's separate
yes in the current chat, it refuses to run without a token in the environment, and an agent never
holds the token.

Sources: build-plan 12c; Notion roadmap proposal v5, D13 and FD4
(https://app.notion.com/p/427500344e08819cb6c8d57c00068af9): "Claim the `bombic` namespace and add
a publish script for the same `.vsix`", "the first publish, and every one after it, needs Marek's
separate yes", acceptance "A `.vsix` built by the publish script installs in Cursor".
`project-overview.md` Deployment: "the same `.vsix` is published to Open VSX (`bombic`; Cursor and
Windsurf install from there)". Open VSX namespace rules:
https://github.com/eclipse/openvsx/wiki/Namespace-Access (read 2026-12-01).

## In scope

- One `package.json` script, `publish:openvsx`, that checks `OVSX_PAT` is set and then publishes
  the existing `vibeboard-<version>.vsix` with the pinned `ovsx` CLI (`pnpm dlx`, as `vsix` does
  with `vsce`). It does not build. No new dependency in `package.json`.
- `CONTRIBUTING.md`: a **Publish to Open VSX** section with the one-time namespace setup and the
  per-release steps.
- `AGENTS.md` Commands: one short line naming the script and its approval rule.
- Bombic's one-time manual setup (external accounts; the agent cannot and must not do it): Open
  VSX account, Publisher Agreement, access token, `create-namespace bombic`, ownership claim issue.

## Out of scope

- The first publish of any version. It happens later, at a release, on its own yes (see Open
  questions). This item ships the capability only.
- Editing the README install step and the Limits line "Vibeboard is not on the Marketplace yet."
  in this item. Both stay true until a version is live. The per-release steps in
  `CONTRIBUTING.md` say to change them in the first release that is published, before its
  `pnpm vsix`, because Open VSX shows the README packed inside the `.vsix`.
- Version bump to 0.5.1 and the CHANGELOG release heading (release work, not this item).
- `"private": true` in `package.json` or any other npm-publish guard (the script is not named
  `publish`; outside this item).
- The VS Code Marketplace (`vsce publish`), CI publishing, Open VSX trusted publishing (OIDC).
- Any extension, MCP, webview, disk or Agent skill change. No runtime flow changes, so
  `system-map.md` and the architecture diagram are untouched.
- 12d one-click connect.

## Build loop

`workflow.stepReview` is `feature`: build every step, then present the whole feature for review
once. `workflow.checkpointCommits` is `disabled`: no step commits; `/complete` makes the feature
commit. Run `pnpm verify` after step 2 and before review.

Steps 1 and 2 are agent work. Steps 3 and 4 are Bombic gates: the agent prepares them, presents
them and waits. `/complete` is blocked until both gates are recorded in the spec Notes, or Bombic
explicitly waives one in the chat (record the waiver there too).

## Build steps

1. **Publish script.** Add to `package.json` `scripts`, right after `vsix`, exactly:

   ```json
   "publish:openvsx": ": \"${OVSX_PAT:?OVSX_PAT is not set}\" && pnpm dlx ovsx@1.4.0 publish \"vibeboard-$npm_package_version.vsix\"",
   ```

   - The guard is required, not style. `ovsx` 1.4.0 (`lib/pat.js` `getPAT`) uses a token stored in
     the system credential store (`lib/store.js`: on macOS the Keychain item `ovsx`, else the
     encrypted file `~/.local/share/keyring/secrets.json`, else `~/.ovsx`, which it migrates into the store and deletes) when `OVSX_PAT`
     is unset, and if none is stored it prompts and then saves the typed token there. Without the guard, one run without the variable would leave a stored token that
     any later agent run of the script could publish with. With the guard, the script never
     reaches `ovsx` without `OVSX_PAT`, and a set `OVSX_PAT` always wins over a stored token.
   - `ovsx` 1.4.0 is the npm `latest` (published 2026-11-09). Pin it exactly, as `vsix` pins
     `@vscode/vsce@3.9.2`. The pin also appears in the `create-namespace` command in
     `CONTRIBUTING.md`; bump both together.
   - Always pass the `.vsix` file as the positional argument. Never run `ovsx publish` without
     it: then `ovsx` packages the extension itself, and the result is not the file Bombic tried.
   - The script does not build. Publishing exactly the file that was installed and tried is what
     "the same `.vsix`" means here, and it keeps the token out of the build chain (`vsce`,
     `vp check`, `vp pack`). A missing file fails in `ovsx` before the token is sent (only an
     unauthenticated `GET /api/version` runs first).
   - Never name the script `publish`: that is a pnpm built-in.
   - Never run the script, `ovsx publish`, `ovsx create-namespace` or `ovsx login` against the
     real registry from an agent session. If `OVSX_PAT` is present in the agent's environment, do
     not use it; tell Bombic.
   - **Checks (no contact with open-vsx.org):**
     1. Delete any `vibeboard-*.vsix` at the repo root, then `pnpm vsix`; a fresh
        `vibeboard-<package.json version>.vsix` exists.
     2. `env -u OVSX_PAT pnpm publish:openvsx` exits non-zero with `OVSX_PAT is not set` and
        prints no `ovsx` output (the guard stops it before `pnpm dlx`).
     3. `OVSX_REGISTRY_URL=http://127.0.0.1:9 OVSX_PAT=dummy pnpm publish:openvsx`
        (`ovsx` 1.4.0 reads both variables in `lib/util.js` `addEnvOptions`). Pass: non-zero exit;
        the output shows a connection failure to `127.0.0.1:9` (the upload; the size-limit
        lookup swallows its own error); the output contains no `$npm_package_version`, no
        "no such file" / `ENOENT`, and no `open-vsx.org`. If pnpm does not expand
        `$npm_package_version`, stop and report; do not hardcode the version.
   - **Done when:** the script is in `package.json` as written above; checks 1 to 3 pass; and
     `pnpm verify` passes (knip accepts the `pnpm dlx` script as it does `vsix`).

2. **Docs.**
   - `CONTRIBUTING.md`: new section `## Publish to Open VSX` directly after `## Package` (before
     `## Export to implement trial`). Content, short and in the file's voice:
     - Why: Cursor and Windsurf install from Open VSX.
     - Rule: every publish, the first included, needs Bombic's separate yes.
     - Token: an Open VSX access token, given only per command as `OVSX_PAT`, read without echo after an
       `Open VSX token:` prompt, inside a subshell so it never lands in shell history and dies with
       the subshell even on Ctrl+C; the subshell clears `OVSX_REGISTRY_URL` so the token only goes
       to open-vsx.org. Never in the repo, the shell profile, shell history or `ovsx login`. If
       `ovsx` itself prompts for a token, press Ctrl+C: it would save it in the system credential
       store (macOS Keychain item `ovsx`, else the encrypted file `~/.local/share/keyring/secrets.json`, else
       `~/.ovsx`). Nothing is stored when `security find-generic-password -s ovsx` exits 44 and
       neither `~/.local/share/keyring/secrets.json` nor `~/.ovsx` exists; remove one with
       `security delete-generic-password -s ovsx -a bombic`, or by deleting those files. Command form for every
       token use:

       ```sh
       (unset OVSX_REGISTRY_URL; printf 'Open VSX token: '; read -rs OVSX_PAT && echo && OVSX_PAT="$OVSX_PAT" pnpm publish:openvsx)
       ```

     - One-time setup:
       1. Sign in at https://open-vsx.org with GitHub, link an Eclipse account and sign the
          Publisher Agreement when the site asks.
       2. Create an access token at https://open-vsx.org/user-settings/tokens.
       3. Create the namespace:
          `(unset OVSX_REGISTRY_URL; printf 'Open VSX token: '; read -rs OVSX_PAT && echo && : "${OVSX_PAT:?OVSX_PAT is not set}" && OVSX_PAT="$OVSX_PAT" pnpm dlx ovsx@1.4.0 create-namespace bombic)`.
          The creator becomes a contributor and can publish; only members of a namespace can
          publish to it.
       4. Claim ownership: open an issue at
          https://github.com/EclipseFdn/open-vsx.org/issues/new/choose (rules:
          https://github.com/eclipse/openvsx/wiki/Namespace-Access). Until it is granted, the
          namespace and its extensions show as unverified.
       5. Check nothing is stored: `security find-generic-password -s ovsx` exits 44 and
          neither `~/.local/share/keyring/secrets.json` nor `~/.ovsx` exists.
     - Per release, in order:
       1. Bump `package.json` `version` and the CHANGELOG heading; update version-named file
          mentions (the README install step and `## Package` name `vibeboard-<version>.vsix`; the README MCP
          setup names `bombic.vibeboard-<version>` paths).
       2. First published release only: change the README install step and the Limits line that
          says Vibeboard is not on the Marketplace to say it installs from Open VSX, before step 4,
          so the published README is right. Check the GitHub repo is public (the `.vsix` README
          loads its images from it).
       3. `git status --porcelain` is empty and `pnpm verify` passes.
       4. Delete old `vibeboard-*.vsix`, run `pnpm vsix`, and read `unzip -l vibeboard-<version>.vsix`
          for anything that should not be public. `.vscodeignore` is a denylist and `vsce` ignores
          `.gitignore`, so any stray root file ships, ignored by git or not; this list catches it.
       5. Install that file in Cursor and try it.
       6. With Bombic's yes: the token command above. A version can be published once;
          a rejected duplicate means bump the version and start again.
       7. Check https://open-vsx.org/extension/bombic/vibeboard shows the new version.
   - `AGENTS.md` Commands, directly after the line that starts `- Package`, this exact line:

     ```markdown
     - Publish to Open VSX: `pnpm publish:openvsx` (publishes the built `.vsix`; Bombic only, with `OVSX_PAT`, a separate yes each time; `CONTRIBUTING.md`)
     ```

   - **Done when:** both edits are in place; every URL in the new section is one named in this
     spec; and `pnpm verify` passes (the agent rules check reads `AGENTS.md`).

3. **Bombic gate: claim the namespace (manual, external).** Present the one-time setup from step 2
   and wait. The agent does not create accounts, tokens, the namespace or the issue.
   - **Done when:** Bombic reports that `create-namespace bombic` succeeded for him (not "already
     exists"); `curl -s https://open-vsx.org/api/bombic` (public, read-only; it returned
     `{"error":"Namespace not found: bombic"}` on 2026-12-01) now returns the `bombic` namespace
     with no `error` field; nothing is stored (`security find-generic-password -s ovsx`
     exits 44 and neither `~/.local/share/keyring/secrets.json` nor `~/.ovsx` exists); and the ownership claim issue URL is recorded
     in Notes. Grant of the claim is not awaited.

4. **Bombic gate: Cursor install of the file the script publishes.** Install the
   `vibeboard-<version>.vsix` from step 1 check 1 with
   `cursor --install-extension vibeboard-<version>.vsix --force`. It replaces Bombic's installed
   Vibeboard, so an agent runs it only on Bombic's yes for this step; otherwise Bombic runs it.
   - **Done when:** `cursor --list-extensions --show-versions` lists `bombic.vibeboard@<version>`
     (agent half; record `cursor --version` in Notes), and after a window reload Bombic confirms
     the Vibeboard Activity Bar icon opens the sidebar (human half). This is FD4's acceptance,
     read as "the `.vsix` the publish script publishes installs in Cursor" (see Notes).

## Files / areas

- `package.json` (`scripts` only)
- `CONTRIBUTING.md` (new section after `## Package`)
- `AGENTS.md` (Commands, one line)
- No `src/`, `skills/`, `tests/`, `docs/`, `.vscodeignore` or `blueprint/context/system-map.md`
  change. `*.vsix` is already in `.gitignore` and `.vscodeignore`.

## Data / contracts

- **Registry:** open-vsx.org (the `ovsx` default; no `--registryUrl` in the script).
- **Namespace:** `bombic`, equal to `package.json` `publisher` (required by Open VSX). Extension
  id on Open VSX: `bombic.vibeboard`.
- **Artifact:** `vibeboard-<package.json version>.vsix` at the repo root, produced by `pnpm vsix`
  (`vsce` 3.9.2 `package --no-dependencies`, which runs `vscode:prepublish` = `pnpm run package`).
  `publish:openvsx` publishes that file, byte for byte; it never builds.
- **Secret:** `OVSX_PAT`, Bombic's Open VSX access token. Environment only, per command, read with
  `read -rs` in a subshell; never in the repo, a script, the shell profile, shell history, an `ovsx` credential store, a log the
  agent writes, or a chat message.
- **Script failure modes:** no `OVSX_PAT` → `OVSX_PAT is not set`, non-zero, `ovsx` never runs;
  missing file → `ovsx` file error before the token is sent; duplicate version → registry rejects.
- **Existing manifest fields Open VSX reads** (already present, unchanged): `name`, `publisher`,
  `version`, `license` `MIT` plus `LICENSE`, `repository`, `homepage`, `bugs`, `icon`,
  `galleryBanner`, `engines.vscode`.

## Testing

- No unit test: the change is a one-line script and docs (rule 03, trivial one-liner).
- Step 1 checks 1 to 3 prove the guard, the build output and the file name without a network
  publish.
- `pnpm verify` after step 2.
- Step 4 is the only live check, in Cursor. No real publish is part of this item's evidence.

## Notes for the AI

- Publishing, namespace creation and ownership claims are outward-facing and need Bombic's
  explicit yes in the current chat, each time. An approval to build or merge this item is not one.
- `ponytail:` `pnpm dlx` resolves `ovsx`'s transitive dependencies at run time without a lockfile,
  and that process sees the token. Accepted for a manual, per-release run with an exact top-level
  pin; upgrade path is a devDependency in the lockfile if publishing moves to CI.
- Plan divergence to record: FD4's acceptance says "a `.vsix` built by the publish script". The
  script publishes the `.vsix` that `pnpm vsix` built instead of building it, so the tried file is
  the published file and the token never reaches the build. At `/complete`, add a "Built (12c)"
  note under FD4 on the Notion roadmap page (as 12b did under FD1): script name, guard, pinned
  `ovsx` version, token only via `OVSX_PAT` read with `read -rs`, the acceptance reading above,
  first publish deferred, and the ownership claim issue URL.
- Build status (2026-12-01): step 1 done (checks 1-3 passed: `vibeboard-0.5.0.vsix` built; guard exit 127 with `OVSX_PAT is not set`; offline run failed `connect ECONNREFUSED 127.0.0.1:9`, no ENOENT; no Keychain item `ovsx`, no `~/.local/share/keyring/secrets.json`, no `~/.ovsx`); step 2 done; `/audit current` F-35 to F-41 found, fixed and closed by two fresh re-reviews; `pnpm verify` passed. Steps 3 and 4 await Bombic.
- Ownership claim issue URL: https://github.com/EclipseFdn/open-vsx.org/issues/16546 (Option 4,
  filed 2026-12-01; grant not awaited).
- Step 3 done 2026-12-01: Bombic created `bombic` in the open-vsx.org web UI (Namespaces +) instead
  of `ovsx create-namespace`, so no token existed yet (decision: same result, no token needed until
  the first publish). `curl -s https://open-vsx.org/api/bombic` returned
  `{"extensions":{},"name":"bombic","verified":false}`. No Keychain item `ovsx`, no
  `~/.local/share/keyring/secrets.json`, no `~/.ovsx`. Option 4 because `bombic` is neither a VS Code
  Marketplace publisher nor Bombic's GitHub ID; Bombic kept `bombic` over switching to
  `marekbombera`.
- Cursor version for step 4: 3.32.24. Step 4 done 2026-12-01: on Bombic's yes the agent ran
  `cursor --install-extension vibeboard-0.5.0.vsix --force`; `cursor --list-extensions
  --show-versions` listed `bombic.vibeboard@0.5.0`; after a reload Bombic confirmed the Activity Bar
  icon opens the sidebar (Open Vibeboard, agent connection, Pages). Bombic wants the sidebar's look
  redesigned (Overlay Studio as the reference); that is a separate work item, not 12c.

## Open questions

- **When is the first publish?** Default (this spec): not in 12c; at the 0.5.1 release, after the
  version bump and the README change, on its own yes. Bombic may instead want a publish right after
  step 3; that run is outside this spec, follows the per-release steps (README first), and needs
  its own yes. Either choice changes nothing in steps 1 to 4.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":16912,"specSha256":"d3123126bf717df95224107f937f7ed6518d216dccd4b7ed590a29f0173cec11","branch":"refs/heads/feature/open-vsx-publishing","head":"5fd5cba874940c38ea712034fa0bec19a91670de","baseRef":"refs/heads/main","baseCommit":"6ccae7b37a687e3fd82f6262ab8efe75ec7b8ba6","sourceTree":"92abf39c5a6f2c6f0eefa9622e987d7898f810b2","landing":"local-merge","absentOptional":[]} -->

## Findings

### 12c/F-35 [P2] closed - Token-store warning named ~/.ovsx; ovsx 1.4.0 stores in the macOS Keychain

**File:** CONTRIBUTING.md:54
**Found:** 2026-12-01 by /audit (scope: current; lens: all) (found by: single reviewer, Opus 5.5)
**Why it matters:** `ovsx` 1.4.0 `lib/store.js` `openDefaultStore` saves a prompted token in the OS credential store (macOS Keychain, service `ovsx`), then an encrypted file, and only last `~/.ovsx`; it migrates and deletes `~/.ovsx`. The "check `~/.ovsx` does not exist" gate (setup step 5, spec step 3) passed with a token still stored, which any later `ovsx` run would use silently.
**Suggested fix:** Name the credential store; check with `security find-generic-password -s ovsx` (exit 44) plus `~/.ovsx` absent; remove with `security delete-generic-password -s ovsx -a bombic`. Same in the spec.
**Resolution:** CONTRIBUTING token paragraph and setup step 5, plus spec step 1 guard note, step 2 token text, step 3 Done when and Data / contracts, now name the store, the `security` check and the removal command.
Re-review 2026-12-01 kept it open: macOS also falls back to cross-keychain's encrypted file `~/.local/share/keyring/secrets.json` (key in `~/.config/keyring/file.key`) when the Keychain probe fails, so the check could still pass with a token on disk. Doc and spec now name that file in the store list, both checks and the removal.
Closed 2026-12-01 by second re-review: store order, encrypted-file path, `security` check (exit 44) and removal command match ovsx 1.4.0 `store.js` and cross-keychain 1.1.0 in doc and spec.
Independent review 2026-12-01 (fresh subagent) re-read ovsx 1.4.0 `store.js` and `pat.js`: Keychain, then encrypted file, then `~/.ovsx`; entries keyed by namespace, so `-a bombic` matches; a set `OVSX_PAT` returns before the store opens. Stays closed.

### 12c/F-36 [P3] closed - Token command waited silently and could leave the token set on Ctrl+C

**File:** CONTRIBUTING.md:57
**Found:** 2026-12-01 by /audit (scope: current; lens: all) (found by: single reviewer, Opus 5.5)
**Why it matters:** `read -rs` printed no prompt, so the terminal looked hung; Ctrl+C during `pnpm` could skip the trailing `unset OVSX_PAT` in an interactive shell, leaving the token as a shell variable.
**Suggested fix:** Run in a subshell with a prompt.
**Resolution:** Both token commands are now `(unset OVSX_REGISTRY_URL; printf 'Open VSX token: '; read -rs OVSX_PAT && echo && OVSX_PAT="$OVSX_PAT" pnpm ...)`; the variable dies with the subshell.
Closed 2026-12-01 by re-review: stub `pnpm` under zsh 5.9 and bash 3.2 printed the prompt, the child got the token, and the outer shell had `OVSX_PAT` unset in every case, EOF included.
Independent review 2026-12-01 repeated the stub probe in zsh and bash (token piped, then EOF): same result. Stays closed.

### 12c/F-37 [P3] closed - A stray OVSX_REGISTRY_URL would send the token to another registry

**File:** CONTRIBUTING.md:57
**Found:** 2026-12-01 by /audit (scope: current; lens: all) (found by: single reviewer, Opus 5.5)
**Why it matters:** `ovsx` `lib/util.js` `addEnvOptions` reads `OVSX_REGISTRY_URL`; one left set in the shell would receive the token.
**Suggested fix:** Clear it in the token command.
**Resolution:** The subshell runs `unset OVSX_REGISTRY_URL` first; the doc says why. Closed 2026-12-01 by re-review: with `OVSX_REGISTRY_URL=http://evil` exported, the child saw it unset; ovsx takes the registry only from that variable or `--registryUrl`.
Independent review 2026-12-01: with `OVSX_REGISTRY_URL=http://evil` exported, the stub child again saw it unset in zsh and bash. Stays closed.

### 12c/F-38 [P3] closed - Per-release step 3 implied git status catches every stray shipped file

**File:** CONTRIBUTING.md:71
**Found:** 2026-12-01 by /audit (scope: current; lens: all) (found by: single reviewer, Opus 5.5)
**Why it matters:** `vsce` ignores `.gitignore`, so a gitignored root file ships though `git status --porcelain` is empty.
**Suggested fix:** Make step 4's `unzip -l` the named check.
**Resolution:** Step 3 is now just clean status plus Verify; step 4 says the denylist ships any stray root file, ignored or not, and the `unzip -l` list is the check.
Closed 2026-12-01 by re-review: steps 3 and 4 say what the fix asked; `.vscodeignore` notes vsce does not read `.gitignore`.

### 12c/F-39 [P3] closed - Namespace command let an empty token reach ovsx, which then prompts and saves

**File:** CONTRIBUTING.md:64
**Found:** 2026-12-01 by /audit re-review (scope: current; lens: all) (found by: single reviewer, Opus 5.5)
**Why it matters:** Enter with nothing typed passes `OVSX_PAT=""`; ovsx `getPAT` treats it as missing, prompts, and saves the typed token after `create-namespace`. The publish script's `:?` guard covers its own path only.
**Suggested fix:** Add the same `:?` guard before `pnpm dlx` in the namespace command (doc and spec).
**Resolution:** Both copies now run `: "${OVSX_PAT:?OVSX_PAT is not set}" &&` before `pnpm dlx ovsx@1.4.0 create-namespace bombic`.
Closed 2026-12-01 by second re-review: empty token stops at the guard (exit 127) in zsh and bash before `pnpm dlx`.
Independent review 2026-12-01 repeated it with a stub `pnpm`: empty input stops at the guard (zsh exit 1, bash 127), a typed token reaches the stub. Stays closed.

### 12c/F-40 [P3] closed - Per-release version list missed the README MCP setup paths

**File:** CONTRIBUTING.md:70
**Found:** 2026-12-01 by /audit re-review (scope: current; lens: all) (found by: single reviewer, Opus 5.5)
**Why it matters:** `README.md:172` and `:185` name `bombic.vibeboard-0.5.0`; a bump following the list leaves them stale.
**Suggested fix:** Name them in per-release step 1.
**Resolution:** Step 1 (doc and spec) now names the `bombic.vibeboard-<version>` paths in the README MCP setup.
Closed 2026-12-01 by second re-review: step 1 covers README:172 and :185; `git grep 0.5.0` finds no other version-named path.

### 12c/F-41 [P3] closed - Spec said a missing .vsix fails before any network call

**File:** blueprint/context/current-feature.md:82
**Found:** 2026-12-01 by /audit re-review (scope: current; lens: all) (found by: single reviewer, Opus 5.5)
**Why it matters:** ovsx `lib/publish.js` calls `getMaxExtensionSize` (unauthenticated `GET /api/version`) before reading the file; the claim was false though no token leaks.
**Suggested fix:** Say "before the token is sent".
**Resolution:** Spec step 1 and Data / contracts now say the file error comes before the token is sent, after only the unauthenticated version lookup.
Closed 2026-12-01 by second re-review: `readVSIXPackage` runs before any authenticated call; "before any network call" appears nowhere.

## Independent review

**Status:** passed
**Target commit:** 5fd5cba874940c38ea712034fa0bec19a91670de
**Base commit:** 6ccae7b37a687e3fd82f6262ab8efe75ec7b8ba6
**Base ref:** refs/heads/main
**Spec hash:** d3123126bf717df95224107f937f7ed6518d216dccd4b7ed590a29f0173cec11
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-opus-5-5
**Requested execution:** automatic
**Requested at:** 2026-12-01T10:00:50Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-opus-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-01T10:03:35Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `6ccae7b37a687e3fd82f6262ab8efe75ec7b8ba6..5fd5cba874940c38ea712034fa0bec19a91670de` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `git rev-parse HEAD`, `git merge-base refs/heads/main HEAD`, `shasum -a 256 blueprint/context/current-feature.md`, `git status --porcelain`: pass (HEAD, merge base and spec hash match the request; only `blueprint/context/review.md` differed)
- `pnpm verify`: pass (vp check, agent rules, architecture gate, knip, knip --production, svelte-check, tsc, 81 test files / 1036 tests, vp pack, webview build)
- `pnpm publish:openvsx` in a scratch copy of the script with `pnpm dlx` replaced by `echo`: pass (unset and empty `OVSX_PAT` stop at the guard, exit 127, before `pnpm dlx`; a set token expands to `ovsx@1.4.0 publish vibeboard-0.5.0.vsix`)
- Both CONTRIBUTING token commands under zsh and bash with a stub `pnpm` on PATH: pass (prompt printed, child gets the token, `OVSX_REGISTRY_URL` unset in the child, outer shell keeps no `OVSX_PAT`, empty input stops the namespace command at its guard)
- `unzip -l vibeboard-0.5.0.vsix`: pass (manifest, package.json, readme, LICENSE, changelog, media icons, dist bundles, Agent skill only)
- `OVSX_REGISTRY_URL=http://127.0.0.1:9 OVSX_PAT=dummy pnpm publish:openvsx`: unavailable (the session's permission classifier refused running the real script; covered by reading ovsx 1.4.0 source and the builder's recorded check 3)

### Evidence

- Delta: `package.json` (one `publish:openvsx` script line), `CONTRIBUTING.md` (new Publish to Open VSX section), `AGENTS.md` (one Commands line), plus Blueprint workflow files (spec, overview, feature-review, findings). Not a critical diff under the Audit dual-review rule, so one Opus reviewer.
- ovsx 1.4.0 source (pnpm dlx cache): `util.js` `addEnvOptions` reads `OVSX_PAT` and `OVSX_REGISTRY_URL`; `pat.js` `getPAT` returns a set `options.pat` before opening any store; `store.js` order Keychain, encrypted file, `~/.ovsx`, keyed by namespace; `publish.js` reads the `.vsix` (`readVSIXPackage`) before obtaining or sending the token, and trusted publishing is skipped when a PAT is set; `main.js` exits 1 on a rejected publish; `registry.js` sends the token as a Bearer header (query param only on old registries) and `redactUrl` strips queries from error URLs.
- Spec conformance: script text matches step 1 exactly; CONTRIBUTING section sits between `## Package` and `## Export to implement trial` with only spec-named URLs; AGENTS.md line is the exact spec line directly after `- Package`; `CONTRIBUTING.md` is in `.vscodeignore`, so the maintainer doc does not ship.
- Existing closed findings F-35, F-36, F-37 and F-39 were re-examined as context and stay closed (notes added).

### Findings

- None (no new findings; F-35 to F-41 remain closed, F-34 unrelated and unverified)

### Remaining risk

- The dead-port run of the real script (`OVSX_REGISTRY_URL=http://127.0.0.1:9 OVSX_PAT=dummy pnpm publish:openvsx`) could not run in this reviewer session; ovsx behavior after the guard rests on source reading and the builder's recorded check 3.
- No live publish is part of the evidence by design; the first publish happens at a release on Bombic's separate yes.
- `pnpm dlx` resolves ovsx's transitive dependencies at run time without a lockfile while the token is in its environment (accepted `ponytail:` note in the spec; upgrade path is a lockfile devDependency if publishing moves to CI).
- The `OVSX_PAT` guard has no automated regression test (spec: trivial one-liner); removing it later would go unnoticed by Verify.
- The Notion FD4 "Built (12c)" note is due at `/complete`, outside this review.

## Try it now

The publish script refuses to run without a token (safe: it stops before `ovsx`, no network):

```sh
env -u OVSX_PAT pnpm publish:openvsx
```

Expected: `sh: OVSX_PAT: OVSX_PAT is not set`, then `[ELIFECYCLE] Command failed with exit code 127.` No `ovsx` output. Wrong: any `pnpm dlx` progress, an `ovsx` token prompt, or a network error.
