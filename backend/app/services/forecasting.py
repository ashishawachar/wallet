"""Deterministic forecasting: scheduled expansion + historical statistics.

The LLM explains these numbers; it never generates them.
"""
import calendar
import statistics
from collections import defaultdict
from datetime import date, timedelta
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.models import Transaction, Category, RecurringRule
from app.services import catalog, ledger
from app.services.analytics import month_bounds, _sum


def _monthly_totals(db, user_id, kind, months=6):
    today = date.today()
    out = []
    for i in range(months, 0, -1):
        m = today.month - i
        y = today.year
        while m <= 0:
            m += 12
            y -= 1
        s, e = month_bounds(y, m)
        out.append(_sum(db, user_id, kind, s, e))
    return out


def _category_monthly(db, user_id, months=3):
    today = date.today()
    by_cat = defaultdict(list)
    for i in range(months, 0, -1):
        m = today.month - i
        y = today.year
        while m <= 0:
            m += 12
            y -= 1
        s, e = month_bounds(y, m)
        q = (select(Transaction.category_id,
                    func.coalesce(func.sum(Transaction.amount_minor), 0))
             .where(Transaction.user_id == user_id,
                    Transaction.deleted_at.is_(None),
                    Transaction.kind == "expense",
                    Transaction.occurred_on.between(s, e))
             .group_by(Transaction.category_id))
        row = dict(db.execute(q).all())
        for cid in set(list(row) + list(by_cat)):
            by_cat[cid].append(int(row.get(cid, 0)))
    return by_cat


def forecast(db: Session, user_id, horizon_days=30):
    """Forecast spending/income for the next `horizon_days`."""
    today = date.today()
    end = today + timedelta(days=horizon_days)
    ledger.materialize_due(db, user_id, today)

    # 1. scheduled commitments (recurring rules expanded)
    sched = ledger.scheduled_items(db, user_id, today + timedelta(days=1), end)
    sched_exp = sum(i["amount_minor"] for i in sched if i["kind"] == "expense")
    sched_inc = sum(i["amount_minor"] for i in sched if i["kind"] == "income")

    # 2. discretionary = historical daily average of non-recurring spend
    hist_start = today - timedelta(days=90)
    txs = ledger.query_transactions(db, user_id, start=hist_start, end=today,
                                    kind="expense", limit=5000)
    recurring_rule_ids = {str(r.id) for r in db.execute(
        select(RecurringRule).where(RecurringRule.user_id == user_id,
                                    RecurringRule.deleted_at.is_(None))
    ).scalars().all()}
    discretionary = [t for t in txs if not t.recurring_rule_id]
    disc_total = sum(t.amount_minor for t in discretionary)
    days_observed = max(1, (today - hist_start).days)
    daily_avg = disc_total / days_observed
    predicted_disc = int(daily_avg * horizon_days)

    # 3. trend: linear regression over last 6 monthly expense totals
    monthly = _monthly_totals(db, user_id, "expense", 6)
    trend_per_month = 0.0
    if len([m for m in monthly if m]) >= 3:
        xs = list(range(len(monthly)))
        xbar, ybar = statistics.mean(xs), statistics.mean(monthly)
        denom = sum((x - xbar) ** 2 for x in xs) or 1
        slope = sum((x - xbar) * (y - ybar) for x, y in zip(xs, monthly)) / denom
        trend_per_month = slope
    trend_adj = int(trend_per_month * (horizon_days / 30.0) * 0.5)  # damped

    # 4. uncertainty: stddev of monthly totals -> band around prediction
    std = statistics.pstdev(monthly) if len(monthly) > 1 and any(monthly) else 0
    total_expected = sched_exp + predicted_disc + trend_adj
    band = int(std * (horizon_days / 30.0) ** 0.5)
    low = max(0, total_expected - band)
    high = total_expected + band

    # income forecast: scheduled income + trailing average of non-scheduled income
    inc_txs = ledger.query_transactions(db, user_id, start=hist_start, end=today,
                                        kind="income", limit=1000)
    inc_nonrec = sum(t.amount_minor for t in inc_txs if not t.recurring_rule_id)
    predicted_inc = sched_inc + int(inc_nonrec * (horizon_days / days_observed))

    drivers = []
    if sched_exp:
        drivers.append({"label": "Scheduled & recurring commitments",
                        "amount_minor": sched_exp})
    if predicted_disc:
        drivers.append({"label": "Expected day-to-day spending",
                        "amount_minor": predicted_disc})
    if abs(trend_adj) > 100:
        drivers.append({"label": "Recent spending trend adjustment",
                        "amount_minor": trend_adj})

    payload = {
        "horizon_days": horizon_days,
        "from": str(today), "to": str(end),
        "expected_spend_minor": int(total_expected),
        "range_minor": [int(low), int(high)],
        "scheduled_expense_minor": int(sched_exp),
        "predicted_discretionary_minor": int(predicted_disc),
        "expected_income_minor": int(predicted_inc),
        "scheduled_income_minor": int(sched_inc),
        "drivers": drivers,
        "confidence": "high" if len(monthly) >= 4 and std < total_expected * 0.4
                      else "medium" if any(monthly) else "low",
        "scheduled_items": sched,
        "method": "recurring-expansion + trailing-90d discretionary mean + "
                  "damped linear trend; band = monthly stddev",
    }
    return payload


