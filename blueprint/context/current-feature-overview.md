# Docs staleness pass - Overview for review

Source of truth: `blueprint/history/fixes/docs-staleness-pass.md`. This file is the steering summary, not the build spec.

## TL;DR

A 30 Nov audit found 31 places where docs, the agent skill, rules or blueprint files no longer matched the shipped code. This fix makes them match, bumps the version to 0.5.0 and deletes the stale local `notes.md`. No product behaviour changed.

## What you will see

- The agent skill lists the real optional arguments (`viewport`, `title`, `baseHash`) and says `read_artboard` returns `hash`. It says a placed frame is renamed with `place_frame({ id, label })`, not `title`.
- Clearer skill guidance for the caps that need the user (100 pages, a full thread), `NO_WORKSPACE`, the panel-open flag, and page tools moving the user's panel. Fewer repeated lines, so fewer tokens per chat.
- Two error messages read right: export with no artboards ("Create an artboard first (your agent does this with `set_artboard`)") and the wrong-page comment (`open_page({ pageId: "page-2" })`).
- `pnpm vsix` writes `vibeboard-0.5.0.vsix`. The CHANGELOG has 0.2–0.5.0 entries and an upgrade note for hand-added MCP server paths.
- Rules and blueprint context match the code (MCP registration, queue, lock, panel-open triggers, parser files, F5 compile).

## Review

- Dual audit (Opus 5.5 breaker, Sonnet 5.5 literalist) raised F-38 to F-46 (one P2, eight P3). All fixed and closed after two re-review rounds.
- `pnpm verify` green: 1012 tests.

## Out of scope

The new roadmap (0.5.1 Front door, 0.6 Codebase-first) in the build plan, project plan and rule 00. That comes with the 0.5.1 `/feature`.

## Done means

Every doc, rule and skill line the audit named matches the code, and `pnpm verify` passes.
