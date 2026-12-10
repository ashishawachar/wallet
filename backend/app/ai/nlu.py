"""Deterministic intent detection + entity extraction.

This is the LocalNLU brain. It produces the same structured command shape an
LLM would, so swapping providers changes the parser, not the pipeline.
"""
import re
from datetime import date
from typing import Optional

from app.ai import dates as dt
from app.ai import parser as p


INTENTS = [
    "CREATE_TRANSACTION", "UPDATE_TRANSACTION", "DELETE_TRANSACTION",
    "CREATE_RECURRING", "QUERY_TRANSACTIONS", "QUERY_BALANCE",
    "QUERY_SPENDING", "QUERY_TRENDS", "CREATE_BUDGET", "CREATE_GOAL",
    "QUERY_FORECAST", "AFFORDABILITY", "CREATE_SHARED_EXPENSE",
    "SETTLE_SHARED_EXPENSE", "QUERY_SUBSCRIPTIONS", "QUERY_UPCOMING",
    "FINANCIAL_INSIGHT", "MOVE_BUDGET", "QUERY_HEALTH", "QUERY_OVER_PACE",
    "QUERY_SAFE_TO_SAVE", "QUERY_BALANCE_LOW", "QUERY_MONTH_END",
    "UNDO", "CONFIRM", "GENERAL",
]


def _has(t, *words):
    return any(re.search(r"\b" + w + r"\b", t) for w in words)


