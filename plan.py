"""Works out the cheapest way to pay. Plain arithmetic only: no AI touches the numbers."""
from datetime import date, datetime, timedelta, timezone


def india_today():
    """Hosts often run on UTC, where the date changes at 5:30 in the Indian morning."""
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).date()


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
    today = today or india_today()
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


def say(plan, words):
    """The spoken answer, in the words of one language. Every number comes from the plan."""
    used, buy, rest = plan["used"], plan["buy"], plan["pay_directly"]
    if not used and not buy:
        return words["sayNone"].format(brand=plan["brand"])
    out = [words["sayWait"]]
    if used:
        out.append(words["sayOwn"].format(brand=plan["brand"], used=used))
    if buy:
        out.append(words["sayThen" if used else "sayBuy"].format(store=buy["store"], total=buy["total"], saving=n(buy["saving"])))
        if buy.get("code"):
            out.append(words["sayCode"])
    if rest:
        out.append(words["sayRest"].format(rest=rest))
    return " ".join(out)
