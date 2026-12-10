"""API + domain service tests."""
from datetime import date, timedelta
from tests.conftest import chat


def test_health(client):
    assert client.get("/api/health").json()["ok"]


def test_auth_required(client):
    assert client.get("/api/accounts").status_code == 401


def test_update_base_currency(client, auth):
    r = client.patch("/api/auth/me", headers=auth, json={"base_currency": "usd"})
    assert r.status_code == 200 and r.json()["base_currency"] == "USD"
    assert client.get("/api/auth/me", headers=auth).json()["base_currency"] == "USD"
    r = client.patch("/api/auth/me", headers=auth, json={"base_currency": "US1"})
    assert r.status_code == 422
    r = client.patch("/api/auth/me", headers=auth, json={})
    assert r.status_code == 200 and r.json()["base_currency"] == "USD"


def test_transaction_crud_and_balance(client, auth, account_id):
    before = client.get("/api/accounts", headers=auth).json()
    bal = next(a for a in before if a["id"] == account_id)["balance_minor"]

    r = client.post("/api/transactions", headers=auth, json={
        "account_id": account_id, "kind": "expense", "amount": 450,
        "merchant": "Test Shop", "category_name": "Shopping"})
    assert r.status_code == 200, r.text
    tx = r.json()
    assert tx["amount_minor"] == 45000

    after = client.get("/api/accounts", headers=auth).json()
    bal2 = next(a for a in after if a["id"] == account_id)["balance_minor"]
    assert bal2 == bal - 45000

    # update amount
    r = client.patch(f"/api/transactions/{tx['id']}", headers=auth,
                     json={"amount": 500})
    assert r.json()["amount_minor"] == 50000

    # delete restores balance
    client.delete(f"/api/transactions/{tx['id']}", headers=auth)
    after = client.get("/api/accounts", headers=auth).json()
    assert next(a for a in after if a["id"] == account_id)["balance_minor"] == bal


def test_recurring_occurrences(client, auth, account_id):
    r = client.post("/api/recurring-rules", headers=auth, json={
        "amount": 649, "merchant": "TestFlix", "frequency": "monthly",
        "day_of_month": 10, "is_subscription": True})
    assert r.status_code == 200, r.text
    assert r.json()["next_occurrence"]


def test_budget_progress(client, auth, account_id):
    r = client.post("/api/budgets", headers=auth, json={
        "amount": 5000, "category_name": "Fitness"})
    assert r.status_code == 200
    client.post("/api/transactions", headers=auth, json={
        "account_id": account_id, "kind": "expense", "amount": 1000,
        "merchant": "gym gear", "category_name": "Fitness"})
    budgets = client.get("/api/budgets", headers=auth).json()
    fit = next(b for b in budgets if b["category_name"] == "Fitness")
    assert fit["used_minor"] >= 100000


def test_goal_contribute(client, auth, account_id):
    r = client.post("/api/goals", headers=auth, json={
        "name": "Bike", "target": 60000, "current": 10000})
    gid = r.json()["id"]
    r = client.post(f"/api/goals/{gid}/contribute", headers=auth,
                    json={"amount": 5000, "account_id": account_id})
    assert r.json()["current_minor"] == 1500000


def test_dashboard_monthly(client, auth):
    r = client.get("/api/dashboard/monthly", headers=auth)
    assert r.status_code == 200
    j = r.json()
    assert "income_minor" in j and "categories" in j and "net_worth_minor" in j


def test_dashboard_weekly(client, auth):
    r = client.get("/api/dashboard/weekly", headers=auth)
    assert r.status_code == 200
    assert "spent_minor" in r.json()


def test_timeline_has_status(client, auth):
    items = client.get("/api/timeline", headers=auth).json()
    assert all(i["status"] in ("actual", "scheduled") for i in items)


def test_export_csv(client, auth):
    r = client.get("/api/export?format=csv", headers=auth)
    assert r.status_code == 200
    assert "merchant" in r.text


def test_notifications(client, auth):
    r = client.get("/api/notifications", headers=auth)
    assert r.status_code == 200


def test_user_isolation(client, auth):
    # second user sees nothing of user 1
    r = client.post("/api/auth/register", json={
        "email": "other@example.com", "password": "password123"})
    h2 = {"Authorization": f"Bearer {r.json()['access_token']}"}
    txs = client.get("/api/transactions", headers=h2).json()
    assert txs == []


def test_ai_audit_trail(client, auth):
    chat(client, auth, "what is my balance")
    acts = client.get("/api/ai/actions", headers=auth).json()
    assert len(acts) > 0
    assert all("intent" in a for a in acts)


def test_subscriptions_listed(client, auth):
    subs = client.get("/api/subscriptions", headers=auth).json()
    assert any("hulu" in s["name"].lower() or "testflix" in s["name"].lower()
               for s in subs)
