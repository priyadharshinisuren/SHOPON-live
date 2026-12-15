"""Location resolution utilities: live IP geolocation, city geocoding, and coordinates."""

from __future__ import annotations

import math
from typing import Any

import httpx

from src.config import get_settings
from src.models import LocationInput, LocationMode, ResolvedLocation

NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"
NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"

IP_PROVIDERS = (
    "https://ipapi.co/json/",
    "https://ipwho.is/",
    "http://ip-api.com/json/",
)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers between two coordinates."""
    r = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _headers() -> dict[str, str]:
    settings = get_settings()
    return {"User-Agent": settings.user_agent, "Accept": "application/json"}


def detect_live_ip_location(timeout: float = 10.0) -> ResolvedLocation:
    """Detect user's approximate current location via public IP geolocation APIs."""
    errors: list[str] = []
    with httpx.Client(timeout=timeout, headers=_headers(), follow_redirects=True) as client:
        for url in IP_PROVIDERS:
            try:
                resp = client.get(url)
                resp.raise_for_status()
                data: dict[str, Any] = resp.json()

                if "ipapi.co" in url and not data.get("error"):
                    lat = float(data["latitude"])
                    lon = float(data["longitude"])
                    city = data.get("city")
                    state = data.get("region")
                    country = data.get("country_name")
                elif "ipwho.is" in url and data.get("success", False):
                    lat = float(data["latitude"])
                    lon = float(data["longitude"])
                    city = data.get("city")
                    state = data.get("region")
                    country = data.get("country")
                elif "ip-api.com" in url and data.get("status") == "success":
                    lat = float(data["lat"])
                    lon = float(data["lon"])
                    city = data.get("city")
                    state = data.get("regionName")
                    country = data.get("country")
                else:
                    errors.append(f"{url}: invalid payload")
                    continue

                parts = [p for p in (city, state, country) if p]
                display = ", ".join(parts) if parts else f"{lat:.4f}, {lon:.4f}"
                return ResolvedLocation(
                    display_name=display,
                    latitude=lat,
                    longitude=lon,
                    city=city,
                    state=state,
                    country=country,
                    source="live_ip",
                )
            except Exception as exc:  # noqa: BLE001
                errors.append(f"{url}: {exc}")

    raise RuntimeError(
        "Unable to detect live IP location automatically. "
        "Please enter a city name or coordinates manually. "
        f"Details: {'; '.join(errors)}"
    )


def geocode_city(city_query: str, timeout: float = 12.0) -> ResolvedLocation:
    """Resolve a city, neighborhood, or address string into coordinates using Nominatim."""
    query = city_query.strip()
    if not query:
        raise ValueError("City or location name cannot be empty.")

    with httpx.Client(timeout=timeout, headers=_headers(), follow_redirects=True) as client:
        resp = client.get(
            NOMINATIM_SEARCH_URL,
            params={"q": query, "format": "jsonv2", "addressdetails": 1, "limit": 1},
        )
        resp.raise_for_status()
        results = resp.json()

    if not results:
        raise ValueError(f"Could not geocode location: '{city_query}'.")

    top = results[0]
    addr = top.get("address", {})
    city = (
        addr.get("city")
        or addr.get("town")
        or addr.get("village")
        or addr.get("suburb")
        or addr.get("county")
        or query
    )
    state = addr.get("state")
    country = addr.get("country")
    return ResolvedLocation(
        display_name=top.get("display_name") or query,
        latitude=float(top["lat"]),
        longitude=float(top["lon"]),
        city=city,
        state=state,
        country=country,
        source="nominatim_geocode",
    )


def reverse_geocode(
    latitude: float, longitude: float, timeout: float = 10.0
) -> ResolvedLocation:
    """Reverse-geocode coordinates into a readable location name when possible."""
    fallback_name = f"{latitude:.5f}, {longitude:.5f}"
    try:
        with httpx.Client(
            timeout=timeout, headers=_headers(), follow_redirects=True
        ) as client:
            resp = client.get(
                NOMINATIM_REVERSE_URL,
                params={
                    "lat": latitude,
                    "lon": longitude,
                    "format": "jsonv2",
                    "addressdetails": 1,
                },
            )
            resp.raise_for_status()
            data = resp.json()
        addr = data.get("address", {})
        city = (
            addr.get("city")
            or addr.get("town")
            or addr.get("village")
            or addr.get("suburb")
            or addr.get("county")
        )
        state = addr.get("state")
        country = addr.get("country")
        parts = [p for p in (city, state, country) if p]
        display = ", ".join(parts) if parts else (data.get("display_name") or fallback_name)
        return ResolvedLocation(
            display_name=display,
            latitude=latitude,
            longitude=longitude,
            city=city,
            state=state,
            country=country,
            source="coordinates",
        )
    except Exception:  # noqa: BLE001
        return ResolvedLocation(
            display_name=fallback_name,
            latitude=latitude,
            longitude=longitude,
            source="coordinates",
        )


def resolve_location(location_input: LocationInput) -> ResolvedLocation:
    """Resolve user-supplied LocationInput into normalized ResolvedLocation."""
    if location_input.mode == LocationMode.LIVE_IP:
        return detect_live_ip_location()

    if location_input.mode == LocationMode.COORDINATES:
        if location_input.latitude is None or location_input.longitude is None:
            raise ValueError(
                "Latitude and longitude are required when mode is 'coordinates'."
            )
        if not (-90.0 <= location_input.latitude <= 90.0):
            raise ValueError("Latitude must be between -90 and 90.")
        if not (-180.0 <= location_input.longitude <= 180.0):
            raise ValueError("Longitude must be between -180 and 180.")
        return reverse_geocode(location_input.latitude, location_input.longitude)

    if not location_input.city:
        raise ValueError("City or area name is required when mode is 'city'.")
    return geocode_city(location_input.city)
