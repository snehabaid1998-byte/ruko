import json
import re
import unittest
from datetime import date
from pathlib import Path
import voice
from plan import best_fill, make_plan, range_fill, say

WORDS = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in Path(__file__).parent.glob("public/words/*.json")}
BRANDS = list(json.loads((Path(__file__).parent / "offers.json").read_text(encoding="utf-8"))["brands"])
T = date(2026, 12, 25)
A = {"store": "A", "percent": 4, "sizes": [100, 250, 500]}
B = {"store": "B", "percent": 5, "sizes": [500]}
card = lambda bal, exp=None, brand="Swiggy": {"id": f"{bal}{exp}", "brand": brand, "balance": bal, "expiry": exp}


class PlanTest(unittest.TestCase):
    def test_fill_never_goes_over(self):
        self.assertEqual(best_fill(450, [100, 250, 500]), [250, 100, 100])
        self.assertEqual(best_fill(90, [100]), [])
        self.assertEqual(best_fill(500, [250, 100]), [250, 250])

    def test_owned_card_first_then_buy(self):
        p = make_plan("Swiggy", 800, [card(350)], [A, B], T)
        self.assertEqual((p["used"], p["buy"]["store"], p["buy"]["total"], p["buy"]["saving"], p["pay_directly"]), (350, "A", 450, 18, 0))

    def test_biggest_saving_beats_biggest_percent(self):
        self.assertEqual(make_plan("Swiggy", 950, [], [A, B], T)["buy"]["store"], "A")
        self.assertEqual(make_plan("Swiggy", 1000, [], [A, B], T)["buy"]["store"], "B")

    def test_soonest_expiry_first_and_expired_ignored(self):
        p = make_plan("Swiggy", 300, [card(200), card(200, "2027-01-05"), card(500, "2026-12-24")], [], T)
        self.assertEqual([(u["amount"], u["expiry"]) for u in p["use"]], [(200, "2027-01-05"), (100, None)])

    def test_expiring_today_still_works(self):
        self.assertEqual(make_plan("Swiggy", 100, [card(100, "2026-12-25")], [], T)["used"], 100)

    def test_other_brands_untouched_and_parts_add_up(self):
        for amt in range(1, 2500, 37):
            p = make_plan("Swiggy", amt, [card(350), card(900, None, "Zomato")], [A, B], T)
            self.assertLessEqual(p["used"], 350)
            self.assertEqual(p["used"] + (p["buy"]["total"] if p["buy"] else 0) + p["pay_directly"], amt)

    def test_any_amount_cards_are_exact_and_in_range(self):
        for low, high in ((5, 10000), (100, 1000), (500, 10000)):
            for amt in range(1, 30000, 53):
                cards = range_fill(amt, low, high)
                self.assertEqual(sum(cards), amt if amt >= low else 0)
                self.assertTrue(all(low <= c <= high for c in cards))

    def test_ended_offer_is_dropped(self):
        old, last = {**A, "ends": "2026-12-24"}, {**A, "ends": "2026-12-25"}
        self.assertIsNone(make_plan("Swiggy", 500, [], [old], T)["buy"])
        self.assertEqual(make_plan("Swiggy", 500, [], [last], T)["buy"]["saving"], 20)

    def test_code_is_mentioned_only_when_needed(self):
        self.assertIn("pay by UPI", say(make_plan("Swiggy", 500, [], [{**A, "code": "X"}], T), WORDS["en"]))
        self.assertNotIn("UPI", say(make_plan("Swiggy", 500, [], [A], T), WORDS["en"]))

    def test_every_shop_brand_is_listed(self):
        d = json.loads((Path(__file__).parent / "offers.json").read_text(encoding="utf-8"))
        self.assertLessEqual(set(d["shops"]), set(d["brands"]))

    def test_nothing_to_save(self):
        self.assertIn("no saving", say(make_plan("Swiggy", 50, [], [A], T), WORDS["en"]))

    def test_every_language_is_complete_and_keeps_its_numbers(self):
        gaps = lambda s: sorted(re.findall(r"{\w+}", s))
        for lang, words in WORDS.items():
            self.assertEqual(set(words), set(WORDS["en"]), lang)
            for key, text in words.items():
                self.assertEqual(gaps(text), gaps(WORDS["en"][key]), (lang, key))
            text = say(make_plan("Swiggy", 850, [card(350)], [B], T), words)
            self.assertTrue(all(x in text for x in ("350", "500", "25")), (lang, text))


class UnderstandTest(unittest.TestCase):
    """The plain rules around the models. None of these call Sarvam."""
    def test_two_shops_joined_by_or_always_asks(self):
        self.assertEqual(voice.either("Uber OR BookMyShow, ₹400", BRANDS), ["Uber", "BookMyShow"])
        self.assertEqual(voice.either("Myntra ya Flipkart se 1500", BRANDS), ["Flipkart", "Myntra"])
        self.assertEqual(voice.either("Amazon for a Croma fridge", BRANDS), [])

    def test_backup_reader_needs_one_shop_and_one_number(self):
        self.assertEqual(voice.simple_read("swiggy, 1,250 rupees", BRANDS)["amount"], 1250)
        for text in ("Swiggy or Zomato 500", "Swiggy", "Swiggy 350, no 450", "Swiggy 900000"):
            self.assertIsNone(voice.simple_read(text, BRANDS), text)

    def test_quarter_words_are_worked_out(self):
        for text, amount in (("नायका से सवा पाँच सौ की लिपस्टिक", 525), ("Swiggy, paune chaar sau", 375), ("साढ़े तीन हज़ार", 3500), ("Zomato saade teen sau", 350)):
            self.assertEqual(voice.quarters(text), [amount])
        self.assertEqual(voice.quarters("Swiggy, 800 rupees"), [])

    def test_inox_means_pvr(self):
        self.assertEqual(voice.named_in("INOX tickets 700", BRANDS), ["PVR"])
        self.assertEqual(voice.named_in("PVR or BookMyShow", BRANDS), ["BookMyShow", "PVR"])

    def test_asks_only_when_prism_does_not_back_the_pick(self):
        self.assertEqual(voice.unsure("150", {"150": 0.9, "1500": 0.1}, 0.6), [])
        self.assertEqual(voice.unsure("1500", {"150": 0.9, "1500": 0.02, "other": 0.08}, 0.6), ["1500", "150"])

    def test_an_expiry_date_means_a_card(self):
        self.assertEqual(voice.clean('{"intent": "spend", "brand": "Zomato", "amount": 500, "expiry": "2026-12-27"}', BRANDS, T)["intent"], "add_card")


if __name__ == "__main__":
    unittest.main()
