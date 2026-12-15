"""Core Pydantic models and configuration for the Business Data Scraper Agent."""

from __future__ import annotations

from enum import Enum
from typing import Any, Optional

from pydantic import BaseModel, Field, field_validator


class LocationMode(str, Enum):
    """How the target location is provided."""

    LIVE_IP = "live_ip"
    COORDINATES = "coordinates"
    CITY = "city"


class ScrapeSource(str, Enum):
    """Supported business data scraping backends."""

    AUTO = "auto"
    GOOGLE_MAPS_PLAYWRIGHT = "google_maps_playwright"
    OPENSTREETMAP = "openstreetmap"
    GOOGLE_PLACES_API = "google_places"
    SERPAPI = "serpapi"


class LocationInput(BaseModel):
    """User-provided location specification."""

    mode: LocationMode = LocationMode.CITY
    city: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    radius_km: float = Field(default=5.0, ge=0.5, le=50.0)

    @field_validator("city")
    @classmethod
    def strip_city(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ResolvedLocation(BaseModel):
    """Normalized geographic location resolved from input or live detection."""

    display_name: str
    latitude: float
    longitude: float
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    source: str = "manual"


class CategoryQueryPlan(BaseModel):
    """Search queries and OpenStreetMap tags planned for a single category."""

    category: str
    search_terms: list[str] = Field(default_factory=list)
    osm_tags: list[dict[str, str]] = Field(default_factory=list)


class BusinessRecord(BaseModel):
    """Structured local business record."""

    business_name: str
    category: str
    address: str = "N/A"
    phone: str = "N/A"
    website: str = "N/A"
    rating: Optional[float] = None
    review_count: Optional[int] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    opening_hours: str = "N/A"
    source: str = ""
    maps_url: str = ""

    @property
    def phone_or_website(self) -> str:
        """Combined Phone/Website display string."""
        parts = []
        if self.phone and self.phone != "N/A":
            parts.append(self.phone)
        if self.website and self.website != "N/A":
            parts.append(self.website)
        return " | ".join(parts) if parts else "N/A"

    def to_export_dict(self) -> dict[str, Any]:
        """Convert to export-ready dictionary with user-friendly headers."""
        return {
            "Business Name": self.business_name,
            "Category": self.category,
            "Address": self.address,
            "Phone": self.phone,
            "Website": self.website,
            "Phone/Website": self.phone_or_website,
            "Rating": self.rating if self.rating is not None else "",
            "Reviews": self.review_count if self.review_count is not None else "",
            "Latitude": self.latitude if self.latitude is not None else "",
            "Longitude": self.longitude if self.longitude is not None else "",
            "Opening Hours": self.opening_hours,
            "Source": self.source,
            "Maps URL": self.maps_url,
        }


class ScrapeRequest(BaseModel):
    """Full request passed to the scraper agent."""

    location: LocationInput
    categories: list[str] = Field(min_length=1)
    max_results_per_category: int = Field(default=20, ge=1, le=100)
    source: ScrapeSource = ScrapeSource.AUTO
    headless: bool = True
    output_dir: str = "exports"
    export_formats: list[str] = Field(default_factory=lambda: ["csv", "json", "xlsx"])

    @field_validator("categories")
    @classmethod
    def clean_categories(cls, values: list[str]) -> list[str]:
        cleaned: list[str] = []
        seen: set[str] = set()
        for item in values:
            norm = item.strip()
            if norm and norm.lower() not in seen:
                seen.add(norm.lower())
                cleaned.append(norm)
        if not cleaned:
            raise ValueError("At least one non-empty category is required.")
        return cleaned


class ScrapeResult(BaseModel):
    """Result returned by the scraper agent."""

    resolved_location: Optional[ResolvedLocation] = None
    query_plans: list[CategoryQueryPlan] = Field(default_factory=list)
    businesses: list[BusinessRecord] = Field(default_factory=list)
    exported_files: dict[str, str] = Field(default_factory=dict)
    logs: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    summary: str = ""
