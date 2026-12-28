#!/usr/bin/env python3
"""Tests for news_gemini.py, check_ca.py and push_ca.sh with made-up feeds and a made-up Gemini. No internet, no key.

  python3 tools/test_news.py
"""
import contextlib
import datetime as dt
import io
import json
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import urllib.parse
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import check_ca as ca  # noqa: E402
import news_gemini as ng  # noqa: E402

KEY = "AIza-test-key-never-printed"
NOW = dt.datetime(2027, 1, 5, 5, 20, tzinfo=ng.IST)
D = "2027-01-05"
WORDS = ("harbour textile glacier orchid satellite railway mineral pottery cotton turbine library museum bridge canal forest dairy ceramic saltpan "
         "observatory monsoon granary lighthouse vaccine compass").split()
MORE = "alpha amber basalt birch cobalt coral copper cedar flint garnet hazel indigo ivory jade jute lotus maple marble nickel olive onyx pearl quartz teak".split()
PLACES = "Bhuj Rajkot Surat Dwarka Mehsana Jaipur Patna Kochi Shimla Nagpur Ranchi Imphal Panaji Leh Agartala Kohima Madurai Cuttack Gwalior Varanasi Hubli Tezpur Alwar Karnal".split()


def story(k, guj):
    w, w2, p = WORDS[k], MORE[k], PLACES[k]
    n = 137 + 11 * k
    t = f"{w.capitalize()} {w2} mission opened at {p} with {n} centres"
    x = (f"The {w} {w2} mission was opened at {p}{' in Gujarat' if guj else ''} by Governor Meera Solanki on 4 January 2027. It has {n} centres and "
         f"costs Rs {n + 400} crore over five years. The {w} board says farmers, students and workers near {p} will receive free {w2} training, "
         f"while small firms can borrow equipment. A yearly {w} report will show progress to the public and the {w2} council will check quality.")
    return {"t": t, "x": x, "w": w, "w2": w2, "p": p, "n": n, "guj": guj, "u": f"https://deshgujarat.com/2027/01/04/{w}-{k}/"}


STORIES = [story(k, k < 5) for k in range(24)]


def rss(st, when="Mon, 04 Jan 2027 16:00:00 +0530"):
    return ('<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>' + "".join(
        f"<item><title>{s['t']}</title><link>{s['u']}</link><pubDate>{when}</pubDate><description><![CDATA[<p>{s['x']}</p>"
        f"The post {s['t']} appeared first on DeshGujarat.]]></description></item>" for s in st) + "</channel></rss>").encode()


def card(item, n, s, bad=""):
    w, w2, p = s["w"], s["w2"], s["p"]
    short = (f"Farmers, students and workers around {p} get a new {w} {w2} mission. Governor Meera Solanki opened it on 4 January 2027. "
             f"There are {s['n']} centres, and the plan costs Rs {s['n'] + 400} crore. Training in {w2} is free, and small firms may borrow equipment. "
             f"Each year a report tells the public how the {w} work is going{bad}.")
    return {"item": item, "t": f"{p} gets a {w} {w2} mission with {s['n']} centres", "short": short,
            "one": f"The {w} {w2} mission at {p} has {s['n']} centres and costs Rs {s['n'] + 400} crore.",
            "facts": [f"Place: {p}", f"Opened by Governor Meera Solanki on 4 January 2027"], "used": [n], "static": 1, "imgq": f"{w} building"}


