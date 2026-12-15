"""AI + deterministic query planner mapping business categories to search terms and OSM tags."""

from __future__ import annotations

import json
import re
from typing import Any

from src.config import get_settings
from src.models import CategoryQueryPlan, ResolvedLocation

# Rich dictionary of common local business categories -> search terms & OpenStreetMap tags
CATEGORY_KNOWLEDGE_BASE: dict[str, dict[str, Any]] = {
    "gym": {
        "aliases": ("gym", "gyms", "fitness", "fitness center", "fitness centre", "workout"),
        "search_terms": ["gyms", "fitness center"],
        "osm_tags": [
            {"leisure": "fitness_centre"},
            {"leisure": "sports_centre"},
            {"sport": "fitness"},
        ],
    },
    "jewellery": {
        "aliases": (
            "jewellery",
            "jewellery shop",
            "jewellery shops",
            "jewellery store",
            "jewelry",
            "jewelry shop",
            "jewelry store",
            "jeweler",
            "jewellers",
            "gold shop",
        ),
        "search_terms": ["jewellery shops", "jewelry store"],
        "osm_tags": [
            {"shop": "jewelry"},
            {"craft": "jeweller"},
        ],
    },
    "restaurant": {
        "aliases": ("restaurant", "restaurants", "dining", "eatery", "food"),
        "search_terms": ["restaurants"],
        "osm_tags": [
            {"amenity": "restaurant"},
            {"amenity": "fast_food"},
        ],
    },
    "cafe": {
        "aliases": ("cafe", "cafes", "coffee", "coffee shop", "coffee shops", "tea"),
        "search_terms": ["cafes", "coffee shop"],
        "osm_tags": [
            {"amenity": "cafe"},
            {"shop": "coffee"},
        ],
    },
    "bakery": {
        "aliases": ("bakery", "bakeries", "cake shop", "pastry"),
        "search_terms": ["bakery", "cake shop"],
        "osm_tags": [{"shop": "bakery"}, {"shop": "pastry"}],
    },
    "pharmacy": {
        "aliases": ("pharmacy", "pharmacies", "chemist", "medical store", "drugstore"),
        "search_terms": ["pharmacy", "medical store"],
        "osm_tags": [{"amenity": "pharmacy"}, {"shop": "chemist"}],
    },
    "hospital": {
        "aliases": ("hospital", "hospitals", "clinic", "clinics", "healthcare"),
        "search_terms": ["hospital", "clinic"],
        "osm_tags": [{"amenity": "hospital"}, {"amenity": "clinic"}],
    },
    "dentist": {
        "aliases": ("dentist", "dentists", "dental clinic"),
        "search_terms": ["dentist", "dental clinic"],
        "osm_tags": [{"amenity": "dentist"}],
    },
    "salon": {
        "aliases": ("salon", "salons", "hair salon", "beauty parlour", "beauty parlor", "spa", "barber"),
        "search_terms": ["beauty salon", "hair salon"],
        "osm_tags": [
            {"shop": "hairdresser"},
            {"shop": "beauty"},
            {"leisure": "spa"},
        ],
    },
    "hotel": {
        "aliases": ("hotel", "hotels", "resort", "lodging", "guest house"),
        "search_terms": ["hotels"],
        "osm_tags": [
            {"tourism": "hotel"},
            {"tourism": "guest_house"},
            {"tourism": "motel"},
        ],
    },
    "supermarket": {
        "aliases": ("supermarket", "supermarkets", "grocery", "grocery store", "kirana", "mart"),
        "search_terms": ["supermarket", "grocery store"],
        "osm_tags": [{"shop": "supermarket"}, {"shop": "convenience"}],
    },
    "bank": {
        "aliases": ("bank", "banks", "atm"),
        "search_terms": ["banks"],
        "osm_tags": [{"amenity": "bank"}, {"amenity": "atm"}],
    },
    "electronics": {
        "aliases": ("electronics", "electronics store", "mobile shop", "computer store"),
        "search_terms": ["electronics store"],
        "osm_tags": [{"shop": "electronics"}, {"shop": "mobile_phone"}, {"shop": "computer"}],
    },
    "clothing": {
        "aliases": ("clothing", "clothing store", "boutique", "fashion", "apparel", "garments"),
        "search_terms": ["clothing store", "boutique"],
        "osm_tags": [{"shop": "clothes"}, {"shop": "boutique"}],
    },
    "car_repair": {
        "aliases": ("car repair", "auto repair", "mechanic", "garage", "service center"),
        "search_terms": ["car repair", "auto mechanic"],
        "osm_tags": [{"shop": "car_repair"}],
    },
    "real_estate": {
        "aliases": ("real estate", "property dealer", "realtor", "real estate agency"),
        "search_terms": ["real estate agency"],
        "osm_tags": [{"office": "estate_agent"}],
    },
    "pet_shop": {
        "aliases": ("pet shop", "pet store", "vet", "veterinary"),
        "search_terms": ["pet shop", "veterinary clinic"],
        "osm_tags": [{"shop": "pet"}, {"amenity": "veterinary"}],
    },
    "bookstore": {
        "aliases": ("bookstore", "book shop", "books", "stationery"),
        "search_terms": ["bookstore", "stationery"],
        "osm_tags": [{"shop": "books"}, {"shop": "stationery"}],
    },
    "bar": {
        "aliases": ("bar", "bars", "pub", "pubs", "nightclub", "brewery"),
        "search_terms": ["bars", "pubs"],
        "osm_tags": [{"amenity": "bar"}, {"amenity": "pub"}],
    },
}


