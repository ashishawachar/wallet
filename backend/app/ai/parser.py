"""Amount / merchant / category extraction for the local NLU provider."""
import re
from decimal import Decimal

_WORD = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
    "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12,
    "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17,
    "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40,
    "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
}
_SCALE = {"hundred": 100, "thousand": 1000, "lakh": 100000, "lac": 100000,
          "crore": 10000000}


def words_to_number(text: str):
    """Parse english number words ('twelve hundred', 'five lakh') -> Decimal|None."""
    tokens = re.findall(r"[a-z]+", text.lower())
    # drop leading non-number words ("spent twelve hundred" -> "twelve hundred")
    while tokens and tokens[0] not in _WORD and tokens[0] not in _SCALE:
        tokens.pop(0)
    if not tokens:
        return None
    total, current, used = 0, 0, False
    for tok in tokens:
        if tok in _WORD:
            current += _WORD[tok]; used = True
        elif tok in ("hundred",):
            current = max(current, 1) * 100; used = True
        elif tok in _SCALE:
            total += max(current, 1) * _SCALE[tok]; current = 0; used = True
        elif tok in ("and", "rupees", "rupee", "rs", "inr"):
            continue
        else:
            break
    if not used:
        return None
    return Decimal(total + current)


def parse_amounts(text: str):
    """Extract all amounts (major units) mentioned, in order."""
    out = []
    t = text.lower()
    # ₹1,200 / rs 850 / inr 500 / 850 rupees / 2k / 1.5 lakh / around 2k
    pat = re.compile(
        r"(?:₹|rs\.?|inr)\s*([0-9][0-9,]*(?:\.\d{1,2})?)\s*(k|lakh?s?|lac|crore)?\b"
        r"|\b([0-9][0-9,]*(?:\.\d{1,2})?)\s*(k|lakh?s?|lac|crore|rupees?|rs\.?)\b"
        r"|\b(?:around|about|approx(?:imately)?|~)\s*([0-9][0-9,]*(?:\.\d{1,2})?)\s*(k)?\b"
        r"|\b([0-9]+(?:\.\d{1,2})?)\b")
    for m in pat.finditer(t):
        num = m.group(1) or m.group(3) or m.group(5) or m.group(7)
        scale = m.group(2) or m.group(4) or m.group(6)
        if num is None:
            continue
        val = Decimal(num.replace(",", ""))
        if scale:
            if scale.startswith("k"):
                val *= 1000
            elif scale.startswith(("lakh", "lac")):
                val *= 100000
            elif scale == "crore":
                val *= 10000000
        if val > 0:
            out.append((val, m.start()))
    if out:
        return out
    # fall back to number words, e.g. "twelve hundred rupees"
    m = re.search(r"\b((?:[a-z]+\s){0,5}?(?:hundred|thousand|lakh|crore|rupees?))\b", t)
    if m:
        val = words_to_number(m.group(1))
        if val:
            out.append((val, m.start()))
    return out


def parse_amount(text: str):
    amounts = parse_amounts(text)
    return amounts[0][0] if amounts else None


# ---- categories ----------------------------------------------------------

