# Real components in artboards: adversarial review

2026-12-06. Research and review only; nothing here is decided. Question from Bombic: "Why don't we
literally use the project's components in the artboard instead of rebuilding them in HTML?"

Labels: **[repo]** read in this repo, **[src]** stated by a cited source, **[unverified]** my
reasoning or memory, not tested. Nothing in this report was run in Cursor.

## Short answer

Yes, but only one way holds across stacks: **the project's own dev server renders the artboard**
(approach B), wired per project by the agent, shown as a second frame kind next to today's HTML
artboards. Every approach where Vibeboard or the agent has to *bundle* the project's components
into our sandboxed single HTML file (A, C, F) is a trap: it rebuilds Storybook, and the output
still collides with our own CSP, size limit and edit model. The honest bridge between the two
worlds is a **snapshot** (E): freeze a live frame into a normal HTML artboard.

What you give up in a live frame: Edit mode's write-back (it becomes a request to the agent), the
"no network, opaque origin" sandbox promise for that frame, and disk-checked comment flags.

## What the repo fixes in place today

These are the constraints every approach has to get past. All [repo].

- Frame = blob iframe, `sandbox="allow-scripts"` (`src/webview/Frame.svelte:110`), chrome CSP
  `frame-src blob:` only (`src/panel/artboardChromeHtml.ts:38`).
- The runtime gets into a frame by **string stamping**: `stampArtboardHtml`
  (`src/webview/stampArtboardHtml.ts`) parses the disk HTML in the chrome, nonces every
  parse-time `<script>` and `<style>`, strips `meta http-equiv`, prepends `FRAME_CSP`
  (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'`) and the runtime
  source as an inline script, then loads the result as a blob. There is no other injection path. A
  cross-origin `http://localhost` page cannot be stamped: the chrome never sees its HTML.
- The blob inherits the chrome's nonce CSP, so a `<style>` or `<script>` element **created at run
  time without the nonce is refused**. Only parse-time elements get the nonce.
- `default-src 'none'` with no `img-src` / `font-src`: images, fonts and `data:` URIs are all
  blocked (`skills/vibeboard/SKILL.md`, "Nothing from outside the document").
- Opaque origin: `localStorage`, `sessionStorage`, cookies throw.
- Edit mode writes **inline style or text into the disk HTML at a character offset**, found through
  `data-cd-src` numbers computed from the disk HTML's start tags (`src/disk/sourceTags.ts`,
  `src/disk/artboardEdit.ts`). An element that is not in the disk HTML cannot be edited.
- Comments store selector + text; the MCP process checks `stale` / `targetMissing` by parsing the
  disk HTML with parse5 (no browser).
- 1,500,000 characters per artboard; `update_artboard` sends the whole document as a tool
  argument, so the agent pays for every byte in tokens. File-path writes are only proposed for 0.6
  (`blueprint/build-plan.md:37`).
- Height is never stored; the frame grows to its content and `vh` units are banned. Real apps use
  `min-h-screen` / `100dvh` everywhere.

## Approaches

Effort is for one developer, to a state you would not be embarrassed to publish.

### A. Compile in the extension: TRAP

Artboard = TSX/Svelte/Vue source; Vibeboard runs the project's toolchain into one HTML file.

