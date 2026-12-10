"""Dashboards, forecasts, insights, notifications, export/import, receipts."""
import csv
import io
import json
import os
from datetime import date, datetime
from typing import Optional
from uuid import UUID

from fastapi import (APIRouter, Depends, HTTPException, UploadFile, File,
                     Response, Query)
from sqlalchemy import select, delete
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db.session import get_db
from app.models import (User, Transaction, Category, Notification, Attachment,
                        Receipt, FinancialInsight, ForecastSnapshot)
from app.security import current_user
from app.services import catalog, ledger, analytics, planning, forecasting
from app.utils.money import to_minor, convert_minor

router = APIRouter(prefix="/api", tags=["analytics"])
settings = get_settings()


# ---- credit cards & momentum ----

@router.get("/copilot")
def copilot_snapshot(user: User = Depends(current_user),
                     db: Session = Depends(get_db)):
    """Financial Copilot card: today's flags, this month, recommendations."""
    from app.services import copilot
    return copilot.copilot_snapshot(db, user.id)


@router.get("/credit-cards")
def credit_cards(user: User = Depends(current_user), db: Session = Depends(get_db)):
    from app.services import cards as cards_svc
    return cards_svc.card_summary(db, user.id)


@router.post("/credit-cards/pay")
def pay_card(body: dict, user: User = Depends(current_user),
             db: Session = Depends(get_db)):
    from app.services import cards as cards_svc
    try:
        tx, card, src = cards_svc.pay_card(
            db, user.id, card_id=body["card_id"], amount=body["amount"],
            from_account_id=body.get("from_account_id"))
    except (KeyError, ValueError) as e:
        raise HTTPException(422, str(e))
    db.commit()
    return {"transaction_id": str(tx.id), "card": card.name,
            "card_balance_minor": card.balance_minor, "from": src.name}


@router.get("/stats/momentum")
def momentum(user: User = Depends(current_user), db: Session = Depends(get_db)):
    from app.services import momentum as mo
    return mo.stats(db, user.id)


@router.post("/stats/freeze")
def buy_streak_freeze(user: User = Depends(current_user),
                      db: Session = Depends(get_db)):
    """Spend XP on a streak freeze — each one patches one missed day."""
    from app.services import momentum as mo
    s = mo.stats(db, user.id)
    if s["spendable_xp"] < mo.FREEZE_COST:
        raise HTTPException(422,
            f"A streak freeze costs {mo.FREEZE_COST} XP — "
            f"you have {s['spendable_xp']} spendable.")
    user.xp_spent = (user.xp_spent or 0) + mo.FREEZE_COST
    user.streak_freezes = (user.streak_freezes or 0) + 1
    db.commit()
    return {"streak_freezes": user.streak_freezes,
            "spendable_xp": s["spendable_xp"] - mo.FREEZE_COST}


