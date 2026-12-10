"""Transactions, recurring rules, duplicate detection, timeline."""
import calendar
import hashlib
from datetime import date, datetime, timedelta
from typing import Optional, List
from sqlalchemy import select, func, or_
from sqlalchemy.orm import Session

from app.models import (Transaction, Account, Category, RecurringRule, Goal,
                        AuditEvent)
from app.models.enums import TxKind, LIABILITY_ACCOUNTS
from app.utils.money import to_minor
from app.services import catalog


def _fingerprint(user_id, account_id, amount_minor, occurred_on, merchant):
    raw = f"{user_id}|{account_id}|{amount_minor}|{occurred_on}|{(merchant or '').lower()}"
    return hashlib.sha256(raw.encode()).hexdigest()[:32]


def audit(db: Session, user_id, event_type, entity_type=None, entity_id=None, **payload):
    db.add(AuditEvent(user_id=user_id, event_type=event_type,
                      entity_type=entity_type, entity_id=str(entity_id) if entity_id else None,
                      payload=payload))


def create_transaction(db: Session, user_id, *, account_id, kind="expense",
                       amount=0.0, currency="INR", merchant="", note="",
                       occurred_on=None, category_id=None, category_name=None,
                       to_account_id=None, goal_id=None, source="manual",
                       recurring_rule_id=None, occurrence_date=None,
                       commit=False) -> Transaction:
    acct = catalog.get_account(db, user_id, account_id)
    if not acct:
        raise ValueError("Account not found")
    if category_name and not category_id:
        category_id = catalog.get_or_create_category(
            db, user_id, category_name,
            "income" if kind == "income" else "expense").id
    amt_minor = to_minor(amount)
    on = occurred_on or date.today()
    tx = Transaction(
        user_id=user_id, account_id=account_id, kind=kind,
        amount_minor=amt_minor, currency=currency, merchant=merchant.strip(),
        note=note, occurred_on=on, category_id=category_id,
        to_account_id=to_account_id, goal_id=goal_id, source=source,
        recurring_rule_id=recurring_rule_id, occurrence_date=occurrence_date,
        fingerprint=_fingerprint(user_id, account_id, amt_minor, on, merchant))
    db.add(tx)
    catalog.apply_transaction_to_balance(acct, kind, amt_minor, +1)
    if kind == "transfer" and to_account_id:
        # money leaves the source account (asset down / owed up)
        src_liab = acct.type in LIABILITY_ACCOUNTS
        acct.balance_minor += amt_minor if src_liab else -amt_minor
        dest = catalog.get_account(db, user_id, to_account_id)
        if dest:
            # ...and lands at the destination (asset up / owed down,
            # e.g. paying a credit-card bill)
            dest_liab = dest.type in LIABILITY_ACCOUNTS
            if dest_liab:
                dest.balance_minor = max(0, dest.balance_minor - amt_minor)
            else:
                dest.balance_minor += amt_minor
    # XP: first logged transaction of the day rewards the tracking habit —
    # capped at one award per day, so spending more earns nothing extra
    if source != "recurring":
        from app.services import xp
        xp.award(db, user_id, "daily_log", f"dlog:{date.today()}",
                 reason="Logged your day")
    if goal_id:
        goal = db.get(Goal, goal_id)
        if goal and goal.user_id == user_id:
            goal.current_minor += amt_minor
            if goal.current_minor >= goal.target_minor:
                goal.status = "achieved"
    db.flush()
    audit(db, user_id, "transaction.created", "transaction", tx.id,
          amount_minor=amt_minor, merchant=merchant, source=source)
    if commit:
        db.commit()
    return tx


