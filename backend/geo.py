"""Geospatial helpers and global demo city presets for LifelineX."""

import math
from typing import Dict, List, Any

GLOBAL_PRESETS: List[Dict[str, Any]] = [
    {
        "id": "austin",
        "name": "Austin, TX (Flash Flood Corridor)",
        "short_name": "Austin, TX",
        "lat": 30.2672,
        "lon": -97.7431,
        "emergency_number": "911",
        "default_lang": "en",
    },
    {
        "id": "miami",
        "name": "Miami Beach, FL (Coastal & Heat)",
        "short_name": "Miami, FL",
        "lat": 25.7907,
        "lon": -80.1300,
        "emergency_number": "911",
        "default_lang": "en",
    },
    {
        "id": "london",
        "name": "London, UK (Thames Flood Zone)",
        "short_name": "London, UK",
        "lat": 51.5072,
        "lon": -0.1276,
        "emergency_number": "999",
        "default_lang": "en",
    },
    {
        "id": "mumbai",
        "name": "Mumbai, India (Coastal Surge)",
        "short_name": "Mumbai, India",
        "lat": 19.0760,
        "lon": 72.8777,
        "emergency_number": "112",
        "default_lang": "en",
    },
    {
        "id": "phoenix",
        "name": "Phoenix, AZ (Extreme Heatwave)",
        "short_name": "Phoenix, AZ",
        "lat": 33.4484,
        "lon": -112.0740,
        "emergency_number": "911",
        "default_lang": "en",
    },
]


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def compass_bearing(lat1: float, lon1: float, lat2: float, lon2: float) -> Dict[str, Any]:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    x = math.sin(dl) * math.cos(p2)
    y = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    deg = (math.degrees(math.atan2(x, y)) + 360) % 360
    dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
    idx = int((deg + 22.5) // 45) % 8
    return {"degrees": round(deg), "cardinal": dirs[idx]}


def offset_coords(lat: float, lon: float, dist_km: float, bearing_deg: float) -> Dict[str, float]:
    """Return coordinates offset from (lat, lon) by dist_km along bearing_deg."""
    r = 6371.0
    brng = math.radians(bearing_deg)
    p1 = math.radians(lat)
    l1 = math.radians(lon)
    d = dist_km / r
    p2 = math.asin(math.sin(p1) * math.cos(d) + math.cos(p1) * math.sin(d) * math.cos(brng))
    l2 = l1 + math.atan2(
        math.sin(brng) * math.sin(d) * math.cos(p1),
        math.cos(d) - math.sin(p1) * math.sin(p2),
    )
    return {"lat": round(math.degrees(p2), 6), "lon": round(math.degrees(l2), 6)}
