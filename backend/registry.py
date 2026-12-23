"""Seeded global resident/senior profiles and priority scoring for LifelineX."""

from typing import Dict, List, Any
from .geo import offset_coords


def seed_zone_residents(center_lat: float, center_lon: float, city_short: str) -> List[Dict[str, Any]]:
    """Create realistic nearby residents/seniors inside a 3.0 km radius for instant demoing."""
    templates = [
        {
            "id": "res-maya",
            "name": "Maya Patel",
            "phone": "+1-555-0102",
            "language": "en",
            "tags": ["elderly", "living_alone"],
            "address_note": f"Ground-floor apt near {city_short} Riverfront",
            "dist_km": 0.45,
            "bearing": 35,
            "is_simulated": True,
        },
        {
            "id": "res-carlos",
            "name": "Carlos Mendez",
            "phone": "+1-555-0148",
            "language": "es",
            "tags": ["family", "wheelchair"],
            "address_note": f"Oak Ave duplex, {city_short}",
            "dist_km": 0.9,
            "bearing": 140,
            "is_simulated": True,
        },
        {
            "id": "res-sunita",
            "name": "Sunita Deshmukh",
            "phone": "+91-98765-00112",
            "language": "hi",
            "tags": ["elderly", "medical_oxygen"],
            "address_note": f"Low-lying block B, {city_short}",
            "dist_km": 1.35,
            "bearing": 245,
            "is_simulated": True,
        },
        {
            "id": "res-david",
            "name": "David Chen",
            "phone": "+1-555-0194",
            "language": "en",
            "tags": ["tourist"],
            "address_note": f"Riverside Inn, 3rd floor, {city_short}",
            "dist_km": 2.1,
            "bearing": 310,
            "is_simulated": True,
        },
        {
            "id": "res-outside",
            "name": "Elena Brooks (Out of Zone)",
            "phone": "+1-555-0177",
            "language": "en",
            "tags": ["resident"],
            "address_note": f"Suburb ridge (5.2 km away)",
            "dist_km": 5.2,
            "bearing": 70,
            "is_simulated": True,
        },
    ]
    out: List[Dict[str, Any]] = []
    for tpl in templates:
        coords = offset_coords(center_lat, center_lon, tpl["dist_km"], tpl["bearing"])
        out.append({**tpl, **coords})
    return out


def compute_priority_score(call_record: Dict[str, Any], hazard_score: int = 50) -> int:
    """Transparent 0–100 priority score for the AI-ranked dispatch queue."""
    status = call_record.get("status", "idle")
    if status == "safe":
        return 0

    base = 20
    triage = call_record.get("triage") or {}
    sev = triage.get("severity")
    if sev == "CRITICAL":
        base = 75
    elif status == "no_answer":
        base = 65  # Welfare check needed immediately
    elif sev == "WARNING":
        base = 50
    elif status == "calling":
        base = 35

    tags = call_record.get("tags") or []
    vuln_bonus = 0
    if "elderly" in tags:
        vuln_bonus += 8
    if "wheelchair" in tags or "medical_oxygen" in tags:
        vuln_bonus += 10
    if "living_alone" in tags:
        vuln_bonus += 6
    if triage.get("mobility_issue"):
        vuln_bonus += 6

    people_bonus = min(10, max(0, int(triage.get("people_at_risk") or 1) - 1) * 3)
    env_bonus = int(hazard_score * 0.08)

    return min(100, base + vuln_bonus + people_bonus + env_bonus)
