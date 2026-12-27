"""
LifelineX — FastAPI Backend Server
Proactive Multi-Hazard AI Emergency Check-In Agent
Only two trusted triggers can launch zone-wide calls:
  1. Live Open-Meteo environmental thresholds (auto)
  2. Verified authorities / registered caregivers (manual)
"""

import asyncio
import base64
import html
import json
import os
import re
import time
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Dict, List, Any, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel

load_dotenv()

from . import escalation
from .geo import GLOBAL_PRESETS, haversine_km, compass_bearing
from .hazards import fetch_live_hazards, geocode_place
from .ai_agent import get_active_provider, get_opening_prompt, process_call_turn
from .tts_service import get_tts_status, synthesize_speech
from .audio_dsp import denoise_wav_with_metrics
from .registry import seed_zone_residents, compute_priority_score

app = FastAPI(title="LifelineX API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def start_escalation_timer() -> None:
    # Keep a reference so the task isn't garbage-collected
    app.state.escalation_task = asyncio.create_task(escalation.run())


class ConnectionManager:
    def __init__(self) -> None:
        self.active: List[WebSocket] = []

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.active.append(ws)

    def disconnect(self, ws: WebSocket) -> None:
        if ws in self.active:
            self.active.remove(ws)

    async def broadcast(self, message: Dict[str, Any]) -> None:
        dead: List[WebSocket] = []
        raw = json.dumps(message)
        for ws in self.active:
            try:
                await ws.send_text(raw)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


ws_manager = ConnectionManager()

# In-memory state (clean, single-server hackathon store)
DEFAULT_CITY = GLOBAL_PRESETS[0]  # Austin, TX (English-first global default)
STATE: Dict[str, Any] = {
    "zone": {
        "name": DEFAULT_CITY["short_name"],
        "lat": DEFAULT_CITY["lat"],
        "lon": DEFAULT_CITY["lon"],
        "radius_km": float(os.getenv("ALERT_RADIUS_KM", "3.0")),
        "emergency_number": DEFAULT_CITY["emergency_number"],
    },
    "last_hazards": None,
    "campaign": None,
    "residents": seed_zone_residents(DEFAULT_CITY["lat"], DEFAULT_CITY["lon"], DEFAULT_CITY["short_name"]),
    "live_devices": {},  # id -> resident record registered by connected browser tabs
    "calls": {},  # resident_id -> call record
}


def _all_residents() -> List[Dict[str, Any]]:
    return list(STATE["residents"]) + list(STATE["live_devices"].values())


def _build_state_snapshot() -> Dict[str, Any]:
    zone = STATE["zone"]
    campaign = STATE["campaign"]
    hazard_score = (campaign or {}).get("hazard_score", 50)
    calls_list: List[Dict[str, Any]] = []
    counts = {"total": 0, "calling": 0, "safe": 0, "help": 0, "no_answer": 0, "skipped_out_of_zone": 0}

    for rec in STATE["calls"].values():
        enriched = dict(rec)
        enriched["priority_score"] = compute_priority_score(enriched, hazard_score)
        calls_list.append(enriched)
        st = enriched.get("status")
        if st == "skipped_out_of_zone":
            counts["skipped_out_of_zone"] += 1
        else:
            counts["total"] += 1
            if st in counts:
                counts[st] += 1

    # AI-prioritized rescue queue: urgent/unanswered first, confirmed safe at bottom
    queue = sorted(
        [c for c in calls_list if c.get("status") != "skipped_out_of_zone"],
        key=lambda c: (c.get("priority_score", 0), c.get("updated_at", "")),
        reverse=True,
    )

    provider, model = get_active_provider()
    return {
        "zone": zone,
        "presets": GLOBAL_PRESETS,
        "ai_provider": provider,
        "ai_model": model,
        "last_hazards": STATE["last_hazards"],
        "campaign": campaign,
        "counts": counts,
        "residents": _all_residents(),
        "calls": queue,
    }


class ZoneSelectReq(BaseModel):
    name: str
    lat: float
    lon: float
    emergency_number: Optional[str] = "911"
    radius_km: Optional[float] = 3.0


class RegisterResidentReq(BaseModel):
    id: str
    name: str
    phone: Optional[str] = "+1-555-0199"
    language: str = "en"
    lat: Optional[float] = None
    lon: Optional[float] = None
    tags: List[str] = []
    address_note: Optional[str] = "Live browser device"


class LaunchCampaignReq(BaseModel):
    hazard: str = "flood"  # flood | heatwave | storm | elderly
    trigger_source: str = "authority"  # authority | auto_sensor | caregiver_schedule
    triggered_by: str = "City Emergency Dispatch"
    target_resident_id: Optional[str] = None  # Set for single scheduled elderly check-in
    hazard_score: Optional[int] = None


class CallTurnReq(BaseModel):
    resident_id: str
    transcript: str
    language: Optional[str] = None
    dsp_metrics: Optional[Dict[str, Any]] = None


class CallOutcomeReq(BaseModel):
    resident_id: str
    outcome: str  # safe | help | no_answer
    note: Optional[str] = None


class SimulateReq(BaseModel):
    resident_id: str
    scenario: str  # trapped | dizzy_heat | safe | no_answer


@app.get("/api/health")
async def health():
    provider, model = get_active_provider()
    return {
        "status": "ok",
        "service": "LifelineX API",
        "ai_provider": provider,
        "ai_model": model,
        "tts": get_tts_status(),
        "escalation": escalation.get_status(),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


class TtsReq(BaseModel):
    text: str
    language: str = "en"
    tone: str = "urgent"  # urgent | calm | reassuring
    provider: Optional[str] = "auto"  # auto | elevenlabs | gnani


@app.post("/api/tts")
async def text_to_speech(req: TtsReq):
    """Synthesize expressive, human-like emergency dispatch speech via ElevenLabs or Gnani."""
    try:
        audio_bytes, media_type, used_provider = await synthesize_speech(
            text=req.text,
            language=req.language,
            tone=req.tone,
            provider=req.provider,
        )
        return Response(
            content=audio_bytes,
            media_type=media_type,
            headers={"X-TTS-Provider": used_provider, "Cache-Control": "no-store"},
        )
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"error": str(exc)})
    except Exception as exc:
        return JSONResponse(status_code=502, content={"error": f"TTS synthesis failed: {exc}"})


