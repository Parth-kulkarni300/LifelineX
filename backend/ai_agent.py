"""
LifelineX — Live Multi-Turn AI Voice Safety Check-In Agent
Auto-detects Gemini, Groq, or OpenAI from environment variables.
Falls back honestly (explicitly labeled provider="fallback") when no API key is configured.
"""

import json
import os
import re
from typing import Dict, Any, List, Tuple

import httpx

SUPPORTED_LANGS = {
    "en": "English",
    "es": "Spanish",
    "hi": "Hindi",
    "mr": "Marathi",
    "ta": "Tamil",
    "bn": "Bengali",
}

OPENING_PROMPTS: Dict[str, Dict[str, str]] = {
    "flood": {
        "en": "Hello {name}, I am speaking from LifelineX Emergency. We're seeing flood water rising fast near your area. Are you somewhere safe right now, and is the water close to you?",
        "es": "Hola {name}, hablo de LifelineX Emergencias. El agua está subiendo rápido cerca de tu zona. ¿Estás en un lugar seguro ahora mismo?",
        "hi": "नमस्ते {name}, मैं LifelineX इमरजेंसी से बोल रही हूँ। आपके इलाके में पानी तेज़ी से बढ़ रहा है। क्या आप अभी सुरक्षित जगह पर हैं?",
        "mr": "नमस्कार {name}, मी LifelineX इमर्जन्सीमधून बोलतेय। तुमच्या भागात पाणी वेगाने वाढत आहे. तुम्ही आत्ता सुरक्षित ठिकाणी आहात का?",
        "ta": "வணக்கம் {name}, நான் LifelineX அவசர மையத்திலிருந்து பேசுகிறேன். உங்கள் பகுதியில் வெள்ள நீர் வேகமாக உயர்கிறது. நீங்கள் இப்போது பாதுகாப்பாக இருக்கிறீர்களா?",
        "bn": "নমস্কার {name}, আমি LifelineX ইমার্জেন্সি থেকে বলছি। আপনার এলাকায় জল দ্রুত বাড়ছে। আপনি কি এখন নিরাপদ জায়গায় আছেন?",
    },
    "heatwave": {
        "en": "Hello {name}, I am speaking from LifelineX Emergency. Dangerous heat levels are active near your zone. Do you have cool shelter and drinking water right now, and are you feeling okay?",
        "es": "Hola {name}, hablo de LifelineX Emergencias. Hay un calor peligroso en tu zona ahora mismo. ¿Tienes agua y un lugar fresco? ¿Te sientes bien?",
        "hi": "नमस्ते {name}, मैं LifelineX इमरजेंसी से बोल रही हूँ। आपके इलाके में गर्मी बहुत खतरनाक हो गई है। क्या आपके पास अभी पानी और ठंडी जगह है? सब ठीक महसूस कर रहे हैं?",
        "mr": "नमस्कार {name}, मी LifelineX इमर्जन्सीमधून बोलतेय। तुमच्या भागात उष्णता खूप धोकादायक झाली आहे. तुमच्याकडे पाणी आणि सावली आहे का? तुम्हाला बरं वाटतंय का?",
        "ta": "வணக்கம் {name}, நான் LifelineX அவசர மையத்திலிருந்து பேசுகிறேன். உங்கள் பகுதியில் வெப்பம் மிகவும் அதிகமாக உள்ளது. குடிநீரும் குளிர்ந்த இடமும் உள்ளதா?",
        "bn": "নমস্কার {name}, আমি LifelineX ইমার্জেন্সি থেকে বলছি। আপনার এলাকায় গরম খুব বিপজ্জনক হয়ে উঠেছে। আপনার কাছে কি জল আর ঠান্ডা জায়গা আছে?",
    },
    "storm": {
        "en": "Hello {name}, I am speaking from LifelineX Emergency. A severe storm and poor air are hitting near your area. Are you safely indoors right now, and is everyone breathing okay?",
        "es": "Hola {name}, hablo de LifelineX Emergencias. Hay una tormenta fuerte y aire peligroso cerca de ti. ¿Estás bajo techo y todos respiran bien?",
        "hi": "नमस्ते {name}, मैं LifelineX इमरजेंसी से बोल रही हूँ। आपके पास गंभीर तूफ़ान और खतरनाक धुआँ है। क्या आप सुरक्षित अंदर हैं और किसी को सांस लेने में दिक्कत तो नहीं?",
        "mr": "नमस्कार {name}, मी LifelineX इमर्जन्सीमधून बोलतेय। तुमच्या जवळ गंभीर वादळ आणि धोकादायक हवा आहे. तुम्ही सुरक्षित आत आहात का?",
        "ta": "வணக்கம் {name}, நான் LifelineX அவசர மையத்திலிருந்து பேசுகிறேன். உங்கள் அருகே கடுமையான புயல் மற்றும் நச்சுக் காற்று உள்ளது. நீங்கள் பாதுகாப்பாக உள்ளே இருக்கிறீர்களா?",
        "bn": "নমস্কার {name}, আমি LifelineX ইমার্জেন্সি থেকে বলছি। আপনার কাছে তীব্র ঝড় ও বিপজ্জনক ধোঁয়া আছে। আপনি কি নিরাপদে ভেতরে আছেন?",
    },
    "custom": {
        "en": "Hello {name}, I am speaking from LifelineX Emergency. Your local authorities have issued an active warning near you. Please tell me, are you safe right now?",
        "es": "Hola {name}, hablo de LifelineX Emergencias. Las autoridades locales emitieron una alerta activa cerca de ti. Por favor dime, ¿estás a salvo ahora?",
        "hi": "नमस्ते {name}, मैं LifelineX इमरजेंसी से बोल रही हूँ। स्थानीय प्रशासन ने आपके इलाके में आपातकालीन चेतावनी जारी की है। प्लीज़ बताइए, क्या आप सुरक्षित हैं?",
        "mr": "नमस्कार {name}, मी LifelineX इमर्जन्सीमधून बोलतेय। स्थानिक प्रशासनाने तुमच्या भागात आणीबाणीचा इशारा दिला आहे. कृपया सांगा, तुम्ही सुरक्षित आहात का?",
        "ta": "வணக்கம் {name}, நான் LifelineX அவசர மையத்திலிருந்து பேசுகிறேன். உள்ளூர் நிர்வாகம் உங்கள் பகுதியில் அவசர எச்சரிக்கை விடுத்துள்ளது. நீங்கள் பாதுகாப்பாக உள்ளீர்களா?",
        "bn": "নমস্কার {name}, আমি LifelineX ইমার্জেন্সি থেকে বলছি। স্থানীয় প্রশাসন আপনার এলাকায় জরুরি সতর্কতা জারি করেছে। আপনি কি নিরাপদে আছেন?",
    },
    "elderly": {
        "en": "Hello {name}, I am speaking from LifelineX Emergency. I'm calling for a quick safety check to make sure you're doing okay. Are you safe right now?",
        "es": "Hola {name}, hablo de LifelineX Emergencias para asegurarme de que estés bien y tengas lo que necesitas. ¿Estás a salvo?",
        "hi": "नमस्ते {name}, मैं LifelineX इमरजेंसी से बस आपका हाल-चाल जानने के लिए कॉल कर रही हूँ। क्या आप अभी बिल्कुल सुरक्षित और ठीक हैं?",
        "mr": "नमस्कार {name}, मी LifelineX इमर्जन्सीमधून तुमची विचारपूस करण्यासाठी कॉल करतेय. तुम्ही आत्ता सुरक्षित आणि ठीक आहात का?",
        "ta": "வணக்கம் {name}, நான் LifelineX அவசர மையத்திலிருந்து உங்கள் நலனை விசாரிக்க அழைக்கிறேன். நீங்கள் பாதுகாப்பாகவும் நலமாகவும் உள்ளீர்களா?",
        "bn": "নমস্কার {name}, আমি LifelineX ইমার্জেন্সি থেকে আপনার খোঁজ নিতে ফোন করেছি। আপনি কি এখন নিরাপদে ও সুস্থ আছেন?",
    },
}

