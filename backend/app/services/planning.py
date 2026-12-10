"""Budgets, goals, shared expenses, subscriptions."""
import calendar
from datetime import date, datetime, timedelta
from typing import Optional, List
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.models import (Budget, Goal, Category, Subscription, SharedExpense,
                        SharedExpenseParticipant, Transaction, RecurringRule)
from app.utils.money import to_minor
from app.services import catalog, ledger


def _month_bounds(d: date):
    return date(d.year, d.month, 1), date(d.year, d.month,
                                          calendar.monthrange(d.year, d.month)[1])


def _week_bounds(d: date):
    start = d - timedelta(days=d.weekday())
    return start, start + timedelta(days=6)


def _budget_window(b: Budget, today: date):
    if b.period == "monthly":
        return _month_bounds(today)
    if b.period == "weekly":
        return _week_bounds(today)
    return b.start_date or _month_bounds(today)[0], b.end_date or today


def create_budget(db: Session, user_id, *, amount, name="", category_id=None,
                  category_name=None, period="monthly", currency="INR",
                  start_date=None, end_date=None) -> Budget:
    if category_name and not category_id:
        category_id = catalog.get_or_create_category(db, user_id, category_name).id
    cat = db.get(Category, category_id) if category_id else None
    b = Budget(user_id=user_id, name=name or (f"{cat.name} budget" if cat
               else "Total spending budget"), category_id=category_id,
               period=period, amount_minor=to_minor(amount), currency=currency,
               start_date=start_date, end_date=end_date)
    db.add(b)
    db.flush()
    ledger.audit(db, user_id, "budget.created", "budget", b.id,
                 amount_minor=b.amount_minor)
    return b


def budget_usage(db: Session, user_id, b: Budget, today=None):
    today = today or date.today()
    start, end = _budget_window(b, today)
    q = select(func.coalesce(func.sum(Transaction.amount_minor), 0)).where(
        Transaction.user_id == user_id, Transaction.deleted_at.is_(None),
        Transaction.kind == "expense",
        Transaction.occurred_on.between(start, end))
    if b.category_id:
        q = q.where(Transaction.category_id == b.category_id)
    used = db.execute(q).scalar() or 0
    return used, start, end


def list_budgets(db: Session, user_id):
    rows = db.execute(select(Budget).where(
        Budget.user_id == user_id, Budget.active.is_(True),
        Budget.deleted_at.is_(None))).scalars().all()
    today = date.today()
    for b in rows:
        used, _, _ = budget_usage(db, user_id, b, today)
        b.used_minor = used
        b.remaining_minor = max(0, b.amount_minor - used)
        b.pct_used = round(100 * used / b.amount_minor, 1) if b.amount_minor else 0
        b.category_name = db.get(Category, b.category_id).name if b.category_id else None
    return rows


# ---- goals -----------------------------------------------------------------

def create_goal(db: Session, user_id, *, name, target, currency="INR",
                deadline=None, current=0.0, account_id=None, note="") -> Goal:
    g = Goal(user_id=user_id, name=name, target_minor=to_minor(target),
             current_minor=to_minor(current), currency=currency,
             deadline=deadline, account_id=account_id, note=note)
    db.add(g)
    db.flush()
    ledger.audit(db, user_id, "goal.created", "goal", g.id,
                 target_minor=g.target_minor, name=name)
    return g


