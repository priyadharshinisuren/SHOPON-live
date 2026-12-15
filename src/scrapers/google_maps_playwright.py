"""Google Maps Playwright scraper backend."""

from __future__ import annotations

import asyncio
import concurrent.futures
import re
import time
from typing import Optional
from urllib.parse import quote_plus

from src.models import BusinessRecord, CategoryQueryPlan, ResolvedLocation
from src.scrapers.base import (
    BaseScraper,
    clean_text,
    normalize_url,
    parse_coords_from_maps_url,
    radius_to_maps_zoom,
)


def _parse_rating_and_reviews(text: str) -> tuple[Optional[float], Optional[int]]:
    if not text:
        return None, None
    rating_match = re.search(r"(\d(?:\.\d)?)", text)
    rating = float(rating_match.group(1)) if rating_match else None
    if rating is not None and not (0.0 <= rating <= 5.0):
        rating = None

    rev_match = re.search(r"\(([\d,]+)\)", text)
    reviews = int(rev_match.group(1).replace(",", "")) if rev_match else None
    return rating, reviews


def _dismiss_google_consent(page) -> None:
    """Dismiss Google consent banner if it intercepts navigation."""
    selectors = [
        'button:has-text("Accept all")',
        'button:has-text("Reject all")',
        'button:has-text("I agree")',
        'form[action*="consent"] button',
    ]
    for selector in selectors:
        try:
            btn = page.locator(selector).first
            if btn.is_visible(timeout=1200):
                btn.click(timeout=2000)
                page.wait_for_timeout(800)
                return
        except Exception:  # noqa: BLE001
            continue


def _extract_detail_pane(page, category: str, fallback_url: str) -> Optional[BusinessRecord]:
    """Extract full business details from an open Google Maps place panel."""
    try:
        title_loc = page.locator("h1.DUwDvf").first
        title_loc.wait_for(state="visible", timeout=5000)
        name = clean_text(title_loc.inner_text(), default="")
    except Exception:  # noqa: BLE001
        return None

    if not name:
        return None

    # Rating & review count
    rating: Optional[float] = None
    review_count: Optional[int] = None
    try:
        rating_el = page.locator("div.F7nice").first
        if rating_el.is_visible(timeout=1000):
            rating_text = rating_el.inner_text()
            rating, review_count = _parse_rating_and_reviews(rating_text)
    except Exception:  # noqa: BLE001
        pass

    # Address
    address = "N/A"
    for sel in ('button[data-item-id="address"]', '[data-item-id="address"]'):
        try:
            loc = page.locator(sel).first
            if loc.is_visible(timeout=700):
                raw = loc.get_attribute("aria-label") or loc.inner_text()
                raw = re.sub(r"^Address:\s*", "", raw, flags=re.IGNORECASE)
                address = clean_text(raw)
                break
        except Exception:  # noqa: BLE001
            continue

    # Phone
    phone = "N/A"
    for sel in ('button[data-item-id^="phone:"]', '[data-tooltip="Copy phone number"]'):
        try:
            loc = page.locator(sel).first
            if loc.is_visible(timeout=700):
                raw = loc.get_attribute("aria-label") or loc.inner_text()
                raw = re.sub(r"^Phone:\s*", "", raw, flags=re.IGNORECASE)
                phone = clean_text(raw)
                break
        except Exception:  # noqa: BLE001
            continue

    # Website
    website = "N/A"
    for sel in ('a[data-item-id="authority"]', 'a[aria-label^="Website:"]'):
        try:
            loc = page.locator(sel).first
            if loc.is_visible(timeout=700):
                href = loc.get_attribute("href") or ""
                if href:
                    website = normalize_url(href)
                    break
        except Exception:  # noqa: BLE001
            continue

    # Opening hours
    opening_hours = "N/A"
    for sel in (
        'div[aria-label*="Hours"]',
        'button[data-item-id="oh"]',
        'span.ZDu9vd',
    ):
        try:
            loc = page.locator(sel).first
            if loc.is_visible(timeout=500):
                raw = loc.get_attribute("aria-label") or loc.inner_text()
                opening_hours = clean_text(raw)
                if opening_hours != "N/A":
                    break
        except Exception:  # noqa: BLE001
            continue

    current_url = page.url or fallback_url
    lat, lon = parse_coords_from_maps_url(current_url)

    return BusinessRecord(
        business_name=name,
        category=category,
        address=address,
        phone=phone,
        website=website,
        rating=rating,
        review_count=review_count,
        latitude=lat,
        longitude=lon,
        opening_hours=opening_hours,
        source="Google Maps (Playwright)",
        maps_url=current_url,
    )


