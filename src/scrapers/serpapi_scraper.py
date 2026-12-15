"""Optional SerpAPI Google Maps scraper backend."""

from __future__ import annotations

import httpx

from src.config import get_settings
from src.models import BusinessRecord, CategoryQueryPlan, ResolvedLocation
from src.scrapers.base import (
    BaseScraper,
    clean_text,
    normalize_url,
    radius_to_maps_zoom,
)

SERPAPI_URL = "https://serpapi.com/search.json"


class SerpAPIScraper(BaseScraper):
    """Scrapes Google Maps results via SerpAPI when SERPAPI_API_KEY is configured."""

    name = "SerpAPI Google Maps"

    def scrape(
        self,
        plan: CategoryQueryPlan,
        location: ResolvedLocation,
        radius_km: float,
        max_results: int,
        headless: bool = True,
    ) -> list[BusinessRecord]:
        del headless
        api_key = get_settings().serpapi_api_key
        if not api_key:
            raise RuntimeError("SERPAPI_API_KEY is not configured in environment/.env.")

        query_term = plan.search_terms[0] if plan.search_terms else plan.category
        zoom = radius_to_maps_zoom(radius_km)
        params = {
            "engine": "google_maps",
            "q": query_term,
            "ll": f"@{location.latitude},{location.longitude},{zoom}z",
            "type": "search",
            "api_key": api_key,
        }

        with httpx.Client(timeout=25.0) as client:
            resp = client.get(SERPAPI_URL, params=params)
            resp.raise_for_status()
            data = resp.json()

        results: list[BusinessRecord] = []
        for item in data.get("local_results", [])[:max_results]:
            name = clean_text(item.get("title"), default="")
            if not name:
                continue
            gps = item.get("gps_coordinates") or {}
            lat = gps.get("latitude")
            lon = gps.get("longitude")
            maps_url = (
                f"https://www.google.com/maps/search/?api=1&query={lat},{lon}"
                if lat is not None and lon is not None
                else ""
            )
            results.append(
                BusinessRecord(
                    business_name=name,
                    category=plan.category,
                    address=clean_text(item.get("address")),
                    phone=clean_text(item.get("phone")),
                    website=normalize_url(item.get("website")),
                    rating=item.get("rating"),
                    review_count=item.get("reviews"),
                    latitude=lat,
                    longitude=lon,
                    opening_hours=clean_text(item.get("hours")),
                    source=self.name,
                    maps_url=maps_url,
                )
            )
        return results
