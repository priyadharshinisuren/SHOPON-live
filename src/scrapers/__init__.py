"""Scraper backend registry."""

from src.scrapers.google_maps_playwright import GoogleMapsPlaywrightScraper
from src.scrapers.google_places import GooglePlacesScraper
from src.scrapers.openstreetmap import OpenStreetMapScraper
from src.scrapers.serpapi_scraper import SerpAPIScraper

__all__ = [
    "GoogleMapsPlaywrightScraper",
    "GooglePlacesScraper",
    "OpenStreetMapScraper",
    "SerpAPIScraper",
]
