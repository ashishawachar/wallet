from datetime import datetime, date
from sqlalchemy import (String, Boolean, DateTime, Date, ForeignKey, JSON, Text,
                        Integer, BigInteger, Index, UniqueConstraint)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
from app.db.types import GUID, new_uuid
from app.models.enums import (AccountType, TxKind, TxStatus, TxSource,
                              Frequency, BudgetPeriod, GoalStatus,
                              SubscriptionStatus)
from app.models.core import TimestampMixin


class Account(Base, TimestampMixin):
    __tablename__ = "accounts"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    type: Mapped[str] = mapped_column(String(30), default=AccountType.savings.value)
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    # for asset accounts: current balance. for liabilities (credit_card, loan):
    # positive amount outstanding.
    balance_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    opening_balance_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    institution: Mapped[str] = mapped_column(String(120), default="")
    color: Mapped[str] = mapped_column(String(20), default="")
    # credit-card specifics
    credit_limit_minor: Mapped[int] = mapped_column(BigInteger, nullable=True)
    statement_day: Mapped[int] = mapped_column(Integer, nullable=True)   # 1-28
    due_day: Mapped[int] = mapped_column(Integer, nullable=True)         # 1-28
    is_primary: Mapped[bool] = mapped_column(Boolean, default=False)
    include_in_totals: Mapped[bool] = mapped_column(Boolean, default=True)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    deleted_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)

    user = relationship("User", back_populates="accounts")


class Category(Base):
    __tablename__ = "categories"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True, nullable=True)
    name: Mapped[str] = mapped_column(String(80))
    kind: Mapped[str] = mapped_column(String(10), default="expense")  # expense|income|both
    icon: Mapped[str] = mapped_column(String(40), default="")
    color: Mapped[str] = mapped_column(String(20), default="")
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    __table_args__ = (Index("ix_categories_user_name", "user_id", "name"),)


class Transaction(Base, TimestampMixin):
    """Only ACTUAL transactions are rows here. Scheduled/predicted are derived."""
    __tablename__ = "transactions"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    account_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("accounts.id"), index=True)
    to_account_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("accounts.id"), nullable=True)
    category_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("categories.id"), nullable=True)
    goal_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("goals.id"), nullable=True)
    recurring_rule_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("recurring_rules.id"), nullable=True)
    occurrence_date: Mapped[date] = mapped_column(Date, nullable=True)

    kind: Mapped[str] = mapped_column(String(10), default=TxKind.expense.value)
    amount_minor: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    merchant: Mapped[str] = mapped_column(String(160), default="")
    note: Mapped[str] = mapped_column(Text, default="")
    occurred_on: Mapped[date] = mapped_column(Date, index=True)
    source: Mapped[str] = mapped_column(String(20), default=TxSource.manual.value)
    fingerprint: Mapped[str] = mapped_column(String(80), default="", index=True)
    deleted_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)

    account = relationship("Account", foreign_keys=[account_id])
    category = relationship("Category")

    __table_args__ = (
        Index("ix_tx_user_date", "user_id", "occurred_on"),
        Index("ix_tx_user_merchant", "user_id", "merchant"),
    )


class RecurringRule(Base, TimestampMixin):
    __tablename__ = "recurring_rules"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    account_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("accounts.id"), nullable=True)
    category_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("categories.id"), nullable=True)
    kind: Mapped[str] = mapped_column(String(10), default=TxKind.expense.value)
    amount_minor: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    merchant: Mapped[str] = mapped_column(String(160), default="")
    note: Mapped[str] = mapped_column(Text, default="")
    frequency: Mapped[str] = mapped_column(String(20), default=Frequency.monthly.value)
    interval: Mapped[int] = mapped_column(Integer, default=1)  # every N periods
    day_of_month: Mapped[int] = mapped_column(Integer, nullable=True)
    day_of_week: Mapped[int] = mapped_column(Integer, nullable=True)  # 0=Mon
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date, nullable=True)
    is_subscription: Mapped[bool] = mapped_column(Boolean, default=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    deleted_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)


class Budget(Base, TimestampMixin):
    __tablename__ = "budgets"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    category_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("categories.id"), nullable=True)
    period: Mapped[str] = mapped_column(String(20), default=BudgetPeriod.monthly.value)
    amount_minor: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    start_date: Mapped[date] = mapped_column(Date, nullable=True)
    end_date: Mapped[date] = mapped_column(Date, nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    deleted_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)

    category = relationship("Category")


