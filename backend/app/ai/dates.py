"""Natural-language date parsing. Deterministic — no LLM required.

Returns structured results:
  parse_date(text, today)      -> single date | None
  parse_range(text, today)     -> (start_date, end_date) | None
  parse_recurrence(text, today)-> recurrence spec dict | None
"""
import re
import calendar
from datetime import date, timedelta

MONTHS = {m.lower(): i for i, m in enumerate(calendar.month_name) if m}
MONTHS.update({m.lower(): i for i, m in enumerate(calendar.month_abbr) if m})
MONTHS.pop("may", None)  # ambiguity guard handled separately
MONTHS["may"] = 5

WEEKDAYS = {d.lower(): i for i, d in enumerate(calendar.day_name)}
WEEKDAYS.update({d.lower(): i for i, d in enumerate(calendar.day_abbr)})


def _month_range(year: int, month: int):
    last = calendar.monthrange(year, month)[1]
    return date(year, month, 1), date(year, month, last)


def _add_months(d: date, n: int) -> date:
    m = d.month - 1 + n
    y = d.year + m // 12
    m = m % 12 + 1
    day = min(d.day, calendar.monthrange(y, m)[1])
    return date(y, m, day)


def last_weekday(today: date, weekday: int) -> date:
    delta = (today.weekday() - weekday) % 7
    return today - timedelta(days=delta if delta else 7)