SYSTEM_PROMPT = """You are a real, experienced human emergency dispatch operator on a live LifelineX phone call — warm, focused, serious, and deeply steady like the best 911 / 112 operator.

CRITICAL BEHAVIOR & HUMAN VOICE:
- Speak naturally the way a real human talks under pressure — use contractions ("I'm", "we're", "that's", "don't"), short rhythmic sentences, and natural em-dash pauses (—) so neural text-to-speech breathes and sounds genuinely human.
- Show real human care and controlled urgency: when someone is scared or hurt, acknowledge them immediately ("Okay, take a breath — I've got you.", "I hear you, help is being queued right now.") before asking the next crucial question.
- NEVER sound like a stiff announcement, chatbot, or customer support script. No bullet lists, no markdown, no emojis.
- Speak in 1–2 short spoken sentences in the SAME language as the caller.
- ALWAYS directly answer the caller's actual question FIRST. For example, if they ask "Who are you?" or "What's happening?", answer plainly and urgently as emergency dispatch, then ask them to confirm if they're safe.
- When danger is reported, press calmly for concrete rescue facts: exact floor/landmark, number of people, injuries, water/smoke/fire level, or mobility limitations.
- NEVER falsely classify a neutral question ("hello", "who is this?", "what happened?") as needing rescue!

STATUS CLASSIFICATION RULES (CRITICAL):
- "call_status": "calling" — Use when the caller has NOT yet confirmed safety OR danger (e.g., greetings, "who are you?", "repeat that", "hold on", "what's going on?").
- "call_status": "help" — Use ONLY when the caller actually reports danger, threat, entrapment, rising water, smoke, fire, injury, medical distress, power failure with medical device, feeling dizzy/unwell, or explicitly asks for help/evacuation.
- "call_status": "safe" — Use when the caller clearly confirms they (and those with them) are safe and do not need rescue.

COMPLETION RULES & CLOSING SAFETY INSTRUCTIONS (CRITICAL):
- Set "done": true ONLY when:
  (a) the caller clearly confirms safety ("safe") — thank them briefly and remind them to stay alert and keep their phone charged, OR
  (b) you have collected key rescue details (what happened + floor/location or headcount/injury) OR turn >= 3 during an active emergency ("help").
- Whenever "done": true and "call_status": "help", your "reply" MUST feel like a real human dispatcher ending a crisis call properly — NEVER cut off abruptly or just say "logged". Always include ALL 3 in 2–3 natural spoken sentences:
  1. Confirm help is actively being dispatched to their GPS location right now.
  2. Give 1–2 concrete, life-saving instructions tailored directly to the hazard and what they said:
     • Flood / rising water: Move to the highest floor or roof, stay out of moving water, keep away from electrical outlets/switches.
     • Heatwave / dizziness: Move to cool shade or AC immediately, sit or lie down, sip cool water slowly, loosen tight clothing.
     • Storm / smoke / poor air: Stay indoors away from windows, keep doors/windows shut, cover mouth and nose with a damp cloth if smoky.
     • Gas leak / fire: Do NOT flip any light switches or use flames — evacuate outside immediately and wait in open air.
     • Breathing distress / injury / medical emergency: Keep the person calm and sitting upright, stay with them, and unlock the front door if safe so paramedics can reach you fast.
  3. Close warmly ("Stay safe and keep this line free — rescue is on the way.").
- Otherwise set "done": false so the conversation stays live.

Return ONLY valid JSON matching this exact schema:
{
  "reply": "string (1-2 sharp, serious spoken sentences in user's language)",
  "english_translation": "string (exact translation of user's latest message into English)",
  "call_status": "calling" | "help" | "safe",
  "done": boolean,
  "triage": {
    "severity": "CRITICAL" | "WARNING" | "SAFE" | "PENDING",
    "people_at_risk": integer (0 if safe or pending),
    "injuries": "string or null",
    "mobility_issue": boolean,
    "location_hint": "string or null",
    "needs_tags": ["string"],
    "recommended_action": "string (1 concise concrete dispatcher action)",
    "confidence": number (0.0 to 1.0),
    "reasoning": "string (1 sharp sentence explaining WHY this status/severity was assigned)"
  }
}"""


