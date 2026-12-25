"""Ruko: a small web server. Run `python server.py`, then open http://localhost:8790"""
import base64
import hashlib
import hmac
import json
import os
import re
import time
from collections import defaultdict, deque
from datetime import date
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import voice
from plan import make_plan, say

HERE = Path(__file__).parent
CATALOG = json.loads((HERE / "offers.json").read_text(encoding="utf-8"))
BRANDS = list(CATALOG["brands"])
WORDS = json.loads((HERE / "public" / "words.json").read_text(encoding="utf-8"))
READ_ALOUD = {"lead", "demo0", "demo1", "demo2", "demo3", "earnSum", "way1", "way2", "way3", "way4", "whyText", "notText", "cardsHelp", "offersHelp"}
STORES = ("https://www.woohoo.in/", "https://www.myhubble.money/")   # the only sites an answer may link to
MAX_BODY = 1_500_000           # about 30 seconds of 16 kHz audio, base64 encoded
DAILY_LIMIT = int(os.environ.get("RUKO_DAILY_LIMIT", "400"))
recent, today_count = defaultdict(deque), [date.today(), 0]


HAPPY = {"demo3", "earnSum"}


class Problem(Exception):
    """Its message is a key in words.json, so the page can show it in the visitor's language."""


def spend_credit(ip):
    """Protects the Sarvam credits: 20 calls a minute per visitor, and a daily total."""
    now, q = time.time(), recent[ip]
    while q and now - q[0] > 60:
        q.popleft()
    if today_count[0] != date.today():
        today_count[:] = [date.today(), 0]
    if len(q) >= 20 or today_count[1] >= DAILY_LIMIT:
        raise Problem("busy")
    q.append(now)
    if len(recent) > 5000:
        recent.clear()
    today_count[1] += 1


def sign(text, lang):
    if not os.environ.get("SARVAM_API_KEY"):
        raise Problem("sarvamDown")
    return hmac.new(os.environ["SARVAM_API_KEY"].encode(), f"{lang}|{text}".encode(), hashlib.sha256).hexdigest()


def number(x, low, high):
    x = float(x)
    if not low <= x <= high:
        raise ValueError
    return x


def read_wallet(items):
    out = []
    for c in list(items or [])[:60]:
        if c.get("brand") in BRANDS:
            exp = c.get("expiry") or None
            if exp:
                date.fromisoformat(exp)
            out.append({"id": str(c.get("id"))[:40], "brand": c["brand"],
                        "balance": int(number(c["balance"], 0, 100000)), "expiry": exp})
    return out


def read_offers(items):
    out = []
    for o in list(items or [])[:12]:
        offer = {"store": str(o["store"])[:30], "percent": number(o["percent"], 0, 90)}
        if o.get("range"):
            low, high = (int(number(s, 1, 100000)) for s in o["range"])
            if high < low * 2 and high != low:
                raise Problem("badSizes")
            offer["range"] = [low, high]
        else:
            offer["sizes"] = [int(number(s, 1, 100000)) for s in o["sizes"][:30]]
        for key in ("checked", "ends"):
            if o.get(key):
                offer[key] = date.fromisoformat(o[key]).isoformat()
        if o.get("code"):
            offer["code"] = str(o["code"])[:20]
        if str(o.get("url", "")).startswith(STORES):
            offer["url"] = o["url"][:200]
        out.append(offer)
    return out


def answer(d):
    brand, amount = d.get("brand"), int(number(d.get("amount"), 1, 100000))
    if brand not in BRANDS:
        raise Problem("pickBrand")
    lang = "hi" if d.get("lang") == "hi" else "en"
    offers = read_offers(d["offers"]) if "offers" in d else CATALOG["brands"][brand]
    p = make_plan(brand, amount, read_wallet(d.get("wallet")), offers)
    text = say(p, lang)
    return {"plan": p, "text": text, "lang": lang, "sig": sign(text, lang)}


def hear(d, ip):
    spend_credit(ip)
    if d.get("audio"):
        text = voice.listen(base64.b64decode(d["audio"]), BRANDS)
    else:
        text = str(d.get("text") or "")
    text = text.strip()[:300]
    if not text:
        raise Problem("notHeard")
    return {"heard": text, **voice.understand(text, BRANDS)}


def page_text(d):
    """Text the page may have read aloud: our own sentences only, with whole numbers filled in."""
    lang = "hi" if d.get("lang") == "hi" else "en"
    keys = str(d["key"]).split("+")          # "way1+way2" reads two pieces in a row
    if len(keys) > 4 or not set(keys) <= READ_ALOUD:
        raise Problem("badRequest")
    values = {str(k): int(number(v, 0, 100000)) for k, v in (d.get("values") or {}).items()}
    text = " ".join(WORDS[lang][k] for k in keys).format(**values)
    text = re.sub(r"₹(\d(?:[\d,]*\d)?)", r"\1 रुपये" if lang == "hi" else r"\1 rupees", text)
    return text.replace("rupees gift card", "rupee gift card"), lang


def talk(d, ip):
    if "key" in d:
        text, lang = page_text(d)
        happy = d["key"] in HAPPY
    else:
        text, lang = str(d.get("text")), str(d.get("lang"))
        if not hmac.compare_digest(sign(text, lang), str(d.get("sig"))):
            raise Problem("askAgain")
        happy = text.startswith(("Wait!", "रुको!"))      # good news: there is a saving
    if not voice.clip_path(text, lang).exists():
        spend_credit(ip)
    return {"audio": voice.speak(text, lang, happy)}


class Handler(SimpleHTTPRequestHandler):
    timeout = 30        # drop connections that stall

    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(HERE / "public"), **k)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def reply(self, code, data):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def visitor(self):
        """Behind a host's proxy every connection looks the same, so use the address it passes on."""
        passed_on = self.headers.get("X-Forwarded-For", "") if os.environ.get("BEHIND_PROXY") else ""
        return passed_on.split(",")[0].strip()[:45] or self.client_address[0]

    def log_message(self, *a):
        pass            # visitors' addresses are not kept in the logs

    def do_GET(self):
        if self.path == "/api/catalog":
            return self.reply(200, CATALOG)
        super().do_GET()

    def do_POST(self):
        length, ip = self.headers.get("Content-Length") or "", self.visitor()
        size = int(length) if length.isdigit() else 0
        if size > MAX_BODY:
            self.close_connection = True
            return self.reply(413, {"error": "tooLong"})
        try:
            d = json.loads(self.rfile.read(size))
            route = {"/api/hear": lambda: hear(d, ip), "/api/plan": lambda: answer(d), "/api/speak": lambda: talk(d, ip)}.get(self.path)
            self.reply(200, route()) if route else self.reply(404, {"error": "Not found"})
        except Problem as e:
            self.reply(400, {"error": str(e)})
        except (ValueError, KeyError, TypeError, AttributeError):
            self.reply(400, {"error": "badRequest"})
        except Exception as e:
            print("Sarvam error:", type(e).__name__, getattr(e, "status_code", ""), flush=True)
            self.reply(502, {"error": "sarvamDown"})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8790"))
    host = os.environ.get("HOST", "127.0.0.1")
    if not os.environ.get("SARVAM_API_KEY"):
        print("SARVAM_API_KEY is missing, so Ruko cannot answer. Add it to .env or your host's settings.", flush=True)
    print(f"Ruko is running at http://localhost:{port}", flush=True)
    ThreadingHTTPServer((host, port), Handler).serve_forever()