@app.get("/api/hazards/live")
async def get_hazards(lat: float = Query(...), lon: float = Query(...)):
    data = await fetch_live_hazards(lat, lon)
    STATE["last_hazards"] = data
    return JSONResponse(content=data)


@app.get("/api/geocode")
async def geocode(q: str = Query("")):
    return {"query": q, "results": await geocode_place(q)}


@app.get("/api/state")
async def get_state():
    return JSONResponse(content=_build_state_snapshot())


@app.post("/api/zone/select")
async def select_zone(req: ZoneSelectReq):
    STATE["zone"] = {
        "name": req.name,
        "lat": req.lat,
        "lon": req.lon,
        "radius_km": req.radius_km or 3.0,
        "emergency_number": req.emergency_number or "911",
    }
    STATE["residents"] = seed_zone_residents(req.lat, req.lon, req.name)
    # Keep live browser devices near the chosen zone if they didn't set a custom far location
    for dev in STATE["live_devices"].values():
        dev["lat"] = req.lat + 0.004
        dev["lon"] = req.lon + 0.004
        dev["address_note"] = f"Live phone inside {req.name}"
    STATE["campaign"] = None
    STATE["calls"] = {}
    hazards = await fetch_live_hazards(req.lat, req.lon)
    STATE["last_hazards"] = hazards
    snap = _build_state_snapshot()
    await ws_manager.broadcast({"type": "state_update", "data": snap})
    return JSONResponse(content=snap)


@app.post("/api/resident/register")
async def register_resident(req: RegisterResidentReq):
    zone = STATE["zone"]
    lat = req.lat if req.lat is not None else zone["lat"] + 0.004
    lon = req.lon if req.lon is not None else zone["lon"] + 0.004
    rec = {
        "id": req.id,
        "name": req.name.strip() or "Resident",
        "phone": req.phone or "+1-555-0199",
        "language": req.language if req.language in ("en", "es", "hi", "mr", "ta", "bn") else "en",
        "lat": lat,
        "lon": lon,
        "tags": req.tags,
        "address_note": req.address_note or f"Live phone inside {zone['name']}",
        "is_simulated": False,
    }
    STATE["live_devices"][req.id] = rec
    snap = _build_state_snapshot()
    await ws_manager.broadcast({"type": "state_update", "data": snap})
    return {"ok": True, "resident": rec}


