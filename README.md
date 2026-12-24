# LifelineX — Proactive Multi-Hazard AI Emergency Check-In Agent

> **"911 waits for you to call. We call you first."**  
> Built for **ForgeHacks December 2026** — *AI for Social Good* Track

---

## The Problem

During flash floods, heatwaves, severe storms, and wildfire smoke events, emergency systems rely on **two broken patterns**:

1. **911 / 112 / 100 are reactive** — they wait for you to call. If you're asleep, dizzy from heatstroke, trapped without power, panicked, or elderly and confused, you may never dial. During mass disasters, hotlines jam within minutes.
2. **WEA / SMS emergency alerts are one-way** — authorities broadcast a warning and have **zero visibility** into who actually heard it, who is trapped, who needs mobility/medical help, or who didn't respond.

## The Solution: LifelineX

**LifelineX** is a **proactive, multilingual, multi-hazard AI voice check-in platform** that closes the emergency feedback loop.

Instead of waiting for victims to dial emergency services, **LifelineX calls every registered resident or vulnerable person inside a danger zone in their own language**, holds a natural two-way voice conversation, extracts structured triage intelligence with a live LLM, and ranks urgent or unanswered cases at the top of the responder queue.

### Authority-Only Call Trigger + Advisory Open-Meteo Intelligence

To prevent false alarms, prank calls, or unintended mass outreach:
1. **Open-Meteo Is Advisory-Only** — real-time rainfall, river discharge, temperature/heat index, wind gusts, and air quality (PM2.5/CO) display an **advisory alert banner** on the Authority Dashboard when risk crosses threshold (`>= 70`). **Open-Meteo never places calls on its own.**
2. **Verified Authorities Launch Calls** — only an authenticated Authority (verified with an agency access code) can pick the exact hazard center on **OpenStreetMap**, choose the target radius (`1 km / 3 km / 5 km / City`), and click **Call citizens in zone**.
3. **Optional Priority Assistance** — everyone inside the target circle is called equally. Optional tags (`Older adult (65+)`, `Living alone`, `Wheelchair / mobility help`) can be added during sign-up or in Settings to help responders prioritize rescue.

---

## Four Check-In Modes

| Mode | Advisory Signal | What LifelineX Asks | Escalates To |
| :--- | :--- | :--- | :--- |
| **Flood & Water Surge** | Open-Meteo Flood + Rain API (river discharge m³/s, precipitation) | Rising water, people trapped, upper-floor access, landmarks | Swift-water rescue / 911 / 112 |
| **Extreme Heatwave** | Open-Meteo Weather API (temperature & heat index) | Cooling/AC status, drinking water, dizziness/heatstroke symptoms | Cooling center / EMS / Family |
| **Storm & Wildfire Smoke** | Open-Meteo Wind, Storm & Air Quality API (gusts, PM2.5, CO) | Indoor safety, power loss (medical devices), breathing issues | Shelter / Fire & Rescue |
| **Priority Wellness Check** | Authority-initiated or follow-up check | Well-being, injuries, medication, falls, hydration | Family Contact / EMS |

---

## Key Features

* **Interactive Multi-Turn AI Voice Calls:** Real browser microphone capture + Speech-to-Text + live LLM reasoning + spoken Text-to-Speech reply in **English, Spanish, Hindi, Marathi, Tamil, and Bengali**.
* **Explainable AI Triage Card:** Every call returns structured JSON (`CRITICAL` / `WARNING` / `SAFE`, people at risk, injuries/medical needs, mobility constraints, location hint, English translation, recommended responder, and a **1-line explanation of why it was flagged**).
* **30-Second No-Answer Auto-Escalation:** Unanswered or declined calls automatically escalate to **`NO ANSWER — WELFARE CHECK NEEDED`** and jump into the responder queue.
* **Exception-Only Command Center:** Filter tabs (`Needs Action` | `Calling` | `Safe` | `All`), live counters, and an interactive **OpenStreetMap geofence** (click anywhere to move the center, toggle `1 / 3 / 5 km / City`) with **zero API key required**.
* **Clean Citizen Dashboard:** Calm Light-Mode status screen with live Open-Meteo conditions, check-in history timeline, direct **`Call 911 / 112`** action, and a **Settings modal** for location, language, and optional priority tags.
* **Real DSP Noise Filtering + SNR Proof:** `scipy` 4th-order Butterworth bandpass filter (`220–3400 Hz`) + dynamic noise gate with real **before/after SNR (dB)** reporting.
* **City-Scoped Firebase Auth & Firestore:** Separate authenticated **Citizen** and **Authority** accounts with real-time Firestore sync scoped strictly to each city.

---

## Architecture

