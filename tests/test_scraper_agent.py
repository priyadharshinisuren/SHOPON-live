"""Automated tests for the Location-Based Business Data Scraper Agent."""

from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import patch

import openpyxl
import pytest

from src.agent import run_scraper_agent
from src.exporters import (
    EXPORT_COLUMNS,
    convert_file_to_excel,
    export_to_csv,
    export_to_excel,
    export_to_json,
)
from src.location import haversine_km, resolve_location
from src.models import (
    BusinessRecord,
    CategoryQueryPlan,
    LocationInput,
    LocationMode,
    ResolvedLocation,
    ScrapeRequest,
    ScrapeSource,
)
from src.planner import plan_category_queries
from src.scrapers.base import (
    deduplicate_businesses,
    normalize_url,
    parse_coords_from_maps_url,
)
from src.scrapers.openstreetmap import OpenStreetMapScraper


def test_haversine_km():
    # Bengaluru to nearby point (~0 km when identical)
    assert haversine_km(12.9716, 77.5946, 12.9716, 77.5946) == pytest.approx(0.0, abs=1e-6)
    dist = haversine_km(12.9716, 77.5946, 12.9784, 77.6408)
    assert 4.5 < dist < 5.5


def test_location_validation_errors():
    with pytest.raises(ValueError, match="City"):
        resolve_location(LocationInput(mode=LocationMode.CITY, city=""))
    with pytest.raises(ValueError, match="Latitude and longitude"):
        resolve_location(LocationInput(mode=LocationMode.COORDINATES))
    with pytest.raises(ValueError, match="between -90 and 90"):
        resolve_location(
            LocationInput(mode=LocationMode.COORDINATES, latitude=120.0, longitude=77.0)
        )


def test_planner_known_and_custom_categories():
    loc = ResolvedLocation(
        display_name="Bengaluru, India", latitude=12.9716, longitude=77.5946, city="Bengaluru"
    )
    plans, mode = plan_category_queries(
        ["gyms", "jewellery shops", "restaurants", "organic yoga studio"], loc
    )
    assert mode in ("deterministic", "llm")
    assert len(plans) == 4
    assert any("fitness" in str(t) for t in plans[0].osm_tags)
    assert any("jewelry" in str(t) for t in plans[1].osm_tags)
    assert any("restaurant" in str(t) for t in plans[2].osm_tags)
    assert plans[3].search_terms == ["organic yoga studio"]


def test_url_and_maps_coord_parsing():
    assert normalize_url("example.com") == "https://example.com"
    assert normalize_url(None) == "N/A"
    lat, lon = parse_coords_from_maps_url(
        "https://www.google.com/maps/place/Test/@12.9716,77.5946,17z/data=!3d12.9721!4d77.5952"
    )
    assert lat == pytest.approx(12.9721)
    assert lon == pytest.approx(77.5952)


def test_deduplicate_merges_richer_fields():
    r1 = BusinessRecord(
        business_name="Gold Palace",
        category="jewellery shops",
        address="100 MG Road",
        phone="N/A",
        website="N/A",
        rating=4.5,
    )
    r2 = BusinessRecord(
        business_name="Gold Palace",
        category="jewellery shops",
        address="100 MG Road",
        phone="+91-80-12345678",
        website="https://goldpalace.example",
        rating=None,
    )
    deduped = deduplicate_businesses([r1, r2])
    assert len(deduped) == 1
    assert deduped[0].phone == "+91-80-12345678"
    assert deduped[0].website == "https://goldpalace.example"
    assert deduped[0].rating == 4.5


def test_osm_scraper_parses_overpass_elements():
    mock_payload = {
        "elements": [
            {
                "type": "node",
                "id": 101,
                "lat": 12.9720,
                "lon": 77.5950,
                "tags": {
                    "name": "Iron Core Gym",
                    "leisure": "fitness_centre",
                    "addr:street": "Church Street",
                    "addr:city": "Bengaluru",
                    "phone": "+91 80 2222 3333",
                    "website": "ironcore.example",
                    "opening_hours": "Mo-Su 06:00-22:00",
                },
            }
        ]
    }
    loc = ResolvedLocation(
        display_name="Bengaluru", latitude=12.9716, longitude=77.5946, city="Bengaluru"
    )
    plan = CategoryQueryPlan(
        category="gyms",
        search_terms=["gyms"],
        osm_tags=[{"leisure": "fitness_centre"}],
    )

    class MockResp:
        def raise_for_status(self):
            return None

        def json(self):
            return mock_payload

    with patch("src.scrapers.openstreetmap.httpx.Client.post", return_value=MockResp()):
        records = OpenStreetMapScraper().scrape(plan, loc, radius_km=5.0, max_results=10)

    assert len(records) == 1
    assert records[0].business_name == "Iron Core Gym"
    assert records[0].address == "Church Street, Bengaluru"
    assert records[0].website == "https://ironcore.example"
    assert records[0].phone == "+91 80 2222 3333"