@app.post("/api/campaign/launch")
async def launch_campaign(req: LaunchCampaignReq):
    hazard = req.hazard if req.hazard in ("flood", "heatwave", "storm", "elderly") else "flood"
    if req.trigger_source not in ("authority", "auto_sensor", "caregiver_schedule"):
        return JSONResponse(
            status_code=403,
            content={"error": "Zone-wide check-ins require a verified authority, caregiver schedule, or live Open-Meteo trigger."},
        )

    zone = STATE["zone"]
    radius_km = float(zone["radius_km"])
    hazards_data = STATE["last_hazards"]
    score = req.hazard_score
    if score is None:
        if hazards_data and hazard in (hazards_data.get("scores") or {}):
            score = int(hazards_data["scores"][hazard]["score"])
        else:
            score = 84 if hazard != "elderly" else 40

    campaign_id = f"camp_{int(time.time() * 1000)}"
    now_iso = datetime.now(timezone.utc).isoformat()
    STATE["campaign"] = {
        "id": campaign_id,
        "hazard": hazard,
        "trigger_source": req.trigger_source,
        "triggered_by": req.triggered_by,
        "zone_name": zone["name"],
        "radius_km": radius_km,
        "hazard_score": score,
        "started_at": now_iso,
    }
    STATE["calls"] = {}

    for res in _all_residents():
        if req.target_resident_id and res["id"] != req.target_resident_id:
            continue
        dist_km = haversine_km(zone["lat"], zone["lon"], res["lat"], res["lon"])
        bearing = compass_bearing(zone["lat"], zone["lon"], res["lat"], res["lon"])
        in_zone = (dist_km <= radius_km) or (hazard == "elderly" and "elderly" in (res.get("tags") or []))
        if req.target_resident_id:
            in_zone = True

        lang = res.get("language", "en")
        opening = get_opening_prompt(hazard, lang)
        STATE["calls"][res["id"]] = {
            "resident_id": res["id"],
            "name": res["name"],
            "phone": res.get("phone"),
            "language": lang,
            "tags": res.get("tags") or [],
            "address_note": res.get("address_note"),
            "is_simulated": bool(res.get("is_simulated", True)),
            "lat": res["lat"],
            "lon": res["lon"],
            "distance_km": round(dist_km, 2),
            "bearing": bearing["cardinal"],
            "status": "calling" if in_zone else "skipped_out_of_zone",
            "hazard": hazard,
            "opening_prompt": opening,
            "history": [{"role": "ai", "text": opening, "timestamp": now_iso}] if in_zone else [],
            "english_translation": None,
            "triage": None,
            "ai_provider": None,
            "ai_model": None,
            "dsp_metrics": None,
            "updated_at": now_iso,
        }

    snap = _build_state_snapshot()
    await ws_manager.broadcast({"type": "campaign_launched", "data": snap})
    return JSONResponse(content=snap)


@app.post("/api/campaign/reset")
async def reset_campaign():
    STATE["campaign"] = None
    STATE["calls"] = {}
    snap = _build_state_snapshot()
    await ws_manager.broadcast({"type": "state_update", "data": snap})
    return JSONResponse(content=snap)


