---
name: project-update
description: Read one project end to end (its linked folder, its board in Pyrex, what the person has said about it) and report where it stands, what moved, what's stuck and the next three steps. Use when the person asks how a project is doing in depth.
pyrex-label: Project update
pyrex-risk: T1
pyrex-scope: business
pyrex-pinned: true
---

# Project update

The project key comes with the run.

## Read

1. Its entry in `vault/profile.json` (name, template, stage, next, blocked, waits) and the person's `notes` about it.
2. `vault/books/<key>.json`: the board (cards per stage, overdue ones) and money if the template has it.
3. Its linked folder, read only: `README.md`, `STATUS.md`, `TODO.md`, recent git log or recently changed notes, open TODOs in code comments if it's a code repo.

## Write

`vault/outputs/project-update/<date>-<key>.md`: where it stands (one paragraph), what moved in the last two weeks, what's stuck and why, the next three steps, and anything that waits on the person. Sources for every figure. Write only inside `vault/`.
