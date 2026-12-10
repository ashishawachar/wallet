"""Credit-card intelligence: utilization, statements, due dates, payments."""
import calendar
from datetime import date
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Account
from app.services import catalog, ledger
from app.utils.money import to_minor


def _next_day_of_month(day: int, after: date) -> date:
    d = after.replace(day=1)
    while True:
        last = calendar.monthrange(d.year, d.month)[1]
        cand = date(d.year, d.month, min(day, last))
        if cand > after:
            return cand
        d = date(d.year + (d.month == 12), d.month % 12 + 1, 1)


def list_cards(db: Session, user_id):
    return db.execute(select(Account).where(
        Account.user_id == user_id, Account.type == "credit_card",
        Account.deleted_at.is_(None), Account.archived.is_(False))
    ).scalars().all()


def card_summary(db: Session, user_id) -> dict:
    today = date.today()
    cards = []
    for c in list_cards(db, user_id):
        owed = c.balance_minor  # amount owed
        limit = c.credit_limit_minor or 0
        util = round(owed / limit * 100, 1) if limit else None
        due = _next_day_of_month(c.due_day, today) if c.due_day else None
        stmt = _next_day_of_month(c.statement_day, today) if c.statement_day else None
        cards.append({
            "id": str(c.id), "name": c.name, "institution": c.institution,
            "owed_minor": owed, "limit_minor": limit,
            "utilization_pct": util,
            "minimum_due_minor": int(owed * 0.05) if owed else 0,
            "due_date": due.isoformat() if due else None,
            "days_until_due": (due - today).days if due else None,
            "statement_date": stmt.isoformat() if stmt else None,
            "status": ("over_limit" if limit and owed > limit else
                       "high" if util and util >= 70 else
                       "watch" if util and util >= 30 else "ok"),
        })
    return {
        "cards": cards,
        "total_owed_minor": sum(c["owed_minor"] for c in cards),
        "total_limit_minor": sum(c["limit_minor"] for c in cards),
        "overall_utilization": (
            round(sum(c["owed_minor"] for c in cards)
                  / sum(c["limit_minor"] for c in cards) * 100, 1)
            if sum(c["limit_minor"] for c in cards) else None),
    }


def pay_card(db: Session, user_id, *, card_id, amount, from_account_id=None,
             occurred_on=None):
    """Transfer money from a bank/cash account onto the card."""
    card = catalog.get_account(db, user_id, card_id)
    if not card or card.type != "credit_card":
        raise ValueError("Card not found")
    src = (catalog.get_account(db, user_id, from_account_id)
           if from_account_id else catalog.default_account(db, user_id))
    if not src or src.id == card.id:
        raise ValueError("Pick an account to pay from")
    owed_before = card.balance_minor
    tx = ledger.create_transaction(
        db, user_id, account_id=src.id, kind="transfer", amount=amount,
        currency=card.currency, merchant=f"{card.name} payment",
        note="Credit card payment", occurred_on=occurred_on or date.today(),
        to_account_id=card.id, category_name="Credit Card Payment",
        source="manual")
    # XP: a meaningful debt payment — >= ₹1,000 or >=10% of what was owed
    if to_minor(amount) >= max(100_000, owed_before * 0.1):
        from app.services import xp
        from app.utils.money import fmt
        xp.award(db, user_id, "debt_payment",
                 f"debt:{card.id}:{date.today().strftime('%Y-%m')}",
                 reason=f"Paid {fmt(to_minor(amount))} off {card.name}")
    return tx, card, src
