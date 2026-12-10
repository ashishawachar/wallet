"""Tool registry: the ONLY way AI output becomes a state change.

Every tool: strict arg validation -> domain service -> result + inverse payload
(for undo). Tools never trust the parser; they re-validate everything.
"""
from datetime import date, timedelta
from typing import Optional
from sqlalchemy.orm import Session

from app.models import RecurringRule, Transaction, Budget, Goal, SharedExpense
from app.services import catalog, ledger, planning, analytics, forecasting
from app.models.enums import RiskLevel
from app.utils.money import fmt, to_minor


class ToolError(Exception):
    pass


def _acct(db, user_id, account_id, kind="expense"):
    if account_id:
        a = catalog.get_account(db, user_id, account_id)
        if not a:
            raise ToolError("That account doesn't exist.")
        return a
    a = catalog.default_account(db, user_id, kind)
    if not a:
        raise ToolError("You don't have an account yet. Add one first.")
    return a


# ---- mutation tools ---------------------------------------------------------

def create_transaction(db: Session, user, a: dict):
    if not a.get("amount"):
        raise ToolError("I couldn't find an amount.")
    acct = _acct(db, user.id, a.get("account_id"), a.get("kind", "expense"))
    on = _d(a.get("occurred_on")) or date.today()
    amt_minor = to_minor(a["amount"])
    dups = [] if a.get("force") else ledger.find_duplicates(
        db, user.id, acct.id, amt_minor, on, a.get("merchant", ""))
    if dups:
        d = dups[0]
        raise ToolError(
            f"This looks similar to an existing {fmt(d.amount_minor)} "
            f"{d.merchant or 'transaction'} from {d.occurred_on}. "
            "Say 'add it anyway' to force, or check Activity.")
    cat = None
    if a.get("category_name"):
        cat = catalog.get_or_create_category(
            db, user.id, a["category_name"],
            "income" if a.get("kind") == "income" else "expense")
    elif a.get("merchant"):
        cat = catalog.category_for_merchant(db, user.id, a["merchant"])
    tx = ledger.create_transaction(
        db, user.id, account_id=acct.id, kind=a.get("kind", "expense"),
        amount=a["amount"], currency=a.get("currency", user.base_currency),
        merchant=a.get("merchant", ""), note=a.get("note", ""),
        occurred_on=on, category_id=cat.id if cat else None,
        to_account_id=a.get("to_account_id"), source="ai")
    return {
        "entity_type": "transaction", "entity_id": str(tx.id),
        "data": _tx_dict(tx, db),
        "summary": f"{'Received' if tx.kind == 'income' else 'Added'} "
                   f"{fmt(tx.amount_minor, tx.currency)}"
                   f"{f' · {tx.merchant}' if tx.merchant else ''}",
        "inverse": {"tool": "delete_transaction_by_id",
                    "args": {"transaction_id": str(tx.id)}},
    }


def create_transactions_batch(db, user, a):
    """Several entries in one message: 'DMart 3500, bike service 1000'."""
    items = a.get("items") or []
    if not items:
        raise ToolError("I couldn't find any entries.")
    created, summaries = [], []
    for it in items:
        it = dict(it, force=True)   # user already previewed — skip dup check
        r = create_transaction(db, user, it)
        created.append(r)
        summaries.append(r["summary"])
    total = sum(int(r["data"]["amount_minor"]) for r in created)
    return {
        "entity_type": "transaction", "entity_id": None,
        "data": {"items": [r["data"] for r in created], "count": len(created),
                 "total_minor": total},
        "summary": f"Added {len(created)} entries totalling {fmt(total)}",
        "lines": summaries,
        "inverse": {"tool": "delete_transactions_batch",
                    "args": {"transaction_ids": [r["entity_id"] for r in created]}},
    }


def delete_transactions_batch(db, user, a):
    ids = a.get("transaction_ids") or []
    for tid in ids:
        ledger.delete_transaction(db, user.id, tid)
    return {"entity_type": "transaction", "entity_id": None, "data": {},
            "summary": f"Removed {len(ids)} entries",
            "inverse": {"tool": "restore_transactions_batch",
                        "args": {"transaction_ids": ids}}}