def cash_flow(db: Session, user_id, horizon_days=45):
    """Timeline from today's cash balance through the horizon."""
    today = date.today()
    end = today + timedelta(days=horizon_days)
    cash, debt, net = catalog.totals(db, user_id)
    fc = forecast(db, user_id, horizon_days)

    events = []
    running = cash
    for item in sorted(fc["scheduled_items"], key=lambda x: x["occurred_on"]):
        delta = item["amount_minor"] if item["kind"] == "income" else -item["amount_minor"]
        running += delta
        events.append({
            "date": str(item["occurred_on"]),
            "label": item["merchant"] or ("Income" if item["kind"] == "income"
                                          else "Payment"),
            "kind": item["kind"], "status": "scheduled",
            "amount_minor": item["amount_minor"],
            "balance_minor": running,
        })
    # predicted discretionary spread at end
    running -= fc["predicted_discretionary_minor"]
    events.append({
        "date": str(end), "label": "Predicted day-to-day spending",
        "kind": "expense", "status": "predicted",
        "amount_minor": fc["predicted_discretionary_minor"],
        "balance_minor": running,
    })
    month_end = date(today.year, today.month,
                     calendar.monthrange(today.year, today.month)[1])
    me = [e for e in events if e["date"] <= str(month_end)]
    month_end_balance = cash + sum(
        e["amount_minor"] if e["kind"] == "income" else -e["amount_minor"]
        for e in me)
    return {
        "today_balance_minor": cash, "debt_minor": debt,
        "events": events,
        "projected_end_minor": running,
        "projected_month_end_minor": month_end_balance,
        "forecast": {k: fc[k] for k in ("expected_spend_minor", "range_minor",
                                        "expected_income_minor", "confidence")},
    }


def affordability(db: Session, user_id, amount_minor: int, target_date=None,
                  currency="INR"):
    """Scenario analysis for 'can I afford X' — never makes the decision."""
    today = date.today()
    target = target_date or (today + timedelta(days=30))
    horizon = max(1, (target - today).days)
    cf = cash_flow(db, user_id, max(horizon, 30))
    before = cf["today_balance_minor"]
    # project to target date
    deltas = [e for e in cf["events"] if e["date"] <= str(target)]
    proj = before + sum(e["amount_minor"] if e["kind"] == "income"
                        else -e["amount_minor"] for e in deltas)
    after = proj - amount_minor
    # goal impact: would this delay goals? compare vs required monthly
    from app.services import planning
    goals = [g for g in planning.list_goals(db, user_id) if g.status == "active"]
    goal_notes = []
    for g in goals:
        if g.required_monthly_minor:
            remaining_after = max(0, g.target_minor - g.current_minor)
            months_left = max(1, (g.deadline.year - target.year) * 12 +
                              g.deadline.month - target.month) if g.deadline else 12
            needed = -(-remaining_after // months_left)
            goal_notes.append({
                "goal": g.name,
                "required_monthly_minor": g.required_monthly_minor,
                "note": f"requires {g.required_monthly_minor/100:,.0f}/month to hit "
                        f"{g.deadline}" if g.deadline else "no deadline",
            })
    return {
        "amount_minor": amount_minor, "currency": currency,
        "target_date": str(target),
        "current_balance_minor": before,
        "projected_balance_before_minor": proj,
        "projected_balance_after_minor": after,
        "scheduled_outflows_minor": sum(e["amount_minor"] for e in deltas
                                        if e["kind"] == "expense"
                                        and e["status"] == "scheduled"),
        "predicted_spend_minor": sum(e["amount_minor"] for e in deltas
                                     if e["status"] == "predicted"),
        "goals": goal_notes,
        "covers_purchase": after >= 0,
        "buffer_minor": after,
        "assumptions": [
            "Projection uses scheduled recurring items plus your average "
            "day-to-day spending from the last 90 days.",
            "Income is assumed to arrive on schedule.",
            "This is a scenario calculation, not financial advice.",
        ],
    }
