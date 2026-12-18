# Fix: Design skills show when they are installed, and four more skills

**Type:** Fix
**Status:** verified
**Branch:** fix/design-skills-installed-state
**Source:** Bombic, 2026-12-18: Impeccable is installed in another project, yet the Design skills card still only says Install.

## The problem

- The card never shows an installed state. 13q left detection out on purpose (13q-D3): the list is a
  shipped constant and `sidebar:state` carries nothing about skills. Seen live: `coolheating` has
  `.cursor/skills/impeccable/SKILL.md`, and its row is the same as before the install.
- The list has three skills. Bombic chose four more (2026-12-18): Taste, Hallmark,
  Emil Design Engineering and Interfaces.

This fix replaces 13q-D3. 13q-D1 (only shipped command text is typed), 13q-D2 (the list itself is
imported, never posted) and the credit rules stay.

## The fix

### The list

Append four entries to `DESIGN_SKILLS`, after the current three, in this order. `id` is the folder
name the skill installs into (it equals the `name:` in its SKILL.md), as for the current three.

| id | name | creators = maintainers | license | githubUrl | installCommand |
|---|---|---|---|---|---|
| `design-taste-frontend` | Taste | Leonxlnx | MIT | `https://github.com/Leonxlnx/taste-skill` | `npx skills add Leonxlnx/taste-skill --skill design-taste-frontend` |
| `hallmark` | Hallmark | Nutlope, Together AI | MIT | `https://github.com/Nutlope/hallmark` | `npx skills add Nutlope/hallmark --skill hallmark` |
| `emil-design-eng` | Emil Design Engineering | Emil Kowalski | MIT | `https://github.com/emilkowalski/skills` | `npx skills add emilkowalski/skills --skill emil-design-eng` |
| `better-ui` | Interfaces | Jakub Krehel | MIT | `https://github.com/jakubkrehel/skills` | `npx skills add jakubkrehel/skills --skill better-ui better-typography better-colors better-layout` |

Interfaces is one row for four skills: its command installs `better-ui`, `better-typography`,
`better-colors` and `better-layout`, and `better-ui` stands for the set in detection.

Summaries, verbatim:

- Taste: `Original websites, landing pages and dashboards, with art direction from your brief. Adds its own check when Claude Code stops.`
- Hallmark: `New pages that look designed, not generated. Also redesigns or audits a page you name.`
- Emil Design Engineering: `Polish and motion: easing, timing, press and hover states, and the small details.`
- Interfaces: `Exact values and checks for typography, color, layout and UI polish. Installs four skills.`

Evidence, 2026-12-18: each repo's LICENSE is MIT; credits come from each repo's `plugin.json` or
LICENSE, and Hallmark's README also says "Made by Together AI". All four commands were run in an
empty folder with the `skills` CLI: each wrote `.agents/skills/<name>/SKILL.md` and linked
`.claude/skills/<name>` to it. Emil and Interfaces install no scripts or hooks.
Taste's SKILL.md has a Claude Code `Stop` hook that runs its own `scripts/gate.mjs` (timeout 600 s),
so its summary says so where the user clicks Install. Hallmark has no hook in its SKILL.md; it tells
the agent to run its bundled Node scripts (theme picker, page linter, screenshots).

The card's note stays as it is.

### Detection

New module `src/host/designSkillStatus.ts` (Node only, no `vscode`) with one production export:

```ts
installedDesignSkills(args: {
	folder: string;
	home: string;
	env: NodeJS.Dict<string>;
	log: (line: string) => void;
}): Promise<string[]>
```

It returns the ids of installed skills in `DESIGN_SKILLS` order. `folder` is always
`trustedFolder()` (the first workspace folder), the same one the install terminal opens in. A skill is
installed when any of these holds:

1. **Project:** `<folder>/<dir>/skills/<id>/SKILL.md` is a file, for `<dir>` in one named constant:
   `.agents`, `.claude`, `.cursor`, `.codex`, `.gemini`, `.github`, `.qwen`, `.opencode`, `.grok`.