@app.post("/api/call/turn")
async def call_turn(req: CallTurnReq):
    rec = STATE["calls"].get(req.resident_id)
    if not rec:
        return JSONResponse(status_code=404, content={"error": "No active call for resident_id"})

    lang = req.language or rec.get("language", "en")
    now_iso = datetime.now(timezone.utc).isoformat()
    ai_out = await process_call_turn(
        hazard=rec.get("hazard", "flood"),
        language=lang,
        history=rec.get("history") or [],
        user_transcript=req.transcript,
        resident_profile=rec,
    )

    rec["history"].append({"role": "user", "text": req.transcript, "timestamp": now_iso})
    rec["history"].append({"role": "ai", "text": ai_out["reply"], "timestamp": now_iso})
    rec["english_translation"] = ai_out["english_translation"]
    rec["triage"] = ai_out["triage"]
    rec["ai_provider"] = ai_out["provider"]
    rec["ai_model"] = ai_out["model"]
    if req.dsp_metrics:
        rec["dsp_metrics"] = req.dsp_metrics
    rec["updated_at"] = now_iso

    sev = ai_out["triage"]["severity"]
    if sev in ("CRITICAL", "WARNING"):
        rec["status"] = "help"
    elif sev == "SAFE":
        rec["status"] = "safe"

    snap = _build_state_snapshot()
    await ws_manager.broadcast({"type": "call_updated", "data": snap, "resident_id": req.resident_id})
    return JSONResponse(content={"ok": True, "ai": ai_out, "call": rec})


@app.post("/api/call/outcome")
async def call_outcome(req: CallOutcomeReq):
    rec = STATE["calls"].get(req.resident_id)
    if not rec:
        return JSONResponse(status_code=404, content={"error": "No active call for resident_id"})

    now_iso = datetime.now(timezone.utc).isoformat()
    if req.outcome == "no_answer":
        rec["status"] = "no_answer"
        rec["triage"] = {
            "severity": "WARNING",
            "people_at_risk": 1,
            "injuries": None,
            "mobility_issue": "wheelchair" in (rec.get("tags") or []) or "elderly" in (rec.get("tags") or []),
            "location_hint": rec.get("address_note"),
            "needs_tags": ["welfare_check", "no_answer_30s"],
            "recommended_action": "Auto-escalated after 30s with no answer. Dispatch physical welfare check & notify caregiver.",
            "confidence": 1.0,
            "reasoning": req.note or "Call went unanswered past the 30-second threshold during an active hazard.",
        }
    elif req.outcome == "safe":
        rec["status"] = "safe"
        rec["triage"] = {
            "severity": "SAFE",
            "people_at_risk": 0,
            "injuries": None,
            "mobility_issue": False,
            "location_hint": rec.get("address_note"),
            "needs_tags": [],
            "recommended_action": "Confirmed safe. No dispatch needed.",
            "confidence": 0.99,
            "reasoning": req.note or "Resident explicitly confirmed safety.",
        }
    else:
        rec["status"] = "help"
    rec["updated_at"] = now_iso

    snap = _build_state_snapshot()
    await ws_manager.broadcast({"type": "call_updated", "data": snap, "resident_id": req.resident_id})
    return JSONResponse(content={"ok": True, "call": rec})


@app.post("/api/call/simulate")
async def simulate_resident_response(req: SimulateReq):
    """Demo helper for seeded neighbors so judges can watch a full zone triage live."""
    rec = STATE["calls"].get(req.resident_id)
    if not rec:
        return JSONResponse(status_code=404, content={"error": "No active call for resident_id"})

    if req.scenario == "no_answer":
        return await call_outcome(
            CallOutcomeReq(
                resident_id=req.resident_id,
                outcome="no_answer",
                note="Simulated 30s unanswered call during active emergency.",
            )
        )

    phrases = {
        "trapped": {
            "en": "Water is rising inside the ground floor, 3 of us are trapped and my mother uses a wheelchair!",
            "es": "¡El agua está entrando en la planta baja, somos 3 personas atrapadas y mi madre usa silla de ruedas!",
            "hi": "नीचे की मंजिल में पानी भर रहा है, हम 3 लोग फंसे हैं और मेरी माँ व्हीलचेयर पर हैं!",
        },
        "dizzy_heat": {
            "en": "My air conditioning stopped working, I feel dizzy, and I missed my morning medication.",
            "es": "Mi aire acondicionado dejó de funcionar, estoy mareado y no tomé mi medicina.",
            "hi": "एसी बंद हो गया है, मुझे बहुत चक्कर आ रहे हैं और मेरी सुबह की दवा छूट गई।",
        },
        "safe": {
            "en": "We are safe on the upper floor with power, food, and drinking water.",
            "es": "Estamos a salvo en el piso superior con luz, comida y agua potable.",
            "hi": "हम ऊपर की मंजिल पर पूरी तरह सुरक्षित हैं और हमारे पास पानी व बिजली है।",
        },
    }
    lang = rec.get("language", "en")
    msg = phrases.get(req.scenario, phrases["safe"]).get(lang, phrases.get(req.scenario, phrases["safe"])["en"])
    return await call_turn(CallTurnReq(resident_id=req.resident_id, transcript=msg, language=lang))


