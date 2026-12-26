"""Translates the page and the spoken answers from English with Sarvam Translate.
Only missing phrases are translated, so to redo one, delete it from its file in public/words and run this again."""
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor

import voice

WORDS = voice.HERE / "public" / "words"
LANGS = ["bn", "ta", "te", "mr", "gu", "kn", "ml", "pa", "od"]      # Hindi and English are written by hand
NAMES = ("Ruko", "Sarvam")       # "Sarvam" would turn into "everything"
CLEARER = {"answerSave": "Wait a moment. You can save {x}.", "check": "Check this", "left": "Money left on the card", "stop": "Stop the sound", "close": "Close this message", "listen": "Listen to the audio",
           "keyLeft": "Still to be paid", "amount": "Amount of money", "langLabel": "Choose a language", "cancel": "Go back", "undo": "Undo this change",
           "sayWait": "Wait a moment!", "off": "{percent}% discount", "photoClear": "Start again", "cardsFrom": "cards starting from {x}", "add": "Add a gift card",
           "earnSum": "If you spend ₹{spend} every month with cards at {percent}% discount, you save ₹{month} every month. In {years} years you save ₹{saved}. If you keep these savings in a bank deposit with a yearly interest rate of {rate}%, they grow to ₹{grown}.",
           "codeSafe": "This code is like cash. Show it only at the time of payment. If a stranger calls you or messages you and asks for the code, do not give it.",
           "shop2": "At the shop, first ask the shopkeeper: Do you accept gift cards? Ask this before the bill is made.",
           "storesHelp": "These two stores sell digital gift cards of many brands. Open them from here. Before you pay, check that the website address is the same. Ruko does not earn any money from these stores.",
           "growKeep": "Pay with gift cards and keep the savings in a bank deposit",
           "fallCards": "You buy things worth {value} but pay only {paid}. You save {kept}.", "youPay": "You will pay {x}",
           "fallTitle": "Money keeps leaving your wallet. Save some of it.",
           "answerHave": "Wait a moment. You already have {x} on a gift card."}


def gaps(s):
    return sorted(re.findall(r"{\w+}", s))


def good(k, text, source):
    """The gaps for numbers survived, and so did the names that must not be translated."""
    return bool(text) and gaps(text) == gaps(source[k]) and all(text.count(name) == source[k].count(name) for name in NAMES)


def translate(text, lang, marks=("{app}", "{maker}")):
    for name, mark in zip(NAMES, marks):
        text = text.replace(name, mark)
    r = voice.client().text.translate(input=text, source_language_code="en-IN",
                                      target_language_code=f"{lang}-IN", model="sarvam-translate:v1", request_options={"max_retries": 5})
    out = r.translated_text
    for name, mark in zip(NAMES, marks):
        out = out.replace(mark, name)
    return out.strip()


def fill(lang):
    source, path = json.loads((WORDS / "en.json").read_text(encoding="utf-8")), WORDS / f"{lang}.json"
    have = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    have = {k: x for k, x in have.items() if k in source and good(k, x, source)}
    todo, batch, size = [k for k in source if k not in have], [], 0
    ask = {k: CLEARER.get(k, source[k]) for k in todo}

    def save():
        path.write_text(json.dumps({k: have[k] for k in source if k in have}, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")

    def run(keys):
        lines = translate("\n".join(ask[k] for k in keys), lang).split("\n") if keys else []
        if len(lines) == len(keys):
            have.update({k: x.strip() for k, x in zip(keys, lines) if good(k, x.strip(), source)})

    for k in todo:
        if size + len(ask[k]) > 900:
            run(batch)
            batch, size = [], 0
        batch.append(k)
        size += len(ask[k]) + 1
    run(batch)
    save()
    for k in [k for k in todo if k not in have]:                    # one at a time when a group lost its shape
        run([k])
    for k in [k for k in todo if k not in have]:                    # last try: plain numbers survive translation better than {gaps}
        marks = {g: str(701 + i) for i, g in enumerate(dict.fromkeys(gaps(source[k])))}
        text = ask[k]
        for g, mark in marks.items():
            text = text.replace(g, mark)
        text = translate(text, lang, ("709", "708"))
        for g, mark in marks.items():
            text = text.replace(mark, g)
        if good(k, text, source):
            have[k] = text
    save()
    return lang, len(have), [k for k in source if k not in have]


if __name__ == "__main__":          # all languages, or only the ones you name: python make_words.py ta bn
    with ThreadPoolExecutor(3) as ex:
        for lang, done, missing in ex.map(fill, sys.argv[1:] or LANGS):
            print(lang, done, "phrases,", "missing: " + ", ".join(missing) if missing else "complete", flush=True)
