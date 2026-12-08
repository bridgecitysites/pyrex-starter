#!/usr/bin/env python3
"""ugc-ad-studio: research -> angles -> scripts for UGC video ads, then test them without ad spend as Instagram Trial Reels.

  python3 ugc.py import reviews.csv --max-stars 2 --out research/quotes.jsonl   # normalise pasted or exported reviews
  python3 ugc.py links "Acme Meal Kits"                                          # ad libraries and review pages to read
  python3 ugc.py lint scripts.json                                               # check every script against the rules
  python3 ugc.py brief angles.json scripts.json --out brief.md                   # one page for creators or AI video tools
  python3 ugc.py post videos/ --scripts scripts.json --trial-reels               # test each video with PostOnce
  python3 ugc.py results results.json                                            # which script won

Only the Python standard library is required. Posting and results need POSTONCE_API_KEY.
"""
import argparse
import csv
import datetime as dt
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

POSTONCE_API = os.environ.get("POSTONCE_API_URL", "https://postonce.to/api/public/v1")
UA = "ugc-ad-studio/0.1"
MAX_WORDS = 85
SETTINGS = ["car", "bathroom", "kitchen", "store aisle", "desk", "bedroom", "gym", "street", "office"]
FORMATS = ["talking head", "podcast", "street interview", "green screen", "unboxing", "before after", "claymation", "pixar"]
# claims ad platforms and regulators flag, and lazy words that make a script sound like an ad
BANNED = [r"\bguarantee[sd]?\b", r"\bcures?\b", r"\b#1\b", r"\bnumber one\b", r"\bbest in the world\b", r"\b100% (?:safe|natural|effective)\b",
          r"\brisk[- ]free\b", r"\bclinically proven\b", r"\bdoctors? recommend", r"\blose \d+ ?(?:lbs|pounds|kg)\b", r"\bget rich\b",
          r"\bgame[- ]?changer\b", r"\brevolutionary\b", r"\bunlock\b", r"\bseamless(?:ly)?\b", r"\belevate\b"]


def die(msg):
    sys.exit(f"error: {msg}")


# ------------------------------------------------------------------ import reviews
def norm(text):
    return re.sub(r"\s+", " ", str(text or "")).strip()


def read_rows(path):
    p = Path(path)
    raw = p.read_text(encoding="utf-8-sig")
    if p.suffix.lower() == ".csv":
        return list(csv.DictReader(raw.splitlines()))
    if p.suffix.lower() in (".json", ".jsonl"):
        if p.suffix.lower() == ".jsonl":
            return [json.loads(l) for l in raw.splitlines() if l.strip()]
        data = json.loads(raw)
        return data if isinstance(data, list) else data.get("reviews") or data.get("data") or []
    # plain text: one review per blank-line-separated block, optional leading "1/5" or "★★"
    rows = []
    for block in re.split(r"\n\s*\n", raw):
        b = block.strip()
        if not b:
            continue
        m = re.match(r"^(?:(\d)\s*/\s*5|(★+)|(\d)\s*stars?)\s*[:\-–]?\s*", b, re.I)
        rating = None
        if m:
            rating = int(m.group(1) or m.group(3) or 0) or len(m.group(2) or "")
            b = b[m.end():]
        rows.append({"rating": rating, "text": b})
    return rows


def pick(row, *names):
    lower = {str(k).lower().strip(): v for k, v in row.items()}
    for n in names:
        if lower.get(n) not in (None, ""):
            return lower[n]
    return None


def cmd_import(a):
    out = []
    for path in a.files:
        for row in read_rows(path):
            text = norm(pick(row, "text", "review", "content", "body", "comment", "review text", "description"))
            title = norm(pick(row, "title", "summary", "headline"))
            rating = pick(row, "rating", "stars", "score", "star rating")
            try:
                rating = int(float(rating)) if rating not in (None, "") else None
            except ValueError:
                rating = None
            if not text or len(text.split()) < a.min_words:
                continue
            if a.max_stars and rating is not None and rating > a.max_stars:
                continue
            out.append({"source": a.source or Path(path).stem, "rating": rating, "title": title, "text": text})
    seen, uniq = set(), []
    for r in out:
        k = r["text"].lower()[:120]
        if k not in seen:
            seen.add(k)
            uniq.append(r)
    dest = Path(a.out)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open("a") as f:
        for r in uniq:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"added {len(uniq)} review(s) to {dest}" + (f" (kept {a.max_stars} stars and below)" if a.max_stars else ""))


