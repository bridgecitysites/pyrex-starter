---
name: ugc-ad-studio
description: Write UGC video ad scripts the way performance teams do (angles from competitors' ads, 1-star reviews and customers' own words; problem in line 1, product before halfway, under 85 words), produce a filming brief, then test each finished video without ad spend as an Instagram Trial Reel through PostOnce and report which angle won. Use when someone asks for UGC scripts, ad angles, creator briefs, AI UGC ads, hooks for a product, or how to test ad creatives before paying for ads.
---

# UGC ad studio

Research → angles → scripts → brief → film → test as Trial Reels → pick the winner. The helper is `ugc.py` in this folder (Python standard library only).

## 1. Inputs

Ask for (or find on their site): product name, what it does in one sentence, who buys it, price, and one or two competitors. Write them into `scripts.json` under `"product"` (see `examples/scripts.json`).

## 2. Research (real words only)

- `python3 ugc.py links "<competitor>"` prints the Meta Ad Library, TikTok Creative Center, Google Ads Transparency and review-site links. With a browser or web tools, read them: ads running 30+ days are the proven ones; note their hook and format.
- Collect reviews: 1–2 star reviews of competitors (what people hate) and 4–5 star reviews of the user's product (the words happy buyers use). Paste or export them to a file and run
  `python3 ugc.py import reviews.csv --max-stars 2 --source "<where>"` (CSV, JSON or pasted text; one review per paragraph, optional `2/5` prefix).
- Save findings in `research.md` with exact quotes and where each came from. Never invent or paraphrase a quote and present it as a customer's words.

## 3. Angles

Write `angles.json` like `examples/angles.json`: 3–6 angles, each with an `id`, a `name`, `why` it should work, and 1–3 `evidence` quotes from step 2. One angle = one reason to buy. No evidence, no angle.

## 4. Scripts

Write `scripts.json`: 2 scripts per angle. Rules (the linter checks them):

- Line 1 is the viewer's problem, in their words, 15 words or fewer, and does not name the product.
- The product is named before the halfway point.
- 85 words or fewer (about 30 seconds read aloud). Read it out loud; cut anything that sounds written.
- Only what a person would say: no links, hashtags, emojis or symbols. No claims you can't back up ("guaranteed", "clinically proven", "#1", before/after numbers).
- `format`: talking head, podcast, street interview, green screen, unboxing, before after, claymation or pixar. `setting`: car, bathroom, kitchen, store aisle, desk, bedroom, gym, street or office. `creator`: who should say it (match their age and life to the claim).

Run `python3 ugc.py lint scripts.json` until it passes, then `python3 ugc.py brief angles.json scripts.json` and share `brief.md`.

## 5. Test without ad spend: PostOnce Trial Reels

When the videos exist (real creators or an AI video tool), name each file after its script id (`leak-1.mp4`) in one folder, then:

```
python3 ugc.py post videos/ --scripts scripts.json --trial-reels      # needs POSTONCE_API_KEY
```

Each video is posted to the connected Instagram account as a Trial Reel: Instagram shows it to non-followers first and keeps it off the grid, so you get real views without paying for ads or cluttering the profile. `--auto-share` lets Instagram share a strong one with followers. Add `--ai-generated` for AI-made videos. Confirm with the user before posting. Results are tracked in `results.json`, and re-running skips videos already posted.

After 24–72 hours: `python3 ugc.py results` ranks scripts by views and engagement and names the best angle. Spend ad money on that angle first, and write the next round of scripts around it.
