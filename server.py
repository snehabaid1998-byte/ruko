"""Ruko: a small web server. Run `python server.py`, then open http://localhost:8790"""
import base64
import hashlib
import hmac
import json
import os
import re
import time
import wave
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from sarvamai import BadRequestError

import voice
from plan import india_today, make_plan, say

HERE = Path(__file__).parent
CATALOG = json.loads((HERE / "offers.json").read_text(encoding="utf-8"))
BRANDS = list(CATALOG["brands"])
WORDS = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in (HERE / "public" / "words").glob("*.json")}
READ_ALOUD = {"lead", "fallLead", "demo0", "demo1", "demo2", "demo3", "earnSum", "app1", "app2", "app3", "shop2", "shop3", "codeSafe", "storesHelp", "way1", "way2", "way3", "whyText", "notText", "cardsHelp", "offersHelp"}
MAX_BODY = 1_500_000           # about 30 seconds of 16 kHz audio, or one shrunk photo, base64 encoded
DAILY_LIMIT = int(os.environ.get("RUKO_DAILY_LIMIT", "400"))
recent, today_count = defaultdict(deque), [india_today(), 0]


HAPPY = {"demo3", "earnSum"}


class Problem(Exception):
    """Its message is a key in words.json, so the page can show it in the visitor's language."""


def spend_credit(ip):
    """Protects the Sarvam credits: 20 calls a minute per visitor, and a daily total."""
    now, q = time.time(), recent[ip]
    while q and now - q[0] > 60:
        q.popleft()
    if today_count[0] != india_today():
        today_count[:] = [india_today(), 0]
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


def answer(d):
    brand, amount = d.get("brand"), int(number(d.get("amount"), 1, 100000))
    if brand not in BRANDS:
        raise Problem("pickBrand")
    lang = d.get("lang") if d.get("lang") in WORDS else "en"
    p = make_plan(brand, amount, read_wallet(d.get("wallet")), CATALOG["brands"][brand])
    text = say(p, WORDS[lang])
    return {"plan": p, "text": text, "lang": lang, "sig": sign(text, lang)}


def make_sense(text, today=None):
    """Sarvam 105B pulls out the details, then Prism checks the brand and amount."""
    try:
        found = voice.understand(text, BRANDS, today)
    except Exception:
        found = voice.simple_read(text, BRANDS)
        if not found:
            raise
        return {**found, "choices": [], "amounts": []}
    options = voice.either(text, BRANDS)
    if len(options) > 1:
        numbers = voice.digits(text)
        if not found["amount"] and len(numbers) == 1 and 0 < numbers[0] <= 100000:
            found["amount"] = numbers[0]
        return {**found, "intent": "add_card" if found["intent"] == "add_card" else "spend", "brand": options[0], "choices": options, "amounts": []}
    if not found["brand"] and len(voice.words_in(text, BRANDS)) < 2:       # just "800" or "800 rupees"
        found["intent"] = "unknown"
    if found["intent"] == "unknown" or not found["brand"]:
        return {**found, "choices": [], "amounts": []}
    brands, amounts = voice.double_check(text, BRANDS, found["brand"], found["amount"])
    worked_out = voice.quarters(text)
    if len(worked_out) == 1 and found["amount"] and worked_out[0] != found["amount"]:
        amounts = [worked_out[0], found["amount"]]
    return {**found, "choices": brands, "amounts": amounts}


def hear(d, ip):
    spend_credit(ip)
    if d.get("audio"):
        try:
            sound = base64.b64decode(d["audio"])
            text, spoken = ("", None) if voice.is_silent(sound) else voice.listen(sound, BRANDS)
        except (ValueError, EOFError, wave.Error, BadRequestError):
            raise Problem("badRecording")
    else:
        text, spoken = str(d.get("text") or ""), None
    text = text.strip()[:300]
    if not text:
        raise Problem("notHeard")
    with ThreadPoolExecutor(2) as both:
        meaning = both.submit(make_sense, text)
        code = both.submit(voice.language_of, text, BRANDS).result()
    lang = (spoken if code is None and d.get("audio") else code or "")[:2]
    return {"heard": text, **meaning.result(), "lang": lang if lang in WORDS else None}


def card(d, ip):
    """Reads brand, balance and expiry from a card photo. The page has the visitor hide the code first."""
    photo = base64.b64decode(str(d.get("photo") or ""))
    if not photo.startswith(b"\xff\xd8\xff"):
        raise Problem("photoBad")
    spend_credit(ip)
    found = voice.read_card(photo, BRANDS)
    if not found["brand"] and not found["amount"]:
        raise Problem("photoNone")
    return found


def page_text(d):
    """Text the page may have read aloud: our own sentences only, with whole numbers filled in."""
    lang = d.get("lang") if d.get("lang") in WORDS else "en"
    keys = str(d["key"]).split("+")          # "way1+way2" reads two pieces in a row
    if len(keys) > 4 or not set(keys) <= READ_ALOUD:
        raise Problem("badRequest")
    values = {str(k): int(number(v, 0, 1000000)) for k, v in (d.get("values") or {}).items()}
    text = " ".join(WORDS[lang][k] for k in keys).format(**values)
    text = re.sub(r"₹(\d(?:[\d,]*\d)?)", rf"\1 {WORDS[lang]['rupees']}", text)
    return text.replace("rupees gift card", "rupee gift card"), lang


def talk(d, ip):
    if "key" in d:
        text, lang = page_text(d)
        happy = d["key"] in HAPPY
    else:
        text, lang = str(d.get("text")), str(d.get("lang"))
        if not hmac.compare_digest(sign(text, lang), str(d.get("sig"))):
            raise Problem("askAgain")
        happy = lang in WORDS and text.startswith(WORDS[lang]["sayWait"])      # good news: there is a saving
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
            route = {"/api/hear": lambda: hear(d, ip), "/api/card": lambda: card(d, ip), "/api/plan": lambda: answer(d), "/api/speak": lambda: talk(d, ip)}.get(self.path)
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
