#!/usr/bin/env python3
"""Check a current-affairs day file and rebuild index.json, week-*.json and month-*.json in ca/.

  python3 tools/check_ca.py 2026-12-27   check one day
  python3 tools/check_ca.py              check every day file

Exit code 0 = clean and lists rebuilt. Non-zero = problems listed, lists left as they were.
"""
import datetime as dt
import json
import os
import re
import sys
from pathlib import Path

CA = Path(__file__).resolve().parent.parent / "ca"
CATS = ["Gujarat", "Polity", "Schemes", "Economy", "Reports", "Science", "Environment", "Defence",
        "International", "Awards", "Persons", "Culture", "Sports"]  # order of the month summary
REGS = {"Gujarat", "India", "World"}
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
STOP = set("a an the of in on at to for and by with from as is are be its his her new india indian "
           "gujarat first after over into".split())


def text(x):
    return isinstance(x, str) and bool(x.strip())


def key(s):
    return " ".join(re.findall(r"[a-z0-9]+", s.lower()))


def wordset(s):
    return {w for w in key(s).split() if w not in STOP}


def words(s):
    return len(s.split())


def check_img(im, w, E):
    """null, or a free Wikimedia Commons picture with credit, licence and page."""
    if im is None:
        return
    if not isinstance(im, dict) or not all(text(im.get(k)) for k in ("u", "credit", "lic", "page")):
        E.append(f"{w}: img needs u, credit, lic and page, or null")
        return
    if not re.match(r"https://([a-z0-9-]+\.)*wikimedia\.org/", im["u"]):
        E.append(f"{w}: img.u is not a Wikimedia file")
    if not im["page"].startswith("https://commons.wikimedia.org/wiki/File:"):
        E.append(f"{w}: img.page is not a Commons file page")
    if not free_licence(im["lic"]):
        E.append(f"{w}: licence {im['lic']!r} is not free")


def free_licence(s):
    s = str(s).strip().lower()
    if re.search(r"\bn[cd]\b", s):
        return False
    return bool(re.match(r"(cc0|cc[ -]by([ -]sa)?([ -]\d.*)?$|public domain|pd\b|godl|attribution$)", s))


def same_story(a, b):
    """Same headline, or nearly all important words shared."""
    if key(a) == key(b):
        return True
    x, y = wordset(a), wordset(b)
    return min(len(x), len(y)) >= 4 and len(x & y) / len(x | y) >= 0.7


def day_files():
    return sorted(p for p in CA.glob("*.json") if DAY.match(p.stem))


def check_items(d, items, E):
    if not isinstance(items, list):
        E.append("items is not a list")
        return
    if not 10 <= len(items) <= 14:
        E.append(f"{len(items)} items, need 10-14")
    ids, heads = set(), []
    for n, it in enumerate(items, 1):
        w = f"item {n}"
        if not isinstance(it, dict):
            E.append(f"{w}: not an object")
            continue
        i = it.get("id")
        if not (isinstance(i, str) and re.fullmatch(re.escape(d) + r"-\d+", i)):
            E.append(f"{w}: id must look like {d}-{n}, found {i!r}")
        if i in ids:
            E.append(f"{w}: id {i} used twice")
        ids.add(i)
        t = it.get("t")
        if not text(t):
            E.append(f"{w}: no headline")
        else:
            for m, other in heads:
                if same_story(t, other):
                    E.append(f"{w}: same story as item {m}: {t}")
            heads.append((n, t))
        if it.get("cat") not in CATS:
            E.append(f"{w}: category {it.get('cat')!r} not allowed")
        if it.get("reg") not in REGS:
            E.append(f"{w}: reg {it.get('reg')!r} not allowed")
        sh = it.get("short")
        if not text(sh):
            E.append(f"{w}: no short text")
        elif not 38 <= words(sh) <= 65:
            E.append(f"{w}: short has {words(sh)} words, need 38-65")
        one = it.get("one")
        if not text(one):
            E.append(f"{w}: no one-liner")
        elif words(one) > 22:
            E.append(f"{w}: one has {words(one)} words, at most 22")
        if "img" not in it:
            E.append(f"{w}: img missing (use null)")
        else:
            check_img(it["img"], w, E)
        if not isinstance(it.get("imgq"), str):
            E.append(f"{w}: imgq missing (may be empty)")
        body = it.get("body")
        if body is None:
            pass
        elif not (isinstance(body, list) and body and all(text(p) for p in body)):
            E.append(f"{w}: body must be a list of paragraphs")
        else:
            c = sum(map(words, body))
            if not 90 <= c <= 150:
                E.append(f"{w}: body has {c} words, need 90-150")
        facts = it.get("facts")
        if not (isinstance(facts, list) and 2 <= len(facts) <= 4 and all(text(f) for f in facts)):
            E.append(f"{w}: needs 2-4 facts")
        if "upd" in it and not (text(it["upd"]) and words(it["upd"]) <= 22):
            E.append(f"{w}: upd (what changed) must be 1-22 words, or left out")
        if not text(it.get("static")):
            E.append(f"{w}: no static line")
        src = it.get("src")
        if not (isinstance(src, list) and src and all(isinstance(s, dict) for s in src)):
            E.append(f"{w}: no source")
        else:
            for s in src:
                if not text(s.get("n")):
                    E.append(f"{w}: source without a name")
                if not re.match(r"https?://[^\s/]+/\S+", str(s.get("u", ""))):
                    E.append(f"{w}: source must be a full page link, found {s.get('u')!r}")
            if not any(str(s.get("u", "")).startswith("https://") for s in src):
                E.append(f"{w}: no https source")
    g = sum(1 for it in items if isinstance(it, dict) and it.get("reg") == "Gujarat")
    if g < 3:
        E.append(f"only {g} items with reg Gujarat, need 3")