- There is no "bundle this one file with the project's config" API outside Vite. Next (webpack /
  Turbopack, RSC), Angular CLI, Rspack, Nuxt and SvelteKit (their Vite config assumes the kit's own
  entry and virtual modules such as `$app/*`, `#imports`) each need their own adapter. That is
  Storybook's framework-package list, which a funded team maintains
  ([Storybook frameworks](https://storybook.js.org/docs/get-started/frameworks/sveltekit)).
- It runs the project's config (arbitrary code) from the extension. It must spawn the project's own
  Vite from its `node_modules`, per package in a monorepo, and survive every major version.
- The output then hits our frame, see F: run-time style injection (Emotion, styled-components,
  MUI, Chakra v2) is refused by the nonce CSP
  ([MUI CSP guide](https://mui.com/guides/content-security-policy/),
  [Emotion discussion](https://github.com/emotion-js/emotion/discussions/2822)); images and fonts
  are blocked even as `data:`; storage throws (next-themes, zustand persist, MUI color scheme);
  code splitting has to be inlined.
- Edit mode and comment flags break: the disk file would be source, the frame shows a bundle whose
  DOM exists only after scripts run.
- Effort: months, then permanent per-framework upkeep. Worst cost-to-benefit of the seven.

### B. Live frames on the user's dev server: RECOMMENDED CORE, with eyes open

Artboard = a scratch route or entry inside the app; frame = `<iframe src="http://localhost:port/…">`.

Why it wins: the project's own toolchain already solves aliases, Tailwind, Sass, CSS-in-JS, RSC,
auto-imports, fonts, images and monorepo linking. It is the only approach where RSC, `next/image`,
`$app/*` and Nuxt auto-imports work without shims. Cursor Design Mode, Onlook, Stagewise and
Builder Fusion all render through the running app (table below).

Failure modes:

1. **Platform, unverified in Cursor.** See Platform facts. Needs a one-day F5 spike before any spec.
2. **The scratch file must live inside the app's module graph**, not in `.vibeboard/`:
   - Next App Router: a folder starting with `_` is a private folder and is not routable, so
     `app/__vibeboard/` never serves [unverified, from the Next docs' private-folder rule]. Use a
     plain name.
   - Tailwind v4 automatic source detection skips git-ignored files, so a git-ignored scratch
     folder gets **no utility classes** until an `@source` line is added to tracked CSS
     [unverified, from the Tailwind v4 docs]. Tailwind v3 needs the folder in `content`.
   - Apps without file routing (Vite SPA with a hand-written router, Angular `app.routes.ts`)
     need either a tracked-file edit or a second HTML entry (Vite serves any extra `.html` in the
     root, which can stay git-ignored).
   - Monorepo: which app, which port, which package's providers. Only the agent can answer.
3. **App shell leaks in.** The root layout brings nav, auth guards and middleware redirects (frame
   shows the login page), data fetching with no backend, i18n and theme providers. The fix is
   project-specific (route group with its own layout, `+page@.svelte` reset, mock providers) and
   the agent has to work it out per project. This is the main source of "blank or wrong frame".
4. **Runtime injection.** Our runtime cannot be stamped into a cross-origin page. Options: (a) the
   scratch entry imports a runtime file Vibeboard writes into the scratch folder (framework-neutral,
   one import line the agent adds; keep the file inside the app package because Next refuses
   imports outside the project without `experimental.externalDir` [unverified]); (b) a dev-server
   plugin per bundler (upkeep); (c) Vibeboard runs a small reverse proxy that injects one script
   tag into HTML responses, which is what Stagewise's CLI moved to: "the toolbar hosts your app",
   framework-independent ([Stagewise docs](https://stagewise.io/docs/upgrade-to-new-cli)). A proxy
   must also pass the HMR websocket and streamed HTML. Start with (a).
5. **Edit mode write-back is gone.** A style on a rendered `<button>` may come from a Tailwind
   class, a variant prop, a theme token or `node_modules`. Mapping a DOM node back to the right
   source edit needs per-framework build instrumentation. Onlook does exactly this and its
   open-source editor is scoped to Next.js + Tailwind
   ([Onlook README](https://github.com/onlook-dev/onlook)). Cursor Design Mode does not try: it
   sends element identity, computed styles and a screenshot to the agent, and the agent edits the
   code ([Cursor blog](https://cursor.com/blog/design-mode)). For Vibeboard that is also the only
   option that fits "brain = the agent": in a live frame the inspector produces a change request.
6. **Comments.** Picking, pins and anchors work once the runtime is in the page. `stale` and
   `targetMissing` cannot be checked from disk; they return `null` (the skill already has that
   path). After each HMR the DOM may differ, so selectors go stale more often.
7. **Security model changes for that frame.** A live frame needs `allow-same-origin` (see Platform
   facts), has network access, and runs with the dev app's origin, cookies and storage. It is the
   user's own app, so this is the same trust as opening it in a browser, but the README and skill
   promise "sandboxed, no network" today and both CSPs change (chrome `frame-src`). The frame
   still cannot reach the webview's VS Code API: it is cross-origin to the chrome.
8. **Height and `vh`.** Real apps use viewport units. Live frames need a stored viewport height
   (`canvas.json` has none) instead of grow-to-content.
9. **Weight.** Each frame is a full app instance with its own HMR socket; Next compiles each route
   on demand. Ten live frames are heavy. Off-screen frames need to be unloaded or shown as a still.
10. **Dev-server lifecycle.** Not running, wrong port, crashed, restarted on another port. Keep it
    dumb: the user or the agent starts it; the URL is recorded on disk; a dead URL shows a tile.
11. **Remote.** Works on desktop only at first. Remote SSH/WSL/containers and Codespaces-web need
    `asExternalUri` and are a known sore spot even for first parties (Platform facts).

Effort: 2 to 4 weeks for view + interact + comments on desktop, after the spike. Upkeep is mostly
skill recipes per stack, not adapters.

### C. Vibeboard-owned harness server: TRAP

This is building Storybook/Ladle. Ladle is React-only; Histoire targets Vue and Svelte with weaker
React support; Storybook's SvelteKit support still lists `$app/navigation` mocks as experimental
and private env modules as unsupported, and its RSC support is behind `experimentalRSC` and tied
to the Next framework package
([SvelteKit](https://storybook.js.org/docs/get-started/frameworks/sveltekit),
[Next](https://storybook.js.org/docs/get-started/nextjs),
[RSC post](https://storybook.js.org/blog/storybook-react-server-components/),
[comparison](https://www.pkgpulse.com/guides/storybook-8-vs-ladle-vs-histoire-2026)). The app's
providers and global CSS are not picked up automatically, so every project still needs a
hand-written preview setup. It also adds Vite and framework plugins as dependencies of the
extension, against the "fewer dependencies" rule. Effort: months, permanent.

### D. Reuse Storybook when present: FREE SIDE EFFECT OF B, not a feature

A story is already a URL: `iframe.html?id=<story-id>&viewMode=story`
([Storybook embed docs](https://storybook.js.org/docs/sharing/embed); URL format from memory, not re-read: [unverified]). If a live frame is "any
localhost URL", Storybook works with no Storybook code in Vibeboard, and the runtime import goes
in `.storybook/preview`. Storybook's own MCP addon already gives agents story links and component
docs, but needs the Storybook dev server running and a components manifest for the docs tools
([Storybook MCP](https://storybook.js.org/docs/ai/mcp/overview)). Do not build "artboards are
stories": most projects have no Storybook, and stories are tracked files with their own
conventions.

### E. Render, then snapshot to HTML: RECOMMENDED BRIDGE

Capture a live frame's DOM and CSS into an ordinary HTML artboard. Precedents: Chromatic's
archive is "a self-contained, re-renderable HTML snapshot"
([Chromatic](https://www.chromatic.com/docs/faq/what-is-archive)); Figma's code to canvas
injects a capture script into the running page and produces "flat layers, without a connection to
your libraries" ([Figma](https://developers.figma.com/docs/figma-mcp-server/code-to-canvas/)).

- No headless browser needed: the injected runtime runs inside the live page, can read its own DOM
  and same-origin `document.styleSheets`, and can post the serialized document to the chrome
  [unverified design, not prototyped].
- Keep the real CSS rules (not computed styles) so media queries survive and the frame still
  resizes responsively. Emotion's `insertRule` rules are readable through CSSOM [unverified].
- Loses: behaviour and JS state, `<canvas>`, closed shadow roots, and under today's CSP every
  image and web font. Allowing `img-src data:; font-src data:` in `FRAME_CSP` would fix that with
  no network access, but it is a CSP change and inflates files toward the 1.5 M limit.
- A legacy global stylesheet can blow the size limit on its own; needs used-rule pruning.
- A snapshot is exact when taken and wrong after the next component change. It needs a "frozen
  from <route> at <commit>" stamp and a stale badge, or it becomes the lookalike problem again.
- Edit mode and comments work unchanged (it is plain HTML on disk). Edits on a snapshot are design
  intent, not code: handoff has to say so.
- Component names for IMPLEMENT.md are best effort: Svelte and Vue expose source metadata in dev;
  React 19 removed `_debugSource`, which broke older click-to-source tools
  ([ComponentLocator](https://addons.mozilla.org/en-US/firefox/addon/componentlocator/),
  [code-inspector](https://github.com/zh-lx/code-inspector)).

Effort: 1 to 2 weeks on top of B.

### F. Agent builds, Vibeboard displays: TRAP as "bundle", fine as "snapshot"

Sounds lazy, is not:

- A JS bundle as an artboard breaks Edit mode and comment flags (the disk HTML is an empty root and
  a script), fails the nonce CSP for run-time styles, loses images and fonts, throws on storage.
- React + a component library inlined is hundreds of KB per artboard, repeated per frame, and
  `update_artboard` carries it through the model. Unusable without file-path writes.
- Next, Nuxt and SvelteKit have no single-file build. The agent would have to invent a second Vite
  config with shims for a project that does not use plain Vite: approach C, improvised by an LLM,
  differently in each project. `vite-plugin-singlefile` itself only inlines JS and CSS
  ([repo](https://github.com/richardtallent/vite-plugin-singlefile); from memory, not re-read: [unverified]).
- What survives: the agent renders through the real app and Vibeboard stores static HTML + CSS.
  That is E.

### G. Component catalog snippets: USEFUL BY-PRODUCT of E, weak alone

A catalog is a set of snapshots of single components. As a hand-maintained extraction it drifts and
has no behaviour, as the brief says. As output of E (one scratch route that renders every variant,
frozen into `.vibeboard/components/` with a source hash) it gives HTML artboards the real markup
and real CSS on any stack, and gives the 0.6 write gate something concrete to compare a lookalike
against. Magic Patterns does a manual version of this: a Chrome extension that imports components
from a rendered Storybook page
([docs](https://www.magicpatterns.com/docs/documentation/get-started/chrome-extension)).

### H (added). Do nothing in the canvas, lean on handoff

Keep artboards as sketches and make IMPLEMENT.md map to real components (the 0.6 plan). Cheapest.
It is also where Pencil sits: the agent "can recreate existing component structure, layout and
styling on the canvas" from source, in its own `.pen` format, not by running the components
([Thoughtworks Radar](https://www.thoughtworks.com/radar/tools/pencil)). Legitimate fallback if
the spike fails.

## What breaks, by feature

| Feature | HTML artboard (today) | Live frame (B) | Snapshot (E) |
| --- | --- | --- | --- |
| Uses real components | no, imitation | yes | yes at capture time |
| Sandbox, no network | yes | no: app origin + network | yes |
| Comments, pins | yes | yes with runtime; flags `null` | yes |
| Edit mode write-back | yes, inline style | no; becomes agent request | yes, but detached from source |
| Disk SoT | `.vibeboard/` | scratch folder in the app + URL in `.vibeboard/` | `.vibeboard/` |
| Handoff | IMPLEMENT.md | move the scratch file into the app | IMPLEMENT.md + component names (best effort) |
| Works with no dev server | yes | no | yes |
| Any agent | yes | any agent with a shell and file edits | same as B |
| Remote / Codespaces web | yes | not at first | yes once captured |

## Discovery

| Tool | How it gets real components | Limits | Source |
| --- | --- | --- | --- |
| Cursor Design Mode (June 2026) | Cursor's own browser on the running app; click, draw or voice; sends xpath, component, computed styles, fiber props + screenshot to the agent; app hot reloads | Agent makes every edit; needs the app running; "fiber tree" suggests React-first. Earlier 2.2 visual editor had a style sidebar | [blog](https://cursor.com/blog/design-mode), [2.2 editor](https://cursor.com/blog/browser-visual-editor) |
| Onlook | Runs the project's dev command locally; each canvas frame is an embedded webview of that dev server; `data-oid` build instrumentation maps DOM to source; preload script + postMessage | Open-source editor scoped to Next.js + Tailwind; desktop app Mac only; works in a git worktree, never the user's checkout | [architecture](https://docs.onlook.com/developers/architecture), [README](https://github.com/onlook-dev/onlook), [LogRocket](https://blog.logrocket.com/onlook-react-visual-editor) |
| Stagewise | First an npm toolbar per framework inside the app; now a CLI that sits in front of the dev server port and hosts the app | Moved off per-framework packages to the proxy model for framework independence | [quickstart](https://stagewise.io/docs/quickstart), [new CLI](https://stagewise.io/docs/upgrade-to-new-cli) |
| Builder.io Fusion | Connects a repo or local project; edits real code; PRs | A user reports only Builder-created pages were visually editable (older version). Preview mechanics not documented in what I found | [intro](https://builder.io/blog/introducing-fusion), [PH thread](https://www.producthunt.com/p/builder-io/fusion-362) |
| Storybook + MCP addon | Framework packages + per-project preview config; agent gets story links, docs, tests | Dev server must run; SvelteKit and RSC support partial or experimental | [MCP](https://storybook.js.org/docs/ai/mcp/overview), [SvelteKit](https://storybook.js.org/docs/get-started/frameworks/sveltekit) |
| Ladle / Histoire / React Cosmos | Own Vite harness | Ladle React only; Histoire Vue/Svelte first; Cosmos claims Next RSC (third-party listing, unverified) | [comparison](https://www.pkgpulse.com/guides/storybook-8-vs-ladle-vs-histoire-2026), [Cosmos](https://dev.co/testing/open-source/react-cosmos) |
| Figma Make kits | Design system published as an npm package, built in Figma's Vite sandbox | Must be Vite-compatible and published; workspace deps must be removed; private packages need paid plans. The app's own components are out of reach | [help](https://help.figma.com/hc/articles/43602872461079) |
| Figma code to canvas | Capture script in the running page turns DOM into Figma layers | Flat layers, no library link; remote MCP server, some clients only | [docs](https://developers.figma.com/docs/figma-mcp-server/code-to-canvas/) |
| Figma Code Connect | Hand-written mapping from Figma components to code components, served to agents over MCP | Mapping only, nothing renders; Organization / Enterprise | [npm](https://www.npmjs.com/package/@figma/code-connect) |
| v0 | shadcn registry + your `tailwind.config` and `globals.css` | Trained on default shadcn; customised primitives give "unexpected generations"; registry previews reported unsupported | [docs](https://v0.app/docs/design-systems), [thread](https://community.vercel.com/t/v0-api-preview-not-supported-error-for-shadcn-ui-registry-blocks/33735) |
| Magic Patterns | Import from Figma, npm package, or a Chrome extension that lifts rendered components from Storybook | Imports are copies; approval step per import | [design systems](https://www.magicpatterns.com/blog/introducing-design-systems) |
| Subframe | Its own component set, synced one way into the codebase by CLI | React + Tailwind + TS only; sync is one-way; logic lives in code | [syncing](https://docs.subframe.com/concepts/syncing-components) |
| Plasmic | You register code components with an app host the Studio loads | Per-component registration; recurring "component not showing" reports | [docs](https://docs.plasmic.app/learn/registering-code-components) |
| Tempo | React visual editor, JSX output | React only, Vite + Tailwind leaning (review sites, unverified) | [review](https://makerstack.co/reviews/tempo-labs-review/) |
| Pencil | Canvas in the IDE, `.pen` JSON in the repo, MCP read/write; agent recreates components from source | Own format, not the real components | [Radar](https://www.thoughtworks.com/radar/tools/pencil) |
| Doop | Canvas tab in VS Code; frames render HTML in sandboxed iframes; MCP for agents | Same model as Vibeboard today | [Marketplace](https://marketplace.visualstudio.com/items?itemName=Doop.doop) |
| Chromatic | DOM archive rendered back through Storybook for snapshots | Snapshot may differ from live (JS blocked during capture) | [archive](https://www.chromatic.com/docs/faq/what-is-archive), [snapshots](https://www.chromatic.com/docs/snapshots/) |
| VS Code Simple Browser | Webview with `frame-src *` and an iframe `sandbox="allow-scripts allow-forms allow-same-origin allow-downloads"` on localhost | Now defers to VS Code's Integrated Browser where available | [source](https://github.com/microsoft/vscode/tree/main/extensions/simple-browser) |

Not found: Overlay Studio (no search hit under that name), Polymet, Lovable specifics. VS Code
1.142 shipped preview "AI canvases" and Cursor has its own Canvas with a localhost preview server
([VS Magazine](https://visualstudiomagazine.com/articles/2026/10/15/vs-code-1.142-brings-ai-canvases-tighter-agent-controls-and-a-new-model-picker.aspx),
[Cursor forum](https://forum.cursor.com/t/cursor-canvas-is-fully-broken-in-wsl-and-devcontainers/168522));
I did not research either in depth.

Pattern: nobody who shows real components bundles them into a sandbox. They either run the app
(Cursor, Onlook, Stagewise, Fusion, Storybook), require a published package in their own build
(Figma Make, Magic Patterns npm), or copy the rendered result (Figma capture, Magic Patterns
extension, Chromatic). Source write-back from visual edits exists only where the stack is pinned
(Onlook: Next + Tailwind; Subframe: its own components).

## Platform facts

1. **A webview can iframe localhost on desktop.** Simple Browser ships in VS Code doing exactly
   that: CSP `frame-src *`, iframe with `allow-scripts allow-forms allow-same-origin
   allow-downloads`, webview options `enableScripts`, `enableForms`, `retainContextWhenHidden`
   ([source](https://github.com/microsoft/vscode/tree/main/extensions/simple-browser), read via
   CDN mirror on 2026-12-06). Vibeboard would add `http://localhost:* http://127.0.0.1:*` to the
   chrome `frame-src`. **In Cursor: unverified.** Memory notes the CDP rig is broken since Cursor
   3.32, so this needs a manual F5 check.
2. **`allow-same-origin` is required for a live frame** [unverified, reasoned]: without it the
   page has an opaque origin, so storage throws and module requests arrive with `Origin: null`.
   Vite tightened its default CORS and websocket origin checks after CVE-2025-24010
   ([advisory](https://www.miggo.io/vulnerability-database/cve/CVE-2025-24010)). The frame stays
   cross-origin to the chrome either way.
3. **Chrome Local Network Access.** Since Chrome 142, requests to loopback from some contexts need
   permission, and iframes need `allow="local-network-access"`
   ([Microsoft Q&A](https://learn.microsoft.com/en-sg/answers/questions/5646980/local-network-access-iframe-restrictions-causing-d),
   [WorkAdventure](https://workadventu.re/tech/chrome-142-local-scripts-fix/)). Whether a
   `vscode-webview://` parent in current Electron is affected: **unverified**. Spike item.
4. **Remote.** In a remote window `localhost` in a webview resolves to the user's machine, not the
   remote. `vscode.env.asExternalUri` forwards it and works in Codespaces-web; `portMapping` works
   in desktop clients but "not in the browser"; iframe content must use relative paths
   ([VS Code remote extensions guide](https://code.visualstudio.com/api/advanced-topics/remote-extensions)).
   `asExternalUri` rewrites http but a code-server report says websockets were not forwarded
   ([issue](https://github.com/coder/code-server/issues/6504)), which would kill HMR. Cursor's
   own Canvas is reported broken in WSL and devcontainers on its localhost server
   ([forum](https://forum.cursor.com/t/cursor-canvas-is-fully-broken-in-wsl-and-devcontainers/168522)).
5. **Runtime in a cross-origin page.** The chrome cannot inject; the page must load the runtime
   itself (scratch entry import, dev-server plugin, or proxy; see B4). `postMessage` both ways
   works cross-origin; `routeMessage` in `hostBridge.svelte.ts` must accept the recorded live
   origin for that iframe, and `postToFrame` should target that origin instead of `'*'`.
6. **Pan and wheel.** Without the runtime a cross-origin iframe swallows wheel and pointer events
   over the frame. A live frame with no runtime handshake needs a visible "not connected" state.

## Recommendation

Two frame kinds, one canvas. HTML artboards stay the default and the product's base; live frames
are an opt-in kind for "show me this with our real components"; freeze converts live to HTML.

Staged path:

0. **Spike (1 day, manual F5, no spec).** In Cursor and VS Code: chrome `frame-src` to
   `http://localhost:5173`, iframe with `allow-same-origin`, a Vite app with HMR, a Next dev app,
   a postMessage round trip from an imported script. Note Local Network Access prompts. If this
   fails in Cursor, stop and go to H.
1. **0.6 as planned** (tokens, write gate, IMPLEMENT.md mapping). Only addition: leave room for a
   frame `kind` in `canvas.json` so stage 2 is not a migration.
2. **Live frames v1: view, interact, comment.** Desktop only.
   - Agent: finds the app package and dev command, creates a git-ignored scratch folder inside it,
     writes the scratch route per the skill's stack recipe, adds the one-line runtime import,
     handles providers and auth for that route, tells the user to start the dev server (or starts
     it), registers the frame with its URL through a new MCP tool.
   - Extension: stores `{ kind: 'live', url, height }`, widens `frame-src` to loopback, writes the
     runtime file into the scratch folder, validates the frame's origin, shows a tile when the URL
     is dead or the runtime never says `cd:ready`. No dev-server management, no bundler plugin, no
     proxy.
   - Stacks, in recipe order: Vite + React (shadcn/Tailwind, extra HTML entry), Next App Router,
     SvelteKit, Nuxt, any Storybook URL. Angular and router-in-code apps later: they need a
     tracked-file edit.
3. **Freeze (E).** "Freeze to artboard" on a live frame writes a normal HTML artboard with a
   source stamp. Decide the `data:` image/font CSP question here. The component catalog (G) is
   the same feature pointed at one all-variants scratch route.
4. **Inspector on live frames = change request.** Same shape as Copy for Agent: element identity,
   current computed values, wanted values. No source write-back, ever, unless a single stack is
   chosen on purpose.

Stays HTML: greenfield work with no codebase, wireframes and early exploration, many-state flow
boards, anything shared or exported, remote and Codespaces-web users, projects whose dev server is
painful to run.

Honest ceiling:

- "Any stack, zero setup" is not reachable. The agent wires a harness per project, and the first
  frame in a new project will sometimes be a login page or a blank screen.
- Direct manipulation of real components (drag a slider, source updates) is out of reach for a
  solo developer across stacks. Onlook has it for one stack.
- Live-app editing is the ground Cursor (Design Mode), Onlook and Stagewise already stand on.
  Vibeboard's edge is many states side by side, comments, disk SoT, any agent. Live frames should
  serve that, not replace it.

Top risks:

1. Platform: loopback iframes in Cursor's webview, Local Network Access, HMR websockets and
   remote windows are unverified. Everything in stages 2 to 4 depends on the spike.
2. Split product: two frame kinds double the matrix for comments, Edit mode, handoff, browser
   tests and the skill. For one developer that is the real cost, more than the first build.
3. Agent-dependent wiring: providers, auth, data and Tailwind source globs differ per project, so
   quality depends on skill recipes and the agent's judgment. Plus the trust shift: a live frame
   is no longer "sandboxed, no network", and the README, skill and both CSP notes must say so.

## Open questions for Bombic

1. Is losing Edit-mode write-back in live frames acceptable if the inspector produces an agent
   request instead?
2. Is a frame with network access and the dev app's origin acceptable next to the sandboxed ones,
   with a visible "live" mark?
3. May the agent create a git-ignored scratch folder inside the user's app (not under
   `.vibeboard/`), and occasionally touch one tracked file (Tailwind `@source`, a router entry)?
4. Who starts the dev server: user only, or may the agent start it?
5. `FRAME_CSP`: allow `img-src data:` and `font-src data:` so snapshots keep images and fonts?
6. Desktop-only for live frames at first: fine?
7. If the spike fails in Cursor but passes in VS Code: ship VS Code only, or fall back to H?
8. Overlay Studio: I could not find it. Link, if it should be compared.

---

## Proposal I (owner + Claude, 2026-12-06): renderer modes, HTML plus React-only

Status: idea under review, nothing decided. Written after reading Overlay Studio's docs.

### Overlay Studio, what it shows

Overlay Studio (https://www.overlay.studio/, docs https://docs.overlay.studio/) is a VS Code / Cursor / Windsurf extension with an MCP server. It does approach A, but pins the stack to **React only** ("Design with your React components"). Facts read from its site and docs:

- A registry `.overlay/components.jsonc` lists workspace component paths (`src/components/Button.tsx`, `Card.tsx:CardHeader`) with optional prop definitions. A "Scan Shadcn components" button registers stock shadcn exports only; modified shadcn and custom components need the `register-component` MCP prompt (the agent reads source and writes the entry).
- The canvas document is JSX ("every element is a real React component"). Imports from `node_modules` are expanded into native frames and text; only workspace files can be registered by name.
- Props the component would get from data are replaced with sample content, which sidesteps most provider and data wiring.
- Reads CSS tokens and fonts; understands Tailwind v3 and v4 class names (changelog v0.12). Per-component build isolation (v0.10: one failing component no longer breaks the rest). Components tab still marked beta.
- Handoff: `/overlay/handoff-selection` has the agent implement the selection in the codebase. No documented direct canvas-to-source write-back. Agent MCP tools edit the canvas document (`upsert_component`, `update_node_style`).
- Not read: `config.jsonc` (token setup), quickstart, FAQ answers. Vue, Svelte, Angular not mentioned.

Takeaway: A is a trap as "any stack", but it ships when the stack is pinned. Breadth is traded for real components.

### The idea

Keep today's HTML / CSS / JS artboards. Add a second **renderer**, React-only, that renders the project's real registered components inside the same sandboxed frame. Make the renderer the plug-in seam so everything else is shared, and so live frames (B) can later be a third renderer through the same seam.

### Where the seam goes

Shared, unchanged: canvas and layout (`canvas.json`), pages, comments and their storage, the workspace lock and disk ops, MCP plumbing, the watcher, undo / redo history, the chrome (Svelte), and the frame runtime (`frame/runtime.ts`: hover, pick, anchors, height reports), because it only sees rendered DOM, which looks the same in both modes.

Per renderer (the plug-in interface, roughly):

| Concern | HTML renderer (today) | React renderer |
| --- | --- | --- |
| Artboard file | `artboards/<id>.html` | `artboards/<id>.tsx` |
| Build | none (stamp + runtime) | bundle the `.tsx` + registered components into one inline nonce'd script + CSS, then stamp + runtime as today |
| Source map (`data-cd-src`, `sourceTags.ts`) | HTML offsets | JSX node locations (build-time transform) |
| Edit-mode write-back (`artboardEdit.ts`, `inlineStyle.ts`) | style attribute in HTML | rewrite the JSX node (`style` prop or `className`): hardest piece, likely not 1:1 |
| Comment target check (`commentTarget.ts`, `selectorMatch.ts`) | parse5 over disk HTML | over the built DOM, or the JSX tree |
| Handoff (`handoff.ts`, IMPLEMENT.md) | map HTML to components | artboard already imports real components: near copy |
| Agent contract | SKILL.md HTML rules | SKILL.md React section, registry, validation of `.tsx` |

Mode selection: **per artboard by file extension**, not a global toggle. Both kinds can share one canvas (explore in HTML, then do the real one in React). A project setting only says which kind the agent writes by default.

First step, no behavior change: cut the renderer seam with HTML as the only implementation, prove the shape with the existing tests, then add React.

### Known issues (to attack)

1. **Bundler dependency.** esbuild ships per-OS native binaries, so platform-specific `.vsix` builds; `esbuild-wasm` is slower and large; using the project's own esbuild / Vite from `node_modules` avoids shipping one but varies per project. All strain the "fewer dependencies" rule.
2. **Tailwind.** Must run on each build (the project's Tailwind, its config, v3 vs v4) to produce CSS for the classes used; Tailwind v4 content detection skips git-ignored paths (`.vibeboard/` may be ignored).
3. **CSS-in-JS** (MUI, Emotion, styled-components) injects `<style>` at runtime, which `FRAME_CSP` (nonce'd inline style only) blocks: React frames would need a looser style CSP, or these libraries are out of scope.
4. **Providers.** Theme, router, i18n, query clients: need a registered wrapper (Storybook-decorator style) or Overlay's sample-props approach. Next-specific imports (`next/image`, `next/link`, RSC, server actions) need shims or are out of scope.
5. **Trust.** The build executes project code (configs, plugins, components) in the extension host: must sit behind the existing workspace-trust gate; the frame stays sandboxed.
6. **Build latency and failure.** Agent writes trigger rebuilds; one broken component must not blank the frame (Overlay isolates per component). Build errors must reach the agent through an Agent-visible error.
7. **Edit write-back** to JSX needs an AST rewrite that preserves formatting (a new parser dependency) or is limited to literal `style` objects and `className` strings.
8. **Competition.** This is Overlay Studio's home turf; Vibeboard's edge (any stack, any agent, many states side by side, comments, disk SoT) only partly carries over.

---

## Review of Proposal I

2026-12-06. Adversarial review and research only. Nothing was run: no build, no test, no spike.
Same labels as above: **[repo]** read in this repo, **[src]** stated by a cited source,
**[unverified]** my reasoning or memory, not tested.

### Verdict

**Do not cut the renderer seam first. Do run a one-day kill test, because Proposal I is better than
approach A looked, for a reason the proposal does not state.** The proposal frames React as a
second *renderer*. In this code it is a **compiler in front of the existing HTML pipeline**:
`.tsx` in, one self-contained HTML document out, and from there stamp, blob frame, runtime,
picking, pins and the size cap run unchanged. Seen that way:

- About 90% of the code is shared by line count, as claimed. The 10% that forks is exactly the part
  that makes Vibeboard more than a viewer: Edit write-back, disk-checked comment flags, export.
- The build pipeline (bundler, Tailwind, aliases, shims, errors) is the real cost: 5 to 8 weeks to
  a publishable state for one developer, then permanent upkeep. Overlay Studio's changelog shows
  that tail (below).
- Against B (live frames) it trades "any stack" for things that fit Vibeboard better: the sandbox
  stays, no dev server, works in remote windows, many frames stay cheap, and failures are build
  errors an agent can read and fix instead of a login page in an iframe.
- JSX write-back for arbitrary agent-written TSX is a trap. Nobody ships it without owning the
  document dialect (Overlay) or pinning the stack and instrumenting the project's build (Onlook).
- "Live frames as a third renderer through the same seam" is wrong: B plugs in at the iframe, not
  at the document. Do not design the interface around it.

### 1. Is the seam real in this code?

**Shared for real [repo].** `canvas.json` and layout, pages, the lock, comment storage, the watcher
shell, MCP queue and roots, the whole chrome, and the frame runtime. The runtime claim holds:
`frame/runtime.ts`, `commentPicking.ts` and `pinAnchors.ts` read only rendered DOM, `selector.ts`
already filters framework-generated ids and class names (`isGeneratedName`), and `pinAnchors.ts`
re-resolves on a `MutationObserver`, so React re-renders are covered.

**Size of the fork [repo, counted].** Non-test source is about 26,000 lines. The modules that
assume "the disk file is HTML" (`artboardEdit`, `inlineStyle`, `sourceTags`, `commentTarget`,
`selectorMatch`, `commentViews`, `artboardEditFs`, `exportFs`, `handoffCanvasHtml`,
`canvasSnapshot`, `stampArtboardHtml`) are about 2,400 lines, 9%. Path helpers that hard-code the
`.html` file (`artboardHtmlPathSegments`, `requireHtmlFile`, `requireExactHtmlFileName`,
`requireArtboardHtml`, `endsWith('.html')`) have 40 call sites outside tests.

**Where the proposal's table is wrong or incomplete:**

1. **One field, three jobs.** `html` on a frame (`CanvasViewFrame`, `postedFrameSchema` in
   `hostMessageGuard.ts`, `read_artboard`, `HistoryEntry`) is at once what the iframe renders, what
   `hashHtml` hashes (conflict base, generation, handoff staleness, undo history) and what Edit
   mode splices. A `.tsx` artboard splits these into source, built document and tag map. Every
   consumer has to pick one. That is the actual seam, and it is not on the proposal's list.
2. **Staleness is no longer a function of the artboard file.** `handoff_status`, `generation` and
   `conflict` all key on the file hash. A change to `src/components/Button.tsx` changes the pixels
   and none of them. The watcher covers only `.vibeboard/**` (`watchArtboardDisk.ts:119`), so a
   React frame also needs a watch on its build inputs across the workspace: a new watcher surface
   outside `.vibeboard/`.
3. **Comment target check: "over the built DOM, or the JSX tree" is neither.** Flags are computed
   in the MCP process with parse5 over the disk file (`commentViews.ts`, `comments.ts:128`). There
   is no built DOM without running React in a browser, and the JSX tree is not the DOM (components
   expand). Honest result: `stale` / `targetMissing` are `null` for every element comment on a
   React frame. The path exists (`HINT_UNCHECKED`), so this costs almost no code, but it is the
   same loss the earlier review charged to B.
4. **Two processes must build.** The MCP server runs as `process.execPath dist/mcp.js`
   (`registerVibeboardMcp.ts:36`) and, for CLI agents, from a copy in `~/.vibeboard/server/`
   (`stableServer.ts`). If only the extension host builds, `set_artboard` returns success for a
   file that does not compile and the agent never hears about it. If the MCP process builds, the
   bundler must ship in both places, and the host still has to rebuild when a component changes.
   Disk SoT says the channel between them is a build artifact on disk
   (`pages/<id>/build/<artboard>.html` plus an error file), written by one shared builder entry
   that both processes spawn.
5. **Agent contract.** `set_artboard({ html })`, `update_artboard({ html })` and
   `read_artboard → html` are wire names (rule 04). A React artboard needs a new argument or new
   tools, a new Agent-visible error code for build failures, and skill text. `agentSkill.test.ts`
   forces all of that into one change, and it also pins the skill's Essentials block under about
   2 KB, so React rules cannot go there. A stale server (the skill already warns about them) lists
   only `.html`, cannot see `.tsx` artboards, and can create `hero.html` next to `hero.tsx`.
6. **Export.** `exportArtboard` writes each frame's disk HTML as `index.html` and embeds `srcdoc`
   copies in `canvas.html` (`exportFs.ts:253`, `handoffCanvasHtml.ts:175`). For React the useful
   export is the source; the built document is 200+ KB of inlined React per frame.
7. **Viewport.** Height is never stored and `vh` is banned. Real components use `min-h-screen`,
   `h-dvh`, and `fixed inset-0` overlays (Dialog, Sheet). A React frame needs a stored viewport
   height, same as B8. `canvas.json` is not "unchanged".
8. **Tests.** `selectorMatch.oracle.test.ts`, `commentTarget.roundtrip.test.ts`, the edit property
   tests and every browser fixture (`fixtures/*.html`, `harness.ts`) are HTML. A React frame needs
   a fixture project with `react` installed and a build step inside `pnpm test:browser`.

**Per artboard by file extension: sound, with one owner.** The extension is a good discriminator
because disk is the source of truth and it needs no `canvas.json` migration. It leaks into the 40
call sites above, `pageOps.ts:134` (which files belong to a page), the handoff text and both
message schemas. That is mechanical if one resolver owns it (`artboardFile(page, id)` returns kind
and path) and `set_artboard` refuses an id that exists under the other extension. About 2 to 3
days. It does not leak into the chrome if the host posts a finished HTML document either way.

**B is not a third renderer.** A live frame has no document to stamp, no blob, no build, a
different sandbox value and a runtime loaded by the page. Its seam is in `Frame.svelte` (`src`
versus blob) and `hostBridge`. Proposal I's interface (file, build, source map, write-back) fits B
in zero of its rows. Two seams, not one with three plug-ins.

**"Refactor the seam first, HTML only": premature (YAGNI).** With one implementation the interface
is a guess, and the proposal's own table marks three of seven rows as "likely not 1:1". Rule 03:
no abstraction nobody asked for. The cheap order is the reverse: build the React path beside the
HTML path behind an `if kind`, then extract what turned out to be shared. The only prep worth
doing early is nothing.

**The lint rule does not block it.** `no-restricted-imports` bans the import paths `react`,
`react-dom`, `next`, `@sveltejs/kit` in every linted file of this repo (`vite.config.ts:47`,
`:89`). A React frame's React comes from the user's `node_modules` and is bundled into the
sandboxed frame; the extension never imports it. The mount shim is a string handed to the bundler,
which lint does not see. Costs: that shim is unlinted, untyped code (keep it to about 15 lines); a
React fixture under `fixtures/` is linted and seen by knip, so it needs its own ignore or its own
install; rule 00's "no React imports" needs one sentence saying it is about the extension's own
code. The owner also cannot dogfood this on Vibeboard itself: the chrome is Svelte.

### 2. What Overlay Studio actually ships (correction to the Proposal I notes)

Read from the docs and changelog on 2026-12-06:

- The canvas document is **Overlay's own restricted JSX dialect**, not arbitrary TSX. An MCP tool
  returns "the full ruleset for producing valid canvas JSX — allowed elements, supported
  Tailwind" ([MCP docs](https://docs.overlay.studio/mcp)). v0.12 says Overlay "understands both
  Tailwind v3 and v4 class names" and applies them "instead of being silently dropped"
  ([changelog](https://www.overlay.studio/changelog)): that reads like Overlay's own class
  interpreter for canvas nodes, not the project's Tailwind build [unverified inference].
- A registered component is an **opaque instance**: "a non-editable React node (aside from its
  props)" (changelog v0.8). Everything not registered, including anything from `node_modules`, is
  expanded into native frames and text
  ([importing components](https://docs.overlay.studio/importing-components)).
- Visual edits patch canvas nodes (`update_node_style`), never component source. Code changes go
  through an agent handoff prompt.
- The component build is a long tail: v0.10 (October 2026) fixed plain `.js` files, assets from
  the project root, Tailwind v4 spacing utilities, per-component build isolation and unreadable
  "bundler output", and added a beta notice to the Components tab. Global CSS and fonts are listed
  by hand in `.overlay/config.jsonc` ([config](https://docs.overlay.studio/config_jsonc)).
- Which bundler it uses, and where it runs, is not documented [unverified].

So Overlay sidesteps the two hardest parts of Proposal I: it does not render arbitrary agent
TSX (it owns the dialect) and it does not write back to JSX source (it owns the document). A
Vibeboard React artboard as "a real `.tsx` file" is a different product: closer to Ladle or a
Storybook story on a canvas, with comments. That is a defensible position, and it is also harder
than what Overlay does.

### 3. React renderer feasibility

**Bundler.**

| Option | Shipping cost | Speed | Works in | Verdict |
| --- | --- | --- | --- | --- |
| esbuild native | One `.vsix` per target: `win32-x64`, `win32-arm64`, `linux-x64`, `linux-arm64`, `linux-armhf`, `alpine-x64`, `alpine-arm64`, `darwin-x64`, `darwin-arm64` ([VS Code docs](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)); Open VSX takes per-target packages ([ovsx](https://github.com/eclipse-openvsx/openvsx/blob/master/cli/README.md)). `extensionKind: workspace` means remote hosts count. `pnpm vsix` becomes a CI matrix | Best | Any React project | Too much release machinery for one developer |
| `esbuild-wasm` | One universal `.vsix`. `esbuild.wasm` is 13.3 MB unpacked ([npm](https://registry.npmjs.org/esbuild-wasm)); today's `.vsix` is 410 KB [repo]. Zero transitive deps | "Can sometimes be 10x slower", single-threaded, node recompiles the wasm on every process start ([esbuild docs](https://esbuild.github.io/getting-started/)) | Any React project | **Recommended**, in one long-lived child process |
| The project's own esbuild | Nothing | Native | Vite 7 and older only. Vite 8 "uses Rolldown and Oxc based tools instead of esbuild"; esbuild is now an optional dependency ([migration guide](https://vite.dev/guide/migration)). Next never had it | Fine for the spike, not for a product |
| The project's own Vite (`build()` in a child) | Nothing | Native | Vite projects only; Next projects have no Vite. Vite 5 to 8 API drift. Runs the project's config | What Storybook's Vite builder and Ladle do. Gives aliases, Tailwind, CSS modules, Sass and assets for free, and excludes the Next half of the shadcn world |
| Rolldown, Oxc, SWC, Bun | Native per platform, or a runtime the user may not have | Native | n/a | Same packaging problem as esbuild native, no gain |
| TypeScript `transpileModule` plus a hand-written linker | Nothing (the project's `typescript`) | Slow | TS projects | No tree shaking, so `lucide-react` and Radix barrels blow the 1.5 M cap. Writing a bundler is not lazy |
| Bundling inside the frame | See below | n/a | n/a | Trap |

**Where it runs.** Not on the extension host thread (rule 07) and not inline in the MCP queue. One
builder entry, spawned as a child by whichever process needs it, one process kept alive per
workspace so the wasm compiles once and `rebuild()` reuses parsed `node_modules`. Output and
errors go to disk.

**What esbuild gives for free [from memory of the esbuild docs, unverified here]:** `tsconfig.json`
`paths` / `baseUrl` / `jsx`, CSS bundling, CSS modules, the `dataurl` loader, tree shaking,
`</script>` escaping in output. A `stdin` entry with `resolveDir` set to the app's root makes the
artboard resolve `react`, `@/components/...` and workspace packages as if it lived in the app, so
the file can stay in `.vibeboard/`. Monorepos need one setting: which package is the app.

**What it does not give:**

- **Tailwind.** esbuild runs no PostCSS. The build has to call the project's Tailwind from the
  project's `node_modules`: PostCSS plus `tailwindcss` for v3 (runs `tailwind.config.js`), and for
  v4 the compiler packages behind `@tailwindcss/vite` / `@tailwindcss/postcss`, which are internal
  APIs and include a native scanner [unverified]. Feeding the scanner the bundle's own input list
  avoids the "`.vibeboard/` is git-ignored" problem. The in-browser build `@tailwindcss/browser`
  would remove this work, but it is "for development purposes only"
  ([docs](https://tailwindcss.com/docs/installation/play-cdn)), throws on plugins, config files
  and any `@import` other than Tailwind's own
  ([source](https://github.com/tailwindlabs/tailwindcss/blob/main/packages/@tailwindcss-browser/src/index.ts)),
  and injects a run-time `<style>`. A fallback at best.
- **Sass / Less / PostCSS plugins, SVGR, `import.meta.env`, `process.env.NEXT_PUBLIC_*`.** Each is
  a plugin or a `define`. Out of scope for v1, and a named build error.
- **Next.** `next/link`, `next/image`, `next/navigation`, `next/font/*` need alias shims; Ladle
  documents exactly this by hand, including a mock `AppRouterContext`
  ([Ladle + Next](https://ladle.dev/docs/nextjs/)). Async server components, server actions and
  `server-only` cannot run in a client-only frame. React Cosmos gets RSC only by running its
  renderer as a route inside the user's Next dev server
  ([Cosmos + Next](https://reactcosmos.org/docs/getting-started/next)), which is approach B.
- **Providers and global CSS.** One agent-written wrapper file plus a list of global stylesheets,
  as in Ladle (`.ladle/components.tsx`), Cosmos (`cosmos.decorator.tsx`, `globalImports`) and
  Overlay (`config.jsonc`). Components that fetch get no network: artboards pass sample data as
  props. That is a skill rule, not code.

**Under the two CSPs [repo for the policies, unverified in a browser for the effects]:**

- The inline bundle and its CSS get the nonce in `stampArtboardHtml` like any artboard script.
  No `blob:` or `data:` scripts, so one file, no split chunks.
- **Run-time `<style>` is refused** by the inherited chrome policy (`style-src 'nonce-…'`). This
  is not only Emotion and MUI: the open shadcn issue lists Toast, Sonner, Tabs, Dialog, Sheet and
  Command ([shadcn #4461](https://github.com/shadcn-ui/ui/issues/4461)); Sonner declined to fix
  it ([sonner #449](https://github.com/emilkowalski/sonner/issues/449)); Radix needs a `nonce`
  prop per component ([radix #2728](https://github.com/radix-ui/primitives/pull/2728)). There is
  a generic fix that loosens nothing: a few lines in the mount shim that set `nonce` on every
  `<style>` the page creates. Artboard script can already read the nonce (the comment on
  `FRAME_CSP` says so), and `FRAME_CSP` is the wall that matters [unverified, not prototyped].
  This removes "Known issue 3" as a blocker.
- **Images and fonts are blocked, `data:` included** (`default-src 'none'`). Real components in a
  fallback font with broken avatars defeat the feature. `img-src data: blob:; font-src data:` in
  `FRAME_CSP` is a precondition, not an option (same as open question 5 above). Inlined fonts
  then push on the 1.5 M cap.
- **Storage throws** (opaque origin): `next-themes`, zustand `persist`, MUI color scheme. Needs an
  in-memory shim defined before the bundle runs [unverified].
- `eval` / `new Function` and WebAssembly stay blocked. Rare in UI components.

**Size and weight.** Each frame inlines its own React. A production `react-dom` is roughly 200 KB
minified, the development build over 1 MB [unverified, from memory], so builds must be production
mode, which turns React's errors into numeric codes. Ten React frames mean 2 to 4 MB of HTML in
every snapshot post; `layout.ts` already notes that nothing caps the total.

**Latency, errors, isolation.** One bundle per artboard isolates frames from each other for free.
Build errors must come back from `set_artboard` / `update_artboard` as an Agent-visible error
with esbuild's file, line and message: this is the best property of the whole approach. Run-time
errors exist only in the frame; an error boundary in the shim can show the existing "Couldn't
render this frame" tile, but the agent only learns of them if a capped, sanitized message is
written to disk (frame messages are untrusted, rule 02.7). Cold and warm build times under wasm
are the main unknown the spike measures.

**Trust.** Narrower than "Known issue 5" says. esbuild with Vibeboard's own options only reads
project files; component code executes in the sandboxed frame, not in the extension. What does
execute in Node is Tailwind v3 config, PostCSS config and v4 `@plugin` modules. Child process,
trusted workspace only (already required).

**Bundling inside the frame: trap.** Both policies must pass and neither has `'wasm-unsafe-eval'`,
so WebAssembly compilation is blocked
([CSP3, "Integration with WebAssembly"](https://www.w3.org/TR/CSP3/)), and neither has
`'unsafe-eval'`, so a pure-JS transformer cannot run its output. The frame has no file access, so
the host would still resolve and read the whole module graph and post it in. Sandpack's model
runs the bundler in an iframe on a CodeSandbox-hosted origin, with web workers and dependencies
from their CDN; private packages need a registry proxy and the newer bundler has no aliasing
([hosting](https://sandpack.codesandbox.io/docs/guides/hosting-the-bundler),
[bundler limits](https://sandpack.codesandbox.io/docs/advanced-usage/bundlers)). That is network
access and no project-local resolution: the opposite of this frame. It saves a 13 MB file at the
price of loosening both CSPs.

### 4. Edit-mode write-back to JSX

**What the others do.**

- **Onlook** injects an attribute at build time through a Babel or SWC plugin in the project's own
  toolchain, then parses with `@babel/parser`, mutates the AST, prints with `@babel/generator`
  (`retainLines`) and merges Tailwind classes with `tailwind-merge`. Its code strips a stray
  semicolon the printer adds, which shows the reformatting risk
  ([source](https://github.com/onlook-dev/onlook/blob/6691180073ef635cbeec6757941f341ef0e10dab/app/electron/main/code/babel.ts),
  [HN write-up](https://news.ycombinator.com/item?id=41390449)). Scoped to Next + Tailwind.
- **Overlay** owns the document and treats components as opaque (section 2).
- **Cursor Design Mode** sends the element to the agent (earlier section).
- **Click-to-source tools**: React 19 removed `_debugSource`
  ([react #32574](https://github.com/facebook/react/issues/32574)); the route that still works is
  a compile-time attribute (`data-inspector-line`, `data-insp-path`)
  ([react-dev-inspector](https://react-dev-inspector.zthxxx.me/docs/compiler-plugin),
  [xray](https://github.com/ivanstnsk/xray)).

**Options for Vibeboard.**

| Option | Dependencies | Formatting | Verdict |
| --- | --- | --- | --- |
| recast, or Babel parse + traverse + generate | 3 to 5 packages | Reprints touched nodes; noise in diffs | No |
| ts-morph | Wraps the TypeScript compiler | Good | Far too heavy |
| oxc-parser | Native or wasm binary | n/a (offsets only) | A second binary. No |
| Parser for offsets only, then string splices | One pure-JS parser (`@babel/parser`), or the project's own `typescript` with no shipped dependency [unverified: breaks if the project is on a TypeScript without the classic JS API] | Byte-exact outside the splice | **The only one that fits**: it is the technique `artboardEdit.ts` already uses with parse5 offsets |
| No write-back; the inspector produces an agent request | None | n/a | **v1** |

**The tag map carries over.** Before bundling, splice `data-cd-src="N"` into every lowercase JSX
opening tag of the artboard file only. `editTarget.ts` then works unchanged in the frame, and an
element rendered many times from one tag (`.map`) reports `sharedNumber`, which Edit mode already
refuses [repo].

**What can honestly be edited:** a host element written literally in the artboard file, rendered
once, whose `style` prop is absent or an object literal of literals, and text that is a single
JSX text child. Not editable: anything inside a registered component (the source is the
component, and an edit there changes every instance), `<Button>` itself (a `style` prop reaches
the DOM only if the component spreads props), expressions, conditionals. Do not translate pixel
values into Tailwind classes: write `style={{ … }}`, let it win by specificity, and let the agent
normalize at handoff. In a typical agent-written artboard built from real components, most of
what the user clicks will be inside a component, so most clicks will refuse. That is why v1
should be the agent request, and why the write-back row in the proposal ("likely not 1:1") is the
polite version.

### 5. Strategy: Proposal I against B + E

| | I: React build in the sandbox | B + E: live frame, then freeze |
| --- | --- | --- |
| Stacks | React (Vite or Next with shims), Tailwind, CSS modules | Anything with a dev server |
| Fidelity | Components and tokens: high. App shell, RSC, data, `next/font`: no | Whatever the app renders, including the login page |
| Needs a running dev server | No | Yes |
| Sandbox, no network | Kept | Lost for that frame |
| Remote, Codespaces | Works | Not at first |
| Platform risk | None new: same frame, same CSPs, testable in `pnpm test:browser` | Loopback iframe in Cursor's webview, Local Network Access, HMR sockets: unverified, needs a manual F5 spike |
| Typical failure | Build error with file and line, returned to the agent | Blank or wrong page; environmental |
| Many frames | N static bundles | N app instances with HMR |
| Edit write-back | Agent request in v1; literal-only splices later | Agent request, forever |
| Comment flags | `null` | `null` |
| First build, one developer | 5 to 8 weeks | 2 to 4 weeks, plus 1 to 2 for freeze |
| Upkeep | Tailwind internals, React and Next majors, shim list, per-library reports | Skill recipes per stack |
| New dependencies | `esbuild-wasm` (13 MB), later one parser | None |
| Pitch | "Your real React components, sandboxed, no server" | "Any stack, any agent" |

Reading it:

- **I fits Vibeboard's edge better than B does.** Many states side by side, disk SoT, sandbox,
  any agent, no setup beyond one config: all survive. B puts Vibeboard on the ground Cursor Design
  Mode, Onlook and Stagewise hold.
- **I costs more and never ends.** It is approach C (own harness) made tolerable by pinning one
  framework and by not owning a dev server. The earlier "months, permanent" for A assumed every
  stack; pinned to React it is weeks, still permanent.
- **React-only is the right first pin**, if any: it is where agent-written UI and shadcn live
  [unverified], and the fork between Vite and Next is handled by four shims. But it is Overlay's
  home turf, and Overlay has releases of fixes in exactly this pipeline behind it (v0.8 in August
  to v0.12 in November 2026). Do not compete on
  drag-and-drop over components. Compete on "the artboard is a real `.tsx` file, written by any
  agent, reviewed with comments, handed off by moving a file", which Overlay's dialect cannot say.
- **The pin is narrower in code than in the pitch.** What is React-specific is a 15-line mount
  shim, the Next aliases and the JSX tag splice. Svelte and Vue components compile with their own
  compilers from the project's `node_modules` through a small esbuild plugin [unverified]. Do not
  build that; do not name things `react*` either.
- **Freeze (E) gets cheaper under I.** A sandboxed React frame can serialize its own DOM and its
  own `<style>` elements with no cross-origin capture. "Freeze to HTML artboard" then gives back
  full Edit mode and checked comment flags on a copy, with a "frozen from" stamp.
- **Ordering.** The I spike can be run by an agent in the existing browser harness. The B spike
  needs the owner at F5 (the CDP rig is broken since Cursor 3.32). Run I's spike first. Ship at
  most one "real components" kind before 1.0; B stays parked as the any-stack answer.
- **Token cost, a point for I the proposal misses.** A React artboard is 30 to 80 lines of JSX
  instead of a full HTML document with its CSS, so `update_artboard` gets much cheaper per write.

### 6. Staged plan

**Stage 0: kill test, described only. No extension change, no spec, half a day to a day.**

1. Pick two real projects: Next App Router + shadcn + Tailwind v4, and Vite + React + Tailwind
   (v3 if one is at hand).
2. Hand-write one `artboard.tsx` per project that imports eight real things: Button, Card, an open
   Dialog, Select, Tabs, Sonner, one custom component that uses `next/link` and `next/image`, one
   with `lucide-react` icons and a local font.
3. One throwaway script outside the repo: `esbuild-wasm` (to measure the slow case), `stdin`
   entry with `resolveDir` at the app root, production `define`, four Next alias stubs, `dataurl`
   loaders, the project's Tailwind run over the bundle's inputs, output one HTML file: `<style>`,
   `<div id="root">`, one inline `<script>` with the nonce patch and storage shim at the top.
4. Drop that file into `.vibeboard/pages/<page>/artboards/` as a normal `.html` artboard and look
   at it in today's panel. The existing frame, both CSPs, the runtime and picking apply as they
   are.
5. Record: characters per artboard; cold and warm build time; every CSP violation in the frame
   console; which of the eight render correctly; whether comment picking and pins work on the
   React DOM; what `min-h-screen` and the Dialog overlay do to the frame height.

**Kill if any of:** a typical page exceeds the 1.5 M cap in production mode; warm rebuild over
about 1 s or cold over about 3 s; more than two of the eight need a per-library hack beyond the
nonce patch, the storage shim and the Next aliases; Tailwind v4 cannot be driven from the
project's own packages without its bundler plugin; the frame height loops. If killed, the
previous recommendation (B spike, then B + E, or H) stands unchanged.

**If it passes:**

1. **I-1, built artboards, view / interact / comment (2 to 3 weeks).** Kind by extension behind
   one resolver; builder child with `esbuild-wasm`; build output and error on disk; new MCP
   argument and one new error code; skill section; `FRAME_CSP` gains `img-src data: blob:` and
   `font-src data:`; mount shim (nonce, storage, error boundary); flags `null`; Edit mode off for
   these frames with an agent-request button; export writes the source. One React fixture, one
   browser spec.
2. **I-2 (1 to 2 weeks).** Rebuild on changed build inputs; provider and global-CSS file; Next
   aliases; app-root setting for monorepos; stored viewport height.
3. **I-3, freeze to HTML (about 1 week).**
4. **I-4, optional (about 2 weeks).** Literal-only write-back by offset splices.
5. **Then** extract the shared interface from the diff, if two code paths still look alike.

**Honest ceiling.** Presentational React components with Tailwind or CSS modules, including
shadcn and Radix, in Vite or Next projects, given sample props. Not: server components, server
actions, data fetching, real routing, `next/font` fidelity, Sass in v1, direct manipulation of
component internals, checked comment flags, or any other framework. "Starts from your codebase"
becomes true for React users and stays an imitation for everyone else. One more 13 MB dependency
and a pipeline that needs attention at every Tailwind, React and Next major.

### Open questions for Bombic

1. Is a 13 MB `esbuild-wasm` (the `.vsix` goes from 0.4 MB to several MB) acceptable under "fewer
   dependencies"? The alternatives are nine platform builds or Vite-projects-only.
2. `FRAME_CSP`: allow `img-src data: blob:` and `font-src data:`? Proposal I and Freeze both need
   it.
3. Is Edit mode on a React frame as an agent request (no write-back) acceptable for v1?
4. Where does a React artboard's source live: in `.vibeboard/` (git-ignored, no editor types, no
   project lint) or in a scratch folder inside the app (typed and linted, but splits disk SoT)?
5. Next.js in the first version (four shims to maintain) or Vite projects first?
6. May the build run the project's Tailwind and PostCSS config in a child process of the
   extension, in a trusted workspace?
7. You cannot dogfood this on Vibeboard (Svelte). Which React project is the reference?
8. Positioning against Overlay Studio: "a real `.tsx` file any agent writes" rather than a
   component canvas. Agreed, or is drag-and-drop over components the actual wish?

## Stage 0 kill test results (2026-12-06)

Run by an agent in a scratch folder and a throwaway worktree, nothing in the product changed.
Build script, artboards, spec, CSP diff and screenshots stay in
`/private/tmp/claude-501/s/259625791218/scratchpad/killtest/` (`build/build.mjs`,
`build/killtest.spec.ts`, `build/worktree-csp.diff`, `artboards/`, `out/`, `shots/`).

### Setup

- Node 26.12.1, macOS arm64, Playwright 1.65.1 Chromium, `esbuild` and `esbuild-wasm` 0.28.2
  (`esbuild.wasm` 13,978,850 bytes).
- **Next app:** `create-next-app` → Next 16.5.0, React 19.3.1, Tailwind 4.3.3 through
  `@tailwindcss/turbopack` (the scaffold no longer uses `@tailwindcss/postcss`). `shadcn` 4.24.1
  `init` picks style `base-nova`: components are built on **Base UI** (`@base-ui/react` 1.9.0),
  not Radix, and `cn` comes from an npm package `cn`. Sonner 2.0.8, lucide-react 1.88.0,
  next-themes 0.4.6.
- **Vite app:** `create-vite` → Vite 8.4.0, React 19.3.1, **Tailwind 3.4.19** with `shadcn@2.3.0`
  (the last v3 CLI), style `new-york`: Radix (`react-dialog` 1.3.2, `react-select` 2.4.2,
  `react-tabs` 1.2.2), `tailwindcss-animate`. So the two apps cover both primitive libraries.
- **Artboard** (one `.tsx` per app, kept outside the app): Button, Card, an open modal Dialog
  (`defaultOpen`), Select (closed, value "Pro"), Tabs, Sonner with a toast fired on mount, a custom
  `ProfileLink` (`next/link` + `next/image` + a static PNG import; plain `<a>`/`<img>` in Vite), a
  custom `StatRow` with three lucide icons, and a local font (`@font-face` with a `url()` to a
  28 KB woff2 in a CSS file the artboard imports). Root wrapper `min-h-screen p-8`.
- **Build** (`build.mjs`, about 150 lines): `stdin` mount entry (`createRoot(...).render(<Artboard/>)`)
  with `resolveDir` and `absWorkingDir` at the app root; a plugin loads the artboard file from a
  virtual namespace with `resolveDir` at the app root; `tsconfig` from the app (the `@/*` paths
  work as is); `jsx: automatic`, `minify`, `format: iife`, `define process.env.NODE_ENV="production"`;
  `dataurl` loaders for images and fonts; three alias stubs (`next/link`, `next/image`,
  `next/navigation`) plus one CommonJS `Proxy` stub for every `next/font/*` loader. CSS imports are
  collected by the plugin (loaded as empty), compiled by the app's own Tailwind over the bundle's
  inputs, then bundled by a second small esbuild call so `url()` becomes a data URL. Output: one
  HTML file, `<style>` + `<div id="root">` + one inline `<script>` whose esbuild `banner` holds the
  nonce patch (wraps `createElement`, `appendChild`, `insertBefore` to set the frame script's
  `nonce` on every `<style>`) and the in-memory storage shim. No `</script` or `<!--` in the output.
- **Tailwind v4 without its bundler plugin:** from the app's `node_modules`,
  `compile(css, { base })` from `@tailwindcss/node`, `new Scanner({ sources: [] }).scanFiles([{ content, extension }])`
  from `@tailwindcss/oxide` over the esbuild metafile's app inputs plus the artboard, then
  `compiler.build(candidates)` and `optimize(..., { minify: true })`. Trap: `scanFiles([{ file }])`
  with empty `sources` silently returns no candidates (first run shipped zero utilities); passing
  `content` works. Both packages are internal, undocumented APIs; here they were hoisted (npm),
  under pnpm they must be resolved through the plugin package. **Tailwind v3:** the app's
  `postcss` + `tailwindcss` with `loadConfig('tailwind.config.js')` and `content` replaced by the
  input list.
- **Panel:** a detached worktree of `HEAD`, `vp build -c vite.webview.config.ts`, and a throwaway
  `tests/browser/killtest.spec.ts` that posts the HTML through the harness (`openHarness({ chromeCsp: true })`,
  `canvasUpdated`), so the frame gets the real blob iframe, sandbox, `stampArtboardHtml`,
  `FRAME_CSP`, the chrome policy and the runtime. A test-only probe script first in `<head>`
  recorded `securitypolicyviolation` and errors. Three CSP variants: today's; `FRAME_CSP` with
  `img-src data: blob:; font-src data:`; both policies loosened (harness `CHROME_CSP` too). Worktree
  removed afterwards.

### Results

| Measure | Next + Tailwind 4 + Base UI | Vite + Tailwind 3 + Radix |
| --- | --- | --- |
| Characters per artboard | 565,005 (JS 486 K, CSS 79 K) | 486,090 (JS ~428 K, CSS 58 K) |
| Largest parts | react-dom 210 K, @base-ui/react 122 K, sonner 35 K, app 34 K (PNG data URL ~17 K), `cn` 27 K | similar |
| Modules in the graph | 2,488, of which **2,195 lucide-react** | 2,293 |
| Cold build, wasm (3 runs, process start to file) | 1.62 to 1.67 s | 1.85 to 2.13 s |
| Warm rebuild, wasm (15 runs, `ctx.rebuild` + Tailwind) | 0.52 to 0.59 s | 0.69 to 0.81 s |
| Cold build, native | 0.19 to 0.25 s | 0.30 to 0.46 s |
| Warm rebuild, native | 0.09 to 0.10 s | 0.14 to 0.15 s |
| Tailwind + CSS share of a warm rebuild | 8 to 24 ms | 20 to 39 ms |
| First height report after the post | about 0.4 s | about 0.4 s |

lucide-react alone (one icon, wasm): 2,207 modules, cold 1.19 s, warm 0.36 to 0.41 s; the same
artboard without it: 12 modules, cold 0.36 s, warm 0.03 to 0.07 s. The barrel is most of the wasm
warm time.

**CSP violations** (frame probe plus page console):

| Variant | Next | Vite |
| --- | --- | --- |
| Today's policies, with nonce patch | 2 × `font-src data:`, 2 × `img-src data:` | same |
| `FRAME_CSP` loosened only | 1 × `font-src`, 1 × `img-src` (the inherited chrome policy) | same |
| Both loosened, with nonce patch | **0** | **0** |
| Both loosened, **no** nonce patch, no storage shim | 2 × `style-src-elem` | 3 × `style-src-elem` |

Plus, every run: `Permissions policy violation: focus-without-user-activation` (the dialog's
autofocus in a sandboxed frame; harmless, nothing breaks). No run-time errors.

**The eight, with both policies loosened and the nonce patch:**

| Item | Next | Vite | Hack needed |
| --- | --- | --- | --- |
| Button | ✓ | ✓ | none |
| Card | ✓ | ✓ | none |
| Dialog, open | ✓ fixed, centered in the frame, overlay blurs the page | ✓ | none |
| Select | ✓ shows "Pro" | ✓ | none |
| Tabs | ✓ | ✓ | none |
| Sonner toast | ✓ | ✓ | the generic nonce patch only; without it the toast renders unstyled in the page flow |
| `next/link` + `next/image` / `<a>` + `<img>` | ✓ (image needs `img-src data:` in both policies) | ✓ | the Next stubs |
| lucide icons | ✓ | ✓ | none (a per-icon import rewrite would be a speed fix, not a correctness one) |
| Local font | ✓ loaded (needs `font-src data:` in both policies) | ✓ | none |

Under today's policies the image shows its alt text and the font falls back; everything else
renders. The storage shim was never exercised: next-themes guards `localStorage` itself, and the
no-shim runs logged no error.

**Picking and pins on the React DOM** (Comment mode, real chrome): the hover outline shows; a
click on the dialog's Delete button picks `button` with selector `.text-destructive` (Next) /
`.text-destructive-foreground` (Vite), which matches exactly one element; a pin posted for that
selector is visible; pick `flags` are `null` (no source numbers in React DOM, as planned). A click
anywhere outside an open modal picks the overlay (`.isolate` / `body > div:nth-of-type(2)`), not
the page under it: Radix sets `body { pointer-events: none }`, Base UI `body { overflow: hidden }`.

**Height:** the artboard's natural height is 567 px (same build without `min-h-screen`). With
`min-h-screen` the frame stays at **800 px**, the provisional height: `100vh` is the iframe's
current height, so the page can never report less than the height it started at. No loop. With
`min-h-screen` inside a 16 px padded wrapper (the classic feedback shape) the runtime reported
816, then 832, and the existing growth guard (`stageGeometry.ts`, two equal growth steps) froze
the frame at 816. The open dialog, its overlay and the toast are `position: fixed` and do not
change the height; they place themselves against the frame's whole height (dialog centered on
it, toast at its bottom), so on a tall frame they sit far apart from the content they belong to.

### Kill criteria

| Criterion | Measured | Result |
| --- | --- | --- |
| A typical page over the 1.5 M cap in production | 565,005 and 486,090 characters (38 % and 32 % of the cap) | PASS |
| Warm rebuild over about 1 s | wasm 0.52 to 0.81 s (native 0.09 to 0.15 s) | PASS, with thin margin on Vite; lucide's barrel is ~0.35 s of it |
| Cold build over about 3 s | wasm 1.62 to 2.13 s (native 0.19 to 0.46 s) | PASS |
| More than two of the eight need a per-library hack beyond nonce patch, storage shim, Next aliases | 0 of 8 | PASS |
| Tailwind v4 not drivable from the project's own packages without its bundler plugin | driven through `@tailwindcss/node` `compile` + `@tailwindcss/oxide` `Scanner.scanFiles` + `optimize` | PASS (internal APIs) |
| Frame height loops | no loop; `min-h-screen` pins the frame at its starting height; a padded variant is stopped by the existing growth guard | PASS |

### Hacks needed, by library

- **Sonner, Base UI, Radix:** run-time `<style>` inserts. One generic nonce patch in the banner
  fixes all of them. No per-library change.
- **Next:** three alias stubs and a `next/font/*` stub. The font stub returns empty class names, so
  the shadcn v4 theme's `--font-sans: var(--font-sans)` stays undefined: content portalled to
  `<body>` (the dialog) falls back to the browser serif. Needs a font shim that defines the
  variables, or the provider / global-CSS wrapper of I-2.
- **Tailwind v3 shadcn scaffold** (not the pipeline): `shadcn@2.3.0` now writes oklch variables into
  a config that wraps every color in `hsl()`, so every color was invalid until the config was edited.
- **lucide-react:** none for correctness. A rewrite of `import { X } from "lucide-react"` to per-icon
  modules would cut about 0.35 s off every wasm rebuild (estimate from the one-icon run).

### Surprises

1. **Both policies block data images and fonts.** The blob frame inherits the chrome policy, so
   `img-src data: blob:; font-src data:` must go into `artboardChromeHtml.ts` as well as
   `FRAME_CSP`; loosening `FRAME_CSP` alone still logged one violation each. Section 3 and open
   question 2 name only `FRAME_CSP`.
2. **shadcn moved to Base UI** by default (`base-nova`); Radix only via the older styles. The
   Radix-specific notes above (nonce prop per component) are now half the picture; the generic
   patch covered both.
3. **The oxide scanner needs `content`, not `file`,** when it has no sources. A silent empty
   result, not an error: a builder must check that utilities came out.
4. **lucide-react is 88 % of the module graph** and most of the wasm warm time.
5. **`min-h-screen` is a sticky height, not a loop:** the frame never shrinks below the height it
   started with (and a restored saved height would keep it there). A stored viewport height
   (I-2) or rewriting `vh` in the compiled CSS would fix it; the skill's "no `vh`" rule cannot,
   because the class comes from the user's components.
6. **A modal blocks picking the page beneath it.** Expected, but every "dialog open" state frame
   will only comment on the dialog.
7. Next 16.5's scaffold uses `@tailwindcss/turbopack`; the PostCSS plugin assumed in section 3 is
   not there. `@tailwindcss/node` is underneath either way.

### Verdict

**Passes with caveats.** No kill criterion tripped. The caveats: `img-src data: blob:; font-src data:`
in both policies is a hard precondition (today the avatar and the font fail); Tailwind v4 rides on
internal APIs; wasm warm rebuilds sit at 0.5 to 0.8 s for one page and grow with barrel-heavy
dependencies; `next/font` fidelity needs more than the stub; `min-h-screen` frames keep their
starting height. The earlier staged plan (I-1 onward) is not contradicted by anything measured.

Screenshots (frame, full page, hover, pin per case):

- Today's policies: `/private/tmp/claude-501/s/259625791218/scratchpad/killtest/shots/today-csp/`
- `FRAME_CSP` only loosened: `/private/tmp/claude-501/s/259625791218/scratchpad/killtest/shots/frame-csp-only/`
- Both loosened (the "renders correctly" evidence, plus the no-patch, no-`min-h-screen` and padded cases): `/private/tmp/claude-501/s/259625791218/scratchpad/killtest/shots/both-csp-loosened/`
- Key stills: `/private/tmp/claude-501/s/259625791218/scratchpad/killtest/shots/both-csp-loosened/next-frame.png`,
  `/private/tmp/claude-501/s/259625791218/scratchpad/killtest/shots/both-csp-loosened/vite-frame.png`,
  `/private/tmp/claude-501/s/259625791218/scratchpad/killtest/shots/both-csp-loosened/vite-pin.png`,
  `/private/tmp/claude-501/s/259625791218/scratchpad/killtest/shots/both-csp-loosened/next-nopatch-frame.png`,
  `/private/tmp/claude-501/s/259625791218/scratchpad/killtest/shots/today-csp/vite-frame.png`