def detect_intent(text: str) -> str:
    t = text.lower().strip()

    if re.search(r"\b(anyway|force|duplicate|just do it)\b", t):
        return "CONFIRM_FORCE"
    if re.fullmatch(r"(yes|yep|yeah|ok|okay|confirm|confirmed|sure|do it|"
                    r"create it|go ahead|proceed|haan|ha)\.?", t):
        return "CONFIRM"
    if re.fullmatch(r"(no|nope|cancel|don't|do not|nah)\.?", t):
        return "CANCEL"
    if _has(t, "undo", "revert") and not _has(t, "why"):
        return "UNDO"

    # small talk / meta
    if re.fullmatch(r"(hi+|hello+|hey+|yo|hola|namaste|good\s+(morning|"
                    r"afternoon|evening))\b[!.]*", t):
        return "GREETING"
    if re.fullmatch(r"(thanks|thank you|thx|ty|nice|cool|awesome|great|"
                    r"love it|perfect)[!.]*", t):
        return "THANKS"
    if re.fullmatch(r"(help|what can you do|what do you do|how does this work|"
                    r"commands|features)\??", t):
        return "HELP"

    # receivables / IOU — "rahul owes me 500", "i lent priya 2k"
    if re.search(r"\bwho\s+do(es)?\s+i\s+owe\b|\bwhat\s+do\s+i\s+owe\b|"
                 r"\bmy\s+(debts|payables)\b", t):
        return "QUERY_DEBT"
    if re.search(r"\bwho\s+owes\s+me\b|\b(money|amount)s?\s+owed\s+to\s+me\b|"
                 r"\bwhat\s+do\s+people\s+owe\b|\bmy\s+(receivables|dues)\b", t):
        return "QUERY_DEBT"
    if re.search(r"\bi\s+owe\b", t):
        return "CREATE_RECEIVABLE"
    if re.search(r"\b(owes?\s+me|owe\s+me|has\s+to\s+(pay|give)\s+me|"
                 r"borrowed\s+from\s+me)\b", t) or \
            re.search(r"\b(lent|loan(ed)?\s+to?)\s+[a-z]+\b", t) or \
            re.search(r"\bi\s+(lent|gave|paid)\b[^.]*\bto\s+[a-z]+\b", t):
        return "CREATE_RECEIVABLE"

    # credit cards
    if re.search(r"\bcredit\s*card\b", t) and \
            _has(t, "pay", "payment", "settle", "clear") and p.parse_amount(text):
        return "PAY_CREDIT_CARD"
    if re.search(r"\bcredit\s*card\b", t) or _has(t, "utilization", "utilisation"):
        return "QUERY_CARDS"

    # conversational follow-ups — resolved against conversation state
    if re.match(r"^(and\s+)?(what|how)\s+about\b", t) or \
            re.match(r"^(and\s+)?(same|same\s+thing)\s+(for|in|last)\b", t):
        return "FOLLOWUP"

    if (_has(t, "split", "divide", "share") and
            (re.search(r"people|person|ways?|between|among|with|name|"
                       r"half|equally", t) or p.parse_amount(text))) or \
            re.search(r"\bon\s+[a-z]+'?s?\s+name\b", t) or \
            re.search(r"\b(?:in|between|among)\s+\d+\s+people\b", t):
        return "CREATE_SHARED_EXPENSE"
    if re.search(r"\b(paid me|paid\s+me\b|settle[d]?\b.*up|gave me back)\b", t) or \
            re.search(r"\b(paid|settled)\s+[a-z]+", t) and _has(t, "back", "share", "his", "her"):
        return "SETTLE_SHARED_EXPENSE"
    if re.search(r"\bpaid\s+me\b", t):
        return "SETTLE_SHARED_EXPENSE"
    # repaying what I owe: "repaid Priya", "paid Rahul back", "returned Dev's money",
    # "cleared my debt with Sam", "settled with Sam"
    if re.search(r"\b(repaid|paid\s+back|returned)\s+[a-z]+", t) or \
            re.search(r"\b(cleared|settled)\b.*\bwith\s+[a-z]+", t) or \
            re.search(r"\breturned\s+[a-z]+'?s\s+money\b", t):
        return "SETTLE_SHARED_EXPENSE"

    # ---- copilot queries (before generic spending/transfer rules) ----
    if re.search(r"\b(shift|transfer|reallocate|rebalance)\b.*\bbudget\b", t) or \
            (re.search(r"\bmove\b[^.]*\bfrom\b[^.]*\bto\b", t) and
             (_has(t, "budget", "category") or p.parse_amount(text) is not None
              and not _has(t, "account", "card", "wallet", "bank"))):
        return "MOVE_BUDGET"
    if re.search(r"\bhow\b[^.]*\b(doing|going)\b", t) and \
            _has(t, "financial", "finances", "money", "month", "budget") or \
            re.search(r"\bhow\b.{0,20}\bfinances\b", t) or \
            _has(t, "financial health", "money situation"):
        return "QUERY_HEALTH"
    if (re.search(r"\bwhere\b.*\b(spend|spent|spending|blowing)\b.*"
                  r"\b(much|lot|heavily|over)\b", t) or
            re.search(r"\b(spend|spent|spending)\b.*\btoo much\b", t) or
            _has(t, "overspending", "overspent", "spending a lot") or
            (re.search(r"\b(which|what)\b.*\bcategor", t) and
             _has(t, "reduce", "cut", "trim", "lower", "most", "much")) or
            re.search(r"\b(reduce|cut|trim|lower)\b.*\b(spend|expense|cost|"
                      r"categor)", t) or _has(t, "cut down", "cut back")):
        return "QUERY_OVER_PACE"
    if re.search(r"\bhow much\b[^.]*\b(can|could|should|shall)\b[^.]*"
                 r"\bi\b[^.]*\b(save|saving|put aside|set aside|stash|park)\b",
                 t) or _has(t, "safely save", "safe to save") or \
            re.search(r"\b(afford|able)\b[^.]*\bto save\b", t) or \
            re.search(r"\bwhat\b[^.]*\b(can|could) i save\b", t):
        return "QUERY_SAFE_TO_SAVE"
    if re.search(r"\bwhy\b[^.]*\bbalance\b[^.]*\b(low|lower|less|down|"
                 r"dropped|short)\b", t) or \
            re.search(r"\bbalance\b[^.]*\b(lower|low|less)\b[^.]*\busual\b", t) or \
            re.search(r"\bwhere\b[^.]*\b(did|has)\b[^.]*\bmoney\b[^.]*\b(go|"
                      r"went|gone)\b", t):
        return "QUERY_BALANCE_LOW"
    if re.search(r"\bbalance\b[^.]*\bend\b[^.]*\bmonth\b", t) or \
            re.search(r"\bmonth[\s-]?end\b[^.]*\bbalance\b", t) or \
            re.search(r"\bbalance\b[^.]*\b(look like|be)\b[^.]*\bend\b", t) or \
            re.search(r"\bwhat\b[^.]*\bbalance\b[^.]*\b(end|finish)\b[^.]*"
                      r"\bmonth\b", t):
        return "QUERY_MONTH_END"

    if _has(t, "afford") or re.search(r"\bcan\s+i\s+(buy|afford|purchase)\b", t):
        return "AFFORDABILITY"
    if _has(t, "save", "saving") and _has(t, "for", "goal", "want") and \
            (p.parse_amount(text) or _has(t, "by", "before")):
        return "CREATE_GOAL"
    if (_has(t, "budget") and (p.parse_amount(text) or _has(t, "under", "limit"))) or \
            re.search(r"\b(keep|cap|limit|under)\b[^.]{0,40}\b(spend|spending|"
                      r"budget|expenses?)\b", t) or \
            re.search(r"\bspend\w*\s+(under|below|less than)\b", t):
        return "CREATE_BUDGET"
    if _has(t, "forecast", "predict", "projected") or \
            re.search(r"\b(how much will i|what will i|probably spend|expected)\b", t):
        return "QUERY_FORECAST"
    if _has(t, "trend", "trending", "chart", "graph", "plot") or \
            re.search(r"\b(show|draw|give)\s+me\b.*\bover\s+time\b", t):
        return "QUERY_TRENDS"
    if _has(t, "coming up", "upcoming", "due") or \
            re.search(r"\bbills?\b.*\b(this month|next|coming|due)\b", t):
        return "QUERY_UPCOMING"
    if _has(t, "subscription"):
        return "QUERY_SUBSCRIPTIONS"
    if _has(t, "balance", "how much money", "net worth", "total"):
        if _has(t, "spent", "spend", "spending"):
            return "QUERY_SPENDING"
        return "QUERY_BALANCE"
    if re.search(r"\bwhy\b.*\b(spend|spent|spending|more|higher)\b", t) or \
            _has(t, "insights", "insight", "analyz"):
        return "FINANCIAL_INSIGHT"
    if _has(t, "delete", "remove") and _has(t, "transaction", "expense",
                                            "entry", "it", "that"):
        return "DELETE_TRANSACTION"
    if _has(t, "delete all", "wipe", "reset"):
        return "DELETE_ALL"
    if re.search(r"\b(every|each)\s+(day|week|month|year|monday|tuesday|wednesday|"
                 r"thursday|friday|saturday|sunday|\d)", t) or \
            _has(t, "monthly", "recurring") or \
            (re.search(r"\bpay\b.*\bevery\b", t)) or \
            re.search(r"\b(is|costs?|charges?)\s+.*\b(every|per|each|monthly|a month|"
                      r"a year)\b", t):
        if p.parse_amount(text):
            return "CREATE_RECURRING"
    if _has(t, "show", "list", "what", "how much", "compare", "biggest",
            "largest", "search", "find", "did i spend", "did i pay", "tell me"):
        if _has(t, "spend", "spent", "spending", "expense", "cost"):
            return "QUERY_SPENDING"
        return "QUERY_TRANSACTIONS"
    if p.parse_amount(text) is not None and \
            _has(t, "spent", "spend", "paid", "pay", "bought", "got", "received",
                 "earned", "salary", "income", "was", "cost", "charged", "gave",
                 "transfer", "added", "add"):
        return "CREATE_TRANSACTION"
    if p.parse_amount(text) is not None:
        return "CREATE_TRANSACTION"
    # spending language without an amount -> clarify later
    if _has(t, "spent", "paid", "bought", "purchased"):
        return "CREATE_TRANSACTION"
    return "GENERAL"


