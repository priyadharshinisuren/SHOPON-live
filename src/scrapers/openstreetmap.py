"""OpenStreetMap Overpass API scraper backend (free, no API key required)."""

from __future__ import annotations

import re
from typing import Any

import httpx

from src.config import get_settings
from src.location import haversine_km
from src.models import BusinessRecord, CategoryQueryPlan, ResolvedLocation
from src.scrapers.base import BaseScraper, clean_text, normalize_url

OVERPASS_ENDPOINTS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
)


def _format_osm_address(tags: dict[str, Any]) -> str:
    if tags.get("addr:full"):
        return clean_text(str(tags["addr:full"]))
    parts = [
        tags.get("addr:housenumber"),
        tags.get("addr:street"),
        tags.get("addr:suburb") or tags.get("addr:neighbourhood"),
        tags.get("addr:city") or tags.get("addr:town") or tags.get("addr:village"),
        tags.get("addr:state"),
        tags.get("addr:postcode"),
    ]
    joined = ", ".join(str(p).strip() for p in parts if p and str(p).strip())
    return joined if joined else "N/A"


def _build_overpass_query(
    plan: CategoryQueryPlan, lat: float, lon: float, radius_m: int, max_results: int
) -> str:
    clauses: list[str] = []
    for tag_pair in plan.osm_tags:
        tag_filter = "".join(f'["{k}"="{v}"]' for k, v in tag_pair.items())
        clauses.append(
            f'  nwr{tag_filter}(around:{radius_m},{lat},{lon});'
        )

    # Use name regex only when no explicit OSM tags exist (custom unknown category)
    if not plan.osm_tags:
        keywords = []
        for term in [plan.category, *plan.search_terms]:
            cleaned = re.sub(r"[^a-zA-Z0-9\s]", "", term).strip()
            if len(cleaned) >= 3:
                stem = (
                    cleaned[:-1]
                    if cleaned.lower().endswith("s") and len(cleaned) > 4
                    else cleaned
                )
                keywords.append(re.escape(stem))
        if keywords:
            regex = "|".join(dict.fromkeys(keywords))
            for tag_key in ("shop", "amenity", "leisure", "tourism"):
                clauses.append(
                    f'  nwr["{tag_key}"]["name"~"{regex}",i](around:{radius_m},{lat},{lon});'
                )

    limit = max(max_results * 4, 25)
    body = "\n".join(clauses)
    return f"[out:json][timeout:15];\n(\n{body}\n);\nout center tags {limit};"


def _nominatim_fallback(
    plan: CategoryQueryPlan,
    location: ResolvedLocation,
    max_results: int,
    headers: dict[str, str],
) -> list[BusinessRecord]:
    """Fallback to Nominatim POI search if Overpass servers are overloaded."""
    term = plan.search_terms[0] if plan.search_terms else plan.category
    area = location.city or location.display_name
    query = f"{term} in {area}" if area else term
    with httpx.Client(timeout=15.0, headers=headers, follow_redirects=True) as client:
        resp = client.get(
            "https://nominatim.openstreetmap.org/search",
            params={
                "q": query,
                "format": "jsonv2",
                "addressdetails": 1,
                "extratags": 1,
                "limit": min(max_results, 30),
            },
        )
        resp.raise_for_status()
        items = resp.json()

    results: list[BusinessRecord] = []
    for item in items:
        extratags = item.get("extratags") or {}
        raw_name = item.get("name") or (item.get("display_name", "").split(",")[0])
        name = clean_text(raw_name, default="")
        if not name:
            continue
        lat_f = float(item["lat"]) if item.get("lat") else None
        lon_f = float(item["lon"]) if item.get("lon") else None
        results.append(
            BusinessRecord(
                business_name=name,
                category=plan.category,
                address=clean_text(item.get("display_name")),
                phone=clean_text(
                    extratags.get("phone") or extratags.get("contact:phone")
                ),
                website=normalize_url(
                    extratags.get("website") or extratags.get("contact:website")
                ),
                latitude=lat_f,
                longitude=lon_f,
                opening_hours=clean_text(extratags.get("opening_hours")),
                source="OpenStreetMap (Nominatim)",
                maps_url=(
                    f"https://www.google.com/maps/search/?api=1&query={lat_f},{lon_f}"
                    if lat_f is not None and lon_f is not None
                    else ""
                ),
            )
        )
    return results


