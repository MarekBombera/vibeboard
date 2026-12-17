# Feature 15g3: Section reads by selector - Overview for review

Source of truth: `blueprint/history/features/15g3-section-reads-by-selector.md`. This file is the steering summary, not the build spec.

## TL;DR

An agent reads one part of a frame in one call: `read_artboard({ selector: "section.agents" })`
returns that element's exact HTML from the file, where it sits (`start`, `end`) and how often that
text occurs (`occurrences`; 1 means the agent can quote it as an `edit_artboard` find). A 377 K-unit
landing frame no longer takes 17 slices to find one section. Read only: scoped edits stay out (D11).

## Key loop

```mermaid
sequenceDiagram
  participant A as Agent
  participant M as MCP process (read_artboard)
  participant D as Disk (.vibeboard/pages/<pageId>/artboards/<id>.html)
  A->>M: read_artboard({ artboardId?, selector, pageId? })
  alt selector not 1..1,000 units (schema), or with offset / limit
    M-->>A: isError: INVALID_ARGS (before the file is read)
  else
    M->>D: readArtboard (no lock, as every read)
    D-->>M: html, generation, hash
    M->>M: cachedArtboardDocument (parse5, shared with comment flags)<br/>selectMatches(document, selector)
    alt outside the grammar or past the work cap
      M-->>A: isError: INVALID_ARGS (names the grammar)
    else 0 matches
      M-->>A: isError: SELECTOR_NOT_FOUND (source, not live page)
    else 2+ matches
      M-->>A: isError: SELECTOR_AMBIGUOUS (count in the message)
    else 1 match, no exact source range (implied tag such as tbody, misnested, body / html)
      M-->>A: isError: SELECTOR_NOT_FOUND (no exact range)
    else 1 match over 22,528 units
      M-->>A: tooLarge, start, end, next, meta, path, page
    else 1 match
      M-->>A: html, start, end, occurrences, selector, meta, path, page
    end
  end
  opt tooLarge: slices, as before
    A->>M: read_artboard({ offset: start, limit }) along nextOffset
    M-->>A: html slice, nextOffset (may end early at a newline; cut at end)
  end
  opt occurrences is 1
    A->>M: edit_artboard({ edits: [{ find: html, replace }] })
  end
```

No new process, panel message or disk write: the panel never sees a selector read.

## What you will see

- In chat: the agent reads "the Agents section" with one `read_artboard` call and edits it.
- Nothing changes in the panel.
- A selector that matches nothing: `SELECTOR_NOT_FOUND` (the file's source is searched, so an
  element a script adds is never found). One that matches several: `SELECTOR_AMBIGUOUS`.
- A section bigger than 22,528 units: `tooLarge` with its range, read in slices.

## Decisions locked

- Selector cap 1,000 units (the existing comment-selector cap), not the plan's 512: a selector
  copied from a comment is never refused.
- A match without an exact range in the file is `SELECTOR_NOT_FOUND` with its own message (it names
  implied tags such as `tbody`), not a third code.
- `selector` never combines with `offset` / `limit`, and is used as sent (never trimmed).
- The error body stays `{ code, message, artboardId }`.
- `html` and `body` usually come back as "no exact range": read the whole frame without a selector.
- One helper (`elementSource.ts`) now gives both `get_comment` and the selector read an element's
  exact source; `get_comment` behaves as before.

## Out of scope

Replace by selector or a `find` scoped to a section (D11, QoL list); new selector syntax (`:not`,
`,`, `:hover`); script-made elements; panel changes; 15g2 and 15g4 (deferred, D8).

## Glossary

| Term | Why it exists |
| --- | --- |
| Selector | The CSS-like address of one element (`section.agents`, `#pricing > ul`) |
| `start` / `end` | Where the element's text sits in the file, so a paged read can reach it |
| `occurrences` | How often that exact text appears; 1 means it is safe as an edit's find |
| `tooLarge` | The element is over the 22,528-unit read cap; read it in slices instead |
| Source, not live page | The file on disk is searched, never what scripts build in the frame |

## Your actions

- F5 (not run): in Cursor's Extension Development Host, on a copy of Landing — Final, ask "Use
  read_artboard with a selector to read the Agents section of the desktop frame." Pass: one call
  returns only that section, within 22,528 units.

## Done means

`pnpm verify` green (1,751 Vitest), full `pnpm test:browser` green (506, both projects), dual audit
with no P0/P1 and every finding closed; F5 untested, completed without it by Bombic's call.
