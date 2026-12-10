from decimal import Decimal, ROUND_HALF_UP

SYMBOLS = {"INR": "₹", "USD": "$", "EUR": "€", "GBP": "£", "AED": "د.إ", "SGD": "S$"}


def to_minor(amount) -> int:
    """Major units (float/str/Decimal) -> integer minor units."""
    d = Decimal(str(amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return int(d * 100)


def to_major(minor: int) -> float:
    return round(minor / 100.0, 2)


def fmt(minor: int, currency: str = "INR") -> str:
    """Indian-style grouping for INR, standard grouping otherwise."""
    sym = SYMBOLS.get(currency, currency + " ")
    major = abs(minor) / 100.0
    if currency == "INR":
        whole, _, frac = f"{major:.2f}".partition(".")
        if len(whole) > 3:
            head, tail = whole[:-3], whole[-3:]
            parts = []
            while len(head) > 2:
                parts.insert(0, head[-2:])
                head = head[:-2]
            if head:
                parts.insert(0, head)
            whole = ",".join(parts) + "," + tail
        s = f"{sym}{whole}.{frac}"
    else:
        s = f"{sym}{major:,.2f}"
    return ("-" if minor < 0 else "") + s


# naive static FX table -> base conversion (replaceable FXService)
FX_TO_INR = {"INR": 1.0, "USD": 83.5, "EUR": 90.2, "GBP": 105.8, "AED": 22.7, "SGD": 62.1}


def convert_minor(minor: int, from_ccy: str, to_ccy: str) -> int:
    if from_ccy == to_ccy:
        return minor
    in_inr = minor * FX_TO_INR.get(from_ccy, 1.0)
    rate = FX_TO_INR.get(to_ccy, 1.0)
    return int(round(in_inr / rate))
