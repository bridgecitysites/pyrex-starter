# competitor-watch

Bridge City's own skill, written 2026-10-23 from the "weekly competitor and price watch" idea in the TikTok "ai" collection review (@dr_cintas, @nocode.joshua).

Each week it records what competitors charge and sell (prices across variants, sales, stock, new products, promos) and compares the snapshot with the week before in a short brief. Claude adds the competitors' posts and what the changes mean for us.

- `skills/competitor-watch/scripts/watch.py`: `init`, `fetch` (Shopify stores, from a shell with open internet), `check` and `diff`. Standard library only.
- `skills/competitor-watch/references/fetching.md`: how to gather the numbers in a cloud session, where the shell can't reach store sites.

It reads public pages only, respects robots.txt and makes about one request a second. A weekly scheduled run needs the owner's OK.

## Install

```
/plugin install competitor-watch@skills-library
```
