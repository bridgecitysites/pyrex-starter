#!/usr/bin/env python3
"""Rank hooks, bodies and CTAs from an ad platform's results export.

Upload each video with its file name as the ad name (for example shop1_H03-B01-C02). Then export the
ads report as CSV, one row per ad (Meta Ads Manager, TikTok Ads Manager and Google Ads all can), and run:

  python3 score_parts.py report.csv --metric "CTR (link click-through rate)"
  python3 score_parts.py report.csv --metric "Cost per purchase" --lower-is-better --weight "Purchases"
  python3 score_parts.py report.csv --metric ROAS --parts my-shoot/out/parts.csv --out scores.md

It finds the part IDs in each ad name and averages the metric for each hook, body and CTA, weighted by
impressions when the report has an Impressions column. Standard library only.
"""
import argparse
import csv
import io
import re
import sys
from pathlib import Path

TOKEN = re.compile(r"(?<![A-Za-z0-9])([HBC])(\d{2,3})(?![0-9])")
KIND_NAMES = {"H": "Hooks", "B": "Bodies", "C": "CTAs"}
MISSING = {"", "-", "--", "—", "n/a", "na", "none", "null"}


def matches(header, wanted):
    """Indexes of columns named `wanted`: an exact match (ignoring case) wins, else every column containing it."""
    low = [h.strip().lower() for h in header]
    target = wanted.strip().lower()
    if target in low:
        return [low.index(target)]
    return [i for i, h in enumerate(low) if target and target in h]


def find_col(header, wanted):
    hits = matches(header, wanted)
    if len(hits) > 1:
        sys.exit(f'Several columns match "{wanted}": {", ".join(header[i] for i in hits)}. Pass the full name.')
    return hits[0] if hits else None


def read_table(path, metric):
    """Rows of the export, and where its header is. Exports differ: commas, semicolons or tabs, UTF-8 or
    UTF-16 (Google Ads), and sometimes title lines above the header, so the delimiter is chosen as the one
    that splits the header row (the first row naming the metric) into the most columns."""
    raw = Path(path).read_bytes()
    for encoding in ("utf-8-sig", "utf-16"):
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        text = raw.decode("latin-1")
    best = None
    for delimiter in (",", "\t", ";"):
        rows = list(csv.reader(io.StringIO(text), delimiter=delimiter))
        at = next((i for i, row in enumerate(rows[:25]) if matches(row, metric)), None)
        if at is not None and (best is None or len(rows[at]) > len(best[0][best[1]])):
            best = (rows, at, delimiter)
    if best is None:
        rows = list(csv.reader(io.StringIO(text)))
        first = next((row for row in rows if any(c.strip() for c in row)), [])
        sys.exit(f'No column matches "{metric}". Columns: {", ".join(c for c in first if c.strip())}')
    return best


def plural(n, word):
    return f"{n} {word}" + ("" if n == 1 else "s")


def number(cell, decimal_comma=False):
    if cell is None:
        return None
    s = str(cell).strip().replace("\u00a0", "").replace(" ", "")
    if s.lower() in MISSING:
        return None
    s = re.sub(r"[^\d.,\-]", "", s)
    if decimal_comma:  # semicolon-separated exports write 1.234,56
        s = s.replace(".", "").replace(",", ".")
    elif "," in s and "." in s:
        s = s.replace(",", "")
    elif s.count(",") == 1 and len(s.split(",")[1]) != 3:
        s = s.replace(",", ".")
    else:
        s = s.replace(",", "")
    try:
        return float(s)
    except ValueError:
        return None