@app.post("/api/audio/denoise")
async def denoise_audio(audio: UploadFile = File(...)):
    raw = await audio.read()
    cleaned, metrics = denoise_wav_with_metrics(raw)
    return {
        "ok": True,
        "metrics": metrics,
        "cleaned_wav_base64": base64.b64encode(cleaned).decode("ascii") if metrics.get("processed") else None,
    }


class StatelessTurnReq(BaseModel):
    hazard: str = "flood"
    language: str = "en"
    history: List[Dict[str, str]] = []
    transcript: str
    resident_name: str = "Resident"
    tags: List[str] = []
    address_note: Optional[str] = None
    hazard_score: int = 50
    custom_reason: Optional[str] = None
    hazard_area: Optional[str] = None
    distance_km: Optional[float] = None


@app.get("/api/reverse-geocode")
async def reverse_geocode(lat: float = Query(...), lon: float = Query(...)):
    """Resolve a map pin coordinate to a short readable neighborhood/area name via Nominatim."""
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(
                "https://nominatim.openstreetmap.org/reverse",
                params={"lat": lat, "lon": lon, "format": "jsonv2", "zoom": 15, "addressdetails": 1},
                headers={"User-Agent": "LifelineX-Safety-Map/1.0"},
            )
            if resp.status_code == 200:
                data = resp.json() or {}
                addr = data.get("address") or {}
                short = (
                    addr.get("suburb")
                    or addr.get("neighbourhood")
                    or addr.get("quarter")
                    or addr.get("city_district")
                    or addr.get("town")
                    or addr.get("village")
                    or addr.get("city")
                    or (data.get("display_name") or "").split(",")[0].strip()
                )
                return {"area": (short or "").strip(), "display_name": data.get("display_name", "")}
    except Exception:
        pass
    return {"area": "", "display_name": ""}


@app.get("/api/ai/opening")
async def ai_opening(
    hazard: str = "flood",
    language: str = "en",
    reason: str = "",
    name: str = "",
    area: str = "",
    distance_km: Optional[float] = None,
):
    """Stateless opening voice prompt for Firestore-backed campaigns (never leaks raw placeholders)."""
    return {
        "hazard": hazard,
        "language": language,
        "opening_prompt": get_opening_prompt(
            hazard, language, custom_reason=reason, name=name, area=area, distance_km=distance_km
        ),
    }


HAZARD_INCLUDE_REGEX = re.compile(
    r"\b("
    r"flash flood|floods?|flooding|heavy rain|rainfall|waterlog\w*|inundat\w*|river surge|"
    r"fire breaks out|fire destroys|major fire|massive fire|factory fire|building fire|house fire|"
    r"forest fire|wildfire|blaze|inferno|cylinder blast|cylinder burst|short circuit|fire tenders?|"
    r"heatwave|heat wave|heatstroke|heat stroke|extreme heat|sunstroke|orange alert|red alert|"
    r"yellow alert|imd alert|weather alert|severe weather|"
    r"storm|thunderstorm|cyclone|hailstorm|lightning strike|gale winds?|"
    r"gas leak|chemical leak|toxic smoke|aqi|air quality|smog|air pollution|"
    r"landslide|earthquake|tremors?|building collapse|wall collapse|evacuat\w*|disaster|ndrf|sdrf"
    r")\b",
    re.IGNORECASE,
)

CRIME_EXCLUDE_REGEX = re.compile(
    r"\b("
    r"murder|killed|stabbed|shot dead|open(?:ed)? fire|firing|gunman|robbery|robbed|theft|stolen|"
    r"burglar\w*|rape|sexual|assault|arrest\w*|police book|fir|drug\w*|ganja|cocaine|kidnap\w*|"
    r"abduct\w*|scam|fraud|cyber|extortion|blackmail|gang|mafia|chain snatch\w*|smuggl\w*|suicide|"
    r"cricket|ipl|bollywood|movie|actor|actress|election|rally|vote|bjp|congress|politics|viral|"
    r"pooja|ritual\w*|underwear|leopard|tiger|bonfire|celebrat\w*|stock market|sensex|nifty|"
    r"share price|exam|admission|court|bail"
    r")\b",
    re.IGNORECASE,
)


