#!/usr/bin/env python3
"""Make every hook x body x CTA combination of short video clips with FFmpeg.

Put the clips in folders inside a project folder (at least two of the three):
  hooks/  bodies/  ctas/     any of .mp4 .mov .m4v .webm .mkv .avi
A clip can have sidecar files with the same name:
  <clip>.srt   timed captions, burned in
  <clip>.txt   on-screen text for the whole clip, such as a hook's headline

  python3 remix.py --check                  what FFmpeg on this machine can do
  python3 remix.py PROJECT --dry-run        count the combinations; make nothing
  python3 remix.py PROJECT [options]        make the videos

Writes into PROJECT/out (or --out):
  <prefix>_H01-B02-C01.mp4   one video per combination; upload it with the file name as the ad name
  manifest.csv               the parts in each video
  parts.csv                  the part IDs; keep it, so IDs stay put when clips are added or removed
  .parts/                    normalised copies of each clip (a cache; safe to delete)

Standard library only. Needs ffmpeg and ffprobe on the PATH.
"""
import argparse
import csv
import hashlib
import itertools
import json
import random
import re
import shutil
import subprocess
import sys
import textwrap
from pathlib import Path

KINDS = (("hook", "H", ("hooks", "hook")),
         ("body", "B", ("bodies", "body")),
         ("cta", "C", ("ctas", "cta")))
VIDEO_EXT = {".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi"}
SIZES = {"9:16": (1080, 1920), "4:5": (1080, 1350), "1:1": (1080, 1080), "16:9": (1920, 1080)}
FONTS = (
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/usr/share/fonts/liberation/LiberationSans-Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/Library/Fonts/Arial Bold.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
)
PARTS_FIELDS = ["part_id", "kind", "file", "status", "duration_s", "width", "height", "audio", "captions"]
MANIFEST_FIELDS = ["file", "ad_name", "hook", "body", "cta", "duration_s",
                   "hook_file", "body_file", "cta_file", "hook_text"]
SAFE_LIMIT = 300  # more combinations than this needs --max or --all


def run(cmd, cwd=None):
    proc = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if proc.returncode != 0:
        tail = "\n".join(proc.stderr.strip().splitlines()[-12:])
        raise RuntimeError(f"{Path(cmd[0]).name} failed ({proc.returncode}):\n{tail}")
    return proc.stdout


def capabilities():
    missing = [t for t in ("ffmpeg", "ffprobe") if shutil.which(t) is None]
    if missing:
        return None, missing
    filters = run(["ffmpeg", "-hide_banner", "-filters"])
    encoders = run(["ffmpeg", "-hide_banner", "-encoders"])

    def has(text, name):
        return re.search(rf"^\s*\S+\s+{name}\s", text, re.M) is not None

    caps = {"version": run(["ffmpeg", "-hide_banner", "-version"]).splitlines()[0],
            "ass": has(filters, "ass"), "drawtext": has(filters, "drawtext"),
            "libx264": has(encoders, "libx264"), "aac": has(encoders, "aac")}
    caps["text_align"] = caps["drawtext"] and "text_align" in run(
        ["ffmpeg", "-hide_banner", "-h", "filter=drawtext"])
    return caps, []


def find_font(explicit):
    if explicit:
        path = Path(explicit).expanduser()
        if not path.is_file():
            sys.exit(f"Font not found: {path}")
        return path
    return next((Path(f) for f in FONTS if Path(f).is_file()), None)


def parse_size(text):
    if text in SIZES:
        return SIZES[text]
    m = re.fullmatch(r"(\d+)x(\d+)", text)
    if not m:
        sys.exit(f"--size must be one of {', '.join(SIZES)} or WIDTHxHEIGHT, not {text!r}")
    w, h = int(m.group(1)), int(m.group(2))
    if w % 2 or h % 2 or w < 64 or h < 64:
        sys.exit("--size needs even numbers of at least 64 (H.264 requires even dimensions)")
    return w, h


def discover(project):
    found = {}
    for kind, _, names in KINDS:
        folder = next((project / n for n in names if (project / n).is_dir()), None)
        clips = []
        if folder:
            clips = sorted((p for p in folder.iterdir()
                            if p.is_file() and p.suffix.lower() in VIDEO_EXT and not p.name.startswith(".")),
                           key=lambda p: p.name.lower())
        found[kind] = clips
    return found


