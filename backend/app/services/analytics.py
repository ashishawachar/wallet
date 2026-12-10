"""Dashboards, insights, notifications — all computed from real data."""
import calendar
from collections import defaultdict
from datetime import date, datetime, timedelta
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.models import (Transaction, Category, Budget, Goal, RecurringRule,
                        Notification, FinancialInsight, Account)
from app.services import catalog, ledger, planning
from app.utils.money import convert_minor, fmt


def month_bounds(year: int, month: int):
    return date(year, month, 1), date(year, month, calendar.monthrange(year, month)[1])


def _sum(db, user_id, kind, start, end, category_id=None):
    q = select(func.coalesce(func.sum(Transaction.amount_minor), 0)).where(
        Transaction.user_id == user_id, Transaction.deleted_at.is_(None),
        Transaction.kind == kind, Transaction.occurred_on.between(start, end))
    if category_id:
        q = q.where(Transaction.category_id == category_id)
    return db.execute(q).scalar() or 0


def category_breakdown(db: Session, user_id, start: date, end: date,
                       kind="expense", base_currency="INR"):
    q = (select(Transaction.category_id,
                func.coalesce(func.sum(Transaction.amount_minor), 0),
                func.count(Transaction.id))
         .where(Transaction.user_id == user_id, Transaction.deleted_at.is_(None),
                Transaction.kind == kind,
                Transaction.occurred_on.between(start, end))
         .group_by(Transaction.category_id))
    rows = db.execute(q).all()
    out = []
    for cat_id, total, count in rows:
        cat = db.get(Category, cat_id) if cat_id else None
        out.append({"category_id": str(cat_id) if cat_id else None,
                    "category": cat.name if cat else "Uncategorized",
                    "color": cat.color if cat else "#9ca3af",
                    "total_minor": int(total), "count": count})
    out.sort(key=lambda x: -x["total_minor"])
    return out


def daily_spend(db: Session, user_id, start: date, end: date):
    q = (select(Transaction.occurred_on,
                func.coalesce(func.sum(Transaction.amount_minor), 0))
         .where(Transaction.user_id == user_id, Transaction.deleted_at.is_(None),
                Transaction.kind == "expense",
                Transaction.occurred_on.between(start, end))
         .group_by(Transaction.occurred_on).order_by(Transaction.occurred_on))
    return [{"date": str(d), "total_minor": int(t)} for d, t in db.execute(q).all()]