def update_transaction(db: Session, user_id, tx_id, **changes) -> Optional[Transaction]:
    tx = db.get(Transaction, tx_id)
    if not tx or tx.user_id != user_id or tx.deleted_at:
        return None
    old_amount, old_kind, old_acct = tx.amount_minor, tx.kind, tx.account_id
    if "account_id" in changes or "amount" in changes or "kind" in changes:
        # reverse old, apply new
        src = catalog.get_account(db, user_id, old_acct)
        catalog.apply_transaction_to_balance(src, old_kind, old_amount, -1)
        if old_kind == "transfer":
            src_liab = src.type in LIABILITY_ACCOUNTS
            src.balance_minor += -old_amount if src_liab else old_amount
            if tx.to_account_id:
                dest = catalog.get_account(db, user_id, tx.to_account_id)
                if dest:
                    if dest.type in LIABILITY_ACCOUNTS:
                        dest.balance_minor += old_amount
                    else:
                        dest.balance_minor -= old_amount
        new_acct_id = changes.pop("account_id", old_acct)
        new_kind = changes.pop("kind", old_kind)
        new_amt = to_minor(changes.pop("amount")) if "amount" in changes else old_amount
        tx.account_id, tx.kind, tx.amount_minor = new_acct_id, new_kind, new_amt
        catalog.apply_transaction_to_balance(
            catalog.get_account(db, user_id, new_acct_id), new_kind, new_amt, +1)
        if new_kind == "transfer":
            src2 = catalog.get_account(db, user_id, new_acct_id)
            src2_liab = src2.type in LIABILITY_ACCOUNTS
            src2.balance_minor += new_amt if src2_liab else -new_amt
            if tx.to_account_id:
                dest2 = catalog.get_account(db, user_id, tx.to_account_id)
                if dest2:
                    if dest2.type in LIABILITY_ACCOUNTS:
                        dest2.balance_minor = max(0, dest2.balance_minor - new_amt)
                    else:
                        dest2.balance_minor += new_amt
    if "category_id" in changes:
        tx.category_id = changes.pop("category_id")
    if "category_name" in changes:
        tx.category_id = catalog.get_or_create_category(
            db, user_id, changes.pop("category_name"), tx.kind).id
        if tx.merchant:
            catalog.learn_category_rule(db, user_id, tx.merchant, tx.category_id)
    for k in ("merchant", "note"):
        if k in changes and changes[k] is not None:
            setattr(tx, k, changes[k])
    if changes.get("occurred_on"):
        tx.occurred_on = changes["occurred_on"]
    db.flush()
    audit(db, user_id, "transaction.updated", "transaction", tx.id, changes={
          k: str(v) for k, v in changes.items()})
    return tx


def delete_transaction(db: Session, user_id, tx_id, soft=True) -> bool:
    tx = db.get(Transaction, tx_id)
    if not tx or tx.user_id != user_id or tx.deleted_at:
        return False
    acct = catalog.get_account(db, user_id, tx.account_id)
    if acct:
        catalog.apply_transaction_to_balance(acct, tx.kind, tx.amount_minor, -1)
        if tx.kind == "transfer" and tx.to_account_id:
            src_liab = acct.type in LIABILITY_ACCOUNTS
            acct.balance_minor += -tx.amount_minor if src_liab else tx.amount_minor
            dest = catalog.get_account(db, user_id, tx.to_account_id)
            if dest:
                if dest.type in LIABILITY_ACCOUNTS:
                    dest.balance_minor += tx.amount_minor
                else:
                    dest.balance_minor -= tx.amount_minor
    if tx.goal_id:
        goal = db.get(Goal, tx.goal_id)
        if goal:
            goal.current_minor = max(0, goal.current_minor - tx.amount_minor)
            if goal.status == "achieved" and goal.current_minor < goal.target_minor:
                goal.status = "active"
    tx.deleted_at = datetime.utcnow()
    db.flush()
    audit(db, user_id, "transaction.deleted", "transaction", tx.id)
    return True


def restore_transaction(db: Session, user_id, tx_id) -> bool:
    tx = db.get(Transaction, tx_id)
    if not tx or tx.user_id != user_id or not tx.deleted_at:
        return False
    tx.deleted_at = None
    acct = catalog.get_account(db, user_id, tx.account_id)
    if acct:
        catalog.apply_transaction_to_balance(acct, tx.kind, tx.amount_minor, +1)
        if tx.kind == "transfer" and tx.to_account_id:
            src_liab = acct.type in LIABILITY_ACCOUNTS
            acct.balance_minor += tx.amount_minor if src_liab else -tx.amount_minor
            dest = catalog.get_account(db, user_id, tx.to_account_id)
            if dest:
                if dest.type in LIABILITY_ACCOUNTS:
                    dest.balance_minor = max(0, dest.balance_minor - tx.amount_minor)
                else:
                    dest.balance_minor += tx.amount_minor
    db.flush()
    return True


