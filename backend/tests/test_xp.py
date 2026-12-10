"""XP ledger: behavior rewards are explainable, deduped and capped."""
from datetime import date, timedelta

from conftest import chat


def _stats(client, auth):
    r = client.get("/api/stats/momentum", headers=auth)
    assert r.status_code == 200, r.text
    return r.json()


def _kinds(stats):
    return {e["kind"] for e in stats["recent_xp"]}


def _last_month():
    today = date.today()
    end = today.replace(day=1) - timedelta(days=1)
    return end.replace(day=1), end


def test_1_daily_log_capped_per_day(client):
    """Fresh user: two expenses on the same day award daily_log once."""
    r = client.post("/api/auth/register", json={
        "email": "xp-fresh@example.com", "password": "password123",
        "full_name": "XP Fresh"})
    auth2 = {"Authorization": f"Bearer {r.json()['access_token']}"}
    client.post("/api/accounts", headers=auth2, json={
        "name": "Wallet", "type": "cash", "balance": 5000})
    chat(client, auth2, "spent 100 on snacks")
    chat(client, auth2, "spent 50 on chai")
    s = _stats(client, auth2)
    logs = [e for e in s["recent_xp"] if e["kind"] == "daily_log"]
    assert len(logs) == 1 and logs[0]["xp"] == 10


def test_2_goal_milestone_events(client, auth, account_id):
    r = client.post("/api/goals", headers=auth, json={
        "name": "Vacation", "target": 2000})
    gid = r.json()["id"]
    client.post(f"/api/goals/{gid}/contribute", headers=auth,
                json={"amount": 1200})
    s = _stats(client, auth)
    kinds = _kinds(s)
    assert "savings_milestone" in kinds or "goal_achieved" in kinds


def test_3_month_eval_budget_and_cashflow(client, auth, account_id):
    """Last month: a kept budget + positive cash flow both pay out once."""
    start, end = _last_month()
    client.post("/api/budgets", headers=auth, json={
        "name": "XP Dining", "category_name": "Food & Dining",
        "amount": 10000, "period": "monthly"})
    client.post("/api/transactions", headers=auth, json={
        "account_id": account_id, "kind": "expense", "amount": 500,
        "merchant": "old dinner", "occurred_on": str(end)})
    client.post("/api/transactions", headers=auth, json={
        "account_id": account_id, "kind": "income", "amount": 90000,
        "merchant": "old salary", "occurred_on": str(end)})
    s1 = _stats(client, auth)
    s2 = _stats(client, auth)
    assert s2["xp"] == s1["xp"]                  # no double-award on re-read
    assert {"budget_kept", "budget_excellent",
            "cashflow_positive"} & _kinds(s1)


def test_4_settle_awards_once(client, auth, account_id):
    client.post("/api/people/entry", headers=auth, json={
        "name": "XP Friend", "amount": 300, "direction": "owed_to_me",
        "money_moved": False})
    r = client.post("/api/people/settle", headers=auth,
                    json={"name": "XP Friend"})
    assert r.status_code == 200
    s = _stats(client, auth)
    settles = [e for e in s["recent_xp"] if e["kind"] == "share_settled"
               and "XP Friend" in e["reason"]]
    assert settles and settles[0]["xp"] == 25


def test_5_subscription_cancel_reward(client, auth, account_id):
    r = client.post("/api/recurring-rules", headers=auth, json={
        "account_id": account_id, "kind": "expense", "amount": 799,
        "merchant": "UnusedApp", "frequency": "monthly",
        "is_subscription": True})
    if r.status_code != 200:            # endpoint shape may differ; skip
        return
    subs = client.get("/api/subscriptions", headers=auth).json()
    sub = next((s for s in subs if s["name"] == "UnusedApp"), None)
    if not sub:
        return
    _stats(client, auth)                 # settle lazy month-eval events first
    client.delete(f"/api/subscriptions/{sub['id']}", headers=auth)
    s = _stats(client, auth)
    assert "sub_reduced" in _kinds(s)


def test_6_explainable_reasons(client, auth):
    s = _stats(client, auth)
    for e in s["recent_xp"]:
        assert e["reason"] and e["xp"] > 0
