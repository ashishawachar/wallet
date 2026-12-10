from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "AI Wallet"
    environment: str = "dev"
    secret_key: str = "dev-secret-change-me-please-use-a-long-random-key"
    access_token_minutes: int = 60 * 24 * 7

    # sqlite for local dev/tests; postgres in production (docker-compose)
    database_url: str = "sqlite:///./wallet.db"

    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # AI provider: "local" (deterministic, no keys) or "openai"
    ai_provider: str = "local"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"

    # uploads
    upload_dir: str = "./uploads"
    max_upload_mb: int = 10

    # rate limiting (requests per window seconds)
    rate_limit_chat: int = 30
    rate_limit_window: int = 60
    rate_limit_auth: int = 10

    @property
    def cors_origin_list(self) -> list:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