def find_duplicates(db: Session, user_id, account_id, amount_minor,
                    occurred_on, merchant, window_days=2) -> List[Transaction]:
    start = occurred_on - timedelta(days=window_days)
    end = occurred_on + timedelta(days=window_days)
    q = select(Transaction).where(
        Transaction.user_id == user_id, Transaction.deleted_at.is_(None),
        Transaction.amount_minor == amount_minor,
        Transaction.occurred_on.between(start, end))
    rows = db.execute(q).scalars().all()
    m = (merchant or "").lower()
    out = []
    for tx in rows:
        if merchant and m and (m in tx.merchant.lower() or tx.merchant.lower() in m):
            out.append(tx)
        elif not merchant:
            out.append(tx)
    return out


def query_transactions(db: Session, user_id, *, start=None, end=None, kind=None,
                       category_id=None, account_id=None, merchant=None,
                       min_amount=None, max_amount=None, search=None,
                       limit=200, offset=0) -> List[Transaction]:
    q = select(Transaction).where(Transaction.user_id == user_id,
                                  Transaction.deleted_at.is_(None))
    if start:
        q = q.where(Transaction.occurred_on >= start)
    if end:
        q = q.where(Transaction.occurred_on <= end)
    if kind:
        q = q.where(Transaction.kind == kind)
    if category_id:
        q = q.where(Transaction.category_id == category_id)
    if account_id:
        q = q.where(Transaction.account_id == account_id)
    if merchant:
        q = q.where(func.lower(Transaction.merchant).contains(merchant.lower()))
    if search:
        q = q.where(or_(func.lower(Transaction.merchant).contains(search.lower()),
                        func.lower(Transaction.note).contains(search.lower())))
    if min_amount is not None:
        q = q.where(Transaction.amount_minor >= to_minor(min_amount))
    if max_amount is not None:
        q = q.where(Transaction.amount_minor <= to_minor(max_amount))
    q = q.order_by(Transaction.occurred_on.desc(), Transaction.created_at.desc())
    return db.execute(q.limit(limit).offset(offset)).scalars().all()


# ---- recurring ------------------------------------------------------------

def _clamp_day(year, month, day):
    if day == -1:
        return calendar.monthrange(year, month)[1]
    return min(day, calendar.monthrange(year, month)[1])


def _add_months(d: date, n: int) -> date:
    m = d.month - 1 + n
    y, m = d.year + m // 12, m % 12 + 1
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def occurrences(rule: RecurringRule, start: date, end: date) -> List[date]:
    """Expand a rule into dates in [start, end]."""
    out = []
    cur = max(rule.start_date, start)
    freq, step = rule.frequency, max(1, rule.interval or 1)

    if rule.end_date and cur > rule.end_date:
        return out

    if freq == "daily":
        d = cur
        while d <= end and (not rule.end_date or d <= rule.end_date):
            out.append(d); d += timedelta(days=step)
    elif freq in ("weekly", "biweekly"):
        wstep = 14 if freq == "biweekly" else 7 * step
        if rule.day_of_week is not None:
            d = cur + timedelta(days=(rule.day_of_week - cur.weekday()) % 7)
        else:
            d = cur
        while d <= end and (not rule.end_date or d <= rule.end_date):
            out.append(d); d += timedelta(days=wstep)
    else:  # monthly / quarterly / yearly
        months_step = {"monthly": step, "quarterly": 3 * step, "yearly": 12 * step}[freq]
        dom = rule.day_of_month or rule.start_date.day
        # first candidate month
        d = date(cur.year, cur.month, _clamp_day(cur.year, cur.month, dom))
        if d < cur:
            d = _add_months(date(cur.year, cur.month, 1), months_step)
            d = date(d.year, d.month, _clamp_day(d.year, d.month, dom))
        while d <= end and (not rule.end_date or d <= rule.end_date):
            out.append(d)
            nxt = _add_months(date(d.year, d.month, 1), months_step)
            d = date(nxt.year, nxt.month, _clamp_day(nxt.year, nxt.month, dom))
    return out


