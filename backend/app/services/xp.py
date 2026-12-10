"""XP events — explainable, deduped, capped rewards for financial behavior.

Every award is a row in xp_events with a unique (user, dedupe_key) so the
same financial event can never pay out twice. `User.xp_legacy` pins the
pre-ledger formula total once, so historical totals don't reset and the
deprecated per-transaction / logging-streak sources stop accruing.
"""
from datetime import date
from typing import Optional

from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.models import (XPEvent, User, Goal, Budget, Transaction, Category,
                        Challenge, SharedExpenseParticipant, SharedExpense)
from app.utils.money import fmt

# NOTE: services that award XP (ledger, planning, cards, challenges) import
# this module lazily inside functions — xp.py must not import them at top
# level or the import cycle breaks.

# kind -> (xp, max awards per calendar month — None = unlimited)
RULES = {
    "daily_log":         (10,  None),  # first logged transaction of a day
    "budget_kept":       (50,  10),    # category budget finished <=100%
    "budget_excellent":  (75,  10),    # category budget finished <=90%
    "savings_milestone": (100, None),  # goal crossed 25/50/75%
    "goal_achieved":     (100, None),  # goal reached 100%
    "emergency_fund":    (100, None),  # milestone on an emergency-named goal
    "savings_streak":    (50,  1),     # 3 consecutive cash-flow-positive months
    "sub_reduced":       (100, 2),     # recurring expense cancelled
    "sub_reviewed":      (20,  3),     # subscription paused/reviewed
    "debt_payment":      (75,  2),     # meaningful credit-card payment
    "bill_ontime":       (25,  8),     # recurring bill paid on schedule
    "spend_improvement": (50,  1),     # discretionary spend beat own baseline
    "cashflow_positive": (50,  1),     # month ended income > spend
    "budget_streak":     (100, 1),     # 3 consecutive months under all budgets
    "share_settled":     (25,  8),     # shared-expense share settled
    "challenge":         (0,   None),  # xp comes from the challenge itself
    "legacy":            (0,   None),  # one-time carry-over of the old formula
}

ESSENTIAL_CATS = {"bills & utilities", "utilities", "groceries", "health",
                  "rent", "housing", "transportation", "transport",
                  "education", "family", "investments", "income",
                  "credit card payment", "emi", "insurance"}


def award(db: Session, user_id, kind: str, dedupe_key: str,
          xp: Optional[int] = None, reason: str = "") -> bool:
    """Insert an XP event if (user, dedupe_key) is new and the monthly cap
    for this kind isn't hit. Returns True when XP was actually awarded."""
    if kind not in RULES:
        raise ValueError(f"unknown xp kind {kind}")
    default_xp, cap = RULES[kind]
    xp = default_xp if xp is None else xp
    if xp <= 0:
        return False
    exists = db.execute(select(XPEvent.id).where(
        XPEvent.user_id == user_id,
        XPEvent.dedupe_key == dedupe_key)).scalar_one_or_none()
    if exists:
        return False
    if cap is not None:
        m_start = date.today().replace(day=1)
        month_n = db.execute(select(func.count(XPEvent.id)).where(
            XPEvent.user_id == user_id, XPEvent.kind == kind,
            XPEvent.created_at >= datetime_start(m_start))).scalar() or 0
        if month_n >= cap:
            return False
    db.add(XPEvent(user_id=user_id, kind=kind, dedupe_key=dedupe_key,
                   xp=xp, reason=reason))
    return True


def datetime_start(d: date):
    from datetime import datetime
    return datetime(d.year, d.month, d.day)


def ledger_total(db: Session, user_id) -> int:
    return db.execute(select(func.coalesce(func.sum(XPEvent.xp), 0)).where(
        XPEvent.user_id == user_id)).scalar() or 0


def recent_events(db: Session, user_id, n=8):
    rows = db.execute(select(XPEvent).where(
        XPEvent.user_id == user_id).order_by(
        XPEvent.created_at.desc()).limit(n)).scalars().all()
    return [{"kind": e.kind, "xp": e.xp, "reason": e.reason,
             "at": e.created_at.date().isoformat()} for e in rows]


