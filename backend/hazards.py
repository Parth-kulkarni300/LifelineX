"""
LifelineX — Live Multi-Hazard Intelligence Engine (Open-Meteo, zero API key needed)
Queries real-time Weather, River Flood Discharge, Air Quality, and Geocoding globally.
"""

from datetime import datetime, timezone
from typing import Dict, Any, List

import httpx

WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
FLOOD_URL = "https://flood-api.open-meteo.com/v1/flood"
AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"


def _clamp(val: float, lo: float = 0.0, hi: float = 100.0) -> int:
    return int(round(max(lo, min(hi, val))))


def _risk_level(score: int) -> str:
    if score >= 70:
        return "CRITICAL"
    if score >= 45:
        return "WARNING"
    if score >= 25:
        return "ELEVATED"
    return "LOW"


def _weather_label(code: int) -> str:
    if code == 0:
        return "Clear sky"
    if code in (1, 2, 3):
        return "Partly cloudy"
    if code in (45, 48):
        return "Foggy"
    if code in (51, 53, 55, 56, 57):
        return "Drizzle"
    if code in (61, 63, 65, 66, 67):
        return "Rain"
    if code in (71, 73, 75, 77):
        return "Snow"
    if code in (80, 81, 82):
        return "Heavy rain showers"
    if code in (95, 96, 99):
        return "Thunderstorm"
    return "Variable conditions"