class OpenStreetMapScraper(BaseScraper):
    """Scrapes local business POIs using the OpenStreetMap Overpass API."""

    name = "OpenStreetMap"

    def scrape(
        self,
        plan: CategoryQueryPlan,
        location: ResolvedLocation,
        radius_km: float,
        max_results: int,
        headless: bool = True,
    ) -> list[BusinessRecord]:
        del headless  # Not applicable for HTTP API backend
        radius_m = int(min(max(radius_km * 1000, 500), 50000))
        query = _build_overpass_query(
            plan, location.latitude, location.longitude, radius_m, max_results
        )
        headers = {
            "User-Agent": get_settings().user_agent,
            "Accept": "application/json",
        }

        payload: dict[str, Any] | None = None
        errors: list[str] = []
        with httpx.Client(timeout=18.0, headers=headers, follow_redirects=True) as client:
            for endpoint in OVERPASS_ENDPOINTS:
                try:
                    resp = client.post(endpoint, data={"data": query})
                    resp.raise_for_status()
                    payload = resp.json()
                    break
                except Exception as exc:  # noqa: BLE001
                    errors.append(f"{endpoint}: {exc}")

        if payload is None:
            try:
                fallback_records = _nominatim_fallback(
                    plan, location, max_results, headers
                )
                if fallback_records:
                    return fallback_records
            except Exception:  # noqa: BLE001
                pass
            raise RuntimeError(f"All Overpass endpoints failed: {'; '.join(errors)}")

        elements = payload.get("elements", [])
        candidates: list[tuple[float, BusinessRecord]] = []
        seen_osm_ids: set[tuple[str, int]] = set()

        for elem in elements:
            osm_key = (str(elem.get("type", "")), int(elem.get("id", 0)))
            if osm_key in seen_osm_ids:
                continue
            seen_osm_ids.add(osm_key)

            tags: dict[str, Any] = elem.get("tags") or {}
            name = clean_text(tags.get("name") or tags.get("brand"), default="")
            if not name:
                continue

            lat = elem.get("lat") or (elem.get("center") or {}).get("lat")
            lon = elem.get("lon") or (elem.get("center") or {}).get("lon")
            lat_f = float(lat) if lat is not None else None
            lon_f = float(lon) if lon is not None else None

            phone = clean_text(
                tags.get("phone")
                or tags.get("contact:phone")
                or tags.get("contact:mobile")
                or tags.get("mobile")
            )
            website = normalize_url(
                tags.get("website")
                or tags.get("contact:website")
                or tags.get("url")
            )
            hours = clean_text(tags.get("opening_hours"))
            address = _format_osm_address(tags)

            maps_url = (
                f"https://www.google.com/maps/search/?api=1&query={lat_f},{lon_f}"
                if lat_f is not None and lon_f is not None
                else f"https://www.openstreetmap.org/{elem.get('type', 'node')}/{elem.get('id', '')}"
            )

            dist = (
                haversine_km(location.latitude, location.longitude, lat_f, lon_f)
                if lat_f is not None and lon_f is not None
                else 9999.0
            )
            record = BusinessRecord(
                business_name=name,
                category=plan.category,
                address=address,
                phone=phone,
                website=website,
                rating=None,
                review_count=None,
                latitude=lat_f,
                longitude=lon_f,
                opening_hours=hours,
                source=self.name,
                maps_url=maps_url,
            )
            candidates.append((dist, record))

        # Sort nearest first and prefer records with richer contact info on ties
        candidates.sort(
            key=lambda item: (
                round(item[0], 2),
                0 if item[1].phone != "N/A" else 1,
                0 if item[1].website != "N/A" else 1,
            )
        )
        return [rec for _, rec in candidates[:max_results]]