def load_parts(path):
    if not path.exists():
        return []
    with open(path, newline="", encoding="utf-8") as fh:
        return [r for r in csv.DictReader(fh) if r.get("part_id") and r.get("file")]


def assign_ids(found, project, old_rows):
    """Keep the IDs parts.csv already gave each file; give new files the next free number.

    IDs of clips that disappeared stay reserved, so an ID always means the same clip in old results."""
    by_file = {r["file"]: r for r in old_rows}
    used = {r["part_id"] for r in old_rows}
    rows = []
    for kind, letter, _ in KINDS:
        nums = [int(r["part_id"][1:]) for r in old_rows
                if r["part_id"][:1] == letter and r["part_id"][1:].isdigit()]
        nxt = max(nums, default=0) + 1
        present = set()
        for clip in found[kind]:
            rel = clip.relative_to(project).as_posix()
            present.add(rel)
            old = by_file.get(rel)
            if old and old.get("kind") == kind:
                pid = old["part_id"]
            else:
                m = re.match(rf"{letter}(\d{{1,3}})(?!\d)", clip.stem, re.I)
                wanted = f"{letter}{int(m.group(1)):02d}" if m and int(m.group(1)) > 0 else None
                if wanted and wanted not in used:
                    pid = wanted
                else:
                    while f"{letter}{nxt:02d}" in used:
                        nxt += 1
                    pid = f"{letter}{nxt:02d}"
                used.add(pid)
                nxt = max(nxt, int(pid[1:]) + 1)
            rows.append({"part_id": pid, "kind": kind, "file": rel, "status": "present", "path": clip})
        for r in old_rows:
            if r.get("kind") == kind and r["file"] not in present:
                rows.append({**{k: r.get(k, "") for k in PARTS_FIELDS}, "status": "missing", "path": None})
    return rows


def probe(path):
    data = json.loads(run(["ffprobe", "-v", "error", "-print_format", "json",
                           "-show_streams", "-show_format", str(path)]))
    video = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), None)
    audio = next((s for s in data.get("streams", []) if s.get("codec_type") == "audio"), None)
    if video is None:
        raise RuntimeError(f"{path.name} has no video stream")
    duration = float(data.get("format", {}).get("duration") or video.get("duration") or 0)
    width, height = int(video["width"]), int(video["height"])
    rotation = video.get("tags", {}).get("rotate")
    for side in video.get("side_data_list", []):
        if "rotation" in side:
            rotation = side["rotation"]
    try:
        if abs(int(float(rotation))) % 180 == 90:  # phones store portrait video as rotated landscape
            width, height = height, width
    except (TypeError, ValueError):
        pass
    return {"duration": duration, "audio": audio is not None, "width": width, "height": height}


def sidecar(clip, ext):
    for candidate in (clip.with_suffix(ext), clip.with_suffix(ext.upper())):
        if candidate.is_file():
            return candidate
    return None


SRT_TIME = re.compile(r"(\d+):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d+):(\d{2}):(\d{2})[,.](\d{1,3})")


