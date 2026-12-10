"""Budgets, goals, subscriptions, shared expenses."""
from datetime import datetime, date
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import (User, Budget, Goal, Subscription, SharedExpense,
                        SharedExpenseParticipant)
from app.schemas import (BudgetIn, BudgetOut, GoalIn, GoalOut,
                         SubscriptionOut, SharedExpenseIn, SettleIn,
                         PersonEntryIn)
from app.security import current_user
from app.services import planning, catalog, ledger

router = APIRouter(prefix="/api", tags=["planning"])


# ---- budgets ----

@router.get("/budgets", response_model=list[BudgetOut])
def list_budgets(user: User = Depends(current_user), db: Session = Depends(get_db)):
    out = []
    for b in planning.list_budgets(db, user.id):
        o = BudgetOut.model_validate(b)
        o.used_minor = b.used_minor
        o.remaining_minor = b.remaining_minor
        o.pct_used = b.pct_used
        o.category_name = b.category_name
        out.append(o)
    return out


@router.post("/budgets", response_model=BudgetOut)
def create_budget(body: BudgetIn, user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    b = planning.create_budget(db, user.id, **body.model_dump())
    db.commit()
    used, _, _ = planning.budget_usage(db, user.id, b)
    o = BudgetOut.model_validate(b)
    o.used_minor = used
    o.remaining_minor = max(0, b.amount_minor - used)
    o.pct_used = round(100 * used / b.amount_minor, 1) if b.amount_minor else 0
    return o


@router.patch("/budgets/{budget_id}", response_model=BudgetOut)
def update_budget(budget_id: UUID, body: dict, user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    b = db.get(Budget, budget_id)
    if not b or b.user_id != user.id or b.deleted_at:
        raise HTTPException(404, "Budget not found")
    if body.get("amount") is not None:
        if float(body["amount"]) <= 0:
            raise HTTPException(422, "Amount must be positive")
        from app.utils.money import to_minor
        b.amount_minor = to_minor(body["amount"])
    if "name" in body:
        b.name = body["name"] or b.name
    if body.get("period") in ("monthly", "weekly"):
        b.period = body["period"]
    if body.get("category_id"):
        b.category_id = UUID(str(body["category_id"]))
    db.commit()
    used, _, _ = planning.budget_usage(db, user.id, b)
    o = BudgetOut.model_validate(b)
    o.used_minor = used
    o.remaining_minor = max(0, b.amount_minor - used)
    o.pct_used = round(100 * used / b.amount_minor, 1) if b.amount_minor else 0
    from app.models import Category
    o.category_name = db.get(Category, b.category_id).name if b.category_id else None
    return o


@router.delete("/budgets/{budget_id}")
def delete_budget(budget_id: UUID, user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    b = db.get(Budget, budget_id)
    if not b or b.user_id != user.id:
        raise HTTPException(404, "Budget not found")
    b.deleted_at = datetime.utcnow()
    db.commit()
    return {"ok": True}


# ---- goals ----

@router.get("/goals", response_model=list[GoalOut])
def list_goals(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return planning.list_goals(db, user.id)


@router.post("/goals", response_model=GoalOut)
def create_goal(body: GoalIn, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    g = planning.create_goal(db, user.id, **body.model_dump())
    db.commit()
    planning.goal_metrics(g)
    return g


@router.patch("/goals/{goal_id}", response_model=GoalOut)
def update_goal(goal_id: UUID, body: dict, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    g = db.get(Goal, goal_id)
    if not g or g.user_id != user.id or g.deleted_at:
        raise HTTPException(404, "Goal not found")
    for k in ("name", "deadline", "status", "note"):
        if k in body:
            setattr(g, k, body[k])
    if "target" in body:
        g.target_minor = int(round(float(body["target"]) * 100))
    if "current" in body:
        g.current_minor = int(round(float(body["current"]) * 100))
    db.commit()
    planning.goal_metrics(g)
    return g


@router.post("/goals/{goal_id}/contribute", response_model=GoalOut)
def contribute(goal_id: UUID, body: dict, user: User = Depends(current_user),
               db: Session = Depends(get_db)):
    amount = body.get("amount")
    if not amount or float(amount) <= 0:
        raise HTTPException(422, "amount is required")
    res = planning.contribute_to_goal(db, user.id, goal_id, float(amount),
                                      body.get("account_id"))
    if not res:
        raise HTTPException(404, "Goal not found")
    db.commit()
    g, _ = res
    planning.goal_metrics(g)
    return g


@router.delete("/goals/{goal_id}")
def delete_goal(goal_id: UUID, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    g = db.get(Goal, goal_id)
    if not g or g.user_id != user.id:
        raise HTTPException(404, "Goal not found")
    g.deleted_at = datetime.utcnow()
    db.commit()
    return {"ok": True}


# ---- subscriptions ----

@router.get("/subscriptions", response_model=list[SubscriptionOut])
def list_subs(user: User = Depends(current_user), db: Session = Depends(get_db)):
    subs = planning.list_subscriptions(db, user.id)
    db.commit()   # sync_subscriptions may have added rows — persist them
    out = []
    for s in subs:
        o = SubscriptionOut.model_validate(s)
        o.monthly_cost_minor = s.monthly_cost_minor
        o.annual_cost_minor = s.annual_cost_minor
        out.append(o)
    return out


@router.post("/subscriptions/detect")
def detect_subs(user: User = Depends(current_user), db: Session = Depends(get_db)):
    found = planning.detect_subscriptions(db, user.id)
    return {"candidates": [{"name": n, "amount_minor": a} for n, a in found]}


@router.patch("/subscriptions/{sub_id}", response_model=SubscriptionOut)
def update_sub(sub_id: UUID, body: dict, user: User = Depends(current_user),
               db: Session = Depends(get_db)):
    s = db.get(Subscription, sub_id)
    if not s or s.user_id != user.id or s.deleted_at:
        raise HTTPException(404, "Subscription not found")
    if "status" in body:
        prev = s.status
        s.status = body["status"]  # paused | active | cancelled (tracking only)
        if s.status != prev:
            from app.services import xp
            from app.utils.money import fmt
            if s.status == "cancelled":
                xp.award(db, user.id, "sub_reduced", f"subred:{s.id}",
                         reason=f"Cancelled {s.name} — "
                              f"{fmt(getattr(s, 'monthly_cost_minor', None) or s.amount_minor)}/mo freed")
            elif s.status == "paused":
                xp.award(db, user.id, "sub_reviewed",
                         f"subrev:{s.id}:{date.today().strftime('%Y-%m')}",
                         reason=f"Reviewed {s.name}")
        if s.recurring_rule_id:
            from app.models import RecurringRule
            r = db.get(RecurringRule, s.recurring_rule_id)
            if r:
                r.active = s.status == "active"
    if "name" in body:
        s.name = body["name"]
    db.commit()
    o = SubscriptionOut.model_validate(s)
    planning.list_subscriptions(db, user.id)  # refresh computed costs
    return o


@router.delete("/subscriptions/{sub_id}")
def delete_sub(sub_id: UUID, user: User = Depends(current_user),
               db: Session = Depends(get_db)):
    """Remove a subscription and stop its recurring rule."""
    s = db.get(Subscription, sub_id)
    if not s or s.user_id != user.id or s.deleted_at:
        raise HTTPException(404, "Subscription not found")
    s.deleted_at = datetime.utcnow()
    s.status = "cancelled"
    from app.services import xp
    from app.utils.money import fmt
    xp.award(db, user.id, "sub_reduced", f"subred:{s.id}",
             reason=f"Cancelled {s.name} — "
                    f"{fmt(getattr(s, 'monthly_cost_minor', None) or s.amount_minor)}/mo freed")
    if s.recurring_rule_id:
        from app.models import RecurringRule
        r = db.get(RecurringRule, s.recurring_rule_id)
        if r and not r.deleted_at:
            r.active = False
            r.deleted_at = datetime.utcnow()
    ledger.audit(db, user.id, "subscription.deleted", "subscription", s.id)
    db.commit()
    return {"ok": True}


# ---- shared expenses ----

def _shared_out(se: SharedExpense):
    return {"id": str(se.id), "title": se.title, "total_minor": se.total_minor,
            "currency": se.currency, "occurred_on": str(se.occurred_on),
            "direction": se.direction,
            "reminder_frequency": se.reminder_frequency,
            "participants": [{"name": p.name, "share_minor": p.share_minor,
                              "is_user": p.is_user, "settled": p.settled}
                             for p in se.participants]}


@router.get("/shared-expenses")
def list_shared(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.execute(select(SharedExpense).where(
        SharedExpense.user_id == user.id,
        SharedExpense.deleted_at.is_(None)).order_by(
            SharedExpense.created_at.desc())).scalars().all()
    out = [_shared_out(se) for se in rows]
    people = planning.people_ledger(db, user.id)
    # net per person: someone who owes you 500 and is owed 200 shows as +300
    owed_to_you = [{"name": p["name"], "share_minor": p["net_minor"],
                    "expense": f"{p['open_count']} open", "reminder": p["reminder"]}
                   for p in people if p["net_minor"] > 0]
    you_owe = [{"name": p["name"], "share_minor": -p["net_minor"],
                "expense": f"{p['open_count']} open", "reminder": p["reminder"]}
               for p in people if p["net_minor"] < 0]
    return {"expenses": out,
            "outstanding_minor": sum(i["share_minor"] for i in owed_to_you),
            "owed_to_you": owed_to_you, "you_owe": you_owe,
            "you_owe_minor": sum(i["share_minor"] for i in you_owe),
            # backwards-compatible alias
            "outstanding": owed_to_you}


@router.delete("/shared-expenses/{se_id}")
def delete_shared(se_id: UUID, user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    se = planning.delete_shared_expense(db, user.id, se_id)
    if not se:
        raise HTTPException(404, "Shared expense not found")
    db.commit()
    return {"ok": True}


# ---- people ledger (one row per person, net balance + history) ----

@router.get("/people")
def list_people(user: User = Depends(current_user), db: Session = Depends(get_db)):
    people = planning.people_ledger(db, user.id)
    return {"people": people,
            "owed_to_you_minor": sum(p["net_minor"] for p in people if p["net_minor"] > 0),
            "you_owe_minor": sum(-p["net_minor"] for p in people if p["net_minor"] < 0)}


@router.post("/people/entry")
def add_person_entry(body: PersonEntryIn, user: User = Depends(current_user),
                     db: Session = Depends(get_db)):
    name = " ".join(body.name.split())
    acct_id = body.account_id
    if body.money_moved and not acct_id:
        acct = catalog.default_account(db, user.id)
        acct_id = acct.id if acct else None
    title = body.note or (f"{name} owes you" if body.direction != "i_owe"
                          else f"You owe {name}")
    se = planning.create_shared_expense(
        db, user.id, title=title, total=body.amount,
        participants=[{"name": name, "share": body.amount}],
        include_self=False, account_id=acct_id, category_name="Family",
        create_transaction=body.money_moved, occurred_on=body.occurred_on,
        direction=body.direction, reminder_frequency=body.reminder_frequency)
    db.commit()
    return _shared_out(se)


@router.post("/people/settle")
def settle_person(body: SettleIn, user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    res = planning.settle_participant(db, user.id, name=body.name,
                                      amount=body.amount, direction=body.direction)
    if not res:
        raise HTTPException(404, "Nothing open for that person")
    db.commit()
    return {"settled": res}


@router.post("/shared-expenses")
def create_shared(body: SharedExpenseIn, user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    acct_id = body.account_id
    if body.create_transaction and not acct_id:
        acct = catalog.default_account(db, user.id)
        acct_id = acct.id if acct else None
    se = planning.create_shared_expense(
        db, user.id, title=body.title, total=body.total,
        currency=body.currency, occurred_on=body.occurred_on,
        participants=[p.model_dump() for p in body.participants],
        include_self=body.include_self, account_id=acct_id,
        category_name=body.category_name,
        create_transaction=body.create_transaction,
        direction=body.direction,
        reminder_frequency=body.reminder_frequency)
    db.commit()
    return _shared_out(se)


@router.post("/shared-expenses/settle")
def settle_shared(body: SettleIn, user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    res = planning.settle_participant(db, user.id, name=body.name,
                                      amount=body.amount, direction=body.direction)
    db.commit()
    return {"settled": res}