def extract(text: str, ctx: dict) -> dict:
    """Return {intent, args, missing[], confidence, notes[]}."""
    today = ctx.get("today") or date.today()
    intent = detect_intent(text)
    t = text.lower()
    args = {}
    missing = []
    notes = []

    amount = p.parse_amount(text)
    rec = dt.parse_recurrence(text, today)
    d = dt.parse_date(text, today)
    rng = dt.parse_range(text, today)
    merchant = p.extract_merchant(text)
    income = p.is_income(text)

    # account matching: "using/from/with <account>" or any account name mention
    account = None
    text_tokens = set(re.findall(r"[a-z]+", t))
    best, best_score = None, 0
    for acct in ctx.get("accounts", []):
        an = acct["name"].lower()
        score = 0
        if an in t:
            score += 10
        common = {c for c in (set(an.split()) & text_tokens) if len(c) > 2}
        score += 3 * len(common)
        if "card" in text_tokens and (acct.get("type") == "credit_card"
                                      or "card" in an):
            score += 2
        if score > best_score:
            best, best_score = acct["id"], score
    account = best

    # category guess (with learned rules first)
    cat = ctx.get("category_for_merchant", lambda m: None)(merchant or text)
    if not cat:
        cat = p.guess_category(text, "income" if income else "expense")

    if intent == "CREATE_TRANSACTION":
        kind = "income" if income else "expense"
        if _has(t, "transfer", "moved", "move"):
            kind = "transfer"
        args = {"kind": kind, "merchant": merchant or "",
                "amount": float(amount) if amount else None,
                "occurred_on": (d.isoformat() if d else today.isoformat()),
                "account_id": account, "category_name": None if kind == "income"
                else cat}
        if kind == "income":
            args["category_name"] = "Income"
            if not args["merchant"] and _has(t, "salary"):
                args["merchant"] = "Salary"
        if amount is None:
            missing.append("amount")
        if kind != "income" and not merchant:
            # use category as soft merchant label
            args["merchant"] = cat if cat != "Other" else ""
        if _has(t, "anyway", "force", "duplicate"):
            args["force"] = True

    elif intent == "CREATE_RECURRING":
        args = {"kind": "income" if income else "expense",
                "merchant": merchant or _merchant_from_subscription(text) or "",
                "amount": float(amount) if amount else None,
                "frequency": (rec or {}).get("frequency", "monthly"),
                "interval": (rec or {}).get("interval", 1),
                "day_of_month": (rec or {}).get("day_of_month"),
                "day_of_week": (rec or {}).get("day_of_week"),
                "start_date": (d or today).isoformat(),
                "end_date": ((rec or {}).get("end_date").isoformat()
                             if (rec or {}).get("end_date") else None),
                "account_id": account, "category_name": cat,
                "is_subscription": bool(_has(t, "netflix", "spotify", "prime",
                                             "subscription", "hotstar", "premium",
                                             "aws", "icloud", "youtube"))}
        if not args["merchant"]:
            args["merchant"] = cat if cat != "Other" else "Recurring expense"
        if amount is None:
            missing.append("amount")

    elif intent == "CREATE_BUDGET":
        args = {"category_name": cat if cat not in ("Other", "Income") else None,
                "amount": float(amount) if amount else None,
                "period": "weekly" if _has(t, "week") else "monthly"}
        if amount is None:
            missing.append("amount")

    elif intent == "CREATE_GOAL":
        name = _goal_name(text)
        args = {"name": name, "target": float(amount) if amount else None,
                "deadline": _goal_deadline(text, today)}
        if amount is None:
            missing.append("amount")

    elif intent in ("QUERY_SPENDING", "QUERY_TRANSACTIONS"):
        start, end = rng or (dt.parse_date(text, today) or today,
                             dt.parse_date(text, today) or today)
        if rng is None:
            start = end = dt.parse_date(text, today) or today
        args = {"category_name": cat if cat != "Other" else
                (cat if "other" in t else None),
                "merchant": merchant,
                "start": start.isoformat(), "end": end.isoformat(),
                "kind": "income" if income and "spend" not in t else "expense"}
        if not merchant and cat == "Other" and "other" not in t:
            args["category_name"] = None
        mm = re.search(r"\bover\s+₹?\s*([0-9][0-9,]*(?:\.\d+)?)", t)
        if mm:
            args["min_amount"] = float(mm.group(1).replace(",", ""))

    elif intent == "QUERY_TRENDS":
        if rng:
            start, end = rng
        elif _has(t, "week"):
            start, end = today - __import__("datetime").timedelta(days=6), today
        elif _has(t, "year"):
            start, end = today.replace(month=1, day=1), today
        elif re.search(r"\b(\d+)\s*months?\b", t):
            n = int(re.search(r"\b(\d+)\s*months?\b", t).group(1))
            start, end = dt._add_months(today, -n), today
        else:
            start, end = None, None   # default ~90 days in the tool
        # "my Zomato trend", "food chart" — grab the noun before trend/chart
        tr_merchant = merchant
        if not tr_merchant:
            m = re.search(r"\b([a-z][a-z0-9&'\. ]*?)\s+"
                          r"(?:trend|chart|graph|plot)s?\b", t)
            if m:
                filler = {"show", "me", "my", "the", "a", "an", "of", "for",
                          "your", "our", "what", "is", "draw", "give", "how",
                          "spend", "spending", "spent", "expense", "expenses",
                          "income", "money", "on", "in", "this", "last"}
                words = [w for w in m.group(1).split() if w not in filler]
                if words:
                    tr_merchant = " ".join(words[-3:]).title()
        args = {"category_name": cat if cat not in ("Other", "Income") else None,
                "merchant": tr_merchant,
                "start": start.isoformat() if start else None,
                "end": end.isoformat() if end else None,
                "kind": "income" if income and "spend" not in t else "expense"}

    elif intent == "QUERY_FORECAST":
        if _has(t, "next month"):
            days = ((dt._month_range(*((today.year + (1 if today.month == 12 else 0)),
                                        (1 if today.month == 12 else today.month + 1)))[1])
                    - today).days + 1
        else:
            mm = re.search(r"(\d+)\s*days?", t)
            days = int(mm.group(1)) if mm else 30
        args = {"horizon_days": days}

    elif intent == "AFFORDABILITY":
        args = {"amount": float(amount) if amount else None,
                "item": merchant or _afford_item(text),
                "target_date": (dt._month_range(*_next_month(today))[1].isoformat()
                                if _has(t, "next month") else
                                (d.isoformat() if d and d > today else None))}
        if amount is None:
            missing.append("amount")

    elif intent == "CREATE_SHARED_EXPENSE":
        people = _split_people(text)
        ways = _people_count(text)
        if ways:
            # "in 2 people" — make sure 2 didn't get read as the money
            m_amt = re.search(
                r"(?:bill|total|was|came to|of|for)\s*(?:a|an|the|of)?\s*₹?\s*"
                r"([\d,]+(?:\.\d{1,2})?)", t)
            if m_amt:
                amount = float(m_amt.group(1).replace(",", ""))
            elif amount is not None and float(amount) == ways:
                alts = [float(a) for a in (p.parse_amounts(text) or [])
                        if float(a) != ways]
                amount = alts[0] if alts else amount
        parts = [{"name": n} for n in people]
        # "dinner in 2 people, bill 350, ankita's share" -> each owes total/ways
        if ways and amount:
            per = round(float(amount) / ways, 2)
            for part in parts:
                part["share"] = per
        args = {"title": merchant or _split_topic(text) or
                _shared_title(text) or "Shared expense",
                "total": float(amount) if amount else None,
                "participants": parts,
                "include_self": bool(
                    re.search(r"\b(me|i|we|us|myself)\b", t)) or
                    not people,
                "account_id": account,
                "category_name": cat if cat != "Other" else "Food & Dining"}
        if amount is None:
            missing.append("amount")
        if not people:
            missing.append("participants")

    elif intent == "CREATE_RECEIVABLE":
        person = _debtor_name(text)
        i_owe = bool(re.search(r"\bi\s+owe\b", t))
        if i_owe:
            m = re.search(r"\bi\s+owe\s+(?:to\s+)?([A-Za-z][a-z]+)\b", t)
            person = m.group(1).title() if m else person
        reminder = None
        if _has(t, "remind", "reminder", "nag", "follow up", "follow-up") or rec:
            if rec and rec.get("frequency") in ("weekly", "monthly"):
                reminder = rec["frequency"]
            elif _has(t, "week"):
                reminder = "weekly"
            elif _has(t, "month"):
                reminder = "monthly"
        # did money actually leave the wallet?
        lent = bool(re.search(r"\b(lent|gave|loaned|paid)\b", t))
        args = {"person": person, "amount": float(amount) if amount else None,
                "lent": lent, "reminder_frequency": reminder,
                "direction": "i_owe" if i_owe else "owed_to_me",
                "occurred_on": (d.isoformat() if d else today.isoformat()),
                "account_id": account}
        if amount is None:
            missing.append("amount")
        if not person:
            missing.append("name")

    elif intent == "QUERY_DEBT":
        args = {"direction": "i_owe" if re.search(r"\bi\s+owe\b|\bi\s+have\s+to\s+pay\b", t)
                else "all"}

    elif intent == "PAY_CREDIT_CARD":
        cards = [a for a in ctx.get("accounts", [])
                 if a.get("type") == "credit_card"]
        card = None
        for a in cards:
            an = a["name"].lower()
            if an in t or any(w in an for w in t.split() if len(w) > 2):
                card = a
        if card is None and cards:
            card = cards[0]
        # "from hdfc" picks the funding account
        m = re.search(r"\bfrom\s+([a-z][a-z0-9 ]+?)(?:\s+(?:account|acct)\b|$)", t)
        src = None
        if m:
            frag = m.group(1).strip()
            for a in ctx.get("accounts", []):
                if a.get("type") != "credit_card" and \
                        (a["name"].lower() in frag or frag in a["name"].lower()):
                    src = a
                    break
        args = {"card_id": str(card["id"]) if card else None,
                "card_name": card["name"] if card else None,
                "amount": float(amount) if amount else None,
                "from_account_id": str(src["id"]) if src else None}
        if amount is None:
            missing.append("amount")
        if not card:
            missing.append("card")

    elif intent == "QUERY_CARDS":
        args = {}

    elif intent == "FOLLOWUP":
        # carry whatever the follow-up mentions; pipeline merges with state
        args = {"amount": float(amount) if amount else None,
                "category_name": cat if cat and cat != "Other" else None,
                "merchant": merchant or None,
                "date_range": [rng[0].isoformat(), rng[1].isoformat()] if rng else None,
                "occurred_on": d.isoformat() if d else None}

    elif intent in ("GREETING", "THANKS", "HELP"):
        args = {}

    elif intent == "SETTLE_SHARED_EXPENSE":
        name = _settle_name(text)
        args = {"name": name, "amount": float(amount) if amount else None,
                "direction": _settle_direction(text)}
        if not name:
            missing.append("name")

    elif intent == "DELETE_TRANSACTION":
        args = {"merchant": merchant, "amount": float(amount) if amount else None,
                "date": d.isoformat() if d else None}

    elif intent == "QUERY_BALANCE":
        args = {"account_id": account}

    elif intent == "QUERY_UPCOMING":
        args = {"days": 30 if _has(t, "month") else 14}

    elif intent == "MOVE_BUDGET":
        m = re.search(r"\b(?:move|shift|transfer|reallocate|rebalance)\b"
                      r"[^.]*?\bfrom\s+(.+?)\s+(?:to|into)\s+(.+?)"
                      r"(?:\s+(?:budget|category|cat)\b)?$", t)
        fc = m.group(1).strip() if m else ""
        tc = m.group(2).strip() if m else ""
        clean = lambda s: re.sub(r"\b(the|my|a|an|budget|category|money)\b", "",
                                 s).strip(" .")
        args = {"amount": float(amount) if amount else None,
                "from_category": clean(fc) or None,
                "to_category": clean(tc) or None}
        if amount is None:
            missing.append("amount")
        if not args["from_category"] or not args["to_category"]:
            missing.append("categories")

    elif intent in ("QUERY_HEALTH", "QUERY_OVER_PACE", "QUERY_SAFE_TO_SAVE",
                    "QUERY_BALANCE_LOW", "QUERY_MONTH_END"):
        args = {}

    confidence = 0.9 if amount is not None or intent in (
        "QUERY_BALANCE", "QUERY_UPCOMING", "QUERY_SUBSCRIPTIONS",
        "FINANCIAL_INSIGHT", "CONFIRM", "CANCEL", "UNDO") else 0.6

    return {"intent": intent, "args": args, "missing": missing,
            "confidence": confidence, "notes": notes}