CATEGORY_KEYWORDS = {
    "Housing": ["rent", "maintenance", "society", "mortgage", "house"],
    "Food & Dining": ["dinner", "lunch", "breakfast", "restaurant", "starbucks",
                      "barbeque", "swiggy", "zomato", "cafe", "coffee", "pizza",
                      "burger", "dominos", "mcdonald", "kfc", "eat", "food",
                      "dine", "biryani", "dhaba"],
    "Groceries": ["grocery", "groceries", "bigbasket", "blinkit", "zepto",
                  "dmart", "reliance smart", "kirana", "vegetables", "milk"],
    "Transportation": ["uber", "ola", "petrol", "fuel", "diesel", "metro",
                       "cab", "taxi", "parking", "toll", "bus", "train ticket",
                       "rapido", "auto"],
    "Travel": ["flight", "hotel", "airbnb", "trip", "vacation", "indigo",
               "makemytrip", "goibibo", "irctc", "visa", "travel"],
    "Shopping": ["amazon", "flipkart", "myntra", "shopping", "clothes", "shoes",
                 "electronics", "laptop", "phone", "ajio", "mall"],
    "Entertainment": ["movie", "cinema", "pvr", "inox", "concert", "bookmyshow",
                      "game", "steam", "entertainment"],
    "Subscriptions": ["netflix", "spotify", "prime", "hotstar", "youtube premium",
                      "subscription", "icloud", "chatgpt", "aws", "subscription"],
    "Healthcare": ["doctor", "hospital", "medicine", "pharmacy", "apollo",
                   "dentist", "medical", "health checkup", "lab test"],
    "Fitness": ["gym", "fitness", "yoga", "cultfit", "sport"],
    "Education": ["course", "udemy", "coursera", "book", "tuition", "school",
                  "college", "exam fee", "education"],
    "Utilities": ["electricity", "water bill", "gas bill", "broadband", "wifi",
                  "internet", "mobile recharge", "recharge", "jio", "airtel",
                  "utility"],
    "Insurance": ["insurance", "premium", "lic", "policy"],
    "Taxes": ["tax", "gst", "tds", "income tax"],
    "Family": ["kids", "parents", "family", "gift", "birthday", "wedding"],
    "Personal Care": ["salon", "haircut", "spa", "grooming", "cosmetics"],
    "Bills": ["bill", "emi", "credit card bill", "payment due"],
    "Debt": ["loan", "emi", "debt", "repay"],
    "Investments": ["sip", "mutual fund", "stocks", "zerodha", "groww", "invest",
                    "fd", "fixed deposit", "nps", "ppf", "etf", "gold"],
}
INCOME_KEYWORDS = ["salary", "paycheck", "income", "refund", "cashback",
                   "freelance", "bonus", "interest earned", "dividend",
                   "received", "credited", "got paid", "reimbursement"]


def guess_category(text: str, kind: str = "expense"):
    t = text.lower()
    if kind == "income":
        return "Income"
    best, best_len = None, 0
    for cat, kws in CATEGORY_KEYWORDS.items():
        for kw in kws:
            if re.search(r"\b" + re.escape(kw) + r"\b", t) and len(kw) > best_len:
                best, best_len = cat, len(kw)
    return best or "Other"


def is_income(text: str) -> bool:
    t = text.lower()
    if re.search(r"\b(spent|spend|paid|pay|bought|purchased|bill|costs?)\b", t):
        # "got paid" is income
        if not re.search(r"\b(got paid|received|credited|salary|refund)\b", t):
            return False
    return any(kw in t for kw in INCOME_KEYWORDS)


def extract_merchant(text: str):
    """Best-effort merchant/payee extraction."""
    t = text.strip()
    pats = [
        r"\bat\s+([A-Z][A-Za-z0-9&'\. ]+?)(?=\s+(?:today|yesterday|on|using|via|for|with|last|this)\b|[,\.]|$)",
        r"\bat\s+([A-Za-z0-9&'\.]{2,}(?:\s+[A-Za-z0-9&'\.]+)?)(?=\s+(?:today|yesterday|on\s+the|using|via|for|with|last|this)\b|[,\.]|$)",
        r"\bto\s+([A-Z][A-Za-z0-9&'\. ]+?)(?=\s+(?:today|yesterday|on|using|via|for|every|each)\b|[,\.]|$)",
        r"\bfrom\s+([A-Z][A-Za-z0-9&'\. ]+?)(?=\s+(?:today|yesterday|on|using|via|for|every|each)\b|[,\.]|$)",
    ]
    for p in pats:
        m = re.search(p, t)
        if m:
            cand = m.group(1).strip().rstrip(".,")
            if cand.lower() not in ("the", "a", "an", "my"):
                return cand
    return None
