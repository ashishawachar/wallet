from datetime import datetime, date
from sqlalchemy import (String, Boolean, DateTime, Date, ForeignKey, JSON,
                        Text, Index, Integer)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
from app.db.types import GUID, new_uuid


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow,
                                               onupdate=datetime.utcnow)


class User(Base, TimestampMixin):
    __tablename__ = "users"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(120), default="")
    base_currency: Mapped[str] = mapped_column(String(3), default="INR")
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    onboarding_done: Mapped[bool] = mapped_column(Boolean, default=False)
    xp_spent: Mapped[int] = mapped_column(Integer, default=0)
    streak_freezes: Mapped[int] = mapped_column(Integer, default=0)
    # pinned once: XP earned under the pre-ledger formula (per-tx + streak)
    xp_legacy: Mapped[int] = mapped_column(Integer, nullable=True)
    deleted_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)

    accounts = relationship("Account", back_populates="user")


class UserPreference(Base):
    __tablename__ = "user_preferences"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    key: Mapped[str] = mapped_column(String(120))
    value: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class FinancialRule(Base):
    """Explicit user-taught rules: merchant→category, merchant→account, facts."""
    __tablename__ = "financial_rules"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    rule_type: Mapped[str] = mapped_column(String(40))  # category_map|account_map|fact
    match_text: Mapped[str] = mapped_column(String(255))  # e.g. "starbucks"
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class AuditEvent(Base):
    __tablename__ = "audit_events"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    event_type: Mapped[str] = mapped_column(String(60))
    entity_type: Mapped[str] = mapped_column(String(60), nullable=True)
    entity_id: Mapped[str] = mapped_column(String(64), nullable=True)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    kind: Mapped[str] = mapped_column(String(40))  # bill|budget|forecast|goal
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text, default="")
    dedupe_key: Mapped[str] = mapped_column(String(120), nullable=True)
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Attachment(Base):
    __tablename__ = "attachments"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    transaction_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("transactions.id"), nullable=True)
    filename: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(120))
    path: Mapped[str] = mapped_column(String(500))
    size: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Receipt(Base):
    __tablename__ = "receipts"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    attachment_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("attachments.id"))
    transaction_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("transactions.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="needs_review")  # parsed|needs_review|confirmed
    parsed: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
