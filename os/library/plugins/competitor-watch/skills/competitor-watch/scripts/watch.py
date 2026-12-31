#!/usr/bin/env python3
"""Weekly competitor watch: snapshots of competitors' products and prices, and a brief of what changed.

  python3 watch.py init  DIR              create DIR/watchlist.csv, DIR/snapshots/ and DIR/briefs/
  python3 watch.py fetch DIR [--date D]   build a snapshot straight from Shopify stores (needs open internet)
  python3 watch.py check DIR [--date D]   validate a snapshot (the newest, or the one dated D)
  python3 watch.py diff  DIR [--date D]   compare a snapshot with the one before; write DIR/briefs/<date>.md

Snapshots are DIR/snapshots/<YYYY-MM-DD>.json; the format is in the skill's SKILL.md. Standard library only.
"""
import argparse
import csv
import datetime as dt
import json
import re
import sys
import time
import urllib.error
import urllib.request
import urllib.robotparser
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

UA = "competitor-watch/1.0 (weekly price check)"
FIELDS = ["store", "store_url", "product_url", "new_arrivals_url", "social", "notes"]
LISTINGS = ("tracked", "newest", "full")
EPS = 0.005
TODO = "TODO:"


# ---------- URLs and the watchlist ----------

def _split(url):
    url = url.strip()
    parts = urlsplit(url if "://" in url else "https://" + url)
    return parts._replace(scheme=parts.scheme.lower(), netloc=parts.netloc.lower())


def store_root(url):
    s = _split(url)
    return urlunsplit((s.scheme, s.netloc, "", "", ""))


def product_url(url):
    """A product URL without query, fragment, collection path, locale prefix or .json/.js/.oembed suffix."""
    s = _split(url)
    path = s.path
    m = re.search(r"/products/([^/]+)", path)
    if m:
        path = "/products/" + re.sub(r"\.(json|js|oembed)$", "", m.group(1))
    return urlunsplit((s.scheme, s.netloc, path.rstrip("/"), "", ""))


def key(url):
    """What makes two URLs the same product: host without www, and the cleaned path."""
    s = _split(product_url(url))
    host = s.netloc[4:] if s.netloc.startswith("www.") else s.netloc
    return host + s.path


def read_watchlist(d, required=True):
    path = d / "watchlist.csv"
    if not path.exists():
        if required:
            sys.exit(f"No watchlist at {path}. Run: watch.py init {d}")
        return {}
    stores = {}
    with open(path, newline="", encoding="utf-8-sig") as fh:
        for raw in csv.DictReader(fh):
            r = {k: (raw.get(k) or "").strip() for k in FIELDS}
            if not r["store"] or r["store"].startswith("#") or not (r["store_url"] or r["product_url"]):
                continue
            st = stores.setdefault(r["store"], {"url": "", "products": [], "new_arrivals": "", "social": ""})
            if r["store_url"]:
                st["url"] = store_root(r["store_url"])
            elif not st["url"]:
                st["url"] = store_root(r["product_url"])
            if r["product_url"] and key(r["product_url"]) not in {key(u) for u in st["products"]}:
                st["products"].append(product_url(r["product_url"]))
            st["new_arrivals"] = r["new_arrivals_url"] or st["new_arrivals"]
            st["social"] = r["social"] or st["social"]
    if required and not stores:
        sys.exit(f"{path} has no stores yet: add one row per competitor product.")
    return stores


# ---------- snapshots ----------

def snapshot_paths(d):
    folder = d / "snapshots"
    return sorted(p for p in folder.glob("*.json") if re.fullmatch(r"\d{4}-\d{2}-\d{2}", p.stem)) if folder.is_dir() else []


