"""Chat pipeline: message -> intent -> validated tool -> service -> audit -> reply."""
import re
from datetime import date, datetime
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (AIConversation, AIMessage, AIAction, User, Account,
                        Category)
from app.models.enums import ActionStatus, RiskLevel
from app.ai.provider import get_provider
from app.ai import tools as toolreg
from app.ai import replies
from app.utils.money import fmt


def _ctx(db: Session, user: User) -> dict:
    accts = [{"id": str(a.id), "name": a.name, "type": a.type}
             for a in catalog_accounts(db, user.id)]
    return {
        "today": date.today(),
        "currency": user.base_currency,
        "accounts": accts,
        "category_for_merchant": lambda m: (
            (c.name if (c := __import__("app.services.catalog", fromlist=["x"])
                        .category_for_merchant(db, user.id, m)) else None)),
    }


def catalog_accounts(db, user_id):
    from app.services import catalog
    return catalog.list_accounts(db, user_id)


def get_or_create_conversation(db, user, conversation_id=None):
    if conversation_id:
        c = db.get(AIConversation, conversation_id)
        if c and c.user_id == user.id:
            return c
    c = AIConversation(user_id=user.id, title="")
    db.add(c)
    db.flush()
    return c


def _add_message(db, conv, user, role, content, payload=None):
    m = AIMessage(conversation_id=conv.id, user_id=user.id, role=role,
                  content=content, payload=_jsonable(payload or {}))
    db.add(m)
    db.flush()
    if not conv.title and role == "user":
        conv.title = content[:60]
    return m


def _pending_action(db, user) -> "AIAction | None":
    return db.execute(select(AIAction).where(
        AIAction.user_id == user.id,
        AIAction.status == ActionStatus.pending_confirm.value)
        .order_by(AIAction.created_at.desc())).scalars().first()


