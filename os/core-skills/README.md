# Core skills: always installed in every Pyrex

The owner's rule (Dec 4): every Pyrex, his and any shared copy, always has the skills that protect it, keep answers
short and make writing sound human. The bridge copies these into `.claude/skills/` when it starts and puts back any
that went missing or were changed (`bridge/core.mjs`). They are helper skills: Claude uses them in every session,
and they don't show as runs on the dashboard.

| Skill | What it does | From | Licence |
|---|---|---|---|
| `skill-inspector` | Reviews any outside skill before it's installed (NVIDIA SkillSpector's guide; the scanner itself installs on first use) | skills library `plugins/skillspector` | Apache-2.0 |
| `caveman` | Shorter answers: answer first, filler gone, facts kept | skills library `plugins/caveman` (skill only, no hooks or proxy) | Apache-2.0 |
| `i-have-adhd` | Next action first, numbered steps, one next step at the end | skills library `plugins/i-have-adhd` | MIT |
| `ponytail` | The smallest code change that fully solves the task (fewer tokens, less bloat) | skills library `plugins/ponytail` (skill only) | MIT |
| `humanizer` | Rewrites AI-sounding text so it reads like a person wrote it | blader/humanizer at 8c307f3 (the commit the library approved) | MIT |
| `claude-md-improver` | Audits and improves CLAUDE.md files | anthropics/claude-plugins-official `claude-md-management` | Apache-2.0 |
| `claude-automation-recommender` | Recommends hooks, skills and agents for a project | anthropics/claude-plugins-official `claude-code-setup` | Apache-2.0 |

`claude-security` (Anthropic's code scanner) ships a program, so it isn't copied: it is declared in
`.claude/settings.json` and installs from Anthropic's official plugin directory on first use.

## Scan (Dec 4, before adding them)

Read in full: every SKILL.md and reference file. No scripts, no hooks, no network calls, no install steps, no
instructions aimed at the agent beyond each skill's job. The `allowed-tools` lines in
`claude-automation-recommender/references/skills-reference.md` are examples in documentation, not grants. The
SkillSpector scanner program wasn't installed where this was built (package installs were blocked), so this was
the source read the library requires plus a pattern check; run the scanner over this folder on the PC when it's set up.
