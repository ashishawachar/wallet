"""Challenges & quests: rotating weekly/seasonal goals with XP rewards.

Progress is computed lazily on read â€” `list_challenges` always evaluates the
active set against real transactions before returning.
"""
from datetime import date, datetime, timedelta
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.models import Challenge, Transaction, Goal, Budget, Category
from app.services import planning


def _week_bounds(today: date):
    start = today - timedelta(days=today.weekday())       # Monday
    return start, start + timedelta(days=6)               # Monday..Sunday


def _spent(db, user_id, start, end, category_id=None) -> int:
    q = select(func.coalesce(func.sum(Transaction.amount_minor), 0)).where(
        Transaction.user_id == user_id, Transaction.kind == "expense",
        Transaction.deleted_at.is_(None),
        Transaction.occurred_on >= start, Transaction.occurred_on <= end)
    if category_id:
        q = q.where(Transaction.category_id == category_id)
    return db.execute(q).scalar() or 0


def _income(db, user_id, start, end) -> int:
    return db.execute(select(func.coalesce(func.sum(Transaction.amount_minor), 0)).where(
        Transaction.user_id == user_id, Transaction.kind == "income",
        Transaction.deleted_at.is_(None),
        Transaction.occurred_on >= start, Transaction.occurred_on <= end)
    ).scalar() or 0


def _active_days(db, user_id, start, end) -> int:
    return db.execute(select(func.count(func.distinct(Transaction.occurred_on))).where(
        Transaction.user_id == user_id, Transaction.deleted_at.is_(None),
        Transaction.occurred_on >= start, Transaction.occurred_on <= end)
    ).scalar() or 0


def _mk(db, user_id, *, kind, slug, title, description, metric, target,
        start, end, xp, badge="", category_id=None, goal_id=None, baseline=0):
    exists = db.execute(select(Challenge).where(
        Challenge.user_id == user_id, Challenge.slug == slug,
        Challenge.start_date == start)).scalars().first()
    if exists:
        return exists
    c = Challenge(user_id=user_id, kind=kind, slug=slug, title=title,
                  description=description, metric=metric, target=target,
                  baseline=baseline, category_id=category_id, goal_id=goal_id,
                  start_date=start, end_date=end, xp_reward=xp, badge=badge)
    db.add(c)
    return c


