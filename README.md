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

### Only Two Trusted Triggers (Zero Prank / Spam Risk)

Zone-wide emergency check-in calls can **only** be initiated by:
1. **Live Environmental Intelligence (Open-Meteo APIs)** — real-time rainfall, river discharge, temperature/heat index, wind gusts, and air quality (PM2.5/CO) crossing a danger threshold anywhere on Earth (no API key required).
2. **Verified Authorities & Registered Caregivers** — city emergency desks, disaster agencies (NDRF / FEMA / 911 / 112), rangers, lifeguards, or family caregivers scheduling daily elderly wellness checks.

---

## Four Unified Emergency Modes

| Mode | Live Trigger | What LifelineX Asks | Escalates To |
| :--- | :--- | :--- | :--- |
| **Flood & Water Surge** | Open-Meteo Flood + Rain API (river discharge m³/s, precipitation) | Rising water, people trapped, upper-floor access, landmarks | Swift-water rescue / 911 / 112 |
| **Extreme Heatwave** | Open-Meteo Weather API (temperature & heat index) | Cooling/AC status, drinking water, dizziness/heatstroke symptoms | Cooling center / EMS / Family |
| **Storm & Wildfire Smoke** | Open-Meteo Wind, Storm & Air Quality API (gusts, PM2.5, CO) | Indoor safety, power loss (oxygen/medical devices), breathing issues | Shelter / Fire & Rescue |
| **Elderly Wellness Check** | Scheduled check-in (or triggered during any hazard) | Mood/confusion, morning medication, falls, hydration | Family Caregiver / EMS |

---

## Key Features

* **Interactive Multi-Turn AI Voice Calls:** Real browser microphone capture + Speech-to-Text + live LLM reasoning + spoken Text-to-Speech reply in **English, Spanish, Hindi, Marathi, Tamil, and Bengali**.
* **Explainable AI Triage Card:** Every call returns structured JSON (`CRITICAL` / `WARNING` / `SAFE`, people at risk, injuries/medical needs, mobility constraints, location hint, English translation, recommended responder, and a **1-line explanation of why it was flagged**).
* **30-Second No-Answer Auto-Escalation:** Unanswered or declined calls automatically escalate to **`NO ANSWER — WELFARE CHECK NEEDED`** and jump into the responder queue weighted by vulnerability tags.
* **AI-Prioritized Command Center:** Live counters (`Called`, `Confirmed Safe`, `Needs Rescue`, `No Answer`), interactive **3 km geofence radar map**, and dynamic priority ranking.
* **Real DSP Noise Filtering + SNR Proof:** `scipy` 4th-order Butterworth bandpass filter (`220–3400 Hz`) + dynamic noise gate with real **before/after SNR (dB)** reporting.
* **Global Live Data + Demo Mode:** Works for **any GPS location on Earth** via Open-Meteo (default English-first presets for Austin, Miami, London, Mumbai, and Varanasi — plus live city search and GPS).
* **Honest Safety Design:** Does not claim to replace 911/112 — includes a direct **`Call 911 / 112`** action alongside an in-alert voice status option for jammed hotlines or language barriers.

---

## Architecture

```
[Open-Meteo Weather / Flood / Air Quality APIs]   [Verified Authority / Caregiver]
                       │                                        │
                       └──────────────────┬─────────────────────┘
                                          ▼
                   [FastAPI Backend — LifelineX Engine]
                   • hazards.py   : 0–100 live multi-hazard risk scoring
                   • geo.py       : 3.0 km Haversine geofence & bearings
                   • audio_dsp.py : Butterworth bandpass + noise gate + SNR (dB)
                   • ai_agent.py  : Live LLM multi-turn voice triage (Gemini / Groq / OpenAI)
                   • WebSocket    : Real-time call dispatch & triage broadcast
                                          │
                 ┌────────────────────────┴────────────────────────┐
                 ▼                                                 ▼
    [Command & Care Center]                           [Resident / Senior Phone]
    • Live hazard risk & map                          • 30s incoming AI check-in call
    • Launch zone / elderly check-in                  • Speaks back in native language
    • AI-ranked rescue & welfare queue                • Auto-escalates if unanswered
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

1. Open **Command Center** (tab 1) and pick any global city preset (e.g., *Austin Flash Flood Zone*, *Miami Coastal*, *Mumbai*) to fetch **live Open-Meteo weather, flood, and air-quality data**.
2. Open **Resident / Senior Phone** (tab 2) — it automatically connects via WebSocket to the same 3 km geofence.
3. Choose a scenario (**Flood**, **Heatwave**, **Storm / Smoke**, or **Elderly Wellness Check**) in the Command Center and click **Launch AI Check-In Calls**.
4. In the Resident tab, **answer the ringing AI call** and speak (or type) a distress reply — watch the live AI ask a contextual follow-up, then inspect the **AI Triage Card** with English translation, extracted facts, priority score, and reasoning on the Command Center!
5. Trigger a second call and **let the 30s timer expire** (or click Decline) to watch **No-Answer Auto-Escalation** promote it for a physical welfare check.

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