# ------------------------------------------------------------------ research links
def cmd_links(a):
    q = urllib.parse.quote(a.brand)
    country = a.country.upper()
    links = {
        "Meta Ad Library (active ads; the oldest still running are the proven ones)":
            f"https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country={country}&q={q}&search_type=keyword_unordered",
        "TikTok Creative Center (top ads)": f"https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en?keyword={q}",
        "TikTok ad library": f"https://library.tiktok.com/ads?region={country}&query={q}",
        "Google Ads Transparency Center": f"https://adstransparency.google.com/?region={country}&query={q}",
        "Trustpilot reviews": f"https://www.trustpilot.com/search?query={q}",
        "Amazon reviews (sort by lowest rating)": f"https://www.amazon.com/s?k={q}",
        "App Store": f"https://www.apple.com/us/search/{q}?src=globalnav",
        "Reddit threads": f"https://www.reddit.com/search/?q={q}",
    }
    for k, v in links.items():
        print(f"- {k}\n  {v}")


# ------------------------------------------------------------------ lint scripts
def words(text):
    return re.findall(r"[A-Za-z0-9'’$%.,-]+", text)


def lint_script(s, product_names):
    problems = []
    lines = [l.strip() for l in s.get("lines", []) if l.strip()]
    text = " ".join(lines)
    w = words(text)
    sid = s.get("id", "?")
    if not lines:
        return [f"{sid}: no lines"]
    if len(w) > MAX_WORDS:
        problems.append(f"{sid}: {len(w)} words; keep it at {MAX_WORDS} or fewer (about 30 seconds read aloud)")
    first = lines[0]
    names = [n.lower() for n in product_names if n]
    if any(n in first.lower() for n in names):
        problems.append(f"{sid}: line 1 names the product; open with the viewer's problem instead")
    if len(words(first)) > 15:
        problems.append(f"{sid}: line 1 has {len(words(first))} words; a hook should be 15 or fewer")
    low = text.lower()
    pos = min([low.find(n) for n in names if low.find(n) >= 0] or [-1])
    if pos < 0:
        problems.append(f"{sid}: never names the product ({', '.join(product_names)})")
    elif len(words(low[:pos])) > len(w) / 2:
        problems.append(f"{sid}: the product first appears after the halfway point; bring it in earlier")
    if re.search(r"https?://|www\.|#\w|@\w|[\U0001F300-\U0001FAFF]|[\[\]{}<>*_]", text):
        problems.append(f"{sid}: has links, hashtags, handles, emojis or symbols; write only what a person says out loud")
    for pat in BANNED:
        m = re.search(pat, text, re.I)
        if m:
            problems.append(f"{sid}: '{m.group(0)}' is a claim or cliché ad reviewers and viewers distrust")
    if s.get("setting") and s["setting"].lower() not in SETTINGS:
        problems.append(f"{sid}: setting '{s['setting']}' is not one of {', '.join(SETTINGS)}")
    if s.get("format") and s["format"].lower() not in FORMATS:
        problems.append(f"{sid}: format '{s['format']}' is not one of {', '.join(FORMATS)}")
    if not s.get("angle"):
        problems.append(f"{sid}: no angle; every script tests one angle")
    return problems


def load_scripts(path):
    data = json.loads(Path(path).read_text())
    product = data.get("product") or {}
    names = [product.get("name", "")] + list(product.get("aliases", []))
    return data, [n for n in names if n]


def cmd_lint(a):
    data, names = load_scripts(a.scripts)
    if not names:
        die('scripts.json needs "product": {"name": ...}')
    all_problems = []
    for s in data.get("scripts", []):
        all_problems += lint_script(s, names)
    ids = [s.get("id") for s in data.get("scripts", [])]
    if len(ids) != len(set(ids)):
        all_problems.append("script ids must be unique")
    if all_problems:
        print("\n".join(all_problems))
        sys.exit(1)
    n = len(data.get("scripts", []))
    print(f"ok: {n} script(s) pass ({MAX_WORDS} words max, problem first, product before halfway, read-aloud clean)")


