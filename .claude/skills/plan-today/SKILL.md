---
name: plan-today
description: Turn the person's projects, boards and profile into today's three to five directives, each with why and where it came from. Use when they ask for priorities, the plan for today, or what to do first.
pyrex-label: Plan today
pyrex-risk: T1
pyrex-scope: pyrex
pyrex-panel: directives
pyrex-pinned: true
---

# Plan today

## Read

`vault/profile.json` (role, about, notes, projects), every `vault/books/<key>.json` (overdue and due-today cards first), each linked folder's `STATUS.md` and `TODO.md`, and the latest morning page.

## Write

`vault/outputs/plan-today/<date>.md`:

```
# Plan for <date>

1. <directive: one concrete action> (why: <reason>; from <file>)
2. ...
3. ...
```

Three to five items, most important first. The first three show as checkboxes on the main page, so make each one doable today. Use the words of the person's field. Real sources only; write only inside `vault/`.