class Fake:
    """Stands in for ng.Web. `plan` holds special answers for the first Gemini calls."""

    def __init__(self, stories=STORIES, plan=(), models=("gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3-pro-image"), spoil=None, commons=None, robots=b""):
        self.st, self.plan, self.ids, self.spoil, self.commons, self.robots = stories, list(plan), models, spoil or (lambda c, s: c), commons, robots
        self.asked, self.slept, self.headers, self.urls = [], 0, [], []

    def sleep(self, s):
        self.slept += s

    def get(self, url, headers=None, limit=0):
        self.urls.append(url)
        if url.startswith(ng.GEMINI):
            self.headers.append(headers)
            return 200, json.dumps({"models": [{"name": "models/" + m, "supportedGenerationMethods": ["generateContent"]} for m in self.ids]}).encode()
        if url.startswith(ng.COMMONS):
            if self.commons is None:
                raise OSError("no net")
            return 200, json.dumps({"query": {"pages": self.commons}}).encode()
        if url.endswith("/robots.txt"):
            return (200, self.robots) if self.robots else (404, b"")
        if url == "https://deshgujarat.com/feed/":
            return 200, rss(self.st)
        if "business-standard" in url:
            return 200, b"<html>not a feed"
        if "thehindu" in url:
            raise TimeoutError
        return 403, b"no"

    def post(self, url, body, headers):
        self.headers.append(headers)
        model, prompt = re.search(r"models/([^:]+):", url)[1], body["contents"][0]["parts"][0]["text"]
        self.asked.append((model, prompt))
        if self.plan:
            a = self.plan.pop(0)
            if a:
                return a
        return 200, json.dumps({"candidates": [{"content": {"parts": [{"text": "thinking", "thought": True}, {"text": json.dumps(self.answer(prompt))}]}}]}).encode()

    def verdict(self, k, line):
        return {"card": k, "verdict": "new", "old": 0, "change": ""}

    def answer(self, p):
        if "NEWS LIST" in p:
            n = int(re.search(r"Choose the (\d+)", p)[1])
            out = []
            for m in re.finditer(r"(?m)^(\d+) \| ([^|]+) \| ([^|]+) \| (.*)$", p.split("NEWS LIST")[1]):
                s = next(s for s in STORIES if s["t"] in m[4])
                out.append({"inputs": [int(m[1]), 9999], "cat": "Gujarat" if s["guj"] else ca.CATS[1 + s["n"] % 12], "reg": "Gujarat" if s["guj"] else "India"})
            return {"picks": out[:n]}
        if "\n\nOLD\n" in p:
            return {"rows": [self.verdict(int(m[1]), m[2]) for m in re.finditer(r"(?m)^(1\d\d)\. (.*)$", p.split("\nNEW\n")[1])]}
        if "=== ITEM" in p:
            out = []
            for m in re.finditer(r"=== ITEM (\d+) .*?\n\[text (\d+)\] [^:]*: (.*)", p):
                s = next(s for s in STORIES if s["t"] in m[3])
                out.append(self.spoil(card(int(m[1]), int(m[2]), s), s))
            return {"cards": out}
        qs = []
        for m in re.finditer(r"(?m)^(\d+)\. (\w+) gets a (\w+ \w+) mission with (\d+) centres", p.split("CARDS\n")[1]):
            n = int(m[4])
            qs.append({"item": int(m[1]), "q": f"How many centres does the {m[3]} mission at {m[2]} have?", "options": [str(n), str(n + 20), str(n - 30), str(n + 55)], "right": str(n), "e": f"It has {n} centres."})
            qs.append({"item": int(m[1]), "q": f"Where was the {m[3]} mission opened in January 2027?", "options": ["A) " + m[2], "B) Bhopal", "C) Mysuru", "D) Nashik"], "right": m[2], "e": f"It was opened at {m[2]}."})
        return {"questions": qs[:int(re.search(r"Write (\d+)", p)[1])]}


def err(code, status, msg="", details=()):
    return code, json.dumps({"error": {"code": code, "status": status, "message": msg, "details": list(details)}}).encode()


