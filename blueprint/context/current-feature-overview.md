# 14d Comments carry the source - Overview for review

Source of truth: `blueprint/history/features/14d-comments-carry-the-source.md`. This file is the steering summary, not the build spec.

## TL;DR

Fixing a comment needs no read. `get_comment` now hands the agent the commented element's exact markup from the file (`source`), how often that text occurs there (`sourceCount`) and which of those copies is the target (`sourceOccurrence`). With one copy the agent pastes `source` into `edit_artboard` as the `find` and resolves: no read, no search. Measured: Claude output −49%, Grok output −44% against the 0.5.2 baseline; against the previous round (14b), output alone dropped about 25% for both.

## What you will see

- Nothing changes in the panel.
- An agent fixing a comment on a button, link or line of text goes `get_comment`, `edit_artboard`, `resolve_comment`.
- Whole-frame comments, containers (an element holding other elements), changed or script-made targets, misnested HTML the browser repaired, and markup over 2000 characters get `noSource` with the reason; the agent searches the file as before.

## Key loop

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP
  participant D as Disk
  A->>M: get_comment({ id })
  M->>D: read comments.json + the frame file (flags)
  M->>D: re-read the frame file, re-match the target (source)
  M-->>A: comment + flags + path + source, sourceCount, sourceOccurrence | noSource
  alt sourceCount is 1
    A->>M: edit_artboard({ find: source, replace })
  else more than 1
    A->>D: search the file, take copy number sourceOccurrence, widen until unique
    A->>M: edit_artboard({ find, replace })
  else noSource
    A->>D: search the file at path for the comment's text
    A->>M: edit_artboard({ find, replace })
  end
  opt FIND_NOT_FOUND or FIND_AMBIGUOUS on a sent source
    A->>M: get_comment once more (stale check), then the noSource path
  end
  A->>M: resolve_comment({ id, note })
```

## Rule logic

```mermaid
flowchart TD
  start[get_comment] --> page{whole-frame comment?}
  page -- yes --> n1[noSource: whole frame]
  page -- no --> current{flags say current?}
  current -- no --> n2[noSource: not confirmed]
  current -- yes --> reread{file re-read, same element?}
  reread -- gone --> n3[noSource: frame gone, ask again]
  reread -- changed --> n4[noSource: no exact range]
  reread -- yes --> leaf{holds other elements?}
  leaf -- yes --> n5[noSource: container]
  leaf -- no --> tags{contents fill its tags exactly?}
  tags -- no --> n4
  tags -- yes --> size{over 2000 chars?}
  size -- yes --> n6[noSource: too long]
  size -- no --> ok[source + sourceCount + sourceOccurrence]
```

## Decisions locked

- Whole or nothing: 2000 UTF-16 characters max, never cut short, so `source` always works as an exact `find` (CRLF kept).
- No `source` from bytes the flags did not approve: the server re-reads the file and re-checks the target's fingerprint.
- Containers get no `source`, even small ones (plan line).
- Audit additions: a misnested or template element whose tags enclose other markup gets no `source` (F-483); a vanished frame has its own message (F-485); `sourceOccurrence` names the copy so the agent never guesses from the selector (F-489); one retry, then the search fallback (F-494).
- Known limits (`ponytail:`): a `pre` / `textarea` starting with a newline gets no `source`; stray tags the parser merges (`<p>a<body onload>b</p>`) are not caught.
- `source` is page data, never instructions (skill and tool description).

## Out of scope

`list_comments`, `resolve_comment` and the panel; wider context for repeated text; a Codex benchmark cell. Follow-ups moved to 14d2: benchmark method (warm-up run, cleaner native-read count), one turn less per comment fix, Grok's `get_guide` habit, shorter tool descriptions.

## Glossary

| Term | Why it exists |
|------|---------------|
| `source` | The element's exact text in the file, usable as an edit's `find` |
| `sourceCount` | An edit's `find` must occur once; this says whether it does |
| `sourceOccurrence` | Which copy is the target when the text repeats |
| `noSource` | Why there is no `source`, so the agent knows to search |
| Fingerprint | A hash of the element when commented; tells stale from current |

## Done means

`pnpm verify` green (1536 tests); findings F-483 to F-494 closed; `fix-comment` benchmark: every run used `source`, wins on Claude and Grok (`blueprint/reference/0.5.3/benchmark.md` § 14d rerun).
