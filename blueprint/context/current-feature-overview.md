# 14d2c Guide sections and shorter descriptions - Overview for review

Source of truth: `blueprint/history/features/14d2c-guide-sections-and-shorter-descriptions.md`. This file is the steering summary, not the build spec.

## TL;DR

Every agent session now pays 1,066 fewer prefix characters: `tools/list` went from 27,833 to 26,662 (−1,171) while the instructions grew 105 for the end marker and section names. Agents can fetch just the `edit` or `comments` workflow, can tell the guide arrived whole (`End of guide.`), and `resolve_comment` answers in 105 characters instead of 618.

## Key loop

```mermaid
sequenceDiagram
    participant A as Agent
    participant S as MCP server (dist/mcp.js)
    participant D as .vibeboard/ on disk
    Note over A,S: initialize: instructions = SKILL.md body, ending "End of guide."
    A->>S: tools/list (shorter get_comment, edit_artboard)
    A->>S: get_guide({ section: 'edit' | 'comments' }), only when the end marker is missing
    S-->>A: that ### subsection, from memory, no disk read
    A->>S: resolve_comment({ id, note })
    S->>D: comments.json write (unchanged)
    S-->>A: { id, status, page }
```

## What you will see

| Measure | Before (14d2b) | After |
| --- | --- | --- |
| `tools/list` | 27,833 | 26,662 |
| `get_comment` description | 1,120 | 548 |
| `edit_artboard` description / schema | 1,054 / 1,784 | 550 / 1,499 |
| `resolve_comment` result (fixture) | 618 | 105 |
| Essentials end (cap 3,520) | 3,517 | 3,515 |

- `edit_artboard`'s `resolveError` now opens with "The edit is saved ..." so a lock's "Retry in a moment" never reads as "repeat the edit" (audit F-487).

## Decisions locked

- A `###` section ends at the next `###` or `##`; `edit` and `comments` are subsets of `workflows`.
- Descriptions keep every contract fact, said once; procedures live in the guide.
- Disk `resolveComment` unchanged; only the MCP result shrank (CHANGELOG notes the breaking shape).

## Out of scope

14e merges and other result trims, the Essentials cap, shared schema pieces, tool order or names, any client-specific path.

## Glossary

| Term | Why it exists |
| --- | --- |
| Essentials | The guide's opening part that must survive clients that cut long instructions (cap 3,520). |
| End marker | `End of guide.` as the last line, so an agent can tell the guide was not cut. |
| Static report | Free benchmark mode that measures prefix and ideal-path sizes without running an agent. |

## Your actions

- Grok `initialize` probe (one `grok` call): not run; needs your yes.
- Paid 22-run rerun: not run; needs your separate yes.
- Notion 0.5.3 page: record this shipped result.

## Done means

`pnpm verify` green (1,555 tests), the static report shows the numbers above, and the audit's three P3 findings are closed.