def monthly_summary(db: Session, user_id, year=None, month=None):
    today = date.today()
    year, month = year or today.year, month or today.month
    start, end = month_bounds(year, month)
    ledger.materialize_due(db, user_id, min(today, end))
    income = _sum(db, user_id, "income", start, end)
    spent = _sum(db, user_id, "expense", start, end)
    saved = income - spent
    prev_start, prev_end = month_bounds(*((year - 1, 12) if month == 1
                                          else (year, month - 1)))
    prev_income = _sum(db, user_id, "income", prev_start, prev_end)
    prev_spent = _sum(db, user_id, "expense", prev_start, prev_end)

    cats = category_breakdown(db, user_id, start, end)
    largest = ledger.query_transactions(db, user_id, start=start, end=end,
                                        kind="expense", limit=5)
    largest = sorted(largest, key=lambda t: -t.amount_minor)[:5]

    # upcoming scheduled in remainder of month
    upcoming = [] if today > end else ledger.scheduled_items(db, user_id, today, end)
    upcoming_total = sum(i["amount_minor"] for i in upcoming
                         if i["kind"] == "expense")
    upcoming_income = sum(i["amount_minor"] for i in upcoming
                          if i["kind"] == "income")

    # anomalies: expense tx > 2.5x median of same-category txs in last 90 days
    anomalies = []
    past90 = ledger.query_transactions(db, user_id, start=today - timedelta(days=90),
                                       end=end, kind="expense", limit=1000)
    by_cat = defaultdict(list)
    for tx in past90:
        by_cat[tx.category_id].append(tx.amount_minor)
    medians = {c: sorted(v)[len(v) // 2] for c, v in by_cat.items() if len(v) >= 4}
    for tx in past90:
        if tx.occurred_on < start:
            continue
        med = medians.get(tx.category_id)
        if med and tx.amount_minor > max(3 * med, 50000):
            anomalies.append({"id": str(tx.id), "merchant": tx.merchant,
                              "amount_minor": tx.amount_minor,
                              "occurred_on": str(tx.occurred_on),
                              "median_minor": med})

    return {
        "year": year, "month": month, "month_name": calendar.month_name[month],
        "income_minor": income, "spent_minor": spent, "saved_minor": saved,
        "savings_rate": round(100 * saved / income, 1) if income > 0 else None,
        "prev_income_minor": prev_income, "prev_spent_minor": prev_spent,
        "spent_change_pct": (round(100 * (spent - prev_spent) / prev_spent, 1)
                             if prev_spent else None),
        "categories": cats, "daily": daily_spend(db, user_id, start, end),
        "largest": [{"id": str(t.id), "merchant": t.merchant,
                     "amount_minor": t.amount_minor,
                     "occurred_on": str(t.occurred_on)} for t in largest],
        "upcoming": upcoming, "upcoming_total_minor": upcoming_total,
        "upcoming_income_minor": upcoming_income,
        "anomalies": anomalies,
    }


def weekly_summary(db: Session, user_id):
    today = date.today()
    start = today - timedelta(days=today.weekday())
    end = today
    prev_start, prev_end = start - timedelta(days=7), start - timedelta(days=1)
    spent = _sum(db, user_id, "expense", start, end)
    prev = _sum(db, user_id, "expense", prev_start, prev_end)
    # 8-week average weekly spend
    avg8 = _sum(db, user_id, "expense", start - timedelta(days=56), start - timedelta(days=1)) / 8
    daily = daily_spend(db, user_id, start, end)
    cats = category_breakdown(db, user_id, start, end)
    upcoming = ledger.scheduled_items(db, user_id, today, start + timedelta(days=6))
    return {
        "week_start": str(start), "spent_minor": spent, "prev_week_minor": prev,
        "avg_week_minor": int(avg8),
        "vs_avg_minor": int(avg8 - spent),
        "daily": daily, "categories": cats,
        "upcoming": upcoming,
    }


# ---- insights ---------------------------------------------------------------

def generate_insights(db: Session, user_id, save=True):
    today = date.today()
    start, end = month_bounds(today.year, today.month)
    prev_start, prev_end = month_bounds(*((today.year - 1, 12) if today.month == 1
                                          else (today.year, today.month - 1)))
    cur = {c["category"]: c["total_minor"]
           for c in category_breakdown(db, user_id, start, end)}
    prev = {c["category"]: c["total_minor"]
            for c in category_breakdown(db, user_id, prev_start, prev_end)}
    insights = []

    for cat, amt in cur.items():
        p = prev.get(cat)
        if p and p > 50000 and amt != p:
            pct = round(100 * (amt - p) / p)
            direction = "more" if pct > 0 else "less"
            if abs(pct) >= 15:
                insights.append({"kind": "category_change",
                                 "title": f"You spent {abs(pct)}% {direction} on {cat} "
                                          f"this month",
                                 "data": {"category": cat, "pct": pct,
                                          "current_minor": amt, "prev_minor": p}})
    new_cats = [c for c in cur if c not in prev and cur[c] > 200000]
    for c in new_cats:
        insights.append({"kind": "new_category",
                         "title": f"{c} is a new significant spend category this month",
                         "data": {"category": c, "minor": cur[c]}})

    upcoming = ledger.scheduled_items(db, user_id, today, today + timedelta(days=14))
    up_total = sum(i["amount_minor"] for i in upcoming if i["kind"] == "expense")
    if up_total:
        insights.append({"kind": "upcoming",
                         "title": f"You have upcoming scheduled payments in the "
                                  f"next 14 days",
                         "data": {"total_minor": up_total,
                                  "count": len(upcoming)}})

    # subscriptions renewing within a week
    week_subs = [s for s in planning.list_subscriptions(db, user_id)
                 if s.status == "active" and s.next_date
                 and 0 <= (s.next_date - today).days <= 7]
    if week_subs:
        insights.append({"kind": "renewals",
                         "title": f"{len(week_subs)} subscription"
                                  f"{'s' if len(week_subs) != 1 else ''} renew "
                                  f"this week",
                         "data": {"count": len(week_subs),
                                  "total_minor": sum(s.amount_minor for s in week_subs),
                                  "names": [s.name for s in week_subs[:4]]}})

    # spend pace: ₹/day this month vs last month
    days_in = (today - start).days + 1
    prev_days = (prev_end - prev_start).days + 1
    cur_total = sum(cur.values())
    prev_total = sum(prev.values())
    if days_in >= 5 and prev_total > 0:
        cur_rate = cur_total / days_in
        prev_rate = prev_total / prev_days
        if prev_rate > 0 and abs(100 * (cur_rate - prev_rate) / prev_rate) >= 12:
            pct = round(100 * (cur_rate - prev_rate) / prev_rate)
            insights.append({"kind": "pace",
                             "title": f"You're spending {abs(pct)}% "
                                      f"{'faster' if pct > 0 else 'slower'} "
                                      f"than last month",
                             "data": {"pct": pct, "daily_minor": round(cur_rate)}})

    # unusually large transaction this month
    if cur:
        big = db.execute(select(func.max(Transaction.amount_minor)).where(
            Transaction.user_id == user_id, Transaction.kind == "expense",
            Transaction.deleted_at.is_(None),
            Transaction.occurred_on >= start, Transaction.occurred_on <= end)
        ).scalar() or 0
        typical = sorted(cur.values())
        med = typical[len(typical) // 2] if typical else 0
        if med and big >= 4 * med and big >= 500_000:
            tx = db.execute(select(Transaction).where(
                Transaction.user_id == user_id, Transaction.amount_minor == big,
                Transaction.deleted_at.is_(None)).order_by(
                    Transaction.occurred_on.desc())).scalars().first()
            insights.append({"kind": "anomaly",
                             "title": f"Unusual spend: {tx.merchant or 'a transaction'} "
                                      f"at {fmt(big)}",
                             "data": {"amount_minor": big,
                                      "merchant": tx.merchant if tx else ""}})

    # savings rate over last 3 full months
    rates = []
    for i in range(1, 4):
        m = today.month - i
        y = today.year
        while m <= 0:
            m += 12; y -= 1
        s, e = month_bounds(y, m)
        inc = _sum(db, user_id, "income", s, e)
        exp = _sum(db, user_id, "expense", s, e)
        if inc > 0:
            rates.append(100 * (inc - exp) / inc)
    if rates:
        insights.append({"kind": "savings_rate",
                         "title": f"Your average monthly savings rate is "
                                  f"{round(sum(rates) / len(rates))}%",
                         "data": {"rate": round(sum(rates) / len(rates), 1)}})

    for b in planning.list_budgets(db, user_id):
        if b.pct_used >= 80:
            insights.append({"kind": "budget",
                             "title": f"You have used {round(b.pct_used)}% of your "
                                      f"{b.name}",
                             "data": {"budget_id": str(b.id),
                                      "pct": b.pct_used}})

    if save:
        # replace today's auto-insights
        db.query(FinancialInsight).filter(
            FinancialInsight.user_id == user_id,
            func.date(FinancialInsight.created_at) == today).delete()
        for ins in insights:
            db.add(FinancialInsight(user_id=user_id, kind=ins["kind"],
                                    title=ins["title"], body="",
                                    data=ins["data"]))
        db.flush()
    return insights


# ---- notifications -----------------------------------------------------------

def generate_notifications(db: Session, user_id):
    today = date.today()
    out = []
    upcoming = ledger.scheduled_items(db, user_id, today, today + timedelta(days=3))
    for item in upcoming:
        key = f"bill-{item['id']}"
        exists = db.query(Notification).filter_by(
            user_id=user_id, dedupe_key=key).first()
        if not exists:
            days = (item["occurred_on"] - today).days
            when = "today" if days == 0 else "tomorrow" if days == 1 else \
                f"in {days} days"
            n = Notification(
                user_id=user_id, kind="bill",
                title=f"{item['merchant'] or 'Payment'} is scheduled {when}",
                body="", dedupe_key=key)
            db.add(n)
            out.append(n)
    for b in planning.list_budgets(db, user_id):
        if b.pct_used >= 80:
            key = f"budget-{b.id}-{today.year}-{today.month}"
            if not db.query(Notification).filter_by(
                    user_id=user_id, dedupe_key=key).first():
                n = Notification(
                    user_id=user_id, kind="budget",
                    title=f"You have used {round(b.pct_used)}% of your {b.name}",
                    dedupe_key=key)
                db.add(n)
                out.append(n)

    # debt reminders: unsettled shares on shared expenses with a reminder set
    iso_year, iso_week, _ = today.isocalendar()
    for p, se in planning.outstanding_shares(db, user_id):
        if not se.reminder_frequency:
            continue
        period = (f"{iso_year}-W{iso_week}" if se.reminder_frequency == "weekly"
                  else f"{today.year}-{today.month}")
        key = f"debt-{p.id}-{period}"
        if db.query(Notification).filter_by(
                user_id=user_id, dedupe_key=key).first():
            continue
        subject = se.title if se.title.endswith("owes you") else \
            f"{p.name} still owes you ₹{p.share_minor / 100:,.0f} for {se.title}"
        if se.title.endswith("owes you"):
            subject = f"{p.name} still owes you ₹{p.share_minor / 100:,.0f}"
        n = Notification(
            user_id=user_id, kind="debt", title=subject, dedupe_key=key)
        db.add(n)
        out.append(n)
    db.flush()
    return out
