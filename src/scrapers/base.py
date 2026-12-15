"""Shared scraping utilities, coordinate parsing, and deduplication logic."""

from __future__ import annotations

import re
from abc import ABC, abstractmethod
from typing import Optional

from src.models import BusinessRecord, CategoryQueryPlan, ResolvedLocation


def clean_text(value: Optional[str], default: str = "N/A") -> str:
    """Normalize whitespace and replace empty strings with a default."""
    if not value:
        return default
    cleaned = re.sub(r"\s+", " ", str(value)).strip()
    return cleaned if cleaned else default


def normalize_url(url: Optional[str]) -> str:
    """Ensure a non-empty website URL has a valid scheme or return N/A."""
    if not url:
        return "N/A"
    cleaned = url.strip()
    if not cleaned or cleaned.lower() == "n/a":
        return "N/A"
    if cleaned.startswith(("http://", "https://")):
        return cleaned
    if "." in cleaned and " " not in cleaned:
        return f"https://{cleaned}"
    return cleaned


def parse_coords_from_maps_url(url: str) -> tuple[Optional[float], Optional[float]]:
    """Extract latitude and longitude from a Google Maps URL."""
    if not url:
        return None, None
    # Prefer exact pin coordinates (!3dLAT!4dLON) when available
    pin_match = re.search(r"!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)", url)
    if pin_match:
        return float(pin_match.group(1)), float(pin_match.group(2))
    at_match = re.search(r"@(-?\d+\.\d+),(-?\d+\.\d+)", url)
    if at_match:
        return float(at_match.group(1)), float(at_match.group(2))
    return None, None


def radius_to_maps_zoom(radius_km: float) -> int:
    """Map a search radius in km to an approximate Google Maps zoom level."""
    if radius_km <= 1.5:
        return 15
    if radius_km <= 4.0:
        return 14
    if radius_km <= 10.0:
        return 13
    if radius_km <= 25.0:
        return 12
    return 11


def _merge_record(existing: BusinessRecord, candidate: BusinessRecord) -> BusinessRecord:
    """Fill missing fields on an existing record from a duplicate candidate."""
    updates: dict[str, object] = {}
    if existing.address == "N/A" and candidate.address != "N/A":
        updates["address"] = candidate.address
    if existing.phone == "N/A" and candidate.phone != "N/A":
        updates["phone"] = candidate.phone
    if existing.website == "N/A" and candidate.website != "N/A":
        updates["website"] = candidate.website
    if existing.rating is None and candidate.rating is not None:
        updates["rating"] = candidate.rating
    if existing.review_count is None and candidate.review_count is not None:
        updates["review_count"] = candidate.review_count
    if existing.latitude is None and candidate.latitude is not None:
        updates["latitude"] = candidate.latitude
    if existing.longitude is None and candidate.longitude is not None:
        updates["longitude"] = candidate.longitude
    if existing.opening_hours == "N/A" and candidate.opening_hours != "N/A":
        updates["opening_hours"] = candidate.opening_hours
    if not existing.maps_url and candidate.maps_url:
        updates["maps_url"] = candidate.maps_url
    return existing.model_copy(update=updates) if updates else existing


def deduplicate_businesses(records: list[BusinessRecord]) -> list[BusinessRecord]:
    """Deduplicate business records within each category while preserving richer fields."""
    deduped: list[BusinessRecord] = []
    index_by_key: dict[tuple[str, str, str], int] = {}

    for rec in records:
        name_key = re.sub(r"[^a-z0-9]+", "", rec.business_name.lower())
        cat_key = rec.category.strip().lower()
        if rec.address and rec.address != "N/A":
            loc_key = re.sub(r"[^a-z0-9]+", "", rec.address.lower())[:24]
        elif rec.latitude is not None and rec.longitude is not None:
            loc_key = f"{rec.latitude:.3f},{rec.longitude:.3f}"
        else:
            loc_key = rec.phone if rec.phone != "N/A" else ""

        key = (cat_key, name_key, loc_key)
        if key in index_by_key:
            idx = index_by_key[key]
            deduped[idx] = _merge_record(deduped[idx], rec)
        else:
            index_by_key[key] = len(deduped)
            deduped.append(rec)

    return deduped


class BaseScraper(ABC):
    """Abstract base class for business data scraping backends."""

    name: str = "base"

    @abstractmethod
    def scrape(
        self,
        plan: CategoryQueryPlan,
        location: ResolvedLocation,
        radius_km: float,
        max_results: int,
        headless: bool = True,
    ) -> list[BusinessRecord]:
        """Scrape businesses for a category around the resolved location."""
