"""Several entries in one chat message -> preview -> confirm -> all created."""
from tests.conftest import chat


def _count(client, auth):
    return len(client.get("/api/transactions?limit=500", headers=auth).json())


def test_multi_entry_preview_then_confirm(client, auth, account_id):
    before = _count(client, auth)
    r = chat(client, auth, "grocerry DMart - 3500 , bike service- 1000")
    assert r["intent"] == "CREATE_TRANSACTION"
    card = r["cards"][0]
    assert card["needs_confirm"] is True
    assert card["confirm_tool"] == "create_transactions_batch"
    assert len(card["confirm_args"]["items"]) == 2
    amts = sorted(float(i["amount"]) for i in card["confirm_args"]["items"])
    assert amts == [1000.0, 3500.0]
    assert "2 entries" in r["reply"] and "4,500" in r["reply"]
    # nothing created yet
    assert _count(client, auth) == before

    r2 = chat(client, auth, "yes")
    assert "2 entries" in r2["reply"]
    assert _count(client, auth) == before + 2
    assert r2["cards"][0]["can_undo"] is True

    # undo removes both
    r3 = chat(client, auth, "undo")
    assert _count(client, auth) == before


def test_multi_entry_with_newlines_and_and(client, auth, account_id):
    r = chat(client, auth, "coffee 120\nuber 340 and lunch 260")
    assert r["cards"][0]["confirm_tool"] == "create_transactions_batch"
    assert len(r["cards"][0]["confirm_args"]["items"]) == 3
    chat(client, auth, "cancel")


def test_single_entry_unchanged(client, auth, account_id):
    r = chat(client, auth, "spent 415 on snacks at Haldiram")
    assert r["cards"][0]["kind"] == "transaction"
    assert r["cards"][0]["needs_confirm"] is False
