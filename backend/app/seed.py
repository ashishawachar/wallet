"""Realistic Indian demo dataset. Idempotent: skips if demo user exists."""
import random
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import init_db
from app.models import User
from app.security import hash_password
from app.services import catalog, ledger, planning

DEMO_EMAIL = "demo@aiwallet.app"


def seed(db: Session, email=DEMO_EMAIL, password="demo1234", name="Aarav"):
    if db.execute(select(User).where(User.email == email)).scalar_one_or_none():
        return None
    user = User(email=email, hashed_password=hash_password(password),
                full_name=name, base_currency="INR", onboarding_done=True)
    db.add(user)
    db.flush()
    catalog.seed_default_categories(db, user.id)

    hdfc = catalog.create_account(db, user.id, "HDFC Savings", "savings",
                                  "INR", 182400, "HDFC Bank", "#1d4ed8",
                                  is_primary=True)
    sbi = catalog.create_account(db, user.id, "SBI Savings", "savings",
                                 "INR", 92300, "SBI", "#0f766e")
    cc = catalog.create_account(db, user.id, "HDFC Credit Card",
                                "credit_card", "INR", 42350, "HDFC Bank",
                                "#7c3aed")
    cc.credit_limit_minor = 15000000       # ₹1.5L limit
    cc.statement_day = 5
    cc.due_day = 20
    cash = catalog.create_account(db, user.id, "Cash", "cash", "INR", 8500,
                                  "", "#b45309")
    db.flush()

    today = date.today()
    rnd = random.Random(42)

    # --- recurring rules (rent, subscriptions, gym, salary) ---
    rules = []
    rules.append(ledger.create_rule(
        db, user.id, kind="expense", amount=25000, merchant="Rent",
        category_name="Housing", frequency="monthly", day_of_month=5,
        account_id=hdfc.id, start_date=today - timedelta(days=200)))
    rules.append(ledger.create_rule(
        db, user.id, kind="expense", amount=649, merchant="Netflix",
        category_name="Subscriptions", frequency="monthly",
        day_of_month=10, account_id=cc.id, is_subscription=True,
        start_date=today - timedelta(days=300)))
    rules.append(ledger.create_rule(
        db, user.id, kind="expense", amount=119, merchant="Spotify",
        category_name="Subscriptions", frequency="monthly",
        day_of_month=14, account_id=cc.id, is_subscription=True,
        start_date=today - timedelta(days=300)))
    rules.append(ledger.create_rule(
        db, user.id, kind="expense", amount=1240, merchant="AWS",
        category_name="Subscriptions", frequency="monthly",
        day_of_month=3, account_id=cc.id, is_subscription=True,
        start_date=today - timedelta(days=180)))
    rules.append(ledger.create_rule(
        db, user.id, kind="expense", amount=2500, merchant="Cult.fit Gym",
        category_name="Fitness", frequency="monthly", day_of_month=10,
        account_id=hdfc.id, is_subscription=True,
        start_date=today - timedelta(days=150)))
    rules.append(ledger.create_rule(
        db, user.id, kind="income", amount=185000, merchant="Salary",
        category_name="Income", frequency="monthly", day_of_month=1,
        account_id=hdfc.id, start_date=today - timedelta(days=300)))
    rules.append(ledger.create_rule(
        db, user.id, kind="expense", amount=3200, merchant="JioFiber Broadband",
        category_name="Utilities", frequency="monthly", day_of_month=18,
        account_id=hdfc.id, start_date=today - timedelta(days=200)))

    # materialize past occurrences as actual transactions
    ledger.materialize_due(db, user.id, today)

    # --- organic transactions over ~90 days ---
    samples = [
        ("Swiggy", "Food & Dining", 180, 650, "expense"),
        ("Zomato", "Food & Dining", 220, 900, "expense"),
        ("Starbucks", "Food & Dining", 350, 800, "expense"),
        ("Blinkit", "Groceries", 400, 1500, "expense"),
        ("DMart", "Groceries", 800, 2400, "expense"),
        ("Uber", "Transportation", 120, 450, "expense"),
        ("Petrol Pump", "Transportation", 500, 2000, "expense"),
        ("Amazon", "Shopping", 500, 4500, "expense"),
        ("Myntra", "Shopping", 700, 3000, "expense"),
        ("PVR Cinemas", "Entertainment", 300, 900, "expense"),
        ("Apollo Pharmacy", "Healthcare", 150, 1200, "expense"),
        ("Book Store", "Education", 300, 900, "expense"),
        ("BESCOM Electricity", "Utilities", 800, 1800, "expense"),
        ("Udemy", "Education", 500, 1500, "expense"),
    ]
    for d in range(90):
        day = today - timedelta(days=d)
        for _ in range(rnd.choices([0, 1, 2, 3], weights=[35, 40, 18, 7])[0]):
            merch, cat, lo, hi, kind = rnd.choice(samples)
            amt = rnd.randint(lo // 10, hi // 10) * 10
            acct = rnd.choices([hdfc, sbi, cc, cash],
                               weights=[45, 15, 30, 10])[0]
            ledger.create_transaction(
                db, user.id, account_id=acct.id, kind=kind, amount=amt,
                merchant=merch, category_name=cat, occurred_on=day,
                source="import")
    # a travel splurge + a big purchase last month
    ledger.create_transaction(db, user.id, account_id=cc.id, kind="expense",
                              amount=18400, merchant="IndiGo Airlines",
                              category_name="Travel",
                              occurred_on=today - timedelta(days=32),
                              source="import")
    ledger.create_transaction(db, user.id, account_id=cc.id, kind="expense",
                              amount=5200, merchant="Amazon",
                              category_name="Shopping",
                              occurred_on=today - timedelta(days=40),
                              source="import")

    # budget + goal
    planning.create_budget(db, user.id, amount=12000,
                           category_name="Food & Dining", period="monthly")
    planning.create_budget(db, user.id, amount=90000, name="Total spending",
                           period="monthly")
    planning.create_goal(db, user.id, name="Europe Trip", target=500000,
                         current=185000,
                         deadline=date(today.year + (1 if today.month > 6 else 0)
                                       if today.month >= 6 else today.year,
                                       6, 30))
    db.commit()
    return user


if __name__ == "__main__":
    from app.db.session import SessionLocal
    init_db()
    with SessionLocal() as db:
        u = seed(db)
        print("Seeded demo user:", u.email if u else "already exists")