def _match_known_category(category: str) -> CategoryQueryPlan | None:
    norm = re.sub(r"\s+", " ", category.strip().lower())
    for entry in CATEGORY_KNOWLEDGE_BASE.values():
        if norm in entry["aliases"]:
            return CategoryQueryPlan(
                category=category,
                search_terms=list(entry["search_terms"]),
                osm_tags=list(entry["osm_tags"]),
            )
    # Partial keyword match
    for entry in CATEGORY_KNOWLEDGE_BASE.values():
        if any(alias in norm or norm in alias for alias in entry["aliases"]):
            return CategoryQueryPlan(
                category=category,
                search_terms=[category.strip(), *entry["search_terms"][:1]],
                osm_tags=list(entry["osm_tags"]),
            )
    return None


def _build_deterministic_plan(category: str) -> CategoryQueryPlan:
    matched = _match_known_category(category)
    if matched:
        return matched

    cleaned = category.strip()
    slug = re.sub(r"[^a-z0-9]+", "_", cleaned.lower()).strip("_")
    # Generic fallback tags + name search
    osm_tags: list[dict[str, str]] = []
    if slug:
        osm_tags.append({"shop": slug})
        osm_tags.append({"amenity": slug})
    return CategoryQueryPlan(
        category=cleaned,
        search_terms=[cleaned],
        osm_tags=osm_tags,
    )


def _llm_plan_categories(
    categories: list[str], location: ResolvedLocation
) -> list[CategoryQueryPlan] | None:
    """Optionally enrich category plans with OpenAI or Gemini if API key is configured."""
    settings = get_settings()
    if not settings.has_llm:
        return None

    prompt = (
        "You are a local business search planner.\n"
        f"Target area: {location.display_name} ({location.latitude:.4f}, {location.longitude:.4f}).\n"
        f"Categories: {json.dumps(categories)}\n\n"
        "Return ONLY valid JSON array where each element has:\n"
        '- "category": exact category string from input\n'
        '- "search_terms": 1 to 2 concise Google Maps search phrases (e.g. ["gyms", "fitness center"])\n'
        '- "osm_tags": 1 to 3 OpenStreetMap key/value dicts (e.g. [{"leisure": "fitness_centre"}])\n'
    )

    raw_text = ""
    try:
        if settings.openai_api_key:
            from openai import OpenAI

            client = OpenAI(api_key=settings.openai_api_key)
            response = client.chat.completions.create(
                model=settings.openai_model,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.1,
            )
            raw_text = response.choices[0].message.content or ""
        elif settings.gemini_api_key:
            from google import genai

            client = genai.Client(api_key=settings.gemini_api_key)
            response = client.models.generate_content(
                model=settings.gemini_model,
                contents=prompt,
            )
            raw_text = response.text or ""
    except Exception:  # noqa: BLE001
        return None

    match = re.search(r"\[.*\]", raw_text, re.DOTALL)
    if not match:
        return None

    try:
        parsed = json.loads(match.group(0))
        plans: list[CategoryQueryPlan] = []
        by_cat = {
            str(item.get("category", "")).strip().lower(): item
            for item in parsed
            if isinstance(item, dict)
        }
        for cat in categories:
            item = by_cat.get(cat.strip().lower())
            base = _build_deterministic_plan(cat)
            if item:
                terms = [
                    str(t).strip()
                    for t in item.get("search_terms", [])
                    if str(t).strip()
                ][:2]
                tags = [
                    {str(k): str(v) for k, v in tag.items()}
                    for tag in item.get("osm_tags", [])
                    if isinstance(tag, dict) and tag
                ][:3]
                plans.append(
                    CategoryQueryPlan(
                        category=cat,
                        search_terms=terms or base.search_terms,
                        osm_tags=tags or base.osm_tags,
                    )
                )
            else:
                plans.append(base)
        return plans
    except Exception:  # noqa: BLE001
        return None


def plan_category_queries(
    categories: list[str], location: ResolvedLocation
) -> tuple[list[CategoryQueryPlan], str]:
    """Generate query plans for every category using LLM (if configured) or local planner."""
    llm_plans = _llm_plan_categories(categories, location)
    if llm_plans:
        return llm_plans, "llm"

    return [_build_deterministic_plan(cat) for cat in categories], "deterministic"