def check_quiz(quiz, E):
    if not isinstance(quiz, list) or len(quiz) != 10:
        E.append(f"quiz has {len(quiz) if isinstance(quiz, list) else 'no'} questions, need exactly 10")
    if not isinstance(quiz, list):
        return
    pos, longest, seen = [0] * 4, 0, set()
    for n, q in enumerate(quiz, 1):
        w = f"quiz {n}"
        if not isinstance(q, dict):
            E.append(f"{w}: not an object")
            continue
        if not text(q.get("q")):
            E.append(f"{w}: no question")
        elif key(q["q"]) in seen:
            E.append(f"{w}: question asked twice")
        else:
            seen.add(key(q["q"]))
        if not text(q.get("e")):
            E.append(f"{w}: no explanation")
        o, a = q.get("o"), q.get("a")
        good_a = type(a) is int and 0 <= a <= 3
        if not good_a:
            E.append(f"{w}: a must be 0, 1, 2 or 3")
        if not (isinstance(o, list) and len(o) == 4 and all(text(x) for x in o)
                and len({x.strip().lower() for x in o}) == 4):
            E.append(f"{w}: needs 4 distinct text options")
            continue
        if re.search(r"\b(all|none) of (the )?(above|these)\b", " | ".join(o).lower()):
            E.append(f"{w}: 'all/none of the above' is not allowed")
        ln = [len(x.strip()) for x in o]
        if max(ln) - min(ln) > 25 and max(ln) > 2 * min(ln):
            E.append(f"{w}: options differ too much in length {ln}")
        if good_a:
            pos[a] += 1
            if ln[a] == max(ln) and ln.count(max(ln)) == 1:
                longest += 1
    if longest > 4:
        E.append(f"right option is the longest in {longest} questions, at most 4")
    if len(quiz) == 10 and (max(pos) > 4 or min(pos) < 1):
        E.append(f"right answers badly spread over 0-3: {pos}")


def check_repeats(d, items, E):
    d0 = dt.date.fromisoformat(d)
    for p in day_files():
        if not 1 <= (d0 - dt.date.fromisoformat(p.stem)).days <= 7:
            continue
        try:
            old = json.loads(p.read_text(encoding="utf-8"))["items"]
        except (ValueError, KeyError, TypeError):
            E.append(f"cannot read {p.name} to compare headlines")
            continue
        for n, it in enumerate(items, 1):
            for o in old:
                if not it.get("upd") and same_story(str(it.get("t", "")), str(o.get("t", ""))):
                    E.append(f"item {n}: headline already used on {p.stem}: {it.get('t')}")