def create_rule(db: Session, user_id, **kw) -> RecurringRule:
    kw["amount_minor"] = to_minor(kw.pop("amount", 0))
    if not kw.get("start_date"):
        kw["start_date"] = date.today()
    if kw.get("category_name"):
        kw["category_id"] = catalog.get_or_create_category(
            db, user_id, kw.pop("category_name"), kw.get("kind", "expense")).id
    else:
        kw.pop("category_name", None)
    if not kw.get("account_id"):
        acct = catalog.default_account(db, user_id)
        kw["account_id"] = acct.id if acct else None
    rule = RecurringRule(user_id=user_id, **kw)
    db.add(rule)
    db.flush()
    audit(db, user_id, "recurring.created", "recurring_rule", rule.id,
          merchant=rule.merchant, amount_minor=rule.amount_minor)
    return rule


def materialized_occurrences(db: Session, rule: RecurringRule):
    rows = db.execute(select(Transaction.occurrence_date).where(
        Transaction.recurring_rule_id == rule.id,
        Transaction.deleted_at.is_(None))).scalars().all()
    return set(rows)


def scheduled_items(db: Session, user_id, start: date, end: date):
    """Occurrences within window minus already-materialized ones."""
    rules = db.execute(select(RecurringRule).where(
        RecurringRule.user_id == user_id, RecurringRule.active.is_(True),
        RecurringRule.deleted_at.is_(None))).scalars().all()
    items = []
    for r in rules:
        done = materialized_occurrences(db, r)
        for d in occurrences(r, start, end):
            if d in done:
                continue
            cat = db.get(Category, r.category_id) if r.category_id else None
            items.append({
                "id": f"sched-{r.id}-{d.isoformat()}", "status": "scheduled",
                "kind": r.kind, "amount_minor": r.amount_minor,
                "currency": r.currency, "merchant": r.merchant, "note": r.note,
                "occurred_on": d, "recurring_rule_id": str(r.id),
                "occurrence_date": d,
                "account_name": (db.get(Account, r.account_id).name
                                 if r.account_id else ""),
                "category_name": cat.name if cat else None,
                "category_icon": cat.icon if cat else None,
                "category_color": cat.color if cat else None,
            })
    items.sort(key=lambda x: x["occurred_on"], reverse=True)
    return items


def materialize_due(db: Session, user_id, upto: Optional[date] = None) -> int:
    """Convert due scheduled occurrences into actual transactions."""
    upto = upto or date.today()
    rules = db.execute(select(RecurringRule).where(
        RecurringRule.user_id == user_id, RecurringRule.active.is_(True),
        RecurringRule.deleted_at.is_(None))).scalars().all()
    n = 0
    for r in rules:
        done = materialized_occurrences(db, r)
        for d in occurrences(r, r.start_date, upto):
            if d in done or not r.account_id:
                continue
            create_transaction(
                db, user_id, account_id=r.account_id, kind=r.kind,
                amount=r.amount_minor / 100.0, currency=r.currency,
                merchant=r.merchant, note=r.note or f"Recurring: {r.merchant}",
                occurred_on=d, category_id=r.category_id, source="recurring",
                recurring_rule_id=r.id, occurrence_date=d)
            if r.kind == "expense":
                from app.services import xp
                xp.award(db, user_id, "bill_ontime", f"bill:{r.id}:{d}",
                         reason=f"{r.merchant or 'Bill'} paid on schedule")
            n += 1
    db.flush()
    return n


def next_occurrence(rule: RecurringRule, after: Optional[date] = None):
    after = after or date.today()
    occ = occurrences(rule, after, after + timedelta(days=400))
    return occ[0] if occ else None