def get_active_provider() -> Tuple[str, str]:
    if os.getenv("GEMINI_API_KEY", "").strip():
        return "gemini", os.getenv("GEMINI_MODEL", "gemini-2.0-flash").strip()
    if os.getenv("GROQ_API_KEY", "").strip():
        return "groq", os.getenv("GROQ_MODEL", "qwen/qwen3.8-27b").strip()
    if os.getenv("OPENAI_API_KEY", "").strip():
        return "openai", os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()
    return "fallback", "deterministic-local-rules"


def _format_location_phrase(language: str, area: str = "", distance_km: float | None = None) -> str:
    clean_area = (area or "").strip()
    has_dist = distance_km is not None and distance_km >= 0
    dist_str = f"{distance_km:.1f} km" if has_dist else ""
    if not clean_area and not has_dist:
        return ""

    if language == "hi":
        if clean_area and has_dist:
            return f"{clean_area} के पास, आपसे बिल्कुल नज़दीक" if distance_km < 0.2 else f"{clean_area} के पास, आपसे लगभग {dist_str} दूर"
        return f"{clean_area} के पास" if clean_area else f"आपसे लगभग {dist_str} दूर"
    if language == "mr":
        if clean_area and has_dist:
            return f"{clean_area} जवळ, तुमच्या अगदी जवळ" if distance_km < 0.2 else f"{clean_area} जवळ, तुमच्यापासून सुमारे {dist_str} अंतरावर"
        return f"{clean_area} जवळ" if clean_area else f"तुमच्यापासून सुमारे {dist_str} अंतरावर"
    if language == "es":
        if clean_area and has_dist:
            return f"cerca de {clean_area}, muy cerca de ti" if distance_km < 0.2 else f"cerca de {clean_area}, a unos {dist_str} de ti"
        return f"cerca de {clean_area}" if clean_area else f"a unos {dist_str} de ti"
    if language == "ta":
        if clean_area and has_dist:
            return f"{clean_area} அருகே" if distance_km < 0.2 else f"{clean_area} அருகே, சுமார் {dist_str} தொலைவில்"
        return f"{clean_area} அருகே" if clean_area else f"சுமார் {dist_str} தொலைவில்"
    if language == "bn":
        if clean_area and has_dist:
            return f"{clean_area}-এর কাছে" if distance_km < 0.2 else f"{clean_area}-এর কাছে, প্রায় {dist_str} দূরে"
        return f"{clean_area}-এর কাছে" if clean_area else f"প্রায় {dist_str} দূরে"

    # English
    if clean_area and has_dist:
        return f"near {clean_area}, right in your immediate area" if distance_km < 0.2 else f"near {clean_area}, about {dist_str} from you"
    return f"near {clean_area}" if clean_area else f"about {dist_str} from you"


