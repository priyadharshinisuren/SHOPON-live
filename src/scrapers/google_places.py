"""Optional Google Places API (New) scraper backend."""

from __future__ import annotations

from typing import Any

import httpx

from src.config import get_settings
from src.models import BusinessRecord, CategoryQueryPlan, ResolvedLocation
from src.scrapers.base import BaseScraper, clean_text, normalize_url

PLACES_TEXT_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"


class GooglePlacesScraper(BaseScraper):
    """Scrapes businesses via Google Places API v1 when GOOGLE_PLACES_API_KEY is set."""

    name = "Google Places API"

    def scrape(
        self,
        plan: CategoryQueryPlan,
        location: ResolvedLocation,
        radius_km: float,
        max_results: int,
        headless: bool = True,
    ) -> list[BusinessRecord]:
        del headless
        api_key = get_settings().google_places_api_key
        if not api_key:
            raise RuntimeError("GOOGLE_PLACES_API_KEY is not configured in environment/.env.")

        query_term = plan.search_terms[0] if plan.search_terms else plan.category
        area = location.city or location.display_name
        text_query = f"{query_term} near {area}" if area else query_term

        headers = {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": api_key,
            "X-Goog-FieldMask": (
                "places.displayName,places.formattedAddress,"
                "places.nationalPhoneNumber,places.internationalPhoneNumber,"
                "places.websiteUri,places.rating,places.userRatingCount,"
                "places.location,places.googleMapsUri,"
                "places.regularOpeningHours.weekdayDescriptions"
            ),
        }
        body: dict[str, Any] = {
            "textQuery": text_query,
            "maxResultCount": min(max_results, 20),
            "locationBias": {
                "circle": {
                    "center": {
                        "latitude": location.latitude,
                        "longitude": location.longitude,
                    },
                    "radius": min(max(radius_km * 1000.0, 500.0), 50000.0),
                }
            },
        }

        with httpx.Client(timeout=25.0) as client:
            resp = client.post(PLACES_TEXT_SEARCH_URL, headers=headers, json=body)
            resp.raise_for_status()
            data = resp.json()

        results: list[BusinessRecord] = []
        for place in data.get("places", [])[:max_results]:
            display = (place.get("displayName") or {}).get("text", "")
            if not display:
                continue
            loc = place.get("location") or {}
            hours_list = (place.get("regularOpeningHours") or {}).get(
                "weekdayDescriptions", []
            )
            results.append(
                BusinessRecord(
                    business_name=clean_text(display),
                    category=plan.category,
                    address=clean_text(place.get("formattedAddress")),
                    phone=clean_text(
                        place.get("nationalPhoneNumber")
                        or place.get("internationalPhoneNumber")
                    ),
                    website=normalize_url(place.get("websiteUri")),
                    rating=place.get("rating"),
                    review_count=place.get("userRatingCount"),
                    latitude=loc.get("latitude"),
                    longitude=loc.get("longitude"),
                    opening_hours="; ".join(hours_list[:2]) if hours_list else "N/A",
                    source=self.name,
                    maps_url=place.get("googleMapsUri") or "",
                )
            )
        return results
