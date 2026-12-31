---
name: ad-remixer
description: Turn a handful of filmed ad clips (hooks, bodies and calls to action) into every combination as ready-to-upload videos with FFmpeg, named so each ad's results trace back to its parts, then rank which hook, body and CTA won from the ad platform's report. Use whenever someone wants many ad variants from one filming session, to mix and match or remix hooks and CTAs, to batch-produce TikTok, Reels, Shorts or Meta video ads, to test creative at scale, or to work out which hook performed best from an Ads Manager export, even if they never say "remix".
---

# Ad remixer

One filming session can feed weeks of ad tests. Film several hooks (the first 2–3 seconds), a few bodies and a couple of calls to action, and every combination becomes its own ad: 10 hooks × 3 bodies × 2 CTAs = 60 videos. Each file is named after its parts (`shop1_H03-B01-C02.mp4`), and that name becomes the ad name, so the platform's report later shows which hook, body and CTA win across every ad they appear in.

Two scripts in `scripts/` do the mechanical work, so results are identical every time:

- `remix.py` prepares the clips and joins every combination with FFmpeg.
- `score_parts.py` reads the platform's results export and ranks the parts.

## 1. Check the setup

Run `python3 scripts/remix.py --check` (paths are relative to this skill's folder). It reports whether FFmpeg is installed and whether captions and on-screen text can be burned in. If FFmpeg is missing, ask before installing it.

## 2. Lay out the clips

```
my-shoot/
  hooks/    H01.mp4   question.mov   question.txt
  bodies/   demo.mp4  demo.srt
  ctas/     shop-now.mp4
```

- Videos can be `.mp4 .mov .m4v .webm .mkv .avi`, in any mix of sizes, frame rates and phones. At least two of the three folders need clips.
- `<clip>.txt` puts its text on screen for the whole clip, near the top: the usual way to add a hook's headline. Line breaks are kept and long lines wrap.
- `<clip>.srt` burns in timed captions, placed above the bottom of the frame where TikTok and Reels draw their buttons and text.
- A clip whose name starts with an ID (`H07_unboxing.mp4`) keeps that ID; the others get the next free one.

## 3. Choose the format and how many

Ask, or infer it from where the ads will run:

| Placement | `--size` |
|---|---|
| TikTok, Reels, Shorts, Stories (default) | `9:16` (1080x1920) |
| Feed | `4:5` (1080x1350) or `1:1` |
| YouTube in-stream | `16:9` |

How many to make depends on the budget, not on how many combinations exist. Each ad needs enough spend to show a result, so with a small budget make a balanced handful: `--max 8` picks combinations that use every hook, body and CTA as evenly as possible. Run with `--dry-run` first to see the count.

`--fit pad` (the default) letterboxes clips of another shape; `--fit crop` fills the frame and cuts the edges, which suits clips with the subject in the middle.

## 4. Make the videos

```
python3 scripts/remix.py my-shoot --size 9:16 --max 8 --prefix shop1
```

In `my-shoot/out/`:

- one MP4 per combination (H.264 and AAC), accepted by every ad platform
- `manifest.csv`: which clips each video uses, and each hook's on-screen text
- `parts.csv`: the part IDs. Keep it with the project (commit it). It keeps every ID attached to the same clip when clips are added or removed, so old results still point at the right clips.

Re-running is cheap: clips and combinations that haven't changed are skipped. Read the notes the script prints: they say which clips were letterboxed, which had no sound, and whether older videos in `out/` no longer match the manifest. If a platform rejects a file, rebuild it with `--reencode --force`.

Before anyone uploads, watch two or three of the videos: the joins, captions clear of the platform's buttons, on-screen text readable on a phone.

## 5. Upload with the file name as the ad name

The scoring relies on it, so the files keep their names. Uploading and spending money happen only with the owner's OK.

## 6. Score the parts

Once the ads have run, export the ads report as CSV, one row per ad (Meta Ads Manager, TikTok Ads Manager and Google Ads all do this), and run:

```
python3 scripts/score_parts.py report.csv --metric "CTR (link click-through rate)" --parts my-shoot/out/parts.csv
python3 scripts/score_parts.py report.csv --metric "Cost per purchase" --lower-is-better
```

It averages the metric for each hook, body and CTA, weighted by impressions when the report has them, and flags parts with too little data (`--min-weight`, default 1,000). Use the column name exactly as the export spells it; the script lists the columns if it can't find one.

Read the result as a lead, not a verdict. A hook that wins across several bodies is a real winner; one that won once on 300 impressions is noise. Suggest the next round from it: keep the winners and film new challengers against them.

On Meta, make the challengers new angles (a founder story, a problem and its fix, a customer review, us versus the alternative), not near-copies of the winner with small hook tweaks: Meta's ad system groups near-identical ads and gives the spend to one of them.

## Rules that come with ad content

- **AI people:** if a clip shows a realistic AI-generated person, label the ad as AI-generated on TikTok and Meta.
- **No fake customers:** never present an actor or an AI person as a real buyer or a real review. The FTC's rule on fake reviews and testimonials forbids it.
- **True claims only:** a hook's headline is an ad claim, so it must be true and provable.
- **Music:** use only music cleared for commercial use, such as the platforms' commercial libraries. Sounds licensed for personal posts aren't cleared for ads.
