"""LangGraph stateful agent orchestrating location resolution, query planning, scraping, and export."""

from __future__ import annotations

import re
from typing import Any, Callable, Optional, TypedDict

from langgraph.graph import END, START, StateGraph

from src.config import get_settings
from src.exporters import export_all_formats
from src.location import haversine_km, resolve_location
from src.models import (
    BusinessRecord,
    CategoryQueryPlan,
    ResolvedLocation,
    ScrapeRequest,
    ScrapeResult,
    ScrapeSource,
)
from src.planner import plan_category_queries
from src.scrapers import (
    GoogleMapsPlaywrightScraper,
    GooglePlacesScraper,
    OpenStreetMapScraper,
    SerpAPIScraper,
)
from src.scrapers.base import deduplicate_businesses

ProgressCallback = Callable[[str, float], None]


class AgentState(TypedDict):
    """State passed across LangGraph nodes."""

    request: ScrapeRequest
    resolved_location: Optional[ResolvedLocation]
    query_plans: list[CategoryQueryPlan]
    businesses: list[BusinessRecord]
    exported_files: dict[str, str]
    logs: list[str]
    warnings: list[str]
    summary: str
    progress_cb: Optional[ProgressCallback]


def _emit(state: AgentState, message: str, fraction: float) -> None:
    state["logs"].append(message)
    cb = state.get("progress_cb")
    if cb:
        try:
            cb(message, fraction)
        except Exception:  # noqa: BLE001
            pass


def _resolve_location_node(state: AgentState) -> dict[str, Any]:
    req = state["request"]
    _emit(state, f"Resolving location (mode={req.location.mode.value})...", 0.1)
    resolved = resolve_location(req.location)
    _emit(
        state,
        f"Location resolved: {resolved.display_name} ({resolved.latitude:.5f}, {resolved.longitude:.5f})",
        0.2,
    )
    return {"resolved_location": resolved}


def _plan_queries_node(state: AgentState) -> dict[str, Any]:
    req = state["request"]
    resolved = state["resolved_location"]
    assert resolved is not None
    plans, planner_mode = plan_category_queries(req.categories, resolved)
    _emit(
        state,
        f"Planned search queries for {len(plans)} categories using {planner_mode} planner.",
        0.3,
    )
    return {"query_plans": plans}


def _scrape_single_category(
    plan: CategoryQueryPlan,
    location: ResolvedLocation,
    req: ScrapeRequest,
    logs: list[str],
    warnings: list[str],
) -> list[BusinessRecord]:
    settings = get_settings()
    source = req.source

    if source == ScrapeSource.GOOGLE_PLACES_API:
        return GooglePlacesScraper().scrape(
            plan, location, req.location.radius_km, req.max_results_per_category, req.headless
        )
    if source == ScrapeSource.SERPAPI:
        return SerpAPIScraper().scrape(
            plan, location, req.location.radius_km, req.max_results_per_category, req.headless
        )
    if source == ScrapeSource.GOOGLE_MAPS_PLAYWRIGHT:
        return GoogleMapsPlaywrightScraper().scrape(
            plan, location, req.location.radius_km, req.max_results_per_category, req.headless
        )
    if source == ScrapeSource.OPENSTREETMAP:
        return OpenStreetMapScraper().scrape(
            plan, location, req.location.radius_km, req.max_results_per_category, req.headless
        )

    # AUTO mode: prefer configured commercial API -> Google Maps Playwright -> OpenStreetMap fallback
    if settings.google_places_api_key:
        try:
            records = GooglePlacesScraper().scrape(
                plan, location, req.location.radius_km, req.max_results_per_category, req.headless
            )
            if records:
                return records
        except Exception as exc:  # noqa: BLE001
            warnings.append(f"[{plan.category}] Google Places API fallback triggered: {exc}")

    if settings.serpapi_api_key:
        try:
            records = SerpAPIScraper().scrape(
                plan, location, req.location.radius_km, req.max_results_per_category, req.headless
            )
            if records:
                return records
        except Exception as exc:  # noqa: BLE001
            warnings.append(f"[{plan.category}] SerpAPI fallback triggered: {exc}")

    # Try free Google Maps Playwright scraper first
    try:
        pw_records = GoogleMapsPlaywrightScraper().scrape(
            plan, location, req.location.radius_km, req.max_results_per_category, req.headless
        )
        if pw_records:
            return pw_records
        logs.append(
            f"[{plan.category}] Google Maps returned 0 results; falling back to OpenStreetMap."
        )
    except Exception as exc:  # noqa: BLE001
        warnings.append(
            f"[{plan.category}] Google Maps Playwright failed ({exc}); falling back to OpenStreetMap."
        )

    # Reliable free fallback: OpenStreetMap Overpass API
    return OpenStreetMapScraper().scrape(
        plan, location, req.location.radius_km, req.max_results_per_category, req.headless
    )


def _scrape_categories_node(state: AgentState) -> dict[str, Any]:
    req = state["request"]
    resolved = state["resolved_location"]
    plans = state["query_plans"]
    assert resolved is not None

    all_records: list[BusinessRecord] = []
    total = max(len(plans), 1)
    for idx, plan in enumerate(plans, start=1):
        frac = 0.3 + 0.5 * (idx - 1) / total
        _emit(
            state,
            f"Scraping category '{plan.category}' ({idx}/{total}) via {req.source.value}...",
            frac,
        )
        try:
            records = _scrape_single_category(
                plan, resolved, req, state["logs"], state["warnings"]
            )
            all_records.extend(records)
            _emit(
                state,
                f"Collected {len(records)} raw listings for '{plan.category}'.",
                0.3 + 0.5 * idx / total,
            )
        except Exception as exc:  # noqa: BLE001
            msg = f"[{plan.category}] Scraping error: {exc}"
            state["warnings"].append(msg)
            _emit(state, msg, 0.3 + 0.5 * idx / total)

    return {"businesses": all_records}


