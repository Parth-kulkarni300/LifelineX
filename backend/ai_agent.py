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
        "en": "This is LifelineX Emergency Check-In. A rapid flood warning is active in your area. Are you safe right now, and is water entering where you are?",
        "es": "Esta es una llamada de emergencia de LifelineX. Hay una alerta de inundación en su zona. ¿Está a salvo ahora mismo y está entrando agua donde se encuentra?",
        "hi": "यह LifelineX आपातकालीन सुरक्षा कॉल है। आपके क्षेत्र में बाढ़ की चेतावनी जारी है। क्या आप अभी सुरक्षित हैं और क्या पानी आपके घर या आसपास भर रहा है?",
        "mr": "हा LifelineX आणीबाणी सुरक्षा कॉल आहे. तुमच्या परिसरात पुराचा इशारा आहे. तुम्ही सध्या सुरक्षित आहात का आणि पाणी आत येत आहे का?",
        "ta": "இது LifelineX அவசர பாதுகாப்பு அழைப்பு. உங்கள் பகுதியில் வெள்ள எச்சரிக்கை உள்ளது. நீங்கள் இப்போது பாதுகாப்பாக உள்ளீர்களா? தண்ணீர் உள்ளே வருகிறதா?",
        "bn": "এটি LifelineX জরুরি নিরাপত্তা কল। আপনার এলাকায় বন্যার সতর্কতা জারি হয়েছে। আপনি কি এখন নিরাপদে আছেন এবং জল কি ভেতরে ঢুকছে?",
    },
    "heatwave": {
        "en": "This is LifelineX Safety Check-In. An extreme heatwave alert is active today. Do you have cooling and drinking water right now, and are you feeling okay?",
        "es": "Esta es una llamada de seguridad de LifelineX. Hay una ola de calor extrema hoy. ¿Tiene aire acondicionado o agua potable ahora mismo y se siente bien?",
        "hi": "यह LifelineX सुरक्षा कॉल है। आज आपके क्षेत्र में भीषण लू की चेतावनी है। क्या आपके पास ठंडी जगह और पीने का पानी है? क्या आपको चक्कर या कमज़ोरी महसूस हो रही है?",
        "mr": "हा LifelineX सुरक्षा कॉल आहे. आज तीव्र उष्णतेच्या लाटेचा इशारा आहे. तुमच्याकडे थंड जागा आणि पिण्याचे पाणी आहे का? तुम्हाला चक्कर येत आहे का?",
        "ta": "இது LifelineX பாதுகாப்பு அழைப்பு. இன்று கடுமையான வெப்ப அலை எச்சரிக்கை உள்ளது. உங்களிடம் குடிநீரும் குளிர் வசதியும் உள்ளதா? உடல் நலமாக உள்ளீர்களா?",
        "bn": "এটি LifelineX নিরাপত্তা কল। আজ তীব্র তাপপ্রবাহের সতর্কতা রয়েছে। আপনার কাছে কি ঠান্ডা জায়গা ও পানীয় জল আছে? আপনি কি সুস্থ বোধ করছেন?",
    },
    "storm": {
        "en": "This is LifelineX Safety Check-In. Severe storm or hazardous smoke conditions are reported nearby. Are you safely indoors, and is anyone having trouble breathing or without power?",
        "es": "Esta es una llamada de LifelineX. Hay tormenta severa o humo peligroso cerca. ¿Está a salvo en el interior? ¿Alguien tiene dificultad para respirar o no tiene electricidad?",
        "hi": "यह LifelineX सुरक्षा कॉल है। आपके पास तेज़ तूफ़ान या खतरनाक धुएं की चेतावनी है। क्या आप सुरक्षित रूप से अंदर हैं? क्या किसी को सांस लेने में दिक्कत या बिजली जाने की समस्या है?",
        "mr": "हा LifelineX सुरक्षा कॉल आहे. जवळच जोरदार वादळ किंवा धोकादायक धूर आहे. तुम्ही सुरक्षितपणे आत आहात का? कोणाला श्वास घ्यायला त्रास किंवा वीज गेल्याची समस्या आहे का?",
        "ta": "இது LifelineX பாதுகாப்பு அழைப்பு. கடுமையான புயல் அல்லது ஆபத்தான புகை அருகில் உள்ளது. நீங்கள் பாதுகாப்பாக உள்ளே இருக்கிறீர்களா? யாருக்காவது மூச்சுத் திணறல் உள்ளதா?",
        "bn": "এটি LifelineX নিরাপত্তা কল। কাছাকাছি তীব্র ঝড় বা বিপজ্জনক ধোঁয়া রয়েছে। আপনি কি নিরাপদে ঘরের ভেতরে আছেন? কারও শ্বাসকষ্ট বা বিদ্যুৎ বিভ্রাট আছে কি?",
    },
    "custom": {
        "en": "This is LifelineX Emergency Check-In. Local authorities have issued an urgent safety alert in your area. Are you safe right now, and do you need immediate assistance?",
        "es": "Esta es una llamada de emergencia de LifelineX. Las autoridades locales emitieron una alerta urgente en su zona. ¿Está a salvo ahora mismo y necesita ayuda?",
        "hi": "यह LifelineX आपातकालीन सुरक्षा कॉल है। स्थानीय प्रशासन ने आपके क्षेत्र में एक ज़रूरी सुरक्षा चेतावनी जारी की है। क्या आप अभी सुरक्षित हैं और क्या आपको तुरंत मदद चाहिए?",
        "mr": "हा LifelineX आणीबाणी सुरक्षा कॉल आहे. स्थानिक प्रशासनाने तुमच्या भागात तातडीचा सुरक्षा इशारा जारी केला आहे. तुम्ही सुरक्षित आहात का आणि तुम्हाला मदतीची गरज आहे का?",
        "ta": "இது LifelineX அவசர பாதுகாப்பு அழைப்பு. உங்கள் பகுதியில் அவசர பாதுகாப்பு எச்சரிக்கை விடுக்கப்பட்டுள்ளது. நீங்கள் பாதுகாப்பாக உள்ளீர்களா? உதவி தேவையா?",
        "bn": "এটি LifelineX জরুরি নিরাপত্তা কল। স্থানীয় প্রশাসন আপনার এলাকায় জরুরি সতর্কতা জারি করেছে। আপনি কি এখন নিরাপদে আছেন এবং সাহায্যের প্রয়োজন আছে?",
    },
    "elderly": {
        "en": "Good day, this is your scheduled LifelineX wellness check-in. How are you feeling today? Have you had water and taken your regular medication?",
        "es": "Buenos días, esta es su llamada programada de bienestar de LifelineX. ¿Cómo se siente hoy? ¿Ha tomado agua y sus medicamentos?",
        "hi": "नमस्ते, यह आपकी LifelineX नियमित स्वास्थ्य जांच कॉल है। आज आप कैसा महसूस कर रहे हैं? क्या आपने पानी पिया है और अपनी दवाइयाँ ली हैं?",
        "mr": "नमस्कार, हा तुमचा LifelineX नियमित आरोग्य तपासणी कॉल आहे. आज तुम्हाला कसे वाटत आहे? तुम्ही पाणी आणि नियमित औषधे घेतली आहेत का?",
        "ta": "வணக்கம், இது உங்கள் LifelineX தினசரி நலன் விசாரிப்பு அழைப்பு. இன்று நீங்கள் எப்படி உணர்கிறீர்கள்? தண்ணீர் குடித்து மருந்துகளை எடுத்துக்கொண்டீர்களா?",
        "bn": "নমস্কার, এটি আপনার LifelineX নিয়মিত সুস্থতা খোঁজ নেওয়ার কল। আজ আপনি কেমন আছেন? আপনি কি জল পান করেছেন এবং আপনার ওষুধ খেয়েছেন?",
    },
}

