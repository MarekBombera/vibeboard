# Contributing to Vibeboard

Thanks for helping. This file covers building, debugging and the manual checks; the user-facing docs live in [README.md](./README.md).

- Agent entry point: [`AGENTS.md`](./AGENTS.md)
- Spec (source of truth for plans): [Notion - Vibeboard](https://app.notion.com/p/3d5500344e0881019a9fd659ccb7ffb4)
- Workflow overlay: [AI Blueprint](https://github.com/aiblueprinthq/ai-blueprint) (plans and review gates, not the product stack)

## Develop

Needs Node.js 24 or later and pnpm 12 (`package.json` `engines` and `packageManager`; `corepack enable` picks up the pinned pnpm).

```bash
pnpm install
pnpm compile
pnpm verify
```

Run `pnpm verify` before every commit. Confirm `dist/mcp.js` exists after compile or the watch / `preLaunchTask` build: F5 will not register a working stdio server without it.

In Cursor: open this folder → **F5** (Run Extension). The Extension Development Host opens `fixtures/dev-workspace` (positional folder arg in `.vscode/launch.json`). The panel does **not** open on startup.

Then in the **Extension Development Host** window (not this repo window):

1. Command Palette → **Vibeboard: Open**: chrome + disk preview, no CSP errors in the **webview** console.
2. Check MCP: Settings → MCP. Server name `vibeboard`. Activation is `onStartupFinished`, so it registers without opening the panel.
3. Allowlist `vibeboard` (toggle off/on if the tool count stays 0).

Output: **View → Output → Vibeboard**.

The architecture diagram (`docs/architecture/architecture.html`, open it from disk) is generated and gated by Verify: when the gate fails, follow [`docs/architecture/README.md`](./docs/architecture/README.md).

Browser tests (`pnpm test:browser`) and the chrome gallery (`pnpm gallery`) are described in [`AGENTS.md`](./AGENTS.md#commands).

The `agent-connect` workflow (`.github/workflows/agent-connect.yml`) runs every agent's real Connect command on Linux, macOS and Windows; run it locally with the agent CLIs on PATH: `VIBEBOARD_LIVE_AGENTS=1 pnpm exec vp test src/host/agentConnect.live.test.ts`.

## Showcase media

The README screenshots and the demo clip come from the real chrome with a stubbed host (`tests/browser/showcase.spec.ts`, artboards in `fixtures/showcase/`):

```bash
pnpm showcase
cd test-results/showcase/demo
ffmpeg -f concat -safe 0 -i frames.txt -vf "fps=25,format=yuv420p" -c:v libx264 -crf 18 -preset slow -movflags +faststart ../demo.mp4
ffmpeg -f concat -safe 0 -i frames.txt -vf "fps=20,scale=1280:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=200:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" -loop 0 ../demo.gif
```

Then copy `canvas.png`, `comments.png` and `edit.png` to `media/screenshot-*.png`, and `demo.gif` / `demo.mp4` to `media/`.

## Package

`pnpm vsix` writes `vibeboard-0.5.5.vsix` at the repo root. Install it with **Extensions: Install from VSIX…** or `cursor --install-extension <file>` / `code --install-extension <file>`.

## Publish to the VS Code Marketplace

The publisher ID is `Bombic` (`package.json` `publisher`; VS Code compares extension IDs case-insensitively, so installed folders stay `bombic.vibeboard-<version>`). Every upload needs Bombic's separate yes. After the per-release steps below (1-5), sign in at https://marketplace.visualstudio.com/manage/publishers/Bombic, click **New extension** → **Visual Studio Code** for the first release (later releases: the extension's **...** → **Update**), upload the `vibeboard-<version>.vsix` that `pnpm vsix` built, and wait for the verification scan. Then check https://marketplace.visualstudio.com/items?itemName=Bombic.vibeboard shows the new version. Publish the same file to Open VSX below.

## Publish to Open VSX

Cursor and Windsurf install extensions from [Open VSX](https://open-vsx.org), not the VS Code Marketplace. `pnpm publish:openvsx` publishes the `vibeboard-<version>.vsix` that `pnpm vsix` built; it does not build. Every publish, the first included, needs Bombic's separate yes.

The token is an Open VSX access token, given only per command as `OVSX_PAT`: paste it at the `Open VSX token:` prompt (nothing is shown) and press Enter. It never lands in shell history and dies with the subshell, even on Ctrl+C. The subshell also clears `OVSX_REGISTRY_URL`, so the token only goes to open-vsx.org. Never put it in the repo, the shell profile, shell history or `ovsx login`. If `ovsx` itself ever prompts for a token, press Ctrl+C: it would save the typed token in the system credential store (on macOS the Keychain item `ovsx`, else the encrypted file `~/.local/share/keyring/secrets.json`, else `~/.ovsx`), and every later `ovsx` run would publish with it. Nothing is stored when `security find-generic-password -s ovsx` exits 44 and neither `~/.local/share/keyring/secrets.json` nor `~/.ovsx` exists; remove a stored token with `security delete-generic-password -s ovsx -a bombic`, or by deleting those files. Every token use takes this form:

```sh
(unset OVSX_REGISTRY_URL; printf 'Open VSX token: '; read -rs OVSX_PAT && echo && OVSX_PAT="$OVSX_PAT" pnpm publish:openvsx)
```

One-time setup:

1. Sign in at https://open-vsx.org with GitHub, link an Eclipse account and sign the Publisher Agreement when the site asks.
2. Create an access token at https://open-vsx.org/user-settings/tokens.
3. Create the namespace: `(unset OVSX_REGISTRY_URL; printf 'Open VSX token: '; read -rs OVSX_PAT && echo && : "${OVSX_PAT:?OVSX_PAT is not set}" && OVSX_PAT="$OVSX_PAT" pnpm dlx ovsx@1.4.0 create-namespace bombic)`. The creator becomes a contributor and can publish; only members of a namespace can publish to it. The `ovsx` pin matches `publish:openvsx`; bump both together.
4. Claim ownership: open an issue at https://github.com/EclipseFdn/open-vsx.org/issues/new/choose (rules: https://github.com/eclipse/openvsx/wiki/Namespace-Access). Until it is granted, the namespace and its extensions show as unverified.
5. Check nothing is stored: `security find-generic-password -s ovsx` exits 44 and neither `~/.local/share/keyring/secrets.json` nor `~/.ovsx` exists.

Per release, in order:

1. Bump `package.json` `version` and the CHANGELOG heading; update version-named file mentions (the README install step and `## Package` name `vibeboard-<version>.vsix`; the README MCP setup names `bombic.vibeboard-<version>` paths).
2. First published release only: change the README install step and the Limits line that says Vibeboard is not on the Marketplace to say it installs from Open VSX, before step 4, so the published README is right. Check the GitHub repo is public (the `.vsix` README loads its images from it).
3. `git status --porcelain` is empty and `pnpm verify` passes.
4. Delete old `vibeboard-*.vsix`, run `pnpm vsix`, and read `unzip -l vibeboard-<version>.vsix` for anything that should not be public. `.vscodeignore` is a denylist and `vsce` ignores `.gitignore`, so any stray root file ships, ignored by git or not; this list is the check that catches it.
5. Install that file in Cursor and try it.
6. With Bombic's yes: the token command above. A version can be published once; a rejected duplicate means bump the version and start again.
7. Check https://open-vsx.org/extension/bombic/vibeboard shows the new version.

## Export to implement trial

F5 in the Extension Development Host with `fixtures/dev-workspace` open:

1. Command Palette → **Vibeboard: Open**. No handoff badge.
2. Design at least two frames via your agent (`set_artboard` / `update_artboard`), for example a desktop page and a mobile page, in one `group`; `set_artboard` places each one (`group`, `after`, `width`).
3. Call `export_artboard` (or Command Palette → **Vibeboard: Export Handoff**). Confirm `.vibeboard/handoff/<exportId>/` holds `IMPLEMENT.md`, `canvas.html`, `tokens.json`, and one `<group-folder>/<frame-id>/index.html` per frame, and that `.vibeboard/pages/page-1/manifest.json` `lastExport.frames` lists every frame. Badge still hidden. `canvas.html` opens in a browser as a view-only preview of the canvas.
4. In a second Agent session, open `.vibeboard/handoff/<exportId>/IMPLEMENT.md` (from `lastExport.exportId` in `.vibeboard/pages/page-1/manifest.json`) and implement into `fixtures/dev-workspace/sample-app/`: one responsive page from the desktop and mobile variants. Do not copy `.vibeboard/` into the app.
5. Edit any frame's `.vibeboard/pages/page-1/artboards/<id>.html` and save. Within ~200ms the panel shows **Handoff out of date**.
6. Re-export. Badge clears. The previous handoff directory stays on disk.

Then `cd fixtures/dev-workspace/sample-app && pnpm install --ignore-workspace && pnpm dev` to view the implemented page. (`--ignore-workspace` is required because this repo has a root `pnpm-workspace.yaml`; without it, `pnpm install` no-ops and `vite` is missing.) 0.1 trial, observed 2026-09-12: Vite 8.3.0 served `index.html` at `http://localhost:5173/` (`Implement the exported artboard here.`).

## Verification history

- **0.1 trial:** 2026-09-12 (live F5 pass, steps 2–6 green; 6 handoffs on disk, `stale:false`, Vite 200 with latest implement).
- **0.2 canvas trial:** 2026-10-18 (6f dogfood: four frames exported clean, responsive sample-app built from the handoff).
- **0.3 verification:** 2026-11-18 (8i, agent-run: a headless Agent loop over real stdio MCP processes covering comments, sent, fresh process, resolve, stale, target missing, unchecked and a byte-equal export, plus a `.vsix` smoke; no manual Cursor run, earlier per-feature F5 passes cited or waived).
- **Smoke test:** 2026-11-20, Cursor 3.29.9 (agent-driven run on the packaged `.vsix`).

## Release history

- **0.1.0:** installable `.vsix` with an artboard panel, seven MCP tools, export handoff + stale badge, and documented limits.
- **0.3:** Svelte chrome, frame drag and resize, and comments for the Agent (Comment mode, pins, Comments panel, Copy for Agent). 11 MCP tools.
- **0.4:** Edit mode with Undo / Redo. 11 MCP tools, unchanged.
- **0.5.0:** pages (Pages menu, `list_pages`, `create_page`, `open_page`). 14 MCP tools.
- **0.5.0 quality pass (11a–11h):** one panel refresh path, host code on small ports with real-disk tests, a smaller comments module, zod parsing at every trust boundary, and a gated architecture diagram.

See also [CHANGELOG.md](./CHANGELOG.md).
