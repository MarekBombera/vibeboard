# Feature: Architecture diagram

**From build-plan:** feature 11h
**Build attempt:** 1
**Branch:** feature/architecture-diagram
**Status:** verified

## Goal

One interactive runtime architecture diagram of vibeboard, rendered by
[Archify](https://github.com/tt-a1i/archify) from an authored `docs/architecture/diagram.json`,
committed as one HTML file that is opened locally. An offline gate in `pnpm verify` stops it
drifting from `blueprint/context/system-map.md`, which stays the owner of every fact on it.

Approved by Bombic 2026-11-30: one diagram, no drill-down pages, read as a local file only.

## Design reference

The proven setup in the sibling repo `/Users/marekbombera/projects/personal/plazma-most`
(read-only reference, never imported):

- `apps/be/scripts/check-architecture.ts` - the gate (section hashing, Mermaid flowchart parser,
  directed coverage, cited paths, render freshness)
- `apps/be/scripts/render-architecture.ts` - fetch Archify by SHA, finalize, stamp
- `apps/be/src/admin/architecture/README.md`, `diagram.json`, `doc-map.json`, `stamp.json`

Port the mechanism, not the code: this repo runs plain Node (`.mjs`), has no Czech catalog and
serves the page nowhere.

## In scope

- `docs/architecture/`: `diagram.json`, `doc-map.json`, `architecture.html` (generated),
  `stamp.json`, `README.md`.
- `scripts/check-architecture.mjs` (the gate, offline) with a Vitest test, and
  `scripts/render-architecture.mjs` (render, plus a `--reviewed` mode).
- `package.json` scripts `architecture:render` and `architecture:reviewed`; the gate added to
  `check` and `verify` right after `check-agent-rules.mjs`.
- `.gitattributes` entry for the generated HTML; a formatter ignore for it.
- Workflow text: `AGENTS.md`, `CONTRIBUTING.md`, rule 09's runner line, and the `/complete`
  skill's system-map step.

## Out of scope

- Drill-down pages, sequence or other diagram types, stories, video, explainers, Code Analysis.
- A README image or exported SVG, GitHub Pages, any hosting.
- Showing the diagram in the Vibeboard panel or adding any extension command (rule 00: panel is
  artboards only). No shipped code changes; step 7 adds three tests under `src/`.
- Installing the Archify skill for agents, or adding Archify (or any package) to `package.json`.
- Changing `system-map.md` beyond the Runtime map corrections of step 7.
- A translation catalog: the page uses Archify's built-in English.

## Build loop

`workflow.stepReview` is `feature`: build every step, then present one review at the end.
`workflow.checkpointCommits` is `disabled`: no commits until `/complete`. Run `pnpm verify` after
the last step, and the focused test after each step that names one.

## Build steps

- [x] 1. **Gate rules + test.** Write `scripts/check-architecture.mjs`: the exported constants
  and pure functions (section text by anchor, flowchart parsing, directed coverage gaps, cited
  path checks, canonical source hash, `collectArchitectureHits`) and the entry-point guard (see
  Gate module). Write `scripts/check-architecture.test.mjs`. Add `scripts/**/*.test.mjs` to the
  Vitest `include` in `vite.config.ts` and to the knip entries.
  **Done when:** `pnpm test` runs the new file and it passes, and `pnpm run check` and `knip`
  pass with the new files. On the real `system-map.md` the test asserts only: zero unrecognised
  lines, a non-empty edge list, and the ids `Agent`, `Tools`, `Disk` and `MCP` present. Exact
  counts are asserted on inline inputs only.
- [x] 2. **Author the diagram.** Read, at the pinned commit (fetch it into the scratchpad; do
  not install it), `archify/SKILL.md`, `archify/references/authoring-defaults.md`,
  `archify/references/repository-authoring.md`, `archify/schemas/architecture.schema.json` and
  `archify/examples/web-app.architecture.json`. Write `docs/architecture/diagram.json` and
  `doc-map.json`, then format them with `pnpm exec vp check --fix`.
  **Done when:** a throwaway call of the step-1 functions on the real files (not committed)
  reports no coverage gap and no cited-path hit: every doc node is mapped in `docIds`, every doc
  edge is drawn or in `notDrawn`.
- [x] 3. **Render script.** Write `scripts/render-architecture.mjs` and the two package scripts.
  **Done when:** `pnpm architecture:render` exits 0 (Archify's stdout parses as JSON with
  `ok === true` and `diagnostics` absent or empty), writes `architecture.html` and `stamp.json`,
  and leaves no temp folder behind; `pnpm architecture:reviewed` rewrites only `stamp.json`'s
  `reviewed` map without git, network or Archify. If Archify's layout or browser gate fails, fix
  `pos` / `size` (or `fromSide` / `toSide`) in `diagram.json` and render again; never lower
  `--quality`.
- [x] 4. **Gate in Verify.** Add `node scripts/check-architecture.mjs` to `check` and `verify`
  (after `check-agent-rules.mjs`, before anything that builds `dist/`); add `.gitattributes` and
  the `fmt.ignorePatterns` entry for `docs/architecture/architecture.html` (no lint ignore:
  Oxlint does not read HTML).
  **Done when:** `pnpm verify` passes; then each of these, tried one at a time and reverted,
  makes `node scripts/check-architecture.mjs` exit 1 with a message naming the fix: editing a
  word inside the Runtime map section, deleting one connection from `diagram.json`, changing one
  byte of `architecture.html`, pointing a source at a missing path.
- [x] 5. **Docs and workflow.** Write `docs/architecture/README.md`; add the gate and the two
  commands to `AGENTS.md` (Commands, plus one line under After work) and `CONTRIBUTING.md`;
  change the runner line in `AGENTS.md` and `.claude/rules/09-tests.md` to name
  `scripts/**/*.test.mjs` beside `src/**/*.test.ts`; add the diagram review to the `/complete`
  skill's system-map step in `.cursor/skills/complete/SKILL.md` (the symlinked trees follow).
  **Done when:** `pnpm verify` passes (it runs `check-agent-rules.mjs`), and the README states
  every gate failure with its fix.
- [x] 6. **Look at it.** Open `docs/architecture/architecture.html` in Chrome from disk.
  **Done when:** light and dark themes render, a click on a box opens its card, a code link
  points at `https://github.com/MarekBombera/vibeboard/blob/main/<path>`, and no console error
  appears. Report this as a manual check with what was seen, not as an automated one.

- [x] 7. **Audit repairs (F-38 to F-45, Bombic 2026-11-30: make the diagram exact and close the drift gaps).**
  This step lifts two earlier limits of this spec: it corrects the Runtime map in
  `system-map.md` from the code, and it adds three tests to
  `src/webview/frame/frameMessages.test.ts` (no shipped code changes).
  - Runtime map: `page:*` messages, `panelEdit` / `panelPages`, skill timing, lock coverage, the
    `.ensure-panel` flow and a User node; a test pins its message names per edge and its tool
    names to the code.
  - Gate: `import.meta.main` guard; coverage both ways; a docs subgraph equals one region;
    `Object.hasOwn` lookups; `flowchartSource` must be watched; stray mermaid fences and a second
    `#` are reported; cited paths must be regular files in real folders, never under `.git`;
    stamp shapes checked; the page must show every diagram text; region bundle names must be
    pack entries.
  - Render: a first render records no review; strict arguments; a conflicted stamp gets a
    recovery message.
  - Diagram: card lines, labels and sources corrected against the code; literal counts removed;
    the User and the marker flow drawn.
  - Re-review repairs (F-46, F-47): a failing test per gate check on a temp-root copy; every
    region must be a docs subgraph; a source label that starts with an identifier must find it in
    the cited file; a test that every function the Runtime map names exists under `src/`; map
    wordings (Skill node, page ops, User to Cmds) corrected.
  **Done when:** `pnpm verify` passes; removing `page:saved` from the Runtime map fails the new
  map test; adding a connection the map lacks fails the gate.

## Files / areas

- New: `docs/architecture/{diagram.json,doc-map.json,architecture.html,stamp.json,README.md}`
- New: `scripts/check-architecture.mjs`, `scripts/check-architecture.test.mjs`,
  `scripts/render-architecture.mjs`, `.gitattributes`
- Changed: `package.json` (scripts only), `vite.config.ts` (test include, fmt ignore),
  `knip.json`, `AGENTS.md`, `CONTRIBUTING.md`, `.claude/rules/09-tests.md`,
  `.cursor/skills/complete/SKILL.md`
- Step 7 also changed `blueprint/context/system-map.md` (Runtime map),
  `src/webview/frame/frameMessages.test.ts` (map-truth tests) and `blueprint/context/findings.md`.
- Unchanged and already right: `.vscodeignore` excludes `docs/**` and `scripts/**`, so nothing
  new ships in the `.vsix`.

Plain ESM, Node built-ins only, JSDoc types, messages collected and printed to stderr. No new
dependency and no zod: the three JSON files are checked by hand-written guards whose errors name
the file. The test is `.mjs` so no `.ts` file imports an untyped `.mjs` (the root `tsconfig.json`
covers only `src`).

## Data / contracts

### `docs/architecture/diagram.json` (authored)

An Archify `architecture` candidate, valid against the pinned commit's
`archify/schemas/architecture.schema.json`. English.

- `meta.title` and `meta.output: "architecture.html"` are authored (the schema requires both);
  `meta.quality_profile` is `"showcase"`. `meta.repository` is not stored: the render adds it.
- No top-level `layout` (the pinned schema allows only `mode: "grid"`, never `"auto"`). Give each
  component `pos` and `size`, as the plazma-most diagram does; routes are automatic unless a
  measured failure needs `fromSide` / `toSide`.
- The gate reads `components[].id` and `.sources[]` (path and label), `connections[].from` /
  `.to`, `boundaries[]` (label, wraps) and every reader-visible text (step 7). The rest is
  Archify's business.
- `sources[].path`: repo-relative, forward slashes, no leading `/`, no `..` segment, no line
  numbers, not under `dist/`, `node_modules/`, `.vibeboard/`, `coverage/` or `test-results/`, and
  matching the on-disk name case exactly (compare each segment with `readdir` names, so macOS and
  Linux CI agree).

### `docs/architecture/doc-map.json` (authored)

```json
{
	"watched": [
		"blueprint/context/system-map.md#runtime-map",
		"blueprint/context/system-map.md#message-contract-shipped"
	],
	"flowchartSource": "blueprint/context/system-map.md#runtime-map",
	"docIds": { "Tools": ["mcp-tools"], "MCP": ["mcp-tools"] },
	"notDrawn": [{ "edge": "Chrome --> State", "reason": "…" }]
}
```

- Exactly these four keys; an unknown key is an error naming the file.
- `watched`: `path` or `path#anchor`, at least one. Anchor rule: lowercase the heading text,
  remove every character that is not a letter, digit, space, hyphen or underscore, turn spaces
  into hyphens; a repeated slug gets `-1`, `-2`. A section runs from its heading to the next
  heading of the same or a higher level, or the end of the file; headings inside fenced blocks
  (``` or ~~~) do not count. Never watch the whole `system-map.md`: its "Last verified" line
  changes on every work item. Rule for the author: watch every section a label or card takes a
  fact from. The two entries above are the minimum.
- `flowchartSource`: one `path#anchor`; only `flowchart` / `graph` blocks inside that section
  are checked for coverage. The 10a decision flowchart is not architecture and is not checked.
- `docIds`: Mermaid id to a non-empty array of `components[].id` values that draw it. Every doc
  node needs an entry, the subgraph ids `MCP`, `Host` and `Webview` included: a subgraph maps to
  the components its Archify boundary wraps (boundaries have no id). The example values are
  illustrative; the author picks the ids.
- `notDrawn`: `from --> to` keys (directed, exactly that spacing) with a non-empty reason.

### `docs/architecture/stamp.json` (written only by the render script)

```json
{
	"archifyCommit": "<40 hex>",
	"renderedAt": "YYYY-MM-DD",
	"sourceSha256": "<64 hex>",
	"htmlSha256": "<64 hex>",
	"reviewed": { "<watched entry>": "<64 hex>" }
}
```

- Exactly these five keys. Written as `JSON.stringify(stamp, null, '\t') + '\n'` (the repo
  formatter uses tabs).
- `renderedAt`: the UTC date of the render.
- `sourceSha256`: sha256 of `JSON.stringify(JSON.parse(diagram.json))`, so reformatting is not a
  change.
- `htmlSha256`: sha256 of the exact `architecture.html` bytes.
- `reviewed`: sha256 of each watched entry's text at the last recorded review. The hashed text
  is the file or section with `\r\n` replaced by `\n`, then trimmed.

### Mermaid parser (fails closed)

Each line is trimmed first. It supports exactly what the Runtime map uses; any other line is
reported as "not understood", never skipped:

- header `flowchart <dir>` or `graph <dir>`; `end`; blank lines; `%%` comments
- node `Id`, `Id[text]`, `Id["text"]`, `Id[("text")]`; `Id` is a letter then word characters;
  quoted text is any run without `"` (it may hold `[`, `]`, `(`, `)`, `|`, `<br/>`); unquoted
  node text is any run without `]` or `"`
- `subgraph Id["text"]` or `subgraph Id` (the id counts as a node)
- edge `A --> B`, `A -->|text| B`, `A -->|"text"| B`, where each end is a node form above;
  unquoted edge text is any run without `|` (it may hold `<br/>`, `,`, `:`, `+`); quoted edge
  text is any run without `"`
- a block whose header is `sequenceDiagram`, `stateDiagram`, `stateDiagram-v2` or `erDiagram` is
  ignored; any other header is one unrecognised line

Coverage is directed: a doc edge `A --> B` is drawn when some `connections[]` entry has `from`
among `docIds[A]` and `to` among `docIds[B]`. `B --> A` needs its own connection or its own
`notDrawn` entry. Several doc edges between the same ordered pair need one connection.

### Gate module: `scripts/check-architecture.mjs`

- Exports `ARCHIFY_REPOSITORY`, `ARCHIFY_COMMIT`, the pure functions and
  `collectArchitectureHits()`. No exported function calls `process.exit`.
- The CLI body runs only when the file is the entry point: `import.meta.main` (step 7; an
  argv comparison never matches under a symlinked path). Importing it from the test or the
  render script reads nothing and exits nothing. Step 1 writes this guard.
- CLI: offline (no Archify, no git, no network). Exit 0 silent, or exit 1 with one
  `architecture: path: message` line per hit on stderr. A bare file name in the table below means
  `docs/architecture/<name>`. `path` is the file the reader must open (given per
  row below).

| Check | `path` | Message tells the reader to |
| --- | --- | --- |
| a JSON file is missing, unparsable or has a wrong shape | `docs/architecture` (source missing), `stamp.json` (not rendered), or `architecture` with the file named in the message (malformed: stops the gate) | fix it (not rendered: `pnpm architecture:render`) |
| a watched entry's file or anchor is missing | `doc-map.json` | fix the entry |
| a watched entry has no `reviewed` hash, or the hash differs | the watched entry | read the change (`git log -p -- <file>`), edit `diagram.json` and render if the diagram no longer matches, then `pnpm architecture:reviewed` |
| `stamp.reviewed` has an entry that is not watched | `stamp.json` | `pnpm architecture:reviewed` |
| no flowchart in `flowchartSource` | the source | fix the source |
| a Mermaid line is not understood | the source | extend the parser, never loosen it |
| a doc node is not in `docIds`, or maps to an id not in `components[].id` | `doc-map.json` | add and map it |
| a doc edge is neither drawn nor in `notDrawn` | `doc-map.json` | add a connection or a `notDrawn` entry |
| a `notDrawn` edge is drawn, or a `docIds` / `notDrawn` key is no longer in the docs | `doc-map.json` | remove the entry |
| a `sources[].path` breaks a path rule or does not exist | `diagram.json` | fix the path, render |
| `sourceSha256` mismatch | `architecture.html` | `pnpm architecture:render` |
| `stamp.archifyCommit` differs from `ARCHIFY_COMMIT` | `stamp.json` | `pnpm architecture:render` |
| `htmlSha256` mismatch | `architecture.html` | never hand-edit; `pnpm architecture:render` |
| a component no docs node maps, or a connection that is no docs edge (step 7) | `doc-map.json` | add it to the map first if the code has it, else remove it |
| a docs subgraph differs from its `docIds` entry or from every region, or a region is no subgraph (step 7) | `doc-map.json` | make the region and the subgraph hold the same components |
| a cited path is not a regular file in a real folder, or is under `.git` (step 7) | `diagram.json` | fix the path, render |
| a source label starts with a camelCase name the cited file no longer holds as a whole word (step 7) | `diagram.json` | cite the file that owns it, render |
| the page lacks a text of `diagram.json` (step 7) | `architecture.html` | `pnpm architecture:render` |
| a region label names a `dist/<name>.js` that is not a pack entry in `vite.config.ts` (step 7) | `diagram.json` | fix the label |

### Render: `pnpm architecture:render` (`node scripts/render-architecture.mjs`)

Runs only on a developer machine. Needs git, GitHub access and a local Chrome, Chromium or Edge
(`ARCHIFY_CHROME` overrides the path).

- Pin: `ARCHIFY_COMMIT = '7e45f36c66de1254d5ad6ba1d878f6499ea269fd'` (v3.2.0+, 10 Nov 2026, the
  commit plazma-most already vetted). `ARCHIFY_REPOSITORY = 'https://github.com/tt-a1i/archify'`.
- Before anything else: read `diagram.json`, `doc-map.json` and any previous `stamp.json`, and
  compute the watched hashes. A missing watched file or anchor, or a malformed previous stamp,
  is an authored error and exit 1 with nothing written.
- `tmp = fs.mkdtemp` under `os.tmpdir()`, removed in `finally`. Paths: clone `<tmp>/repo`, spec
  `<tmp>/spec.json`, output `<tmp>/architecture.html`, review `<tmp>/review`.
- Fetch by SHA: `git init <tmp>/repo`, `git -C <tmp>/repo fetch --depth 1 <repository>
  <commit>`, `git checkout FETCH_HEAD`; then `git rev-parse HEAD` must equal `ARCHIFY_COMMIT`.
- The spec is `diagram.json` plus `meta.repository = { url:
  'https://github.com/MarekBombera/vibeboard', provider: 'github', link_mode: 'web', revision }`,
  where `revision` is `git merge-base HEAD origin/main`; a missing merge-base is an authored
  error telling the user to `git fetch origin`.
- Run `node <tmp>/repo/archify/bin/archify.mjs finalize architecture <tmp>/spec.json
  <tmp>/architecture.html --repo-root <repo> --quality showcase --out-dir <tmp>/review --json`
  with `execFile` (argument array, no shell), `timeout` 180 s, `maxBuffer` 32 MiB, and an env of
  only `PATH`, `HOME`, `TMPDIR`, `ARCHIFY_UPDATE_CHECK_DISABLED=1`, plus `ARCHIFY_CHROME` only
  when it is set.
- Pass only when stdout parses as JSON with `ok === true` and `diagnostics` absent or empty.
  Otherwise (a rejected `execFile` included) print Archify's stdout and stderr and exit 1 without
  touching `docs/architecture/`.
- Replace `/blob/<revision>/` with `/blob/main/` and `/tree/<revision>"` with `/tree/main"` in
  the HTML (`ponytail:` links follow `main`; the gate proves each cited path exists).
- Fail, writing nothing, if the HTML contains the repo root path, `os.tmpdir()` or the `HOME`
  path.
- Write `architecture.html`, then `stamp.json`. `reviewed` is kept from the previous stamp; a
  first render records no review (`{}`, step 7), so `pnpm architecture:reviewed` must follow. A crash between the two writes
  leaves the gate failing on `htmlSha256`: the fix is to render again.

`pnpm architecture:reviewed` (`node scripts/render-architecture.mjs --reviewed`): recompute
`reviewed` for the current `watched` list and rewrite `stamp.json`. No render, no git, no
network, no Archify. A missing or malformed `stamp.json` exits 1 with "run pnpm
architecture:render first". The README says: never record a review you did not do.

### Repo config

- `.gitattributes`: `docs/architecture/architecture.html -diff -text linguist-generated`
  (`-text` stops line-ending conversion, which would break `htmlSha256`).
- `vite.config.ts` `fmt.ignorePatterns` gains `docs/architecture/architecture.html`.
  `diagram.json`, `doc-map.json` and `stamp.json` stay formatted.

### README (`docs/architecture/README.md`)

Files and who writes each; every gate failure with its fix; the two commands and what a render
needs; how to upgrade Archify (read the diff between the pinned commit and the new one, bump the
constant, render, look at the page). It also says, plainly:

- The pinned SHA is the control over Archify's code. The temp folder and the short env are
  hygiene, not a sandbox: the render can still read the repo and the home folder.
- Two branches that both touch a watched section or render will conflict in `stamp.json`: never
  merge hashes by hand. Delete the stamp, render, check every watched section, record the review
  (step 7).

## Testing

`scripts/check-architecture.test.mjs` (Vitest, no fixtures folder, inputs inline or the real
`system-map.md`):

- `collectArchitectureHits` on a temp-root copy of the real inputs: each gate check fails when
  its input is broken, and the script runs as a command (step 7, replaces the import-safety test)
- section text: anchor found, missing anchor, a heading inside a code fence ignored, repeated
  slug suffix, section ends at a same-level heading, CRLF and LF hash the same
- parser: the real Runtime map (assertions as in step 1); each supported node and edge form,
  including unquoted edge text with `<br/>`; an unknown line (`A -.-> B`) and an unknown block
  kind are reported; a `sequenceDiagram` block is ignored
- coverage: missing node, unmapped component id, undrawn edge, A to B drawn while B to A is not,
  drawn `notDrawn`, stale `docIds` and `notDrawn` keys
- cited paths: `..`, a leading `/`, a `dist/` path and a wrong-case path are each rejected
- source hash: equal for two formattings of the same JSON, different for a changed value

The render script is not unit tested (network, Chrome, third-party code); step 3 and step 6 are
its checks. No browser test, no gallery run: the chrome did not change.

Baseline before this work: `pnpm verify` green on `main` at `67eff8c` plus the plan edits
(969 tests, 79 files).

## Notes for the AI

- Archify's code runs only inside `architecture:render`. Never in the gate, in Verify, in CI or
  in anything the extension ships. No install step, never `pnpm install` inside its checkout.
- Do not loosen the parser or the gate to make a failure pass. A new Mermaid form means extending
  the parser with a test.
- The gate ties the diagram to `system-map.md`, not to the code. That is the design: `/complete`
  already keeps the map true to the code, and step 5 adds the diagram review to that same step.
- `.cursor/skills/complete/SKILL.md` is vendored Blueprint: keep the edit to a few lines and
  mention it in the handoff, since the next Blueprint update is a manual three-way merge.
- No Agent skill (`skills/vibeboard/SKILL.md`) change: no MCP tool, error code, limit, sandbox or
  CSP changes.
- No cross-process flow is added. Step 7 corrects the Runtime map where it was behind the code.
- No em dashes in any written file.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":23192,"specSha256":"6edab8fa7faf3cade00d457d5e359baa8b419efe81d399c9043cde45428693d9","branch":"refs/heads/feature/architecture-diagram","head":"67eff8ce291c0a9fc30bb226cd5f6c6bce6aafcf","baseRef":"refs/heads/main","baseCommit":"67eff8ce291c0a9fc30bb226cd5f6c6bce6aafcf","sourceTree":"0faf902ea796525ce6e8e528de1b80c27f851a94","landing":"local-merge","absentOptional":[]} -->

## Findings

### 11h/F-38 [P1] closed - Diagram card claims every message direction is schema-parsed

**File:** docs/architecture/diagram.json (card "Webview and frames")
**Found:** 2026-11-30 by /audit (scope: current; lens: all; reviewer: Opus 5.5 high, accuracy)
**Why it matters:** "Messages in every direction are parsed by strict schemas; an unknown key rejects the message" is false for chrome to frame: the frame runtime uses the hand guard `parseChromeFrameMessage` (`src/webview/frame/frameMessages.ts`), which ignores extra keys. The system map says so too, so the diagram contradicts both the code and its own source.
**Suggested fix:** Reword: host ↔ chrome and frame → chrome are strict zod schemas; chrome → frame is the runtime's hand guard, accepted only from the captured parent.
**Resolution:** 2026-11-30: Card reworded: host ↔ chrome and frame → chrome are strict zod schemas; chrome → frame goes through the runtime's hand guard. Re-rendered. Closed 2026-11-30 by a fresh Opus 5.5 re-review (repair confirmed against the code and by scratch probes; leftovers carried as F-46 / F-47).

### 11h/F-39 [P2] closed - Runtime map is stale against the code and nothing guards its wire names

**File:** blueprint/context/system-map.md (Runtime map); src/webview/frame/frameMessages.test.ts
**Found:** 2026-11-30 by /audit (scope: current; lens: all; found by: both reviewers)
**Why it matters:** The Runtime map's edge labels omit `page:open`, `page:create`, `page:rename`, `page:delete` (chrome → host) and `page:saved` (host → chrome), the Panel node omits `panelEdit` / `panelPages`, and the Skill node says "on activate" only. The existing test guards only the Message contract table. The diagram gate ties the diagram to the map, so a stale map means a stale diagram with a green gate: a new tool or message type changes nothing the gate reads.
**Suggested fix:** Correct the Runtime map from the code, and add a Vitest check that the Runtime map's message names per direction and its tool names equal the code's (schemas, `toolNames.ts`).
**Resolution:** 2026-11-30: Runtime map corrected from the code (page:* messages, panelEdit / panelPages, skill timing, lock coverage, .ensure-panel, User). `frameMessages.test.ts` now pins the map's message names on its four message edges and its tool names to the code; removing `page:saved` from the map fails it (probed). Closed 2026-11-30 by a fresh Opus 5.5 re-review (repair confirmed against the code and by scratch probes; leftovers carried as F-46 / F-47).

### 11h/F-40 [P2] closed - Gate entry-point guard silently skips the gate under a symlinked path

**File:** scripts/check-architecture.mjs (entry-point guard); scripts/check-architecture.test.mjs ("import safety")
**Found:** 2026-11-30 by /audit (scope: current; lens: all; reviewer: Opus 5.5 high, gate)
**Why it matters:** `import.meta.url` is the real path and `process.argv[1]` keeps the symlinked one, so run by an absolute symlinked path (a worktree, `/tmp` on macOS) the script exits 0 without checking anything. `pnpm verify` uses a relative path and is unaffected. The "import safety" test only greps the guard's text.
**Suggested fix:** Guard with `import.meta.main` (Node 24.2+, CI is on 24) and delete the string test.
**Resolution:** 2026-11-30: Guard is `import.meta.main`; run through a symlinked absolute path the gate now runs (probed: exit 0 clean, exit 1 on an edited HTML). The string test is replaced by tests that run `collectArchitectureHits`. Closed 2026-11-30 by a fresh Opus 5.5 re-review (repair confirmed against the code and by scratch probes; leftovers carried as F-46 / F-47).

### 11h/F-41 [P2] closed - Coverage runs one way; region membership is unchecked

**File:** scripts/check-architecture.mjs (`coverageGaps`)
**Found:** 2026-11-30 by /audit (scope: current; lens: all; reviewer: Opus 5.5 high, gate)
**Why it matters:** Only map → diagram is checked. When the map drops a node or edge and the review is recorded, the diagram keeps the stale connection or component and the gate stays green (reproduced on a scratch copy). Which subgraph a node sits in is never compared with `boundaries[].wraps`.
**Suggested fix:** Every connection must match a map edge through `docIds`, every component must appear in `docIds`, and each subgraph's children must equal one boundary's `wraps`.
**Resolution:** 2026-11-30: `coverageGaps` also fails on a component no docs node maps, a connection that is no docs edge, and a docs subgraph whose members differ from its `docIds` entry or from every boundary's `wraps`. Tests added; an extra connection fails the gate (probed). Closed 2026-11-30 by a fresh Opus 5.5 re-review (repair confirmed against the code and by scratch probes; leftovers carried as F-46 / F-47).

### 11h/F-42 [P2] closed - Overclaimed card lines, loose labels and misplaced source citations

**File:** docs/architecture/diagram.json
**Found:** 2026-11-30 by /audit (scope: current; lens: all; reviewer: Opus 5.5 high, accuracy)
**Why it matters:** Checked against code: the lock bullet omits `project.json`, the export tail and migration and wrongly implies `set_artboard` / `set_active_artboard` take the lock; "Panel requests carry a page id and are answered once, before the watcher echo" is untrue for `page:create`, `artboard:ready` and `frame:place`; "stdio launch" suggests the extension spawns the process (the editor does); the roots bullet misstates the env fallback; "talks only to the host and to its frames" contradicts the drawn webview-state arrow; "nothing loads from outside" overstates the CSP; "on activate" and "pre-rename folder, once" are loose; `frameMessageSchema.ts` is cited on the frames box though it runs in the chrome; `mcpToolResult.ts` (`runQueued`), `handleOpenArtboard.ts` and `layoutFs.ts` are not cited where they own the behavior.
**Suggested fix:** Apply the reviewer's replacement texts and source swaps.
**Resolution:** 2026-11-30: Card lines, labels and sources replaced with the reviewer's code-checked texts (lock scope, request answers, launch definition, roots fallback, getState/setState, CSP wording, sources moved to `mcpToolResult.ts`, `handleOpenArtboard.ts`, `layoutFs.ts`, `frameMessages.ts`). Closed 2026-11-30 by a fresh Opus 5.5 re-review (repair confirmed against the code and by scratch probes; leftovers carried as F-46 / F-47).

### 11h/F-43 [P2] closed - The panel-open marker flow and the user are missing from the diagram

**File:** docs/architecture/diagram.json; blueprint/context/system-map.md (Runtime map)
**Found:** 2026-11-30 by /audit (scope: current; lens: all; reviewer: Opus 5.5 high, accuracy)
**Why it matters:** `set_artboard` and `create_page` write `.vibeboard/.ensure-panel`; the watcher opens the panel on it and deletes it. That is how an Agent write opens the user's panel, and the diagram hides it. Without a user the clipboard is a dead end: Copy for Agent works because the user pastes the prompt into the agent chat.
**Suggested fix:** Name `.ensure-panel` on the disk box and the watcher → panel label; add a User node with its edges to the Runtime map and the diagram (the gate needs both).
**Resolution:** 2026-11-30: Runtime map and diagram gained the User (chrome and clipboard edges drawn; User → Agent listed in `notDrawn` with its reason), the watcher's `.ensure-panel` open and delete, and `.ensure-panel` / `deleted/` on the disk box. Closed 2026-11-30 by a fresh Opus 5.5 re-review (repair confirmed against the code and by scratch probes; leftovers carried as F-46 / F-47).

### 11h/F-44 [P2] closed - Literal facts in the diagram are not derived from code

**File:** docs/architecture/diagram.json (sublabels "14 tools", "200 ms debounce"; boundary labels naming `dist/mcp.js`, `dist/extension.js`)
**Found:** 2026-11-30 by /audit (scope: current; lens: all; reviewer: Opus 5.5 high, gate)
**Why it matters:** A new tool, a changed debounce or a renamed bundle leaves these wrong with a green gate.
**Suggested fix:** Delete the numbers from the sublabels (the guarded map holds them) and assert the bundle names in the boundary labels against the pack entries.
**Resolution:** 2026-11-30: "14 tools" and "200 ms" removed from the sublabels (the guarded map holds the tool list). The gate checks every `dist/<name>.js` in a region label against the pack entries in `vite.config.ts`. Closed 2026-11-30 by a fresh Opus 5.5 re-review (repair confirmed against the code and by scratch probes; leftovers carried as F-46 / F-47).

### 11h/F-45 [P3] closed - Gate and render robustness gaps

**File:** scripts/check-architecture.mjs; scripts/render-architecture.mjs
**Found:** 2026-11-30 by /audit (scope: current; lens: all; reviewer: Opus 5.5 high, gate)
**Why it matters:** (a) a Mermaid id such as `constructor` reads `Object.prototype` and throws an unauthored TypeError; (b) `flowchartSource` need not be watched; (c) with no `stamp.json` a render records a review of every watched section, and a conflicted stamp can only be recovered by deleting it; (d) a fence whose info string is not exactly `mermaid`, or indented 4+ spaces, is skipped silently when another chart exists; (e) `path#x#y` ignores `#y`; (f) `citedPathProblem` accepts `.git/…`, dangling symlinks and paths through a symlinked folder; (g) `--reviewed` is matched loosely, so a typo runs a full network render; (h) a `diagram.json` without `meta` throws an unauthored TypeError; (i) `parseStamp` does not check hash or date shapes; (j) a hand-recomputed `sourceSha256` hides a stale HTML.
**Suggested fix:** `Object.hasOwn`; require `flowchartSource ∈ watched`; first render writes `reviewed: {}`; report unknown mermaid-like fences; reject extra `#`; reject `.git` and non-regular files via `lstat`; strict argument parsing; authored `meta` error; shape checks; assert every label and card text of `diagram.json` appears in the HTML.
**Resolution:** 2026-11-30: (a) `Object.hasOwn`; (b) `flowchartSource` must be watched; (c) a first render records no review, and an unreadable stamp gets a recovery message; (d) stray mermaid fences are reported; (e) a second `#` makes the entry missing; (f) cited paths must be regular files in real folders, `.git` uncitable; (g) strict arguments; (h) `parseDiagram` runs before the render and requires `meta.title`; (i) stamp hash and date shapes checked; (j) the page must show every text of `diagram.json`. Not done: anchor numbering for a heading literally named like another's numbered slug (no such heading exists; the entry would read as missing or changed, which fails closed). Closed 2026-11-30 by a fresh Opus 5.5 re-review (repair confirmed against the code and by scratch probes; leftovers carried as F-46 / F-47).

### 11h/F-46 [P2] closed - Five gate checks have no test that fails when they are removed

**File:** scripts/check-architecture.test.mjs (`collectArchitectureHits` tests)
**Found:** 2026-11-30 by /audit (scope: current; lens: all; fresh Opus 5.5 re-review)
**Why it matters:** With the watched-section hash, the Archify pin, the page-text check, the bundle check and the HTML hash each replaced by `if (false)`, all script tests still pass. A refactor could silently remove the drift guarantee. The CLI entry is not exercised either.
**Suggested fix:** One test on a temp-root copy of the real inputs that breaks each input in turn and expects its hit, plus one CLI run.
**Resolution:** 2026-11-30: `collectArchitectureHits` is now tested on a temp-root copy of the real inputs: a changed watched section, an edited page, another Archify commit, a changed source, a missing page text, a non-entry bundle name and a moved symbol each produce their hit, and the script is run as a command. Mutation probe: each of the seven comparisons replaced by `false` fails at least one test. Closed 2026-11-30 by a fresh Opus 5.5 re-review (each of seven comparisons mutated to `false` fails one test).

### 11h/F-47 [P3] closed - Loose map wordings, an unwatched card fact, stale spec text and one-way region check

**File:** blueprint/context/system-map.md; docs/architecture/diagram.json; blueprint/context/current-feature.md; blueprint/context/current-feature-overview.md; scripts/check-architecture.mjs
**Found:** 2026-11-30 by /audit (scope: current; lens: all; fresh Opus 5.5 re-review)
**Why it matters:** (a) the Skill node's "after a successful registration" is not literal (a folder-less Cursor window returns true without registering); (b) the Panel → Disk label suggests page ops go through `resolveRequestedPage` (they call `resolveOpenPage`); (c) the untrusted-workspace card line takes facts from a section that is not watched; (d) the spec body and overview still describe the pre-repair gate; (e) a boundary that matches no subgraph passes; (f) a cited file can stop owning the symbol its source label names; (g) a function the Runtime map names can be renamed in code unnoticed; (h) the map does not show how the commands are started.
**Suggested fix:** Reword (a) and (b); drop (c); patch (d); every boundary must equal a subgraph (e); a source label that starts with an identifier must find it in the cited file (f); a test that every code identifier in the Runtime map exists under `src/` (g); add User → Cmds to the map, listed as not drawn (h).
**Resolution:** 2026-11-30: (a), (b) map wordings corrected; (c) the untrusted-workspace card line removed; (d) spec body and overview patched to the built behavior; (e) every boundary must equal a docs subgraph, with a test; (f) a source label that starts with a camelCase identifier must find it in the cited file, with a test; (g) `frameMessages.test.ts` asserts every function the Runtime map names exists under `src/`; (h) `User --> Cmds` added to the map and listed in `notDrawn` with its reason. Re-review 2026-11-30 found (g) matched substrings and (d) left the spec's gate table and three scope lines stale; repaired the same day: both name checks are whole-word (`\\b…\\b`), the spec table has the step-7 rows and the scope lines are qualified. Fourth pass 2026-11-30 confirmed (a)-(c), (e)-(h) and found two stale spec lines (test count, the gate table's path cell) plus an untested whole-word upgrade; repaired the same day: lines corrected, the symbol test now leaves a longer identifier in place, `namedSymbol` reads `\\w*`, `mkdir` is recursive. Not yet seen by a reviewer after this last repair. Closed 2026-11-30 by a fresh Sonnet 5.5 high re-review (three-test count, gate table, whole-word check and its test, `namedSymbol` regex verified; substring mutation probed).

### 11h/F-48 [P3] closed - Gate tests could pass with the CLI body skipped; three checks untested; brittle targets

**File:** scripts/check-architecture.test.mjs; AGENTS.md
**Found:** 2026-11-30 by /audit (scope: current; lens: tests; fresh Opus 5.5 re-review)
**Why it matters:** The CLI test only ran the clean repo, so a guard that skipped the body still passed. "watched entry does not exist", "reviews an unwatched entry" and "no Mermaid flowchart found" had no failing test. The temp-root tests rewrote repo literals and would fail unhelpfully if one were reworded. AGENTS.md's Check line omitted the gate.
**Suggested fix:** Run the CLI on a temp copy, clean and with an edited page; add the three tests; assert each rewrite changed its file.
**Resolution:** 2026-11-30: the CLI test copies the script into a temp root and expects exit 0 clean and exit 1 with the fix named on an edited page; the three checks have tests; `hitsAfter` asserts its change took effect; AGENTS.md Check line updated. Mutation probe: each of the three checks and the `import.meta.main` guard replaced by `false` fails one test. Closed 2026-11-30 by a fresh Opus 5.5 re-review (guard and each added check probed).

## Gates

- Verify: `pnpm verify` passed at completion (1012 tests, 80 files), with the architecture gate in it.
- Spec review: dual (Breaker on Opus 5.5, Literalist on Sonnet 5.5), both NEEDS-FIXES, applied by /feature-review-fix.
- Audit: `/audit current`, requested by Bombic. Two fresh Opus 5.5 high reviewers (diagram accuracy against `src/`; gate and drift), then three fresh Opus 5.5 re-review rounds and one Sonnet 5.5 high closing pass. 0 P0; F-38 (P1) and F-39..F-48 closed.
- Independent review: not requested (review.md holds the stub).
- Check: manual gate, not requested. The rendered page was opened in Chromium by the builder: dark and light render, a box click opens its card, code links point at `main`, no console errors, no network requests.

## Try it now

1. Open `docs/architecture/architecture.html` from disk in a browser. Expect the runtime diagram: Agent, MCP tools, the extension host region, the webview region, the disk and the User.
2. Switch the theme with the toggle at the top right, then click "Artboard panel". Expect a card with three code links to `github.com/MarekBombera/vibeboard/blob/main/...`.
3. Run `node scripts/check-architecture.mjs`. Expect no output and exit 0.
4. Change one word inside the "Runtime map" section of `blueprint/context/system-map.md` and run it again. Expect exit 1 and a line telling you to review the diagram, then undo the change.
5. Optional, about 30 s, needs GitHub access and Chrome: `pnpm architecture:render`. Expect "Rendered." and no change to the gate result.