BAD_JSON = (200, json.dumps({"candidates": [{"content": {"parts": [{"text": '{"picks": [{"inputs": [1'}]}}]}).encode())
MINUTE = err(429, "RESOURCE_EXHAUSTED", "Quota exceeded", [{"violations": [{"quotaId": "GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}]}, {"retryDelay": "17s"}])
DAY = err(429, "RESOURCE_EXHAUSTED", "Quota exceeded", [{"violations": [{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}])


class News(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp)
        self.old = ca.CA
        ca.CA = self.tmp
        self.addCleanup(setattr, ca, "CA", self.old)

    def go(self, web, *argv, key=KEY, now=NOW):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = ng.run(list(argv), web=web, key=key, now=now, rnd=random.Random(4))
        self.assertNotIn(KEY, out.getvalue())
        return code, out.getvalue()

    def day(self):
        return json.loads((self.tmp / f"{D}.json").read_text(encoding="utf-8"))

    def test_good_day(self):
        w = Fake()
        code, out = self.go(w)
        self.assertEqual(code, 0, out)
        x = self.day()
        self.assertEqual(ca.validate(D, x), [])
        self.assertEqual(len(x["items"]), 12)
        self.assertGreaterEqual(sum(i["reg"] == "Gujarat" for i in x["items"]), 3)
        self.assertTrue(all(s["u"] in {t["u"] for t in STORIES} for i in x["items"] for s in i["src"]))
        self.assertLessEqual(len(w.asked), 6)
        self.assertGreaterEqual(w.slept, ng.GAP * (len(w.asked) - 1) - 1)
        self.assertTrue(all(h["x-goog-api-key"] == KEY for h in w.headers))
        self.assertFalse([u for u in w.urls if KEY in u])
        self.assertTrue(all(a[0] == "gemini-3.5-flash-lite" for a in w.asked))
        idx = json.loads((self.tmp / "index.json").read_text())
        self.assertEqual((idx["weeks"][0]["w"], idx["months"][0]["m"], idx["days"][0]["n"]), ("2027-W01", "2027-01", 12))
        (self.tmp / "status.json").write_text(json.dumps({"ran": f"{D}T05:24:00+05:30", "latest": D}, indent=1))
        # second run of the morning: no Gemini call, no change
        before, w2 = {p.name: p.read_bytes() for p in self.tmp.iterdir()}, Fake()
        self.assertEqual(self.go(w2, key="")[0], 0)
        self.assertEqual((w2.asked, before), ([], {p.name: p.read_bytes() for p in self.tmp.iterdir()}))

    def test_dry_run_saves_nothing(self):
        code, out = self.go(Fake(), "--dry-run", "--force")
        self.assertEqual((code, list(self.tmp.iterdir())), (0, []))
        self.assertIn('"quiz"', out)

    def test_bad_json_is_asked_again(self):
        w = Fake(plan=[BAD_JSON])
        self.assertEqual(self.go(w)[0], 0)
        self.assertIn("not usable JSON", self.go(Fake(plan=[BAD_JSON]), "--force")[1])

    def test_only_bad_json(self):
        code, out = self.go(Fake(plan=[BAD_JSON] * 60))
        self.assertEqual((code, list(self.tmp.glob("20*"))), (1, []))
        self.assertIn("Nothing was saved", out)

    def test_invented_number_name_link_and_copy_are_refused(self):
        def spoil(c, s):
            if s is STORIES[6]:
                c["one"] = c["one"].replace(str(s["n"]), "9876")
            if s is STORIES[7]:
                c["short"] = c["short"].replace("Meera Solanki", "Rakesh Bhandari")
            if s is STORIES[8]:
                c["facts"].append("See https://example.com/x")
            if s is STORIES[9]:
                c["short"] = " ".join(s["x"].split()[:55])
            if s is STORIES[10]:
                c["used"] = [777]
            return c
        code, out = self.go(Fake(spoil=spoil))
        self.assertEqual(code, 0, out)
        for sign in ("numbers not in the text: 9876", "names not in the text: Rakesh, Bhandari", "web address", "copied words", "used does not name"):
            self.assertIn(sign, out)
        ones = json.dumps(self.day())
        for k in (6, 7, 8, 9, 10):
            self.assertNotIn(STORIES[k]["u"], ones)

    def test_repair_turn_gets_the_reason(self):
        seen = []

        def spoil(c, s):
            if s is STORIES[6] and not seen:
                seen.append(1)
                c["one"] = c["one"].replace("crore", "lakh crore")
            return c
        w = Fake(spoil=spoil)
        self.assertEqual(self.go(w)[0], 0)
        self.assertTrue(any("was refused: numbers not in the text" in p for _, p in w.asked))

    def test_minute_limit_waits_and_day_limit_changes_model(self):
        w = Fake(plan=[MINUTE, None])
        code, out = self.go(w)
        self.assertEqual(code, 0)
        self.assertIn("waiting 19 s", out)
        w = Fake(plan=[DAY])
        code, out = self.go(w, "--force")
        self.assertEqual(code, 0)
        self.assertEqual([m for m, _ in w.asked[:2]], ["gemini-3.5-flash-lite", "gemini-3.8-flash"])
        self.assertNotIn("gemini-3.5-flash-lite", [m for m, _ in w.asked[1:]])

    def test_busy_and_schema_refused(self):
        w = Fake(plan=[err(503, "UNAVAILABLE"), err(400, "INVALID_ARGUMENT", "Unknown name responseJsonSchema")])
        self.assertEqual(self.go(w)[0], 0)

    def test_all_limits_used_up(self):
        w = Fake(plan=[DAY] * 60)
        code, out = self.go(w)
        self.assertEqual(code, 1)
        self.assertLessEqual(len(w.asked), ng.MAX_CALLS)

    def test_no_key_and_wrong_key(self):
        w = Fake()
        code, out = self.go(w, key="")
        self.assertEqual((code, w.asked), (1, []))
        self.assertIn("GEMINI_API_KEY is missing", out)
        self.assertIn("deshgujarat.com/feed", self.go(Fake(), "--dry-run", key="")[1])
        code, out = self.go(Fake(plan=[err(400, "INVALID_ARGUMENT", f"API key not valid: {KEY}")]))
        self.assertEqual(code, 1)
        self.assertIn("did not accept", out)

    def test_few_news(self):
        code, out = self.go(Fake(stories=STORIES[:6]))
        self.assertEqual((code, list(self.tmp.glob("20*"))), (1, []))
        code, out = self.go(Fake(stories=STORIES[5:]))  # enough news, none on Gujarat
        self.assertEqual(code, 1)
        self.assertIn("0 on Gujarat", out)

    def test_repeats_of_the_week_are_left_out(self):
        self.assertEqual(self.go(Fake(stories=STORIES[:12]), now=NOW)[0], 0)
        shutil.move(self.tmp / f"{D}.json", self.tmp / "x")
        x = json.loads((self.tmp / "x").read_text().replace(D, "2027-01-04"))
        (self.tmp / "x").unlink()
        (self.tmp / "2027-01-04.json").write_text(json.dumps(x))
        code, out = self.go(Fake())
        self.assertEqual(code, 1)  # the five Gujarat stories were used yesterday
        self.assertRegex(out, r"1[23] candidates")  # a local story of another state may have been skipped yesterday

    def test_same_news_comes_back_only_when_it_changed(self):
        """Gemini names a repeat and an update; the repeat goes, the update says what is new."""
        self.assertEqual(self.go(Fake(stories=STORIES[:12]), now=NOW)[0], 0)
        x = json.loads((self.tmp / f"{D}.json").read_text().replace(D, "2027-01-04"))
        (self.tmp / f"{D}.json").unlink()
        first = x["items"][0]["t"]
        x["items"] = x["items"][5:11]
        (self.tmp / "2027-01-04.json").write_text(json.dumps(x))

        class Judge(Fake):
            def verdict(self, k, line):
                if k == 101:
                    return {"card": k, "verdict": "repeat", "old": 1, "change": ""}
                if k == 102:
                    return {"card": k, "verdict": "update", "old": 2, "change": "The mission is now open"}
                if k == 103:
                    return {"card": k, "verdict": "update", "old": 3, "change": "It now costs Rs 98765 crore"}
                return super().verdict(k, line)
        code, out = self.go(Judge())
        self.assertEqual(code, 0, out)
        self.assertIn("dropped (repeat)", out)
        y = self.day()
        self.assertEqual([i["upd"] for i in y["items"] if "upd" in i], ["The mission is now open"])  # an invented number is never shown
        self.assertEqual(ca.validate(D, y), [])

    def test_dates(self):
        for d in ("2027-01-06", "2026-12-20", "x"):
            self.assertEqual(self.go(Fake(), "--date", d)[0], 1)
        self.assertEqual(self.go(Fake(), "--date", "2027-01-05")[0], 0)

    def test_old_news_is_not_used(self):
        st = ng.read_feed("X", "u", "rss", False, rss(STORIES[:2], "Mon, 21 Dec 2026 10:00:00 +0000"))
        self.assertEqual(len(st), 2)

        class Old(Fake):
            def get(self, url, headers=None, limit=0):
                return (200, rss(STORIES, "Mon, 21 Dec 2026 10:00:00 +0000")) if url.endswith("/feed/") else super().get(url, headers, limit)
        self.assertEqual(self.go(Old())[0], 1)

    def test_robots(self):
        r = ng.Robots(Fake(robots=b"User-agent: a\nDisallow: /\n\nUser-agent: *\nDisallow: /*?*\nDisallow: /tag/\nAllow: /tag/ok$\n"))
        self.assertEqual([r.ok("https://e.in" + p) for p in ("/feed/", "/feed/?paged=2", "/tag/x", "/tag/ok")], [True, False, False, True])
        w = Fake(robots=b"User-agent: *\nDisallow: /")
        self.assertEqual(self.go(w)[0], 1)
        self.assertFalse([u for u in w.urls if u.endswith("/feed/")])

    def test_quiz_is_filled_by_code(self):
        class NoQuiz(Fake):
            def answer(self, p):
                return {"questions": "none"} if "CARDS\n" in p else super().answer(p)
        code, out = self.go(NoQuiz())
        self.assertEqual(code, 0, out)
        self.assertEqual(ca.validate(D, self.day()), [])

    def test_pictures(self):
        def pg(k, title, lic, cats="", artist="<a href='x'>Asha</a>", w=2000):
            q = urllib.parse.quote(title.replace(" ", "_"), safe=":")
            return {"index": k, "title": title, "imageinfo": [{"mime": "image/jpeg", "width": w, "height": 1300, "descriptionurl": "https://commons.wikimedia.org/wiki/" + q,
                    "thumburl": f"https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/{q}/960px-x.jpg?utm=1",
                    "extmetadata": {"LicenseShortName": {"value": lic}, "Categories": {"value": cats}, "Artist": {"value": artist}}}]}
        web = Fake(commons=[pg(1, "File:Wind turbine.jpg", "CC BY-NC 4.0"), pg(2, "File:Minister at wind turbine.jpg", "CC BY 4.0"), pg(3, "File:Tree.jpg", "CC0"),
                            pg(4, "File:Wind turbine b.jpg", "CC BY-SA 4.0", "Portraits of men"), pg(5, "File:Wind turbine c.jpg", "CC BY-SA 4.0", "Wind farms")])
        self.assertEqual(ng.find_image(web, "wind turbine"), {"u": "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/File:Wind_turbine_c.jpg/960px-x.jpg",
                         "credit": "Asha", "lic": "CC BY-SA 4.0", "page": "https://commons.wikimedia.org/wiki/File:Wind_turbine_c.jpg"})
        self.assertIsNone(ng.find_image(web, "Prime Minister portrait"))
        for lic, ok in (("CC BY 2.0", 1), ("CC BY-SA 3.0", 1), ("CC0", 1), ("Public domain", 1), ("CC BY-NC-SA 2.0", 0), ("CC BY-ND 4.0", 0), ("Fair use", 0), ("", 0)):
            self.assertEqual(ca.free_licence(lic), bool(ok), lic)

    def test_checks(self):
        src = "ISRO placed the satellite in orbit on 4 January 2027. It cost Rs 1,250 crore, 12.5 per cent less. The Indian Institute of Science helped. China agreed."
        self.assertEqual(ng.bad_numbers("It cost Rs 1250 crore, 12.5% less, on 4 January 2027.", src), [])
        self.assertEqual(ng.bad_numbers("It cost Rs 1,250 lakh.", src), ["1250 lakh"])
        self.assertEqual(ng.bad_numbers("Seven firms and 30 states.", src), ["30", "7"])
        self.assertEqual(ng.bad_names("The Indian Space Research Organisation (ISRO) and IISc? Chinese experts agreed.", src + " IISC"), [])
        self.assertEqual(ng.bad_names("Launch was led by K. Sivan at Sriharikota.", src), ["Sivan", "Sriharikota"])
        self.assertTrue(ng.copied("the satellite in orbit on 4 january 2027 it cost", src, 8))
        with self.assertRaises(ValueError):
            ng.xml(b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><rss/>')

    def test_real_files(self):
        """The day files in the repo pass, and the lists match them."""
        ca.CA = self.old
        for p in ca.day_files():
            self.assertEqual(ca.check(p.stem)[0], [], p.name)
            y = json.loads(p.read_text(encoding="utf-8"))
            if y.get("by") == "gemini":
                continue
            for i in y["items"]:  # hand-written cards: every number of the card stands in its long text
                long = " ".join([i["t"], *i["body"], *i["facts"], i["static"]])
                self.assertEqual(ng.bad_numbers(i["short"] + " " + i["one"], long), [], i["id"])

    def test_push_with_someone_else_on_main(self):
        self.go(Fake())
        g = lambda *a, c: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *a], cwd=c, check=True, capture_output=True, text=True).stdout
        base = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, base)
        a, b = base / "a", base / "b"
        g("init", "-q", "--bare", "-b", "main", "hub.git", c=base)
        g("clone", "-q", str(base / "hub.git"), "a", c=base)
        g("checkout", "-q", "-b", "main", c=a)
        (a / "tools").mkdir()
        for f in ("check_ca.py", "push_ca.sh"):
            shutil.copy(HERE / f, a / "tools" / f)
        shutil.copytree(self.old, a / "ca")
        g("add", "-A", c=a); g("commit", "-qm", "0", c=a); g("push", "-q", "origin", "main", c=a)
        g("clone", "-q", str(base / "hub.git"), "b", c=base)
        (b / "app.js").write_text("new app")  # the other side changes the app and the index at the same time
        (b / "ca" / "index.json").write_text("{}")
        g("add", "-A", c=b); g("commit", "-qm", "1", c=b); g("push", "-q", "origin", "main", c=b)
        shutil.copy(self.tmp / f"{D}.json", a / "ca")
        shutil.copy(self.tmp / "status.json", a / "ca")
        (a / "stray.txt").write_text("must not be committed")
        r = subprocess.run(["bash", "tools/push_ca.sh", "main"], cwd=a, env={**os.environ, "RETRY_WAIT": "0"}, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        g("pull", "-q", "origin", "main", c=b)
        self.assertEqual((b / "app.js").read_text(), "new app")
        self.assertTrue((b / "ca" / f"{D}.json").exists() and not (b / "stray.txt").exists())
        idx = json.loads((b / "ca" / "index.json").read_text())
        self.assertEqual(idx["days"][0]["d"], D)
        self.assertEqual(json.loads((b / "ca" / "status.json").read_text())["latest"], D)
        self.assertIn("nothing new", subprocess.run(["bash", "tools/push_ca.sh", "main"], cwd=a, capture_output=True, text=True).stdout)


if __name__ == "__main__":
    unittest.main(verbosity=1)
