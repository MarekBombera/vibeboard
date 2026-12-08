# Feature: Design skills

**From build-plan:** feature 13q
**Build attempt:** 1
**Status:** verified (approved by Bombic 2026-12-08; built at `/implement` 2026-12-08; `/audit current` dual review 2026-12-08: no P0-P2 in 13q, F-462 to F-465 [P3] fixed and closed, F-466 and F-467 [P3] unverified until the F5 check; F-468 [P2] (a pre-existing 13m browser-test flake) fixed in this branch at Bombic's request by tagging the two tests `@serial`, not re-reviewed. `pnpm verify` green before the F-468 fix. Per Bombic ("fix the flaky test, don't run any new checks and complete"), no check ran after the F-468 fix or after the rebase onto 13n1 (`6ed6dfb`); the rebase conflicts were docs only: CHANGELOG, the system-map header, findings, the overview and `stamp.json`, with the architecture review re-recorded). Completed 2026-12-08.
**Branch:** feature/design-skills
**Source:** LT-11 (Notion "Live-test issues & missing features"); `blueprint/reference/0.5.2-quality-of-life-plan.md` 13q and D13.

## Goal

Vibeboard points users at open-source design skills and credits them in full. Those skills handle design quality inside a frame (spacing, type scale, contrast, real states). The Vibeboard skill covers the canvas, tools and layout only (decided 2026-12-06). The extension ships a fixed list of three skills. It shows them in the sidebar and in a palette command. Install types the skill's own install command into a terminal and never runs it, the same way Connect works. Vibeboard never downloads, bundles or updates a skill.

## In scope

- **The list (D13, decided by Bombic 2026-12-08).** Three entries, in this order. Each field is a verbatim value; `creators` and `maintainers` are arrays.

  | id | name | summary | creators | maintainers | githubUrl | license | installCommand |
  |---|---|---|---|---|---|---|---|
  | `impeccable` | Impeccable | Design vocabulary and review for your agent: polish, critique and audit a design. | Paul Bakaus | Paul Bakaus | `https://github.com/pbakaus/impeccable` | Apache-2.0 | `npx impeccable install` |
  | `frontend-design` | Frontend Design | Distinctive, intentional visual design: aesthetic direction, typography, no templated defaults. | Anthropic | Anthropic | `https://github.com/anthropics/skills/tree/main/skills/frontend-design` | Apache-2.0 | `npx skills add anthropics/skills --skill frontend-design` |
  | `web-design-guidelines` | Web Design Guidelines | Reviews UI against the Web Interface Guidelines: accessibility, interaction and polish. | Vercel | Vercel | `https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines` | MIT | `npx skills add vercel-labs/agent-skills --skill web-design-guidelines` |

  Evidence, checked 2026-12-08 against GitHub and npm. `pbakaus/impeccable` is Apache-2.0, its `package.json` author is Paul Bakaus, and its README install line is `npx impeccable install`. `anthropics/skills` keeps `skills/frontend-design/LICENSE.txt`, which is Apache 2.0. Its README offers only the in-agent `/plugin` install, so this row uses Vercel's `skills` CLI instead (Bombic, 2026-12-08). `vercel-labs/agent-skills` README says `## License` MIT, and its SKILL.md has `author: vercel`. The `skills` CLI is npm `skills`, repo `vercel-labs/skills`, MIT; its README documents `--skill <name>`. Without `--skill`, Vercel's pack would install every skill in it, deploy skills included. Rejected: UI UX Pro Max (large, and its install runs only through Claude's `/plugin`) and Taste Skill (it pushes remote photos and assets, which the frame CSP blocks).
- **Credit everywhere a skill is offered or installed.** Every sidebar row, palette item and install message shows the name, `creditLine` (creators and maintainers), the license and the GitHub link. The link is a link in the sidebar, and its text `githubText` (the URL without `https://`) in the palette item and the install message. The install message also offers an **Open on GitHub** button.
- **Sidebar.** A **Design skills** card below the Connect card, always shown, since the list is static. Each row has the name, license, summary, credit, a **GitHub** link and an **Install** button. A short note sits under the heading.
- **Palette.** **Vibeboard: Design Skills** opens a quick pick of the three skills, each with its credit. Picking one installs it.
- **Install.** It opens a new terminal in the workspace folder every time, named `Vibeboard: Install <name>`. The install command is typed there and not run. Then an info message says to review the command and press Enter, repeats the credit, license and link, and offers **Open on GitHub**.
- **The guard test.** A Vitest test fails when any list entry lacks a name, summary, creator, maintainer, GitHub link, license or install command (LT-11's three credit checks), or when an id repeats.
- README and CHANGELOG `[Unreleased]` name Design skills.

## Out of scope

- Detecting whether a skill is installed, and an "installed" state. Skills land in a different folder for each agent and scope, and the `skills` CLI asks the user which agents to target. Credit on the row does not depend on install state, so an installed skill still shows its credit (13q-D3).
- Running, downloading, bundling, updating or uninstalling a skill. Fetching the list from the network: it is a shipped constant.
- Pinning the installer versions. The typed `npx` commands fetch whatever npm serves that day. The user reviews the command before pressing Enter, and the message says to. Upgrade path: pin versions in `installCommand` (a `ponytail:` comment records this).
- Reusing or tracking install terminals. Each Install opens a new terminal. Connect's terminal tracking exists only to refresh agent status, and skills have no status.
- Choosing agents for the user. The typed command passes no `-a` / `--agent` and no `-g`, so the CLI asks. User-added skills, and a settings surface for the list.
- Any change to the Vibeboard skill (`skills/vibeboard/SKILL.md`), MCP tools, prompts, error codes, both CSPs, the disk layout or the panel.

## Build loop

`workflow.stepReview: feature`: build every step, run each step's checks as you go, and present one review at the end. `checkpointCommits: disabled`: no commits until `/complete`.

**Checks per step.** Every step runs `pnpm test` and `pnpm exec vp check`. Step 4 changes the watched Sidebar text and the Message contract in `blueprint/context/system-map.md`, so `pnpm run check` and `pnpm verify` stay red at the architecture gate until `pnpm architecture:reviewed` records a real review of that change (never a review you did not do; `docs/architecture/README.md`). If the Runtime map changes, `pnpm architecture:render` follows, run locally. Svelte edits follow rule 08: read the Svelte MCP docs before writing, and run `svelte-autofixer` until clean. In Claude Code, delegate them to `svelte-file-editor`. Iterate browser tests narrowly: build the sidebar with `vp build -c vite.sidebar.config.ts`, then `playwright test -c tests/browser sidebar.spec.ts --grep "<test>"`. Run one full `pnpm test:browser` at the end, and `pnpm gallery` once, since the sidebar's look changes.

## Build steps

### Step 1: The shipped list and its guard

- New node-free, DOM-free module `src/webview/sidebar/designSkills.ts`. The sidebar bundle and the host both value-import it, as they do `sidebarMessages.ts`. It exports:
  - `type DesignSkill = { id: string; name: string; summary: string; creators: readonly string[]; maintainers: readonly string[]; githubUrl: string; license: string; installCommand: string }`.
  - `DESIGN_SKILLS: readonly DesignSkill[]`, holding the three In scope entries in that order, values verbatim. A `ponytail:` comment on it says: install commands are unpinned `npx` runs, and the user reviews each before pressing Enter; upgrade path: pin versions.
  - `designSkillById(id: string): DesignSkill | undefined`, which is `DESIGN_SKILLS.find((skill) => skill.id === id)`. `__proto__` or `toString` finds nothing.
  - `creditLine(skill): string`. When `creators` and `maintainers` hold the same names in the same order, it returns `Created and maintained by <creators>`. Otherwise it returns `Created by <creators>; maintained by <maintainers>`. Names are joined with `, `, and neither form ends with a period. Each consumer adds its own punctuation.
  - `githubText(skill): string`, which is `githubUrl` without its `https://` prefix.
- New `src/webview/sidebar/designSkills.test.ts`:
  - Every entry has non-empty trimmed `name`, `summary`, `license` and `installCommand`, at least one non-empty creator and one non-empty maintainer, and a `githubUrl` starting `https://github.com/`.
  - No string in any entry has control characters. Use `hasControlChars` from `src/webview/frame/frameMessages.ts`, the one owner; do not add a second regex.
  - Ids are unique and match `^[a-z0-9-]{1,32}$`.
  - `designSkillById('__proto__')` and `designSkillById('toString')` are `undefined`.
  - `creditLine` returns exactly `Created and maintained by Paul Bakaus` for the shipped Impeccable entry, and exactly `Created by A, B; maintained by C` for a local entry with creators `['A', 'B']` and maintainers `['C']`.
  - `githubText` of Impeccable is `github.com/pbakaus/impeccable`.
- **Done when:** `pnpm test` is green; the probe "delete `creators` from Impeccable in `DESIGN_SKILLS`" fails the test (revert after).

### Step 2: Install command and Design Skills palette command

- `src/host/hostFs.ts`, the folder lookup owner: move `trustedFolder` there from `agentConnectView.ts`, exported, unchanged (`vscode.workspace.isTrusted ? firstWorkspaceFolder() : undefined`). `agentConnectView.ts` imports it. Never add a second copy.
- `src/commands/commandIds.ts`: `DESIGN_SKILLS_COMMAND = 'vibeboard.designSkills'`, and `INSTALL_DESIGN_SKILL_COMMAND = 'vibeboard.installDesignSkill'`, hidden from the palette.
- New `src/commands/designSkills.ts`, the one command file for both. Module-private copy, following the repo's own command-file constants:
  - `NO_TRUSTED_FOLDER_SKILL_MESSAGE = 'Open a trusted folder to install a design skill.'`
  - `TERMINAL_FAILED_MESSAGE = 'Could not open a terminal. Check the Output panel: Vibeboard.'`
- `installDesignSkill({ arg, ports }: { arg: unknown; ports: PanelPorts }): void`:
  1. If `arg` is not a string or `designSkillById(arg)` is `undefined`, call `ports.log('commands.installDesignSkill', new Error('Unknown design skill.'))` once and return.
  2. If `trustedFolder()` is `undefined`, call `void vscode.window.showErrorMessage(NO_TRUSTED_FOLDER_SKILL_MESSAGE)` and return.
  3. In one `try`, call `vscode.window.createTerminal({ name: \`Vibeboard: Install ${skill.name}\`, cwd: folder.uri })`, then `terminal.show()`, then `terminal.sendText(skill.installCommand, false)`. The text is typed and never run, and it is always the shipped constant. On a throw, log `commands.installDesignSkill` and call `void showErrorMessage(TERMINAL_FAILED_MESSAGE)`, then return.
  4. After the `try`, do not await the message. Call `showInformationMessage(\`Typed the ${skill.name} install command in the terminal. Review it, then press Enter to run it. ${creditLine(skill)}. ${skill.license}. ${githubText(skill)}\`, 'Open on GitHub')`.
     - On `'Open on GitHub'`, call `vscode.env.openExternal(vscode.Uri.parse(skill.githubUrl))`. A `false` result is logged, as `getStarted.ts` does.
     - Any rejection in this chain is logged `commands.installDesignSkill` only. It never shows the terminal error, because the command was already typed.
- `showDesignSkills({ ports }: { ports: PanelPorts }): Promise<void>`:
  - It awaits `vscode.window.showQuickPick(items, { placeHolder: 'Install a design skill (typed into a terminal, you press Enter)', matchOnDescription: true, matchOnDetail: true })`.
  - The `items` come from `DESIGN_SKILLS` as `{ label: name, description: license, detail: \`${creditLine(skill)} · ${githubText(skill)} · ${skill.summary}\`, skillId: id }`, typed `vscode.QuickPickItem & { skillId: string }`.
  - A picked item runs `installDesignSkill({ arg: picked.skillId, ports })`. `undefined` (dismissed) does nothing. A rejection is logged `commands.designSkills`.
- `src/extension.ts`, beside `COPY_STARTER_PROMPT_COMMAND`:
  - `vscode.commands.registerCommand(DESIGN_SKILLS_COMMAND, () => showDesignSkills({ ports }))`
  - `vscode.commands.registerCommand(INSTALL_DESIGN_SKILL_COMMAND, (arg: unknown) => { installDesignSkill({ arg, ports }); })`
- `package.json`:
  - `vibeboard.designSkills`: title `Design Skills`, category `Vibeboard`, palette-visible.
  - `vibeboard.installDesignSkill`: title `Install Design Skill`, category `Vibeboard`, with a `commandPalette` entry `"when": "false"`. Its handler still guards `arg`.
- New `src/commands/designSkills.test.ts` (`vi.mock('vscode')`, the repo pattern; fake ports from `src/testing/fake.ts`):
  - A known id in a trusted folder creates one terminal named `Vibeboard: Install Impeccable` with `cwd` set to the folder, and calls `sendText('npx impeccable install', false)` exactly once.
  - The info message contains `Created and maintained by Paul Bakaus`, `Apache-2.0` and `github.com/pbakaus/impeccable`. Choosing `Open on GitHub` calls `openExternal` with the URL.
  - An unknown id, `'__proto__'` and a non-string each log once and create no terminal.
  - No folder, and an untrusted window, each show `Open a trusted folder to install a design skill.` and create no terminal.
  - `createTerminal` throwing shows `TERMINAL_FAILED_MESSAGE` once. An info-message rejection only logs, with no error message.
  - `showDesignSkills` passes three items in list order with the fields above, and installs the picked item's skill. `undefined` creates no terminal.
- **Done when:** the test is green and `agentConnect`'s tests still pass after the `trustedFolder` move.

### Step 3: Card primitive, sidebar Design skills card and `sidebar:install-skill`

- New primitive `src/webview/ui/Card.svelte`, the one sidebar card look. Rule 08: a look lives in its primitive, and a primitive is added when a second surface uses it.
  - Props: `heading: string`, `headingId: string`, and a `children` snippet.
  - It renders `<section class="card" aria-labelledby={headingId}>`, then `<h2 id={headingId} class="heading">{heading}</h2>`, then the children.
  - It takes AgentCard's `.card` and `.heading` rules unchanged: padding, border, radius, `--cd-bg-card`, and the heading's font.
- `src/webview/sidebar/AgentCard.svelte` moves onto `Card`, keeping its heading text and `aria-labelledby` name. Its `.card` and `.heading` rules go. Its `.rows`, `.row` and other row rules stay, since they are row layout. The existing sidebar browser tests prove its look is unchanged.
- `src/webview/sidebar/sidebarMessages.ts`: `sidebarActionSchema` gains `z.strictObject({ type: z.literal('sidebar:install-skill'), skill: z.string().check(z.minLength(1), z.maxLength(32)) })`.
- `src/host/sidebarHome.ts`: `actionCommand` now returns `{ command: string; args: readonly unknown[] } | undefined`. Every existing case returns `{ command: <same command>, args: [] }`. The new case `sidebar:install-skill` returns `{ command: INSTALL_DESIGN_SKILL_COMMAND, args: [skill.id] }` when `designSkillById(action.skill)` finds the skill, and `undefined` otherwise. That covers an unknown id, `__proto__`, and one that fails the id charset, such as `Impeccable`.
- `src/host/sidebarHomeView.ts`: `handleSidebarMessage` runs `executeCommand(result.command, ...result.args)`. For `undefined`, it logs with scope `sidebar.message` (unchanged) and the text `Unknown agent or skill in sidebar action.`
- New view `src/webview/sidebar/DesignSkillsCard.svelte`, with props `skills: readonly DesignSkill[]` and `onInstall: (id: string) => void`, inside `<Card heading="Design skills" headingId="design-skills-heading">`:
  - A note: `These skills shape design quality inside a frame. Install types the skill's command in a terminal, and you press Enter. Vibeboard never downloads or bundles them.`
  - A `<ul>` with one `<li>` per skill:
    - the name as the label, then a `Badge` (tone `neutral`) with the license;
    - the summary as a note;
    - `creditLine(skill)` as a note;
    - actions: a `Link` to `githubUrl` (text `GitHub`, `aria-label="{name} on GitHub"`) and a `Button` (`secondary`, `sm`, text `Install`, `aria-label="Install {name}"`) that calls `onInstall(skill.id)`.
  - Its scoped style holds row layout only. It copies AgentCard's `.rows`, `.row`, `.label`, `.actions` and `.note` layout rules. That copy is layout, and rule 08 lets components hold their own layout.
  - Every string renders as text, never `{@html}`. There is no `style=` attribute (sidebar CSP).
- `src/webview/sidebar/Sidebar.svelte` renders `<DesignSkillsCard skills={DESIGN_SKILLS} onInstall={(skill) => bridge.post({ type: 'sidebar:install-skill', skill })} />` after the AgentCard block and before the footer. The card renders before any `sidebar:state` arrives, since it needs none. The gallery's `loading` state (`tests/browser/gallery/states/sidebar.ts`) therefore shows it too, and that state file needs no change.
- Tests:
  - `sidebarMessages.test.ts` accepts a valid `sidebar:install-skill`, and rejects an empty `skill`, a 33-char `skill` and an extra key.
  - `sidebarHome.test.ts`: every existing `assert.equal(actionCommand(...), COMMAND)` becomes `assert.deepEqual(actionCommand(...), { command: COMMAND, args: [] })`. Each of the three ids maps to `{ command: INSTALL_DESIGN_SKILL_COMMAND, args: [id] }`. `'__proto__'`, `'Impeccable'` and an unknown id map to `undefined`.
  - `sidebarHomeView.test.ts`: the `executeCommand` mock records `[command, ...args]`. A valid `sidebar:install-skill` `{ skill: 'impeccable' }` records `[INSTALL_DESIGN_SKILL_COMMAND, 'impeccable']`. An unknown skill records nothing and logs once with scope `sidebar.message`.
  - `tests/browser/harness.ts` gains `sidebarSkillsCard(page)`, the region named `Design skills`, beside `sidebarCard`.
  - `tests/browser/sidebar.spec.ts`, a new test, scoped to `sidebarSkillsCard`:
    - It shows three rows with each name, license, credit line and a GitHub link whose `href` is the entry's `githubUrl`.
    - Clicking `Install Impeccable` posts exactly `{ type: 'sidebar:install-skill', skill: 'impeccable' }`.
    - The card is visible before any state is posted.
    - The existing `afterEach` CSP check passes.
- **Done when:** the Vitest and browser tests are green, the `svelte-autofixer` runs are clean on all three Svelte files, `theme.test.ts` passes, and `pnpm gallery` shows the card in both themes with no new WCAG contrast failure and AgentCard looking as before.

### Step 4: Map, docs and rule catalogs

- `blueprint/context/system-map.md`:
  - The Sidebar text names the Design skills card, `sidebar:install-skill` and the hidden `vibeboard.installDesignSkill`, with these outcomes: typed, never run; no trusted folder refused; an unknown skill logged `sidebar.message`, nothing run.
  - The Message contract gains the row `sidebar → host | sidebar:install-skill | {skill}`.
  - The Runtime map's Sidebar → Cmds edge names it.
  - Add a new "Last verified against code" line for 13q.
  - Run `pnpm architecture:reviewed` after a real review, and `pnpm architecture:render` locally if the Runtime map changed.
- `.claude/rules/02-mcp-webview.md` item 6: "the seven sidebar → host actions" becomes eight, and "the other six" becomes "the other seven", naming `sidebar:install-skill`.
- `.claude/rules/05-single-job.md` host catalog:
  - `hostFs.ts` also owns `trustedFolder`.
  - Add `src/commands/designSkills.ts`, with `installDesignSkill` (typed, never run) and the palette list `showDesignSkills`.
  - `sidebarHome.ts`'s `actionCommand` now returns a command and its args.
- `.claude/rules/08-svelte-chrome.md` catalog:
  - Pure rules: `sidebar/designSkills.ts` (the one shipped list `DESIGN_SKILLS`, `designSkillById`, the one credit text `creditLine`, `githubText`).
  - Views: `sidebar/DesignSkillsCard`.
  - Design system: `Card.svelte`, every sidebar card (section, heading, card look).
- README: the Sidebar section gets a Design skills paragraph, and Commands gets `Vibeboard: Design Skills`. Both name the three skills with their credit and license.
- CHANGELOG `[Unreleased]`: one line. Design skills in the sidebar and **Vibeboard: Design Skills** list Impeccable, Frontend Design and Web Design Guidelines with full credit. Install types each skill's own command in a terminal for you to run.
- **Done when:** `pnpm verify` is green after the recorded architecture review, and `scripts/check-agent-rules.mjs` passes.

## Files / areas

- New:
  - `src/webview/sidebar/designSkills.ts` and its test
  - `src/commands/designSkills.ts` and its test
  - `src/webview/sidebar/DesignSkillsCard.svelte`
  - `src/webview/ui/Card.svelte`
- Changed:
  - Host and commands: `src/host/hostFs.ts`, `src/host/agentConnectView.ts`, `src/commands/commandIds.ts`, `src/extension.ts`, `package.json`, `src/host/sidebarHome.ts` and its test, `src/host/sidebarHomeView.ts` and its test.
  - Sidebar: `src/webview/sidebar/sidebarMessages.ts` and its test, `src/webview/sidebar/AgentCard.svelte`, `src/webview/sidebar/Sidebar.svelte`.
  - Browser tests: `tests/browser/harness.ts`, `tests/browser/sidebar.spec.ts`.
  - Map and docs: `blueprint/context/system-map.md`, `docs/architecture/` (generated by the scripts only), `README.md`, `CHANGELOG.md`.
  - Rules: `.claude/rules/02-mcp-webview.md`, `.claude/rules/05-single-job.md`, `.claude/rules/08-svelte-chrome.md`.
- No overlap with 13n1, which is active in the main checkout: 13n1 touches the panel's edit, keys, inspector and disk-edit files, and none of these. Both edit `build-plan.md`, `CHANGELOG.md`, the rule catalogs and the spec files, so they land one at a time and the second rebases.

## Data / contracts

- **New sidebar → host action** `sidebar:install-skill` `{ skill: string (1-32) }`, strict, fire-and-forget, with no request id and no answer, like `sidebar:connect`.
  - Malformed: dropped, and logged `sidebar.message` with the zod issue as `cause`.
  - A skill that is not in `DESIGN_SKILLS`, including a wrong charset: logged `sidebar.message` (`Unknown agent or skill in sidebar action.`), nothing runs.
  - Otherwise `executeCommand('vibeboard.installDesignSkill', id)`.
- **Hidden command** `vibeboard.installDesignSkill(id)`: the outcomes are in Step 2. The typed text is always `DESIGN_SKILLS[i].installCommand`, never taken from a message (13q-D1).
- **Palette command** `vibeboard.designSkills`: a quick pick. It writes nothing to disk and sends no message.
- **`actionCommand`** (internal) now returns `{ command, args }`.
- No `sidebar:state` change: the list is a shipped constant that both bundles import (13q-D2). No disk, MCP, CSP or panel message change.

## Testing

- Vitest:
  - `src/webview/sidebar/designSkills.test.ts`: the list guard, `creditLine` and `githubText`.
  - `src/commands/designSkills.test.ts`: install outcomes and the quick pick.
  - `sidebarMessages.test.ts`, `sidebarHome.test.ts` and `sidebarHomeView.test.ts`.
  - `agentConnect`'s tests, unchanged, after the `trustedFolder` move.
- Browser: one new `sidebar.spec.ts` test, under the sidebar CSP check. The existing sidebar tests cover AgentCard on `Card`.
- Probes, three at most:
  - Delete `creators` from a shipped entry: `designSkills.test.ts` must fail.
  - Pass `true` to `sendText`: `src/commands/designSkills.test.ts` must fail.
  - Map an unknown skill to the install command: `sidebarHome.test.ts` must fail.
- Manual F5 checks (Cursor), batched:
  - The sidebar card in a dark and a light theme, and AgentCard unchanged.
  - Install from the sidebar and from the palette: the terminal opens in the folder with the command typed, nothing runs, and the info message shows credit, license and link with an Open on GitHub button that opens the repo.
  - Pressing Enter in the terminal runs the skill's installer. That is the user's action, recorded only as a smoke test.

## Build notes (implement)

- Steps 1-4 built on 2026-12-08. The host and TS side and the Svelte side were built by two subagents in parallel. The lead did the docs, rules, map, the architecture review and the gates.
- Deviations:
  - DesignSkillsCard wraps the license `Badge` in AgentCard's `.status` span, so a wrapped badge stays right-aligned.
  - The existing sidebar Tab-order test now also walks the six new stops (each skill's GitHub link, then Install).
  - `creditLine` compares the names one by one, not as joined strings.
  - The info-message chain is wrapped in `Promise.resolve` so a Thenable rejection is caught.
  - A declined `openExternal` is logged only, with no error message, because the command is already typed.
- Architecture: the Runtime map edge label and the Message contract changed. `docs/architecture/diagram.json` is unchanged, since the Sidebar node already says each button runs a command. `pnpm architecture:reviewed` recorded the review, and `node scripts/check-architecture.mjs` passes.
- Gates:
  - `pnpm verify`: green, 110 test files passed, 1438 tests passed, 36 skipped.
  - `pnpm exec vp check`: clean.
  - Probes: three, each failing its target test (credit guard, `sendText(true)`, unknown skill mapping).
  - `pnpm gallery`: 278 passed, contrast dark and light passed.
  - `pnpm test:browser`: two full runs, each with one failure in a different 13m test in `tests/browser/deleteElement.spec.ts` ("spamming cd:ready", then "blob: self-navigation"). `deleteElement.spec.ts` alone passes 19 of 19, "spamming cd:ready" passes 3 of 3 with `--repeat-each 3`, and the serial project with `--no-deps` passes 4 of 4. The second full run's parallel project otherwise passed 391. 13q touches no panel or frame code, so this is a pre-existing load flake in 13m's spec.

## Notes for the AI

- **Decisions.**
  - 13q-D1: the install text is a shipped constant, never taken from a message. An arbitrary command must never reach a terminal.
  - 13q-D2: the list is imported by the sidebar, not posted. It is static, so `sidebar:state` stays as it is.
  - 13q-D3: there is no installed-state detection.
  - 13q-D4: the Anthropic and Vercel rows install through Vercel's `skills` CLI with `--skill`, Bombic 2026-12-08.
  - 13q-D5: the palette uses plain `showQuickPick`. It has no item button, and the GitHub path in `detail` plus the install message's button carry the link.
  - 13q-D6: `Card.svelte` holds the card look. Row layout stays in each card.
- The credit names must stay as listed. They are what each repo says about itself (package author, SKILL.md metadata, org). Do not "improve" them.
- `actionCommand`'s return shape changes, so grep every caller and test of `actionCommand` and update them all in Step 3.
- The terminal opens in the folder because `npx impeccable install` says "from your project root" and `npx skills add` installs into the project by default.
- Reuse `trustedFolder` (moved to `hostFs.ts`), `hasControlChars`, the sidebar's `Link`, `Button` and `Badge`. Never add a twin.
- Update the Notion 0.5.2 page at `/complete`: D13 decided, and the list.

## Findings

### 13q/F-462 [P3] closed - A declined Open on GitHub is logged, but no test proves it

**File:** src/commands/designSkills.ts:56 (`if (!opened) { ports.log(...) }`)
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** the log for a `false` from `openExternal` could be dropped without any test failing, because the mock always resolved `true`.
**Suggested fix:** one test with `openExternal` resolving `false`: one `commands.installDesignSkill` log, and no error message.
**Resolution:** Fixed 2026-12-08: `src/commands/designSkills.test.ts` gains `openedResult` on the mock and the test "a declined Open on GitHub only logs: the command was already typed" (10 of 10 pass). P3, no re-review.

### 13q/F-463 [P3] closed - DesignSkillsCard hardcodes its heading id while AgentCard uses `$props.id()`

**File:** src/webview/sidebar/DesignSkillsCard.svelte:17
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: breaker)
**Why it matters:** a fixed `design-skills-heading` id breaks `aria-labelledby` if the card is ever rendered twice, and it differs from the AgentCard pattern. The spec named the fixed id.
**Suggested fix:** `const headingId = $props.id();` and `<Card heading="Design skills" {headingId}>`.
**Resolution:** Fixed 2026-12-08 as suggested. `svelte-autofixer` is clean, and `sidebar.spec.ts` passes 13 of 13 (the region is still named "Design skills"). P3, no re-review.

### 13q/F-464 [P3] closed - The system-map Sidebar paragraph has an orphan line and an over-long line after the 13q edit

**File:** blueprint/context/system-map.md:150-163
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** the map is read by agents and humans. "Sidebar actions" sat alone on a line, and one line ran to 157 columns.
**Suggested fix:** re-wrap the paragraph to 100 columns, then record the review again.
**Resolution:** Fixed 2026-12-08: re-wrapped lines 150-163 (wording unchanged), and recorded the review with `pnpm architecture:reviewed`. `check-architecture.mjs` passes. P3, no re-review.

### 13q/F-465 [P3] closed - Stray blank line splits the relative imports in sidebar.spec.ts

**File:** tests/browser/sidebar.spec.ts:3-5
**Found:** 2026-12-08 by /audit (scope: current; lens: all) (found by: literalist)
**Why it matters:** style drift: two relative imports in two groups.
**Suggested fix:** join them into one group.
**Resolution:** Fixed 2026-12-08. `vp check` is clean, and `sidebar.spec.ts` passes 13 of 13. P3, no re-review.