def _classify_news_category(title: str) -> str:
    t = title.lower()
    if re.search(r"\b(floods?|flooding|heavy rain|rainfall|waterlog\w*|river|dam|inundat\w*)\b", t):
        return "flood"
    if re.search(r"\b(fire|blaze|inferno|cylinder|short circuit|gas leak|chemical leak|smoke)\b", t):
        return "fire"
    if re.search(r"\b(heatwave|heat wave|heatstroke|heat stroke|sunstroke|extreme heat)\b", t):
        return "heatwave"
    if re.search(r"\b(storm|cyclone|thunderstorm|lightning|aqi|pollution|smog|air quality|hailstorm)\b", t):
        return "storm"
    return "hazard"


@app.get("/api/news/hazards")
async def hazard_news(city: str = Query("Nagpur"), limit: int = Query(18)):
    """Fetch REAL hazard-only Google News RSS reports for a city (crime & non-hazards filtered out)."""
    clean_city = re.sub(r"\b(city|urban|district|taluka|tehsil)\b", "", (city or "Nagpur").split(",")[0], flags=re.I).strip() or "Nagpur"
    q = f'"{clean_city}" (flood OR "heavy rain" OR waterlogging OR fire OR heatwave OR heatstroke OR storm OR "gas leak" OR landslide OR AQI OR cyclone OR "building collapse" OR IMD OR NDRF)'
    rss_url = f"https://news.google.com/rss/search?q={urllib.parse.quote(q)}&hl=en-IN&gl=IN&ceid=IN:en"

    articles: List[Dict[str, Any]] = []
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            resp = await client.get(rss_url, headers={"User-Agent": "LifelineX-Hazard-Monitor/1.0"})
            resp.raise_for_status()
        root = ET.fromstring(resp.text)
        seen_titles = set()
        for item in root.findall("./channel/item"):
            raw_title = html.unescape((item.findtext("title") or "").strip())
            if not raw_title:
                continue
            if CRIME_EXCLUDE_REGEX.search(raw_title):
                continue
            if not HAZARD_INCLUDE_REGEX.search(raw_title):
                continue

            source_el = item.find("source")
            source_name = (source_el.text or "").strip() if source_el is not None else ""
            title = raw_title
            if " - " in raw_title:
                parts = raw_title.rsplit(" - ", 1)
                title = parts[0].strip()
                if not source_name:
                    source_name = parts[1].strip()

            norm = re.sub(r"[^a-z0-9]", "", title.lower())[:55]
            if norm in seen_titles:
                continue
            seen_titles.add(norm)

            articles.append(
                {
                    "title": title,
                    "source": source_name or "Google News",
                    "link": (item.findtext("link") or "").strip(),
                    "published": (item.findtext("pubDate") or "").strip(),
                    "category": _classify_news_category(title),
                }
            )
            if len(articles) >= limit:
                break
    except Exception as exc:
        return {"city": clean_city, "source": "Google News RSS", "error": str(exc), "articles": []}

    return {"city": clean_city, "source": "Google News RSS", "articles": articles}


