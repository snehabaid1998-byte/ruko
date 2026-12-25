# Ruko

**Use the gift card you forgot.** Say what you're about to buy, in Hindi, English or a mix. Ruko tells you which gift card you already have, then the cheapest one to add for the rest.

**[Try it live](https://ruko-ryzs.onrender.com)** (the first visit can take about a minute to wake up)

Built for the Sarvam Year-End Hackathon, Save More Money track.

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
| Bulbul v4 Flash | Speaks the answer, and reads the page aloud, in Hindi or English |

The AI never does the money math. `plan.py` works out the answer with plain arithmetic, and `test_plan.py` checks it.

## Accessibility

- Every word on the page is in English and Hindi (`public/words.json`), and each explanation has a Listen button.
- Orders can be spoken, typed or tapped. Everything works with a keyboard and has labels for screen readers.
- A Bigger text button, strong contrast, large buttons, and patterns as well as colors.
- Motion turns off when the device asks for less of it.

## Good to know

- **Discounts in `offers.json` were seen on the stores' own pages on the `checked` date**, and each has a link. They are updated by hand and change often, so check at the store before paying. Woohoo's need its code and UPI payment, and drop out after 31 December 2026. First-order offers are left out.
- Ruko is not connected to these stores or brands and earns nothing from them.
- Cards are saved only in your browser. Brand, balance and expiry are sent to the server to work out each answer, and are not stored there. Ruko never asks for a card number or PIN.
- Recordings and sentences go to Sarvam to be understood.
- Ruko never tells you to buy more gift card value than the order needs.

`clips/` holds the page's explanations, recorded once with `python make_clips.py`. Run it again after changing `words.json`.

## Tests

`python test_plan.py` checks the math. `python check_voice.py` tries real phrases against Sarvam and uses a few credits.
