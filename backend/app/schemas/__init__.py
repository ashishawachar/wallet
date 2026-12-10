from datetime import date, datetime
from typing import Optional, List, Literal
from uuid import UUID
from pydantic import BaseModel, Field, field_validator, ConfigDict


# ---------- auth / user ----------
class RegisterIn(BaseModel):
    email: str
    password: str = Field(min_length=8)
    full_name: str = ""
    base_currency: str = "INR"


class LoginIn(BaseModel):
    email: str
    password: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: "UserOut"


class UserOut(BaseModel):
    id: UUID
    email: str
    full_name: str
    base_currency: str
    onboarding_done: bool

    model_config = ConfigDict(from_attributes=True)


class ProfileUpdateIn(BaseModel):
    full_name: Optional[str] = None
    base_currency: Optional[str] = None


class OnboardingIn(BaseModel):
    full_name: Optional[str] = None
    base_currency: str = "INR"
    starting_balance: Optional[float] = None
    account_name: Optional[str] = None
    monthly_income: Optional[float] = None
    pay_day: Optional[int] = None  # day of month salary arrives


# ---------- accounts ----------
class AccountIn(BaseModel):
    name: str
    type: str = "savings"
    currency: str = "INR"
    balance: float = 0
    institution: str = ""
    color: str = ""
    is_primary: bool = False
    credit_limit: Optional[float] = None
    statement_day: Optional[int] = None
    due_day: Optional[int] = None


class AccountOut(BaseModel):
    id: UUID
    name: str
    type: str
    currency: str
    balance_minor: int
    institution: str
    color: str
    is_primary: bool
    include_in_totals: bool
    credit_limit_minor: Optional[int] = None
    statement_day: Optional[int] = None
    due_day: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)


# ---------- categories ----------
class CategoryIn(BaseModel):
    name: str
    kind: str = "expense"
    icon: str = ""
    color: str = ""


class CategoryOut(BaseModel):
    id: UUID
    name: str
    kind: str
    icon: str
    color: str
    is_system: bool

    model_config = ConfigDict(from_attributes=True)


# ---------- transactions ----------
class TransactionIn(BaseModel):
    account_id: UUID
    kind: Literal["expense", "income", "transfer"] = "expense"
    amount: float = Field(gt=0)
    currency: str = "INR"
    merchant: str = ""
    note: str = ""
    occurred_on: Optional[date] = None
    category_id: Optional[UUID] = None
    category_name: Optional[str] = None
    to_account_id: Optional[UUID] = None
    goal_id: Optional[UUID] = None
    source: str = "manual"


class TransactionUpdate(BaseModel):
    account_id: Optional[UUID] = None
    kind: Optional[str] = None
    amount: Optional[float] = Field(default=None, gt=0)
    merchant: Optional[str] = None
    note: Optional[str] = None
    occurred_on: Optional[date] = None
    category_id: Optional[UUID] = None


class TransactionOut(BaseModel):
    id: UUID
    kind: str
    amount_minor: int
    currency: str
    merchant: str
    note: str
    occurred_on: date
    status: str = "actual"
    source: str
    account_id: UUID
    account_name: str = ""
    to_account_id: Optional[UUID] = None
    category_id: Optional[UUID] = None
    category_name: Optional[str] = None
    recurring_rule_id: Optional[UUID] = None


class TimelineItem(BaseModel):
    """A row in the unified timeline: actual tx or scheduled occurrence."""
    id: str
    status: str  # actual|scheduled
    kind: str
    amount_minor: int
    currency: str
    merchant: str
    note: str
    occurred_on: date
    account_name: str = ""
    category_name: Optional[str] = None
    category_icon: Optional[str] = None
    category_color: Optional[str] = None
    recurring_rule_id: Optional[str] = None
    occurrence_date: Optional[date] = None


# ---------- recurring ----------
class RecurringRuleIn(BaseModel):
    kind: Literal["expense", "income"] = "expense"
    amount: float = Field(gt=0)
    currency: str = "INR"
    merchant: str = ""
    note: str = ""
    account_id: Optional[UUID] = None
    category_id: Optional[UUID] = None
    category_name: Optional[str] = None
    frequency: str = "monthly"
    interval: int = 1
    day_of_month: Optional[int] = None
    day_of_week: Optional[int] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    is_subscription: bool = False


