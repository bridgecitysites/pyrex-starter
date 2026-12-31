# ad-remixer

Bridge City's own skill, written 2026-10-23 from the "hook × body × CTA" idea in the TikTok "ai" collection review (@mr.paidsocial).

It turns filmed hooks, bodies and calls to action into every ad combination with FFmpeg, names each video after its parts, and ranks the parts from the ad platform's results export.

- `skills/ad-remixer/scripts/remix.py`: prepares each clip once (size, frame rate, captions, sound), then joins every combination. Prepared clips keep uncompressed sound cut to the exact video length, so the joins have no audio gaps.
- `skills/ad-remixer/scripts/score_parts.py`: reads a Meta, TikTok or Google Ads CSV export and ranks the hooks, bodies and CTAs.

Needs Python 3.8+ and FFmpeg (with libass for captions and freetype for on-screen text). Standard library only; no network access.

## Install

```
/plugin install ad-remixer@skills-library
```
