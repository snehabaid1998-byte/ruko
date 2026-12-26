# Ruko

**Use the gift card you forgot.** Say what you're about to buy, in any of 10 Indian languages, English or a mix. Ruko tells you which gift card you already have, then the cheapest one to add for the rest.

**[Try it live](https://ruko-ryzs.onrender.com)** (the first visit can take about a minute to wake up)

Built for the Sarvam Year-End Hackathon, Save More Money track.

## What the page teaches

- **The wallet:** five ₹500 payments pour out of it, as plain money or as cards bought for less. The prices are the real ones in `offers.json`.
- **What you keep:** savings add up on their own, but they only compound if they are put somewhere that pays interest. The calculator shows both, using 6% a year as an example rate. It is not financial advice.
- **Your phone is the card:** how to use a digital card in an app or at a counter, and which brands take it where. That comes from each card's page on Woohoo (`shops` in `offers.json`).

## Run it

1. `pip install -r requirements.txt`
2. Copy `.env.example` to `.env` and paste your Sarvam API key after the `=`.
3. `python server.py`, then open http://localhost:8790

## Put it online

[Deploy to Render](https://render.com/deploy?repo=https://github.com/snehabaid1998-byte/ruko) reads `render.yaml`, asks for your Sarvam API key, and runs on the free plan. Free apps sleep after 15 quiet minutes, so the first visit can take about a minute.

## How it uses Sarvam

| Product | Job |
|---|---|
| Saaras v4 | Turns mixed-language speech into text |
| Sarvam 105B Conversations | Finds the brand, amount and expiry in the sentence |
| Sarvam Prism | Double-checks the brand, and any amount said in words ("dedh sau" is ₹150, not ₹1,500). If it doesn't back Sarvam 105B, Ruko asks instead of guessing |
| Language Identification | Notices which language a sentence is typed in, so Ruko answers in it. For speech, Saaras does this |
| Bulbul v4 Flash | Speaks the answer, and reads the page aloud, in 11 languages |
| Document AI | Fills in a card's brand, balance and expiry from a photo |
| Sarvam Translate | Translated the page and spoken answers into 9 languages (`make_words.py`) |

The AI never does the money math. `plan.py` works out the answer with plain arithmetic, and `test_plan.py` checks it.

## How accurate is it?

`check_accuracy.py` runs labelled sentences in 11 languages through Ruko and counts what it gets right, what it asks about, and what it gets wrong. Run it with `fresh` for sentences kept out of the tuning, and add `voice` to have them spoken and heard. The speech is made by Bulbul, not recorded from people, so expect real voices to be harder.

## Accessibility

- Every word on the page is in English and 10 Indian languages (`public/words/`), and each explanation has a Listen button. English and Hindi are written by hand. The other nine are machine-translated and not yet read by native speakers, so corrections are welcome.
- Orders can be spoken, typed or tapped. Everything works with a keyboard and has labels for screen readers.
- A Bigger text button, strong contrast, large buttons, and patterns as well as colors.
- Motion turns off when the device asks for less of it.

## Good to know

- **Discounts in `offers.json` were seen on the stores' own pages on the `checked` date**, and each has a link. They are updated by hand and change often, so check at the store before paying. Woohoo's need its code and UPI payment, and drop out after 31 January 2027 unless rechecked. First-order offers are left out.
- Ruko is not connected to these stores or brands and earns nothing from them.
- Cards are saved only in your browser. Brand, balance and expiry are sent to the server to work out each answer, and are not stored there. Ruko never asks for a card number or PIN.
- Recordings and sentences go to Sarvam to be understood.
- Before a card photo is sent, the page has you paint over the card number and PIN on your own device. Sarvam's Document AI keeps uploads for 45 days by default.
- Bulbul v4 Flash drops the tens from round Kannada numbers (350 is said as 300), so `voice.py` spells those out.
- Ruko never tells you to buy more gift card value than the order needs.

`clips/` holds the page's explanations, recorded once with `python make_clips.py`. Run it again after changing the English or Hindi words.

## Tests

`python test_plan.py` checks the math. `python check_voice.py` tries real phrases against Sarvam and uses a few credits.
