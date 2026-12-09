# Keyboard-only audit (13o) - Overview for review

Source of truth: `blueprint/history/features/13o-keyboard-only-audit.md`. This file is the steering summary, not the build spec.

## TL;DR

Every 0.5.2 panel and sidebar flow now has a browser test that does it with the keyboard alone. The audit found no gap: every control is reachable and runs, and no step drops focus to the page body. The one missing keyboard path, **Copy Frame Reference** (right-click only), is now in the Command Palette.

## Flow

```mermaid
flowchart LR
  J["8 journeys<br/>(keys only)"] --> G{"gap?"}
  G -->|"no (all 8)"| R["Gap log: none"]
  G -->|"would need a new key"| Q["ask Bombic (none arose)"]
  P["Palette: Copy Frame Reference"] --> S{"user-selected frame<br/>on the open page?"}
  S -->|yes| C["copy + name it"]
  S -->|no| I["'Select a frame first'"]
```

## What you will see

- **Command Palette, panel active:** `Vibeboard: Copy Frame Reference` copies the frame you last selected (Enter or a click on its title): `Copied reference to frame "Pricing v3".` The right-click menu now says the same.
- With nothing selected, or a frame the Agent chose: "Select a frame first: press Enter on its title, then run Copy Frame Reference again."
- Nothing else on screen changed.

## Decisions locked

- **No new keys.** A gap that needed one would have gone to Bombic; none did.
- **Pages menu rows use arrows, not Tab** (13g1's roving stop). The audit counts that as reachable.
- **The guard is a tripwire.** The journeys fail if a pointer, direct-focus or locator-action call is added, or the harness is imported another way.
- **The palette copies only a user-set frame.** An Agent-set active frame never counts as "selected".

## Out of scope

- Screen readers (no VoiceOver or NVDA pass), visuals and copy, and the design's own keyboard inside an Interact frame.
- Re-testing key-table rows (`keyboard.spec.ts` owns them).

## Glossary

| Term | Why it exists |
| ---- | ------------- |
| Journey | One surface walked end to end with keys only (J1-J8). |
| Stop | The stage's one Tab stop: the focused frame's title. |
| Guard | A test that reads the journey file and fails on any mouse or focus shortcut. |
| User-set frame | The active frame when you picked it, not when the Agent did. |

## Your actions

- The spec's F5 checklist (8 checks in Cursor), mainly: Copy Frame Reference from the palette after Enter on a title; Shift+F10 on a title on Windows or Linux; the zoom select, Pages tree, Go to and walkthrough by keyboard.

## Done means

J1-J8 and the guard pass in `pnpm test:browser`. The seven Copy Frame Reference cases pass in Vitest. `pnpm verify` is green. Audit findings F-497..F-500 are closed.
