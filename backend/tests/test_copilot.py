"""Copilot: post-transaction context, budget moves, copilot intents, snapshot."""
from datetime import date, timedelta

from tests.conftest import chat


def _seed_dining_history(client, auth, account_id, weeks=6, amount=500):
    """Enough history for the copilot to claim a 'usual pace' (>=3 tx, 90d)."""
    for i in range(weeks):
        client.post("/api/transactions", headers=auth, json={
            "account_id": account_id, "kind": "expense", "amount": amount,
            "merchant": "Cafe", "category_name": "Food & Dining",
            "occurred_on": str(date.today() - timedelta(days=7 * i + 1))})


def test_unusual_expense_flagged(client, auth, account_id):
    _seed_dining_history(client, auth, account_id, amount=400)
    r = chat(client, auth, "spent 12500 on dinner at Taj")
    assert r["intent"] == "CREATE_TRANSACTION"
    ins = next((c for c in r["cards"] if c["kind"] == "insight"), None)
    assert ins is not None
    assert any("unusual" in f.lower() or "higher" in f.lower()
               for f in ins["data"]["facts"])
    # never claims fraud
    assert not any("fraud" in f.lower() for f in ins["data"]["facts"])


def test_budget_warning_and_rebalance_suggestion(client, auth, account_id):
    # Shopping donor: big, nearly unused. Dining: nearly exhausted.
    client.post("/api/budgets", headers=auth,
                json={"amount": 20000, "category_name": "Shopping"})
    client.post("/api/budgets", headers=auth,
                json={"amount": 3000, "category_name": "Food & Dining"})
    for i in range(6):
        client.post("/api/transactions", headers=auth, json={
            "account_id": account_id, "kind": "expense", "amount": 900,
            "merchant": "Diner", "category_name": "Food & Dining",
            "occurred_on": str(date.today() - timedelta(days=7 * i + 1))})
    r = chat(client, auth, "spent 2400 at a restaurant")
    ins = next((c for c in r["cards"] if c["kind"] == "insight"), None)
    assert ins is not None
    assert any("budget" in f.lower() for f in ins["data"]["facts"])
    rec = ins["data"]["recommendation"]
    assert rec and "move" in rec["prompt"].lower()
    assert "dining" in rec["prompt"].lower()   # target = the stressed budget


def test_move_budget_confirm_flow(client, auth, account_id):
    r = chat(client, auth, "move 2000 from shopping to dining budget")
    assert r["intent"] == "MOVE_BUDGET"
    card = r["cards"][0]
    assert card["needs_confirm"]
    action_id = card["action_id"]
    budgets = client.get("/api/budgets", headers=auth).json()
    shop_before = next(b for b in budgets
                       if b["category_name"] == "Shopping")["amount_minor"]
    dine_before = next(b for b in budgets
                       if b["category_name"] == "Food & Dining")["amount_minor"]
    r2 = client.post("/api/ai/actions/confirm", headers=auth,
                     json={"action_id": action_id, "approve": True})
    assert r2.status_code == 200
    budgets = client.get("/api/budgets", headers=auth).json()
    shop = next(b for b in budgets
                if b["category_name"] == "Shopping")["amount_minor"]
    dine = next(b for b in budgets
                if b["category_name"] == "Food & Dining")["amount_minor"]
    assert shop == shop_before - 200000
    assert dine == dine_before + 200000


def test_copilot_intents(client, auth):
    assert chat(client, auth,
                "how am i doing financially this month")["intent"] == \
        "QUERY_HEALTH"
    assert chat(client, auth,
                "where am i spending too much")["intent"] == "QUERY_OVER_PACE"
    assert chat(client, auth,
                "how much can i safely save this month")["intent"] == \
        "QUERY_SAFE_TO_SAVE"
    assert chat(client, auth,
                "why is my balance lower than usual")["intent"] == \
        "QUERY_BALANCE_LOW"
    assert chat(client, auth,
                "what will my balance be at the end of the month")["intent"] \
        in ("QUERY_MONTH_END", "QUERY_FORECAST")


def test_health_reply_uses_real_numbers(client, auth):
    r = chat(client, auth, "how am i doing financially this month")
    assert "This month" in r["reply"] or "spent" in r["reply"]


def test_copilot_endpoint(client, auth):
    r = client.get("/api/copilot", headers=auth)
    assert r.status_code == 200
    d = r.json()
    assert "today" in d and "month" in d and "recommendations" in d
    assert "spent_minor" in d["month"]
    for rec in d["recommendations"]:
        assert rec["action"]["prompt"]      # every rec is actionable
