"""Financial copilot — deterministic context analysis, behavior profile,
and actionable recommendations.

Every number here is computed from stored data. The LLM/chat layer only
phrases these facts; nothing financial is invented.
"""
from datetime import date, timedelta
from typing import Optional

from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.models import Transaction, Category, Budget
from app.services import catalog, ledger, planning, forecasting, analytics
from app.utils.money import fmt

LOOKBACK_DAYS = 90          # pattern window
MIN_HISTORY_TX = 3          # below this, don't claim a "usual pace"
UNUSUAL_TX_FACTOR = 2.5     # amount > 2.5x usual tx in that category
UNUSUAL_TX_FLOOR = 500000   # ... and at least ₹5,000


def _spent(db: Session, user_id, start: date, end: date,
           category_id=None) -> int:
    q = select(func.coalesce(func.sum(Transaction.amount_minor), 0)).where(
        Transaction.user_id == user_id, Transaction.deleted_at.is_(None),
        Transaction.kind == "expense",
        Transaction.occurred_on.between(start, end))
    if category_id:
        q = q.where(Transaction.category_id == category_id)
    return db.execute(q).scalar() or 0


def _cat_stats(db: Session, user_id, category_id) -> dict:
    """90-day profile for one category: totals, tx count, averages."""
    today = date.today()
    rows = db.execute(select(Transaction.amount_minor).where(
        Transaction.user_id == user_id, Transaction.deleted_at.is_(None),
        Transaction.kind == "expense",
        Transaction.category_id == category_id,
        Transaction.occurred_on >= today - timedelta(days=LOOKBACK_DAYS),
        Transaction.occurred_on <= today)).scalars().all()
    n = len(rows)
    total = sum(rows)
    return {
        "tx_count": n,
        "total_minor": total,
        "avg_tx_minor": round(total / n) if n else 0,
        "weekly_avg_minor": round(total * 7 / LOOKBACK_DAYS),
        "monthly_avg_minor": round(total * 30 / LOOKBACK_DAYS),
        "enough_history": n >= MIN_HISTORY_TX,
    }


def _week_bounds(today: date):
    start = today - timedelta(days=today.weekday())
    return start, today


def _find_budget(budgets, name: str) -> Optional[Budget]:
    """Match a budget by category or budget name, fuzzy-substring."""
    if not name:
        return None
    n = name.strip().lower()
    for b in budgets:
        for cand in (getattr(b, "category_name", None) or "", b.name or ""):
            c = cand.lower()
            if c and (c == n or n in c or c in n):
                return b
    return None


