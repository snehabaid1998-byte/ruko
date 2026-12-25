"""Works out the cheapest way to pay. Plain arithmetic only: no AI touches the numbers."""
from datetime import date


def best_fill(amount, sizes):
    """Largest total of card sizes that does not go over amount, using the fewest cards."""
    sizes = sorted({int(s) for s in sizes if int(s) > 0})
    if not sizes or amount < sizes[0]:
        return []
    best = {0: []}
    for total in range(1, amount + 1):
        options = [best[total - s] + [s] for s in sizes if total - s in best]
        if options:
            best[total] = min(options, key=len)
    return sorted(best[max(best)], reverse=True)


def range_fill(amount, low, high):
    """Cards that can hold any whole amount from low to high, using the fewest cards."""
    if amount < low:
        return []
    count = -(-amount // high)
    if count * low > amount:
        return [high] * (amount // high)
    cards, extra = [low] * count, amount - low * count
    for i in range(count):
        add = min(extra, high - low)
        cards[i] += add
        extra -= add
    return cards


def make_plan(brand, amount, wallet, offers, today=None):
    """Use cards you already own (soonest expiry first), then buy only what this order needs."""
    today = today or date.today()
    amount = int(amount)
    mine = [c for c in wallet if c["brand"] == brand and c["balance"] > 0
            and (not c.get("expiry") or date.fromisoformat(c["expiry"]) >= today)]
    mine.sort(key=lambda c: c.get("expiry") or "9999-12-31")

    left, use = amount, []
    for card in mine:
        if left == 0:
            break
        spend = min(left, int(card["balance"]))
        use.append({"id": card.get("id"), "amount": spend, "expiry": card.get("expiry")})
        left -= spend

    buy = None
    for offer in offers:
        if offer.get("ends") and date.fromisoformat(offer["ends"]) < today:
            continue
        cards = range_fill(left, *offer["range"]) if offer.get("range") else best_fill(left, offer["sizes"])
        saving = round(sum(cards) * offer["percent"] / 100, 2)
        if cards and saving > 0 and (buy is None or saving > buy["saving"]):
            buy = {"store": offer["store"], "percent": offer["percent"], "cards": cards,
                   "total": sum(cards), "saving": saving, "checked": offer.get("checked"),
                   "code": offer.get("code"), "url": offer.get("url")}
    if buy:
        left -= buy["total"]
    return {"brand": brand, "amount": amount, "use": use, "used": sum(u["amount"] for u in use),
            "buy": buy, "pay_directly": left}


def n(x):
    return f"{x:g}"


def say(plan, lang="en"):
    """The spoken answer, built from the plan so every number is exact."""
    b, used, buy, rest = plan["brand"], plan["used"], plan["buy"], plan["pay_directly"]
    hi, out = lang == "hi", []
    if not used and not buy:
        return (f"{b} के लिए अभी कोई बचत नहीं मिली। सीधे पेमेंट कर दीजिए।" if hi
                else f"Go ahead. I found no saving on {b} for this order.")
    out.append("रुको!" if hi else "Wait!")
    if used:
        out.append(f"आपके पुराने {b} कार्ड में से {used} रुपये पहले इस्तेमाल कीजिए।" if hi
                   else f"First, use {used} rupees from the {b} card you already have.")
    if buy:
        out.append(f"{'फिर ' if used else ''}{buy['store']} से {buy['total']} रुपये का गिफ्ट कार्ड लीजिए। {n(buy['saving'])} रुपये बचेंगे।" if hi
                   else f"{'Then buy' if used else 'Buy'} {buy['total']} rupees in gift cards from {buy['store']}. You save {n(buy['saving'])} rupees.")
        if buy.get("code"):
            out.append("स्क्रीन पर दिया कोड डालिए और UPI से पेमेंट कीजिए।" if hi else "Use the code on your screen and pay by UPI.")
    if rest:
        out.append(f"बाकी {rest} रुपये सीधे दीजिए।" if hi else f"Pay the last {rest} rupees normally.")
    return " ".join(out)
