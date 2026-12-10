---
name: wiki-lint
description: Check the vault's wiki for the things that make a second brain wrong: pages nothing links to, broken links, numbers with no source, two pages that disagree. Reports only. Use when the person says check the wiki or lint the brain.
pyrex-label: Check the notes
pyrex-risk: T1
pyrex-scope: pyrex
pyrex-pinned: false
---

# Check the notes

Read every page in `vault/wiki/` and report, without changing anything: pages nothing links to; links that go nowhere; figures or dates with no source next to them; two pages that give different values for the same thing; files in `vault/raw/` not listed in `_ingested.md`. Write the report to `vault/outputs/wiki-lint/<date>.md`, the three most important fixes first, each with the page and line. If it is all clean, say so in one line. Never edit or delete a wiki page or anything in `raw/`.