class RecurringRuleOut(BaseModel):
    id: UUID
    kind: str
    amount_minor: int
    currency: str
    merchant: str
    note: str
    frequency: str
    interval: int
    day_of_month: Optional[int]
    day_of_week: Optional[int]
    start_date: date
    end_date: Optional[date]
    is_subscription: bool
    active: bool
    account_id: Optional[UUID]
    category_id: Optional[UUID]
    next_occurrence: Optional[date] = None

    model_config = ConfigDict(from_attributes=True)


# ---------- budgets / goals ----------
class BudgetIn(BaseModel):
    name: str = ""
    category_id: Optional[UUID] = None
    category_name: Optional[str] = None
    period: str = "monthly"
    amount: float = Field(gt=0)
    currency: str = "INR"
    start_date: Optional[date] = None
    end_date: Optional[date] = None


class BudgetOut(BaseModel):
    id: UUID
    name: str
    category_id: Optional[UUID]
    category_name: Optional[str] = None
    period: str
    amount_minor: int
    currency: str
    used_minor: int = 0
    remaining_minor: int = 0
    pct_used: float = 0
    active: bool

    model_config = ConfigDict(from_attributes=True)


class GoalIn(BaseModel):
    name: str
    target: float = Field(gt=0)
    currency: str = "INR"
    deadline: Optional[date] = None
    current: float = 0
    account_id: Optional[UUID] = None
    note: str = ""


class GoalOut(BaseModel):
    id: UUID
    name: str
    target_minor: int
    current_minor: int
    currency: str
    deadline: Optional[date]
    status: str
    required_monthly_minor: Optional[int] = None
    on_track: Optional[bool] = None
    note: str

    model_config = ConfigDict(from_attributes=True)


# ---------- subscriptions ----------
class SubscriptionOut(BaseModel):
    id: UUID
    name: str
    amount_minor: int
    currency: str
    frequency: str
    next_date: Optional[date]
    status: str
    detected: bool
    monthly_cost_minor: int = 0
    annual_cost_minor: int = 0

    model_config = ConfigDict(from_attributes=True)


# ---------- shared expenses ----------
class SharedParticipantIn(BaseModel):
    name: str
    share: Optional[float] = None       # exact amount
    pct: Optional[float] = None          # percentage


class SharedExpenseIn(BaseModel):
    title: str
    total: float = Field(gt=0)
    currency: str = "INR"
    occurred_on: Optional[date] = None
    account_id: Optional[UUID] = None
    category_name: Optional[str] = None
    participants: List[SharedParticipantIn] = []
    include_self: bool = True
    create_transaction: bool = True
    direction: str = "owed_to_me"              # owed_to_me | i_owe
    reminder_frequency: Optional[str] = None   # None | weekly | monthly


class SettleIn(BaseModel):
    name: str
    amount: Optional[float] = None
    direction: Optional[str] = None   # owed_to_me | i_owe; default = side of net balance


class PersonEntryIn(BaseModel):
    """Manual IOU: 'Rahul owes me 500' / 'I owe Priya 200'."""
    name: str = Field(min_length=1, max_length=120)
    amount: float = Field(gt=0)
    direction: str = "owed_to_me"              # owed_to_me | i_owe
    note: Optional[str] = None
    occurred_on: Optional[date] = None
    reminder_frequency: Optional[str] = None   # None | weekly | monthly
    money_moved: bool = False                  # True = also record a transaction
    account_id: Optional[UUID] = None


# ---------- AI ----------
class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: Optional[UUID] = None


class ActionCard(BaseModel):
    """Structured result rendered as a card in the chat UI."""
    action_id: str
    kind: str                      # transaction|recurring|budget|goal|query|error|confirm
    title: str
    lines: List[str] = []
    data: dict = {}
    can_undo: bool = False
    needs_confirm: bool = False
    confirm_tool: str = ""
    confirm_args: dict = {}


class ChatOut(BaseModel):
    conversation_id: UUID
    message_id: UUID
    reply: str
    cards: List[ActionCard] = []
    intent: str = ""
    clarification_needed: bool = False


class ConfirmIn(BaseModel):
    action_id: UUID
    approve: bool = True


# ---------- misc ----------
class NotificationOut(BaseModel):
    id: UUID
    kind: str
    title: str
    body: str
    read: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