def get_opening_prompt(
    hazard: str,
    language: str = "en",
    custom_reason: str = "",
    name: str = "",
    area: str = "",
    distance_km: float | None = None,
) -> str:
    h = hazard if hazard in OPENING_PROMPTS else "flood"
    lang = language if language in SUPPORTED_LANGS else "en"
    reason = (custom_reason or "").strip()
    display_name = (name or "").strip().split()[0] if (name or "").strip() else "there"
    where = _format_location_phrase(lang, area, distance_km)

    if reason:
        where_suffix = f" ({where})" if where and lang in ("ta", "bn") else (f" {where}" if where else "")
        if lang == "hi":
            loc = f" {where}" if where else ""
            return f"नमस्ते {display_name}, मैं LifelineX इमरजेंसी से बोल रही हूँ। स्थानीय प्रशासन ने '{reason}' के लिए{loc} चेतावनी जारी की है। प्लीज़ बताइए — क्या आप सुरक्षित हैं और क्या आपको मदद चाहिए?"
        if lang == "mr":
            loc = f" {where}" if where else ""
            return f"नमस्कार {display_name}, मी LifelineX इमर्जन्सीमधून बोलतेय। प्रशासनाने '{reason}' साठी{loc} आणीबाणीचा इशारा दिला आहे. कृपया सांगा — तुम्ही सुरक्षित आहात का?"
        if lang == "es":
            loc = f" {where}" if where else ""
            return f"Hola {display_name}, hablo de LifelineX Emergencias. Las autoridades locales emitieron una alerta por: {reason}{loc}. Por favor dime, ¿estás a salvo?"
        if lang == "ta":
            return f"வணக்கம் {display_name}, நான் LifelineX அவசர மையத்திலிருந்து பேசுகிறேன். '{reason}' தொடர்பாக{where_suffix} அவசர எச்சரிக்கை உள்ளது. நீங்கள் பாதுகாப்பாக உள்ளீர்களா?"
        if lang == "bn":
            return f"নমস্কার {display_name}, আমি LifelineX ইমার্জেন্সি থেকে বলছি। '{reason}' সম্পর্কে{where_suffix} জরুরি সতর্কতা জারি হয়েছে। আপনি কি নিরাপদে আছেন?"
        loc = f" {where}" if where else ""
        return f"Hello {display_name}, I am speaking from LifelineX Emergency. Local authorities have reported: {reason}{loc}. Please tell me right away, are you safe?"

    template = OPENING_PROMPTS[h].get(lang, OPENING_PROMPTS[h]["en"]).replace("{name}", display_name)
    if where:
        if lang == "en":
            template = template.replace("near your area", where).replace("near your zone", where).replace("near you", where)
        elif lang == "es":
            template = template.replace("cerca de tu zona", where).replace("en tu zona ahora mismo", f"{where} ahora mismo").replace("cerca de ti", where)
        elif lang == "hi":
            template = template.replace("आपके इलाके में", where).replace("आपके पास", where)
        elif lang == "mr":
            template = template.replace("तुमच्या भागात", where).replace("तुमच्या जवळ", where)
        elif lang == "ta":
            template = template.replace("உங்கள் பகுதியில்", where).replace("உங்கள் அருகே", where)
        elif lang == "bn":
            template = template.replace("আপনার এলাকায়", where).replace("আপনার কাছে", where)
    return template