def ensure_current(db: Session, user_id):
    """Create this week's challenge set if missing. Seasonal slugs rotate by
    week-of-year so the mix changes over time."""
    today = date.today()
    wk_start, wk_end = _week_bounds(today)
    iso_week = today.isocalendar()[1]
    # weekend bounds inside this week
    sat = wk_start + timedelta(days=5)

    # --- weekly staples ---
    _mk(db, user_id, kind="weekly", slug="log_daily",
        title="Daily Logger", description="Log at least one transaction every day this week",
        metric="log_days", target=7, start=wk_start, end=wk_end,
        xp=120, badge="Daily Logger")

    _mk(db, user_id, kind="weekly", slug="weekend_detox",
        title="No-spend weekend", description="Zero expenses on Saturday and Sunday",
        metric="no_spend_days", target=2, start=sat, end=wk_end,
        xp=150, badge="Weekend Zen")

    # --- seasonal slot rotates every week ---
    seasonal = [
        dict(slug="save_sprint", title="â‚¹5k Saved Sprint",
             description="Save at least â‚¹5,000 more than you spend this week",
             metric="save_minor", target=500_000, xp=200, badge="Sprinter"),
        dict(slug="food_fast", title="Cook-at-home week",
             description="Keep Food & Dining spend under â‚¹2,000 this week",
             metric="cat_cap_minor", target=200_000, xp=150, badge="Home Chef",
             cat="Food & Dining"),
        dict(slug="save_sprint_big", title="â‚¹10k Mega Sprint",
             description="Save at least â‚¹10,000 more than you spend this week",
             metric="save_minor", target=1_000_000, xp=300, badge="Mega Sprinter"),
        dict(slug="fun_cap", title="Frugal fun",
             description="Keep Entertainment + Shopping under â‚¹3,000 this week",
             metric="cat_cap_minor", target=300_000, xp=150, badge="Frugal",
             cat="Entertainment"),
    ]
    s = seasonal[iso_week % len(seasonal)]
    cat_id = None
    if s.get("cat"):
        cat = db.execute(select(Category).where(
            Category.user_id == user_id, Category.name == s["cat"])
        ).scalars().first()
        cat_id = cat.id if cat else None
    _mk(db, user_id, kind="seasonal", slug=s["slug"], title=s["title"],
        description=s["description"], metric=s["metric"], target=s["target"],
        start=wk_start, end=wk_end, xp=s["xp"], badge=s["badge"],
        category_id=cat_id)

    # --- goal quest: one active goal, add a chunk toward it ---
    goal = db.execute(select(Goal).where(
        Goal.user_id == user_id, Goal.status == "active",
        Goal.deleted_at.is_(None)).order_by(Goal.deadline.asc().nullslast())
    ).scalars().first()
    if goal:
        chunk = max(200_000, min(2_000_000, (goal.target_minor - goal.current_minor) // 10))
        _mk(db, user_id, kind="quest", slug=f"goal_{goal.id}",
            title=f"Quest: fund {goal.name}",
            description=f"Add â‚¹{chunk / 100:,.0f} towards â€œ{goal.name}â€",
            metric="goal_add_minor", target=chunk, start=wk_start, end=wk_end,
            xp=250, badge="Questing", goal_id=goal.id,
            baseline=goal.current_minor or 0)

    # month-long: stay under every budget
    m_start = today.replace(day=1)
    m_end = (m_start.replace(day=28) + timedelta(days=8)).replace(day=1) - timedelta(days=1)
    _mk(db, user_id, kind="seasonal", slug=f"budget_boss_{m_start}",
        title="Budget Boss",
        description="Finish the month with every budget under 100%",
        metric="under_budget", target=1, start=m_start, end=m_end,
        xp=300, badge="Budget Boss")
    db.flush()


def _evaluate(db: Session, user_id, c: Challenge):
    today = date.today()
    end = min(c.end_date, today)
    if c.metric == "no_spend_days":
        # fails on any expense inside the window; done after the window if clean
        spend = _spent(db, user_id, c.start_date, c.end_date)
        if spend > 0:
            c.status = "failed"
            c.progress = 0
        elif today > c.end_date:
            c.progress = c.target
            _done(c, db)
        else:
            c.progress = max(0, min((end - c.start_date).days + 1, c.target)) \
                if today >= c.start_date else 0
    elif c.metric == "save_minor":
        c.progress = max(0, _income(db, user_id, c.start_date, end)
                         - _spent(db, user_id, c.start_date, end))
        if c.progress >= c.target:
            _done(c, db)
        elif today > c.end_date:
            c.status = "failed"
    elif c.metric == "log_days":
        c.progress = _active_days(db, user_id, c.start_date, end)
        if c.progress >= c.target:
            _done(c, db)
        elif today > c.end_date:
            c.status = "failed"
    elif c.metric == "cat_cap_minor":
        spent = _spent(db, user_id, c.start_date, end, c.category_id)
        c.progress = spent  # displayed as spend-so-far against the cap
        if today > c.end_date:
            _done(c, db) if spent <= c.target else setattr(c, "status", "failed")
    elif c.metric == "goal_add_minor":
        g = db.get(Goal, c.goal_id)
        c.progress = max(0, (g.current_minor or 0) - c.baseline) if g else 0
        if c.progress >= c.target:
            _done(c, db)
        elif today > c.end_date:
            c.status = "failed"
    elif c.metric == "under_budget":
        budgets = planning.list_budgets(db, user_id)
        ok = bool(budgets) and all(b.pct_used < 100 for b in budgets)
        c.progress = 1 if ok else 0
        if today > c.end_date:
            _done(c, db) if ok else setattr(c, "status", "failed")
        elif not ok:
            c.progress = 0


def _done(c: Challenge, db: Session = None):
    if c.status != "done":
        c.status = "done"
        c.completed_at = datetime.utcnow()
        if db is not None:
            from app.services import xp
            xp.award(db, c.user_id, "challenge", f"challenge:{c.id}",
                     c.xp_reward, f"Challenge: {c.title}")


def list_challenges(db: Session, user_id) -> list[dict]:
    ensure_current(db, user_id)
    today = date.today()
    rows = db.execute(select(Challenge).where(
        Challenge.user_id == user_id,
        Challenge.end_date >= today - timedelta(days=7))   # keep recent history
        .order_by(Challenge.end_date.asc())).scalars().all()
    out = []
    for c in rows:
        if c.status == "active":
            _evaluate(db, user_id, c)
        g = db.get(Goal, c.goal_id) if c.goal_id else None
        days_left = max(0, (c.end_date - today).days)
        out.append({
            "id": str(c.id), "kind": c.kind, "slug": c.slug, "title": c.title,
            "description": c.description, "metric": c.metric,
            "target": c.target, "progress": c.progress,
            "status": c.status, "xp_reward": c.xp_reward, "badge": c.badge,
            "start_date": str(c.start_date), "end_date": str(c.end_date),
            "days_left": days_left, "goal_name": g.name if g else None,
            "completed_at": c.completed_at.isoformat() if c.completed_at else None,
        })
    db.flush()
    return out


def earned_xp(db: Session, user_id) -> int:
    return db.execute(select(func.coalesce(func.sum(Challenge.xp_reward), 0)).where(
        Challenge.user_id == user_id, Challenge.status == "done")).scalar() or 0