def srt_to_ass(srt_text, width, height, font_name):
    """Convert SRT to ASS sized to the video, so captions render at a known size and position."""
    def stamp(h, m, s, ms):
        cs = (int(h) * 3600 + int(m) * 60 + int(s)) * 100 + int(ms.ljust(3, "0")) // 10
        hh, rest = divmod(cs, 360000)
        mm, rest = divmod(rest, 6000)
        ss, cc = divmod(rest, 100)
        return f"{hh}:{mm:02d}:{ss:02d}.{cc:02d}"

    events = []
    text = srt_text.replace("\r\n", "\n").replace("\r", "\n").lstrip("\ufeff").strip()
    for block in re.split(r"\n\s*\n", text):
        lines = block.split("\n")
        for i, line in enumerate(lines):
            m = SRT_TIME.search(line)
            if not m:
                continue
            body = "\n".join(l.strip() for l in lines[i + 1:] if l.strip())
            body = body.replace("{", "(").replace("}", ")")
            body = re.sub(r"<(/?)([ibu])>", lambda t: "{\\" + t.group(2) + ("0" if t.group(1) else "1") + "}", body)
            body = re.sub(r"<[^>]+>", "", body).replace("\n", "\\N")
            if body:
                events.append((stamp(*m.groups()[:4]), stamp(*m.groups()[4:]), body))
            break
    portrait = height >= width
    size = round(height * (0.045 if portrait else 0.06))
    outline = max(2, round(size * 0.08))
    margin_v = round(height * (0.22 if portrait else 0.08))  # clear of TikTok and Reels buttons and captions
    margin_lr = round(width * 0.08)
    header = (
        "[Script Info]\nScriptType: v4.00+\n"
        f"PlayResX: {width}\nPlayResY: {height}\nWrapStyle: 0\nScaledBorderAndShadow: yes\n\n"
        "[V4+ Styles]\n"
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, "
        "Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
        "Alignment, MarginL, MarginR, MarginV, Encoding\n"
        f"Style: Default,{font_name},{size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,"
        f"{outline},0,2,{margin_lr},{margin_lr},{margin_v},1\n\n"
        "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )
    return header + "".join(f"Dialogue: 0,{a},{b},Default,,0,0,0,,{t}\n" for a, b, t in events), len(events)


def headline_filter(pid, txt, width, height, font, caps, parts_dir):
    """drawtext for a .txt sidecar: the text on screen for the whole clip, near the top."""
    words = txt.read_text(encoding="utf-8-sig", errors="replace").strip()
    size = round(min(width, height) * 0.075)
    max_chars = max(8, int(width * 0.84 / (size * 0.56)))
    wrapped = "\n".join(textwrap.fill(line.strip(), max_chars) for line in words.splitlines() if line.strip())
    (parts_dir / f"{pid}.headline.txt").write_text(wrapped, encoding="utf-8")
    top = round(height * (0.12 if height >= width else 0.08))
    opts = []
    if font:
        cached = parts_dir / f"font-{hashlib.sha1(str(font).encode()).hexdigest()[:8]}{font.suffix.lower()}"
        if not cached.exists():
            shutil.copyfile(font, cached)
        opts.append(f"fontfile={cached.name}")
    else:
        opts.append("font=Sans")
    opts += [f"textfile={pid}.headline.txt", "expansion=none", "fontcolor=white", f"fontsize={size}",
             f"line_spacing={round(size * 0.25)}", "box=1", "boxcolor=black@0.6",
             f"boxborderw={round(size * 0.35)}", "x=(w-text_w)/2", f"y={top}"]
    if caps.get("text_align"):
        opts.append("text_align=C")
    return "drawtext=" + ":".join(opts), wrapped


def video_args(fps):
    return ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
            "-r", str(fps), "-video_track_timescale", "90000"]


AAC = ["-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2"]