@app.get("/api/places/nearby")
async def nearby_safe_places(lat: float = Query(...), lon: float = Query(...), radius_m: int = Query(4500)):
    """Fetch REAL nearby hospitals & fire stations via OpenStreetMap Nominatim bounded search (fast & reliable)."""
    delta = max(0.03, min(radius_m / 111000.0, 0.08))
    viewbox = f"{lon - delta},{lat + delta},{lon + delta},{lat - delta}"
    places: List[Dict[str, Any]] = []
    seen = set()
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            for term, kind in (("hospital", "hospital"), ("fire station", "fire_station"), ("clinic", "clinic")):
                try:
                    resp = await client.get(
                        "https://nominatim.openstreetmap.org/search",
                        params={
                            "q": term,
                            "format": "jsonv2",
                            "limit": 8,
                            "bounded": 1,
                            "viewbox": viewbox,
                            "addressdetails": 1,
                        },
                        headers={"User-Agent": "LifelineX-Safety-Map/1.0"},
                    )
                    if resp.status_code != 200:
                        continue
                    for el in resp.json() or []:
                        name = (el.get("name") or (el.get("display_name") or "").split(",")[0]).strip()
                        if not name or name.lower() in seen:
                            continue
                        plat = float(el["lat"])
                        plon = float(el["lon"])
                        seen.add(name.lower())
                        dist = haversine_km(lat, lon, plat, plon)
                        places.append(
                            {
                                "name": name,
                                "type": kind,
                                "lat": plat,
                                "lon": plon,
                                "distance_km": round(dist, 2),
                            }
                        )
                except Exception:
                    continue
        places.sort(key=lambda p: p["distance_km"])
        places = places[:10]
    except Exception as exc:
        return {"source": "OpenStreetMap Nominatim", "error": str(exc), "places": []}

    return {"source": "OpenStreetMap Nominatim", "places": places}


@app.post("/api/ai/turn")
async def ai_turn(req: StatelessTurnReq):
    """Stateless multi-turn AI voice triage endpoint for Firestore-backed calls."""
    profile = {"name": req.resident_name, "tags": req.tags, "address_note": req.address_note}
    ai_out = await process_call_turn(
        hazard=req.hazard,
        language=req.language,
        history=req.history,
        user_transcript=req.transcript,
        resident_profile=profile,
        custom_reason=req.custom_reason or "",
        hazard_area=req.hazard_area or "",
        distance_km=req.distance_km,
    )
    sev = ai_out["triage"]["severity"]
    call_status = ai_out.get("call_status")
    if call_status in ("calling", "help", "safe"):
        status = call_status
    elif sev == "CRITICAL":
        status = "help"
    elif sev == "SAFE":
        status = "safe"
    else:
        status = "calling"
    priority = compute_priority_score(
        {"status": status, "triage": ai_out["triage"], "tags": req.tags},
        hazard_score=req.hazard_score,
    )
    return {"ok": True, "ai": ai_out, "status": status, "priority_score": priority}


@app.post("/api/ai/voice-turn")
async def ai_voice_turn(req: StatelessTurnReq):
    """Single-round-trip live phone call turn: runs Groq LLM triage + neural TTS immediately on the backend."""
    profile = {"name": req.resident_name, "tags": req.tags, "address_note": req.address_note}
    ai_out = await process_call_turn(
        hazard=req.hazard,
        language=req.language,
        history=req.history,
        user_transcript=req.transcript,
        resident_profile=profile,
        custom_reason=req.custom_reason or "",
        hazard_area=req.hazard_area or "",
        distance_km=req.distance_km,
    )
    sev = ai_out["triage"]["severity"]
    call_status = ai_out.get("call_status")
    if call_status in ("calling", "help", "safe"):
        status = call_status
    elif sev == "CRITICAL":
        status = "help"
    elif sev == "SAFE":
        status = "safe"
    else:
        status = "calling"
    priority = compute_priority_score(
        {"status": status, "triage": ai_out["triage"], "tags": req.tags},
        hazard_score=req.hazard_score,
    )

    audio_b64: Optional[str] = None
    audio_mime: Optional[str] = None
    tts_provider: Optional[str] = None
    reply_text = (ai_out.get("reply") or "").strip()
    if reply_text:
        try:
            tone = "reassuring" if status == "safe" else "urgent"
            audio_bytes, media_type, used_provider = await synthesize_speech(
                text=reply_text,
                language=req.language,
                tone=tone,
                provider="auto",
            )
            audio_b64 = base64.b64encode(audio_bytes).decode("ascii")
            audio_mime = media_type
            tts_provider = used_provider
        except Exception:
            pass

    return {
        "ok": True,
        "ai": ai_out,
        "status": status,
        "priority_score": priority,
        "audio_base64": audio_b64,
        "audio_mime": audio_mime,
        "tts_provider": tts_provider,
    }


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await ws_manager.connect(ws)
    try:
        await ws.send_text(json.dumps({"type": "state_update", "data": _build_state_snapshot()}))
        while True:
            _ = await ws.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(ws)
    except Exception:
        ws_manager.disconnect(ws)
