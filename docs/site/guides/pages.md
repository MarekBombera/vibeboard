---
title: Pages
description: 'Open, create, rename and delete pages from the Pages menu, and see how agents work with pages through open_page and create_page.'
sidebar:
  order: 5
---

This page shows how to keep several designs in one project as pages, and how your agent works with them.

## The Pages menu

The page button at the left of the toolbar shows the open page. Click it for the Pages menu: every page, with when it was last edited.

- **Open.** Click a page. The panel and the agent's tools both move to it.
- **New blank page.** Adds a page with one blank frame and opens it. The page is titled `Page <n>`, with the next page number never used before. A project holds up to 100 pages.
- **Rename.** The pencil turns the title into a field. Enter saves; Esc or clicking elsewhere cancels. A title is 1 to 80 characters after trimming, with no control characters.
- **Delete.** The trash button asks first, then moves the page's files to `.vibeboard/deleted/`. Vibeboard never empties that folder. Deleting the open page opens the page above it, or the page below for the first page. The last page cannot be deleted.

## Keys

- Enter or Space on the page button opens the menu, with focus on the open page.
- ↑ and ↓ move between the pages and **New blank page**, wrapping around. Home and End jump to the first and the last.
- Esc closes the menu and returns focus to the page button, except while a page change is still saving. In the rename field, Esc cancels only the rename.

## Agents and pages

- `open_page` and `create_page` move your panel to that page too, for the first workspace folder (the one the panel shows). `create_page` with `open: false` creates the page without moving the panel.
- An agent can also work on another page by passing `pageId`. Your panel stays where it is.
