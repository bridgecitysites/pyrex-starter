# skillspector

The `skill-inspector` skill, copied from [NVIDIA/SkillSpector](https://github.com/NVIDIA/SkillSpector/tree/d7338f58200a9ae2a24810cee08911ab68b107a7/skills/skill-inspector) at commit `d7338f58200a9ae2a24810cee08911ab68b107a7`, Apache-2.0 (see `LICENSE`). No file was changed.

The skill uses the `skillspector` command-line scanner when it's installed and falls back to a manual review when it isn't. The scanner is a separate Python program. Install it only with the owner's OK, pinned to the reviewed commit:

```
uv tool install git+https://github.com/NVIDIA/skillspector.git@d7338f58200a9ae2a24810cee08911ab68b107a7
```

Scan without AI models (the default the skill keeps): `skillspector scan <folder> --no-llm`. It still looks up known vulnerabilities online (OSV) and falls back to a built-in list when offline.

## Install

```
/plugin install skillspector --marketplace bridgecitysites/skills-library
```