def show(value):
    if abs(value) >= 100:
        return f"{value:,.0f}"
    if abs(value) >= 10:
        return f"{value:.1f}"
    return f"{value:.2f}"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("report", help="CSV export with one row per ad")
    ap.add_argument("--metric", required=True, help='column to rank by, e.g. "CTR (all)", "Cost per result", "ROAS"')
    ap.add_argument("--lower-is-better", action="store_true", help="for costs such as CPA or CPC")
    ap.add_argument("--name-col", help='column with the ad name (default: "Ad name" or similar)')
    ap.add_argument("--weight", help='column to weight by (default "Impressions" when present; "none" for a plain average)')
    ap.add_argument("--min-weight", type=float, default=1000, help="flag parts below this weight (default 1000)")
    ap.add_argument("--parts", help="parts.csv from remix.py, to show each part's clip next to its ID")
    ap.add_argument("--out", help="write the table to this Markdown file as well")
    args = ap.parse_args()

    rows, header_at, delimiter = read_table(args.report, args.metric)
    decimal_comma = delimiter == ";"
    header, data = rows[header_at], rows[header_at + 1:]
    metric_i = find_col(header, args.metric)
    name_i = None
    for candidate in ([args.name_col] if args.name_col else ["ad name", "ad", "name"]):
        name_i = find_col(header, candidate)
        if name_i is not None:
            break
    if name_i is None:
        sys.exit(f'No ad-name column found; pass --name-col. Columns: {", ".join(header)}')
    weight_i = None
    if args.weight and args.weight.lower() != "none":
        weight_i = find_col(header, args.weight)
        if weight_i is None:
            sys.exit(f'No column matches "{args.weight}". Columns: {", ".join(header)}')
    elif not args.weight:
        for candidate in ("impressions", "impr.", "impr"):
            hits = matches(header, candidate)
            if len(hits) == 1:
                weight_i = hits[0]
                break

    labels = {}
    if args.parts:
        with open(args.parts, newline="", encoding="utf-8") as fh:
            labels = {r["part_id"]: r["file"] for r in csv.DictReader(fh)}

    stats, used, no_ids, no_data = {}, 0, 0, 0
    for row in data:
        if len(row) <= max(metric_i, name_i, weight_i or 0):
            continue
        ids = {letter: letter + digits for letter, digits in TOKEN.findall(row[name_i])}
        if not ids:
            no_ids += bool(row[name_i].strip())
            continue
        value = number(row[metric_i], decimal_comma)
        weight = number(row[weight_i], decimal_comma) if weight_i is not None else 1.0
        if value is None or weight is None or weight <= 0:
            no_data += 1
            continue
        used += 1
        for pid in ids.values():
            s = stats.setdefault(pid, [0.0, 0.0, 0])
            s[0] += value * weight
            s[1] += weight
            s[2] += 1
    if not stats:
        sys.exit("No ads with part IDs (like H01-B02-C01) and a value for that metric were found.")

    metric = header[metric_i].strip()
    weight_name = header[weight_i].strip() if weight_i is not None else None
    better = "lower" if args.lower_is_better else "higher"
    lines = [f"# Parts ranked by {metric} ({better} is better)", ""]
    extra = []
    if no_ids:
        extra.append(f"{plural(no_ids, 'row')} without part IDs skipped")
    if no_data:
        extra.append(f"{plural(no_data, 'ad')} with no {metric}" + (f" or {weight_name}" if weight_name else "") + " skipped")
    weighting = f", weighted by {weight_name}" if weight_name else ", plain average per ad"
    sentence = f"From {Path(args.report).name}: {used} ads used{weighting}" + (f"; {'; '.join(extra)}" if extra else "")
    lines += [sentence.rstrip(".") + ".", ""]
    for letter in "HBC":
        items = [(pid, s) for pid, s in stats.items() if pid[0] == letter]
        if not items:
            continue
        items.sort(key=lambda kv: (kv[1][0] / kv[1][1]) * (1 if args.lower_is_better else -1))
        cols = ["Rank", "Part", metric, "Ads"] + ([weight_name] if weight_name else []) + ["Note"]
        lines += [f"## {KIND_NAMES[letter]}", "", "| " + " | ".join(cols) + " |", "|" + "---|" * len(cols)]
        for rank, (pid, (total, weight, ads)) in enumerate(items, 1):
            label = f"{pid} ({labels[pid]})" if pid in labels else pid
            note = "too little data" if weight_name and weight < args.min_weight else ""
            cells = [str(rank), label, show(total / weight), str(ads)]
            cells += [f"{weight:,.0f}"] if weight_name else []
            lines.append("| " + " | ".join(cells + [note]) + " |")
        lines.append("")
    lines.append(f"Treat this as a lead, not a verdict. A part needs roughly {args.min_weight:,.0f} "
                 f"{(weight_name or 'impressions').lower()} before its number means much, and a win counts most "
                 "when it holds across different bodies and CTAs. When the top two are close, keep both running.")
    text = "\n".join(lines) + "\n"
    print(text, end="")
    if args.out:
        Path(args.out).write_text(text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
