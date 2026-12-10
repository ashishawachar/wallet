"""Gamification: logging streak, XP level, badges — computed from real data."""
from datetime import date, timedelta
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.models import (Transaction, Goal, Budget, SharedExpense,
                        SharedExpenseParticipant, Challenge, XPEvent)
from app.services import ledger, planning


def _activity_days(db: Session, user_id, back=120):
    since = date.today() - timedelta(days=back)
    # NOTE: func.distinct() bypasses the Date type processor on SQLite and
    # returns raw strings — use .distinct() on the column instead.
    rows = db.execute(select(Transaction.occurred_on).where(
        Transaction.user_id == user_id,
        Transaction.deleted_at.is_(None),
        Transaction.occurred_on >= since).distinct()).scalars().all()
    return set(rows)


FREEZE_COST = 500   # spendable XP per streak freeze


def _streak(db: Session, user_id, freezes: int = 0):
    """(streak days, freezes consumed, frozen dates) — each owned freeze
    patches one missed day, so the streak survives that many gaps."""
    days = _activity_days(db, user_id)
    cur, streak, used, frozens = date.today(), 0, 0, set()
    if cur not in days:
        cur -= timedelta(days=1)  # today still in progress — count from yesterday
    while True:
        if cur in days:
            streak += 1
        elif used < freezes:
            used += 1
            streak += 1               # freeze covers the missed day
            frozens.add(cur)
        else:
            break
        cur -= timedelta(days=1)
    return streak, used, frozens


def streak_days(db: Session, user_id, freezes: int = 0) -> int:
    return _streak(db, user_id, freezes)[0]


def stats(db: Session, user_id) -> dict:
    from app.models import User
    user = db.get(User, user_id)
    owned = (user.streak_freezes if user else 0) or 0
    spent = (user.xp_spent if user else 0) or 0

    tx_count = db.execute(select(func.count(Transaction.id)).where(
        Transaction.user_id == user_id, Transaction.deleted_at.is_(None))
    ).scalar() or 0
    streak, freezes_used, frozens = _streak(db, user_id, owned)

    # streak detail: longest run + last 14 days for the activity strip
    days = _activity_days(db, user_id)
    best, run = 0, 0
    for d in sorted(days):
        run = run + 1 if (d - timedelta(days=1)) in days else 1
        best = max(best, run)
    today = date.today()
    recent_days = [{"date": str(d), "on": d in days, "frozen": d in frozens}
                   for d in (today - timedelta(days=i) for i in range(13, -1, -1))]
    week_active = sum(1 for r in recent_days[-7:] if r["on"] or r["frozen"])
    goals = planning.list_goals(db, user_id)
    achieved = sum(1 for g in goals if g.status == "achieved")
    budgets = planning.list_budgets(db, user_id)
    budgets_on_track = sum(1 for b in budgets if b.pct_used < 90)

    # XP: pinned legacy base (per-tx & logging-streak XP, frozen at migration)
    # + the explainable event ledger. Behavior, not volume.
    settled = db.execute(
        select(func.count(SharedExpenseParticipant.id))
        .join(SharedExpense,
              SharedExpenseParticipant.shared_expense_id == SharedExpense.id)
                         .where(SharedExpense.user_id == user_id,
              SharedExpenseParticipant.settled.is_(True))).scalar() or 0
    from app.services import xp as xp_svc
    ch_done = db.execute(select(func.count(Challenge.id)).where(
        Challenge.user_id == user_id, Challenge.status == "done")).scalar() or 0
    legacy = xp_svc.pin_legacy_base(db, user_id)
    xp_svc.evaluate(db, user_id)          # month-boundary + milestone awards
    xp = legacy + xp_svc.ledger_total(db, user_id)
    level = 1 + int(xp ** 0.5 // 10)
    xp_next = ((level) * 10) ** 2
    xp_prev = ((level - 1) * 10) ** 2
    bstreak = xp_svc.budget_streak_months(db, user_id)

    def _has(kind):
        return db.execute(select(func.count(XPEvent.id)).where(
            XPEvent.user_id == user_id, XPEvent.kind == kind)).scalar() or 0

    badges = [
        {"id": "first_tx", "title": "First step", "desc": "Log your first transaction",
         "unlocked": tx_count >= 1},
        {"id": "week_streak", "title": "7-day streak", "desc": "Log every day for a week",
         "unlocked": streak >= 7},
        {"id": "tracker_50", "title": "Sharp eye", "desc": "Log 50 transactions",
         "unlocked": tx_count >= 50},
        {"id": "goal_getter", "title": "Goal getter", "desc": "Achieve a savings goal",
         "unlocked": achieved >= 1},
        {"id": "budget_keeper", "title": "Budget keeper",
         "desc": "Keep all budgets under 90%", "unlocked": bool(budgets) and budgets_on_track == len(budgets)},
        {"id": "settler", "title": "Square", "desc": "Settle a shared expense",
         "unlocked": settled >= 1},
        {"id": "challenger", "title": "Challenger",
         "desc": "Complete a weekly challenge", "unlocked": ch_done >= 1},
        {"id": "quest_master", "title": "Quest master",
         "desc": "Complete 5 challenges", "unlocked": ch_done >= 5},
        # behavior badges — unlocked by real XP events
        {"id": "sub_slayer", "title": "Subscription slayer",
         "desc": "Cut a recurring expense", "unlocked": _has("sub_reduced") > 0},
        {"id": "debt_crusher", "title": "Debt crusher",
         "desc": "Make a meaningful debt payment", "unlocked": _has("debt_payment") > 0},
        {"id": "budget_streak", "title": "Budget streak",
         "desc": "3 straight months under every budget",
         "unlocked": _has("budget_streak") > 0},
        {"id": "saver_streak", "title": "Consistent saver",
         "desc": "3 straight months of positive cash flow",
         "unlocked": _has("savings_streak") > 0},
        {"id": "improver", "title": "On the improve",
         "desc": "Beat your usual discretionary spend two months",
         "unlocked": _has("spend_improvement") >= 2},
    ]
    return {
        "streak_days": streak,
        "streak_best": best,
        "week_active": week_active,
        "recent_days": recent_days,
        "budget_streak_months": bstreak,
        "tx_count": tx_count,
        "xp": xp, "level": level,
        "xp_progress": xp - xp_prev, "xp_needed": max(1, xp_next - xp_prev),
        "xp_spent": spent, "spendable_xp": max(0, xp - spent),
        "streak_freezes": owned, "freezes_used": freezes_used,
        "freeze_cost": FREEZE_COST,
        "recent_xp": xp_svc.recent_events(db, user_id),
        "badges": badges,
        "unlocked_count": sum(1 for b in badges if b["unlocked"]),
    }
