# Themed colour picker - Overview for review

Source of truth: `blueprint/history/features/themed-colour-picker.md`. This file is the steering summary, not the build spec.

## TL;DR

The Edit-mode inspector's colour fields (Color, Background, Border color) open a picker drawn in the panel's theme instead of the white OS colour sheet. It adds alpha, paints `oklch()` and other modern colours correctly instead of black, and keeps the last 8 saved colours one click away. Saved values stay hex (`#rrggbb` or `#rrggbbaa`); disk, messages, MCP and CSP are unchanged. Ad-hoc feature (no build-plan entry), part A of two; part B (page palette, `var(--token)` writes) is a later spec. Other value formats (RGB, HSL, OKLCH fields) were discussed and deferred (Bombic, 2026-12-10).

## Key loop

```mermaid
sequenceDiagram
  participant U as User
  participant P as ColorPicker (chrome)
  participant E as EditState
  participant F as Frame runtime
  participant H as Host
  U->>P: click the swatch (popover opens, focus on the square)
  loop drag or key step
    U->>P: change
    P->>E: oninput(#rrggbb[aa]) (one per animation frame while dragging)
    E->>F: cd:edit-apply (preview)
  end
  U->>P: Escape, click outside, swatch, focus out, or a new pick
  P->>E: oncommit (at most once per open)
  E->>H: artboard:edit (one save, one undo step)
  E->>E: recentColors (newest first, max 8, webview state)
```

## What you will see

| Before | After |
| --- | --- |
| A white macOS colour sheet | A themed popover under the swatch |
| No alpha | A Colour opacity slider, saved as `#rrggbbaa` |
| `oklch()` colours show a black swatch | The swatch shows the real colour, alpha over a checkerboard |
| No history | Up to 8 recent colours |
| OS eyedropper | An eyedropper button where the platform has `EyeDropper` |

## Architecture decisions

- **One save per open:** previews go through the field's draft; closing commits once. Escape in the picker commits (Undo reverts it), unlike Escape in the text box, which reverts.
- **`beforetoggle`, not `toggle`:** Chromium fires `toggle` late, so open setup and the close commit run on `beforetoggle`; only the focus move waits for `toggle`.
- **Undo / redo inside the picker** closes it; a draft the page could not step is reverted through the shipped `revertField` (audit F-485).
- **Any colour paints:** the swatch paints the computed CSS string; a 1×1 canvas reads it into sRGB to seed the controls (wide gamut clips, a `ponytail:` ceiling).
- **Anchor positioning** sits behind `@supports`; without it the popover stays browser-centred.

## Out of scope

Page palette and `var(--name)` writes (part B), format fields or switching, gradients, swatch libraries, any disk validation change.

## Glossary

| Term | Why it exists |
| --- | --- |
| Draft | The unsaved value a field previews in the frame until it commits |
| Preview | `cd:edit-apply`: the frame shows the value without writing disk |
| Recent colours | Last 8 saved colours, kept in the panel's webview state only |

## Your actions

- F5 in Cursor: confirm the popover sits under the swatch (anchor positioning), the eyedropper picks from a frame, and the popover stays inside the panel near the bottom and right edges.

## Done means

`pnpm verify` green, full `pnpm test:browser` green (14 picker tests), `pnpm gallery` contrast green in both themes, audit F-485 to F-487 closed after a fresh re-audit; F-488 and F-489 (P3) open and F-490 (unverified) stay in the ledger.