def _next_month(today: date):
    if today.month == 12:
        return today.year + 1, 1
    return today.year, today.month + 1


def _merchant_from_subscription(text):
    t = text.lower()
    m = re.search(r"\b(?:pay|for)\s+([a-z][a-z\. '&\-]*?)\s+"
                  r"(?=[0-9₹]|is\b|cost|every|each|per\b|monthly|a month)", t)
    if m:
        return m.group(1).strip().title()
    m = re.search(r"\bmy\s+([a-z][a-z ]*?)\s+(?:is|costs?)\b", t)
    if m:
        return m.group(1).strip().title()
    return None


def _goal_name(text):
    m = re.search(r"\bfor\s+(?:a\s+|an\s+|my\s+)?([a-z][a-z0-9 \-]+?)"
                  r"(?:\s+by|\s+before|\s+in|\s*$)", text.lower())
    if m:
        return m.group(1).strip().title()
    return "Savings goal"


def _goal_deadline(text, today):
    t = text.lower()
    m = re.search(r"\b(?:by|before|until)\s+([a-z]+)(?:\s+(\d{4}))?\b", t)
    if m and m.group(1) in dt.MONTHS:
        mo = dt.MONTHS[m.group(1)]
        y = int(m.group(2)) if m.group(2) else (
            today.year if mo > today.month else today.year + 1)
        import calendar
        return date(y, mo, calendar.monthrange(y, mo)[1]).isoformat()
    m = re.search(r"\bin\s+(\d+)\s+months?\b", t)
    if m:
        return dt._add_months(today, int(m.group(1))).isoformat()
    return None