2. **User:** `<dir>/skills/<id>/SKILL.md` is a file, for `<dir>` in `~/.agents`, `~/.cursor`, the
   Claude folder (`env.CLAUDE_CONFIG_DIR || ~/.claude`; an empty value counts as unset) and, for every
   other connect agent, the folder of its `AGENT_SPECS[agent].configPath` (so `CODEX_HOME`,
   `GROK_HOME` and the rest are already handled).
3. **Claude Code plugin:** `plugins/installed_plugins.json` in the Claude folder lists it. The real
   file is `{ version: 2, plugins: { "<name>@<marketplace>": [{ scope, projectPath?, installPath,
   version, ... }] } }`. A key whose part before the last `@` is the skill's plugin name counts when one
   of its entries has `scope: "user"`, or a `projectPath` that is the folder. Paths compare as
   `projectKey` (`agentEntries.ts`) of the `realpath` of each side, or of the path itself when
   `realpath` fails. The plugin name is the skill id unless the entry sets the optional `claudePlugin`
   field: Taste `taste-skill`, Emil Design Engineering `emil`, Interfaces `interfaces`.

Rules:

- `stat`, not `lstat`: the `skills` CLI links folders. A dangling link is not installed.
- Only existence is checked; no SKILL.md is read. `installed_plugins.json` is read only if it is a
  regular file. Its zod objects are loose: unknown keys are ignored and each entry is checked on its
  own, so a malformed entry drops only itself.
- It never rejects; whatever cannot be read counts as not installed, and Install stays available.
  ENOENT and ENOTDIR are silent. Any other error, and a `installed_plugins.json` that is not JSON or
  has no `plugins` object, logs one line through `log` with the reason only
  (`readFailureReason`), never file content. It repeats per refresh, as Connect's config lines do.
- `ponytail:` comment for the ceilings. Reads as not installed: a skill only in another agent's
  folder, a Cursor or Codex plugin, an editor extension, a skill in a parent folder of the workspace,
  a folder set by an env variable the editor does not see. Reads as installed: a disabled Claude
  plugin, an unrelated plugin with the same name, Interfaces from `better-ui` alone. Upgrade path: add
  the folder, or list every folder.

### State and refresh

- `SidebarStatus` gets `installedSkills?: readonly string[]`, written by a new
  `setSidebarInstalledSkills`. `sidebar:state` gets a required `installedSkills`: unique ids, 1-32
  characters each, at most 32. `sidebarState` builds it: `[]` before the first read and whenever the
  folder is not trusted, whatever is stored (as `agentRule`). The card ignores an id it does not know.
- `refreshOnce` in `agentConnectView.ts` runs the detection with its other reads, behind the same
  generation guard, so a slow read never overwrites a newer one. The card updates when the sidebar is
  shown, the window gets focus, or the workspace folder changes. After a switch from one trusted
  folder to another, the old marks stay until that folder's read lands (as every other row).
- The install terminal also refreshes it. `installDesignSkill` and `showDesignSkills` both take a
  required `onTerminal: (terminal) => void`, called with each new install terminal. `extension.ts`
  passes `refreshOnTerminalEnd`, a new export of `agentConnectView.ts` that adds the terminal to the
  set Connect uses (`connectTerminals`, renamed `watchedTerminals`). The end of a command in that
  terminal, or closing it, refreshes. The command end needs the editor's terminal shell integration;
  without it the update waits for the terminal to close or the window to get focus (Connect's known
  ceiling).

### What the user sees

- **Card:** an installed row shows a green `Installed` badge (tone `success`, icon `check`) beside the
  license badge, and its button is a ghost **Install again** (accessible name `Install again: <name>`, which starts with the visible label).
  It types the same command: a skill can be installed for one agent or project and wanted in another.
  Any other row is unchanged.
- **Palette** (Vibeboard: Design Skills): an installed skill's `description` is
  `<license> · Installed`. The command awaits its own detection (local `stat` calls, never
  rejects) and then opens; in an untrusted or empty window nothing is marked.