def _rebalance_rec(budgets, bud, cat_name, gap_minor) -> Optional[dict]:
    """Suggest moving budget headroom from an under-used budget to cover a
    gap. The suggestion carries a chat prompt — it still goes through the
    normal intent → confirm pipeline before money changes."""
    donors = [d for d in budgets
              if d.id != bud.id and d.category_name and d.pct_used < 60
              and d.amount_minor - d.used_minor >= 100000]
    if not donors:
        return None
    donor = max(donors, key=lambda d: d.amount_minor - d.used_minor)
    headroom = donor.amount_minor - donor.used_minor
    move = min(headroom, max(gap_minor, 100000))
    move = (move // 50000) * 50000          # round down to ₹500
    if move < 50000:
        return None
    return {
        "label": f"Move {fmt(move)}",
        "prompt": (f"move {move / 100:.0f} from "
                   f"{donor.category_name or donor.name} "
                   f"to {cat_name} budget"),
        "detail": (f"{donor.category_name or donor.name} is only "
                   f"{donor.pct_used:.0f}% used — {fmt(move)} "
                   "would help cover it."),
    }


# ---- post-transaction context ---------------------------------------------

def after_transaction(db: Session, user_id, tx_data: dict) -> Optional[dict]:
    """Analyze a just-logged transaction. Returns
    {facts[], severity, recommendation?} or None when nothing is worth
    saying (the common case — don't narrate normal spending)."""
    cat_name = tx_data.get("category_name")
    amount = int(tx_data.get("amount_minor") or 0)
    if not cat_name or tx_data.get("kind") != "expense":
        return None
    cat = catalog.find_category(db, user_id, cat_name)
    stats = _cat_stats(db, user_id, cat.id) if cat else \
        {"tx_count": 0, "enough_history": False}
    today = date.today()
    facts, severity = [], "info"

    # 1. unusual single transaction — never call it fraud
    if stats["enough_history"] and stats["avg_tx_minor"] > 0 and \
            amount >= UNUSUAL_TX_FACTOR * stats["avg_tx_minor"] and \
            amount >= UNUSUAL_TX_FLOOR:
        facts.append(
            f"That's much higher than your usual {cat_name} — "
            f"around {fmt(stats['avg_tx_minor'])} per transaction. "
            "I've marked it as an unusual expense, worth a look "
            "if you don't recognise it.")
        severity = "high"

    # 2. weekly pace vs usual
    if stats["enough_history"] and stats["weekly_avg_minor"] > 0:
        ws, we = _week_bounds(today)
        week_spent = _spent(db, user_id, ws, we, cat.id)
        usual = stats["weekly_avg_minor"]
        diff = week_spent - usual
        if abs(diff) > max(usual * 0.15, 20000):   # >15% and > ₹200
            dir_ = "above" if diff > 0 else "below"
            facts.append(
                f"You've spent {fmt(week_spent)} on {cat_name} this week — "
                f"{fmt(abs(diff))} {dir_} your usual pace.")
            if diff > 0:
                severity = "medium"

    # 3. budget position + projection
    budgets = planning.list_budgets(db, user_id)
    bud = _find_budget(budgets, cat_name)
    recommendation = None
    if bud:
        used, start, end = planning.budget_usage(db, user_id, bud)
        remaining = bud.amount_minor - used
        days_left = max(1, (end - today).days)
        elapsed = max(1, (today - start).days + 1)
        daily_rate = used / elapsed
        projected = used + daily_rate * days_left
        blabel = bud.category_name or bud.name or cat_name
        if remaining <= 0:
            facts.append(
                f"Your {blabel} budget is already over by "
                f"{fmt(-remaining)} this month.")
            severity = "high"
            recommendation = _rebalance_rec(budgets, bud, cat_name,
                                            -remaining)
        elif projected > bud.amount_minor:
            over = round(projected - bud.amount_minor)
            facts.append(
                f"You have {fmt(remaining)} left in your {blabel} "
                f"budget — at this pace you'll run about {fmt(over)} over.")
            severity = max(severity, "medium", key=_sev_rank)
            recommendation = _rebalance_rec(budgets, bud, cat_name, over)
        else:
            facts.append(
                f"{fmt(remaining)} left in your {blabel} "
                f"budget this month — on track.")

    if not facts:
        return None
    return {"kind": "insight", "severity": severity, "facts": facts,
            "recommendation": recommendation}


# ---- pace analysis ---------------------------------------------------------

def over_pace(db: Session, user_id) -> dict:
    """Categories running hot/cold vs their own 90-day monthly average,
    pace-adjusted to the current point in the month."""
    today = date.today()
    start, end = analytics.month_bounds(today.year, today.month)
    elapsed_frac = today.day / end.day
    cats = db.execute(select(Category).where(
        Category.user_id == user_id)).scalars().all()
    rows = []
    for c in cats:
        stats = _cat_stats(db, user_id, c.id)
        if not stats["enough_history"] or stats["monthly_avg_minor"] <= 0:
            continue
        expected = stats["monthly_avg_minor"] * elapsed_frac
        actual = _spent(db, user_id, start, end, c.id)
        diff = actual - expected
        if abs(diff) > max(expected * 0.25, 30000):  # >25% and > ₹300
            rows.append({"category": c.name, "actual_minor": actual,
                         "expected_minor": round(expected),
                         "diff_minor": round(diff)})
    rows.sort(key=lambda r: -r["diff_minor"])
    return {"categories": rows, "elapsed_pct": round(elapsed_frac * 100)}


def safe_to_save(db: Session, user_id) -> dict:
    """How much could safely go to savings: projected month-end balance
    minus one week of average spending as a buffer."""
    cf = forecasting.cash_flow(db, user_id, 45)
    today = date.today()
    weekly_avg = _spent(db, user_id,
                        today - timedelta(days=LOOKBACK_DAYS), today) \
        * 7 / LOOKBACK_DAYS
    safe = cf["projected_month_end_minor"] - round(weekly_avg)
    return {"safe_minor": max(0, safe),
            "projected_end_minor": cf["projected_month_end_minor"],
            "weekly_buffer_minor": round(weekly_avg)}


def balance_low(db: Session, user_id) -> dict:
    """Why the balance feels low: this month vs last + upcoming outflows."""
    today = date.today()
    s, e = analytics.month_bounds(today.year, today.month)
    ps, pe = analytics.month_bounds(*((today.year - 1, 12)
        if today.month == 1 else (today.year, today.month - 1)))
    cur = {c["category"]: c["total_minor"]
           for c in analytics.category_breakdown(db, user_id, s, e)}
    prev = {c["category"]: c["total_minor"]
            for c in analytics.category_breakdown(db, user_id, ps, pe)}
    deltas = sorted(
        ({"category": k, "delta_minor": v - prev.get(k, 0)}
         for k, v in cur.items() if v - prev.get(k, 0) > 10000),
        key=lambda x: -x["delta_minor"])
    items = ledger.scheduled_items(db, user_id, today,
                                   today + timedelta(days=14))
    upcoming = sum(i["amount_minor"] for i in items if i["kind"] == "expense")
    return {"deltas": deltas[:3],
            "spent_minor": sum(cur.values()), "prev_minor": sum(prev.values()),
            "upcoming_minor": upcoming, "upcoming_count": len(items)}


def health_snapshot(db: Session, user_id) -> dict:
    """'How am I doing this month?' — one-glance numbers."""
    ms = analytics.monthly_summary(db, user_id)
    budgets = planning.list_budgets(db, user_id)
    util = round(sum(b.used_minor for b in budgets)
                 / max(1, sum(b.amount_minor for b in budgets)) * 100) \
        if budgets else None
    cf = forecasting.cash_flow(db, user_id, 45)
    pace = over_pace(db, user_id)
    hot = next((c for c in pace["categories"] if c["diff_minor"] > 0), None)
    headline = (
        f"This month: spent {fmt(ms['spent_minor'])}, income "
        f"{fmt(ms['income_minor'])}, saved {fmt(ms['saved_minor'])}."
        + (f" Budgets at {util}% used." if util is not None else "")
        + (f" {hot['category']} is trending "
           f"{fmt(hot['diff_minor'])} over your usual pace." if hot else ""))
    return {"spent_minor": ms["spent_minor"],
            "income_minor": ms["income_minor"],
            "saved_minor": ms["saved_minor"],
            "savings_rate": ms.get("savings_rate"),
            "budget_util_pct": util,
            "projected_end_minor": cf["projected_month_end_minor"],
            "hot_categories": pace["categories"][:3],
            "headline": headline}


# ---- dashboard snapshot ----------------------------------------------------

def copilot_snapshot(db: Session, user_id) -> dict:
    """The 'Financial Copilot' card: today / this month / recommended.
    Prioritized, capped at the most useful items."""
    today = date.today()
    today_items = []

    # unusual expenses today
    txs = ledger.query_transactions(db, user_id, start=today, end=today,
                                    kind="expense", limit=50)
    for t in txs:
        if not t.category_id:
            continue
        stats = _cat_stats(db, user_id, t.category_id)
        if stats["enough_history"] and stats["avg_tx_minor"] > 0 and \
                t.amount_minor >= UNUSUAL_TX_FACTOR * stats["avg_tx_minor"] and \
                t.amount_minor >= UNUSUAL_TX_FLOOR:
            today_items.append({"kind": "unusual",
                                "text": f"{fmt(t.amount_minor)} "
                                        f"{t.merchant or t.category.name} — "
                                        "unusually high"})

    # next bill within a week
    items = ledger.scheduled_items(db, user_id, today,
                                   today + timedelta(days=7))
    nxt = next((i for i in items if i["kind"] == "expense"), None)
    if nxt:
        today_items.append({"kind": "bill",
                            "text": f"{nxt['merchant'] or 'Payment'} "
                                    f"{fmt(nxt['amount_minor'])} due "
                                    f"{nxt['occurred_on']}"})

    # hot category
    pace = over_pace(db, user_id)
    hot = next((c for c in pace["categories"] if c["diff_minor"] > 0), None)
    if hot:
        today_items.append({"kind": "pace",
                            "text": f"{hot['category']} trending "
                                    f"{fmt(hot['diff_minor'])} over pace"})

    # this month
    ms = analytics.monthly_summary(db, user_id)
    budgets = planning.list_budgets(db, user_id)
    util = round(sum(b.used_minor for b in budgets)
                 / max(1, sum(b.amount_minor for b in budgets)) * 100) \
        if budgets else None
    cf = forecasting.cash_flow(db, user_id, 45)
    month = {"spent_minor": ms["spent_minor"],
             "income_minor": ms["income_minor"],
             "saved_minor": ms["saved_minor"],
             "budget_util_pct": util,
             "projected_end_minor": cf["projected_month_end_minor"]}

    # recommendations — prioritized
    recs = []
    # 1. budget rebalance
    for c in pace["categories"]:
        if c["diff_minor"] <= 0:
            continue
        over_b = _find_budget(budgets, c["category"])
        if not over_b or over_b.pct_used < 85:
            continue
        for donor in budgets:
            head = donor.amount_minor - donor.used_minor
            if donor.id != over_b.id and donor.pct_used < 60 \
                    and head >= 100000:
                move = (min(head, max(c["diff_minor"], 100000))
                        // 50000) * 50000
                if move >= 50000:
                    recs.append({
                        "id": "rebalance",
                        "title": f"Move {fmt(move)} → {c['category']}",
                        "detail": (f"{c['category']} is {fmt(c['diff_minor'])} "
                                   f"over pace; {donor.category_name or donor.name} "
                                   f"is only {donor.pct_used:.0f}% used."),
                        "action": {"label": f"Move {fmt(move)}",
                                   "prompt": f"move {move / 100:.0f} from "
                                             f"{donor.category_name or donor.name} "
                                             f"to {c['category']} budget"},
                    })
                    break
        if recs:
            break

    # 2. subscription review — biggest monthly cost, framed honestly
    subs = [s for s in planning.list_subscriptions(db, user_id)
            if s.status == "active"]
    if subs:
        top = max(subs, key=lambda s: s.monthly_cost_minor)
        total = sum(s.monthly_cost_minor for s in subs)
        recs.append({
            "id": "sub_review",
            "title": f"Review {top.name}",
            "detail": (f"{len(subs)} subscriptions cost {fmt(total)}/month "
                       f"— {top.name} is the biggest at "
                       f"{fmt(top.monthly_cost_minor)}."),
            "action": {"label": "Review",
                       "prompt": "show my subscriptions"},
        })

    # 3. safe-to-save when there's surplus
    st = safe_to_save(db, user_id)
    if st["safe_minor"] >= 100000:
        recs.append({
            "id": "save_surplus",
            "title": f"Put aside {fmt(st['safe_minor'])}",
            "detail": ("Projected month-end balance covers a week's buffer "
                       f"plus {fmt(st['safe_minor'])} spare."),
            "action": {"label": "Save it",
                       "prompt": "how much can I safely save this month?"},
        })

    return {"today": today_items[:3], "month": month,
            "recommendations": recs[:3]}


def _sev_rank(s):
    return {"info": 0, "medium": 1, "high": 2}[s]