def _deduplicate_and_filter_node(state: AgentState) -> dict[str, Any]:
    req = state["request"]
    resolved = state["resolved_location"]
    assert resolved is not None

    raw = state["businesses"]
    deduped = deduplicate_businesses(raw)

    # Keep businesses within generous radius tolerance (1.5x) when coordinates exist
    max_dist = req.location.radius_km * 1.5
    filtered: list[BusinessRecord] = []
    for rec in deduped:
        if rec.latitude is not None and rec.longitude is not None:
            dist = haversine_km(
                resolved.latitude, resolved.longitude, rec.latitude, rec.longitude
            )
            if dist <= max_dist:
                filtered.append(rec)
        else:
            filtered.append(rec)

    _emit(
        state,
        f"Deduplicated {len(raw)} -> {len(filtered)} unique businesses within {req.location.radius_km} km area.",
        0.88,
    )
    return {"businesses": filtered}


def _build_summary(
    businesses: list[BusinessRecord],
    location: ResolvedLocation,
    plans: list[CategoryQueryPlan],
) -> str:
    if not businesses:
        return (
            f"No businesses were found near {location.display_name} "
            f"for categories: {', '.join(p.category for p in plans)}."
        )

    counts: dict[str, int] = {}
    rated: list[float] = []
    with_phone = 0
    with_website = 0
    for biz in businesses:
        counts[biz.category] = counts.get(biz.category, 0) + 1
        if biz.rating is not None:
            rated.append(biz.rating)
        if biz.phone != "N/A":
            with_phone += 1
        if biz.website != "N/A":
            with_website += 1

    breakdown = ", ".join(f"{cat}: {cnt}" for cat, cnt in counts.items())
    avg_rating = f"{sum(rated) / len(rated):.2f}/5.0" if rated else "N/A"
    deterministic = (
        f"Found {len(businesses)} unique businesses near {location.display_name} "
        f"({breakdown}). Average rating: {avg_rating}. "
        f"Contact coverage: {with_phone} with phone, {with_website} with website."
    )

    settings = get_settings()
    if not settings.has_llm:
        return deterministic

    try:
        prompt = (
            "Write a crisp 2-sentence executive summary of these local business scraping results:\n"
            f"{deterministic}"
        )
        if settings.openai_api_key:
            from openai import OpenAI

            client = OpenAI(api_key=settings.openai_api_key)
            resp = client.chat.completions.create(
                model=settings.openai_model,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.2,
            )
            text = (resp.choices[0].message.content or "").strip()
            if text:
                return text
        elif settings.gemini_api_key:
            from google import genai

            client = genai.Client(api_key=settings.gemini_api_key)
            resp = client.models.generate_content(
                model=settings.gemini_model,
                contents=prompt,
            )
            text = (resp.text or "").strip()
            if text:
                return text
    except Exception:  # noqa: BLE001
        pass

    return deterministic


def _export_and_summarize_node(state: AgentState) -> dict[str, Any]:
    req = state["request"]
    resolved = state["resolved_location"]
    businesses = state["businesses"]
    plans = state["query_plans"]
    assert resolved is not None

    slug = re.sub(
        r"[^a-z0-9]+",
        "_",
        (resolved.city or resolved.display_name).lower(),
    ).strip("_")[:24] or "location"

    exported: dict[str, str] = {}
    if req.export_formats:
        exported = export_all_formats(
            businesses=businesses,
            output_dir=req.output_dir,
            formats=req.export_formats,
            prefix=f"businesses_{slug}",
            location=resolved,
        )

    summary = _build_summary(businesses, resolved, plans)
    _emit(state, "Exported results and completed agent workflow.", 1.0)
    return {"exported_files": exported, "summary": summary}


def build_scraper_graph():
    """Compile the LangGraph workflow for local business scraping."""
    graph = StateGraph(AgentState)
    graph.add_node("resolve_location", _resolve_location_node)
    graph.add_node("plan_queries", _plan_queries_node)
    graph.add_node("scrape_categories", _scrape_categories_node)
    graph.add_node("deduplicate_and_filter", _deduplicate_and_filter_node)
    graph.add_node("export_and_summarize", _export_and_summarize_node)

    graph.add_edge(START, "resolve_location")
    graph.add_edge("resolve_location", "plan_queries")
    graph.add_edge("plan_queries", "scrape_categories")
    graph.add_edge("scrape_categories", "deduplicate_and_filter")
    graph.add_edge("deduplicate_and_filter", "export_and_summarize")
    graph.add_edge("export_and_summarize", END)
    return graph.compile()


def run_scraper_agent(
    request: ScrapeRequest,
    progress_cb: Optional[ProgressCallback] = None,
) -> ScrapeResult:
    """Execute the full LangGraph business scraper agent and return ScrapeResult."""
    app = build_scraper_graph()
    initial_state: AgentState = {
        "request": request,
        "resolved_location": None,
        "query_plans": [],
        "businesses": [],
        "exported_files": {},
        "logs": [],
        "warnings": [],
        "summary": "",
        "progress_cb": progress_cb,
    }
    final_state = app.invoke(initial_state)
    return ScrapeResult(
        resolved_location=final_state["resolved_location"],
        query_plans=final_state["query_plans"],
        businesses=final_state["businesses"],
        exported_files=final_state["exported_files"],
        logs=final_state["logs"],
        warnings=final_state["warnings"],
        summary=final_state["summary"],
    )
