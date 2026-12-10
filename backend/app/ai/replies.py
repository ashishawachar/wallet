"""Natural reply composition — turns tool results into conversational text.

The goal: it should read like a person, not a log line. Replies vary,
reference specifics (names, dates, amounts), and end with a natural
follow-up hook where it makes sense.
"""
import random
from datetime import date

from app.utils.money import fmt


def _pick(*variants):
    return random.choice(variants)


def _when(iso_date: str, today: date) -> str:
    if not iso_date:
        return "today"
    try:
        d = date.fromisoformat(iso_date[:10])
    except ValueError:
        return iso_date
    diff = (d - today).days
    if diff == 0:
        return "today"
    if diff == -1:
        return "yesterday"
    if diff == 1:
        return "tomorrow"
    if 0 > diff > -7:
        return d.strftime("%A")          # "last Friday"
    return d.strftime("%d %b")


def _range_label(data) -> str:
    lbl = data.get("range_label") or ""
    if lbl:
        return lbl
    start, end = data.get("start"), data.get("end")
    if start and end and start != end:
        return f"between {start} and {end}"
    if start == end and start:
        return f"on {_when(start, date.today())}"
    return ""


def compose(tool_name: str, data: dict, args: dict, result: dict) -> str:
    """The assistant's chat reply for a tool result."""
    today = date.today()

    if tool_name == "create_transactions_batch":
        n = data.get("count", 0)
        return (f"Done — logged {n} entries, {fmt(data.get('total_minor', 0))} in total. "
                "Say 'undo' if any of them looks wrong.")

    if tool_name == "create_transaction":
        m = data.get("merchant") or "it"
        kind = data.get("kind", "expense")
        amt = fmt(data.get("amount_minor", 0))
        when = _when(data.get("occurred_on", ""), today)
        acct = data.get("account_name")
        cat = data.get("category_name")
        if kind == "income":
            base = _pick(
                f"Nice — {amt} from {m} is in.",
                f"Logged {amt} of income ({m}) {when}.",
                f"Done — {amt} received {when}, filed under {m}.")
        elif kind == "transfer":
            base = f"Moved {amt} to {data.get('to_account_name') or 'the other account'}."
        else:
            base = _pick(
                f"Noted — {amt} at {m} {when}.",
                f"Got it, {m} for {amt} {when}.",
                f"Done. {amt} went to {m} {when}.")
        extras = []
        if cat and cat != "Other":
            extras.append(f"filed under {cat}")
        if acct:
            extras.append(f"on {acct}")
        if extras:
            base += " (" + " and ".join(extras) + ")"
        return base

    if tool_name == "create_recurring_rule":
        m = data.get("merchant") or "that payment"
        freq = data.get("frequency", "monthly")
        nxt = data.get("next_occurrence") or ""
        tail = _pick(
            f"I've set it up — next one lands {_when(nxt, today)}.",
            f"tracked from now on; next hits {_when(nxt, today)}.")
        return (f"{m}, {fmt(data.get('amount_minor', 0))} {freq} — {tail}")

    if tool_name == "create_receivable":
        person = data.get("person", "they")
        amt = fmt(data.get("amount_minor", 0))
        i_owe = data.get("direction") == "i_owe"
        rem = data.get("reminder_frequency")
        base = (f"Okay, noted that you owe {person} {amt}." if i_owe
                else _pick(f"Got it — {person} owes you {amt}.",
                           f"Noted: {amt} coming back from {person}."))
        if rem:
            base += f" I'll nudge you every {rem.rstrip('ly')} until it's settled."
        if data.get("transaction_id"):
            base += " Took it out of your balance too."
        return base

    if tool_name == "create_shared_expense":
        title = data.get("title", "that")
        total = fmt(data.get("total_minor", 0))
        parts = data.get("participants") or []
        others = [p for p in parts if p.get("name") != "You"]
        if others:
            owed = ", ".join(f"{p['name']} owes {fmt(p['share_minor'])}"
                             for p in others)
            return _pick(
                f"Split done — {title}, {total}. {owed}.",
                f"Okay, {title} ({total}) is split. {owed}.")
        return f"Logged the split — {title}, {total}."

    if tool_name == "get_debts":
        debts = data.get("debts") or []
        if not debts:
            return _pick("All clear — nobody owes you and you owe nobody.",
                         "Clean slate. No pending dues either way.")
        owed = [d for d in debts if d.get("direction") != "i_owe"]
        iowe = [d for d in debts if d.get("direction") == "i_owe"]
        parts = []
        if owed:
            names = ", ".join(sorted({d["name"] for d in owed}))
            parts.append(f"{fmt(sum(d['share_minor'] for d in owed))} "
                         f"is coming to you from {names}")
        if iowe:
            names = ", ".join(sorted({d["name"] for d in iowe}))
            parts.append(f"you owe {fmt(sum(d['share_minor'] for d in iowe))} "
                         f"to {names}")
        return "Here's where things stand — " + "; ".join(parts) + "."

    if tool_name == "get_spending":
        total = fmt(data.get("total_minor", 0))
        n = data.get("count", 0)
        cat = data.get("category_name")
        rng = _range_label(data)
        where = f" on {cat}" if cat else ""
        when = f" {rng}" if rng else ""
        if n == 0:
            return _pick(
                f"Nothing spent{where}{when}. Clean as it gets.",
                f"Zero{where}{when} — no transactions match that.")
        return _pick(
            f"You spent {total}{where}{when} — that's {n} transactions.",
            f"{total}{where}{when}, across {n} transactions.",
            f"That comes to {total}{where}{when} ({n} entries).")

    if tool_name == "query_transactions":
        txs = data.get("transactions") or []
        if not txs:
            return "Couldn't find anything matching that."
        n = len(txs)
        return _pick(
            f"Here's what I found — {n} transactions.",
            f"{n} matches. The latest few are on the card below.",
            f"Found {n} — most recent first.")

    if tool_name == "get_balance":
        cash = fmt(data.get("cash_minor", 0))
        debt = data.get("debt_minor", 0)
        base = _pick(
            f"You're sitting on {cash} right now.",
            f"Current balance: {cash}.")
        if debt:
            base += f" You've got {fmt(debt)} on credit."
        return base

    if tool_name == "get_trend":
        label = data.get("label") or "spending"
        total = fmt(data.get("total_minor", 0))
        series = data.get("series") or []
        if not series:
            return f"No {label} activity in that window — flat as it gets."
        return _pick(
            f"Here's your {label} trend — {total} in total. Chart's below.",
            f"{label}, plotted: {total} over the period.")

    if tool_name == "get_upcoming":
        items = data.get("items") or []
        if not items:
            return "Nothing's scheduled for that window — enjoy the quiet."
        total = fmt(sum(i.get("amount_minor", 0) for i in items
                        if i.get("kind") == "expense"))
        return _pick(
            f"Here's what's coming: {len(items)} payments, about {total} going out.",
            f"You've got {len(items)} things on the calendar — roughly {total}.")

    if tool_name == "get_forecast":
        exp = fmt(data.get("expected_spend_minor", 0))
        lo, hi = data.get("range_minor", [0, 0])
        days = data.get("horizon_days", 30)
        conf = data.get("confidence", "medium")
        conf_txt = {"high": "fairly confident", "medium": "roughly",
                    "low": "a loose estimate"}[conf]
        return (f"Over the next {days} days you'll probably spend about {exp} "
                f"(somewhere between {fmt(lo)} and {fmt(hi)}, {conf_txt}).")

    if tool_name == "calculate_affordability":
        amt = fmt(data.get("amount_minor", 0))
        after = fmt(data.get("projected_balance_after_minor", 0))
        if data.get("covers_purchase"):
            return _pick(
                f"Yes, you can swing it — after the {amt}, you'd still have "
                f"about {after} left.",
                f"Looks doable. {amt} leaves you around {after} "
                f"after planned expenses.")
        return (f"Honestly, it's tight — {amt} would leave you around {after}. "
                f"Might be worth waiting or moving the date.")

    if tool_name == "create_goal":
        name = data.get("name", "that goal")
        tgt = fmt(data.get("target_minor", 0))
        monthly = data.get("required_monthly_minor")
        base = f"Goal set — {name}, {tgt}."
        if monthly:
            base += f" That's about {fmt(monthly)} a month. Let's do this."
        return base

    if tool_name == "create_budget":
        name = data.get("category_name") or data.get("name") or "spending"
        amt = fmt(data.get("amount_minor", 0))
        return _pick(
            f"Budget's live — {amt} for {name} each {data.get('period','month')}. I'll flag you if you drift.",
            f"Done — {name} is capped at {amt} per {data.get('period','month')}.")

    if tool_name == "settle_shared_expense":
        settled = data.get("settled") or []
        if not settled:
            return "Hmm, I couldn't find an open share for that person."
        parts = ", ".join(s["participant"] for s in settled)
        return _pick(
            f"Marked — {parts} is settled.",
            f"Done, {parts} settled up.")

    if tool_name == "pay_credit_card":
        card = data.get("card", "the card")
        amt = fmt(data.get("amount_minor", 0))
        left = fmt(data.get("card_balance_minor", 0))
        return (f"Paid {amt} to {card}. "
                + (f"{left} still owed on it." if data.get("card_balance_minor")
                   else "It's fully cleared."))

    if tool_name == "get_cards":
        cards = data.get("cards") or []
        if not cards:
            return "You haven't added any credit cards yet."
        bits = []
        for c in cards:
            seg = f"{c['name']}: {fmt(c['owed_minor'])} owed"
            if c.get("utilization_pct") is not None:
                seg += f" ({c['utilization_pct']}% of limit)"
            if c.get("days_until_due") is not None:
                seg += f", due in {c['days_until_due']}d"
            bits.append(seg)
        return "Your cards — " + "; ".join(bits) + "."

    if tool_name == "get_subscriptions":
        subs = data.get("subscriptions") or []
        if not subs:
            return "I don't see any subscriptions yet."
        monthly = fmt(data.get("monthly_total_minor", 0))
        return (f"You're subscribed to {len(subs)} thing(s) — "
                f"about {monthly} a month. Full list on the card.")

    if tool_name == "get_insights":
        ins = data.get("insights") or []
        if not ins:
            return "Nothing unusual jumped out this month."
        return "A few things worth knowing —"  # cards carry details

    if tool_name == "move_budget":
        return (f"Done — moved {fmt(data.get('amount_minor', 0))} from "
                f"{data.get('from')} to {data.get('to')}. "
                f"{data.get('from')} is at {fmt(data.get('from_now_minor', 0))} "
                f"now.")

    if tool_name == "get_health":
        return data.get("headline") or \
            "Not enough activity this month to say much yet."

    if tool_name == "get_over_pace":
        return result.get("summary") or "Everything's near your usual pace."

    if tool_name == "get_safe_to_save":
        safe = data.get("safe_minor", 0)
        if not safe:
            return ("Honestly — nothing safe to spare. Your projected "
                    "month-end balance doesn't leave a week's buffer.")
        return (f"Safely, about {fmt(safe)} — your projected month-end "
                f"balance is {fmt(data.get('projected_end_minor', 0))}, "
                f"and I'm keeping {fmt(data.get('weekly_buffer_minor', 0))} "
                "aside as a week's buffer.")

    if tool_name == "get_balance_low":
        deltas = data.get("deltas") or []
        bits = []
        if data.get("prev_minor"):
            pct = round(100 * (data["spent_minor"] - data["prev_minor"])
                        / data["prev_minor"])
            if pct > 5:
                bits.append(f"spending is {pct}% above last month")
        if deltas:
            bits.append("mainly " + ", ".join(
                f"{d['category']} (+{fmt(d['delta_minor'])})"
                for d in deltas[:2]))
        if data.get("upcoming_minor"):
            bits.append(f"{fmt(data['upcoming_minor'])} in bills still due")
        if not bits:
            return "Nothing looks unusual — no big jumps or pending bills."
        return "Here's why it feels tighter — " + "; ".join(bits) + "."

    if tool_name == "get_net_worth":
        nw = fmt(data.get("net_worth_minor", 0))
        cash = fmt(data.get("cash_minor", 0))
        debt = data.get("debt_minor", 0)
        base = f"Your net worth is {nw} — {cash} liquid"
        if debt:
            base += f", minus {fmt(debt)} in debt"
        return base + "."

    return result.get("summary") or "Done."


