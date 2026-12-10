"""AI chat, action confirm/undo, conversations, preferences/financial rules."""
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import (User, AIConversation, AIMessage, AIAction,
                        UserPreference, FinancialRule)
from app.schemas import ChatIn, ChatOut, ConfirmIn, ActionCard
from app.security import current_user, rate_limit_dep
from app.ai import pipeline

router = APIRouter(prefix="/api/ai", tags=["ai"])


@router.post("/chat", response_model=ChatOut)
def chat(body: ChatIn, user: User = Depends(rate_limit_dep("chat")),
         db: Session = Depends(get_db)):
    res = pipeline.process_message(db, user, body.message.strip(),
                                   body.conversation_id)
    return ChatOut(
        conversation_id=res["conversation_id"], message_id=res["message_id"],
        reply=res["reply"], cards=[ActionCard(**c) for c in res["cards"]],
        intent=res["intent"],
        clarification_needed=res["clarification_needed"])


@router.post("/actions/confirm")
def confirm(body: ConfirmIn, user: User = Depends(current_user),
            db: Session = Depends(get_db)):
    res = pipeline.confirm_action(db, user, body.action_id, body.approve)
    if res is None:
        raise HTTPException(404, "Action not found")
    if not res.get("ok"):
        raise HTTPException(409, res.get("reason", "Cannot confirm"))
    return res


@router.post("/actions/{action_id}/undo")
def undo(action_id: UUID, user: User = Depends(current_user),
         db: Session = Depends(get_db)):
    res = pipeline.undo_action(db, user, action_id)
    if res is None:
        raise HTTPException(404, "Action not found")
    if not res.get("ok"):
        raise HTTPException(409, res.get("reason", "Cannot undo"))
    return res


@router.get("/conversations")
def conversations(user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    rows = db.execute(select(AIConversation).where(
        AIConversation.user_id == user.id).order_by(
            AIConversation.created_at.desc()).limit(30)).scalars().all()
    return [{"id": str(c.id), "title": c.title or "Conversation",
             "created_at": str(c.created_at)} for c in rows]


@router.get("/conversations/{cid}/messages")
def messages(cid: UUID, user: User = Depends(current_user),
             db: Session = Depends(get_db)):
    conv = db.get(AIConversation, cid)
    if not conv or conv.user_id != user.id:
        raise HTTPException(404, "Not found")
    msgs = db.execute(select(AIMessage).where(
        AIMessage.conversation_id == cid).order_by(AIMessage.created_at)
    ).scalars().all()
    return [{"id": str(m.id), "role": m.role, "content": m.content,
             "payload": m.payload, "created_at": str(m.created_at)}
            for m in msgs]


@router.get("/actions")
def actions(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """What did the AI do? — audit trail."""
    rows = db.execute(select(AIAction).where(
        AIAction.user_id == user.id).order_by(
            AIAction.created_at.desc()).limit(100)).scalars().all()
    return [{"id": str(a.id), "intent": a.intent, "tool": a.tool,
             "arguments": a.arguments, "status": a.status,
             "entity_type": a.entity_type, "entity_id": a.entity_id,
             "created_at": str(a.created_at)} for a in rows]


# ---- preferences & financial rules (AI memory) ----

@router.get("/preferences")
def get_prefs(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.execute(select(UserPreference).where(
        UserPreference.user_id == user.id)).scalars().all()
    return {r.key: r.value for r in rows}


@router.put("/preferences/{key}")
def put_pref(key: str, body: dict, user: User = Depends(current_user),
             db: Session = Depends(get_db)):
    row = db.execute(select(UserPreference).where(
        UserPreference.user_id == user.id,
        UserPreference.key == key)).scalar_one_or_none()
    if row:
        row.value = body
    else:
        db.add(UserPreference(user_id=user.id, key=key, value=body))
    db.commit()
    return {"ok": True}


@router.get("/rules")
def get_rules(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.execute(select(FinancialRule).where(
        FinancialRule.user_id == user.id)).scalars().all()
    return [{"id": str(r.id), "rule_type": r.rule_type,
             "match_text": r.match_text, "payload": r.payload} for r in rows]


@router.post("/rules")
def add_rule(body: dict, user: User = Depends(current_user),
             db: Session = Depends(get_db)):
    r = FinancialRule(user_id=user.id,
                      rule_type=body.get("rule_type", "category_map"),
                      match_text=(body.get("match_text") or "").lower(),
                      payload=body.get("payload") or {})
    db.add(r)
    db.commit()
    return {"id": str(r.id)}


@router.delete("/rules/{rid}")
def del_rule(rid: UUID, user: User = Depends(current_user),
             db: Session = Depends(get_db)):
    r = db.get(FinancialRule, rid)
    if r and r.user_id == user.id:
        db.delete(r)
        db.commit()
    return {"ok": True}