def normalise(row, opts, caps, font, parts_dir, notes):
    """Re-encode one clip to the target size and frame rate, with its captions burned in.

    Every part ends up with identical video settings, and uncompressed audio cut to exactly the video's
    length, so combinations join by copying the video and encoding the audio once: no gaps at the joins
    (AAC's encoder padding would add a dropout at every join if each part carried AAC audio)."""
    clip, pid = row["path"], row["part_id"]
    info = row["info"]
    width, height = opts.size
    target_ratio, src_ratio = width / height, info["width"] / info["height"]
    if opts.fit == "crop":
        chain = [f"scale={width}:{height}:force_original_aspect_ratio=increase", f"crop={width}:{height}"]
    else:
        chain = [f"scale={width}:{height}:force_original_aspect_ratio=decrease",
                 f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black"]
    chain += ["setsar=1", f"fps={opts.fps}"]
    sig = hashlib.sha256()
    for item in (clip.name, clip.stat().st_size, clip.stat().st_mtime_ns, width, height, opts.fps,
                 opts.fit, opts.caption_font, font, caps.get("text_align")):
        sig.update(f"{item}|".encode())
    captions = []
    srt = sidecar(clip, ".srt")
    if srt:
        if caps["ass"]:
            ass, count = srt_to_ass(srt.read_text(encoding="utf-8-sig", errors="replace"), width, height,
                                    opts.caption_font)
            if count:
                (parts_dir / f"{pid}.ass").write_text(ass, encoding="utf-8")
                chain.append(f"ass={pid}.ass")
                sig.update(ass.encode())
                captions.append("srt")
            else:
                notes.append(f"{pid}: {srt.name} has no captions FFmpeg could read; skipped")
        else:
            notes.append(f"{pid}: captions in {srt.name} skipped (this FFmpeg has no libass)")
    txt = sidecar(clip, ".txt")
    row["headline"] = ""
    if txt:
        if caps["drawtext"]:
            flt, wrapped = headline_filter(pid, txt, width, height, font, caps, parts_dir)
            chain.append(flt)
            sig.update(wrapped.encode())
            captions.append("txt")
            row["headline"] = " ".join(wrapped.split())
        else:
            notes.append(f"{pid}: on-screen text in {txt.name} skipped (this FFmpeg has no drawtext)")
    chain += ["tpad=stop_mode=clone:stop_duration=1", "format=yuv420p"]  # hold the last frame if video runs short
    row["captions"] = "+".join(captions) or "none"
    if abs(src_ratio - target_ratio) > 0.02:
        how = "cropped" if opts.fit == "crop" else "letterboxed"
        hint = "" if opts.fit == "crop" else " (--fit crop fills the frame instead)"
        notes.append(f"{pid} is {info['width']}x{info['height']}: {how} to {width}x{height}{hint}")
    if not info["audio"]:
        notes.append(f"{pid} has no sound: silent audio added")

    frames = max(1, round(info["duration"] * opts.fps))
    length = frames / opts.fps  # a whole number of frames, so every join lands on a frame boundary
    out = parts_dir / f"{pid}.mov"
    sig_file = parts_dir / f"{pid}.sig"
    digest = sig.hexdigest()
    if out.exists() and sig_file.exists() and sig_file.read_text().strip() == digest:
        return False
    tmp = parts_dir / f"{pid}.tmp.mov"
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(clip.resolve())]
    if info["audio"]:
        cmd += ["-filter:a", "aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo,apad"]
    else:
        cmd += ["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000"]
    cmd += ["-filter:v", ",".join(chain), "-map", "0:v:0", "-map", "0:a:0" if info["audio"] else "1:a:0",
            "-t", f"{length:.6f}"]
    cmd += video_args(opts.fps) + ["-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", tmp.name]
    run(cmd, cwd=parts_dir)
    tmp.replace(out)
    sig_file.write_text(digest)
    return True


def pick(combos, n, seed):
    """Choose n combinations that use every part as evenly as possible (seeded, so repeatable)."""
    if not n or n >= len(combos):
        return list(combos)
    rng = random.Random(seed)
    pool = list(combos)
    rng.shuffle(pool)
    counts, chosen = {}, []
    for _ in range(n):
        def load(i):
            c = [counts.get(r["part_id"], 0) for r in pool[i]]
            return max(c), sum(c), i
        combo = pool.pop(min(range(len(pool)), key=load))
        for r in combo:
            counts[r["part_id"]] = counts.get(r["part_id"], 0) + 1
        chosen.append(combo)
    return sorted(chosen, key=lambda c: [r["part_id"] for r in c])


def join(combo, out_path, parts_dir, fps, reencode):
    tmp = out_path.with_name(out_path.stem + ".partial.mp4")
    ids = [r["part_id"] for r in combo]
    if reencode:
        cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y"]
        for pid in ids:
            cmd += ["-i", f"{pid}.mov"]
        graph = "".join(f"[{i}:v:0][{i}:a:0]" for i in range(len(ids))) + f"concat=n={len(ids)}:v=1:a=1[v][a]"
        cmd += ["-filter_complex", graph, "-map", "[v]", "-map", "[a]"] + video_args(fps) + AAC
        cmd += ["-movflags", "+faststart", str(tmp.resolve())]
    else:
        listing = parts_dir / f"_list_{out_path.stem}.txt"
        listing.write_text("".join(f"file '{pid}.mov'\n" for pid in ids))
        cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0",
               "-i", listing.name, "-c:v", "copy"] + AAC + ["-movflags", "+faststart", str(tmp.resolve())]
    try:
        run(cmd, cwd=parts_dir)
    finally:
        if not reencode:
            listing.unlink(missing_ok=True)
    tmp.replace(out_path)