def validate(d, x):
    """All problems of a day file given as an object."""
    if not isinstance(x, dict):
        return ["file is not an object"]
    E = []
    if x.get("d") != d:
        E.append(f"d is {x.get('d')!r}, file name says {d}")
    check_items(d, x.get("items"), E)
    check_quiz(x.get("quiz"), E)
    if isinstance(x.get("items"), list) and all(isinstance(i, dict) for i in x["items"]):
        check_repeats(d, x["items"], E)
    return E


def check(d):
    p = CA / f"{d}.json"
    try:
        dt.date.fromisoformat(d)
        x = json.loads(p.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return [f"{p} does not exist"], None
    except ValueError as e:
        return [f"not valid: {e}"], None
    return validate(d, x), x


def write(name, x):
    """Write only when the content really changed. True = written."""
    p, new = CA / name, json.dumps(x, ensure_ascii=False, indent=1) + "\n"
    if p.exists() and p.read_text(encoding="utf-8") == new:
        return False
    tmp = CA / (name + ".tmp")
    tmp.write_text(new, encoding="utf-8")
    os.replace(tmp, p)
    return True


def build_index(touch=False):
    """index.json + one file per ISO week (Monday-Sunday) + one per month, only from the "one" lines."""
    days, weeks, months = [], {}, {}
    for p in day_files():
        x, day = json.loads(p.read_text(encoding="utf-8")), dt.date.fromisoformat(p.stem)
        days.insert(0, {"d": p.stem, "n": len(x["items"]), "heads": [i["t"] for i in x["items"][:3]]})
        line = lambda i, **more: {"id": i["id"], **more, "one": i.get("one") or i["t"], "cat": i["cat"], "reg": i["reg"]}
        y, w, wd = day.isocalendar()
        k = f"{y}-W{w:02d}"
        mon = day - dt.timedelta(days=wd - 1)
        wk = weeks.setdefault(k, {"w": k, "from": str(mon), "to": str(mon + dt.timedelta(days=6)), "n": 0, "days": []})
        wk["days"].append({"d": p.stem, "items": [line(i) for i in x["items"]]})
        wk["n"] += len(x["items"])
        mo = months.setdefault(p.stem[:7], {"m": p.stem[:7], "n": 0, "days": 0, "cats": {}})
        mo["n"] += len(x["items"])
        mo["days"] += 1
        for i in x["items"]:
            mo["cats"].setdefault(i["cat"], []).append(line(i, d=p.stem))
    for mo in months.values():
        mo["cats"] = [{"cat": c, "items": mo["cats"][c]} for c in CATS if c in mo["cats"]]
    changed = [write(f"week-{k}.json", v) for k, v in weeks.items()] + [write(f"month-{k}.json", v) for k, v in months.items()]
    keep = {f"week-{k}.json" for k in weeks} | {f"month-{k}.json" for k in months}
    for p in [*CA.glob("week-*.json"), *CA.glob("month-*.json")]:
        if p.name not in keep:
            p.unlink()
            changed.append(True)
    idx = {"days": days,
           "weeks": [{k: v[k] for k in ("w", "from", "to", "n")} for _, v in sorted(weeks.items(), reverse=True)],
           "months": [{k: v[k] for k in ("m", "n")} for _, v in sorted(months.items(), reverse=True)]}
    try:
        old = json.loads((CA / "index.json").read_text(encoding="utf-8"))
        updated = old.pop("updated")
    except (OSError, ValueError, KeyError, AttributeError):
        old = updated = None
    if touch or any(changed) or old != idx:
        updated = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    write("index.json", {"updated": updated, **idx})
    return f"{len(days)} day(s), {len(weeks)} week(s), {len(months)} month(s)"


def main(args):
    if len(args) > 1 or (args and not DAY.match(args[0])):
        print(__doc__)
        return 2
    days = args or [p.stem for p in day_files()]
    if not days:
        print("no day files in", CA)
        return 1
    bad = 0
    for d in days:
        E, x = check(d)
        if E:
            bad += 1
            print(f"{d}: {len(E)} problem(s)")
            for e in E:
                print("  -", e)
        else:
            g = sum(i["reg"] == "Gujarat" for i in x["items"])
            print(f"{d}: OK ({len(x['items'])} items, {g} Gujarat, 10 questions)")
    if bad:
        print("lists not rebuilt")
        return 1
    try:
        print("lists rebuilt:", build_index())
    except (ValueError, KeyError, TypeError) as e:
        print("lists not rebuilt, another day file is broken:", repr(e))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