### Must not break

- Text typed into a terminal is only ever a shipped `installCommand`, never run by Vibeboard.
- Every row keeps its credit, license and GitHub link, installed or not.
- The restart hint and Connect's refresh work as before.

## Open questions

None.

## Out of scope

- **Awesome Design MD** (VoltAgent/awesome-design-md): a collection of DESIGN.md files with no
  SKILL.md, so there is nothing to install as a skill or to detect.
- **Awwwards and Jury** (juliobsz/skills), dropped by Bombic 2026-12-18: they build or score whole
  sites, not frames.
- The other skills in the Taste, Emil and Interfaces repos, and UI/UX Pro Max (needs Python, leans on
  web fonts and frameworks).
- Saying which agent or scope has the skill, versions, updates and uninstall.
- A collapsed or shorter card layout for seven rows.

## Build steps

- [x] **1. Detection.** `designSkillStatus.ts`, `claudePlugin` and the four entries.
  Done when: `designSkills.test.ts` expects seven entries, and `designSkillStatus.test.ts` (real temp
  folders) covers: nothing installed; a project install; a linked folder; a dangling link; a user
  install; `CLAUDE_CONFIG_DIR` set, and empty; a folder from `configPath` (`CODEX_HOME`); result order;
  a user plugin by alias (`interfaces@x` marks `better-ui`) in the real v2 shape with extra keys; a
  plugin of this folder through a symlink, and of another project; one malformed entry beside a good
  one; a file that is not JSON (one log line, nothing thrown). `knip --production` stays red until
  step 2 adds the caller.
- [x] **2. State, card and palette.** The message field (and its existing fixtures), the setter, the
  refresh, `onTerminal` on both paths, the badge and Install again, the palette mark.
  Done when: Vitest covers the field (trusted, untrusted, no folder, duplicate id refused), `onTerminal`
  from the command and from the palette pick, and the palette mark. A new `agentConnectView.test.ts`
  ends a command in a watched install terminal and sees `setSidebarInstalledSkills` get the new id, and
  a stale read is dropped. A browser test posts `installedSkills: ['impeccable']`, sees Installed and
  **Install again: Impeccable** on that row only, and the button posts `sidebar:install-skill` with
  `impeccable`.
- [x] **3. Docs.** README (sidebar paragraph and command table), `docs/site/guides/canvas.md`,
  `docs/site/reference/commands.md`, CHANGELOG, rule 05 (its list of host modules with no `vscode`
  import), and `system-map.md` (the Design skills paragraph and `sidebar:state`), with the architecture
  review per `docs/architecture/README.md`. Credit the four skills, describe Installed, and say that
  Taste's skill file carries a Claude Code Stop hook that runs its own check script and that Hallmark's
  runs its bundled scripts.
  Done when: `pnpm verify` is green.

At `/complete`: the Notion 0.5.2 page gets one line, 13q-D3 replaced by this fix (rule 00).

## Verify

Evidence, 2026-12-18, after the audit fixes: `pnpm verify` green (1,781 Vitest), full
`pnpm test:browser` green (507 passed, 290 skipped, `parallel` and `serial` both ran). The three
Cursor checks below are not run yet. Detection run on this machine's real
folders: `coolheating` and `portfolio` give Impeccable and Frontend Design, 1-2 ms each. Card checked
on a screenshot. `pnpm gallery` (optional): 282 passed; the resize-handle shots fail because they open
the panel outside Edit mode, where 0.5.4 hides the handles (F-623, not from this fix).