def restore_transactions_batch(db, user, a):
    ids = a.get("transaction_ids") or []
    for tid in ids:
        ledger.restore_transaction(db, user.id, tid)
    return {"entity_type": "transaction", "entity_id": None, "data": {},
            "summary": f"Restored {len(ids)} entries",
            "inverse": {"tool": "delete_transactions_batch",
                        "args": {"transaction_ids": ids}}}


def delete_transaction_by_id(db, user, a):
    ok = ledger.delete_transaction(db, user.id, a["transaction_id"])
    if not ok:
        raise ToolError("Transaction not found.")
    return {"entity_type": "transaction", "entity_id": a["transaction_id"],
            "data": {}, "summary": "Deleted",
            "inverse": {"tool": "restore_transaction",
                        "args": {"transaction_id": a["transaction_id"]}}}


def restore_transaction(db, user, a):
    ok = ledger.restore_transaction(db, user.id, a["transaction_id"])
    if not ok:
        raise ToolError("Could not restore that transaction.")
    return {"entity_type": "transaction", "entity_id": a["transaction_id"],
            "data": {}, "summary": "Restored",
            "inverse": {"tool": "delete_transaction_by_id",
                        "args": {"transaction_id": a["transaction_id"]}}}


def delete_transaction(db, user, a):
    txs = ledger.query_transactions(db, user.id, kind=None, limit=50,
                                    merchant=a.get("merchant"),
                                    start=_d(a.get("date")),
                                    end=_d(a.get("date")))
    if a.get("amount"):
        txs = [t for t in txs if abs(t.amount_minor - to_minor(a["amount"])) < 1]
    if not txs:
        raise ToolError("I couldn't find a matching transaction.")
    tx = txs[0]
    before = _tx_dict(tx, db)
    ledger.delete_transaction(db, user.id, tx.id)
    return {"entity_type": "transaction", "entity_id": str(tx.id),
            "data": before, "summary": f"Deleted {fmt(tx.amount_minor)} "
                                       f"{tx.merchant or ''}".strip(),
            "inverse": {"tool": "restore_transaction",
                        "args": {"transaction_id": str(tx.id)}}}


def create_recurring_rule(db, user, a):
    if not a.get("amount"):
        raise ToolError("I couldn't find an amount.")
    merch = (a.get("merchant") or "").lower()
    if merch and not a.get("force"):
        existing = db.query(RecurringRule).filter(
            RecurringRule.user_id == user.id,
            RecurringRule.deleted_at.is_(None),
            RecurringRule.active.is_(True)).all()
        for r in existing:
            if merch and (merch in (r.merchant or "").lower()
                          or (r.merchant or "").lower() in merch):
                raise ToolError(
                    f"You're already tracking {r.merchant} "
                    f"{fmt(r.amount_minor)}/{r.frequency}. "
                    "Say 'add it anyway' to create another, or 'stop tracking "
                    f"{r.merchant}' to remove it.")
    rule = ledger.create_rule(
        db, user.id, kind=a.get("kind", "expense"), amount=a["amount"],
        currency=a.get("currency", user.base_currency),
        merchant=a.get("merchant", ""), note=a.get("note", ""),
        account_id=a.get("account_id"), category_name=a.get("category_name"),
        frequency=a.get("frequency", "monthly"),
        interval=a.get("interval") or 1,
        day_of_month=a.get("day_of_month"), day_of_week=a.get("day_of_week"),
        start_date=_d(a.get("start_date")) or date.today(),
        end_date=_d(a.get("end_date")),
        is_subscription=bool(a.get("is_subscription")))
    nxt = ledger.next_occurrence(rule)
    return {
        "entity_type": "recurring_rule", "entity_id": str(rule.id),
        "data": {"merchant": rule.merchant, "amount_minor": rule.amount_minor,
                 "frequency": rule.frequency, "day_of_month": rule.day_of_month,
                 "next_occurrence": str(nxt) if nxt else None},
        "summary": f"Recurring {rule.kind}: {rule.merchant or 'payment'} "
                   f"{fmt(rule.amount_minor)}/{rule.frequency.replace('ly','')}",
        "inverse": {"tool": "delete_recurring_rule",
                    "args": {"rule_id": str(rule.id)}},
    }


def delete_recurring_rule(db, user, a):
    r = db.get(RecurringRule, a["rule_id"])
    if not r or r.user_id != user.id:
        raise ToolError("Recurring rule not found.")
    r.deleted_at = __import__("datetime").datetime.utcnow()
    r.active = False
    db.flush()
    return {"entity_type": "recurring_rule", "entity_id": str(r.id),
            "data": {}, "summary": f"Stopped tracking {r.merchant or 'rule'}",
            "inverse": {}}


