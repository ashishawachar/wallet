"""People ledger: one row per person, net balance, FIFO settlement, delete."""


def _person(client, auth, name):
    ps = client.get("/api/people", headers=auth).json()["people"]
    return next((p for p in ps if p["name"].lower() == name.lower()), None)


def test_same_person_merges_into_one_row(client, auth):
    client.post("/api/people/entry", headers=auth,
                json={"name": "Meera", "amount": 500}).raise_for_status()
    client.post("/api/people/entry", headers=auth,
                json={"name": "meera ", "amount": 300}).raise_for_status()
    ps = [p for p in client.get("/api/people", headers=auth).json()["people"]
          if p["name"].lower() == "meera"]
    assert len(ps) == 1
    assert ps[0]["net_minor"] == 80000 and len(ps[0]["entries"]) == 2


def test_opposite_directions_net_out(client, auth):
    client.post("/api/people/entry", headers=auth,
                json={"name": "Dev", "amount": 1000}).raise_for_status()
    client.post("/api/people/entry", headers=auth,
                json={"name": "Dev", "amount": 400, "direction": "i_owe"}).raise_for_status()
    p = _person(client, auth, "Dev")
    assert p["owed_to_me_minor"] == 100000
    assert p["i_owe_minor"] == 40000
    assert p["net_minor"] == 60000
    # summary buckets use the net
    s = client.get("/api/shared-expenses", headers=auth).json()
    dev = next(x for x in s["owed_to_you"] if x["name"] == "Dev")
    assert dev["share_minor"] == 60000
    assert all(x["name"] != "Dev" for x in s["you_owe"])


def test_partial_settle_is_fifo_and_accurate(client, auth):
    client.post("/api/people/entry", headers=auth,
                json={"name": "Kiran", "amount": 200, "occurred_on": "2026-01-01"})
    client.post("/api/people/entry", headers=auth,
                json={"name": "Kiran", "amount": 500, "occurred_on": "2026-02-01"})
    r = client.post("/api/people/settle", headers=auth,
                    json={"name": "Kiran", "amount": 350}).json()["settled"]
    # oldest (200) fully closed, then 150 off the 500
    assert r[0]["partial"] is False and r[0]["amount_minor"] == 20000
    assert r[1]["partial"] is True and r[1]["paid_minor"] == 15000
    p = _person(client, auth, "Kiran")
    assert p["net_minor"] == 35000
    assert p["open_count"] == 1
    # settle the rest
    client.post("/api/people/settle", headers=auth, json={"name": "Kiran"})
    p = _person(client, auth, "Kiran")
    assert p["net_minor"] == 0 and p["open_count"] == 0
    assert len(p["entries"]) == 2  # history preserved


def test_exact_name_beats_substring(client, auth):
    client.post("/api/people/entry", headers=auth, json={"name": "Sam", "amount": 100})
    client.post("/api/people/entry", headers=auth, json={"name": "Samir", "amount": 900})
    client.post("/api/people/settle", headers=auth, json={"name": "Sam"})
    assert _person(client, auth, "Sam")["net_minor"] == 0
    assert _person(client, auth, "Samir")["net_minor"] == 90000


def test_delete_entry(client, auth):
    se = client.post("/api/people/entry", headers=auth,
                     json={"name": "Tara", "amount": 250}).json()
    assert _person(client, auth, "Tara")["net_minor"] == 25000
    assert client.delete(f"/api/shared-expenses/{se['id']}", headers=auth).status_code == 200
    assert _person(client, auth, "Tara") is None
    assert client.delete(f"/api/shared-expenses/{se['id']}", headers=auth).status_code == 404


def test_chat_repay_hits_i_owe_side(client, auth):
    from tests.conftest import chat
    client.post("/api/people/entry", headers=auth,
                json={"name": "Zoya", "amount": 700})  # she owes me
    client.post("/api/people/entry", headers=auth,
                json={"name": "Zoya", "amount": 300, "direction": "i_owe"})  # I owe her
    r = chat(client, auth, "I paid Zoya back 300")
    assert r["intent"] == "SETTLE_SHARED_EXPENSE"
    p = _person(client, auth, "Zoya")
    # my 300 debt cleared; her 700 untouched
    assert p["i_owe_minor"] == 0 and p["owed_to_me_minor"] == 70000
    r2 = chat(client, auth, "Zoya paid me 700")
    assert r2["intent"] == "SETTLE_SHARED_EXPENSE"
    assert _person(client, auth, "Zoya")["net_minor"] == 0


def test_settle_nothing_open_404(client, auth):
    assert client.post("/api/people/settle", headers=auth,
                       json={"name": "Nobody Here"}).status_code == 404