def _afford_item(text):
    m = re.search(r"\b(?:a|an|the)?\s*₹?[\d,\.]+[k]?\s*(?:lakh|crore)?\s+"
                  r"([a-z][a-z0-9 \-]+?)(?:\s+(?:next|this|by|in|on)\b|$)",
                  text.lower())
    if m:
        return m.group(1).strip().title()
    m = re.search(r"\bafford\s+(?:a\s+|an\s+)?([a-z][a-z0-9 \-]+?)"
                  r"(?:\s+next|\s+this|\s+by|$)", text.lower())
    return m.group(1).strip().title() if m else None


_SELF_WORDS = ("me", "i", "myself", "we", "us")


def _split_people(text):
    """People the bill is shared with (excludes the user)."""
    out = []

    def add(raw):
        n = re.sub(r"^(me|i|myself|we|us)\b", "", raw.strip(),
                   flags=re.IGNORECASE).strip()
        if n and n.lower() not in _SELF_WORDS:
            n = n.split()[0].title()
            if n not in out:
                out.append(n)

    m = re.search(r"\b(?:between|among|with|amongst)\s+(.+)", text,
                  re.IGNORECASE)
    if m:
        seg = m.group(1).strip().rstrip(".")
        seg = re.sub(r"\b(and|&)\b", ",", seg)
        for n in seg.split(","):
            add(n)
    # "add the amount on ankita's name", "put it in priya's name"
    for m2 in re.finditer(
            r"\b(?:on|in|under|to|for)\s+([a-z]+)'?s?\s+name\b", text,
            re.IGNORECASE):
        add(m2.group(1))
    # "ankita's share", "rahul's part"
    for m2 in re.finditer(r"\b([a-z]+)'s\s+(?:share|part|half|amount)\b",
                          text, re.IGNORECASE):
        add(m2.group(1))
    return [n for n in out if n.lower() not in
            ("me", "i", "myself", "we", "us")]


