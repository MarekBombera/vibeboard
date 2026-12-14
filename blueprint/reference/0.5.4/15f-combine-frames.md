# 15f: combining section frames into one page

Investigation for Bombic, 2026-12-14. Nothing was built.

## Recommendation

**(c) both, guidance first.** Ship (b) in whichever release Bombic picks (about half a day). Plan
(a) as its own item, static sections only.

What changed against the plan's preliminary answer: the choice holds, but (a) is bigger than
"wrap each section in `@scope`". `@scope` fixes class collisions only. Root rules, global names,
ids and layout escapes still need handling, and (a) should refuse scripted sections. For the same
reason (b) tells agents to rebuild a page, not how to merge one.

## What breaks in a merge

| What | Naive merge | `@scope` wrappers only |
| --- | --- | --- |
| Class collisions | breaks | fixed |
| Selector on the section's own root | works (collides by class) | works (new wrapper only) |
| `html` / `body` / `:root` rules | last one wins | all dropped |
| Inherited, body-level styles | lost to last `body` | lost; outer rules leak in |
| Duplicate ids | first one wins | first one wins |
| `@keyframes` | last one wins | last one wins |
| Custom properties | last `:root` wins | `:root` ones undefined |
| `@property` registrations | last one wins | last one wins |
| `@font-face` family names | last one wins | last one wins |
| `@layer` order | first one wins | first one wins |
| Margins and positioned elements | escape the section | escape the wrapper |
| Scripts | broken | broken |
| Asset URLs (from code) | no clash | no clash |
| Media queries, mixed widths | narrow rules never fire | narrow rules never fire |

All rows but "Asset URLs" were observed (Playwright Chromium 159.0.8154.6, bare pages: CSS and
DOM merging only, no frame sandbox, CSP or runtime). In the "Inherited" row, "outer rules leak in"
was seen in the root-rewritten variant below, with one rule added outside every `@scope`.

- **Escapes:** a first child's margin moves its wrapper, and `position: absolute` lands at the
  page top. `display: flow-root; position: relative; contain: layout` on the wrapper stopped both.
- **Root rules** can be rewritten by hand to `:scope`. That restores colours, fonts and custom
  properties, but `rem` still follows the merged document's root: `html { font-size: 20px }`
  cannot be scoped.
- **Scripts:** a second top-level `const` of the same name throws, so that script never runs, and
  `document.querySelector` hits the first section.
- **Ids:** `getElementById` returns the first section's element. The link jump was not run: the
  probe reads the DOM and clicks nothing.
- **Asset URLs:** frames share `.vibeboard/assets/`. One frame loads at most 256 files
  (`stampArtboardHtml.ts`). Handoff copies no assets either way.
- **Widths:** sections of one breakpoint share a width, so this matters only for mixed input.

## (a) Native combine

**Assumed shape:** one new MCP tool, no panel action, that writes one new frame the way
`set_artboard` does, leaves the source frames untouched, and takes static sections.

| Approach | What it needs | Verdict |
| --- | --- | --- |
| `@scope` wrappers | root rules, global names, ids, wrapper layout | preferred |
| Selector rewriting | a CSS parser, every selector rewritten | more work |

- **Global names to rename:** `@keyframes`, `@property`, `@font-face` families and `@layer`.
- **Root rules:** `:scope .btn` keeps `body .btn` above a later `.btn`. Rewriting both to a
  wrapper class ties them, so selector rewriting must keep their specificity, for example
  `.s1.s1 .btn` for rules that had `body`, `html` or `:root`.
- **Scope root:** it has to be a new wrapper element. `@scope (.foot) { .foot { … } }` does not
  match the root itself, which repeats the original bug.
- **Scripted sections:** outside the assumed shape, estimated separately at 5-10 more days, low
  confidence. Each script needs its own function and queries limited to its wrapper, so it means
  rewriting JavaScript or isolating it. Refusing them is cheaper.
- Either way, needs a way to read CSS. The repo has only `parse5` (HTML), so plan on a new CSS
  parser dependency. Ids are also referenced from CSS, `href="#…"`, `for`, ARIA and inline SVG.