# ------------------------------------------------------------------ brief
def cmd_brief(a):
    angles = json.loads(Path(a.angles).read_text())
    data, names = load_scripts(a.scripts)
    by_angle = {}
    for s in data["scripts"]:
        by_angle.setdefault(s["angle"], []).append(s)
    out = [f"# UGC brief: {data['product']['name']}", ""]
    if data["product"].get("one_liner"):
        out += [data["product"]["one_liner"], ""]
    out += ["Read each script out loud once before filming. Leave small stumbles in; they read as real.", ""]
    for ang in angles.get("angles", []):
        out += [f"## Angle: {ang['name']}", "", ang.get("why", ""), ""]
        for q in ang.get("evidence", [])[:3]:
            out.append(f"> \"{q.get('quote', '')}\" ({q.get('source', 'source')})")
        out.append("")
        for s in by_angle.get(ang["id"], []):
            words_n = len(words(" ".join(s["lines"])))
            out += [f"### {s['id']} · {s.get('format', 'talking head')} · {s.get('setting', 'any')} · {words_n} words", ""]
            if s.get("on_screen_hook"):
                out += [f"On-screen text: **{s['on_screen_hook']}**", ""]
            out += [f"{i}. {l}" for i, l in enumerate(s["lines"], 1)]
            if s.get("creator"):
                out += ["", f"Creator: {s['creator']}"]
            out.append("")
    Path(a.out).write_text("\n".join(out).strip() + "\n")
    print(f"wrote {a.out}")


# ------------------------------------------------------------------ PostOnce
def http(method, url, *, body=None, headers=None, raw=None):
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    h = {"User-Agent": UA, **(headers or {})}
    if body is not None:
        h["Content-Type"] = "application/json"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, method=method, headers=h), timeout=600) as r:
            t = r.read()
            return json.loads(t) if t else {}
    except urllib.error.HTTPError as e:
        die(f"{method} {url.split('?')[0]} -> HTTP {e.code}: {e.read().decode(errors='replace')[:400]}")


def postonce(method, path, body=None, extra=None):
    key = os.environ.get("POSTONCE_API_KEY", "").strip()
    if not key:
        die("POSTONCE_API_KEY is not set. Create one in PostOnce: Preferences -> API.")
    return http(method, POSTONCE_API.rstrip("/") + path, body=body, headers={"Authorization": f"Bearer {key}", **(extra or {})})


MIME = {".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm"}


def upload(path):
    ctype = MIME.get(path.suffix.lower())
    if not ctype:
        die(f"{path.name}: use .mp4, .mov or .webm")
    up = postonce("POST", "/media/uploads", {"filename": path.name, "content_type": ctype})["data"]
    http("PUT", up["upload"]["signedUrl"], raw=path.read_bytes(), headers={"Content-Type": ctype})
    return postonce("GET", "/media/" + urllib.parse.quote(up["media_id"], safe=""))["data"]["public_url"]


def cmd_post(a):
    data, _ = load_scripts(a.scripts)
    scripts = {s["id"]: s for s in data["scripts"]}
    folder = Path(a.videos)
    videos = sorted(p for p in folder.iterdir() if p.suffix.lower() in MIME)
    if not videos:
        die(f"no videos in {folder}. Name each file after its script id, e.g. pain-1.mp4")
    accounts = postonce("GET", "/accounts").get("data", [])
    active = [x for x in accounts if x.get("status") == "active" and (x.get("capabilities") or {}).get("destination") is not False]
    wanted = [x.strip() for x in (a.accounts or "").split(",") if x.strip()]
    chosen = [x for x in accounts if x["id"] in wanted] if wanted else [x for x in active if x["platform"] == "instagram"] if a.trial_reels else active
    if not chosen:
        die("no PostOnce account to post to" + (" (Trial Reels need an Instagram account connected in PostOnce)" if a.trial_reels else ""))
    results_path = Path(a.results)
    results = json.loads(results_path.read_text()) if results_path.exists() else {"posts": []}
    done = {r["script_id"] for r in results["posts"]}
    for v in videos:
        sid = v.stem
        if sid not in scripts:
            print(f"skip {v.name}: no script with id '{sid}'")
            continue
        if sid in done:
            print(f"skip {v.name}: already posted (see {results_path})")
            continue
        s = scripts[sid]
        url = upload(v)
        targets = []
        for acc in chosen:
            opts = {}
            if a.trial_reels and acc["platform"] == "instagram":
                opts = {"publish_as_trial_reel": True, "trial_graduation": "SS_PERFORMANCE" if a.auto_share else "MANUAL"}
            if a.ai_generated:
                opts["ai_generated"] = True
            targets.append({"account_id": acc["id"], **({"platform_options": opts} if opts else {})})
        caption = s.get("caption") or s["lines"][0]
        r = postonce("POST", "/posts", {"content": caption, "media": [{"type": "video", "url": url}], "targets": targets},
                     {"Idempotency-Key": f"ugc-{data['product']['name']}-{sid}"[:200]})["data"]
        results["posts"].append({"script_id": sid, "angle": s.get("angle"), "post_id": r["id"], "posted_at": dt.datetime.now(dt.timezone.utc).isoformat(),
                                 "trial_reel": bool(a.trial_reels)})
        results_path.write_text(json.dumps(results, indent=2) + "\n")
        print(f"posted {sid}: post {r['id']} ({r.get('status')}) to " + ", ".join(f"{x['platform']} @{x.get('username')}" for x in chosen))