SYSTEM_PROMPT = """You are LifelineX, a calm, concise, life-saving emergency voice check-in AI agent speaking on a live phone call.
Your job:
1. Respond warmly and briefly in the SAME language as the user (1–2 short spoken sentences max — no markdown, no bullets).
2. Assess the user's safety for the active hazard (flood, heatwave, storm/smoke, or elderly wellness check).
3. If the user is in danger and critical details are missing (e.g., how many people, injuries, floor/landmark, medical need), ask ONE clear follow-up question.
4. Once the user confirms they are safe OR you have enough rescue details (or turn >= 2), set "done": true and give one brief reassuring instruction.
5. Always provide an accurate "english_translation" of what the USER just said for emergency dispatchers.

Return ONLY valid JSON matching this exact schema:
{
  "reply": "string (1-2 short spoken sentences in user's language)",
  "english_translation": "string (translation of user's latest message into English)",
  "done": boolean,
  "triage": {
    "severity": "CRITICAL" | "WARNING" | "SAFE",
    "people_at_risk": integer,
    "injuries": "string or null",
    "mobility_issue": boolean,
    "location_hint": "string or null",
    "needs_tags": ["string"],
    "recommended_action": "string",
    "confidence": number (0.0 to 1.0),
    "reasoning": "string (1 clear sentence explaining WHY this severity was assigned)"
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


def get_opening_prompt(hazard: str, language: str = "en", custom_reason: str = "") -> str:
    h = hazard if hazard in OPENING_PROMPTS else "flood"
    lang = language if language in SUPPORTED_LANGS else "en"
    reason = (custom_reason or "").strip()
    if reason:
        if lang == "hi":
            return f"यह LifelineX आपातकालीन सुरक्षा कॉल है। स्थानीय प्रशासन ने '{reason}' के लिए चेतावनी जारी की है। क्या आप अभी सुरक्षित हैं और क्या आपको किसी मदद की जरूरत है?"
        if lang == "mr":
            return f"हा LifelineX आणीबाणी सुरक्षा कॉल आहे. प्रशासनाने '{reason}' साठी इशारा दिला आहे. तुम्ही सुरक्षित आहात का आणि तुम्हाला मदत हवी आहे का?"
        if lang == "es":
            return f"Esta es una llamada de emergencia de LifelineX. Las autoridades locales emitieron una alerta por: {reason}. ¿Está a salvo ahora mismo y necesita ayuda?"
        if lang == "ta":
            return f"இது LifelineX அவசர பாதுகாப்பு அழைப்பு. '{reason}' தொடர்பாக எச்சரிக்கை விடுக்கப்பட்டுள்ளது. நீங்கள் பாதுகாப்பாக உள்ளீர்களா?"
        if lang == "bn":
            return f"এটি LifelineX জরুরি নিরাপত্তা কল। '{reason}' সম্পর্কে সতর্কতা জারি হয়েছে। আপনি কি এখন নিরাপদে আছেন?"
        return f"This is LifelineX Emergency Check-In. Local authorities issued an alert regarding: {reason}. Are you safe right now, and do you need any help?"
    return OPENING_PROMPTS[h].get(lang, OPENING_PROMPTS[h]["en"])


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


async def _call_openai_compat(url: str, key: str, model: str, prompt_text: str) -> Dict[str, Any]:
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt_text},
        ],
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "max_tokens": 512,
    }
    async with httpx.AsyncClient(timeout=18.0) as client:
        resp = await client.post(url, headers=headers, json=payload)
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

    is_crit = any(k in t for k in critical_kw)
    is_warn = any(k in t for k in warning_kw)
    is_safe = any(k in t for k in safe_kw) and not is_crit and not is_warn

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
) -> Dict[str, Any]:
    """Process one conversational turn using Gemini/Groq/OpenAI, or honest local fallback."""
    lang_code = language if language in SUPPORTED_LANGS else "en"
    lang_name = SUPPORTED_LANGS[lang_code]
    provider, model = get_active_provider()
    turn_num = sum(1 for m in history if m.get("role") == "user") + 1

    if provider != "fallback":
        transcript_log = "\n".join(f"{m['role'].upper()}: {m['text']}" for m in history[-6:])
        reason_line = f"Authority Alert Reason: {custom_reason.strip()}\n" if (custom_reason or "").strip() else ""
        prompt_text = (
            f"Active Hazard Mode: {hazard}\n"
            f"{reason_line}"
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
            sev = str(triage.get("severity", "WARNING")).upper()
            if sev not in ("CRITICAL", "WARNING", "SAFE"):
                sev = "WARNING"

            return {
                "reply": str(parsed.get("reply") or "Thank you, we have logged your update.").strip(),
                "english_translation": str(parsed.get("english_translation") or user_transcript).strip(),
                "done": bool(parsed.get("done", turn_num >= 2)),
                "triage": {
                    "severity": sev,
                    "people_at_risk": max(1, int(triage.get("people_at_risk") or 1)),
                    "injuries": triage.get("injuries"),
                    "mobility_issue": bool(triage.get("mobility_issue", False)),
                    "location_hint": triage.get("location_hint") or resident_profile.get("address_note"),
                    "needs_tags": list(triage.get("needs_tags") or []),
                    "recommended_action": str(triage.get("recommended_action") or "Review and monitor caller."),
                    "confidence": float(triage.get("confidence") or 0.85),
                    "reasoning": str(triage.get("reasoning") or "Classified by live LLM from caller transcript."),
                },
                "provider": provider,
                "model": model,
            }
        except Exception as exc:
            print(f"[LifelineX AI] {provider} call failed ({exc}); falling back to deterministic parser.")

    return _fallback_triage(hazard, lang_code, history, user_transcript, resident_profile)