def _people_count(text):
    """'in 2 people', 'split in 3', 'between 4 of us' -> N."""
    for pat in (r"\b(?:in|into|between|among|of)\s+(\d+)\s+people\b",
                r"\bsplit\s+(?:in|into|by)\s+(\d+)\b",
                r"\b(\d+)\s+(?:of us|people|ways)\b"):
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            try:
                return int(m.group(1))
            except ValueError:
                pass
    return None


def _split_topic(text):
    for w in ("dinner", "lunch", "breakfast", "brunch", "trip", "movie",
              "rent", "cab", "taxi", "uber", "petrol", "fuel", "groceries",
              "hotel", "flight", "party", "pizza", "drinks", "snacks"):
        if re.search(r"\b" + w + r"\b", text, re.IGNORECASE):
            return w.title()
    return None


def _shared_title(text):
    m = re.search(r"^([a-z][a-z ]+?)\s+(?:was|is|cost|came to)\b", text.lower())
    if m:
        return m.group(1).strip().title()
    return None


def _debtor_name(text):
    """'rahul owes me 500' -> Rahul; 'i lent priya 2k' -> Priya."""
    _stop = ("who", "someone", "somebody", "me", "my", "the", "a", "he", "she",
             "they")
    m = re.search(r"\b([A-Za-z][a-z]+)\s+(?:owes?|owe)\s+me\b", text)
    if m and m.group(1).lower() not in _stop:
        return m.group(1).title()
    m = re.search(r"\b([A-Za-z][a-z]+)\s+has\s+to\s+(?:pay|give)\s+me\b", text)
    if m and m.group(1).lower() not in _stop:
        return m.group(1).title()
    m = re.search(r"\b(?:lent|loaned|gave|paid)\s+(?:to\s+)?([A-Za-z][a-z]+)\b",
                  text)
    if m and m.group(1).lower() not in _stop:
        return m.group(1).title()
    return None