@router.get("/challenges")
def challenges_ep(user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    from app.services import challenges as ch
    out = ch.list_challenges(db, user.id)
    db.commit()
    return {"challenges": out}


# ---- dashboards ----

@router.get("/dashboard/monthly")
def monthly(year: Optional[int] = None, month: Optional[int] = None,
            user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = analytics.monthly_summary(db, user.id, year, month)
    db.commit()
    cash, debt, net = catalog.totals(db, user.id)
    s["cash_minor"], s["debt_minor"], s["net_worth_minor"] = cash, debt, net
    return s


@router.get("/dashboard/weekly")
def weekly(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return analytics.weekly_summary(db, user.id)


@router.get("/net-worth")
def net_worth(user: User = Depends(current_user), db: Session = Depends(get_db)):
    cash, debt, net = catalog.totals(db, user.id)
    accts = catalog.list_accounts(db, user.id)
    return {
        "cash_minor": cash, "debt_minor": debt, "net_worth_minor": net,
        "assets": [{"name": a.name, "balance_minor": a.balance_minor}
                   for a in accts if a.type not in ("credit_card", "loan")],
        "liabilities": [{"name": a.name, "balance_minor": a.balance_minor}
                        for a in accts if a.type in ("credit_card", "loan")],
    }


# ---- forecast ----

@router.get("/forecast")
def forecast_ep(days: int = 30, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    days = min(max(days, 7), 365)
    fc = forecasting.forecast(db, user.id, days)
    db.add(ForecastSnapshot(user_id=user.id, horizon_days=days, payload={
        "expected_spend_minor": fc["expected_spend_minor"],
        "range_minor": fc["range_minor"],
        "expected_income_minor": fc["expected_income_minor"]}))
    db.commit()
    return fc


@router.get("/cash-flow")
def cash_flow_ep(days: int = 45, user: User = Depends(current_user),
                 db: Session = Depends(get_db)):
    return forecasting.cash_flow(db, user.id, min(days, 180))


@router.post("/affordability")
def afford_ep(body: dict, user: User = Depends(current_user),
              db: Session = Depends(get_db)):
    if not body.get("amount"):
        raise HTTPException(422, "amount required")
    td = None
    if body.get("target_date"):
        td = date.fromisoformat(str(body["target_date"]))
    return forecasting.affordability(db, user.id, to_minor(body["amount"]), td)


# ---- insights & notifications ----

@router.get("/insights")
def insights(user: User = Depends(current_user), db: Session = Depends(get_db)):
    ins = analytics.generate_insights(db, user.id, save=True)
    db.commit()
    return {"insights": ins}


@router.get("/notifications")
def notifications(user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    analytics.generate_notifications(db, user.id)
    db.commit()
    rows = db.execute(select(Notification).where(
        Notification.user_id == user.id).order_by(
            Notification.created_at.desc()).limit(50)).scalars().all()
    return [{"id": str(n.id), "kind": n.kind, "title": n.title, "body": n.body,
             "read": n.read, "created_at": str(n.created_at)} for n in rows]


@router.post("/notifications/{nid}/read")
def read_notification(nid: UUID, user: User = Depends(current_user),
                      db: Session = Depends(get_db)):
    n = db.get(Notification, nid)
    if n and n.user_id == user.id:
        n.read = True
        db.commit()
    return {"ok": True}


@router.delete("/notifications/{nid}")
def delete_notification(nid: UUID, user: User = Depends(current_user),
                        db: Session = Depends(get_db)):
    n = db.get(Notification, nid)
    if n and n.user_id == user.id:
        db.delete(n)
        db.commit()
    return {"ok": True}


@router.delete("/notifications")
def clear_read_notifications(user: User = Depends(current_user),
                             db: Session = Depends(get_db)):
    db.execute(delete(Notification).where(
        Notification.user_id == user.id, Notification.read == True))  # noqa: E712
    db.commit()
    return {"ok": True}


# ---- export / import ----

@router.get("/export")
def export(format: str = "csv", user: User = Depends(current_user),
           db: Session = Depends(get_db)):
    txs = ledger.query_transactions(db, user.id, limit=100000)
    rows = [{"id": str(t.id), "date": str(t.occurred_on), "kind": t.kind,
             "merchant": t.merchant, "category": t.category.name if t.category else "",
             "account": t.account.name if t.account else "",
             "amount": t.amount_minor / 100.0, "currency": t.currency,
             "note": t.note} for t in txs]
    if format == "json":
        return {"transactions": rows, "exported_at": str(datetime.utcnow())}
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()) if rows else
                       ["id", "date", "kind", "merchant", "category",
                        "account", "amount", "currency", "note"])
    w.writeheader()
    w.writerows(rows)
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition":
                             "attachment; filename=wallet-export.csv"})


@router.post("/import")
async def import_csv(file: UploadFile = File(...),
                     mapping: str = Query(default="{}"),
                     user: User = Depends(current_user),
                     db: Session = Depends(get_db)):
    """CSV import with duplicate detection. mapping maps our fields to csv cols."""
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(422, "Only CSV files are supported right now.")
    raw = await file.read()
    if len(raw) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, "File too large")
    text = raw.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    m = json.loads(mapping) if mapping else {}
    col = lambda *names: next((m.get(n) or n for n in names if
                              (m.get(n) or n) in (reader.fieldnames or [])), None)
    date_c = col("date", "Date", "occurred_on")
    amt_c = col("amount", "Amount", "debit")
    merch_c = col("merchant", "Merchant", "description", "Description")
    if not (date_c and amt_c):
        raise HTTPException(422, {
            "detail": "Couldn't detect date/amount columns.",
            "columns": reader.fieldnames})
    imported, skipped, dupes = 0, 0, []
    acct = catalog.default_account(db, user.id)
    for row in reader:
        try:
            d = date.fromisoformat(row[date_c].strip()[:10])
        except Exception:
            try:
                d = datetime.strptime(row[date_c].strip(), "%d/%m/%Y").date()
            except Exception:
                skipped += 1
                continue
        try:
            amt = abs(float(str(row[amt_c]).replace(",", "").replace("₹", "")
                            .replace("Rs", "").strip() or 0))
        except ValueError:
            skipped += 1
            continue
        if amt <= 0:
            skipped += 1
            continue
        merch = (row.get(merch_c) or "").strip() if merch_c else ""
        if ledger.find_duplicates(db, user.id, acct.id if acct else None,
                                  to_minor(amt), d, merch):
            dupes.append({"date": str(d), "amount": amt, "merchant": merch})
            continue
        if acct:
            ledger.create_transaction(db, user.id, account_id=acct.id,
                                      kind="expense", amount=amt,
                                      merchant=merch, occurred_on=d,
                                      source="import")
            imported += 1
    db.commit()
    return {"imported": imported, "skipped": skipped, "duplicates": dupes}