def smalltalk(intent: str, user_name: str = "") -> str:
    first = (user_name or "").split()[0] if user_name else ""
    if intent == "GREETING":
        return _pick(
            f"Hey{', ' + first if first else ''}. What's the money situation — "
            f"want to log something or check where you stand?",
            f"Hi{', ' + first if first else ''}. Tell me what you spent, or ask "
            f"me anything — 'how much on food this month?'.",
            f"Hey{', ' + first if first else ''}. I'm watching the wallet. "
            f"What do you need?")
    if intent == "THANKS":
        return _pick("Anytime.", "That's what I'm here for.",
                     "Easy. Anything else?")
    if intent == "HELP":
        return ("I keep your money in order — just talk normally:\n"
                "· 'Spent ₹850 on dinner at Barbeque Nation'\n"
                "· 'Netflix is ₹649 every month'\n"
                "· 'Rahul owes me 500, remind me every week'\n"
                "· 'How much did I spend on food last month?'\n"
                "· 'Can I afford a ₹1 lakh laptop next month?'\n"
                "· 'What's my credit card due?'\n"
                "Everything I change can be undone.")
    return _pick(
        "Hmm, I didn't quite get that. Try 'spent 500 on groceries' or ask me "
        "'what bills are coming up?'.",
        "Not sure what you mean — money talk works best: 'Rahul owes me 500', "
        "'how much on food this month?'.")
