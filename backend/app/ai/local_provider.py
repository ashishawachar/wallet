"""Deterministic NLU provider — works offline, no API keys.

Produces the same structured command shape an LLM provider would, so the
pipeline, validation, audit and undo logic are identical either way.
"""
from datetime import date
from app.ai.provider import AIProvider
from app.ai import nlu


class LocalNLUProvider(AIProvider):
    name = "local-nlu"

    def structured_output(self, text: str, context: dict) -> dict:
        context.setdefault("today", date.today())
        parsed = nlu.extract(text, context)
        return {
            "intent": parsed["intent"],
            "args": parsed["args"],
            "missing": parsed["missing"],
            "confidence": parsed["confidence"],
            "model": self.name,
        }

    def chat(self, messages: list, context: dict) -> str:
        # deterministic fallback phrasing; the pipeline usually writes replies
        last = messages[-1]["content"] if messages else ""
        parsed = self.structured_output(last, context)
        return f"Understood ({parsed['intent'].lower().replace('_', ' ')})."
