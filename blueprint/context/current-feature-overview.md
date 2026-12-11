# Fix: Edit text in place, links and bold included - Overview for review

Source of truth: `blueprint/history/fixes/edit-text-in-place-links-and-bold-included.md`. This file is the steering summary, not the build spec.

## TL;DR

In Edit mode, double-click any text and type where it sits, like Claude Design. A sentence that holds a link, bold or a code chip is edited as a whole. Saving rewrites only the text that changed; every tag and attribute stays byte for byte. Emptying a link or bold removes it. No new formatting can be made.

## Key loop

Shipped on `main`.

```mermaid
sequenceDiagram
  participant U as User
  participant F as Frame runtime
  participant C as Chrome
  participant H as Host
  participant D as Disk
  alt pointer
    U->>F: double-click text (Edit mode)
    F->>F: walk up to the sentence, re-pick it
  else keyboard
    U->>C: Inspector Edit text
    C->>F: cd:edit-text {sourceNumber} (caret at the end)
  end
  F->>F: snapshot runs, contenteditable plaintext-only, focus
  U->>F: type (paste is plain text, Backspace edits text, drag selects)
  alt Esc
    F->>F: restore snapshot, nothing sent
  else Agent write reloads the frame
    F->>F: typing discarded
  else Enter, press outside, a real blur, cd:mode or a chrome pick message (trusted only)
    F->>F: flatten unnumbered elements, typedRuns, remove contenteditable
    alt runs fail checkTextRuns (a paste past the cap)
      F->>F: restore snapshot, nothing sent
    end
    opt runs changed
      F->>C: cd:text-commit {sourceNumber, runs, liveRuns} over the key port
      Note over C: a window-posted copy is dropped (isPortOnlyMessage)
      C->>H: artboard:edit {field inline, runs, liveRuns, key with documentVersion}
      H->>D: editInline, write changed gaps verbatim, re-parse check
      alt saved, nothing removed
        H->>C: artboard:edited {removed 0}, no reload
      else saved, an inline element emptied
        H->>C: artboard:edited {removed n}
        C->>F: reload frame, clear its pick
        F->>C: cd:ready
        C->>F: cd:mode {edit}
        opt pick was still the edited target
          C->>F: cd:pick-source {sourceNumber}
        end
      else refused (not-inline-text or text-changed)
        H->>C: ui:error {requestId, message}
        C->>F: reload from the last adopted html
      end
    end
    F->>C: cd:pick (refreshed, repost)
  end
```

## Rule logic

| Element holds | Result |
|---|---|
| One text node | Content box and double-click |
| Text + `a strong code br …` | Edit in place |
| Only `<a>Docs</a>` | Edit in place |
| A comment, `div`, `svg` or script-made child | Typography + hint |
| Text in a `button`, `summary`, `label`, `option` | Content box, no double-click |
| Inline content in a button, the page, or a design's own editable field | Hint, no Edit text |

## What you will see

- Double-click a sentence: a caret appears in it. Type, then Enter or click away to save. Esc cancels.
- Double-clicking a link's words edits the whole sentence.
- **Edit text** in the Inspector for keyboard users; the caret starts at the end, so typing appends.
- Emptying a bold or link removes it; the frame reloads and the sentence stays selected.

## Decisions locked

- In place in the frame, not a rich Inspector field (Claude Design parity).
- `contenteditable="plaintext-only"`: the browser blocks pasted markup and Cmd+B.
- Every in-place commit, plain or inline, uses `field: 'inline'`. The Content box keeps `field: 'text'`.
- The commit goes over the frame's key port, and only trusted events start or end typing, so a design's script cannot write the file.
- A changed gap is written verbatim. An unchanged gap keeps every byte. Entities in a changed gap become characters (`ponytail:`).
- A typed no-break space becomes a space unless the sentence already had one (`typedRuns`).
- One save is one Undo step.

## Out of scope

- Making new bold, links or line breaks (Shift+Enter does nothing).
- Editing across two blocks.

## Glossary

| Term | Why it exists |
|---|---|
| Runs | The sentence as text pieces and numbered inline elements. |
| Gap | The source text between two kept inline tags. |

## Your actions

F5: edit the FAQ answer on the landing page and check `git diff`.

## Done means

The FAQ edit saves with a diff of only those words. Emptying bold removes it, and Undo restores it. Pasted HTML lands as plain text. A second edit of the same sentence saves. `pnpm verify` and `pnpm test:browser` are green.