def create_budget(db, user, a):
    if not a.get("amount"):
        raise ToolError("I couldn't find an amount.")
    b = planning.create_budget(
        db, user.id, amount=a["amount"], name=a.get("name", ""),
        category_name=a.get("category_name"), period=a.get("period", "monthly"),
        currency=a.get("currency", user.base_currency))
    used, _, _ = planning.budget_usage(db, user.id, b)
    return {
        "entity_type": "budget", "entity_id": str(b.id),
        "data": {"name": b.name, "amount_minor": b.amount_minor,
                 "used_minor": used, "period": b.period},
        "summary": f"Budget created: {b.name} — {fmt(b.amount_minor)}/{b.period}",
        "inverse": {"tool": "delete_budget", "args": {"budget_id": str(b.id)}},
    }


def delete_budget(db, user, a):
    b = db.get(Budget, a["budget_id"])
    if not b or b.user_id != user.id:
        raise ToolError("Budget not found.")
    b.deleted_at = __import__("datetime").datetime.utcnow()
    db.flush()
    return {"entity_type": "budget", "entity_id": str(b.id), "data": {},
            "summary": f"Removed budget {b.name}", "inverse": {}}


def create_goal(db, user, a):
    if not a.get("target"):
        raise ToolError("I couldn't find a target amount.")
    g = planning.create_goal(
        db, user.id, name=a.get("name") or "Savings goal",
        target=a["target"], currency=a.get("currency", user.base_currency),
        deadline=_d(a.get("deadline")), current=a.get("current") or 0)
    planning.goal_metrics(g)
    return {
        "entity_type": "goal", "entity_id": str(g.id),
        "data": {"name": g.name, "target_minor": g.target_minor,
                 "deadline": str(g.deadline) if g.deadline else None,
                 "required_monthly_minor": g.required_monthly_minor},
        "summary": f"Goal created: {g.name} — {fmt(g.target_minor)}",
        "inverse": {"tool": "delete_goal", "args": {"goal_id": str(g.id)}},
    }


def delete_goal(db, user, a):
    g = db.get(Goal, a["goal_id"])
    if not g or g.user_id != user.id:
        raise ToolError("Goal not found.")
    g.deleted_at = __import__("datetime").datetime.utcnow()
    db.flush()
    return {"entity_type": "goal", "entity_id": str(g.id), "data": {},
            "summary": f"Removed goal {g.name}", "inverse": {}}


def create_shared_expense(db, user, a):
    if not a.get("total"):
        raise ToolError("I couldn't find the total amount.")
    acct = _acct(db, user.id, a.get("account_id"))
    se = planning.create_shared_expense(
        db, user.id, title=a.get("title") or "Shared expense",
        total=a["total"], currency=a.get("currency", user.base_currency),
        participants=a.get("participants") or [],
        include_self=a.get("include_self", True),
        account_id=acct.id, category_name=a.get("category_name"),
        occurred_on=_d(a.get("occurred_on")))
    parts = [{"name": p.name, "share_minor": p.share_minor,
              "settled": p.settled} for p in se.participants]
    return {
        "entity_type": "shared_expense", "entity_id": str(se.id),
        "data": {"title": se.title, "total_minor": se.total_minor,
                 "participants": parts},
        "summary": f"Split {fmt(se.total_minor)} · {se.title}",
        "inverse": {"tool": "delete_shared_expense",
                    "args": {"shared_expense_id": str(se.id)}},
    }


def delete_shared_expense(db, user, a):
    se = db.get(SharedExpense, a["shared_expense_id"])
    if not se or se.user_id != user.id:
        raise ToolError("Shared expense not found.")
    se.deleted_at = __import__("datetime").datetime.utcnow()
    if se.transaction_id:
        ledger.delete_transaction(db, user.id, se.transaction_id)
    db.flush()
    return {"entity_type": "shared_expense", "entity_id": str(se.id),
            "data": {}, "summary": f"Removed split '{se.title}'", "inverse": {}}


