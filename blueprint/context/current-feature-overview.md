# Design skills (13q) - Overview for review

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13q-design-skills.md`. This file is the steering summary, not the build spec. Shipped 2026-12-08 on top of 13n1 (`6ed6dfb`).

## TL;DR

Vibeboard now points users at three open-source design skills and credits each in full. Those skills handle design quality inside a frame. The Vibeboard skill keeps the canvas, tools and layout. Install types the skill's own command into a terminal, and you press Enter. Vibeboard never downloads, bundles or updates a skill.

## What you will see

- **Sidebar:** a **Design skills** card under the Connect card. Each row shows the name, license, summary, who created and maintains it, a **GitHub** link and **Install**.
- **Palette:** **Vibeboard: Design Skills** lists the same three skills with their credit, license and GitHub path. Picking one installs it.
- **Install:** a new terminal named `Vibeboard: Install <skill>` opens in your project with the command typed in. A message asks you to review it and press Enter, repeats the credit, license and link, and offers **Open on GitHub**.

| Skill | By | License | Typed command |
|---|---|---|---|
| Impeccable | Paul Bakaus | Apache-2.0 | `npx impeccable install` |
| Frontend Design | Anthropic | Apache-2.0 | `npx skills add anthropics/skills --skill frontend-design` |
| Web Design Guidelines | Vercel | MIT | `npx skills add vercel-labs/agent-skills --skill web-design-guidelines` |

## Data flow

```mermaid
flowchart LR
  User(["User"])
  Sidebar["Sidebar webview<br/>DesignSkillsCard"]
  Host["Extension host<br/>handleSidebarMessage, actionCommand"]
  Cmd["vibeboard.installDesignSkill<br/>(hidden)"]
  Pick["Vibeboard: Design Skills<br/>showQuickPick"]
  Term["Terminal in the workspace folder"]
  Gh["GitHub page"]

  User -->|"clicks Install"| Sidebar
  Sidebar -->|"sidebar:install-skill {skill}"| Host
  Host -->|"malformed: dropped, logged sidebar.message"| Host
  Host -->|"unknown skill: logged sidebar.message, nothing runs"| Host
  Host -->|"executeCommand with the skill id"| Cmd
  User -->|"runs the palette command, picks a skill"| Pick
  Pick -->|"installDesignSkill with the picked skillId. Dismissed: nothing"| Cmd
  Cmd -->|"no trusted folder: error message, no terminal"| User
  Cmd -->|"createTerminal, sendText(shipped command, false): typed, not run. A throw: error message"| Term
  Cmd -->|"info message: review, credit, license, link, Open on GitHub. A failure: logged only"| User
  User -->|"clicks a GitHub link, or Open on GitHub"| Gh
  User -->|"presses Enter"| Term
```

The list is a constant that both the sidebar and the host import, so `sidebar:state` does not change. The typed text always comes from that constant, never from a message.

## Decisions locked

- **D13 (Bombic, 2026-12-08):** Impeccable, Anthropic frontend-design and Vercel web-design-guidelines. UI UX Pro Max and Taste Skill were rejected.
- **13q-D1:** only shipped command text ever reaches a terminal.
- **13q-D2:** the list is imported by the sidebar, not posted.
- **13q-D3:** there is no installed-state detection, and credit shows regardless.
- **13q-D4 (Bombic):** Anthropic and Vercel install through Vercel's `skills` CLI with `--skill`.
- **13q-D5:** the palette is a plain quick pick.
- **13q-D6:** a shared `Card` primitive holds the card look, and the Connect card uses it too.

## Out of scope

Detecting installed skills; running, bundling, updating or removing a skill; pinning installer versions; reusing install terminals; choosing agents for you; any MCP, Vibeboard skill, CSP, disk or panel change.

## Your actions

- F5 in Cursor:
  - Check the card in light and dark, and that the Connect card looks unchanged.
  - Install from the sidebar and from the palette: the command is typed and nothing runs, and the message is readable (F-467).
  - Optionally check `npx` under Windows PowerShell (F-466).
- Run one full `pnpm test:browser` to confirm the F-468 `@serial` fix.
- Run `pnpm verify` on `main`: no check ran after the rebase onto 13n1.

## Done means

The three skills show with full credit in the sidebar and the palette. Install only types. The credit guard test fails on a missing field.
