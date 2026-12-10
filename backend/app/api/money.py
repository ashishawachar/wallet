"""Accounts, categories, transactions, recurring rules, timeline."""
from datetime import date, datetime, timedelta
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import User, Transaction, RecurringRule, Account, Category
from app.schemas import (AccountIn, AccountOut, CategoryIn, CategoryOut,
                         TransactionIn, TransactionUpdate, TransactionOut,
                         TimelineItem, RecurringRuleIn, RecurringRuleOut)
from app.security import current_user
from app.services import catalog, ledger
from app.utils.money import to_minor

router = APIRouter(prefix="/api", tags=["money"])


def _tx_out(tx: Transaction) -> TransactionOut:
    return TransactionOut(
        id=tx.id, kind=tx.kind, amount_minor=tx.amount_minor,
        currency=tx.currency, merchant=tx.merchant, note=tx.note,
        occurred_on=tx.occurred_on, source=tx.source,
        account_id=tx.account_id,
        account_name=tx.account.name if tx.account else "",
        to_account_id=tx.to_account_id, category_id=tx.category_id,
        category_name=tx.category.name if tx.category else None,
        recurring_rule_id=tx.recurring_rule_id)


# ---- accounts ---------------------------------------------------------------

@router.get("/accounts", response_model=list[AccountOut])
def list_accounts(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return catalog.list_accounts(db, user.id)


@router.post("/accounts", response_model=AccountOut)
def create_account(body: AccountIn, user: User = Depends(current_user),
                   db: Session = Depends(get_db)):
    a = catalog.create_account(db, user.id, name=body.name, type=body.type,
                               currency=body.currency, balance=body.balance,
                               institution=body.institution, color=body.color,
                               is_primary=body.is_primary)
    if body.credit_limit is not None:
        a.credit_limit_minor = to_minor(body.credit_limit)
    a.statement_day = body.statement_day
    a.due_day = body.due_day
    ledger.audit(db, user.id, "account.created", "account", a.id, name=a.name)
    db.commit()
    return a


@router.patch("/accounts/{account_id}", response_model=AccountOut)
def update_account(account_id: UUID, body: dict,
                   user: User = Depends(current_user),
                   db: Session = Depends(get_db)):
    a = catalog.get_account(db, user.id, account_id)
    if not a:
        raise HTTPException(404, "Account not found")
    for k in ("name", "type", "institution", "color", "is_primary",
              "include_in_totals", "archived", "statement_day", "due_day"):
        if k in body:
            setattr(a, k, body[k])
    if "credit_limit" in body:
        a.credit_limit_minor = (to_minor(body["credit_limit"])
                                if body["credit_limit"] is not None else None)
    if "balance" in body:
        # Keep the ledger honest: the difference becomes a 'Balance adjustment'
        # income/expense so totals, history and insights stay in sync.
        new_minor = int(round(float(body["balance"]) * 100))
        diff = new_minor - a.balance_minor
        if diff != 0:
            is_liability = a.type in ("credit_card", "loan")
            # for liabilities a higher balance = more owed = an expense
            kind = ("expense" if (diff > 0) == is_liability else "income")
            cat = catalog.get_or_create_category(db, user.id, "Balance adjustment",
                                                 "both")
            cat.is_system = True
            if not cat.icon:
                cat.icon = "scale"
            ledger.create_transaction(
                db, user.id, account_id=a.id, kind=kind, amount=abs(diff) / 100,
                currency=a.currency, merchant="Balance adjustment",
                note=body.get("note") or f"Balance set to {new_minor / 100:.2f}",
                occurred_on=date.today(), category_id=cat.id, source="manual")
            a.balance_minor = new_minor
    db.commit()
    return a


@router.delete("/accounts/{account_id}")
def delete_account(account_id: UUID, user: User = Depends(current_user),
                   db: Session = Depends(get_db)):
    a = catalog.get_account(db, user.id, account_id)
    if not a:
        raise HTTPException(404, "Account not found")
    a.deleted_at = datetime.utcnow()
    ledger.audit(db, user.id, "account.deleted", "account", a.id, name=a.name)
    db.commit()
    return {"ok": True}


# ---- categories ---------------------------------------------------------------

@router.get("/categories", response_model=list[CategoryOut])
def list_categories(user: User = Depends(current_user),
                    db: Session = Depends(get_db)):
    return catalog.list_categories(db, user.id)


@router.post("/categories", response_model=CategoryOut)
def create_category(body: CategoryIn, user: User = Depends(current_user),
                    db: Session = Depends(get_db)):
    c = catalog.get_or_create_category(db, user.id, body.name, body.kind)
    if body.icon:
        c.icon = body.icon
    if body.color:
        c.color = body.color
    db.commit()
    return c


@router.patch("/categories/{cat_id}", response_model=CategoryOut)
def update_category(cat_id: UUID, body: dict, user: User = Depends(current_user),
                    db: Session = Depends(get_db)):
    c = db.get(Category, cat_id)
    if not c or (c.user_id and c.user_id != user.id):
        raise HTTPException(404, "Category not found")
    if c.user_id is None:
        # system categories are shared: copy-on-write for this user
        c = catalog.get_or_create_category(db, user.id, c.name, c.kind)
    for k in ("name", "icon", "color"):
        if k in body and body[k] is not None:
            setattr(c, k, str(body[k])[:80])
    if body.get("kind") in ("expense", "income", "both"):
        c.kind = body["kind"]
    db.commit()
    return c


@router.delete("/categories/{cat_id}")
def delete_category(cat_id: UUID, user: User = Depends(current_user),
                    db: Session = Depends(get_db)):
    """Delete a user category; its transactions move to 'Other'."""
    c = db.get(Category, cat_id)
    if not c or c.user_id != user.id:
        raise HTTPException(404, "Only your own categories can be deleted")
    other = catalog.get_or_create_category(db, user.id, "Other", c.kind)
    if other.id == c.id:
        raise HTTPException(400, "'Other' can't be deleted")
    from sqlalchemy import update
    from app.models import Transaction, RecurringRule, Budget
    db.execute(update(Transaction).where(Transaction.category_id == c.id)
               .values(category_id=other.id))
    db.execute(update(RecurringRule).where(RecurringRule.category_id == c.id)
               .values(category_id=other.id))
    db.execute(update(Budget).where(Budget.category_id == c.id)
               .values(category_id=other.id))
    db.delete(c)
    db.commit()
    return {"ok": True, "moved_to": str(other.id)}


# ---- transactions --------------------------------------------------------------

@router.get("/transactions", response_model=list[TransactionOut])
def list_transactions(user: User = Depends(current_user),
                      db: Session = Depends(get_db),
                      start: Optional[date] = None, end: Optional[date] = None,
                      kind: Optional[str] = None,
                      category_id: Optional[UUID] = None,
                      account_id: Optional[UUID] = None,
                      merchant: Optional[str] = None,
                      search: Optional[str] = None,
                      limit: int = Query(100, le=500), offset: int = 0):
    txs = ledger.query_transactions(
        db, user.id, start=start, end=end, kind=kind, category_id=category_id,
        account_id=account_id, merchant=merchant, search=search,
        limit=limit, offset=offset)
    return [_tx_out(t) for t in txs]


@router.post("/transactions", response_model=TransactionOut)
def create_transaction(body: TransactionIn, user: User = Depends(current_user),
                       db: Session = Depends(get_db)):
    tx = ledger.create_transaction(
        db, user.id, account_id=body.account_id, kind=body.kind,
        amount=body.amount, currency=body.currency, merchant=body.merchant,
        note=body.note, occurred_on=body.occurred_on,
        category_id=body.category_id, category_name=body.category_name,
        to_account_id=body.to_account_id, goal_id=body.goal_id,
        source=body.source)
    db.commit()
    return _tx_out(tx)


@router.get("/transactions/{tx_id}", response_model=TransactionOut)
def get_transaction(tx_id: UUID, user: User = Depends(current_user),
                    db: Session = Depends(get_db)):
    tx = db.get(Transaction, tx_id)
    if not tx or tx.user_id != user.id or tx.deleted_at:
        raise HTTPException(404, "Transaction not found")
    return _tx_out(tx)


@router.patch("/transactions/{tx_id}", response_model=TransactionOut)
def update_transaction(tx_id: UUID, body: TransactionUpdate,
                       user: User = Depends(current_user),
                       db: Session = Depends(get_db)):
    changes = {k: v for k, v in body.model_dump(exclude_unset=True).items()
               if v is not None}
    tx = ledger.update_transaction(db, user.id, tx_id, **changes)
    if not tx:
        raise HTTPException(404, "Transaction not found")
    db.commit()
    return _tx_out(tx)


@router.delete("/transactions/{tx_id}")
def delete_transaction(tx_id: UUID, user: User = Depends(current_user),
                       db: Session = Depends(get_db)):
    if not ledger.delete_transaction(db, user.id, tx_id):
        raise HTTPException(404, "Transaction not found")
    db.commit()
    return {"ok": True}


@router.get("/timeline", response_model=list[TimelineItem])
def timeline(user: User = Depends(current_user), db: Session = Depends(get_db),
             days_back: int = 45, days_forward: int = 45):
    """Merged actual + scheduled feed."""
    today = date.today()
    ledger.materialize_due(db, user.id, today)
    db.commit()
    txs = ledger.query_transactions(db, user.id,
                                    start=today - timedelta(days=days_back),
                                    end=today, limit=500)
    items = [TimelineItem(
        id=str(t.id), status="actual", kind=t.kind,
        amount_minor=t.amount_minor, currency=t.currency,
        merchant=t.merchant, note=t.note, occurred_on=t.occurred_on,
        account_name=t.account.name if t.account else "",
        category_name=t.category.name if t.category else None,
        category_icon=t.category.icon if t.category else None,
        category_color=t.category.color if t.category else None,
        recurring_rule_id=str(t.recurring_rule_id) if t.recurring_rule_id else None,
        occurrence_date=t.occurrence_date) for t in txs]
    sched = ledger.scheduled_items(db, user.id, today + timedelta(days=1),
                                   today + timedelta(days=days_forward))
    items += [TimelineItem(**s) for s in sched]
    items.sort(key=lambda x: (x.occurred_on, x.id), reverse=True)
    return items


# ---- recurring rules ------------------------------------------------------------

@router.get("/recurring-rules", response_model=list[RecurringRuleOut])
def list_rules(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rules = db.execute(select(RecurringRule).where(
        RecurringRule.user_id == user.id,
        RecurringRule.deleted_at.is_(None)).order_by(RecurringRule.created_at)
    ).scalars().all()
    out = []
    for r in rules:
        o = RecurringRuleOut.model_validate(r)
        o.next_occurrence = ledger.next_occurrence(r)
        out.append(o)
    return out


@router.post("/recurring-rules", response_model=RecurringRuleOut)
def create_rule(body: RecurringRuleIn, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    r = ledger.create_rule(db, user.id, **body.model_dump())
    db.commit()
    o = RecurringRuleOut.model_validate(r)
    o.next_occurrence = ledger.next_occurrence(r)
    return o


@router.patch("/recurring-rules/{rule_id}", response_model=RecurringRuleOut)
def update_rule(rule_id: UUID, body: dict, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    r = db.get(RecurringRule, rule_id)
    if not r or r.user_id != user.id or r.deleted_at:
        raise HTTPException(404, "Rule not found")
    for k in ("amount_minor", "merchant", "note", "frequency", "interval",
              "day_of_month", "day_of_week", "active", "is_subscription", "kind"):
        if k in body:
            setattr(r, k, body[k])
    for k in ("start_date", "end_date"):
        if k in body:
            setattr(r, k, date.fromisoformat(body[k]) if body[k] else None)
    for k in ("account_id", "category_id"):
        if k in body:
            setattr(r, k, UUID(str(body[k])) if body[k] else None)
    if "amount" in body:
        r.amount_minor = int(round(float(body["amount"]) * 100))
    db.commit()
    o = RecurringRuleOut.model_validate(r)
    o.next_occurrence = ledger.next_occurrence(r)
    return o


@router.delete("/recurring-rules/{rule_id}")
def delete_rule(rule_id: UUID, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    r = db.get(RecurringRule, rule_id)
    if not r or r.user_id != user.id or r.deleted_at:
        raise HTTPException(404, "Rule not found")
    r.deleted_at = datetime.utcnow()
    r.active = False
    db.commit()
    return {"ok": True}


@router.post("/recurring-rules/materialize")
def materialize(user: User = Depends(current_user), db: Session = Depends(get_db)):
    n = ledger.materialize_due(db, user.id)
    db.commit()
    return {"created": n}