def create_receivable(db, user, a):
    """'Rahul owes me ₹500' — records a debt owed TO the user, optionally
    with a weekly/monthly reminder, and an expense transaction when money
    actually left ('lent', 'gave', 'paid')."""
    person = a.get("person")
    if not person:
        raise ToolError("Who owes you? For example: 'Rahul owes me ₹500'.")
    if not a.get("amount"):
        raise ToolError("I couldn't find an amount.")
    make_tx = bool(a.get("lent"))
    acct_id = a.get("account_id")
    if make_tx and not acct_id:
        acct = catalog.default_account(db, user.id)
        acct_id = acct.id if acct else None
    direction = a.get("direction") or "owed_to_me"
    title = f"You owe {person}" if direction == "i_owe" else f"{person} owes you"
    se = planning.create_shared_expense(
        db, user.id, title=title, total=a["amount"],
        currency=user.base_currency,
        participants=[{"name": person, "share": a["amount"]}],
        include_self=False, account_id=acct_id,
        category_name="Family", occurred_on=_d(a.get("occurred_on")),
        create_transaction=make_tx,
        reminder_frequency=a.get("reminder_frequency"),
        direction=direction)
    rem = a.get("reminder_frequency")
    who = f"You owe {person}" if direction == "i_owe" else f"{person} owes you"
    return {
        "entity_type": "shared_expense", "entity_id": str(se.id),
        "data": {"person": person, "amount_minor": se.total_minor,
                 "reminder_frequency": rem, "direction": direction,
                 "transaction_id": str(se.transaction_id) if se.transaction_id else None},
        "summary": (f"{who} {fmt(se.total_minor)}"
                    + (f" · I'll remind you every {rem.rstrip('ly')}"
                       if rem else "")
                    + (" · deducted from your balance" if make_tx else "")),
        "inverse": {"tool": "delete_shared_expense",
                    "args": {"shared_expense_id": str(se.id)}},
    }


def get_debts(db, user, a):
    parts = planning.outstanding_shares(db, user.id)
    direction = a.get("direction") or "all"
    items = [{"name": p.name, "share_minor": p.share_minor, "expense": se.title,
              "direction": se.direction, "since": str(se.occurred_on),
              "reminder": se.reminder_frequency} for p, se in parts
             if direction == "all" or se.direction == direction]
    owed = [i for i in items if i["direction"] != "i_owe"]
    iowe = [i for i in items if i["direction"] == "i_owe"]
    total_in = sum(i["share_minor"] for i in owed)
    total_out = sum(i["share_minor"] for i in iowe)
    bits = []
    if owed:
        bits.append(f"{fmt(total_in)} owed to you by "
                    f"{', '.join(sorted({i['name'] for i in owed}))}")
    if iowe:
        bits.append(f"you owe {fmt(total_out)} to "
                    f"{', '.join(sorted({i['name'] for i in iowe}))}")
    return {"data": {"debts": items, "total_minor": total_in,
                     "owed_minor": total_out},
            "summary": ("; ".join(bits) if bits
                        else "Nothing pending — you're all squared away.")}


def pay_credit_card(db, user, a):
    from app.services import cards
    if not a.get("amount"):
        raise ToolError("How much are you paying? For example: 'pay card bill 5000'.")
    if not a.get("card_id"):
        raise ToolError("Which credit card? For example: 'pay HDFC card bill 5000'.")
    tx, card, src = cards.pay_card(
        db, user.id, card_id=a["card_id"], amount=a["amount"],
        from_account_id=a.get("from_account_id"),
        occurred_on=_d(a.get("occurred_on")))
    return {
        "entity_type": "transaction", "entity_id": str(tx.id),
        "data": {"card": card.name, "amount_minor": tx.amount_minor,
                 "from": src.name, "card_balance_minor": card.balance_minor},
        "summary": (f"Paid {fmt(tx.amount_minor)} towards {card.name} from "
                    f"{src.name} · {fmt(card.balance_minor)} still owed"),
        "inverse": {"tool": "delete_transaction",
                    "args": {"transaction_id": str(tx.id)}},
    }


def get_cards(db, user, a):
    from app.services import cards as cards_svc
    s = cards_svc.card_summary(db, user.id)
    return {"data": s,
            "summary": (f"{len(s['cards'])} card(s) · {fmt(s['total_owed_minor'])} owed"
                        + (f" · {s['overall_utilization']}% used"
                           if s['overall_utilization'] is not None else ""))}


