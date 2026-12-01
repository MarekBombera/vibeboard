# Open VSX publishing (12c) - Overview for review

Source of truth: `blueprint/history/features/12c-open-vsx-publishing.md`. This file is the steering summary, not the build spec.

## TL;DR

Cursor and Windsurf install extensions from Open VSX. Vibeboard can now be published there: the `bombic` namespace exists (ownership claim filed, verification pending), and `pnpm publish:openvsx` publishes the exact `.vsix` that `pnpm vsix` built and Bombic installed and tried. Nothing was published yet; the first publish is a separate yes at the 0.5.1 release.

## Flow

```mermaid
flowchart LR
  V["pnpm vsix"] --> F["vibeboard-&lt;version&gt;.vsix"]
  F --> T["install in Cursor, try it"]
  T --> Y{"Bombic's yes?"}
  Y -- no --> S["stop"]
  Y -- yes --> C["token command: prompt, read -rs, subshell"]
  C --> G{"OVSX_PAT set?"}
  G -- no --> E["OVSX_PAT is not set, exit non-zero"]
  G -- yes --> O["ovsx@1.4.0 publish the same file"]
  O --> R["open-vsx.org/extension/bombic/vibeboard"]
```

## What you will see

- `pnpm publish:openvsx`: refuses without `OVSX_PAT`, otherwise publishes `vibeboard-<version>.vsix`. It never builds.
- `CONTRIBUTING.md` **Publish to Open VSX**: token handling, one-time setup, per-release steps.
- `AGENTS.md`: one command line with the approval rule.
- No change inside the extension; no runtime flow changed.

## Decisions locked

- Publish the prebuilt file only, so the tried file is the published file. FD4's "built by the publish script" is read as "published by"; noted on the Notion roadmap.
- The script's `OVSX_PAT` guard is required: without a token `ovsx` prompts and saves the typed token in the macOS Keychain (item `ovsx`), else `~/.local/share/keyring/secrets.json`, else `~/.ovsx`, and every later run would publish with it.
- Every token use runs in a subshell with an `Open VSX token:` prompt: not in shell history, gone even on Ctrl+C, and `OVSX_REGISTRY_URL` cleared so the token only goes to open-vsx.org.
- `ovsx` pinned to 1.4.0 via `pnpm dlx`; no new dependency.
- Namespace created in the open-vsx.org web UI instead of `ovsx create-namespace`, so no token existed yet.
- Kept `bombic` over `marekbombera`: claim filed as Option 4 (not a Marketplace publisher, not the GitHub ID); recent Option 4 claims were granted within a day, and an unverified namespace still publishes.

## Out of scope

The first publish, README install and Limits edits (first published release), version bump, npm-publish guard, VS Code Marketplace, CI or trusted publishing, 12d.

## Glossary

| Term | Why it exists |
|---|---|
| Open VSX | The extension registry Cursor and Windsurf install from |
| Namespace | Open VSX's name for a publisher; must equal `package.json` `publisher` (`bombic`) |
| Ownership claim | GitHub issue that makes the namespace "verified"; publishing works before it |
| `OVSX_PAT` | Bombic's Open VSX access token, given per command, never stored |

## Your actions

- At the 0.5.1 release: follow the per-release steps in `CONTRIBUTING.md`; the publish needs a separate yes.
- Watch https://github.com/EclipseFdn/open-vsx.org/issues/16546 for the grant.

## Done means

Script and docs shipped; offline checks and `pnpm verify` green; audit F-35 to F-41 fixed and closed; independent review passed; namespace `bombic` live; `bombic.vibeboard@0.5.0` installed from the built `.vsix` in Cursor 3.32.24 and the sidebar opened.
