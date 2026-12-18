# Fix: Design skills show when they are installed, and four more skills - Overview for review

Source of truth: `blueprint/history/fixes/design-skills-installed-state.md`. This file is the steering summary, not the build spec.

## TL;DR

The Design skills card says **Installed** when a skill is already there, for this project or for your
user. The list grows from three to seven: Taste, Hallmark, Emil Design
Engineering and Interfaces (one row, four skills by Jakub Krehel).

## Key loop

Planned (this fix), on top of the shipped 13q flow:

```mermaid
sequenceDiagram
  participant U as User
  participant S as Sidebar webview
  participant H as Extension host
  participant T as Terminal
  participant D as Disk (project, home)
  Note over H: refreshOnce: sidebar shown, window focus, folder change, watched terminal command ended or closed
  alt trusted folder
    H->>D: installedDesignSkills: stat skills/<id>/SKILL.md, read installed_plugins.json
    D-->>H: installed ids (unreadable counts as not installed, logged unless just absent)
    alt a newer refresh started
      H->>H: drop the result
    else
      H->>S: sidebar:state { ..., installedSkills: string[] }
    end
  else untrusted or no folder
    H->>S: sidebar:state { ..., installedSkills: [] } (sidebarState masks the stored ids)
  end
  S->>H: sidebar:ready (view loaded or reloaded)
  H->>S: sidebar:state (whole state again)
  alt Install or Install again on the card
    U->>S: click
    S->>H: sidebar:install-skill { skill }
    Note over H: malformed message or unknown id: logged sidebar.message, nothing runs
  else palette, Vibeboard: Design Skills
    U->>H: command
    H->>D: installedDesignSkills (trusted folder only)
    H-->>U: quick pick, installed ones marked
    U->>H: pick
  end
  alt no trusted folder
    H-->>U: error message, no terminal
  else
    H->>T: createTerminal, onTerminal (watched), sendText(installCommand, false)
    U->>T: Enter
    T-->>H: command ended (shell integration) or terminal closed: refreshOnce
  end
```

## What you will see

- Installed row: green **Installed** badge and a quiet **Install again** button.
- Seven rows instead of three.
- The palette list marks installed skills too.
- Taste's description says it adds its own check when Claude Code stops.

## Decisions locked

- Detection replaces 13q-D3 ("no installed state").
- One state only: it does not say which agent or scope has the skill.
- A Claude Code plugin counts as installed.
- Interfaces counts as installed when its `better-ui` skill is there.
- When detection is unsure, the row says Install, and a real read error is logged.
- Without terminal shell integration the row updates when the terminal closes or the window gets focus.

## Out of scope

Awwwards and Jury (whole sites, not frames), Awesome Design MD (no skill file), UI/UX Pro Max, versions, updates, uninstall, a shorter card.

## Your actions

- Check it once in Cursor with `coolheating` open (steps in the spec's Verify).

## Done means

Verify green (1,781 Vitest), full browser suite green (507), dual audit with every finding closed. The
three Cursor checks are still yours to run.