```
[Open-Meteo Weather / Flood / Air Quality APIs]        [Verified Authority]
               │ (advisory only)                                │
               └──────────────────────┬─────────────────────────┘
                                      ▼
               [Firebase Auth + Firestore (City-Scoped Real-Time Sync)]
               • Citizen & Authority accounts (separate auth flows)
               • Active campaign & call records inside chosen map radius

               [FastAPI Backend — LifelineX AI & DSP Engine]
               • hazards.py   : 0–100 live multi-hazard risk scoring
               • geo.py       : Haversine geofence & compass bearings
               • audio_dsp.py : Butterworth bandpass + noise gate + SNR (dB)
               • ai_agent.py  : Live LLM multi-turn voice triage (Groq / Gemini / OpenAI)
                                      │
             ┌────────────────────────┴────────────────────────┐
             ▼                                                 ▼
[Authority Command Center]                          [Citizen Dashboard]
• Open-Meteo advisory banner (>=70)                 • Calm All Clear / active alert hero
• Clickable OpenStreetMap zone + radius             • 30s incoming AI check-in call
• Exception-only triage queue                       • Settings modal & optional tags
```

---

## Quickstart

### Prerequisites
* **Python 3.10+**
* **Node.js 20+** & npm

### 1. Backend Setup (FastAPI)

```bash
pip install -r requirements.txt
cp .env.example .env
```

*(Optional but recommended)* Add a free **Gemini** (`GEMINI_API_KEY`) or **Groq** (`GROQ_API_KEY`) key to `.env` to enable live LLM multi-turn reasoning. If no key is set, LifelineX clearly flags its local deterministic fallback mode in the UI and API response (`provider: "fallback"`).

Start the backend:

```bash
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Frontend Setup (Next.js)

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## How to Demo in 90 Seconds

1. Sign up as a **Verified Authority** (enter your city and access code) to open the **Command Center** with live **Open-Meteo** weather/flood/AQI context and **OpenStreetMap**.
2. Click anywhere on the map to position your target zone, pick a radius (`1 km / 3 km / 5 km / City`), and click **Add 4 Demo Residents** (or register a separate Citizen account in the same city).
3. Choose a mode (**Flood**, **Heatwave**, **Storm / Smoke**, or **Wellness Check**) and click **Call citizens in zone**.
4. In the Citizen dashboard (or using the demo reply buttons on a card), answer the ringing call and speak/send a distress reply — watch the live AI ask a contextual follow-up and populate the **AI Triage Card** with English translation, extracted facts, priority score, and reasoning.
5. Let a second call hit **No Answer (30s)** to watch it auto-escalate under the **Needs Action** filter tab.

---

## API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service status & active LLM provider (`gemini`, `groq`, `openai`, or `fallback`). |
| `GET` | `/api/hazards/live` | Live Open-Meteo Weather, Flood, and Air Quality risk scores (0–100) for any `lat, lon`. |
| `GET` | `/api/geocode` | Free Open-Meteo city/place geocoding search. |
| `GET` | `/api/state` | Current campaign, residents, call statuses, and AI-prioritized rescue queue. |
| `POST` | `/api/campaign/launch` | Authority/caregiver-only launch of a zone-wide AI check-in or elderly check-in. |
| `POST` | `/api/campaign/reset` | Clears active campaign back to standby. |
| `POST` | `/api/call/turn` | Multi-turn AI voice conversation turn (speech transcript → LLM reply + structured triage). |
| `POST` | `/api/call/outcome` | Marks a call `safe`, `help`, or `no_answer` (auto-escalation). |
| `POST` | `/api/audio/denoise` | Runs Butterworth bandpass + noise gate DSP and returns **SNR (dB) improvement** metrics. |
| `WS` | `/ws` | Real-time bidirectional event feed for calls, triage updates, and command counters. |

---

## Prior Baseline & ForgeHacks December 2026 Work

This repository was created fresh for **ForgeHacks December 2026** (built December 23–27, 2026). The general concept of a 30-second auto-escalating emergency call was inspired by our earlier river-safety prototype ([CoastGuard-AI](https://github.com/Parth-kulkarni300/CoastGuard-AI)), and the Butterworth DSP filter design (`scipy.signal.butter` + noise gate) adapts the same mathematical approach — now upgraded with real **before/after SNR (dB) measurement**. Everything else — the multi-hazard **LifelineX** architecture, Open-Meteo Weather/Flood/Air-Quality risk engine, live Gemini/Groq multi-turn conversational voice agent, Elderly Wellness Check mode, explainable AI triage cards, AI-prioritized dispatch queue, authority-only trigger model, and redesigned Next.js frontend — was engineered fresh for ForgeHacks December 2026.

## License

MIT License — see [LICENSE](./LICENSE).