def _extract_json(text: str) -> Dict[str, Any]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        return json.loads(cleaned[start : end + 1])
    return json.loads(cleaned)


async def _call_gemini(prompt_text: str, model: str) -> Dict[str, Any]:
    key = os.getenv("GEMINI_API_KEY", "").strip()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}"
    payload = {
        "system_instruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": prompt_text}]}],
        "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json", "maxOutputTokens": 512},
    }
    async with httpx.AsyncClient(timeout=18.0) as client:
        resp = await client.post(url, json=payload)
        resp.raise_for_status()
        data = resp.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        return _extract_json(text)


_ai_http_client: httpx.AsyncClient | None = None


def _get_ai_client() -> httpx.AsyncClient:
    global _ai_http_client
    if _ai_http_client is None or _ai_http_client.is_closed:
        _ai_http_client = httpx.AsyncClient(
            timeout=18.0,
            limits=httpx.Limits(max_keepalive_connections=10, max_connections=20),
        )
    return _ai_http_client


async def _call_openai_compat(url: str, key: str, model: str, prompt_text: str) -> Dict[str, Any]:
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    payload: Dict[str, Any] = {
        "model": model,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt_text},
        ],
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "max_tokens": 340,
    }
    if "groq.com" in url and "qwen" in model.lower():
        payload["reasoning_effort"] = "none"
    resp = await _get_ai_client().post(url, headers=headers, json=payload)
    resp.raise_for_status()
    content = resp.json()["choices"][0]["message"]["content"]
    return _extract_json(content)


