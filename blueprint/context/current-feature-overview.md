# Inspector copy and paste (13i)

> **Generated file.** Human-facing steering summary of the active work item:
> same content as `current-feature.md`, trimmed. Written at `/feature` when the
> spec is created, and kept current if the spec is revised. `/complete` may
> polish this into the archive-ready one-pager; it is not the first write.
> Open in Markdown preview to render the diagrams.

Source of truth: `blueprint/history/features/13i-inspector-copy-and-paste.md`. Shipped 2026-12-06; this file is the steering summary, not the build spec.

## Goal

Select, copy and paste work in every inspector text field (LT-2, D3). Enter or blur still saves.

## Why it was broken

An inherited value (one that comes from the design's stylesheet, not set on the element) is
shown as the field's **placeholder**. Browsers never let you select or copy placeholder text, and
most fields in a real design are inherited. Proven in the browser harness: a set value
(`32px`) selects, copies and pastes fine; an inherited one has nothing to select and copies
nothing. The pick re-post, the inspector focus handoff and the undo keys were checked and are not
the cause.

## What you will see

- Click or Tab into an inherited field: its value (`#eeeeee`, `12px`) becomes real text, already
  selected, in the muted colour. Cmd/Ctrl+C copies it; typing or Cmd/Ctrl+V replaces it.
- Leave without changing it (or change it and come back to the same text, cut it, or undo a
  paste): nothing is saved and the field looks exactly as before.
- Paste or type a new value, then Enter or blur: one save, as today.

## Scope at a glance

- **In:** the shared `ui/Field.svelte` text box (every text and colour field); two browser tests
  (copy and paste works; an unchanged inherited value saves nothing).
- **Out:** selects and segment buttons; the Content box (already works); any change to drafts,
  commits or what counts as set; clipboard workarounds for the editor (only if M1 fails, as its
  own required fix).

## Locked decisions

- Fix lives in the shared Field, not per field.
- Clicking an inherited field selects its whole value, so typing replaces it (reviews: inserting
  into it could silently save a wrong value).
- The inherited text is never an edit: returning to it means "no change".

## Decided

1. Copy what you see (Bombic, 2026-12-06): a transparent or semi-transparent inherited colour
   copies as `None` or `rgba(...)`, which a colour field refuses if pasted back.

## Your actions (F5, M1 — pending, batched on main)

In Cursor, Edit mode, pick an element styled from a stylesheet. Click Background (selected),
Cmd+C, paste elsewhere: you get the value. Copy `#123456` elsewhere, click Background, Cmd+V,
Enter: it saves. Cmd+X empties it and saves nothing. If any of these do nothing in Cursor, the
editor's webview clipboard routing is at fault and a `/fix` follows (13i landed with M1 pending,
Bombic's batched-check decision).
