from datetime import datetime
from sqlalchemy import String, DateTime, ForeignKey, JSON, Text, Index
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
from app.db.types import GUID, new_uuid


class AIConversation(Base):
    __tablename__ = "ai_conversations"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(200), default="")
    # rolling conversational context: last intent/entities for follow-ups
    state: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    messages = relationship("AIMessage", back_populates="conversation",
                            cascade="all, delete-orphan")


class AIMessage(Base):
    __tablename__ = "ai_messages"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    conversation_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("ai_conversations.id"),
                                                  index=True)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    role: Mapped[str] = mapped_column(String(20))  # user|assistant|system
    content: Mapped[str] = mapped_column(Text)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)  # action cards etc.
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    conversation = relationship("AIConversation", back_populates="messages")


class AIAction(Base):
    """Audit record of every AI-triggered mutation/query. Stores inverse for undo."""
    __tablename__ = "ai_actions"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    conversation_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("ai_conversations.id"),
                                                  nullable=True)
    message_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("ai_messages.id"),
                                             nullable=True)
    intent: Mapped[str] = mapped_column(String(60))
    tool: Mapped[str] = mapped_column(String(60), default="")
    arguments: Mapped[dict] = mapped_column(JSON, default=dict)
    validation: Mapped[dict] = mapped_column(JSON, default=dict)
    risk: Mapped[str] = mapped_column(String(20), default="low")
    status: Mapped[str] = mapped_column(String(20), default="executed")
    result: Mapped[dict] = mapped_column(JSON, default=dict)
    entity_type: Mapped[str] = mapped_column(String(60), nullable=True)
    entity_id: Mapped[str] = mapped_column(String(64), nullable=True)
    inverse: Mapped[dict] = mapped_column(JSON, default=dict)  # undo payload
    model_meta: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    undone_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)

    __table_args__ = (Index("ix_ai_actions_user_status", "user_id", "status"),)
