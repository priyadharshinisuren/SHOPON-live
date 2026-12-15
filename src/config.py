"""Environment and configuration loader for the Business Data Scraper Agent."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

# Load .env from project root if present
_PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(_PROJECT_ROOT / ".env")


@dataclass(frozen=True)
class Settings:
    """Runtime settings read from environment variables."""

    openai_api_key: str = ""
    gemini_api_key: str = ""
    google_places_api_key: str = ""
    serpapi_api_key: str = ""
    openai_model: str = "gpt-4o-mini"
    gemini_model: str = "gemini-2.0-flash"
    user_agent: str = (
        "LocationBusinessScraperAgent/1.0 (+https://github.com/local-business-scraper)"
    )

    @property
    def has_llm(self) -> bool:
        return bool(self.openai_api_key or self.gemini_api_key)


def get_settings() -> Settings:
    """Return fresh settings from the current environment."""
    return Settings(
        openai_api_key=os.getenv("OPENAI_API_KEY", "").strip(),
        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
        google_places_api_key=os.getenv("GOOGLE_PLACES_API_KEY", "").strip(),
        serpapi_api_key=os.getenv("SERPAPI_API_KEY", "").strip(),
        openai_model=os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini",
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.0-flash").strip()
        or "gemini-2.0-flash",
    )
