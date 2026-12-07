---
name: morning-page
description: Write the person's one-page morning brief across everything Pyrex follows (what moved yesterday, what waits on them, one next step per project), from their linked folders, boards and profile only. Use when they say morning page, rundown or brief me.
pyrex-label: Morning page
pyrex-risk: T1
pyrex-scope: pyrex
pyrex-panel: morning
pyrex-pinned: true
---

# Morning page

One page the person reads before anything else, in the words of their own work (deals for a realtor, requests for an analyst, tickets for an engineer).

## Read

1. `vault/profile.json`: who they are (`role`, `job`, `about`, `notes`) and the projects Pyrex follows (`projects[]`: key, name, template, `source.path` if linked).
2. Each project's board and money: `vault/books/<key>.json`. Cards whose `nextDate` has passed are overdue.
3. Each linked folder (read only): `STATUS.md`, `TODO.md`, `README.md`, and for git repos `git log --since=yesterday --oneline`. For an Obsidian vault or plain folder, the notes changed since yesterday (file dates).
4. Yesterday's `vault/daily/` note and the latest `vault/outputs/plan-today/`, if there.

## Write

`vault/outputs/morning-page/<date>.md`, at most one screen:

```
# Morning page, <weekday> <date>

**First:** <the one action that matters most today, and why>

## Yesterday
- <project>: <what moved, with its source> · <n> commits or notes

## Waits for you
1. <decision or overdue card>, from <file>

## Today, one each
- <project>: <next step>
```

Real figures only, each with its file. If there's nothing linked yet, say so in one line and suggest linking a project (Settings → You). Never write outside `vault/`.