def _fallback_triage(
    hazard: str,
    language: str,
    history: List[Dict[str, str]],
    user_transcript: str,
    resident_profile: Dict[str, Any],
) -> Dict[str, Any]:
    """Honest deterministic fallback when no LLM API key is set in .env."""
    t = user_transcript.lower()
    turn_count = sum(1 for m in history if m.get("role") == "user") + 1

    critical_kw = [
        "trap", "trapped", "drown", "water entering", "rising", "bleed", "fell", "fall",
        "can't breathe", "cannot breathe", "chest pain", "unconscious", "injured", "stuck",
        "broken", "hurt", "fire",
        "atrapado", "agua", "no puedo respirar", "caí", "herido", "ayuda",
        "फंस", "पानी", "डूब", "चोट", "गिर", "सांस", "मदद", "बचाओ",
        "अडक", "पाणी", "पड", "मदत", "वाचवा",
        "சிக்கி", "தண்ணீர்", "உதவி", "மூச்சு",
        "আটকে", "জল", "বাঁচাও", "শ্বাস",
    ]
    warning_kw = [
        "dizzy", "hot", "no ac", "no power", "power out", "no water", "missed med",
        "weak", "fever", "smoke", "cough", "alone", "scared", "medicine", "unwell",
        "mareado", "sin luz", "calor", "humo", "medicina",
        "चक्कर", "बिजली", "दवा", "धुआं", "कमज़ोर", "गर्मी", "डर",
        "चक्कर", "वीज", "औषध", "उष्णता",
    ]
    safe_kw = [
        "i'm safe", "im safe", "i am safe", "we are safe", "all good", "fine", "okay",
        "ok", "no problem", "doing well", "safe here", "upstairs",
        "estoy bien", "estamos bien", "a salvo", "todo bien",
        "सुरक्षित", "ठीक हूँ", "ठीक है", "सब ठीक", "सुरक्षित आहोत", "बरे आहे",
        "பாதுகாப்பாக", "நலமாக", "নিরাপদ", "ভালো আছি",
    ]

    # Plain "I am not safe / please help" must always reach the rescue queue
    unsafe_kw = [
        "unsafe", "in danger", "need help", "please help", "help me", "save me", "rescue",
        "water is inside", "water inside", "no estoy a salvo", "no estoy bien",
        "सुरक्षित नहीं", "खतरे में", "सुरक्षित नाही", "धोक्यात", "ठीक नहीं", "ठीक नाही", "बरे नाही",
        "பாதுகாப்பாக இல்லை", "নিরাপদ নই",
    ]
    # Drop "I don't need help / rescue" before matching
    t_unsafe = re.sub(r"\b(no|not|don'?t|do not)\s+(need|needs|require)\s+(any\s+)?(help|rescue)\b", "", t)
    # "not okay", "isn't safe", "don't feel very good": a negated reassurance is a call for help
    negated = re.search(
        r"(\bnot|n't|\bnever|\bno longer)\s+([\w']+\s+){0,2}(safe|ok|okay|fine|good|alright|all right|well)\b",
        t.replace("\u2019", "'"),
    )
    is_unsafe = any(k in t_unsafe for k in unsafe_kw) or bool(negated)

    is_crit = is_unsafe or any(k in t_unsafe for k in critical_kw)
    is_warn = any(k in t for k in warning_kw)
    # English and Spanish phrases must match whole words ("broken" is not "ok")
    says_safe = any(
        re.search(rf"\b{re.escape(k)}\b", t) if k.isascii() else k in t for k in safe_kw
    ) or bool(re.search(r"\b(am|are|i'm|we're)\s+(\w+\s+)?safe\b", t))
    is_safe = says_safe and not is_crit and not is_warn

    # Extract simple people count
    m_people = re.search(r"\b(\d{1,2})\s*(people|person|of us|adults|kids|children|log|लोग|personas)?\b", t)
    people = int(m_people.group(1)) if m_people and int(m_people.group(1)) <= 20 else 1
    mobility = any(w in t for w in ["wheelchair", "walk", "elderly", "disabled", "mobility", "mom", "dad", "grandma", "grandpa", "चल नहीं", "व्हीलचेयर"]) or (
        "wheelchair" in (resident_profile.get("tags") or []) or "elderly" in (resident_profile.get("tags") or [])
    )

    needs: List[str] = []
    if is_crit and hazard == "flood":
        needs.append("water_rescue")
    if mobility:
        needs.append("mobility_assistance")
    if any(w in t for w in ["bleed", "injur", "chest", "breath", "dizzy", "fell", "fall", "चोट", "सांस", "चक्कर"]):
        needs.append("medical_ems")
    if any(w in t for w in ["no ac", "cool", "heat", "गर्मी"]):
        needs.append("cooling_support")
    if any(w in t for w in ["no power", "oxygen", "बिजली"]):
        needs.append("power_medical")
    if any(w in t for w in ["missed med", "medicine", "दवा", "औषध"]):
        needs.append("medication_followup")
    if not needs and not is_safe:
        needs.append("welfare_check")

    if is_crit:
        severity = "CRITICAL"
        reasoning = "Transcript indicates immediate physical danger, entrapment, or urgent medical distress."
        action = "Dispatch nearest emergency rescue unit immediately with GPS & mobility notes."
        if turn_count < 2 and len(user_transcript.split()) < 6:
            reply = {
                "es": "Ayuda está en camino. ¿Cuántas personas están con usted y cuál es su piso o punto de referencia?",
                "hi": "मदद भेजी जा रही है। आपके साथ कितने लोग हैं और आप किस मंजिल या स्थान पर हैं?",
                "mr": "मदत पाठवली जात आहे. तुमच्यासोबत किती लोक आहेत आणि तुम्ही कोणत्या मजल्यावर आहात?",
            }.get(language, "Help is being prioritized right now. How many people are with you, and what floor or landmark are you near?")
            done = False
        else:
            reply = {
                "es": "Entendido. Los rescatistas tienen su ubicación. Manténgase a salvo y con la línea libre.",
                "hi": "समझ गए। बचाव दल को आपकी लोकेशन मिल गई है। सुरक्षित स्थान पर रहें और फ़ोन चालू रखें।",
                "mr": "समजले. बचाव पथकाला तुमचे ठिकाण मिळाले आहे. सुरक्षित रहा आणि फोन सुरू ठेवा.",
            }.get(language, "Understood — emergency dispatch now has your priority alert and GPS. Stay in the safest spot available and keep your phone on.")
            done = True
    elif is_warn:
        severity = "WARNING"
        reasoning = "Caller reported vulnerability symptoms or resource loss (cooling/power/medication/smoke) needing proactive intervention."
        action = "Alert local wellness team / caregiver and follow up with shelter or medical guidance."
        reply = {
            "es": "Gracias por avisarnos. Avisamos a su contacto y equipo de apoyo. ¿Tiene agua y un lugar seguro mientras tanto?",
            "hi": "बताने के लिए धन्यवाद। हम आपकी देखभाल टीम और परिवार को सूचित कर रहे हैं। कृपया पानी पीते रहें और सुरक्षित जगह रहें।",
            "mr": "सांगितल्याबद्दल धन्यवाद. आम्ही तुमच्या कुटुंबाला व मदत पथकाला कळवत आहोत. कृपया पाणी पीत रहा.",
        }.get(language, "Thank you for telling us — I have alerted the response team and your caregiver. Stay hydrated, keep indoors if safe, and we will follow up shortly.")
        done = turn_count >= 1
    elif is_safe:
        severity = "SAFE"
        reasoning = "Caller explicitly confirmed they are safe and did not report distress or missing essentials."
        action = "Mark confirmed safe; no rescue dispatch needed."
        reply = {
            "es": "Me alegra que esté a salvo. Lo marcamos como seguro. Que tenga tranquilidad.",
            "hi": "यह सुनकर अच्छा लगा कि आप सुरक्षित हैं। हमने आपको सुरक्षित दर्ज कर लिया है।",
            "mr": "तुम्ही सुरक्षित आहात हे ऐकून बरे वाटले. आम्ही तुम्हाला सुरक्षित म्हणून नोंदवले आहे.",
        }.get(language, "Glad to hear you are safe. I have marked you as confirmed safe so responders can focus on others in danger.")
        done = True
    else:
        severity = "WARNING"
        reasoning = "Response did not clearly confirm safety; follow-up recommended."
        action = "Ask clarifying safety question or escalate for manual callback."
        reply = {
            "es": "Para confirmar, ¿está usted seguro y necesita asistencia médica o evacuación ahora mismo?",
            "hi": "कृपया स्पष्ट करें — क्या आप सुरक्षित हैं या आपको अभी किसी मदद की जरूरत है?",
            "mr": "कृपया सांगा — तुम्ही सुरक्षित आहात का की तुम्हाला तात्काळ मदतीची गरज आहे?",
        }.get(language, "Just to be sure — are you safe right now, or do you need rescue or medical assistance?")
        done = turn_count >= 2

    return {
        "reply": reply,
        "english_translation": user_transcript,
        "done": done,
        "triage": {
            "severity": severity,
            "people_at_risk": people,
            "injuries": "Reported distress/injury" if "medical_ems" in needs else None,
            "mobility_issue": mobility,
            "location_hint": resident_profile.get("address_note"),
            "needs_tags": needs,
            "recommended_action": action,
            "confidence": 0.72 if is_crit or is_safe else 0.65,
            "reasoning": reasoning,
        },
        "provider": "fallback",
        "model": "deterministic-local-rules",
    }


