"""Structured JSON, CSV, and styled Excel (.xlsx) exporters + CSV/JSON->Excel converter."""

from __future__ import annotations

import csv
import json
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from src.models import BusinessRecord, ResolvedLocation

EXPORT_COLUMNS = [
    "Business Name",
    "Category",
    "Address",
    "Phone",
    "Website",
    "Phone/Website",
    "Rating",
    "Reviews",
    "Latitude",
    "Longitude",
    "Opening Hours",
    "Source",
    "Maps URL",
]


def _records_to_rows(businesses: list[BusinessRecord]) -> list[dict[str, Any]]:
    return [biz.to_export_dict() for biz in businesses]


def export_to_json(
    businesses: list[BusinessRecord],
    output_path: str | Path,
    location: Optional[ResolvedLocation] = None,
) -> Path:
    """Write business records and metadata to a structured JSON file."""
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "total_records": len(businesses),
        "location": location.model_dump() if location else None,
        "businesses": _records_to_rows(businesses),
    }
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return path


def export_to_csv(businesses: list[BusinessRecord], output_path: str | Path) -> Path:
    """Write business records to a UTF-8-SIG CSV file (opens cleanly in Excel)."""
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = _records_to_rows(businesses)
    with path.open("w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.DictWriter(handle, fieldnames=EXPORT_COLUMNS)
        writer.writeheader()
        for row in rows:
            writer.writerow(row)
    return path


def _style_worksheet(ws, headers: list[str], rows: list[dict[str, Any]]) -> None:
    header_fill = PatternFill(start_color="1A365D", end_color="1A365D", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=11)
    zebra_fill = PatternFill(start_color="F7FAFC", end_color="F7FAFC", fill_type="solid")
    link_font = Font(color="1D4ED8", underline="single")

    ws.freeze_panes = "A2"
    if headers:
        ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{max(len(rows) + 1, 1)}"

    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[1].height = 24

    url_cols = {
        idx + 1
        for idx, col in enumerate(headers)
        if col in ("Website", "Maps URL")
    }

    for row_idx in range(2, len(rows) + 2):
        is_even = row_idx % 2 == 0
        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=row_idx, column=col_idx)
            cell.alignment = Alignment(vertical="center", wrap_text=False)
            if is_even:
                cell.fill = zebra_fill
            if (
                col_idx in url_cols
                and isinstance(cell.value, str)
                and cell.value.startswith(("http://", "https://"))
            ):
                cell.hyperlink = cell.value
                cell.font = link_font

    for col_idx, col_name in enumerate(headers, start=1):
        sample_values = [str(col_name)] + [
            str(r.get(col_name, "") or "") for r in rows[:200]
        ]
        max_len = max((len(v) for v in sample_values), default=10)
        ws.column_dimensions[get_column_letter(col_idx)].width = min(
            max(max_len + 3, 12), 48
        )


def _has_value(val: Any) -> bool:
    if val is None:
        return False
    s = str(val).strip()
    return bool(s) and s.lower() not in ("n/a", "nan", "none")


