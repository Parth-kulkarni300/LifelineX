"""
LifelineX — Hybrid Neural Text-to-Speech Service
Auto-routes to:
  • ElevenLabs (eleven_flash_v2_5) for English & Spanish — emotional, crisp 911 operator voice
  • Gnani Vachana (timbre-v3.0) for Hindi, Marathi, Tamil & Bengali — expressive native Indic voices
Falls back cross-provider automatically if the primary provider fails or is missing a key.
"""

import asyncio
import os
from typing import Optional, Tuple

import httpx

INDIC_LANGS = {"hi", "mr", "ta", "bn"}

GNANI_LOCALE = {
    "en": "en-IN",
    "hi": "hi-IN",
    "mr": "mr-IN",
    "ta": "ta-IN",
    "bn": "bn-IN",
    "es": "en-IN",
}

DEFAULT_ELEVENLABS_VOICE = "EXAVITQu4vr4xnSDxMaL"  # Sarah — warm, urgent, deeply human female dispatcher
DEFAULT_ELEVENLABS_MODEL = "eleven_flash_v2_5"
DEFAULT_GNANI_VOICE = "Shivani"  # Expressive, clear native female Indic voice
DEFAULT_GNANI_MODEL = "timbre-v3.0"

# Persistent keep-alive HTTP client avoids repeated TLS handshakes (~200-400ms saved per call turn!)
_http_client: Optional[httpx.AsyncClient] = None


def _get_client() -> httpx.AsyncClient:
    global _http_client
    if _http_client is None or _http_client.is_closed:
        _http_client = httpx.AsyncClient(
            timeout=25.0,
            limits=httpx.Limits(max_keepalive_connections=10, max_connections=20),
        )
    return _http_client


def get_tts_status() -> dict:
    has_el = bool(os.getenv("ELEVENLABS_API_KEY", "").strip())
    has_gn = bool(os.getenv("GNANI_API_KEY", "").strip())
    return {
        "elevenlabs": has_el,
        "gnani": has_gn,
        "elevenlabs_model": os.getenv("ELEVENLABS_MODEL", DEFAULT_ELEVENLABS_MODEL).strip() or DEFAULT_ELEVENLABS_MODEL,
        "gnani_model": os.getenv("GNANI_MODEL", DEFAULT_GNANI_MODEL).strip() or DEFAULT_GNANI_MODEL,
    }


def _elevenlabs_voice_settings(tone: str) -> dict:
    if tone == "reassuring":
        return {"stability": 0.48, "similarity_boost": 0.80, "style": 0.30, "use_speaker_boost": True}
    if tone == "calm":
        return {"stability": 0.44, "similarity_boost": 0.78, "style": 0.25, "use_speaker_boost": True}
    # Urgent crisis dispatch: lower stability = richer human stress, cadence & natural breathing
    return {"stability": 0.32, "similarity_boost": 0.82, "style": 0.50, "use_speaker_boost": True}


async def _synth_elevenlabs(text: str, tone: str) -> Tuple[bytes, str, str]:
    api_key = os.getenv("ELEVENLABS_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("ELEVENLABS_API_KEY not configured")
    voice_id = os.getenv("ELEVENLABS_VOICE_ID", DEFAULT_ELEVENLABS_VOICE).strip() or DEFAULT_ELEVENLABS_VOICE
    model_id = os.getenv("ELEVENLABS_MODEL", DEFAULT_ELEVENLABS_MODEL).strip() or DEFAULT_ELEVENLABS_MODEL

    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/stream?output_format=mp3_22050_32&optimize_streaming_latency=4"
    headers = {
        "xi-api-key": api_key,
        "Content-Type": "application/json",
        "Accept": "audio/mpeg",
    }
    payload = {
        "text": text,
        "model_id": model_id,
        "voice_settings": _elevenlabs_voice_settings(tone),
    }
    resp = await _get_client().post(url, headers=headers, json=payload)
    resp.raise_for_status()
    return resp.content, "audio/mpeg", "elevenlabs"


async def _synth_gnani(text: str, language: str) -> Tuple[bytes, str, str]:
    api_key = os.getenv("GNANI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GNANI_API_KEY not configured")
    voice = os.getenv("GNANI_VOICE", DEFAULT_GNANI_VOICE).strip() or DEFAULT_GNANI_VOICE
    model = os.getenv("GNANI_MODEL", DEFAULT_GNANI_MODEL).strip() or DEFAULT_GNANI_MODEL
    locale = GNANI_LOCALE.get((language or "hi").lower(), "hi-IN")

    url = "https://api.vachana.ai/api/v1/tts/inference"
    headers = {
        "X-API-Key-ID": api_key,
        "Content-Type": "application/json",
    }
    payload = {
        "text": text,
        "voice": voice,
        "model": model,
        "language": locale,
        "audio_config": {
            "sample_rate": 16000,
            "encoding": "linear_pcm",
            "container": "wav",
        },
    }
    resp = await _get_client().post(url, headers=headers, json=payload)
    resp.raise_for_status()
    return resp.content, "audio/wav", "gnani"


async def synthesize_speech(
    text: str,
    language: str = "en",
    tone: str = "urgent",
    provider: Optional[str] = "auto",
) -> Tuple[bytes, str, str]:
    """Return (audio_bytes, media_type, provider_used)."""
    cleaned = (text or "").strip()
    if not cleaned:
        raise ValueError("Empty text for TTS")
    # Cap length to avoid runaway quota usage
    cleaned = cleaned[:650]

    lang = (language or "en").lower()
    pref = (provider or "auto").lower()

    if pref == "elevenlabs":
        order = ["elevenlabs"]
    elif pref == "gnani":
        order = ["gnani", "elevenlabs"]
    elif lang in INDIC_LANGS:
        order = ["gnani", "elevenlabs"]
    else:
        # Keep English & Spanish strictly on ElevenLabs Sarah (consistent single voice!)
        order = ["elevenlabs"]

    last_err: Optional[Exception] = None
    for p in order:
        attempts = 2 if p == "elevenlabs" and lang not in INDIC_LANGS else 1
        for attempt in range(attempts):
            try:
                if p == "elevenlabs":
                    return await _synth_elevenlabs(cleaned, tone)
                return await _synth_gnani(cleaned, lang)
            except Exception as exc:
                last_err = exc
                if attempt + 1 < attempts:
                    await asyncio.sleep(0.25)
                continue

    raise RuntimeError(f"All TTS providers failed: {last_err}")
