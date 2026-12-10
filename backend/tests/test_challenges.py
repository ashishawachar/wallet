"""Challenges/quests API + momentum XP wiring + chat trend tool."""
from datetime import date, timedelta

from tests.conftest import chat


def test_challenges_created_and_returned(client, auth, account_id):
    r = client.get("/api/challenges", headers=auth)
    assert r.status_code == 200, r.text
    chs = r.json()["challenges"]
    assert len(chs) >= 3
    slugs = {c["slug"] for c in chs}
    assert "log_daily" in slugs
    assert "weekend_detox" in slugs
    for c in chs:
        assert {"title", "metric", "target", "progress", "status",
                "xp_reward", "days_left"} <= set(c)
        assert c["status"] in ("active", "done", "failed")


def test_challenges_idempotent(client, auth, account_id):
    a = client.get("/api/challenges", headers=auth).json()["challenges"]
    b = client.get("/api/challenges", headers=auth).json()["challenges"]
    assert len(a) == len(b)


def test_log_daily_progress(client, auth, account_id):
    client.post("/api/transactions", headers=auth, json={
        "account_id": account_id, "kind": "expense", "amount": 50,
        "merchant": "Chai", "occurred_on": str(date.today())})
    chs = client.get("/api/challenges", headers=auth).json()["challenges"]
    daily = next(c for c in chs if c["slug"] == "log_daily")
    assert daily["progress"] >= 1


def test_trend_tool_returns_series(client, auth, account_id):
    for i in range(5):
        client.post("/api/transactions", headers=auth, json={
            "account_id": account_id, "kind": "expense", "amount": 100 + i,
            "merchant": "Zomato", "category_name": "Food & Dining",
            "occurred_on": str(date.today() - timedelta(days=i))})
    r = chat(client, auth, "show me my Zomato trend")
    assert r["intent"] == "QUERY_TRENDS"
    card = r["cards"][0]
    assert card["kind"] == "chart"
    series = card["data"]["series"]
    assert len(series) >= 2                      # 90d window -> weekly buckets
    assert card["data"]["bucket"] == "week"
    assert all("date" in p and "total_minor" in p for p in series)
    assert card["data"]["total_minor"] > 0


def test_trend_category(client, auth, account_id):
    r = chat(client, auth, "chart my food spending this week")
    assert r["intent"] == "QUERY_TRENDS"
    assert r["cards"][0]["kind"] == "chart"


def test_persona_preference_roundtrip(client, auth):
    r = client.put("/api/ai/preferences/persona", headers=auth,
                   json={"name": "Hitesh"})
    assert r.status_code == 200
    prefs = client.get("/api/ai/preferences", headers=auth).json()
    assert prefs["persona"]["name"] == "Hitesh"


def test_momentum_includes_challenge_xp(client, auth, account_id):
    m = client.get("/api/stats/momentum", headers=auth).json()
    assert "xp" in m and "level" in m
    badge_ids = {b["id"] for b in m["badges"]}
    assert "challenger" in badge_ids


# ---- streak freeze (XP economy) ----

def test_freeze_patches_missed_day():
    """A freeze covers one gap day — streak continues through it."""
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session
    from app.db.session import Base
    from app.models import User, Account, Transaction
    from app.services import momentum as mo

    eng = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(eng)
    db = Session(eng)
    u = User(email="fz@x.com", hashed_password="h", streak_freezes=1)
    db.add(u)
    db.flush()
    acct = Account(user_id=u.id, name="cash", type="cash", balance_minor=0)
    db.add(acct)
    db.flush()
    # activity today and the day before yesterday — yesterday is a gap
    for d in (date.today(), date.today() - timedelta(days=2)):
        db.add(Transaction(user_id=u.id, account_id=acct.id, kind="expense",
                           amount_minor=100, occurred_on=d))
    db.commit()

    assert mo.streak_days(db, u.id, 0) == 1          # gap breaks it
    streak, used, frozens = mo._streak(db, u.id, u.streak_freezes)
    assert streak == 3 and used == 1                 # freeze patches the gap
    assert frozens == {date.today() - timedelta(days=1)}


def test_freeze_insufficient_xp(client):
    r = client.post("/api/auth/register", json={
        "email": "fresh@x.com", "password": "password123",
        "full_name": "Fresh"})
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    resp = client.post("/api/stats/freeze", headers=h)
    assert resp.status_code == 422


def test_buy_freeze(client, auth, account_id):
    m0 = client.get("/api/stats/momentum", headers=auth).json()
    need = max(0, m0["freeze_cost"] - m0["spendable_xp"])
    for i in range((need + 9) // 10):               # 10 XP per transaction
        client.post("/api/transactions", headers=auth, json={
            "account_id": account_id, "kind": "expense", "amount": 10,
            "merchant": f"XP{i}", "occurred_on": str(date.today())})
    before = client.get("/api/stats/momentum", headers=auth).json()
    assert before["spendable_xp"] >= before["freeze_cost"]

    r = client.post("/api/stats/freeze", headers=auth)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["streak_freezes"] == before["streak_freezes"] + 1
    assert body["spendable_xp"] == before["spendable_xp"] - before["freeze_cost"]

    after = client.get("/api/stats/momentum", headers=auth).json()
    assert after["streak_freezes"] == body["streak_freezes"]
    assert after["xp_spent"] == after["xp"] - after["spendable_xp"]
