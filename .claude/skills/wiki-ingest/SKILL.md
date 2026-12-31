---
name: wiki-ingest
description: File what's new in vault/raw (notes, transcripts, links the person dropped in) into the vault's wiki pages, so Pyrex's second brain stays current. Use when the person says file this, add to the brain, or process raw.
pyrex-label: File notes
pyrex-risk: T1
pyrex-scope: pyrex
pyrex-pinned: false
---

# File notes

For each new file in `vault/raw/` (not listed in `vault/wiki/_ingested.md`): read it, then add what's worth keeping to the right page in `vault/wiki/` (one page per topic or project, linked with [[wiki links]] so Amaterasu shows the connections). Add the file to `_ingested.md`. Never delete anything in `raw/`. Write only inside `vault/`.


Keep it honest: no source, no number (a figure or date goes in only if you can link the raw file it came from); say whether a claim is "from <file>" or your own conclusion; label thin evidence as an early signal; and when something changes, mark the old claim "outdated <date>" instead of deleting it.