def _settle_direction(text):
    """Which side of the ledger a settlement hits. None = let the service pick
    the side of the person's net balance."""
    t = text.lower()
    if re.search(r"\b(paid|gave)\s+me\b|\bgave me back\b|\bpaid\s+(?:his|her|their)\s+share\b", t):
        return "owed_to_me"
    if re.search(r"\b(i\s+)?(repaid|paid\s+back|returned|paid|cleared)\b", t) and \
            not re.search(r"\bme\b", t):
        return "i_owe"
    return None


def _settle_name(text):
    t = text.lower()
    m = re.search(r"\b([a-z]+)\s+paid\s+me\b", t)
    if m and m.group(1) not in ("i", "me", "he", "she"):
        return m.group(1).title()
    m = re.search(r"\b(?:i\s+)?(?:repaid|returned|paid\s+back|paid)\s+([a-z]+)\b", t)
    if m and m.group(1) not in ("me", "my", "the", "his", "her", "back", "off", "what"):
        return m.group(1).title()
    m = re.search(r"\b(?:with|to)\s+([a-z]+)\b", t)
    if m and m.group(1) not in ("me", "my", "the", "him", "her", "them"):
        return m.group(1).title()
    m = re.search(r"\b([a-z]+)\s+(?:settled|settle[d]?\s+up)\b", t)
    if m and m.group(1) not in ("i", "me", "we"):
        return m.group(1).title()
    return None