def _scrape_sync(
    plan: CategoryQueryPlan,
    location: ResolvedLocation,
    radius_km: float,
    max_results: int,
    headless: bool,
) -> list[BusinessRecord]:
    from playwright.sync_api import sync_playwright

    zoom = radius_to_maps_zoom(radius_km)
    search_term = plan.search_terms[0] if plan.search_terms else plan.category
    area_hint = location.city or location.display_name
    query = f"{search_term} in {area_hint}" if area_hint else search_term
    search_url = (
        f"https://www.google.com/maps/search/{quote_plus(query)}"
        f"/@{location.latitude},{location.longitude},{zoom}z?hl=en"
    )

    records: list[BusinessRecord] = []
    seen_urls: set[str] = set()

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=headless,
            args=["--disable-blink-features=AutomationControlled"],
        )
        try:
            context = browser.new_context(
                locale="en-US",
                viewport={"width": 1366, "height": 900},
                geolocation={
                    "latitude": location.latitude,
                    "longitude": location.longitude,
                },
                permissions=["geolocation"],
            )
            page = context.new_page()
            page.goto(search_url, wait_until="domcontentloaded", timeout=35000)
            _dismiss_google_consent(page)

            # Wait for either results feed or single-place detail pane
            try:
                page.wait_for_selector(
                    'div[role="feed"], h1.DUwDvf', timeout=15000
                )
            except Exception:  # noqa: BLE001
                return []

            # Single-result redirect case
            if page.locator('div[role="feed"]').count() == 0:
                single = _extract_detail_pane(page, plan.category, search_url)
                return [single] if single else []

            feed = page.locator('div[role="feed"]').first
            place_links: list[str] = []
            stagnant_scrolls = 0

            for _ in range(18):
                anchors = page.locator('div[role="feed"] a.hfpxzc')
                count = anchors.count()
                for idx in range(count):
                    try:
                        href = anchors.nth(idx).get_attribute("href")
                        if href and href not in seen_urls:
                            seen_urls.add(href)
                            place_links.append(href)
                    except Exception:  # noqa: BLE001
                        continue
                    if len(place_links) >= max_results:
                        break

                if len(place_links) >= max_results:
                    break

                end_banner = page.locator("text=You've reached the end of the list")
                if end_banner.count() > 0:
                    break

                prev_count = count
                feed.evaluate("el => el.scrollBy(0, el.scrollHeight)")
                time.sleep(1.1)
                new_count = page.locator('div[role="feed"] a.hfpxzc').count()
                if new_count == prev_count:
                    stagnant_scrolls += 1
                    if stagnant_scrolls >= 3:
                        break
                else:
                    stagnant_scrolls = 0

            # Visit each collected place URL for clean structured fields
            for link in place_links[:max_results]:
                try:
                    page.goto(link, wait_until="domcontentloaded", timeout=20000)
                    rec = _extract_detail_pane(page, plan.category, link)
                    if rec:
                        records.append(rec)
                    time.sleep(0.35)
                except Exception:  # noqa: BLE001
                    continue
        finally:
            browser.close()

    return records


class GoogleMapsPlaywrightScraper(BaseScraper):
    """Scrapes Google Maps listings directly using Playwright Chromium."""

    name = "Google Maps (Playwright)"

    def scrape(
        self,
        plan: CategoryQueryPlan,
        location: ResolvedLocation,
        radius_km: float,
        max_results: int,
        headless: bool = True,
    ) -> list[BusinessRecord]:
        # Run sync Playwright in a clean worker thread if an event loop is active (e.g. Streamlit)
        try:
            asyncio.get_running_loop()
            in_async_loop = True
        except RuntimeError:
            in_async_loop = False

        if in_async_loop:
            with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                future = pool.submit(
                    _scrape_sync, plan, location, radius_km, max_results, headless
                )
                return future.result(timeout=180)
        return _scrape_sync(plan, location, radius_km, max_results, headless)