def _write_rows_to_excel(
    headers: list[str],
    rows: list[dict[str, Any]],
    output_path: str | Path,
    location: Optional[ResolvedLocation] = None,
) -> Path:
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)

    wb = Workbook()
    ws_data = wb.active
    ws_data.title = "Businesses"

    ws_data.append(headers)
    for row in rows:
        ws_data.append(["" if row.get(h) is None else row.get(h, "") for h in headers])
    _style_worksheet(ws_data, headers, rows)

    if "Category" in headers and rows:
        ws_summary = wb.create_sheet(title="Category Summary")
        grouped: dict[str, list[dict[str, Any]]] = {}
        for row in rows:
            cat = str(row.get("Category", "") or "Uncategorized")
            grouped.setdefault(cat, []).append(row)

        summary_headers = [
            "Category",
            "Total Businesses",
            "Avg Rating",
            "With Phone",
            "With Website",
        ]
        summary_rows: list[dict[str, Any]] = []
        for cat, items in grouped.items():
            ratings: list[float] = []
            for item in items:
                raw_rating = item.get("Rating")
                if _has_value(raw_rating):
                    try:
                        ratings.append(float(raw_rating))
                    except (TypeError, ValueError):
                        pass
            summary_rows.append(
                {
                    "Category": cat,
                    "Total Businesses": len(items),
                    "Avg Rating": round(sum(ratings) / len(ratings), 2) if ratings else "",
                    "With Phone": sum(1 for item in items if _has_value(item.get("Phone"))),
                    "With Website": sum(1 for item in items if _has_value(item.get("Website"))),
                }
            )
        ws_summary.append(summary_headers)
        for s_row in summary_rows:
            ws_summary.append([s_row[h] for h in summary_headers])
        _style_worksheet(ws_summary, summary_headers, summary_rows)

    if location:
        ws_meta = wb.create_sheet(title="Search Info")
        meta_headers = ["Field", "Value"]
        meta_rows = [
            {"Field": "Resolved Location", "Value": location.display_name},
            {"Field": "Latitude", "Value": location.latitude},
            {"Field": "Longitude", "Value": location.longitude},
            {"Field": "Location Source", "Value": location.source},
            {"Field": "Total Results", "Value": len(rows)},
            {"Field": "Generated At", "Value": datetime.now().isoformat(timespec="seconds")},
        ]
        ws_meta.append(meta_headers)
        for m_row in meta_rows:
            ws_meta.append([m_row[h] for h in meta_headers])
        _style_worksheet(ws_meta, meta_headers, meta_rows)

    wb.save(path)
    return path


def export_to_excel(
    businesses: list[BusinessRecord],
    output_path: str | Path,
    location: Optional[ResolvedLocation] = None,
) -> Path:
    """Export business records to a formatted multi-sheet Excel (.xlsx) workbook."""
    rows = _records_to_rows(businesses)
    return _write_rows_to_excel(EXPORT_COLUMNS, rows, output_path, location=location)


def export_all_formats(
    businesses: list[BusinessRecord],
    output_dir: str | Path,
    formats: list[str],
    prefix: str = "businesses",
    location: Optional[ResolvedLocation] = None,
) -> dict[str, str]:
    """Export scraped businesses to all requested formats (csv, json, xlsx)."""
    out_dir = Path(output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    base_name = f"{prefix}_{stamp}"

    exported: dict[str, str] = {}
    norm_formats = {fmt.strip().lower() for fmt in formats}

    if "json" in norm_formats:
        exported["json"] = str(
            export_to_json(businesses, out_dir / f"{base_name}.json", location=location)
        )
    if "csv" in norm_formats:
        exported["csv"] = str(export_to_csv(businesses, out_dir / f"{base_name}.csv"))
    if "xlsx" in norm_formats or "excel" in norm_formats:
        exported["xlsx"] = str(
            export_to_excel(businesses, out_dir / f"{base_name}.xlsx", location=location)
        )
    return exported


def convert_file_to_excel(
    input_path: str | Path,
    output_path: Optional[str | Path] = None,
) -> Path:
    """Convert an existing CSV or JSON business export file into a formatted Excel workbook."""
    src = Path(input_path)
    if not src.exists():
        raise FileNotFoundError(f"Input file not found: {src}")

    suffix = src.suffix.lower()
    location: Optional[ResolvedLocation] = None
    rows: list[dict[str, Any]] = []
    headers: list[str] = []

    if suffix == ".csv":
        with src.open("r", newline="", encoding="utf-8-sig") as handle:
            reader = csv.DictReader(handle)
            headers = list(reader.fieldnames or [])
            rows = [dict(r) for r in reader]
    elif suffix == ".json":
        raw = json.loads(src.read_text(encoding="utf-8"))
        if isinstance(raw, dict) and "businesses" in raw:
            rows = list(raw["businesses"])
            if isinstance(raw.get("location"), dict):
                location = ResolvedLocation(**raw["location"])
        elif isinstance(raw, list):
            rows = [dict(item) for item in raw if isinstance(item, dict)]
        else:
            raise ValueError(
                "Unsupported JSON structure; expected a list or {'businesses': [...]}."
            )
        headers = list(dict.fromkeys(k for r in rows for k in r.keys()))
    else:
        raise ValueError(
            f"Unsupported file type '{suffix}'. Provide a .csv or .json file."
        )

    if not headers:
        headers = list(EXPORT_COLUMNS)

    target = Path(output_path) if output_path else src.with_suffix(".xlsx")
    return _write_rows_to_excel(headers, rows, target, location=location)