def load(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except ValueError as err:
        sys.exit(f"{path} is not valid JSON: {err}")


def pick(d, date):
    paths = snapshot_paths(d)
    if not paths:
        sys.exit(f"No snapshots in {d / 'snapshots'} yet.")
    if date:
        current = d / "snapshots" / f"{date}.json"
        if not current.exists():
            sys.exit(f"No snapshot dated {date}.")
    else:
        current = paths[-1]
    return current, [p for p in paths if p.stem < current.stem]


def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v >= 0


def validate(snap, watch=None):
    errors, warnings = [], []
    if snap.get("version") != 1:
        errors.append('"version" must be 1')
    try:
        dt.date.fromisoformat(str(snap.get("date")))
    except ValueError:
        errors.append('"date" must look like 2026-10-30')
    stores = snap.get("stores")
    if not isinstance(stores, list) or not stores:
        errors.append('"stores" must be a non-empty list')
        return errors, warnings
    named = set()
    for i, st in enumerate(stores):
        where = f"stores[{i}]"
        if not isinstance(st, dict):
            errors.append(f"{where} must be an object")
            continue
        if st.get("store"):
            where = f'store "{st["store"]}"'
            named.add(st["store"])
        else:
            errors.append(f'{where} needs "store"')
        if not str(st.get("url", "")).startswith("http"):
            errors.append(f'{where} needs a "url" starting with http')
        if st.get("listing", "tracked") not in LISTINGS:
            errors.append(f'{where}: "listing" must be one of {", ".join(LISTINGS)}')
        if not st.get("currency"):
            warnings.append(f'{where} has no "currency", so a currency change could look like a price change')
        if st.get("product_count") is not None and not (is_num(st["product_count"]) and float(st["product_count"]).is_integer()):
            errors.append(f'{where}: "product_count" must be a whole number')
        seen = {}
        for j, p in enumerate(st.get("products") or []):
            pw = f"{where}, products[{j}]"
            if not isinstance(p, dict):
                errors.append(f"{pw} must be an object")
                continue
            url = str(p.get("url", ""))
            if not url.startswith("http"):
                errors.append(f'{pw} needs a "url" starting with http')
                continue
            pw = f"{where}, {url}"
            if key(url) in seen:
                errors.append(f"{pw} is listed twice")
            seen[key(url)] = p
            if not isinstance(p.get("title"), str) or not p["title"].strip():
                errors.append(f'{pw} needs a "title"')
            if "tracked" in p and not isinstance(p["tracked"], bool):
                errors.append(f'{pw}: "tracked" must be true or false')
            if p.get("error"):
                continue
            for k in ("price_min", "price_max", "compare_at_max"):
                if p.get(k) is not None and not is_num(p[k]):
                    errors.append(f'{pw}: "{k}" must be a number or null')
            lo, hi, was = p.get("price_min"), p.get("price_max"), p.get("compare_at_max")
            if p.get("tracked") and lo is None:
                errors.append(f'{pw}: a tracked product needs "price_min", or an "error" saying why it could not be read')
            if is_num(lo) and is_num(hi) and hi + EPS < lo:
                errors.append(f"{pw}: price_max is below price_min")
            if is_num(was) and is_num(lo) and was <= lo + EPS:
                warnings.append(f'{pw}: compare_at_max is not above the price; use null when nothing is on sale')
            for k in ("variants", "in_stock"):
                v = p.get(k)
                if v is not None and (not isinstance(v, int) or isinstance(v, bool) or v < 0):
                    errors.append(f'{pw}: "{k}" must be a whole number')
            if isinstance(p.get("variants"), int) and isinstance(p.get("in_stock"), int) and p["in_stock"] > p["variants"]:
                errors.append(f"{pw}: in_stock is more than variants")
        if watch and st.get("store") in watch:
            for url in watch[st["store"]]["products"]:
                found = seen.get(key(url))
                if found is None:
                    warnings.append(f'{where}: watchlist product {url} is missing; record it, or list it with an "error"')
                elif not found.get("tracked"):
                    warnings.append(f'{where}: {url} is on the watchlist, so mark it "tracked": true')
    for name in (watch or {}):
        if name not in named:
            warnings.append(f'watchlist store "{name}" is missing from the snapshot')
    return errors, warnings


# ---------- fetch (Shopify, from a shell with open internet) ----------

class Blocked(Exception):
    """This machine can't reach the site at all (no network, or a proxy refusing it)."""


def http_get(url, timeout=25):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json, text/plain, */*"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def robots(root):
    rp = urllib.robotparser.RobotFileParser()
    try:
        rp.parse(http_get(root + "/robots.txt").decode("utf-8", "replace").splitlines())
    except urllib.error.HTTPError as err:
        rp.parse(["User-agent: *", "Disallow: /"] if err.code in (401, 403) else [])
    except urllib.error.URLError as err:
        raise Blocked(str(err.reason)) from None
    except (TimeoutError, OSError) as err:
        raise Blocked(str(err)) from None
    return rp


def get_json(url, rp):
    if not rp.can_fetch(UA, url):
        raise LookupError(f"robots.txt disallows {urlsplit(url).path}")
    try:
        body = http_get(url)
    except urllib.error.HTTPError as err:
        raise LookupError(f"HTTP {err.code}") from None
    except urllib.error.URLError as err:
        raise Blocked(str(err.reason)) from None
    except (TimeoutError, OSError) as err:
        raise LookupError(f"failed: {err}") from None
    try:
        return json.loads(body)
    except ValueError:
        raise LookupError("not JSON") from None


def money(value, cents=False):
    if value in (None, ""):
        return None
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    return round(f / 100, 2) if cents else round(f, 2)


def entry(root, p, tracked_keys, cents=False, url=None):
    """One snapshot product from Shopify product JSON (products.json items, or <product>.js with cents=True)."""
    prices, sale_was, in_stock = [], [], 0
    variants = p.get("variants") or []
    for v in variants:
        price, was = money(v.get("price"), cents), money(v.get("compare_at_price"), cents)
        if price is not None:
            prices.append(price)
            if was is not None and was > price + EPS:
                sale_was.append(was)
        in_stock += bool(v.get("available"))
    url = url or product_url(f"{root}/products/{p.get('handle', '')}")
    return {"url": url, "title": str(p.get("title", "")).strip() or url.rsplit("/", 1)[-1],
            "tracked": key(url) in tracked_keys,
            "price_min": min(prices) if prices else None, "price_max": max(prices) if prices else None,
            "compare_at_max": max(sale_was) if sale_was else None,
            "variants": len(variants), "in_stock": in_stock,
            "created_at": str(p.get("created_at") or "")[:10] or None}


def fetch_store(name, st, delay, max_pages):
    root = st["url"]
    tracked = {key(u) for u in st["products"]}
    out = {"store": name, "url": root, "listing": "tracked", "products": [], "errors": []}
    rp = robots(root)
    try:
        meta = get_json(root + "/meta.json", rp)
        if isinstance(meta, dict):
            if meta.get("currency"):
                out["currency"] = meta["currency"]
            if isinstance(meta.get("published_products_count"), int):
                out["product_count"] = meta["published_products_count"]
    except LookupError as err:
        out["errors"].append(f"meta.json: {err}")
    time.sleep(delay)
    catalog, complete = [], False
    for page in range(1, max_pages + 1):
        try:
            data = get_json(f"{root}/products.json?limit=250&page={page}", rp)
        except LookupError as err:
            out["errors"].append(f"products.json: {err}. Not a Shopify store? Record its products by hand")
            break
        batch = data.get("products") if isinstance(data, dict) else None
        if not isinstance(batch, list):
            out["errors"].append("products.json: unexpected format")
            break
        catalog += batch
        time.sleep(delay)
        if len(batch) < 250:
            complete = True
            break
    else:
        out["errors"].append(f"products.json: stopped after {max_pages} pages, so the catalog is incomplete")
    seen = set()
    for p in catalog:
        item = entry(root, p, tracked)
        if key(item["url"]) not in seen:
            seen.add(key(item["url"]))
            out["products"].append(item)
    if complete:
        out["listing"] = "full"
    for url in st["products"]:
        if key(url) in seen:
            continue
        try:
            out["products"].append({**entry(root, get_json(url + ".js", rp), tracked, cents=True, url=url),
                                    "tracked": True})
        except LookupError as err:
            out["products"].append({"url": url, "title": url.rsplit("/", 1)[-1], "tracked": True, "error": str(err)})
        time.sleep(delay)
    if not out["errors"]:
        del out["errors"]
    return out


# ---------- diff ----------

def fmt(value, currency):
    return "–" if value is None else (f"{value:,.2f} {currency}" if currency else f"{value:,.2f}")


def fmt_range(p, currency):
    lo, hi = p.get("price_min"), p.get("price_max")
    if lo is None:
        return "–"
    if hi is None or abs(hi - lo) < EPS:
        return fmt(lo, currency)
    return f"{lo:,.2f}–{hi:,.2f}" + (f" {currency}" if currency else "")


def pct(old, new):
    return (new - old) / old * 100 if old else None


def was(p, currency):
    """The "regular price" part of a sale note: exact for one price, an upper bound for a price range."""
    one_price = p.get("price_max") is None or abs(p["price_max"] - p["price_min"]) < EPS
    return f"{'was' if one_price else 'regular price up to'} {fmt(p['compare_at_max'], currency)}"


def usable(p):
    return p is not None and not p.get("error") and p.get("price_min") is not None


def cell(text):
    return str(text).replace("|", "/").replace("\n", " ")


def compare_store(cur, prev, earlier_keys):
    """Everything that changed for one store between two snapshots."""
    out = {"rows": [], "moves": [], "sale_on": [], "sale_off": [], "sold_out": [], "back": [], "new": [],
           "removed": [], "problems": [], "promo": None, "count": None, "catalog": None}
    currency = cur.get("currency") or ""
    old_currency = (prev or {}).get("currency") or ""
    comparable = not (currency and old_currency and currency != old_currency)
    if not comparable:
        out["problems"].append(f"currency changed from {old_currency} to {currency}, so prices weren't compared "
                               "(a different method or location?)")
    before = {key(p["url"]): p for p in (prev or {}).get("products", []) if p.get("url")}
    now = {key(p["url"]): p for p in cur.get("products", []) if p.get("url")}
    for k, p in now.items():
        if not p.get("tracked"):
            continue
        if p.get("error"):
            out["problems"].append(f"[{cell(p.get('title', p['url']))}]({p['url']}) couldn't be read: {p['error']}")
            continue
        old = before.get(k)
        row = {"p": p, "old": old if usable(old) else None, "change": "", "sale": "", "stock": ""}
        if row["old"] and comparable:
            o = row["old"]
            lo_change = abs(p["price_min"] - o["price_min"]) >= EPS
            hi_change = (p.get("price_max") is not None and o.get("price_max") is not None
                         and abs(p["price_max"] - o["price_max"]) >= EPS)
            if lo_change or hi_change:
                change = pct(o["price_min"], p["price_min"]) if lo_change else pct(o["price_max"], p["price_max"])
                row["change"] = f"{'↓' if change < 0 else '↑'} {abs(change):.1f}%"
                out["moves"].append((change, p, o))
            else:
                row["change"] = "same"
        elif row["old"] and not comparable:
            row["change"] = "not compared (currency)"
        elif prev is not None and not row["old"]:
            row["change"] = "new to the watch"
        on, was_on = p.get("compare_at_max") is not None, bool(row["old"]) and row["old"].get("compare_at_max") is not None
        if on:
            row["sale"] = f"on sale ({was(p, currency)})"
            if row["old"] and not was_on:
                row["sale"] += ", started"
                out["sale_on"].append(p)
        elif was_on:
            row["sale"] = "sale ended"
            out["sale_off"].append(p)
        if isinstance(p.get("in_stock"), int):
            row["stock"] = f"{p['in_stock']}/{p['variants']}" if isinstance(p.get("variants"), int) else str(p["in_stock"])
            old_stock = row["old"].get("in_stock") if row["old"] else None
            if isinstance(old_stock, int):
                if p["in_stock"] == 0 and old_stock > 0:
                    row["stock"] += ", sold out"
                    out["sold_out"].append(p)
                elif old_stock == 0 and p["in_stock"] > 0:
                    row["stock"] += ", back in stock"
                    out["back"].append(p)
        out["rows"].append(row)
    for k, o in before.items():
        if o.get("tracked") and k not in now:
            out["problems"].append(f"[{cell(o.get('title', o['url']))}]({o['url']}) is missing from this snapshot")
    listing, old_listing = cur.get("listing", "tracked"), (prev or {}).get("listing", "tracked")
    if prev and listing in ("newest", "full") and old_listing in ("newest", "full"):
        out["new"] = [p for k, p in now.items() if k not in earlier_keys]
        if listing == "full" and old_listing == "full":
            out["removed"] = [o for k, o in before.items() if k not in now]
            drops = raises = 0
            moves = []
            for k, p in now.items():
                o = before.get(k)
                if p.get("tracked") or not (usable(p) and usable(o)) or not comparable:
                    continue
                if abs(p["price_min"] - o["price_min"]) >= EPS:
                    change = pct(o["price_min"], p["price_min"])
                    drops, raises = drops + (change < 0), raises + (change > 0)
                    moves.append((change, p, o))
            if moves:
                moves.sort(key=lambda m: -abs(m[0]))
                out["catalog"] = (drops, raises, moves[:5])
    promo, old_promo = (cur.get("promo") or "").strip(), ((prev or {}).get("promo") or "").strip()
    if prev and " ".join(promo.lower().split()) != " ".join(old_promo.lower().split()):
        out["promo"] = (old_promo, promo)
    if prev and is_num(cur.get("product_count")) and is_num(prev.get("product_count")) \
            and cur["product_count"] != prev["product_count"]:
        out["count"] = (prev["product_count"], cur["product_count"])
    for err in cur.get("errors") or []:
        out["problems"].append(str(err))
    return out


def build_brief(cur, prev, earlier):
    date = cur["date"]
    lines = [f"# Competitor watch: {date}", ""]
    if prev:
        method = f"Method: {cur.get('method', 'not recorded')}"
        if prev.get("method") and prev.get("method") != cur.get("method"):
            method += f" (last time: {prev['method']}; numbers may differ for that reason alone)"
        lines += [f"Compared with {prev['date']}. {method}.", ""]
    else:
        lines += ["Baseline: the first snapshot. Changes show from the next one.", ""]
    prev_stores = {s.get("store"): s for s in (prev or {}).get("stores", [])}
    summary, sections = [], {"new": [], "removed": [], "promos": [], "catalog": [], "problems": []}
    table = ["| Store | Product | Last time | Now | Change | Sale | Stock |", "|---|---|---|---|---|---|---|"]
    for st in cur.get("stores", []):
        name = st.get("store", "?")
        currency = st.get("currency") or ""
        earlier_keys = {key(p["url"]) for snap in earlier for s in snap.get("stores", [])
                        if s.get("store") == name for p in s.get("products", []) if p.get("url")}
        prev_store = prev_stores.get(name)
        old_currency = (prev_store or {}).get("currency") or currency
        f = compare_store(st, prev_store, earlier_keys)
        for row in f["rows"]:
            p, o = row["p"], row["old"]
            table.append(f"| {cell(name)} | [{cell(p['title'])}]({p['url']}) | {fmt_range(o, old_currency) if o else '–'} | "
                         f"{fmt_range(p, currency)} | {row['change']} | {row['sale']} | {row['stock']} |")
        for change, p, o in sorted(f["moves"], key=lambda m: m[0]):
            word = "down" if change < 0 else "up"
            summary.append(f"{name}: {p['title']} {word} {abs(change):.1f}%, "
                           f"{fmt_range(o, old_currency)} → {fmt_range(p, currency)}.")
        summary += [f"{name}: {p['title']} went on sale ({was(p, currency)})." for p in f["sale_on"]]
        summary += [f"{name}: the sale on {p['title']} ended." for p in f["sale_off"]]
        summary += [f"{name}: {p['title']} sold out." for p in f["sold_out"]]
        summary += [f"{name}: {p['title']} is back in stock." for p in f["back"]]
        if f["new"]:
            titles = ", ".join(p["title"] for p in f["new"][:3]) + (" and more" if len(f["new"]) > 3 else "")
            summary.append(f"{name}: {len(f['new'])} new product{'s' * (len(f['new']) != 1)} ({titles}).")
            for p in f["new"]:
                price = f", {fmt_range(p, currency)}" if p.get("price_min") is not None else ""
                created = f" (created {p['created_at']})" if p.get("created_at") else ""
                sections["new"].append(f"- {name}: [{cell(p['title'])}]({p['url']}){price}{created}")
        if f["removed"]:
            summary.append(f"{name}: {len(f['removed'])} product{'s' * (len(f['removed']) != 1)} removed or unpublished.")
            sections["removed"] += [f"- {name}: [{cell(o['title'])}]({o['url']})" for o in f["removed"]]
        if f["promo"]:
            old, new = f["promo"]
            if new and old:
                summary.append(f"{name}: promo changed to “{new}” (was “{old}”).")
            elif new:
                summary.append(f"{name}: new promo “{new}”.")
            else:
                summary.append(f"{name}: promo “{old}” ended.")
        if st.get("promo"):
            sections["promos"].append(f"- {name}: “{st['promo'].strip()}”" + (" (new this week)" if f["promo"] else ""))
        if f["count"]:
            summary.append(f"{name}: {f['count'][0]} → {f['count'][1]} products in the store.")
        if f["catalog"]:
            drops, raises, top = f["catalog"]
            summary.append(f"{name}: across the rest of the catalog, {drops} price drop{'s' * (drops != 1)} "
                           f"and {raises} price rise{'s' * (raises != 1)}.")
            sections["catalog"] += [f"- {name}: [{cell(p['title'])}]({p['url']}) {fmt_range(o, currency)} → "
                                    f"{fmt_range(p, currency)} ({'↓' if c < 0 else '↑'} {abs(c):.1f}%)" for c, p, o in top]
        sections["problems"] += [f"- {name}: {msg}" for msg in f["problems"]]
    lines += ["## Summary", ""]
    if prev:
        lines += [f"- {s}" for s in summary] or [f"- No changes since {prev['date']}."]
    else:
        tracked = sum(1 for st in cur.get("stores", []) for p in st.get("products", []) if p.get("tracked"))
        lines.append(f"- Watching {tracked} product{'s' * (tracked != 1)} at {len(cur.get('stores', []))} "
                     f"store{'s' * (len(cur.get('stores', [])) != 1)}.")
    lines.append("")
    if len(table) > 2:
        lines += ["## Tracked products", ""] + table + [""]
    for title, k in (("New products", "new"), ("Removed or unpublished", "removed"), ("Promos", "promos"),
                     ("Biggest moves across each catalog", "catalog"), ("Couldn't check", "problems")):
        if sections[k]:
            lines += [f"## {title}", ""] + sections[k] + [""]
    lines += ["## Posts and launches", "",
              f"{TODO} what the competitors posted or announced since the last snapshot, from their social links "
              "and sites (read-only).", "",
              "## What it means for us", "",
              f"{TODO} one to three bullets on what to do about these changes, or \"nothing to do this week\".", ""]
    return "\n".join(lines), summary


# ---------- commands ----------

def cmd_init(args):
    d = Path(args.dir)
    (d / "snapshots").mkdir(parents=True, exist_ok=True)
    (d / "briefs").mkdir(exist_ok=True)
    path = d / "watchlist.csv"
    if path.exists():
        print(f"{path} already exists; left as it is.")
    else:
        with open(path, "w", newline="", encoding="utf-8") as fh:
            writer = csv.writer(fh)
            writer.writerow(FIELDS)
            writer.writerow(["# Example Store", "https://example-store.com",
                             "https://example-store.com/products/example-product",
                             "https://example-store.com/collections/new-arrivals",
                             "https://www.tiktok.com/@examplestore",
                             "Rows starting with # are ignored. One row per product; leave product_url empty to add a store alone"])
        print(f"Created {path}, {d / 'snapshots'} and {d / 'briefs'}. Fill in the watchlist, one row per competitor product.")
    return 0


def cmd_fetch(args):
    d = Path(args.dir)
    watch = read_watchlist(d)
    date = args.date or dt.date.today().isoformat()
    out = d / "snapshots" / f"{date}.json"
    if out.exists() and not args.force:
        sys.exit(f"{out} already exists; pass --force to replace it.")
    snap = {"version": 1, "date": date, "method": "shell", "stores": []}
    for name, st in watch.items():
        try:
            store = fetch_store(name, st, args.delay, args.max_pages)
        except Blocked as err:
            sys.exit(f"This machine can't reach {st['url']} ({err}). Cloud sessions usually block the shell from "
                     "store sites: gather the numbers with Claude's fetch tools and write the snapshot by hand "
                     "(see references/fetching.md). Nothing was written.")
        snap["stores"].append(store)
        tracked = sum(1 for p in store["products"] if p.get("tracked"))
        count = len(store["products"])
        print(f"{name}: {count} product{'s' * (count != 1)} ({store['listing']}), {tracked} tracked"
              + (f"; problems: {'; '.join(store['errors'])}" if store.get("errors") else ""))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(snap, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    errors, warnings = validate(snap, watch)
    for w in warnings:
        print(f"warning: {w}")
    print(f"Wrote {out}")
    return 1 if errors else 0


def cmd_check(args):
    d = Path(args.dir)
    current, _ = pick(d, args.date)
    errors, warnings = validate(load(current), read_watchlist(d, required=False))
    for e in errors:
        print(f"error: {e}")
    for w in warnings:
        print(f"warning: {w}")
    print(f"{current.name}: {len(errors)} error{'s' * (len(errors) != 1)}, {len(warnings)} warning{'s' * (len(warnings) != 1)}.")
    return 1 if errors else 0


def cmd_diff(args):
    d = Path(args.dir)
    current, earlier_paths = pick(d, args.date)
    cur = load(current)
    errors, _ = validate(cur, read_watchlist(d, required=False))
    if errors:
        print("\n".join(f"error: {e}" for e in errors))
        sys.exit(f"Fix {current.name} first (run: watch.py check {d}).")
    earlier = [load(p) for p in earlier_paths]
    prev = earlier[-1] if earlier else None
    brief, summary = build_brief(cur, prev, earlier)
    out = d / "briefs" / f"{cur['date']}.md"
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists() and TODO not in out.read_text(encoding="utf-8") and not args.force:
        sys.exit(f"{out} already has notes written into it; pass --force to replace it.")
    out.write_text(brief, encoding="utf-8")
    print(f"Wrote {out}" + (f" (compared with {prev['date']})" if prev else " (baseline)"))
    for s in summary[:10]:
        print(f"- {s}")
    if not summary and prev:
        print("- No changes.")
    print(f'Next: replace the two "{TODO}" lines in the brief.')
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("init", "fetch", "check", "diff"):
        p = sub.add_parser(name)
        p.add_argument("dir", help="the watch folder, e.g. watch")
        if name != "init":
            p.add_argument("--date", help="YYYY-MM-DD (default: today for fetch, the newest snapshot otherwise)")
        if name in ("fetch", "diff"):
            p.add_argument("--force", action="store_true", help="replace an existing file")
        if name == "fetch":
            p.add_argument("--delay", type=float, default=1.0, help="seconds between requests (default 1)")
            p.add_argument("--max-pages", type=int, default=8, help="catalog pages of 250 to read (default 8)")
    args = ap.parse_args()
    return {"init": cmd_init, "fetch": cmd_fetch, "check": cmd_check, "diff": cmd_diff}[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
