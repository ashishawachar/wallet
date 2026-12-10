"""OpenAI-backed provider. Produces the same structured shape as LocalNLU.

Falls back to the deterministic parser on any failure so the product never
breaks when the API is unreachable.
"""
import json
import httpx
from datetime import date
from app.ai.provider import AIProvider
from app.ai.local_provider import LocalNLUProvider
from app.ai.nlu import INTENTS

_SYSTEM = """You are the intent parser for a personal finance app.
Extract a JSON object with keys: intent, args, confidence.
intents: """ + ", ".join(INTENTS) + """
Rules:
- amounts are numbers in major currency units (e.g. 850, 100000 for "1 lakh").
- args keys: kind(expense|income|transfer), amount, merchant, occurred_on
  (YYYY-MM-DD), account_hint, category_name, frequency, day_of_month,
  day_of_week, start_date, end_date, is_subscription, name, target, deadline,
  title, participants([{name,share,pct}]), include_self, start, end,
  horizon_days, target_date, min_amount, period.
- Resolve relative dates against today. Output JSON only."""


class OpenAIProvider(AIProvider):
    name = "openai"

    def __init__(self, api_key: str, model: str = "gpt-4o-mini"):
        self.key = api_key
        self.model = model
        self.fallback = LocalNLUProvider()

    def structured_output(self, text: str, context: dict) -> dict:
        today = context.get("today") or date.today()
        try:
            with httpx.Client(timeout=20) as client:
                r = client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {self.key}"},
                    json={"model": self.model, "temperature": 0,
                          "response_format": {"type": "json_object"},
                          "messages": [
                              {"role": "system",
                               "content": _SYSTEM + f"\nToday: {today}"},
                              {"role": "user", "content": text}]})
                r.raise_for_status()
                content = r.json()["choices"][0]["message"]["content"]
                parsed = json.loads(content)
                parsed.setdefault("args", {})
                parsed.setdefault("missing", [])
                parsed["model"] = self.model
                return parsed
        except Exception:
            return self.fallback.structured_output(text, context)

    def vision(self, image_bytes: bytes, prompt: str) -> dict:
        import base64
        b64 = base64.b64encode(image_bytes).decode()
        with httpx.Client(timeout=60) as client:
            r = client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {self.key}"},
                json={"model": "gpt-4o-mini",
                      "response_format": {"type": "json_object"},
                      "messages": [{"role": "user", "content": [
                          {"type": "text", "text": prompt},
                          {"type": "image_url",
                           "image_url": {"url": f"data:image/jpeg;base64,{b64}"}}]}]})
            r.raise_for_status()
            return json.loads(r.json()["choices"][0]["message"]["content"])