def cmd_results(a):
    results = json.loads(Path(a.results).read_text())
    rows = []
    for p in results.get("posts", []):
        d = postonce("GET", f"/posts/{p['post_id']}/analytics").get("data", {})
        for t in d.get("targets", []):
            views = t.get("views") or 0
            eng = sum(t.get(k) or 0 for k in ("likes", "comments", "shares", "saves"))
            rows.append((p["script_id"], p.get("angle"), t.get("platform"), views, eng, (eng / views) if views else 0.0, t.get("metrics_status")))
    if not rows:
        print("no numbers yet. Platforms report views a few hours after publishing; try again later.")
        return
    rows.sort(key=lambda r: (-r[3], -r[5]))
    print(f"{'script':<16}{'angle':<16}{'platform':<11}{'views':>9}{'eng':>7}{'rate':>8}  status")
    for r in rows:
        print(f"{r[0]:<16}{str(r[1]):<16}{str(r[2]):<11}{r[3]:>9}{r[4]:>7}{r[5]:>7.1%}  {r[6] or ''}")
    by_angle = {}
    for r in rows:
        by_angle.setdefault(r[1], []).append(r[3])
    best = max(by_angle.items(), key=lambda kv: sum(kv[1]) / len(kv[1]))
    print(f"\nbest angle so far: {best[0]} ({sum(best[1]) / len(best[1]):.0f} average views). Turn its top script into a paid ad first.")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="cmd", required=True)
    p = sp.add_parser("import", help="normalise reviews from CSV, JSON or pasted text into quotes.jsonl")
    p.add_argument("files", nargs="+"); p.add_argument("--max-stars", type=int, default=0, help="keep this rating and below (e.g. 2)")
    p.add_argument("--min-words", type=int, default=6); p.add_argument("--source"); p.add_argument("--out", default="research/quotes.jsonl")
    p.set_defaults(fn=cmd_import)
    p = sp.add_parser("links", help="ad library and review links for a brand or competitor")
    p.add_argument("brand"); p.add_argument("--country", default="US"); p.set_defaults(fn=cmd_links)
    p = sp.add_parser("lint", help="check scripts.json against the script rules"); p.add_argument("scripts"); p.set_defaults(fn=cmd_lint)
    p = sp.add_parser("brief", help="write a markdown brief from angles.json and scripts.json")
    p.add_argument("angles"); p.add_argument("scripts"); p.add_argument("--out", default="brief.md"); p.set_defaults(fn=cmd_brief)
    p = sp.add_parser("post", help="post each video (named <script id>.mp4) with PostOnce")
    p.add_argument("videos"); p.add_argument("--scripts", required=True); p.add_argument("--results", default="results.json")
    p.add_argument("--trial-reels", action="store_true", help="Instagram only: post as Trial Reels, shown to non-followers first")
    p.add_argument("--auto-share", action="store_true", help="let Instagram share a Trial Reel with followers if it performs well")
    p.add_argument("--accounts", help="comma-separated PostOnce account IDs")
    p.add_argument("--ai-generated", action="store_true", help="request the platforms' AI-generated label (use for AI-made videos)")
    p.set_defaults(fn=cmd_post)
    p = sp.add_parser("results", help="views and engagement per script from PostOnce analytics")
    p.add_argument("results", nargs="?", default="results.json"); p.set_defaults(fn=cmd_results)
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
