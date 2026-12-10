import os
import sys
import tempfile

# isolated sqlite db per test session — set BEFORE importing app
_tmp = tempfile.mkdtemp(prefix="wallet-test-")
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["SECRET_KEY"] = "test-secret-key-that-is-long-enough-32bytes"
os.environ["AI_PROVIDER"] = "local"
os.environ["RATE_LIMIT_CHAT"] = "10000"   # session-scoped client shares one bucket

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest
from fastapi.testclient import TestClient


@pytest.fixture(scope="session")
def client():
    from app.main import app
    from app.db.session import init_db
    init_db()
    return TestClient(app)


@pytest.fixture(scope="session")
def auth(client):
    r = client.post("/api/auth/register", json={
        "email": "t@example.com", "password": "password123",
        "full_name": "Test User"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="session")
def user_id(client, auth):
    return client.get("/api/auth/me", headers=auth).json()["id"]


@pytest.fixture(scope="session")
def account_id(client, auth):
    r = client.post("/api/accounts", headers=auth, json={
        "name": "HDFC Savings", "type": "savings", "balance": 100000})
    assert r.status_code == 200, r.text
    client.post("/api/accounts", headers=auth, json={
        "name": "HDFC Credit Card", "type": "credit_card", "balance": 0})
    return r.json()["id"]


def chat(client, auth, message):
    r = client.post("/api/ai/chat", json={"message": message}, headers=auth)
    assert r.status_code == 200, r.text
    return r.json()
