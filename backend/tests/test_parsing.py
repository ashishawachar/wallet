"""Unit tests for date & amount parsing — the AI eval foundation."""
from datetime import date
from app.ai import dates as dt
from app.ai import parser as p
from app.ai import nlu

TODAY = date(2026, 9, 19)  # Saturday


class TestDates:
    def test_today(self):
        assert dt.parse_date("spent 500 today", TODAY) == TODAY

    def test_yesterday(self):
        assert dt.parse_date("dinner yesterday", TODAY) == date(2026, 9, 18)

    def test_last_friday(self):
        assert dt.parse_date("lunch last friday", TODAY) == date(2026, 9, 18)

    def test_days_ago(self):
        assert dt.parse_date("3 days ago", TODAY) == date(2026, 9, 16)

    def test_last_month_range(self):
        s, e = dt.parse_range("food last month", TODAY)
        assert (s, e) == (date(2026, 8, 1), date(2026, 8, 31))

    def test_this_month_range(self):
        s, e = dt.parse_range("this month", TODAY)
        assert (s, e) == (date(2026, 9, 1), TODAY)

    def test_last_90_days(self):
        s, e = dt.parse_range("last 90 days", TODAY)
        assert (e - s).days == 89

    def test_between_months(self):
        s, e = dt.parse_range("between june and august", TODAY)
        assert s == date(2026, 6, 1) and e == date(2026, 8, 31)

    def test_named_month(self):
        s, e = dt.parse_range("in july", TODAY)
        assert (s, e) == (date(2026, 7, 1), date(2026, 7, 31))

    def test_every_15th(self):
        r = dt.parse_recurrence("rent on every 15th", TODAY)
        assert r["frequency"] == "monthly" and r["day_of_month"] == 15

    def test_every_monday(self):
        r = dt.parse_recurrence("every monday", TODAY)
        assert r["frequency"] == "weekly" and r["day_of_week"] == 0

    def test_every_month(self):
        r = dt.parse_recurrence("netflix 649 every month", TODAY)
        assert r["frequency"] == "monthly"

    def test_end_of_month(self):
        r = dt.parse_recurrence("salary at end of month", TODAY)
        assert r["day_of_month"] == -1

    def test_until_march(self):
        r = dt.parse_recurrence("gym every month until march", TODAY)
        assert r["end_date"] == date(2027, 3, 31)


class TestAmounts:
    def test_plain(self):
        assert p.parse_amount("spent 850 on dinner") == 850

    def test_rupee_symbol(self):
        assert p.parse_amount("spent ₹1,200 at starbucks") == 1200

    def test_k_suffix(self):
        assert p.parse_amount("spent around 2k at amazon") == 2000

    def test_lakh(self):
        assert p.parse_amount("can i afford a 1 lakh laptop") == 100000

    def test_lakh_decimal(self):
        assert p.parse_amount("₹1.5 lakh") == 150000

    def test_rupees_word(self):
        assert p.parse_amount("paid 649 rupees for netflix") == 649

    def test_word_number(self):
        assert p.parse_amount("spent twelve hundred rupees on dinner") == 1200

    def test_rs_prefix(self):
        assert p.parse_amount("rs 25000 rent") == 25000


class TestIntents:
    ctx = {"today": TODAY, "accounts": [{"id": "x", "name": "hdfc savings"}],
           "category_for_merchant": lambda m: None}

    def intent(self, text):
        return nlu.extract(text, self.ctx)["intent"]

    def test_expense(self):
        assert self.intent("spent 850 on dinner") == "CREATE_TRANSACTION"

    def test_recurring(self):
        assert self.intent("netflix is 649 every month") == "CREATE_RECURRING"
        assert self.intent("i pay 25000 rent monthly") == "CREATE_RECURRING"

    def test_query_spending(self):
        assert self.intent("how much did i spend on food last month") == \
            "QUERY_SPENDING"
        assert self.intent("show all travel expenses over 5000") == \
            "QUERY_TRANSACTIONS"

    def test_affordability(self):
        assert self.intent("can i afford a 1 lakh macbook next month") == \
            "AFFORDABILITY"

    def test_goal(self):
        assert self.intent("i want to save 5 lakh for europe by june") == \
            "CREATE_GOAL"

    def test_budget(self):
        assert self.intent("keep food spending under 12000 this month") == \
            "CREATE_BUDGET"

    def test_split(self):
        assert self.intent("dinner was 4800 split between me rahul and priya") \
            == "CREATE_SHARED_EXPENSE"

    def test_settle(self):
        assert self.intent("rahul paid me 1600") == "SETTLE_SHARED_EXPENSE"

    def test_upcoming(self):
        assert self.intent("what bills are coming up this month") == \
            "QUERY_UPCOMING"

    def test_forecast(self):
        assert self.intent("how much will i probably spend next month") == \
            "QUERY_FORECAST"

    def test_balance(self):
        assert self.intent("what is my balance") == "QUERY_BALANCE"

    def test_income(self):
        r = nlu.extract("i received salary of 185000 today", self.ctx)
        assert r["intent"] == "CREATE_TRANSACTION"
        assert r["args"]["kind"] == "income"

    def test_why_spend(self):
        assert self.intent("why did i spend more this month") == \
            "FINANCIAL_INSIGHT"


class TestEntities:
    ctx = {"today": TODAY,
           "accounts": [{"id": "a1", "name": "HDFC Savings"},
                        {"id": "a2", "name": "HDFC Credit Card"}],
           "category_for_merchant": lambda m: None}

    def test_merchant_and_account(self):
        r = nlu.extract("spent 850 on dinner at barbeque nation today using "
                        "hdfc card", self.ctx)
        assert r["args"]["amount"] == 850
        assert r["args"]["account_id"] == "a2"  # credit card matched via 'card'

    def test_category_food(self):
        r = nlu.extract("spent 500 at starbucks", self.ctx)
        assert r["args"]["category_name"] == "Food & Dining"

    def test_goal_deadline(self):
        r = nlu.extract("save 5 lakh for europe trip by june", self.ctx)
        assert r["args"]["target"] == 500000
        assert r["args"]["deadline"].startswith("2027-06")

    def test_split_people(self):
        r = nlu.extract("dinner was 4800 split between me, rahul and priya",
                        self.ctx)
        names = [p_["name"] for p_ in r["args"]["participants"]]
        assert names == ["Rahul", "Priya"]
        assert r["args"]["include_self"]