def write_csv(path, fields, rows):
    with open(path, "w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("project", nargs="?", help="folder with hooks/, bodies/ and ctas/")
    ap.add_argument("--check", action="store_true", help="report what FFmpeg here can do, then stop")
    ap.add_argument("--out", help="output folder (default PROJECT/out)")
    ap.add_argument("--size", default="9:16", help="9:16, 4:5, 1:1, 16:9 or WIDTHxHEIGHT (default 9:16)")
    ap.add_argument("--fps", type=int, default=30, help="frame rate (default 30)")
    ap.add_argument("--fit", choices=["pad", "crop"], default="pad",
                    help="pad letterboxes clips of another shape; crop fills the frame (default pad)")
    ap.add_argument("--max", type=int, help="make only N combinations, spreading every part evenly")
    ap.add_argument("--all", action="store_true", help=f"allow more than {SAFE_LIMIT} combinations")
    ap.add_argument("--seed", type=int, default=1, help="seed for --max (default 1)")
    ap.add_argument("--prefix", default="", help="start of every file name, e.g. shop1")
    ap.add_argument("--reencode", action="store_true", help="re-encode each combination (slower, cleanest joins)")
    ap.add_argument("--font", help="font file for on-screen text (default: a bold sans font found on this machine)")
    ap.add_argument("--caption-font", default="Arial", help="font name for captions (default Arial)")
    ap.add_argument("--force", action="store_true", help="remake combinations even if they're up to date")
    ap.add_argument("--dry-run", action="store_true", help="show what would be made; make nothing")
    args = ap.parse_args()

    caps, missing = capabilities()
    if args.check:
        if missing:
            print(f"Missing: {', '.join(missing)}. Install FFmpeg (it includes ffprobe), then run this again.")
            return 1
        font = find_font(args.font)
        print(caps["version"])
        print(f"H.264 encoder (libx264): {'yes' if caps['libx264'] else 'NO: videos cannot be made'}")
        print(f"AAC audio encoder:       {'yes' if caps['aac'] else 'NO: videos cannot be made'}")
        print(f"Captions from .srt:      {'yes' if caps['ass'] else 'no (FFmpeg built without libass)'}")
        print(f"On-screen text (.txt):   {'yes' if caps['drawtext'] else 'no (FFmpeg built without freetype)'}")
        print(f"Font for on-screen text: {font or 'none found; FFmpeg will use its default (Sans)'}")
        return 0 if caps["libx264"] and caps["aac"] else 1
    if not args.project:
        ap.error("give a project folder, or use --check")
    if missing:
        sys.exit(f"Missing: {', '.join(missing)}. Install FFmpeg first (run with --check to test).")
    if not (caps["libx264"] and caps["aac"]):
        sys.exit("This FFmpeg lacks the libx264 or AAC encoder; install a full FFmpeg build.")
    if args.max is not None and args.max < 1:
        sys.exit("--max must be at least 1")

    project = Path(args.project).expanduser().resolve()
    if not project.is_dir():
        sys.exit(f"No such folder: {project}")
    args.size = parse_size(args.size)
    prefix = re.sub(r"[^A-Za-z0-9_-]+", "-", args.prefix).strip("-")[:40]
    out_dir = Path(args.out).expanduser().resolve() if args.out else project / "out"
    parts_csv = out_dir / "parts.csv"

    found = discover(project)
    rows = assign_ids(found, project, load_parts(parts_csv))
    groups = [[r for r in rows if r["kind"] == kind and r["status"] == "present"] for kind, _, _ in KINDS]
    used_groups = [g for g in groups if g]
    if len(used_groups) < 2:
        counts = ", ".join(f"{len(found[k])} in {names[0]}/" for k, _, names in KINDS)
        sys.exit(f"Need clips in at least two of hooks/, bodies/ and ctas/ (found {counts}).")
    combos = list(itertools.product(*used_groups))
    if len(combos) > SAFE_LIMIT and not args.max and not args.all:
        sys.exit(f"That's {len(combos)} videos. Choose how many with --max N (an even spread of every part), "
                 f"or pass --all to make them all.")
    chosen = pick(combos, args.max, args.seed)

    for r in rows:
        if r["status"] == "present":
            r["info"] = probe(r["path"])
            r.update(duration_s=f"{r['info']['duration']:.2f}", width=str(r["info"]["width"]),
                     height=str(r["info"]["height"]), audio="yes" if r["info"]["audio"] else "no")

    def name_for(combo):
        ids = "-".join(r["part_id"] for r in combo)
        return f"{prefix}_{ids}" if prefix else ids

    plural = {"hook": ("hook", "hooks"), "body": ("body", "bodies"), "cta": ("CTA", "CTAs")}
    summary = ", ".join(f"{len(g)} {plural[kind][len(g) != 1]}" for (kind, _, _), g in zip(KINDS, groups) if g)
    print(f"Clips: {summary} -> {len(combos)} combinations; making {len(chosen)}.")
    print(f"Format: {args.size[0]}x{args.size[1]} at {args.fps} fps, fit={args.fit}. Output: {out_dir}")
    if args.dry_run:
        total = 0.0
        for combo in chosen[:40]:
            seconds = sum(r["info"]["duration"] for r in combo)
            total += seconds
            print(f"  {name_for(combo)}.mp4  ~{seconds:.1f}s")
        if len(chosen) > 40:
            print(f"  ... and {len(chosen) - 40} more")
        return 0

    parts_dir = out_dir / ".parts"
    parts_dir.mkdir(parents=True, exist_ok=True)
    notes = []
    needed = {r["part_id"]: r for combo in chosen for r in combo}
    by_id = {r["part_id"]: r for r in rows if r["status"] == "present"}
    remade = 0
    font = find_font(args.font)
    for pid in sorted(needed):
        try:
            remade += normalise(by_id[pid], args, caps, font, parts_dir, notes)
        except RuntimeError as err:
            sys.exit(f"Could not prepare {pid} ({by_id[pid]['file']}):\n{err}")

    made = skipped = 0
    failures, manifest = [], []
    for combo in chosen:
        name = name_for(combo)
        out_path = out_dir / f"{name}.mp4"
        newest_part = max((parts_dir / f"{r['part_id']}.mov").stat().st_mtime for r in combo)
        if out_path.exists() and out_path.stat().st_mtime >= newest_part and not args.force:
            skipped += 1
        else:
            try:
                join(combo, out_path, parts_dir, args.fps, args.reencode)
                made += 1
            except RuntimeError as err:
                failures.append(f"{name}: {err}")
                continue
        entry = {"file": out_path.name, "ad_name": name,
                 "duration_s": f"{sum(r['info']['duration'] for r in combo):.2f}"}
        for r in combo:
            entry[r["kind"]] = r["part_id"]
            entry[f"{r['kind']}_file"] = r["file"]
            if r["kind"] == "hook":
                entry["hook_text"] = r.get("headline", "")
        manifest.append(entry)

    write_csv(out_dir / "manifest.csv", MANIFEST_FIELDS, manifest)
    order = {kind: i for i, (kind, _, _) in enumerate(KINDS)}
    write_csv(parts_csv, PARTS_FIELDS,
              sorted(rows, key=lambda r: (order[r["kind"]], r["part_id"])))
    seconds = sum(float(m["duration_s"]) for m in manifest)
    print(f"Made {made} video{'s' * (made != 1)} ({skipped} already up to date; "
          f"{remade} clip{'s' * (remade != 1)} prepared). {len(manifest)} videos, {seconds / 60:.1f} minutes in all.")
    print(f"Wrote {out_dir / 'manifest.csv'} and {parts_csv}")
    listed = {m["file"] for m in manifest}
    stale = sorted(p.name for p in out_dir.glob("*.mp4") if p.name not in listed and not p.name.endswith(".partial.mp4"))
    if stale:
        notes.append(f"{len(stale)} older video{'s' * (len(stale) != 1)} in {out_dir.name}/ aren't in this "
                     f"manifest (a clip was removed, or --max chose others), e.g. {stale[0]}. "
                     "Don't upload them by mistake; delete them if they're not needed")
    if notes:
        print("Notes:")
        for note in dict.fromkeys(notes):
            print(f"- {note}")
    if failures:
        print("Failed:")
        for failure in failures:
            print(f"- {failure}")
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
