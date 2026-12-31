# lantern

Files the Lantern (Pyrex's skill finder, `bridge/lantern.mjs`) ships with.

| Path | What it is |
|---|---|
| `skill-hunt/SKILL.md` | The deep hunt's skill (T1: reads the web, writes leads only in `vault/finder/hunts/`). The bridge puts it in `.claude/skills/skill-hunt/` when it starts if it isn't there, so a fresh copy or a shared Pyrex gets it too; an edited copy there is left alone. | From Dec 26 the hunt reads `data/endeavours.json` first and files `fits`, `answers`, `lessons` and `outside` per lead (the Lantern shows them as chips; none of them filters a lead out).