# ---- receipts ----

def _parse_receipt_text(text: str):
    """Extract merchant, total, and line items from receipt text."""
    import re
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    merchant = lines[0] if lines else ""
    items, total = [], None
    for l in lines[1:]:
        m = re.search(r"(.+?)\s+₹?\s*(?:rs\.?\s*)?([0-9][0-9,]*\.?\d{0,2})$", l,
                      re.IGNORECASE)
        if m:
            name, val = m.group(1).strip(), float(m.group(2).replace(",", ""))
            if re.search(r"\b(total|grand\s*total|amount\s*due|balance)\b",
                         name, re.IGNORECASE):
                total = val
            elif not re.search(r"\b(date|time|gst\s*no|phone|tel|invoice|"
                               r"order|cashier|store)\b", name, re.IGNORECASE):
                items.append({"name": name, "amount": val})
            elif re.search(r"\btotal\b", name, re.IGNORECASE):
                total = val
    if total is None and items:
        total = sum(i["amount"] for i in items)
    return {"merchant": merchant, "total": total, "items": items,
            "raw_lines": len(lines)}


@router.post("/receipts")
async def upload_receipt(file: UploadFile = File(...),
                         user: User = Depends(current_user),
                         db: Session = Depends(get_db)):
    """Accept JPG/PNG/PDF. Extracts text where possible and parses it.

    Images without an OCR engine return status=needs_review — honest, not fake.
    """
    allowed = {"image/jpeg", "image/png", "application/pdf"}
    if file.content_type not in allowed:
        raise HTTPException(422, "Supported formats: JPG, PNG, PDF")
    data = await file.read()
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, "File too large")
    os.makedirs(settings.upload_dir, exist_ok=True)
    att = Attachment(user_id=user.id, filename=file.filename,
                     content_type=file.content_type,
                     path="", size=len(data))
    db.add(att)
    db.flush()
    path = os.path.join(settings.upload_dir, f"{att.id}_{file.filename}")
    with open(path, "wb") as f:
        f.write(data)
    att.path = path

    parsed, status, engine = {}, "needs_review", None
    if file.content_type == "application/pdf":
        try:
            from pypdf import PdfReader
            reader = PdfReader(io.BytesIO(data))
            text = "\n".join((pg.extract_text() or "") for pg in reader.pages)
            if text.strip():
                parsed = _parse_receipt_text(text)
                status, engine = "parsed", "pypdf"
        except Exception:
            pass
    else:
        # try vision provider if configured
        try:
            from app.ai.provider import get_provider
            prov = get_provider()
            res = prov.vision(data, "Extract receipt JSON: merchant, date, "
                              "total, items[{name,amount}]. JSON only.")
            if res:
                parsed, status, engine = res, "parsed", prov.name
        except Exception:
            pass
    r = Receipt(user_id=user.id, attachment_id=att.id, status=status,
                parsed=parsed)
    db.add(r)
    db.commit()
    return {"id": str(r.id), "status": status, "parsed": parsed,
            "engine": engine,
            "note": None if status == "parsed" else
            "Couldn't extract text from this file — review and fill manually."}


@router.post("/receipts/{rid}/confirm")
def confirm_receipt(rid: UUID, body: dict, user: User = Depends(current_user),
                    db: Session = Depends(get_db)):
    r = db.get(Receipt, rid)
    if not r or r.user_id != user.id:
        raise HTTPException(404, "Receipt not found")
    acct = catalog.get_account(db, user.id, body.get("account_id")) or \
        catalog.default_account(db, user.id)
    if not acct:
        raise HTTPException(422, "No account available")
    tx = ledger.create_transaction(
        db, user.id, account_id=acct.id, kind="expense",
        amount=body.get("total") or (r.parsed or {}).get("total"),
        merchant=body.get("merchant") or (r.parsed or {}).get("merchant", ""),
        category_name=body.get("category_name", "Other"),
        occurred_on=(date.fromisoformat(body["date"]) if body.get("date")
                     else date.today()), source="receipt")
    r.transaction_id = tx.id
    r.status = "confirmed"
    db.commit()
    return {"transaction_id": str(tx.id)}
