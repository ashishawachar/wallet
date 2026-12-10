import enum


class AccountType(str, enum.Enum):
    cash = "cash"
    savings = "savings"
    checking = "checking"
    credit_card = "credit_card"
    loan = "loan"
    investment = "investment"
    other = "other"


ASSET_ACCOUNTS = {AccountType.cash, AccountType.savings, AccountType.checking,
                  AccountType.investment, AccountType.other}
LIABILITY_ACCOUNTS = {AccountType.credit_card, AccountType.loan}


class TxKind(str, enum.Enum):
    expense = "expense"
    income = "income"
    transfer = "transfer"


class TxStatus(str, enum.Enum):
    actual = "actual"
    scheduled = "scheduled"   # expanded from recurring rules, not yet real
    predicted = "predicted"   # forecast output, never persisted as a tx


class TxSource(str, enum.Enum):
    manual = "manual"
    ai = "ai"
    recurring = "recurring"
    import_ = "import"
    receipt = "receipt"


class Frequency(str, enum.Enum):
    daily = "daily"
    weekly = "weekly"
    biweekly = "biweekly"
    monthly = "monthly"
    quarterly = "quarterly"
    yearly = "yearly"


class BudgetPeriod(str, enum.Enum):
    weekly = "weekly"
    monthly = "monthly"
    custom = "custom"


class GoalStatus(str, enum.Enum):
    active = "active"
    achieved = "achieved"
    archived = "archived"


class SubscriptionStatus(str, enum.Enum):
    active = "active"
    paused = "paused"
    cancelled = "cancelled"   # tracking stopped — not a provider cancellation


class ActionStatus(str, enum.Enum):
    executed = "executed"
    pending_confirm = "pending_confirm"
    failed = "failed"
    undone = "undone"


class RiskLevel(str, enum.Enum):
    low = "low"          # execute immediately, undo available
    medium = "medium"    # execute, but surface clearly
    high = "high"        # requires explicit confirmation before executing