- **Export support:** Chrome and Edge 118+, Safari 17.4+, Firefox 146+
  ([caniuse](https://caniuse.com/css-cascade-scope), read 2026-12-14). `handoff/…/index.html` and
  `canvas.html` carry the frame's CSS as written. Older browsers skip the whole `@scope` block
  (CSS error handling, not tested).
- **Editor support:** the installed Cursor 3.34.14 ships Chromium 150.0.7871.250 (read from the
  app), which has `@scope`. Older Cursor versions: unverified.
- **Edit:** works on the combined frame like any other (from code, not run).
- **Comments:** stored per frame, so the sources' comments do not move to the new frame.
- **Handoff:** exports every frame on the page, so sources left in place are exported too.
- **Limits met sooner:** 20,000 px height, 256 asset files, the 22,528-unit read slice, no panel
  preview over 1.5 M units. 15g's evidence: a 377,031-unit page frame took 17 read slices, and two
  agents spent about $26 editing the two landing frames.

## (b) Guidance

Send the agent to rebuild the page, not to merge files. A list of hand-merge rules was drafted and
dropped: each review found more ways it broke, so it could not be trusted to be complete.

Tool description, `set_artboard` (the line every client gets; 216 UTF-16 units; the
`Vibeboard design canvas: ` prefix stays):

> To combine frames into one page, never write a merge script or paste their HTML together. Rebuild
> them as one new frame with one new set of styles and scripts, keeping their text and look, and
> keep the source frames.

Skill, `### Layout` (402 units):

> - One page from section frames: never a merge script or pasted-together HTML, as frames reuse
>   class names, ids and root rules. Rebuild instead: `set_artboard` a new frame with `html` (not
>   `from`) holding one shared set of styles and the first section, add the rest one at a time with
>   `edit_artboard`, then check each section's text against its source frame. Keep their look, and
>   keep the source frames.

- **Cost:** the agent writes the whole page again. That costs tokens on a large page, and text or
  layout can drift. No agent has been run on the wording.
- The skill line sits below the Essentials. Claude Code keeps about 4,060 units of instructions,
  so it mostly does not see it.
- Option for after 0.5.4, an Essentials line (76 units): "Never merge frames with a script; write
  the combined frame with the tools." The Essentials end at 3,518 of 3,520 units today, so about
  75 units must be trimmed first.
- Guidance lowers the risk. It cannot stop an agent from writing a script.

## Effort

Rough judgement from reading the code; none of it is measured.

| Work | Days | Touches |
| --- | --- | --- |
| (a) `@scope` | 5-7 | `src/disk/` (new), `src/mcp/`, CSS parser, skill, system map |
| (a) selector rewriting | 6-10 | same |
| (a) scripted sections | 5-10 more, low confidence | JavaScript rewriting or isolation |
| (b) | 0.5 | `artboardTools.ts`, `SKILL.md`, their tests |

The plan's 3-5 days for `@scope` assumed no rewriting. The test says it is needed. For scripted
sections, refusing them is the cheaper choice.

15h's "section extraction and integration" covers the same ground; it is not assessed here.

## Evidence

The agent's quote on [the Notion page](https://app.notion.com/p/435500344e08816ebd38df330ca52420)
(15f): its script "prefixed a section's own class as a descendant of itself (footer), and it
didn't treat colliding names as different things (hero caption vs Agents section)". A wrapper
element per section avoids the first; per-section scoping avoids the second.

The real landing frames were not shared, so nothing here was checked against them.

Smallest reproduction (two sections, A 1440 px wide, B 390 px):

```html
<!-- A -->
<style>
:root { --accent: red }
body { font-family: Georgia }
.stage { height: 200px; background: var(--accent) }
.agents { font-size: 12px }
</style>
<div class="stage"></div><p class="agents">caption</p>
<script>const box = document.querySelector('.stage')</script>

<!-- B -->
<style>
:root { --accent: blue }
body { font-family: Arial }
.stage { height: 50px }
.agents { display: flex }
@media (max-width: 500px) { .agents { flex-direction: column } }
</style>
<section class="agents"><div class="stage"></div></section>
<script>const box = document.querySelector('.stage')</script>
```

The `@scope` merge wraps each in `<div class="s1">` / `<div class="s2">` with its CSS inside
`@scope (.s1) { … }` / `@scope (.s2) { … }`.