def settle_shared_expense(db, user, a):
    res = planning.settle_participant(db, user.id, name=a.get("name"),
                                      amount=a.get("amount"),
                                      direction=a.get("direction"))
    if not res:
        who = f" for {a['name']}" if a.get("name") else ""
        raise ToolError(f"I couldn't find an unsettled share{who}.")
    return {"entity_type": "shared_expense", "entity_id": None, "data": {
        "settled": res},
            "summary": "; ".join(
                f"{r['participant']} settled"
                + (f" (partial, {fmt(r['remaining_minor'])} left)"
                   if r.get("partial") else "") for r in res),
            "inverse": {}}


# ---- query tools (read-only, risk=none) -------------------------------------

def get_balance(db, user, a):
    if a.get("account_id"):
        acct = catalog.get_account(db, user.id, a["account_id"])
        return {"data": {"accounts": [_acct_dict(acct)]},
                "summary": f"{acct.name}: {fmt(acct.balance_minor, acct.currency)}"}
    accts = catalog.list_accounts(db, user.id)
    cash, debt, net = catalog.totals(db, user.id)
    return {"data": {"accounts": [_acct_dict(x) for x in accts],
                     "cash_minor": cash, "debt_minor": debt,
                     "net_worth_minor": net},
            "summary": f"Total cash {fmt(cash)}"
                       + (f" · debt {fmt(debt)}" if debt else "")
                       + f" · net {fmt(net)}"}


def get_spending(db, user, a):
    start = _d(a.get("start")) or date.today().replace(day=1)
    end = _d(a.get("end")) or date.today()
    cat = catalog.find_category(db, user.id, a["category_name"]) \
        if a.get("category_name") else None
    txs = ledger.query_transactions(
        db, user.id, start=start, end=end, kind=a.get("kind") or "expense",
        category_id=cat.id if cat else None, merchant=a.get("merchant"),
        min_amount=a.get("min_amount"), limit=200)
    total = sum(t.amount_minor for t in txs)
    # previous period comparison (same length)
    span = (end - start).days + 1
    p_start, p_end = start - timedelta(days=span), start - timedelta(days=1)
    prev_txs = ledger.query_transactions(
        db, user.id, start=p_start, end=p_end, kind=a.get("kind") or "expense",
        category_id=cat.id if cat else None, merchant=a.get("merchant"),
        limit=500)
    prev_total = sum(t.amount_minor for t in prev_txs)
    label = (cat.name if cat else a.get("merchant") or
             ("income" if a.get("kind") == "income" else "spending"))
    return {
        "data": {
            "label": label, "total_minor": total, "count": len(txs),
            "prev_total_minor": prev_total,
            "change_pct": (round(100 * (total - prev_total) / prev_total, 1)
                           if prev_total else None),
            "start": str(start), "end": str(end),
            "transactions": [_tx_dict(t, db) for t in txs[:20]],
            "daily": _daily(txs),
        },
        "summary": f"{fmt(total)} on {label} "
                   f"({start.strftime('%b %d')}–{end.strftime('%b %d')})"
                   + (f" · {len(txs)} transactions" if len(txs) != 1 else ""),
    }


def get_trend(db, user, a):
    """Daily/weekly spend series for a category or merchant — rendered as an
    inline chart card in chat."""
    end = _d(a.get("end")) or date.today()
    start = _d(a.get("start")) or (end - timedelta(days=89))
    span = (end - start).days + 1
    cat = catalog.find_category(db, user.id, a["category_name"]) \
        if a.get("category_name") else None
    txs = ledger.query_transactions(
        db, user.id, start=start, end=end, kind=a.get("kind") or "expense",
        category_id=cat.id if cat else None, merchant=a.get("merchant"),
        limit=500)
    # if a guessed merchant over-filters ("food trend"), drop it
    if not txs and a.get("merchant") and cat:
        txs = ledger.query_transactions(
            db, user.id, start=start, end=end, kind=a.get("kind") or "expense",
            category_id=cat.id, limit=500)
    label = cat.name if cat else a.get("merchant") or "spending"
    # daily points for <= 45 days, else weekly buckets
    if span <= 45:
        series = _daily(txs)
    else:
        wk = {}
        for t in txs:
            wk_start = t.occurred_on - timedelta(days=t.occurred_on.weekday())
            wk[str(wk_start)] = wk.get(str(wk_start), 0) + t.amount_minor
        series = [{"date": k, "total_minor": v} for k, v in sorted(wk.items())]
    total = sum(t.amount_minor for t in txs)
    return {
        "entity_type": "chart",
        "data": {"label": label, "series": series, "total_minor": total,
                 "count": len(txs), "start": str(start), "end": str(end),
                 "bucket": "week" if span > 45 else "day"},
        "summary": f"{label}: {fmt(total)} over {len(series)} "
                   f"{'weeks' if span > 45 else 'days with activity'}",
    }


