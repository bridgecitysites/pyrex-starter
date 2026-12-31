# impeccable (rules only)

Copied from [pbakaus/impeccable](https://github.com/pbakaus/impeccable/tree/2bb6563e570ffc266d1fccec24a778745c143e52/plugin/skills/impeccable) at commit `2bb6563e570ffc266d1fccec24a778745c143e52` (version 4.7.0), Apache-2.0. See `LICENSE` and `NOTICE.md`.

Left out on purpose, at the owner's choice (2026-10-23): the skill's `scripts/` folder (the engine launcher, which downloads and runs a compiled program, plus a browser bundle and a font index) and the upstream plugin's hooks, which run that program on every session start, edit and stop. No file was changed.

Without the engine, the skill follows its own "Launcher unavailable" path: it reads PRODUCT.md and DESIGN.md directly and the commands work from the rules. Don't run `npx impeccable update`: that installs the full tool this copy leaves out.

## Install

```
/plugin install impeccable --marketplace bridgecitysites/skills-library
```