def pin_legacy_base(db: Session, user_id) -> int:
    """Freeze the old-formula total into xp_legacy, once. The deprecated
    terms (per-tx XP, logging-streak XP) live there permanently; challenge,
    goal and settle XP are *excluded* and backfilled as real events so every
    point has a reason."""
    user = db.get(User, user_id)
    if user is None:
        return 0
    if user.xp_legacy is not None:
        return user.xp_legacy

    from app.services import momentum, challenges as ch
    tx_count = db.execute(select(func.count(Transaction.id)).where(
        Transaction.user_id == user_id, Transaction.deleted_at.is_(None))
    ).scalar() or 0
    streak = momentum.streak_days(db, user_id, user.streak_freezes or 0)
    base = tx_count * 10 + streak * 5

    # backfill history as explainable events (idempotent via dedupe keys)
    for c in db.execute(select(Challenge).where(
            Challenge.user_id == user_id, Challenge.status == "done")
    ).scalars().all():
        award(db, user_id, "challenge", f"challenge:{c.id}",
              c.xp_reward, f"Challenge: {c.title}")
    for g in db.execute(select(Goal).where(
            Goal.user_id == user_id, Goal.status == "achieved")
    ).scalars().all():
        award(db, user_id, "goal_achieved", f"goal:{g.id}", 100,
              f"Goal achieved: {g.name}")
    for p in db.execute(select(SharedExpenseParticipant).join(SharedExpense).where(
            SharedExpense.user_id == user_id,
            SharedExpenseParticipant.settled.is_(True),
            SharedExpenseParticipant.is_user.is_(False))).scalars().all():
        award(db, user_id, "share_settled", f"settle:{p.id}", 25,
              f"{p.name} settled up")
    user.xp_legacy = base
    db.flush()
    return base


# ---- lazy monthly evaluation ------------------------------------------------

def evaluate_month(db: Session, user_id, year: int, month: int):
    """Award month-boundary events for one completed month. Idempotent —
    dedupe keys embed the month, so re-evaluation is free."""
    from app.services import analytics
    start, end = analytics.month_bounds(year, month)
    mk = f"{year}-{month:02d}"

    # per-budget outcome (monthly budgets only)
    for b in db.execute(select(Budget).where(
            Budget.user_id == user_id, Budget.active.is_(True),
            Budget.deleted_at.is_(None), Budget.period == "monthly")
    ).scalars().all():
        used = db.execute(select(func.coalesce(func.sum(
            Transaction.amount_minor), 0)).where(
            Transaction.user_id == user_id, Transaction.deleted_at.is_(None),
            Transaction.kind == "expense",
            Transaction.occurred_on.between(start, end),
            (Transaction.category_id == b.category_id)
            if b.category_id else True)).scalar() or 0
        label = (db.get(Category, b.category_id).name if b.category_id
                 else b.name) or "budget"
        if used <= b.amount_minor * 0.9:
            award(db, user_id, "budget_excellent", f"bexp:{b.id}:{mk}", None,
                  f"{label}: finished at "
                  f"{round(100 * used / b.amount_minor)}% of budget")
        elif used <= b.amount_minor:
            award(db, user_id, "budget_kept", f"bkeep:{b.id}:{mk}", None,
                  f"{label}: stayed within budget")

    # positive cash flow
    spent = analytics._sum(db, user_id, "expense", start, end)
    income = analytics._sum(db, user_id, "income", start, end)
    if income > spent > 0:
        award(db, user_id, "cashflow_positive", f"cf:{mk}", None,
              f"Saved {fmt(income - spent)} in {start.strftime('%B')}")

    # discretionary spend vs own 3-month baseline (-10% or better)
    disc = _discretionary(db, user_id, start, end)
    base = _discret_baseline(db, user_id, start.year, start.month)
    if base > 0 and disc <= base * 0.9:
        pct = round(100 * (base - disc) / base)
        award(db, user_id, "spend_improvement", f"imp:{mk}", None,
              f"Discretionary spend down {pct}% vs your usual")

    # 3-month streaks ending this month
    if _months_positive(db, user_id, year, month, 3):
        award(db, user_id, "savings_streak", f"sstreak:{mk}", None,
              "3 months in a row with positive cash flow")
    if _months_under_budget(db, user_id, year, month, 3):
        award(db, user_id, "budget_streak", f"bstreak:{mk}", None,
              "3 months in a row under every budget")