async def fetch_live_hazards(lat: float, lon: float) -> Dict[str, Any]:
    """Fetch live Open-Meteo Weather, Flood, and Air Quality data and compute 0–100 risk scores."""
    weather_raw: Dict[str, Any] = {}
    flood_raw: Dict[str, Any] = {}
    air_raw: Dict[str, Any] = {}
    errors: List[str] = []

    async with httpx.AsyncClient(timeout=8.0) as client:
        # 1. Weather API
        try:
            wr = await client.get(
                WEATHER_URL,
                params={
                    "latitude": lat,
                    "longitude": lon,
                    "current": "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m,wind_gusts_10m",
                    "hourly": "precipitation,temperature_2m,wind_gusts_10m",
                    "forecast_days": 1,
                },
            )
            if wr.status_code == 200:
                weather_raw = wr.json()
        except Exception as exc:
            errors.append(f"weather: {exc}")

        # 2. River Flood API
        try:
            fr = await client.get(
                FLOOD_URL,
                params={
                    "latitude": lat,
                    "longitude": lon,
                    "daily": "river_discharge,river_discharge_max",
                    "forecast_days": 3,
                },
            )
            if fr.status_code == 200:
                flood_raw = fr.json()
        except Exception as exc:
            errors.append(f"flood: {exc}")

        # 3. Air Quality / Smoke API
        try:
            ar = await client.get(
                AIR_URL,
                params={
                    "latitude": lat,
                    "longitude": lon,
                    "current": "us_aqi,pm2_5,pm10,carbon_monoxide",
                },
            )
            if ar.status_code == 200:
                air_raw = ar.json()
        except Exception as exc:
            errors.append(f"air_quality: {exc}")

    cur = weather_raw.get("current", {}) or {}
    temp_c = float(cur.get("temperature_2m", 24.0))
    feels_c = float(cur.get("apparent_temperature", temp_c))
    humidity = float(cur.get("relative_humidity_2m", 50.0))
    precip_mm = float(cur.get("precipitation", 0.0))
    rain_mm = float(cur.get("rain", precip_mm))
    w_code = int(cur.get("weather_code", 0))
    wind_kmh = float(cur.get("wind_speed_10m", 10.0))
    gust_kmh = float(cur.get("wind_gusts_10m", wind_kmh))

    hourly_precip = (weather_raw.get("hourly", {}) or {}).get("precipitation") or [0.0]
    next_24h_rain = round(sum(float(x or 0.0) for x in hourly_precip[:24]), 1)

    daily_discharge = (flood_raw.get("daily", {}) or {}).get("river_discharge") or []
    daily_max = (flood_raw.get("daily", {}) or {}).get("river_discharge_max") or daily_discharge
    discharge_now = float(daily_discharge[0]) if daily_discharge and daily_discharge[0] is not None else 0.0
    discharge_peak = max((float(x) for x in daily_max if x is not None), default=discharge_now)

    air_cur = air_raw.get("current", {}) or {}
    us_aqi = float(air_cur.get("us_aqi", 35.0) or 35.0)
    pm25 = float(air_cur.get("pm2_5", 8.0) or 8.0)
    pm10 = float(air_cur.get("pm10", 14.0) or 14.0)
    co_ug = float(air_cur.get("carbon_monoxide", 200.0) or 200.0)

    # Compute transparent 0–100 risk scores for each hazard
    rain_component = min(65.0, rain_mm * 6.5 + next_24h_rain * 1.1)
    surge_ratio = (discharge_peak / max(discharge_now, 1.0)) if discharge_now > 0 else 1.0
    discharge_component = min(35.0, max(0.0, (surge_ratio - 1.0) * 55.0 + (12.0 if discharge_now > 500 else 0.0)))
    flood_score = _clamp(rain_component + discharge_component)

    # Heatwave score based on apparent temperature (feels like)
    heat_score = _clamp(((feels_c - 26.0) / 20.0) * 100.0)

    # Storm & Smoke score (wind gusts + thunderstorm code + AQI/PM2.5)
    wind_score = min(100.0, (gust_kmh / 90.0) * 85.0 + (22.0 if w_code in (95, 96, 99) else 0.0))
    smoke_score = min(100.0, (us_aqi / 220.0) * 85.0 + (15.0 if pm25 > 75 else 0.0))
    storm_score = _clamp(max(wind_score, smoke_score))

    overall = max(flood_score, heat_score, storm_score)
    dominant = "flood"
    if heat_score >= flood_score and heat_score >= storm_score:
        dominant = "heatwave"
    elif storm_score >= flood_score and storm_score >= heat_score:
        dominant = "storm"

    return {
        "source": "Open-Meteo Live APIs" if not errors or len(errors) < 3 else "Open-Meteo Fallback",
        "errors": errors,
        "lat": round(lat, 5),
        "lon": round(lon, 5),
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "overall_score": overall,
        "overall_level": _risk_level(overall),
        "dominant_hazard": dominant,
        "auto_trigger_recommended": overall >= 70,
        "auto_trigger_threshold": 70,
        "weather": {
            "condition": _weather_label(w_code),
            "weather_code": w_code,
            "temperature_c": round(temp_c, 1),
            "apparent_temperature_c": round(feels_c, 1),
            "humidity_pct": round(humidity),
            "precipitation_mm": round(rain_mm, 1),
            "next_24h_rain_mm": next_24h_rain,
            "wind_kmh": round(wind_kmh, 1),
            "wind_gusts_kmh": round(gust_kmh, 1),
        },
        "flood": {
            "river_discharge_m3s": round(discharge_now, 1),
            "peak_3day_discharge_m3s": round(discharge_peak, 1),
            "surge_ratio": round(surge_ratio, 2),
        },
        "air_quality": {
            "us_aqi": round(us_aqi),
            "pm2_5": round(pm25, 1),
            "pm10": round(pm10, 1),
            "carbon_monoxide": round(co_ug, 1),
        },
        "scores": {
            "flood": {"score": flood_score, "level": _risk_level(flood_score)},
            "heatwave": {"score": heat_score, "level": _risk_level(heat_score)},
            "storm": {"score": storm_score, "level": _risk_level(storm_score)},
            "elderly": {"score": max(15, overall // 2), "level": "SCHEDULED"},
        },
    }


async def geocode_place(query: str) -> List[Dict[str, Any]]:
    """Search exact streets, neighborhoods, landmarks, and cities using OpenStreetMap Nominatim (free, no key)."""
    q = (query or "").strip()
    if len(q) < 2:
        return []
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            r = await client.get(
                "https://nominatim.openstreetmap.org/search",
                params={"q": q, "format": "jsonv2", "addressdetails": 1, "limit": 7},
                headers={"User-Agent": "LifelineX-Emergency-Dispatch/1.0"},
            )
            if r.status_code == 200:
                items = r.json() or []
                results: List[Dict[str, Any]] = []
                for it in items:
                    addr = it.get("address") or {}
                    city = (
                        addr.get("city")
                        or addr.get("town")
                        or addr.get("municipality")
                        or addr.get("state_district")
                        or addr.get("county")
                        or it.get("name")
                        or ""
                    )
                    street_or_area = (
                        addr.get("road")
                        or addr.get("suburb")
                        or addr.get("neighbourhood")
                        or addr.get("city_district")
                        or addr.get("quarter")
                        or it.get("name")
                        or ""
                    )
                    state = addr.get("state") or ""
                    country = addr.get("country") or ""
                    parts = []
                    for p in [street_or_area, city, state, country]:
                        if p and p not in parts:
                            parts.append(p)
                    label = ", ".join(parts) or it.get("display_name") or q
                    results.append(
                        {
                            "name": label,
                            "short_name": street_or_area or city or q,
                            "city": city or street_or_area or q,
                            "lat": float(it["lat"]),
                            "lon": float(it["lon"]),
                        }
                    )
                if results:
                    return results
    except Exception:
        pass
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            r = await client.get(GEOCODE_URL, params={"name": q, "count": 6, "language": "en", "format": "json"})
            if r.status_code == 200:
                items = r.json().get("results") or []
                return [
                    {
                        "name": ", ".join(p for p in [it.get("name"), it.get("admin1"), it.get("country")] if p),
                        "short_name": it.get("name") or q,
                        "city": it.get("name") or q,
                        "lat": float(it["latitude"]),
                        "lon": float(it["longitude"]),
                    }
                    for it in items
                ]
    except Exception:
        pass
    return []