def get_upcoming(db, user, a):
    days = int(a.get("days") or 14)
    today = date.today()
    items = ledger.scheduled_items(db, user.id, today, today + timedelta(days=days))
    total = sum(i["amount_minor"] for i in items if i["kind"] == "expense")
    return {"data": {"items": items, "total_minor": total, "days": days},
            "summary": (f"{len(items)} scheduled payments · {fmt(total)} "
                        f"in the next {days} days") if items else
                       f"No scheduled payments in the next {days} days."}


def get_forecast(db, user, a):
    days = int(a.get("horizon_days") or 30)
    fc = forecasting.forecast(db, user.id, days)
    return {"data": fc,
            "summary": f"Expected spend over the next {days} days: "
                       f"{fmt(fc['expected_spend_minor'])} "
                       f"(range {fmt(fc['range_minor'][0])}–"
                       f"{fmt(fc['range_minor'][1])})"}


def get_cash_flow(db, user, a):
    cf = forecasting.cash_flow(db, user.id, int(a.get("horizon_days") or 45))
    return {"data": cf,
            "summary": f"Projected month-end balance: "
                       f"{fmt(cf['projected_month_end_minor'])}"}


def calculate_affordability(db, user, a):
    if not a.get("amount"):
        raise ToolError("I couldn't find the amount.")
    res = forecasting.affordability(db, user.id, to_minor(a["amount"]),
                                    _d(a.get("target_date")))
    res["item"] = a.get("item")
    return {"data": res,
            "summary": f"{'Yes — ' if res['covers_purchase'] else ''}"
                       f"Projected balance after: "
                       f"{fmt(res['projected_balance_after_minor'])}"}


def get_subscriptions(db, user, a):
    subs = planning.list_subscriptions(db, user.id)
    monthly = sum(s.monthly_cost_minor for s in subs if s.status == "active")
    return {"data": {"subscriptions": [{
                "id": str(s.id), "name": s.name, "amount_minor": s.amount_minor,
                "frequency": s.frequency, "next_date": str(s.next_date),
                "status": s.status, "monthly_cost_minor": s.monthly_cost_minor,
                "annual_cost_minor": s.annual_cost_minor} for s in subs],
                "monthly_total_minor": monthly},
            "summary": f"{len(subs)} subscriptions · {fmt(monthly)}/month"
                       if subs else "No subscriptions tracked yet."}


def get_insights(db, user, a):
    ins = analytics.generate_insights(db, user.id, save=False)
    return {"data": {"insights": ins},
            "summary": ins[0]["title"] if ins else
            "Not enough data for insights yet."}


def explain_spending(db, user, a):
    """'Why did I spend more?' — data-driven explanation."""
    today = date.today()
    from app.services.analytics import month_bounds, category_breakdown
    start, end = month_bounds(today.year, today.month)
    ps, pe = month_bounds(*((today.year - 1, 12) if today.month == 1
                            else (today.year, today.month - 1)))
    cur = {c["category"]: c["total_minor"]
           for c in category_breakdown(db, user.id, start, end)}
    prev = {c["category"]: c["total_minor"]
            for c in category_breakdown(db, user.id, ps, pe)}
    deltas = []
    for cat, amt in cur.items():
        d = amt - prev.get(cat, 0)
        if abs(d) > 10000:
            deltas.append({"category": cat, "delta_minor": d,
                           "current_minor": amt, "prev_minor": prev.get(cat, 0)})
    deltas.sort(key=lambda x: -x["delta_minor"])
    total_cur, total_prev = sum(cur.values()), sum(prev.values())
    return {"data": {"deltas": deltas, "total_minor": total_cur,
                     "prev_total_minor": total_prev,
                     "change_pct": round(100 * (total_cur - total_prev) / total_prev, 1)
                     if total_prev else None},
            "summary": _explain_text(deltas, total_cur, total_prev)}