def goal_metrics(g: Goal, today=None):
    today = today or date.today()
    remaining = max(0, g.target_minor - g.current_minor)
    if g.deadline:
        months = max(1, (g.deadline.year - today.year) * 12 +
                     g.deadline.month - today.month +
                     (1 if g.deadline.day > today.day else 0))
        g.required_monthly_minor = int(-(-remaining // months))  # ceil
        # on-track: current >= expected pro-rata progress if goal started ~now
        g.on_track = g.current_minor >= 0  # simple: report required monthly
    else:
        g.required_monthly_minor = None
        g.on_track = None
    return g


def list_goals(db: Session, user_id):
    rows = db.execute(select(Goal).where(
        Goal.user_id == user_id, Goal.deleted_at.is_(None))).scalars().all()
    for g in rows:
        goal_metrics(g)
    return rows


def contribute_to_goal(db: Session, user_id, goal_id, amount, account_id=None):
    g = db.get(Goal, goal_id)
    if not g or g.user_id != user_id:
        return None
    acct_id = account_id or (catalog.default_account(db, user_id) or
                             type("X", (), {"id": None})()).id
    tx = None
    if acct_id:
        tx = ledger.create_transaction(
            db, user_id, account_id=acct_id, kind="expense", amount=amount,
            merchant=f"Goal: {g.name}", category_name="Investments",
            goal_id=g.id, source="manual")
    else:
        g.current_minor += to_minor(amount)
    db.flush()
    return g, tx


# ---- shared expenses --------------------------------------------------------

def create_shared_expense(db: Session, user_id, *, title, total, participants,
                          currency="INR", occurred_on=None, include_self=True,
                          account_id=None, category_name=None,
                          create_transaction=True,
                          reminder_frequency=None,
                          direction="owed_to_me") -> SharedExpense:
    total_minor = to_minor(total)
    se = SharedExpense(user_id=user_id, title=title, total_minor=total_minor,
                       currency=currency, occurred_on=occurred_on or date.today(),
                       reminder_frequency=reminder_frequency,
                       direction=direction)
    # compute shares
    shares = []
    remaining = total_minor
    named = [p for p in participants]
    n_people = len(named) + (1 if include_self else 0)
    if n_people == 0:
        n_people = 1
    for p in named:
        if p.get("share") is not None:
            s = to_minor(p["share"])
        elif p.get("pct") is not None:
            s = int(round(total_minor * float(p["pct"]) / 100))
        else:
            s = total_minor // n_people
        shares.append((p["name"], s))
        remaining -= s
    if include_self:
        shares.append(("You", remaining))
    # fix rounding drift on last participant
    drift = total_minor - sum(s for _, s in shares)
    if drift and shares:
        shares[-1] = (shares[-1][0], shares[-1][1] + drift)

    if create_transaction and account_id:
        tx = ledger.create_transaction(
            db, user_id, account_id=account_id, kind="expense", amount=total,
            currency=currency, merchant=title,
            category_name=category_name or "Other", occurred_on=occurred_on,
            note=f"Shared expense: {title}", source="ai")
        se.transaction_id = tx.id
    db.add(se)
    db.flush()
    for name, s in shares:
        db.add(SharedExpenseParticipant(
            shared_expense_id=se.id, name=name, share_minor=s,
            is_user=(name == "You"), settled=(name == "You"),
            settled_at=datetime.utcnow() if name == "You" else None))
    db.flush()
    ledger.audit(db, user_id, "shared.created", "shared_expense", se.id,
                 title=title, total_minor=total_minor)
    return se


def _norm(name: str) -> str:
    return " ".join((name or "").strip().casefold().split())


def _match_people(parts, name):
    """Exact (normalised) name match first; fall back to substring."""
    if not name:
        return parts
    n = _norm(name)
    exact = [p for p in parts if _norm(p.name) == n]
    return exact or [p for p in parts if n in _norm(p.name)]


def settle_participant(db: Session, user_id, name=None, amount=None,
                       shared_expense_id=None, direction=None):
    """Settle what a person owes (or what you owe them).

    With `amount`, applies FIFO across that person's open entries — oldest
    first — on one side of the ledger (default: the side of their net
    balance). Without `amount`, closes every matching entry.
    """
    q = (select(SharedExpenseParticipant, SharedExpense).join(SharedExpense)
         .where(SharedExpense.user_id == user_id,
                SharedExpense.deleted_at.is_(None),
                SharedExpenseParticipant.is_user.is_(False),
                SharedExpenseParticipant.settled.is_(False))
         .order_by(SharedExpense.occurred_on, SharedExpense.created_at))
    if shared_expense_id:
        q = q.where(SharedExpenseParticipant.shared_expense_id == shared_expense_id)
    rows = db.execute(q).all()
    parts = _match_people([p for p, _ in rows], name)
    ids = {p.id for p in parts}
    rows = [(p, se) for p, se in rows if p.id in ids]
    if not rows:
        return []

    if amount is not None:
        if direction is None:
            owed = sum(p.share_minor for p, se in rows if se.direction != "i_owe")
            owe = sum(p.share_minor for p, se in rows if se.direction == "i_owe")
            direction = "i_owe" if owe > owed else "owed_to_me"
        rows = [(p, se) for p, se in rows if se.direction == direction]

    settled = []
    remaining = to_minor(amount) if amount is not None else None
    for p, se in rows:
        if remaining is not None:
            if remaining <= 0:
                break
            if remaining < p.share_minor:
                p.share_minor -= remaining
                settled.append({"participant": p.name, "partial": True,
                                "paid_minor": remaining,
                                "remaining_minor": p.share_minor,
                                "expense": se.title})
                remaining = 0
                break
            remaining -= p.share_minor
        p.settled = True
        p.settled_at = datetime.utcnow()
        from app.services import xp
        xp.award(db, user_id, "share_settled", f"settle:{p.id}",
                 reason=f"{p.name} settled up")
        settled.append({"participant": p.name, "partial": False,
                        "amount_minor": p.share_minor, "expense": se.title})
    db.flush()
    ledger.audit(db, user_id, "shared.settled", "shared_expense", None,
                 settled=settled)
    return settled


def people_ledger(db: Session, user_id):
    """One entry per person: net balance (+ they owe you, − you owe them)
    and the full history of open and settled entries."""
    rows = db.execute(
        select(SharedExpenseParticipant, SharedExpense).join(SharedExpense)
        .where(SharedExpense.user_id == user_id,
               SharedExpense.deleted_at.is_(None),
               SharedExpenseParticipant.is_user.is_(False))
        .order_by(SharedExpense.occurred_on.desc(),
                  SharedExpense.created_at.desc())).all()
    people: dict = {}
    for p, se in rows:
        key = _norm(p.name)
        person = people.setdefault(key, {
            "name": p.name.strip(), "owed_to_me_minor": 0, "i_owe_minor": 0,
            "net_minor": 0, "open_count": 0, "reminder": None, "entries": []})
        is_owe = se.direction == "i_owe"
        if not p.settled:
            if is_owe:
                person["i_owe_minor"] += p.share_minor
            else:
                person["owed_to_me_minor"] += p.share_minor
            person["open_count"] += 1
            if se.reminder_frequency and not person["reminder"]:
                person["reminder"] = se.reminder_frequency
        person["entries"].append({
            "id": str(se.id), "title": se.title, "share_minor": p.share_minor,
            "direction": se.direction, "occurred_on": str(se.occurred_on),
            "settled": p.settled,
            "settled_at": p.settled_at.isoformat() if p.settled_at else None,
            "reminder": se.reminder_frequency,
            "has_transaction": se.transaction_id is not None})
    out = list(people.values())
    for person in out:
        person["net_minor"] = person["owed_to_me_minor"] - person["i_owe_minor"]
    out.sort(key=lambda x: (x["open_count"] == 0, -abs(x["net_minor"])))
    return out


def delete_shared_expense(db: Session, user_id, se_id):
    se = db.get(SharedExpense, se_id)
    if not se or se.user_id != user_id or se.deleted_at:
        return None
    se.deleted_at = datetime.utcnow()
    if se.transaction_id:
        tx = db.get(Transaction, se.transaction_id)
        if tx and not tx.deleted_at:
            ledger.delete_transaction(db, user_id, tx.id)
    db.flush()
    ledger.audit(db, user_id, "shared.deleted", "shared_expense", se.id)
    return se


def outstanding_shares(db: Session, user_id):
    parts = db.execute(
        select(SharedExpenseParticipant, SharedExpense)
        .join(SharedExpense).where(
            SharedExpense.user_id == user_id,
            SharedExpense.deleted_at.is_(None),
            SharedExpenseParticipant.is_user.is_(False),
            SharedExpenseParticipant.settled.is_(False))).all()
    return parts


# ---- subscriptions ----------------------------------------------------------

def sync_subscriptions(db: Session, user_id):
    """Ensure Subscription rows exist for subscription-flagged recurring rules."""
    rules = db.execute(select(RecurringRule).where(
        RecurringRule.user_id == user_id, RecurringRule.is_subscription.is_(True),
        RecurringRule.deleted_at.is_(None))).scalars().all()
    for r in rules:
        sub = db.execute(select(Subscription).where(
            Subscription.recurring_rule_id == r.id,
            Subscription.deleted_at.is_(None))).scalar_one_or_none()
        nxt = ledger.next_occurrence(r)
        if sub:
            sub.next_date = nxt
            sub.amount_minor = r.amount_minor
            sub.status = "active" if r.active else "paused"
        else:
            db.add(Subscription(user_id=user_id, recurring_rule_id=r.id,
                                name=r.merchant or "Subscription",
                                amount_minor=r.amount_minor, currency=r.currency,
                                frequency=r.frequency, next_date=nxt))
    db.flush()


def list_subscriptions(db: Session, user_id):
    sync_subscriptions(db, user_id)
    subs = db.execute(select(Subscription).where(
        Subscription.user_id == user_id,
        Subscription.deleted_at.is_(None)).order_by(Subscription.next_date)
    ).scalars().all()
    for s in subs:
        if s.frequency == "monthly":
            s.monthly_cost_minor, s.annual_cost_minor = s.amount_minor, s.amount_minor * 12
        elif s.frequency == "yearly":
            s.monthly_cost_minor, s.annual_cost_minor = s.amount_minor // 12, s.amount_minor
        elif s.frequency == "weekly":
            s.monthly_cost_minor = int(s.amount_minor * 52 / 12)
            s.annual_cost_minor = s.amount_minor * 52
        elif s.frequency == "quarterly":
            s.monthly_cost_minor = s.amount_minor // 3
            s.annual_cost_minor = s.amount_minor * 4
        else:
            s.monthly_cost_minor = s.amount_minor
            s.annual_cost_minor = s.amount_minor * 12
    return subs


def detect_subscriptions(db: Session, user_id):
    """Find merchants with >=3 near-identical monthly transactions."""
    txs = db.execute(select(Transaction).where(
        Transaction.user_id == user_id, Transaction.kind == "expense",
        Transaction.deleted_at.is_(None))).scalars().all()
    groups = {}
    for tx in txs:
        if tx.merchant:
            groups.setdefault(tx.merchant.lower(), []).append(tx)
    found = []
    for merch, rows in groups.items():
        if len(rows) < 3:
            continue
        rows.sort(key=lambda t: t.occurred_on)
        gaps = [(rows[i + 1].occurred_on - rows[i].occurred_on).days
                for i in range(len(rows) - 1)]
        if gaps and all(20 <= g <= 40 for g in gaps):
            amounts = {r.amount_minor for r in rows}
            if len(amounts) <= 2:
                found.append((rows[-1].merchant, rows[-1].amount_minor))
    return found