- `pnpm verify`, then one full `pnpm test:browser` before `/complete`.
- F5 or an installed build, in Cursor:
  1. Open `coolheating`: Impeccable shows Installed. Frontend Design does too (a user-wide Claude plugin).
  2. Open a project where Hallmark is not installed (nor user-wide, nor as a Claude plugin), press
     Install on Hallmark, then Enter. When the command ends, the
     row turns to Installed without a reload.
  3. Delete `.agents/skills/hallmark` (the link in `.claude/skills` now dangles) and refocus the window: the row is back to Install.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":12206,"specSha256":"494884a4e07970824cfa01efb93683edfd06478d05290f4eec1bf811ea6b91d0","branch":"refs/heads/fix/design-skills-installed-state","head":"3d00b79201fb20a4b74aeb6e2b2279820f51176b","baseRef":"refs/heads/main","baseCommit":"3d00b79201fb20a4b74aeb6e2b2279820f51176b","sourceTree":"95a0fea4a907049f97a63ad830b30bade01b713b","landing":"local-merge","absentOptional":[]} -->

## Findings

### design-skills-installed-state/F-624 [P2] closed - Every refresh resolved the project paths of all Claude plugins, also unrelated ones

**File:** src/host/designSkillStatus.ts (claudePlugins)
**Found:** 2026-12-18 by /audit (scope: current; lenses: all) (found by: breaker)
**Why it matters:** `realpath` ran on every entry's `projectPath` before the name check; a path on a stalled drive would hold the whole refresh, on every window focus.
**Suggested fix:** Skip plugins that are not a design skill's before reading their entries.
**Resolution:** Fixed: names are checked first; a test proves an unrelated path is never resolved. Closed 2026-12-18 by a fresh re-review (claude-opus-5-5 medium): the defect is gone, the test fails without the guard, no new finding.

### design-skills-installed-state/F-625 [P3] closed - Detection rules without a test

**File:** src/host/designSkillStatus.test.ts
**Found:** 2026-12-18 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** Dropping the regular-file check, most project folders, `~/.cursor` or the last-`@` rule kept the tests green.
**Suggested fix:** One case each.
**Resolution:** Tests added. P3, no re-review.

### design-skills-installed-state/F-626 [P3] closed - A plugin key with no `@` lost its last character

**File:** src/host/designSkillStatus.ts (claudePlugins)
**Found:** 2026-12-18 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** `hallmarks` matched Hallmark.
**Suggested fix:** Treat it as nameless.
**Resolution:** Fixed with a test. P3, no re-review.

### design-skills-installed-state/F-627 [P3] closed - The read-failure log named the wrong thing and repeated once per skill

**File:** src/host/designSkillStatus.ts (isFile)
**Found:** 2026-12-18 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** An unreadable plugin list logged as a skill folder, and one unreadable skills folder logged seven equal lines.
**Suggested fix:** Name the subject; log a line once per call.
**Resolution:** Fixed with two tests. P3, no re-review.

### design-skills-installed-state/F-628 [P3] closed - A comment and the Runtime map missed the new refresh source

**File:** src/host/sidebarHomeView.ts:25, blueprint/context/system-map.md:124
**Found:** 2026-12-18 by /audit (scope: current; lenses: all) (found by: both)
**Why it matters:** Both described only Connect's terminals and two store writes.
**Suggested fix:** Update both.
**Resolution:** Fixed; architecture review recorded again. P3, no re-review.

### design-skills-installed-state/F-629 [P3] closed - Install lost keyboard focus when its row turned to Installed

**File:** src/webview/sidebar/DesignSkillsCard.svelte
**Found:** 2026-12-18 by /audit (scope: current; lenses: all) (found by: literalist)
**Why it matters:** Two buttons in an if/else: the refresh removed the focused one.
**Suggested fix:** One button with conditional label and variant.
**Resolution:** Fixed; the browser test focuses Install, posts the state and expects focus on Install again. P3, no re-review.

## Try it now

1. Run `pnpm vsix` and install the `.vsix` in Cursor, or press F5. Open a project that has Impeccable, such as `coolheating`.
2. Open the Vibeboard sidebar. Impeccable shows a green Installed badge and Install again.
3. In a project without Hallmark, press Install on Hallmark, then Enter in the terminal. When the command ends, the row turns to Installed.
4. Wrong result: the row still says Install after you click away from the window and back.