class Goal(Base, TimestampMixin):
    __tablename__ = "goals"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    target_minor: Mapped[int] = mapped_column(BigInteger)
    current_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    deadline: Mapped[date] = mapped_column(Date, nullable=True)
    account_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("accounts.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="active")
    note: Mapped[str] = mapped_column(Text, default="")
    deleted_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)


class XPEvent(Base, TimestampMixin):
    """One explainable XP award. (user_id, dedupe_key) is unique so the same
    financial event can never pay out twice."""
    __tablename__ = "xp_events"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    kind: Mapped[str] = mapped_column(String(40))          # key in xp.RULES
    dedupe_key: Mapped[str] = mapped_column(String(120))
    xp: Mapped[int] = mapped_column(Integer)
    reason: Mapped[str] = mapped_column(String(200), default="")
    __table_args__ = (UniqueConstraint("user_id", "dedupe_key"),)


class Challenge(Base, TimestampMixin):
    """Weekly/seasonal challenges and goal-linked quests with XP rewards."""
    __tablename__ = "challenges"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    kind: Mapped[str] = mapped_column(String(20), default="weekly")  # weekly|seasonal|quest
    slug: Mapped[str] = mapped_column(String(60), index=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(String(300), default="")
    # no_spend_days | save_minor | log_days | goal_add_minor | under_budget
    metric: Mapped[str] = mapped_column(String(30))
    target: Mapped[int] = mapped_column(BigInteger, default=0)   # days count or minor units
    progress: Mapped[int] = mapped_column(BigInteger, default=0)
    baseline: Mapped[int] = mapped_column(BigInteger, default=0)  # e.g. goal.current at start
    category_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("categories.id"), nullable=True)
    goal_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("goals.id"), nullable=True)
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(15), default="active")  # active|done|failed
    xp_reward: Mapped[int] = mapped_column(Integer, default=50)
    badge: Mapped[str] = mapped_column(String(60), default="")
    completed_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)


class Subscription(Base, TimestampMixin):
    __tablename__ = "subscriptions"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    recurring_rule_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("recurring_rules.id"), nullable=True)
    name: Mapped[str] = mapped_column(String(160))
    amount_minor: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    frequency: Mapped[str] = mapped_column(String(20), default=Frequency.monthly.value)
    next_date: Mapped[date] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="active")
    detected: Mapped[bool] = mapped_column(Boolean, default=False)  # auto-detected vs explicit
    deleted_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)


class SharedExpense(Base, TimestampMixin):
    __tablename__ = "shared_expenses"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    transaction_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("transactions.id"), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    total_minor: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    occurred_on: Mapped[date] = mapped_column(Date, default=date.today)
    # None | 'weekly' | 'monthly' — nags about unsettled shares
    reminder_frequency: Mapped[str] = mapped_column(String(20), nullable=True)
    # owed_to_me = participants owe the user; i_owe = user owes participants
    direction: Mapped[str] = mapped_column(String(20), default="owed_to_me")
    deleted_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)

    participants = relationship("SharedExpenseParticipant", back_populates="shared",
                                cascade="all, delete-orphan")


class SharedExpenseParticipant(Base):
    __tablename__ = "shared_expense_participants"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    shared_expense_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("shared_expenses.id"),
                                                   index=True)
    name: Mapped[str] = mapped_column(String(120))
    share_minor: Mapped[int] = mapped_column(BigInteger)
    is_user: Mapped[bool] = mapped_column(Boolean, default=False)
    settled: Mapped[bool] = mapped_column(Boolean, default=False)
    settled_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)

    shared = relationship("SharedExpense", back_populates="participants")


class ForecastSnapshot(Base):
    __tablename__ = "forecast_snapshots"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    horizon_days: Mapped[int] = mapped_column(Integer)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class FinancialInsight(Base):
    __tablename__ = "financial_insights"
    id: Mapped[GUID] = mapped_column(GUID, primary_key=True, default=new_uuid)
    user_id: Mapped[GUID] = mapped_column(GUID, ForeignKey("users.id"), index=True)
    kind: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text, default="")
    data: Mapped[dict] = mapped_column(JSON, default=dict)
    dismissed: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