def parse_date(text: str, today: date) -> "date | None":
    t = text.lower()
    if re.search(r"\b(today|just now)\b", t):
        return today
    if "day before yesterday" in t:
        return today - timedelta(days=2)
    if re.search(r"\byesterday\b", t):
        return today - timedelta(days=1)
    if re.search(r"\btomorrow\b", t):
        return today + timedelta(days=1)

    m = re.search(r"\b(\d+)\s+days?\s+ago\b", t)
    if m:
        return today - timedelta(days=int(m.group(1)))
    m = re.search(r"\b(\d+)\s+weeks?\s+ago\b", t)
    if m:
        return today - timedelta(weeks=int(m.group(1)))
    m = re.search(r"\b(\d+)\s+months?\s+ago\b", t)
    if m:
        return _add_months(today, -int(m.group(1)))

    m = re.search(r"\blast\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b", t)
    if m:
        return last_weekday(today, WEEKDAYS[m.group(1)])

    m = re.search(r"\bthis\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b", t)
    if m:
        wd = WEEKDAYS[m.group(1)]
        return today - timedelta(days=(today.weekday() - wd) % 7)

    # ISO / numeric dates: 2026-09-19, 19/09/2026, 19-09
    m = re.search(r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b", t)
    if m:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    m = re.search(r"\b(\d{1,2})[/\-](\d{1,2})(?:[/\-](\d{2,4}))?\b", t)
    if m:
        d, mo = int(m.group(1)), int(m.group(2))
        y = int(m.group(3)) if m.group(3) else today.year
        if y < 100:
            y += 2000
        try:
            return date(y, mo, d)
        except ValueError:
            pass

    # "on the 15th" / "on 15th" / "15th of march" / "march 5"
    m = re.search(
        r"\b(?:on\s+(?:the\s+)?)?(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s+)?"
        r"(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|"
        r"aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
        r"(?:\s+(\d{4}))?\b", t)
    if m:
        d, mo = int(m.group(1)), MONTHS[m.group(2)]
        y = int(m.group(3)) if m.group(3) else (
            today.year if (mo, d) <= (today.month, today.day) else today.year - 1)
        try:
            return date(y, mo, d)
        except ValueError:
            pass
    m = re.search(
        r"\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|"
        r"aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
        r"\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?\b", t)
    if m:
        mo, d = MONTHS[m.group(1)], int(m.group(2))
        y = int(m.group(3)) if m.group(3) else (
            today.year if (mo, d) <= (today.month, today.day) else today.year - 1)
        try:
            return date(y, mo, d)
        except ValueError:
            pass

    m = re.search(r"\b(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b", t)
    if m and "every" not in t and "each" not in t:
        d = int(m.group(1))
        if d <= 31:
            try:
                return date(today.year, today.month, d) if d <= today.day else \
                    _add_months(date(today.year, today.month, 1), -1).replace(day=min(d, 28))
            except ValueError:
                return today
    return None


def parse_range(text: str, today: date):
    """-> (start, end) inclusive, or None."""
    t = text.lower()

    if re.search(r"\blast\s+month\b", t):
        first = _add_months(date(today.year, today.month, 1), -1)
        return _month_range(first.year, first.month)
    if re.search(r"\b(this|current)\s+month\b", t):
        return date(today.year, today.month, 1), today
    if re.search(r"\bnext\s+month\b", t):
        first = _add_months(date(today.year, today.month, 1), 1)
        return _month_range(first.year, first.month)

    m = re.search(r"\blast\s+(\d+)\s+days\b", t) or re.search(r"\bpast\s+(\d+)\s+days\b", t)
    if m:
        return today - timedelta(days=int(m.group(1)) - 1), today

    if re.search(r"\blast\s+week\b", t):
        start = today - timedelta(days=today.weekday() + 7)
        return start, start + timedelta(days=6)
    if re.search(r"\bthis\s+week\b", t):
        start = today - timedelta(days=today.weekday())
        return start, today

    if re.search(r"\bthis\s+year\b", t):
        return date(today.year, 1, 1), today
    if re.search(r"\blast\s+year\b", t):
        return date(today.year - 1, 1, 1), date(today.year - 1, 12, 31)

    # between X and Y (months)
    m = re.search(r"\bbetween\s+([a-z]+)\s+and\s+([a-z]+)\b", t)
    if m and m.group(1) in MONTHS and m.group(2) in MONTHS:
        m1, m2 = MONTHS[m.group(1)], MONTHS[m.group(2)]
        y1 = today.year if m1 <= today.month else today.year - 1
        y2 = today.year if m2 <= today.month else today.year - 1
        if y2 < y1:
            y2 = y1
        return _month_range(y1, m1)[0], _month_range(y2, m2)[1]

    # "in/from/since <month>" -> that month (or range from that month)
    m = re.search(r"\b(?:in|from|since|for)\s+([a-z]+)\b", t)
    if m and m.group(1) in MONTHS:
        mo = MONTHS[m.group(1)]
        y = today.year if mo <= today.month else today.year - 1
        if m.group(0).startswith(("from", "since")):
            return _month_range(y, mo)[0], today
        return _month_range(y, mo)

    d = parse_date(text, today)
    if d:
        return d, d
    return None


def parse_recurrence(text: str, today: date):
    """-> dict(frequency, interval, day_of_month, day_of_week, start_date, end_date) | None"""
    t = text.lower()
    spec = {"frequency": None, "interval": 1, "day_of_month": None,
            "day_of_week": None, "start_date": today, "end_date": None}

    if not re.search(r"\b(every|each|monthly|weekly|daily|yearly|annually|"
                     r"per\s+month|per\s+week|a\s+month|a\s+week|"
                     r"end\s+of\s+(the\s+)?month)\b", t):
        return None

    m = re.search(r"\bevery\s+(\d+)\s+(day|week|month|year)s?\b", t)
    if m:
        spec["interval"] = int(m.group(1))
        spec["frequency"] = {"day": "daily", "week": "weekly",
                             "month": "monthly", "year": "yearly"}[m.group(2)]
    elif re.search(r"\bevery\s+other\s+week|biweekly|fortnightly\b", t):
        spec["frequency"], spec["interval"] = "weekly", 2
    elif re.search(r"\b(every|each)\s+(day|daily)\b|\bdaily\b", t):
        spec["frequency"] = "daily"
    elif re.search(r"\b(every|each)\s+(week|weekly)\b|\bweekly\b|per\s+week|a\s+week\b", t):
        spec["frequency"] = "weekly"
    elif re.search(r"\bquarterly\b", t):
        spec["frequency"] = "quarterly"
    elif re.search(r"\b(every|each)\s+(year|annually)\b|\byearly\b|\bannually\b", t):
        spec["frequency"] = "yearly"
    elif re.search(r"\b(every|each)\s+(month|monthly)\b|\bmonthly\b|per\s+month|"
                   r"a\s+month\b", t):
        spec["frequency"] = "monthly"

    m = re.search(r"\bevery\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b", t)
    if m:
        spec["frequency"] = "weekly"
        spec["day_of_week"] = WEEKDAYS[m.group(1)]

    m = re.search(r"\b(?:every|on)\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b", t)
    if m:
        spec["day_of_month"] = int(m.group(1))
        if spec["frequency"] is None:
            spec["frequency"] = "monthly"
    if re.search(r"\bend\s+of\s+(the\s+)?month\b", t):
        spec["frequency"] = "monthly"
        spec["day_of_month"] = -1  # last day sentinel

    m = re.search(r"\bfor\s+(?:the\s+)?next\s+(\d+)\s+(day|week|month|year)s?\b", t)
    if m:
        n = int(m.group(1))
        unit = m.group(2)
        spec["end_date"] = (today + timedelta(days=n) if unit == "day"
                            else today + timedelta(weeks=n) if unit == "week"
                            else _add_months(today, n) if unit == "month"
                            else date(today.year + n, today.month, today.day))

    m = re.search(r"\b(?:until|till|through)\s+([a-z]+)\b", t)
    if m and m.group(1) in MONTHS:
        mo = MONTHS[m.group(1)]
        y = today.year if mo > today.month else today.year + 1
        spec["end_date"] = _month_range(y, mo)[1]

    if spec["frequency"] is None:
        spec["frequency"] = "monthly"
    return spec