def move_budget(db, user, a):
    """'move ₹2000 from Shopping to Dining budget' — shifts the cap between
    two existing budgets. Confirm-gated (medium risk)."""
    from app.services import copilot
    if not a.get("amount"):
        raise ToolError("How much should I move?")
    amt = to_minor(a["amount"])
    if amt <= 0:
        raise ToolError("Amount has to be positive.")
    budgets = planning.list_budgets(db, user.id)
    src = copilot._find_budget(budgets, a.get("from_category") or "")
    dst = copilot._find_budget(budgets, a.get("to_category") or "")
    if not src or not dst or src.id == dst.id:
        names = ", ".join((b.category_name or b.name) for b in budgets) \
            or "none yet"
        raise ToolError(
            f"I couldn't find both budgets — you have: {names}.")
    if amt > src.amount_minor:
        raise ToolError(
            f"The {src.category_name or src.name} budget is only "
            f"{fmt(src.amount_minor)} — I can't move {fmt(amt)} out of it.")
    src.amount_minor -= amt
    dst.amount_minor += amt
    db.flush()
    return {
        "entity_type": "budget", "entity_id": str(dst.id),
        "data": {"amount_minor": amt,
                 "from": src.category_name or src.name,
                 "to": dst.category_name or dst.name,
                 "from_now_minor": src.amount_minor,
                 "to_now_minor": dst.amount_minor},
        "summary": (f"Moved {fmt(amt)}: {src.category_name or src.name} "
                    f"({fmt(src.amount_minor)} left) → "
                    f"{dst.category_name or dst.name} "
                    f"({fmt(dst.amount_minor)} now)"),
        "inverse": {"tool": "move_budget", "args": {
            "amount": a["amount"], "from_category": a.get("to_category"),
            "to_category": a.get("from_category")}},
    }


def get_health(db, user, a):
    from app.services import copilot
    s = copilot.health_snapshot(db, user.id)
    return {"data": s, "summary": s["headline"]}


def get_over_pace(db, user, a):
    from app.services import copilot
    p = copilot.over_pace(db, user.id)
    over = [c for c in p["categories"] if c["diff_minor"] > 0]
    under = [c for c in p["categories"] if c["diff_minor"] < 0]
    if not over and not under:
        summary = "Everything's near your usual pace so far."
    else:
        bits = [f"{c['category']} is {fmt(c['diff_minor'])} over your usual "
                f"pace" for c in over[:2]]
        bits += [f"{c['category']} is {fmt(-c['diff_minor'])} under"
                 for c in under[:1]]
        summary = "; ".join(bits) + "."
    return {"data": {"categories": p["categories"],
                     "elapsed_pct": p["elapsed_pct"]},
            "summary": summary}


def get_safe_to_save(db, user, a):
    from app.services import copilot
    return {"data": copilot.safe_to_save(db, user.id),
            "summary": ""}


def get_balance_low(db, user, a):
    from app.services import copilot
    return {"data": copilot.balance_low(db, user.id), "summary": ""}


def _explain_text(deltas, cur, prev):
    if not prev:
        return "I don't have enough history to compare yet."
    pct = round(100 * (cur - prev) / prev)
    if pct <= 0:
        return f"You actually spent {abs(pct)}% less than last month."
    top = deltas[0] if deltas else None
    s = f"You've spent {pct}% more than last month."
    if top and top["delta_minor"] > 0:
        s += (f" The biggest driver is {top['category']} "
              f"(+{fmt(top['delta_minor'])}).")
    return s


def _daily(txs):
    by = {}
    for t in txs:
        by[str(t.occurred_on)] = by.get(str(t.occurred_on), 0) + t.amount_minor
    return [{"date": k, "total_minor": v} for k, v in sorted(by.items())]


def _d(v):
    if isinstance(v, date):
        return v
    if isinstance(v, str) and v:
        try:
            return date.fromisoformat(v)
        except ValueError:
            return None
    return None


def _acct_dict(a):
    return {"id": str(a.id), "name": a.name, "type": a.type,
            "balance_minor": a.balance_minor, "currency": a.currency}


def _tx_dict(t: Transaction, db):
    cat = t.category.name if t.category else None
    acct = t.account.name if t.account else ""
    return {"id": str(t.id), "kind": t.kind, "amount_minor": t.amount_minor,
            "currency": t.currency, "merchant": t.merchant, "note": t.note,
            "occurred_on": str(t.occurred_on), "status": "actual",
            "category_name": cat, "account_name": acct}