def _jsonable(v):
    if isinstance(v, (date, datetime)):
        return v.isoformat()
    if isinstance(v, dict):
        return {k: _jsonable(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [_jsonable(x) for x in v]
    try:
        import uuid
        if isinstance(v, uuid.UUID):
            return str(v)
    except Exception:
        pass
    return v


def _record_action(db, user, conv, msg, intent, tool, args, status, result=None,
                   inverse=None, risk="low", entity_type=None, entity_id=None,
                   validation=None, model_meta=None):
    a = AIAction(user_id=user.id, conversation_id=conv.id, message_id=msg.id,
                 intent=intent, tool=tool or "", arguments=_jsonable(args or {}),
                 validation=_jsonable(validation or {}), risk=risk, status=status,
                 result=_jsonable(result or {}), inverse=_jsonable(inverse or {}),
                 entity_type=entity_type,
                 entity_id=str(entity_id) if entity_id else None,
                 model_meta=model_meta or {})
    db.add(a)
    db.flush()
    return a


def _card(action_id, kind, title, lines=None, data=None, can_undo=False,
          needs_confirm=False, tool="", args=None):
    return {"action_id": str(action_id), "kind": kind, "title": title,
            "lines": lines or [], "data": data or {}, "can_undo": can_undo,
            "needs_confirm": needs_confirm, "confirm_tool": tool,
            "confirm_args": args or {}}


_SPLIT_RE = re.compile(r"\s*(?:\n|;|,|\band\b|\bplus\b|\balso\b|\bthen\b)\s*", re.I)


def _split_entries(text: str, ctx: dict):
    """'grocery DMart - 3500, bike service- 1000' -> two transaction arg sets.
    Returns None unless >=2 segments each parse as a complete transaction."""
    from app.ai import parser as p
    if not text or len(text) > 600:
        return None
    segs = [s.strip(" -–:") for s in _SPLIT_RE.split(text) if s and s.strip(" -–:")]
    segs = [s for s in segs if p.parse_amount(s) is not None]
    if len(segs) < 2:
        return None
    provider = get_provider()
    items = []
    for s in segs:
        parsed = provider.structured_output(s, ctx)
        if parsed.get("intent") != "CREATE_TRANSACTION" or parsed.get("missing"):
            return None
        a = dict(parsed.get("args") or {})
        if not a.get("amount"):
            return None
        # In a list, the segment text IS the label the user expects to see
        # ("Grocerry DMart", "Bike service"); the parser's guess is often just
        # the category name. Strip amount/currency/filler and title-case.
        label = re.sub(r"(rs\.?|inr|₹)?\s*\d[\d,]*(\.\d+)?\s*(k|lakh|lac|rupees?)?", " ", s, flags=re.I)
        words = [w for w in re.findall(r"[A-Za-z][\w'&.]*", label)
                 if w.lower() not in ("rs", "inr", "spent", "spend", "paid", "on", "for",
                                      "at", "the", "a", "an", "of", "to", "in", "today")]
        clean = " ".join(words[:4]).strip()
        if clean and (not a.get("merchant") or
                      a["merchant"].lower() == (a.get("category_name") or "").lower()):
            a["merchant"] = clean[0].upper() + clean[1:]
        items.append(a)
    return items


def process_message(db: Session, user: User, text: str,
                    conversation_id=None) -> dict:
    conv = get_or_create_conversation(db, user, conversation_id)
    user_msg = _add_message(db, conv, user, "user", text)
    provider = get_provider()
    ctx = _ctx(db, user)
    parsed = provider.structured_output(text, ctx)
    intent = parsed["intent"]
    args = parsed.get("args") or {}
    cards = []
    reply = ""

    # ---- several entries in one message -> preview + confirm ----
    if intent in ("CREATE_TRANSACTION", "GENERAL"):
        items = _split_entries(text, ctx)
        if items:
            intent = "CREATE_TRANSACTION"
            args = {"items": items}
            reply, cards = _execute(db, user, conv, user_msg,
                                    "create_transactions_batch", args, None,
                                    {**parsed, "intent": intent})
            reply_msg = _add_message(db, conv, user, "assistant", reply,
                                     {"cards": cards, "intent": intent})
            db.commit()
            return {"conversation_id": conv.id, "message_id": reply_msg.id,
                    "reply": reply, "cards": cards, "intent": intent,
                    "suggestions": ["Yes, add them", "Cancel"],
                    "clarification_needed": False}

    # ---- conversational control intents ----
    if intent == "CONFIRM_FORCE":
        target = _pending_action(db, user) or db.execute(
            select(AIAction).where(
                AIAction.user_id == user.id,
                AIAction.status == ActionStatus.failed.value,
                AIAction.tool != "").order_by(AIAction.created_at.desc())
        ).scalars().first()
        if not target:
            reply = "I'm not sure what to add — can you repeat the request?"
        else:
            args = dict(target.arguments or {})
            args["force"] = True
            reply, cards = _execute(db, user, conv, user_msg, target.tool,
                                    args, target if target.status ==
                                    ActionStatus.pending_confirm.value else None,
                                    parsed)
    elif intent == "CONFIRM":
        pending = _pending_action(db, user)
        if not pending:
            reply = "There's nothing waiting for confirmation."
        else:
            reply, cards = _execute(db, user, conv, user_msg, pending.tool,
                                    pending.arguments, pending, parsed)
    elif intent in ("CANCEL",):
        pending = _pending_action(db, user)
        if pending:
            pending.status = ActionStatus.failed.value
            pending.validation = {"cancelled_by_user": True}
            reply = "Okay, I won't do that."
        else:
            reply = "Nothing to cancel."
    elif intent == "UNDO":
        reply, cards = _undo_last(db, user, conv, user_msg, parsed)
    elif intent == "FOLLOWUP":
        reply, cards = _followup(db, user, conv, user_msg, args, parsed)
    elif intent in ("GREETING", "THANKS", "HELP", "GENERAL"):
        reply = replies.smalltalk(intent, getattr(user, "full_name", ""))
        _record_action(db, user, conv, user_msg, intent, "", args,
                       ActionStatus.executed.value,
                       model_meta={"model": parsed.get("model")})
    else:
        # ---- map intent -> tool ----
        missing = parsed.get("missing") or []
        if missing:
            q = _clarify(missing, args, intent)
            _record_action(db, user, conv, user_msg, intent, "", args,
                           ActionStatus.failed.value,
                           validation={"missing": missing},
                           model_meta={"model": parsed.get("model")})
            reply = q
        else:
            tool_name = toolreg.INTENT_TO_TOOL.get(intent)
            if not tool_name:
                reply = replies.smalltalk("GENERAL",
                                          getattr(user, "full_name", ""))
                _record_action(db, user, conv, user_msg, intent, "", args,
                               ActionStatus.executed.value,
                               model_meta={"model": parsed.get("model")})
            else:
                reply, cards = _execute(db, user, conv, user_msg, tool_name,
                                        args, None, parsed)
                conv.state = _jsonable(
                    {"last_intent": intent, "last_tool": tool_name,
                     "last_args": args, "last_data": (cards[0]["data"]
                                                    if cards else {})})

    reply_msg = _add_message(db, conv, user, "assistant", reply,
                             {"cards": cards, "intent": intent})
    db.commit()
    return {"conversation_id": conv.id, "message_id": reply_msg.id,
            "reply": reply, "cards": cards, "intent": intent,
            "suggestions": _suggestions(intent, cards),
            "clarification_needed": bool(parsed.get("missing"))}


def _execute(db, user, conv, user_msg, tool_name, args, pending, parsed):
    fn, risk, needs_confirm = toolreg.TOOLS[tool_name]
    # validation snapshot
    validation = {"args": args, "tool": tool_name,
                  "risk": risk.value if hasattr(risk, "value") else risk}
    if needs_confirm and pending is None:
        action = _record_action(db, user, conv, user_msg,
                                parsed.get("intent", ""), tool_name, args,
                                ActionStatus.pending_confirm.value,
                                validation=validation, risk=str(risk),
                                model_meta={"model": parsed.get("model")})
        card = _card(action.id, "confirm", _confirm_title(tool_name, args),
                     _confirm_lines(tool_name, args), args,
                     needs_confirm=True, tool=tool_name, args=args)
        return _confirm_reply(tool_name, args), [card]

    try:
        result = fn(db, user, args)
    except toolreg.ToolError as e:
        if pending:
            pending.status = ActionStatus.failed.value
        _record_action(db, user, conv, user_msg,
                       parsed.get("intent", ""), tool_name, args,
                       ActionStatus.failed.value,
                       validation={**validation, "error": str(e)})
        return str(e), []
    except Exception as e:  # never leak a raw 500 into chat
        _record_action(db, user, conv, user_msg,
                       parsed.get("intent", ""), tool_name, args,
                       ActionStatus.failed.value,
                       validation={**validation, "error": repr(e)})
        return "Something went wrong while doing that. Nothing was changed.", []

    if pending:
        pending.status = ActionStatus.executed.value
        pending.result = result.get("data") or {}
        pending.entity_type = result.get("entity_type")
        pending.entity_id = result.get("entity_id")
        pending.inverse = result.get("inverse") or {}
        action = pending
    else:
        action = _record_action(
            db, user, conv, user_msg, parsed.get("intent", ""), tool_name, args,
            ActionStatus.executed.value, result=result.get("data") or {},
            inverse=result.get("inverse"), risk=str(risk),
            entity_type=result.get("entity_type"),
            entity_id=result.get("entity_id"),
            model_meta={"model": parsed.get("model")})

    data = result.get("data") or {}
    card = _card(action.id, result.get("entity_type") or "query",
                 result.get("summary", "Done"),
                 _card_lines(tool_name, data), data,
                 can_undo=bool(result.get("inverse")))
    cards = [card]
    reply = replies.compose(tool_name, data, args, result)

    # copilot: after an expense is logged, attach context + recommendations
    if tool_name == "create_transaction" and data.get("kind") == "expense":
        try:
            from app.services import copilot
            ins = copilot.after_transaction(db, user.id, data)
        except Exception:
            ins = None
        if ins:
            reply += "\n" + "\n".join(ins["facts"])
            if ins.get("recommendation"):
                reply += ("\n" + ins["recommendation"]["detail"])
            cards.append(_card(action.id, "insight",
                               "Copilot", ins["facts"], ins))
    return reply, cards


def _followup(db, user, conv, user_msg, new_args, parsed):
    """'what about last week?' / 'and what about food?' — rerun the previous
    tool with the overridden entities."""
    state = conv.state or {}
    tool_name = state.get("last_tool")
    last_args = dict(state.get("last_args") or {})
    if not tool_name or tool_name not in toolreg.TOOLS:
        return ("Sorry, I've lost the thread — what would you like to look at?",
                [])
    # merge only what the follow-up actually mentions
    for k in ("category_name", "merchant", "amount", "min_amount",
              "account_id", "from_account_id", "horizon_days"):
        if new_args.get(k) is not None:
            last_args[k] = new_args[k]
    if new_args.get("date_range"):
        last_args["start"], last_args["end"] = new_args["date_range"]
    if new_args.get("occurred_on") and "occurred_on" in last_args:
        last_args["occurred_on"] = new_args["occurred_on"]
    intent = state.get("last_intent", "")
    parsed = dict(parsed, intent=intent)
    return _execute(db, user, conv, user_msg, tool_name, last_args, None,
                    parsed)


def _undo_last(db, user, conv, user_msg, parsed):
    last = db.execute(select(AIAction).where(
        AIAction.user_id == user.id,
        AIAction.status == ActionStatus.executed.value,
        AIAction.inverse.isnot(None)).order_by(AIAction.created_at.desc())
    ).scalars().first()
    if not last or not last.inverse or not last.inverse.get("tool"):
        return "There's nothing I can undo.", []
    inv_tool, inv_args = last.inverse["tool"], last.inverse.get("args", {})
    fn = toolreg.TOOLS.get(inv_tool, (None,))[0]
    if not fn:
        return "That action can't be undone.", []
    try:
        res = fn(db, user, inv_args)
    except toolreg.ToolError as e:
        return str(e), []
    last.status = ActionStatus.undone.value
    last.undone_at = datetime.utcnow()
    action = _record_action(db, user, conv, user_msg, "UNDO", inv_tool, inv_args,
                            ActionStatus.executed.value,
                            result=res.get("data") or {})
    card = _card(action.id, "undo", f"Undone — {res.get('summary', '')}",
                 [], {}, can_undo=bool(res.get("inverse")))
    return f"Undone. {res.get('summary','')}", [card]


def undo_action(db: Session, user: User, action_id):
    a = db.get(AIAction, action_id)
    if not a or a.user_id != user.id:
        return None
    if a.status != ActionStatus.executed.value or not a.inverse.get("tool"):
        return {"ok": False, "reason": "This action can't be undone."}
    fn = toolreg.TOOLS.get(a.inverse["tool"], (None,))[0]
    if not fn:
        return {"ok": False, "reason": "No inverse available."}
    try:
        res = fn(db, user, a.inverse.get("args", {}))
    except toolreg.ToolError as e:
        return {"ok": False, "reason": str(e)}
    a.status = ActionStatus.undone.value
    a.undone_at = datetime.utcnow()
    db.commit()
    return {"ok": True, "summary": res.get("summary", "Undone")}


def confirm_action(db: Session, user: User, action_id, approve=True):
    a = db.get(AIAction, action_id)
    if not a or a.user_id != user.id:
        return None
    if a.status != ActionStatus.pending_confirm.value:
        return {"ok": False, "reason": "Nothing to confirm."}
    if not approve:
        a.status = ActionStatus.failed.value
        a.validation = {**a.validation, "cancelled_by_user": True}
        db.commit()
        return {"ok": True, "reply": "Okay, I won't do that.", "cards": []}
    conv = db.get(AIConversation, a.conversation_id)
    msg = db.get(AIMessage, a.message_id)
    reply, cards = _execute(db, user, conv, msg or msg, a.tool, a.arguments, a,
                            {"intent": a.intent, "model": "confirm"})
    _add_message(db, conv, user, "assistant", reply, {"cards": cards})
    db.commit()
    return {"ok": True, "reply": reply, "cards": cards}


# ---- phrasing ----------------------------------------------------------------

def _clarify(missing, args, intent):
    if "name" in missing and intent == "CREATE_RECEIVABLE":
        return "Who's it for? Like 'Rahul owes me ₹500' or 'I owe Priya 200'."
    if "name" in missing:
        return "Whose share should I mark as settled?"
    if "card" in missing:
        return "Which credit card? I don't see one linked — you can add it under Accounts."
    if "amount" in missing:
        return "Sure — how much? '₹850', 'around 2k', whatever works."
    if "participants" in missing:
        return "Who's in on it? Like 'me, Rahul and Priya'."
    return "Give me a bit more to go on — what happened, with whom, and how much?"


def _suggestions(intent, cards):
    """Contextual follow-up chips shown under the reply."""
    sugg = {
        "CREATE_TRANSACTION": ["And another one", "Show today's spending",
                               "Undo that"],
        "CREATE_RECEIVABLE": ["Who owes me money?", "Remind me weekly"],
        "QUERY_SPENDING": ["What about last week?", "Show this month",
                           "Biggest transactions"],
        "QUERY_DEBT": ["Mark one settled", "Add a reminder"],
        "QUERY_CARDS": ["Pay card bill", "What's my utilization?"],
        "QUERY_FORECAST": ["What bills are coming up?",
                           "Can I afford ₹10k this week?"],
        "QUERY_BALANCE": ["How much did I spend this week?",
                          "What do I owe?"],
        "AFFORDABILITY": ["Show my forecast", "What's coming up?"],
        "CREATE_BUDGET": ["How's my budget doing?", "Set another one"],
        "CREATE_GOAL": ["Show my goals", "Add ₹1000 to it"],
        "UNDO": ["Show my balance"],
        "QUERY_UPCOMING": ["Forecast next month"],
    }.get(intent, ["Log an expense", "How's this month looking?"])
    return sugg


def _item_line(it):
    amt = fmt(int(round(float(it.get("amount") or 0) * 100)))
    who = it.get("merchant") or it.get("note") or "Expense"
    cat = f" · {it['category_name']}" if it.get("category_name") else ""
    sign = "+" if it.get("kind") == "income" else "−"
    return f"{sign}{amt}  {who}{cat}"


def _confirm_reply(tool, args):
    if tool == "create_transactions_batch":
        items = args.get("items") or []
        total = sum(float(i.get("amount") or 0) for i in items)
        return (f"I found {len(items)} entries totalling "
                f"{fmt(int(round(total * 100)))}. Add all of them?")
    if tool == "create_recurring_rule":
        m = args.get("merchant") or "that"
        amt = fmt(int(float(args.get("amount") or 0) * 100))
        freq = (args.get("frequency") or "monthly").replace("ly", "")
        extra = (f" on the {args['day_of_month']}th"
                 if args.get("day_of_month") else "")
        return (f"Got it — {m}, {amt} every {freq}{extra}. "
                f"Want me to keep track of it?")
    if tool == "delete_transaction":
        return "Just checking — delete that transaction for good?"
    return "Before I do that — confirm?"


def _confirm_title(tool, args):
    if tool == "create_transactions_batch":
        return f"Add {len(args.get('items') or [])} entries?"
    if tool == "create_recurring_rule":
        freq = args.get("frequency", "monthly")
        return (f"Recurring {args.get('kind','expense')}: "
                f"{args.get('merchant') or 'payment'} "
                f"{fmt(int(float(args.get('amount') or 0) * 100))} "
                f"every {freq.replace('ly','')}"
                + (f" on the {args['day_of_month']}th"
                   if args.get("day_of_month") and args["day_of_month"] > 0 else ""))
    if tool == "delete_transaction":
        return "Delete that transaction?"
    return "Please confirm"


def _confirm_lines(tool, args):
    if tool == "create_transactions_batch":
        return [_item_line(i) for i in (args.get("items") or [])]
    lines = []
    if args.get("merchant"):
        lines.append(f"Merchant: {args['merchant']}")
    if args.get("amount") or args.get("total"):
        v = args.get("amount") or args.get("total")
        lines.append(f"Amount: {fmt(int(float(v) * 100))}")
    if args.get("start_date"):
        lines.append(f"Starts: {args['start_date']}")
    return lines


def _card_lines(tool, data):
    lines = []
    if tool == "create_transactions_batch":
        return [_item_line({"amount": i["amount_minor"] / 100, "merchant": i.get("merchant"),
                            "category_name": i.get("category_name"), "kind": i.get("kind")})
                for i in data.get("items", [])]
    if tool == "create_transaction":
        if data.get("merchant"):
            lines.append(data["merchant"])
        if data.get("category_name"):
            lines.append(data["category_name"])
        if data.get("account_name"):
            lines.append(data["account_name"])
        lines.append(data.get("occurred_on", ""))
    elif tool == "get_spending":
        for t in (data.get("transactions") or [])[:5]:
            lines.append(f"{t['occurred_on']}  {t.get('merchant') or ''}  "
                         f"{fmt(t['amount_minor'])}")
    elif tool == "get_upcoming":
        for i in (data.get("items") or [])[:6]:
            lines.append(f"{i['occurred_on']}  {i.get('merchant') or ''}  "
                         f"{fmt(i['amount_minor'])}")
    elif tool == "get_subscriptions":
        for s in (data.get("subscriptions") or [])[:6]:
            lines.append(f"{s['name']}  {fmt(s['amount_minor'])}/{s['frequency']}")
    elif tool == "create_shared_expense":
        for prt in (data.get("participants") or []):
            lines.append(f"{prt['name']} · {fmt(prt['share_minor'])}"
                         + (" · settled" if prt.get("settled") else ""))
    elif tool == "get_debts":
        for i in (data.get("debts") or [])[:6]:
            arrow = "you owe" if i.get("direction") == "i_owe" else "owes you"
            rem = f" · {i['reminder']}" if i.get("reminder") else ""
            lines.append(f"{i['name']} {arrow} {fmt(i['share_minor'])}{rem}")
    elif tool == "get_cards":
        for c in (data.get("cards") or []):
            seg = f"{c['name']} · {fmt(c['owed_minor'])} owed"
            if c.get("utilization_pct") is not None:
                seg += f" · {c['utilization_pct']}% used"
            if c.get("days_until_due") is not None:
                seg += f" · due in {c['days_until_due']}d"
            lines.append(seg)
    elif tool == "calculate_affordability":
        lines = [f"Balance now: {fmt(data.get('current_balance_minor',0))}",
                 f"Projected before: {fmt(data.get('projected_balance_before_minor',0))}",
                 f"After purchase: {fmt(data.get('projected_balance_after_minor',0))}"]
    return [l for l in lines if l]


def _general_reply(text):
    t = text.lower()
    if any(w in t for w in ("hello", "hi", "hey", "namaste")):
        return ("Hi! You can tell me things like 'spent ₹850 on dinner', "
                "'Netflix is ₹649 every month', or ask 'how much did I spend "
                "on food last month?'.")
    if "help" in t or "what can you" in t:
        return ("I can track expenses & income, recurring payments, budgets, "
                "goals, splits — and answer questions about your money. "
                "Try: 'can I afford a ₹1 lakh laptop next month?'")
    return ("I'm not sure what you mean. Try telling me about a transaction, "
            "e.g. 'spent 500 on groceries yesterday', or ask a question like "
            "'what bills are coming up?'.")