def _discretionary(db, user_id, start, end) -> int:
    """Spend on non-essential categories in the window."""
    rows = db.execute(select(Category.name, func.coalesce(
        func.sum(Transaction.amount_minor), 0)).join(
        Transaction, Transaction.category_id == Category.id).where(
        Transaction.user_id == user_id, Transaction.deleted_at.is_(None),
        Transaction.kind == "expense",
        Transaction.occurred_on.between(start, end)).group_by(
        Category.name)).all()
    return sum(v for name, v in rows if (name or "").lower()
               not in ESSENTIAL_CATS)


def _discret_baseline(db, user_id, y, m) -> float:
    """Avg monthly discretionary spend over the 3 months before y-m."""
    from datetime import timedelta
    from app.services import analytics
    prev_end = date(y, m, 1) - timedelta(days=1)
    prev_start = analytics.month_bounds(*shift_months(y, m, -3))[0]
    return _discretionary(db, user_id, prev_start, prev_end) / 3


def shift_months(y, m, delta):
    m += delta
    return (y + (m - 1) // 12, (m - 1) % 12 + 1)


def _months_positive(db, user_id, y, m, n) -> bool:
    from app.services import analytics
    for i in range(n):
        yy, mm = shift_months(y, m, -i)
        s, e = analytics.month_bounds(yy, mm)
        if not (analytics._sum(db, user_id, "income", s, e)
                > analytics._sum(db, user_id, "expense", s, e) > 0):
            return False
    return True


def _months_under_budget(db, user_id, y, m, n) -> bool:
    from app.services import analytics
    budgets = db.execute(select(Budget).where(
        Budget.user_id == user_id, Budget.active.is_(True),
        Budget.deleted_at.is_(None), Budget.period == "monthly")).scalars().all()
    if not budgets:
        return False
    # months before the oldest budget existed don't count
    first_b = min(b.created_at.date() for b in budgets)
    floor = first_b.replace(day=1)
    for i in range(n):
        yy, mm = shift_months(y, m, -i)
        s, e = analytics.month_bounds(yy, mm)
        if s < floor:
            return False
        for b in budgets:
            used = db.execute(select(func.coalesce(func.sum(
                Transaction.amount_minor), 0)).where(
                Transaction.user_id == user_id,
                Transaction.deleted_at.is_(None),
                Transaction.kind == "expense",
                Transaction.occurred_on.between(s, e),
                (Transaction.category_id == b.category_id)
                if b.category_id else True)).scalar() or 0
            if used > b.amount_minor:
                return False
    return True


def budget_streak_months(db: Session, user_id) -> int:
    """Consecutive completed months with all monthly budgets <= 100%."""
    y, m = date.today().year, date.today().month
    y, m = shift_months(y, m, -1)          # streak counts finished months
    run = 0
    while _months_under_budget(db, user_id, y, m, 1) and run < 24:
        run += 1
        y, m = shift_months(y, m, -1)
    return run


def evaluate(db: Session, user_id):
    """Entry point — award anything newly earned. Called lazily from
    momentum.stats; all paths are deduped so this is safe every call."""
    today = date.today()
    py, pm = shift_months(today.year, today.month, -1)
    evaluate_month(db, user_id, py, pm)

    # goal milestones: 25 / 50 / 75 %, then achieved
    for g in db.execute(select(Goal).where(
            Goal.user_id == user_id, Goal.deleted_at.is_(None),
            Goal.target_minor > 0)).scalars().all():
        pct = 100 * g.current_minor / g.target_minor
        is_ef = any(w in (g.name or "").lower()
                    for w in ("emergency", "rainy"))
        for th in (25, 50, 75):
            if pct >= th:
                award(db, user_id,
                      "emergency_fund" if is_ef else "savings_milestone",
                      f"gms:{g.id}:{th}", None,
                      f"{g.name}: {th}% funded")
        if g.status == "achieved" or pct >= 100:
            award(db, user_id, "goal_achieved", f"goal:{g.id}", None,
                  f"Goal achieved: {g.name}")
    db.flush()
