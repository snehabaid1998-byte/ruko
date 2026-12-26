"""Records the page's fixed explanations once, so Listen is instant and uses no credits.
Run again after changing words.json. Listen to every clip before publishing."""
import base64

import server
import voice

DEFAULTS = {"order": 800, "own": 350, "rest": 450, "save": 18, "pay": 432,
            "spend": 5000, "percent": 4, "month": 200, "years": 5, "rate": 6, "saved": 12000, "grown": 13954}
GROUPS = ["way1+way2+way3", "app1+app2+app3+codeSafe", "app1+shop2+shop3+codeSafe"]      # read in one go
KEYS = sorted(server.READ_ALOUD - set("+".join(GROUPS).split("+"))) + GROUPS

if __name__ == "__main__":
    voice.CLIPS.mkdir(exist_ok=True)
    wanted = set()
    for lang in ("en", "hi"):
        for key in KEYS:
            text, _ = server.page_text({"key": key, "lang": lang, "values": DEFAULTS})
            path = voice.clip_path(text, lang)
            wanted.add(path)
            if not path.exists():
                path.write_bytes(base64.b64decode(voice.speak(text, lang, key in server.HAPPY)))
                print("Recorded", lang, key, path.name, flush=True)
    for old in set(voice.CLIPS.glob("*.mp3")) - wanted:
        old.unlink()
