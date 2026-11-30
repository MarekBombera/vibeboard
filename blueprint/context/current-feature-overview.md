# Architecture diagram - Overview for review

Source of truth: `blueprint/history/features/11h-architecture-diagram.md`. This file is the steering summary, not the build spec.

## TL;DR

`docs/architecture/architecture.html` is one interactive diagram of the running system, rendered
by [Archify](https://github.com/tt-a1i/archify) from `docs/architecture/diagram.json`. Open it
from disk. It cannot quietly fall behind: tests tie the Runtime map to the code, and a gate in
`pnpm verify` ties the diagram to the Runtime map.

## What you will see

- The page: Agent, MCP tools, the extension host, the webview, the disk and the User, with a card
  and code links per box, in dark and light.
- `pnpm architecture:render` rebuilds the page (about 30 s, needs GitHub access and Chrome).
- `pnpm architecture:reviewed` records that you checked the diagram against a changed map section.
- `pnpm verify` fails, naming the fix, when the diagram is behind.

## Data flow

Tooling only: no runtime message, call or disk write of the extension changed.

```mermaid
flowchart LR
  Code["shipped code under src/"] -->|"tests: message, tool and identifier names must match"| Map["system-map.md, Runtime map"]
  Map -->|"gate: nodes, edges both ways, regions, watched sections"| Gate["scripts/check-architecture.mjs in pnpm verify"]
  Src["diagram.json + doc-map.json (authored)"] --> Gate
  Src -->|"pnpm architecture:render, Archify at a pinned commit"| Html["architecture.html + stamp.json"]
  Html -->|"hash, every diagram text present"| Gate
  Code -->|"cited files exist and hold the named symbol"| Gate
  Gate -->|"exit 1 names the fix"| Dev["you or the agent"]
```

## Architecture decisions

- The diagram mirrors the Runtime map, not the code directly. The map owns every fact; tests keep
  the map's names true to the code.
- Archify is not a dependency. It is fetched at a pinned commit into a temp folder for a render
  and deleted. It never runs in the gate, in Verify, in CI or in the extension.
- The gate is offline and takes about 60 ms.
- Hashing every cited file was rejected: most commits touch one, so reviews would be recorded
  without reading.

## Decisions locked

- One diagram, no drill-down pages; read as a local file only (Bombic, 2026-11-30).
- Watched sections: the Runtime map and the Message contract. Never the whole file.
- A first render records no review; recording one is a separate, deliberate command.

## Out of scope

Drill-down pages, a README image, hosting, anything in the panel or the `.vsix`, any new
dependency, any change to shipped code.

## Glossary

| Term | Why it exists |
| --- | --- |
| Runtime map | The Mermaid chart in `system-map.md` that owns the facts the diagram shows |
| `doc-map.json` | Says which map sections are watched and which diagram box draws which map node |
| `stamp.json` | Hashes that prove the page matches its source and which map text was last reviewed |
| Watched section | A map section whose change fails Verify until the diagram is reviewed against it |
| `notDrawn` | A map edge left off the picture on purpose, with the reason |

## Your actions

- When the gate fails after a map change: look at the diagram, edit `diagram.json` and render if
  it no longer matches, then `pnpm architecture:reviewed`. Never record a review you did not do.
- Two things no check catches: a review recorded without looking, and a flow that changes while
  every name stays the same.

## Done means

`pnpm verify` green with the gate in it (1012 tests); eleven audit findings closed by fresh
reviewers; every gate check has a test that fails when the check is removed.
