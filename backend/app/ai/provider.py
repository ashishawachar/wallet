"""AIProvider abstraction — swap providers without touching product code."""
from abc import ABC, abstractmethod
from typing import Optional
from app.config import get_settings


class AIProvider(ABC):
    name = "base"

    @abstractmethod
    def structured_output(self, text: str, context: dict) -> dict:
        """Parse a user message into {intent, tool, args, confidence, reply_hint}."""

    def chat(self, messages: list, context: dict) -> str:
        raise NotImplementedError

    def vision(self, image_bytes: bytes, prompt: str) -> dict:
        raise NotImplementedError("vision not supported by this provider")

    def embedding(self, text: str) -> list:
        raise NotImplementedError


_provider: Optional[AIProvider] = None


def get_provider() -> AIProvider:
    global _provider
    if _provider is None:
        s = get_settings()
        if s.ai_provider == "openai" and s.openai_api_key:
            from app.ai.openai_provider import OpenAIProvider
            _provider = OpenAIProvider(s.openai_api_key, s.openai_model)
        else:
            from app.ai.local_provider import LocalNLUProvider
            _provider = LocalNLUProvider()
    return _provider
