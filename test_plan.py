import unittest
from datetime import date
from plan import best_fill, make_plan, say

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

    def test_nothing_to_save(self):
        self.assertIn("no saving", say(make_plan("Swiggy", 50, [], [A], T)))


if __name__ == "__main__":
    unittest.main()