def test_exporters_and_excel_converter(tmp_path: Path):
    loc = ResolvedLocation(
        display_name="Bengaluru, India", latitude=12.9716, longitude=77.5946, city="Bengaluru"
    )
    businesses = [
        BusinessRecord(
            business_name="Aura Fitness",
            category="gyms",
            address="12 Indiranagar 100ft Rd",
            phone="+91-9900011122",
            website="https://aurafit.example",
            rating=4.7,
            review_count=128,
            latitude=12.978,
            longitude=77.640,
            source="Google Maps (Playwright)",
            maps_url="https://maps.google.com/?q=12.978,77.640",
        ),
        BusinessRecord(
            business_name="Nandi Jewels",
            category="jewellery shops",
            address="44 Commercial St",
            phone="+91-9900033344",
            website="N/A",
            rating=4.4,
            review_count=85,
            latitude=12.982,
            longitude=77.608,
            source="OpenStreetMap",
        ),
    ]

    csv_path = export_to_csv(businesses, tmp_path / "out.csv")
    json_path = export_to_json(businesses, tmp_path / "out.json", location=loc)
    xlsx_path = export_to_excel(businesses, tmp_path / "out.xlsx", location=loc)

    assert csv_path.exists()
    assert json_path.exists()
    assert xlsx_path.exists()

    parsed_json = json.loads(json_path.read_text(encoding="utf-8"))
    assert parsed_json["total_records"] == 2
    assert parsed_json["businesses"][0]["Business Name"] == "Aura Fitness"

    wb = openpyxl.load_workbook(xlsx_path)
    assert set(wb.sheetnames) == {"Businesses", "Category Summary", "Search Info"}
    ws = wb["Businesses"]
    headers = [ws.cell(row=1, column=i).value for i in range(1, len(EXPORT_COLUMNS) + 1)]
    assert headers == EXPORT_COLUMNS

    # Convert CSV & JSON back to Excel
    csv_xlsx = convert_file_to_excel(csv_path, tmp_path / "from_csv.xlsx")
    json_xlsx = convert_file_to_excel(json_path, tmp_path / "from_json.xlsx")
    assert csv_xlsx.exists()
    assert json_xlsx.exists()


def test_langgraph_agent_end_to_end(tmp_path: Path):
    loc = ResolvedLocation(
        display_name="Bengaluru, India", latitude=12.9716, longitude=77.5946, city="Bengaluru"
    )
    sample_records = [
        BusinessRecord(
            business_name="Spice Garden",
            category="restaurants",
            address="MG Road, Bengaluru",
            phone="+91-80-55551234",
            website="https://spicegarden.example",
            rating=4.6,
            latitude=12.975,
            longitude=77.605,
            source="OpenStreetMap",
        )
    ]

    req = ScrapeRequest(
        location=LocationInput(mode=LocationMode.CITY, city="Bengaluru", radius_km=5.0),
        categories=["restaurants"],
        max_results_per_category=10,
        source=ScrapeSource.OPENSTREETMAP,
        output_dir=str(tmp_path / "exports"),
        export_formats=["csv", "json", "xlsx"],
    )

    with (
        patch("src.agent.resolve_location", return_value=loc),
        patch("src.agent.OpenStreetMapScraper.scrape", return_value=sample_records),
    ):
        result = run_scraper_agent(req)

    assert result.resolved_location == loc
    assert len(result.businesses) == 1
    assert set(result.exported_files.keys()) == {"csv", "json", "xlsx"}
    for fpath in result.exported_files.values():
        assert Path(fpath).exists()
    assert "1 unique businesses" in result.summary
