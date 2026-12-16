---
description: Svelte 5 webview chrome - container vs view, runes with one job each, --cd-* design tokens and shared ui/ primitives, a11y, and the chrome invariants
globs: **/*.svelte,**/*.svelte.ts,src/webview/**
paths:
  - "**/*.svelte"
  - "**/*.svelte.ts"
  - src/webview/**
alwaysApply: false
---

# Svelte chrome

Chrome (Svelte 5 + Vite, no Kit) renders what the host posts; no MCP, workspace fs or `vscode`. Artboard HTML stays in the sandboxed iframe, never `{@html}` in chrome.

## Svelte MCP: required for every Svelte change

1. **Before writing:** `list-sections`, then `get-documentation` for every matching section; write from the docs, not Svelte 4 memory.
2. **After every edit** to a `.svelte` / `.svelte.ts` file: `svelte-autofixer` on the full file until clean.
3. Claude Code: a Svelte change that spans several files may go to the `svelte-file-editor` agent; a few edits stay in your own loop. Steps 1 and 2 apply either way.
4. Never `playground-link` repo files.
5. No MCP (Codex, CI): `npx -y @sveltejs/mcp --help`; never skip the autofixer. If `svelte-check` fails, follow the `vibeboard-build` skill (never weaken lint).

## Container vs view

- **One container** owns the host bridge (`src/webview/hostBridge.svelte.ts`): `acquireVsCodeApi()` once, the `message` listener, validation (unknown or malformed: ignored). Components never `postMessage` or listen for `message`. The sidebar view is a second bundle (`vite.sidebar.config.ts` → `dist/sidebar/`, entry `src/webview/sidebar/main.ts`) with its own one bridge, `sidebar/sidebarBridge.svelte.ts`, held by its container `Sidebar.svelte`.
- **Rules are a third layer.** Logic that decides (transitions, message tables, gesture and geometry math) lives in a pure `*.ts` module with a colocated test; the container holds `$state`, calls the rule, applies the result, does the I/O. Only browser tests catch a rule left in a `.svelte` file. A container past ~300 lines or 2+ jobs extracts its rules first.
- **Views** are props in, callbacks out; only tiny visual state (open, hover, focus).
- No wrapper that only forwards props. A chunky branch (toolbar, banner) is a sibling component; a one-line `{#if}` stays inline.
- Folders: `src/webview/` plus one level, then flat. `src/webview/ui/` is the one shared kit of domain-free primitives used by 2+ surfaces; one-use and comment-specific views stay flat. No barrel. A primitive is added in the change that first uses it.

## Runes: one job each

- `$state` for owned state, `$derived` for anything computed; an `$effect` that copies state is a `$derived`.
- Each `$effect` does one job (subscribe, `vscodeApi.setState`, measure) and returns its cleanup.
- `$props()` with a typed destructure; callbacks are props (`onSelect`), not `createEventDispatcher`. Shared reactive logic: a `*.svelte.ts` module, no store library.

## Styling and a11y

- **Tokens.** `src/webview/ui/theme.css` (numbered sections) is the only reader of `--vscode-*`; it declares the `--cd-*` tokens on `body`, where VS Code puts its theme classes. Components read `--cd-*` only. No hardcoded colour, no CSS framework. Spacing uses `--cd-space-*`; repeated sizes a size token; a tint a named token, never a component `color-mix`. `--cd-accent` is the generic accent. Inside Stage's scaled layer, divide by `--cd-stage-zoom`.
- **No cascade layers:** Cursor's unlayered `_defaultStyles` would beat them; `theme.css`, imported first in `main.ts`, wins by order. Nothing else is global.
- **Component styles:** one scoped `<style>` per `.svelte` file, layout only (grid, gap, position); a look lives in its primitive. Outside `ui/`: no `:focus-visible`, `:disabled`, `[aria-disabled`, `outline: none`, `all: unset` or `:global(`, and no meaning colour on text (`--cd-warning`, `--cd-error`, ...; use `Message` / `Badge`), except the named exemption tables atop `theme.test.ts` (selector plus allowed properties).
- **Reuse primitives** (design system below); a new look is a new prop, never copied markup. With `pending` the caller says it in words ("Adding…"); a `Button`'s `aria-label` says any count its `count` badge shows. Icons never use `{@html}` or a `data:` mask.
- **CSP:** no `style="..."` attribute in any `.svelte` file; dynamic values use `style:` directives (CSSOM).
- **Guard:** `src/webview/ui/theme.test.ts` fails on a break of the token, colour-literal, control-state, `:global(`, meaning-colour or `style=` rules above, and when the sidebar footer URLs drift from `package.json`. Fix the code, not the guard.
- Native elements first (`<button>`, `<input>`). Keyboard order, ARIA roles and live regions survive every extraction.

## Reuse before writing (chrome)

Rule 05's contract: grep before writing a helper, extend the owner, never add a twin. Disk constants and `isPageId` come from `src/disk/layout.ts`; style apply and text rules from `src/disk/editValues.ts`. Page-switch behavior: system-map "Page-scoped panel (10b)".

Invariants:

- `hostBridge.svelte.ts` owns all host I/O; `pageBoundPost(pageId)` is the only place a request gets its `pageId`.
- `canvasState.svelte.ts`: `commitStageView` is the one view write path, `sendToFrame` the one chrome-to-frame send.
- `shortcuts.ts` `SHORTCUTS` is the one key table (built on `frame/forwardKeys.ts`); tooltips, `aria-keyshortcuts` and the `?` sheet derive from it, and `shortcutApplies` has no twin. Never compare `event.key` for a `SHORTCUTS` row elsewhere; `forwardOnly` matchers stay in the frame. `PageKeys` (`pageKeys.svelte.ts`) is the page's one key dispatcher; a palette mode command sets, never toggles.
- Host ↔ chrome message types are inferred from the schemas in `hostMessages.ts` / `hostMessageGuard.ts`; disk and host derive from them, never re-type.
- The frame runtime never value-imports `frameMessageSchema.ts` and writes the design DOM only via `cd:edit-apply`, typing in place (`inlineEdit.ts`) and a paste's `cd:paste-text` into the field focused at the key (`frameClipboard.ts`, 15d). `isEditableOrigin` (`commentPicking.ts`) is the one typing-in-a-field test; `acceptsText` (`frameClipboard.ts`) is the one can-take-a-paste test.

**Design system** (`src/webview/ui/`, one primitive per job): `theme.css` (tokens, the one `:focus-visible` ring, `.visually-hidden`); `Icon.svelte` + `icons.ts` every icon (`bug` and `notes` are the sidebar footer's, `window` its Open in new window button's); `Button.svelte` every text button (`tone="agent"` on `ghost` only; the `count` badge); `IconButton.svelte` every icon-only button; `PanelHeader.svelte` every side-panel header (title, context, actions, close); `Card.svelte` every sidebar card (section, heading, card look); `ResizeHandle.svelte` every resize handle (a focusable separator; owns pointer capture and every drag end); `Badge.svelte` + `badge.ts` (`BadgeProps`, for pure modules) every status pill; `Message.svelte` every notice and inline error; `Link.svelte` every link (an `https` anchor, no `target`; its own `:focus-visible`, since the host's `a:focus` outranks the global ring); `Field.svelte` every inspector field (recorded exception to "2+ surfaces": its control-state and meaning-colour styles may live only in `ui/`); `keyRepeat.ts` the one held-key guard `ignoreKeyRepeat`; `Toast.svelte` every toast (an always-present status region; never focuses itself); `Dot.svelte` every unseen-work dot; `EmptyState.svelte` (optional `actions` snippet after `example`), `Avatar.svelte`, `Widget.svelte`.

Inline scripts (`?iife`, `scripts/iifeStringPlugin.ts`): rule 05 (`handoffCanvasHtml.ts`).