# name -> (fn, risk, needs_confirm)
TOOLS = {
    "create_transaction": (create_transaction, RiskLevel.low, False),
    "create_transactions_batch": (create_transactions_batch, RiskLevel.medium, True),
    "delete_transactions_batch": (delete_transactions_batch, RiskLevel.low, False),
    "restore_transactions_batch": (restore_transactions_batch, RiskLevel.low, False),
    "delete_transaction": (delete_transaction, RiskLevel.high, True),
    "delete_transaction_by_id": (delete_transaction_by_id, RiskLevel.low, False),
    "restore_transaction": (restore_transaction, RiskLevel.low, False),
    "create_recurring_rule": (create_recurring_rule, RiskLevel.high, True),
    "delete_recurring_rule": (delete_recurring_rule, RiskLevel.medium, True),
    "create_budget": (create_budget, RiskLevel.low, False),
    "delete_budget": (delete_budget, RiskLevel.medium, True),
    "create_goal": (create_goal, RiskLevel.low, False),
    "delete_goal": (delete_goal, RiskLevel.medium, True),
    "create_shared_expense": (create_shared_expense, RiskLevel.low, False),
    "create_receivable": (create_receivable, RiskLevel.low, False),
    "get_debts": (get_debts, RiskLevel.low, False),
    "pay_credit_card": (pay_credit_card, RiskLevel.low, False),
    "get_cards": (get_cards, RiskLevel.low, False),
    "delete_shared_expense": (delete_shared_expense, RiskLevel.medium, True),
    "settle_shared_expense": (settle_shared_expense, RiskLevel.low, False),
    "get_balance": (get_balance, RiskLevel.low, False),
    "get_spending": (get_spending, RiskLevel.low, False),
    "get_trend": (get_trend, RiskLevel.low, False),
    "get_upcoming": (get_upcoming, RiskLevel.low, False),
    "get_forecast": (get_forecast, RiskLevel.low, False),
    "get_cash_flow": (get_cash_flow, RiskLevel.low, False),
    "calculate_affordability": (calculate_affordability, RiskLevel.low, False),
    "get_subscriptions": (get_subscriptions, RiskLevel.low, False),
    "get_insights": (get_insights, RiskLevel.low, False),
    "explain_spending": (explain_spending, RiskLevel.low, False),
    "move_budget": (move_budget, RiskLevel.medium, True),
    "get_health": (get_health, RiskLevel.low, False),
    "get_over_pace": (get_over_pace, RiskLevel.low, False),
    "get_safe_to_save": (get_safe_to_save, RiskLevel.low, False),
    "get_balance_low": (get_balance_low, RiskLevel.low, False),
}

INTENT_TO_TOOL = {
    "CREATE_TRANSACTION": "create_transaction",
    "DELETE_TRANSACTION": "delete_transaction",
    "CREATE_RECURRING": "create_recurring_rule",
    "CREATE_BUDGET": "create_budget",
    "CREATE_GOAL": "create_goal",
    "QUERY_BALANCE": "get_balance",
    "QUERY_SPENDING": "get_spending",
    "QUERY_TRANSACTIONS": "get_spending",
    "QUERY_UPCOMING": "get_upcoming",
    "QUERY_FORECAST": "get_forecast",
    "AFFORDABILITY": "calculate_affordability",
    "CREATE_SHARED_EXPENSE": "create_shared_expense",
    "CREATE_RECEIVABLE": "create_receivable",
    "QUERY_DEBT": "get_debts",
    "PAY_CREDIT_CARD": "pay_credit_card",
    "QUERY_CARDS": "get_cards",
    "SETTLE_SHARED_EXPENSE": "settle_shared_expense",
    "QUERY_SUBSCRIPTIONS": "get_subscriptions",
    "FINANCIAL_INSIGHT": "explain_spending",
    "QUERY_TRENDS": "get_trend",
    "MOVE_BUDGET": "move_budget",
    "QUERY_HEALTH": "get_health",
    "QUERY_OVER_PACE": "get_over_pace",
    "QUERY_SAFE_TO_SAVE": "get_safe_to_save",
    "QUERY_BALANCE_LOW": "get_balance_low",
    "QUERY_MONTH_END": "get_cash_flow",
}
