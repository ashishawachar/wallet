"""Accounts & categories."""
from datetime import date
from typing import Optional
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models import Account, Category, User, FinancialRule
from app.models.enums import ASSET_ACCOUNTS, LIABILITY_ACCOUNTS
from app.utils.money import to_minor

DEFAULT_CATEGORIES = [
    ("Housing", "expense", "home", "#8b5cf6"),
    ("Food & Dining", "expense", "utensils", "#f97316"),
    ("Groceries", "expense", "cart", "#22c55e"),
    ("Transportation", "expense", "car", "#3b82f6"),
    ("Travel", "expense", "plane", "#06b6d4"),
    ("Shopping", "expense", "bag", "#ec4899"),
    ("Entertainment", "expense", "film", "#a855f7"),
    ("Subscriptions", "expense", "repeat", "#6366f1"),
    ("Healthcare", "expense", "heart", "#ef4444"),
    ("Fitness", "expense", "dumbbell", "#10b981"),
    ("Education", "expense", "book", "#f59e0b"),
    ("Utilities", "expense", "bolt", "#eab308"),
    ("Insurance", "expense", "shield", "#64748b"),
    ("Taxes", "expense", "landmark", "#78716c"),
    ("Family", "expense", "users", "#f472b6"),
    ("Personal Care", "expense", "sparkles", "#14b8a6"),
    ("Bills", "expense", "receipt", "#94a3b8"),
    ("Debt", "expense", "scale", "#b91c1c"),
    ("Investments", "expense", "trending-up", "#059669"),
    ("Other", "both", "dots", "#9ca3af"),
    ("Income", "income", "income", "#16a34a"),
    ("Transfer", "both", "swap", "#64748b"),
]


def seed_default_categories(db: Session, user_id):
    for name, kind, icon, color in DEFAULT_CATEGORIES:
        db.add(Category(user_id=user_id, name=name, kind=kind, icon=icon,
                        color=color, is_system=True))
    db.flush()


def list_categories(db: Session, user_id):
    return db.execute(select(Category).where(
        (Category.user_id == user_id) | (Category.user_id.is_(None))
    ).order_by(Category.name)).scalars().all()


def find_category(db: Session, user_id, name: str) -> Optional[Category]:
    if not name:
        return None
    rows = list_categories(db, user_id)
    low = name.strip().lower()
    for c in rows:
        if c.name.lower() == low:
            return c
    # substring match ("food" -> "Food & Dining")
    for c in rows:
        if low in c.name.lower() or c.name.lower() in low:
            return c
    return None


def get_or_create_category(db: Session, user_id, name: str,
                           kind: str = "expense") -> Category:
    c = find_category(db, user_id, name)
    if c:
        return c
    c = Category(user_id=user_id, name=name.strip().title(), kind=kind,
                 is_system=False)
    db.add(c)
    db.flush()
    return c


def learn_category_rule(db: Session, user_id, match_text: str, category_id):
    """Persist a user correction: merchant text -> category."""
    rule = FinancialRule(user_id=user_id, rule_type="category_map",
                         match_text=match_text.strip().lower(),
                         payload={"category_id": str(category_id)})
    db.add(rule)
    db.flush()
    return rule


def category_for_merchant(db: Session, user_id, merchant: str):
    rules = db.execute(select(FinancialRule).where(
        FinancialRule.user_id == user_id,
        FinancialRule.rule_type == "category_map")).scalars().all()
    m = (merchant or "").lower()
    for r in rules:
        if r.match_text and r.match_text in m:
            return db.get(Category, r.payload.get("category_id"))
    return None


# ---- accounts -------------------------------------------------------------

def create_account(db: Session, user_id, name, type="savings", currency="INR",
                   balance=0.0, institution="", color="", is_primary=False):
    minor = to_minor(balance)
    acct = Account(user_id=user_id, name=name, type=type, currency=currency,
                   balance_minor=minor, opening_balance_minor=minor,
                   institution=institution, color=color, is_primary=is_primary)
    db.add(acct)
    db.flush()
    return acct


def list_accounts(db: Session, user_id, include_archived=False):
    q = select(Account).where(Account.user_id == user_id,
                              Account.deleted_at.is_(None))
    if not include_archived:
        q = q.where(Account.archived.is_(False))
    return db.execute(q.order_by(Account.created_at)).scalars().all()


def get_account(db: Session, user_id, account_id) -> Optional[Account]:
    acct = db.get(Account, account_id)
    if acct and acct.user_id == user_id and acct.deleted_at is None:
        return acct
    return None


def find_account(db: Session, user_id, text: str) -> Optional[Account]:
    """Fuzzy match 'hdfc card', 'sbi', 'cash' to an account."""
    if not text:
        return None
    t = text.lower()
    accts = list_accounts(db, user_id)
    # exact / substring
    for a in accts:
        if a.name.lower() == t or a.name.lower() in t or t in a.name.lower():
            return a
    tokens = set(t.split())
    for a in accts:
        if tokens & set(a.name.lower().split()):
            return a
    return None


def default_account(db: Session, user_id, kind="expense") -> Optional[Account]:
    accts = list_accounts(db, user_id)
    if not accts:
        return None
    for a in accts:
        if a.is_primary:
            return a
    # prefer a savings/checking for expenses, else first
    for a in accts:
        if a.type in ("savings", "checking"):
            return a
    return accts[0]


def apply_transaction_to_balance(acct: Account, kind: str, amount_minor: int,
                                 direction: int = 1):
    """direction=+1 applies, -1 reverses. Liability balances are 'amount owed'."""
    is_liab = acct.type in LIABILITY_ACCOUNTS
    if kind == "expense":
        acct.balance_minor += amount_minor * direction * (-1 if not is_liab else 1)
    elif kind == "income":
        acct.balance_minor += amount_minor * direction * (1 if not is_liab else -1)
    # transfers handled by caller on both accounts


def totals(db: Session, user_id):
    """-> (cash_minor, debt_minor, net_worth_minor) in base currency."""
    accts = list_accounts(db, user_id)
    cash = sum(a.balance_minor for a in accts
               if a.type in ASSET_ACCOUNTS and a.include_in_totals)
    debt = sum(a.balance_minor for a in accts
               if a.type in LIABILITY_ACCOUNTS and a.include_in_totals)
    return cash, debt, cash - debt