async def process_call_turn(
    hazard: str,
    language: str,
    history: List[Dict[str, str]],
    user_transcript: str,
    resident_profile: Dict[str, Any],
    custom_reason: str = "",
    hazard_area: str = "",
    distance_km: float | None = None,
) -> Dict[str, Any]:
    """Process one conversational turn using Gemini/Groq/OpenAI, or honest local fallback."""
    lang_code = language if language in SUPPORTED_LANGS else "en"
    lang_name = SUPPORTED_LANGS[lang_code]
    provider, model = get_active_provider()
    turn_num = sum(1 for m in history if m.get("role") == "user") + 1

    if provider != "fallback":
        transcript_log = "\n".join(f"{m['role'].upper()}: {m['text']}" for m in history[-6:])
        reason_line = f"Authority Alert Reason: {custom_reason.strip()}\n" if (custom_reason or "").strip() else ""
        epicenter_line = ""
        if (hazard_area or "").strip() or distance_km is not None:
            dist_txt = f"{distance_km:.1f} km from the citizen" if distance_km is not None else "distance unknown"
            area_txt = (hazard_area or "").strip() or "the marked zone"
            epicenter_line = f"Hazard Epicenter: {area_txt} ({dist_txt})\n"
        prompt_text = (
            f"Active Hazard Mode: {hazard}\n"
            f"{reason_line}"
            f"{epicenter_line}"
            f"User Preferred Language: {lang_name} ({lang_code})\n"
            f"Current User Turn Number: {turn_num}\n"
            f"Resident Profile: name={resident_profile.get('name')}, "
            f"tags={resident_profile.get('tags', [])}, "
            f"address_note={resident_profile.get('address_note', 'unknown')}\n"
            f"Conversation so far:\n{transcript_log}\n"
            f"Latest USER message: {user_transcript}"
        )
        try:
            if provider == "gemini":
                parsed = await _call_gemini(prompt_text, model)
            elif provider == "groq":
                parsed = await _call_openai_compat(
                    "https://api.groq.com/openai/v1/chat/completions",
                    os.getenv("GROQ_API_KEY", "").strip(),
                    model,
                    prompt_text,
                )
            else:
                parsed = await _call_openai_compat(
                    "https://api.openai.com/v1/chat/completions",
                    os.getenv("OPENAI_API_KEY", "").strip(),
                    model,
                    prompt_text,
                )

            triage = parsed.get("triage") or {}
            sev = str(triage.get("severity", "PENDING")).upper()
            if sev not in ("CRITICAL", "WARNING", "SAFE", "PENDING"):
                sev = "PENDING"
            call_status = str(parsed.get("call_status", "")).lower().strip()
            if call_status not in ("calling", "help", "safe"):
                if sev in ("CRITICAL", "WARNING"):
                    call_status = "help"
                elif sev == "SAFE":
                    call_status = "safe"
                else:
                    call_status = "calling"

            return {
                "reply": str(parsed.get("reply") or "This is LifelineX Emergency Dispatch. Please confirm immediately if you are safe.").strip(),
                "english_translation": str(parsed.get("english_translation") or user_transcript).strip(),
                "call_status": call_status,
                "done": bool(parsed.get("done", call_status == "safe" or turn_num >= 3)),
                "triage": {
                    "severity": sev,
                    "people_at_risk": max(0, int(triage.get("people_at_risk") or 0)),
                    "injuries": triage.get("injuries"),
                    "mobility_issue": bool(triage.get("mobility_issue", False)),
                    "location_hint": triage.get("location_hint") or resident_profile.get("address_note"),
                    "needs_tags": list(triage.get("needs_tags") or []),
                    "recommended_action": str(triage.get("recommended_action") or "Await caller safety confirmation."),
                    "confidence": float(triage.get("confidence") or 0.85),
                    "reasoning": str(triage.get("reasoning") or "Classified by live dispatch AI from caller transcript."),
                },
                "provider": provider,
                "model": model,
            }
        except Exception as exc:
            print(f"[LifelineX AI] {provider} call failed ({exc}); falling back to deterministic parser.")

    return _fallback_triage(hazard, lang_code, history, user_transcript, resident_profile)
