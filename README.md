# LifelineX — Proactive Multi-Hazard AI Emergency Check-In Agent

> **"911 waits for you to call. We call you first."**  
> Built for **ForgeHacks December 2026** — *AI for Social Good* Track

[![Live Demo](https://img.shields.io/badge/Live%20Demo-lifeline--x--nine.vercel.app-dc2626?style=for-the-badge)](https://lifeline-x-nine.vercel.app/)
[![Backend API](https://img.shields.io/badge/API%20Health-Render%20Live-059669?style=for-the-badge)](https://lifelinex-fnan.onrender.com/api/health)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate?style=for-the-badge)](./LICENSE)

**Live App:** [https://lifeline-x-nine.vercel.app/](https://lifeline-x-nine.vercel.app/)  
**API Health:** [https://lifelinex-fnan.onrender.com/api/health](https://lifelinex-fnan.onrender.com/api/health) *(Render free tier — allow ~50s cold start if idle)*

---

## The Problem

During flash floods, heatwaves, severe storms, gas leaks, and wildfire smoke events, emergency response fails in **two critical ways**:

1. **911 / 112 / 100 are reactive** — they wait for victims to dial. If someone is trapped, unconscious, elderly, panicked, or dizzy from heatstroke, they may never place a call. During mass disasters, hotlines jam within minutes.
2. **SMS / WEA alerts are one-way** — authorities broadcast a warning and have **zero visibility** into who heard it, who is trapped, who needs mobility/medical help, or who failed to respond.

---

## The Solution: LifelineX

**LifelineX** is a **proactive, multilingual, real-time AI voice check-in platform** that closes the emergency feedback loop.

When an authority identifies a hazard zone on **OpenStreetMap**, LifelineX automatically rings every registered citizen inside that radius in their preferred language with an **emotionally expressive neural voice** (**ElevenLabs `Sarah`** for English/Spanish; **Gnani `Shivani`** for Hindi/Marathi/Tamil/Bengali). It addresses each citizen **by name**, states the **exact hazard epicenter area and their distance in km**, listens to their spoken reply, runs live **Groq LLM triage**, delivers **hazard-specific closing safety instructions**, and ranks urgent or unanswered callers at the top of the **Authority Rescue Triage Queue**.

### Authority-Only Trigger + Advisory Open-Meteo Telemetry

- **Open-Meteo Is Advisory-Only:** Live rainfall, river discharge, temperature/heat index, wind gusts, and air quality (AQI / PM2.5) power an advisory dashboard (`>= 70` risk threshold). Weather feeds never trigger mass calls automatically.
- **Explicit Human Control:** Authenticated Authority operators search any city street/area, position the hazard circle, choose the radius (`1 km` / `3 km` / `5 km` or slider `0.5–25 km`), and click **Initiate AI Voice Calls**.
- **Auto-Locked Epicenter:** Launching a campaign automatically locks the hazard epicenter so accidental map clicks can't shift the active zone, and unlocks automatically when the campaign ends.

---

## Four Check-In Modes

| Mode | Advisory Signal | What LifelineX Asks | Escalates To |
| :--- | :--- | :--- | :--- |
| **Flood & Water Surge** | Open-Meteo Flood + Rain (river discharge m³/s, mm/h) | Rising water, trapped occupants, upper-floor access, landmarks | Swift-water rescue / 112 / 911 |
| **Extreme Heatwave** | Open-Meteo Weather (temperature, apparent heat index) | Cooling/AC access, drinking water, dizziness or heatstroke symptoms | Cooling center / EMS |
| **Storm & Smoke** | Open-Meteo Wind, Storm & Air Quality (gusts, PM2.5) | Indoor safety, power loss (medical devices), breathing issues | Fire & Rescue / Shelter |
| **Custom Hazard** | Authority-entered incident (e.g., Gas Leak, Fire, Collapse) | Tailored emergency inquiry + immediate hazard-specific instructions | Nearest Dispatch / 112 |

---

## Key Features

- **Natural Human-Sounding Neural Voice Calls:**
  - **Hybrid TTS (`backend/tts_service.py`):** **ElevenLabs `Sarah`** (`eleven_flash_v2_5`) for English & Spanish + **Gnani `Shivani`** (`timbre-v3.0`) for Hindi, Marathi, Tamil, and Bengali.
  - **Fused Low-Latency Voice Turn (`/api/ai/voice-turn`):** Combines LLM triage reasoning + natural reply + synthesized audio in a single round-trip with automatic abort guards so zero ghost audio plays after hang-up.
  - **Personalized & Location-Aware:** Opens with `"Hello {Name}, I am speaking from LifelineX Emergency..."`, names the **exact epicenter neighborhood** (`/api/reverse-geocode`), and tells the citizen their **exact distance in km**.
  - **Full Phone Call UX:** Real ringtone (`public/emergency-ring.mp3`), compact mobile-style call modal (`325px × 630px`), speech-to-text microphone input + optional text input, and OS-level notification banners (`Enable Alerts` / `Alerts`) with blinking tab title.
- **Exception-Only Rescue Triage Queue & Priority Dispatch:**
  - **Clean AI Triage Summary:** Displays concise AI triage reasoning right inside each emergency card and dispatch modal (fallback to raw quote/note only when no reasoning exists yet, such as SOS or unanswered calls).
  - **`< 1 km` Proximity-First Priority:** Callers strictly inside `1 km` of the epicenter jump to the top (tagged `<1 km`), ordered next by triage urgency score (`priorityScore`) and optional vulnerability tags (`Older adult (65+)`, `Living alone`, `Wheelchair / mobility help`).
  - **Server-Side Auto-Escalation (`backend/escalation.py`):** Background sweeper monitors unanswered calls (`45s`) and stalled active calls (`120s`) directly in Firestore via `firebase-admin` — escalating even if the citizen's browser drops offline.
  - **One-Tap Redial:** Every `NO ANSWER` card includes a green **`Call`** button to immediately re-ring that citizen without restarting the whole campaign.
  - **Dispatch / Locate Brief Modal:** Exact GPS coordinates (one-click copy), **Open in Google Maps** link, clickable `tel:` phone number, optional priority tags, triage summary, and **Copy Brief**.
- **Citizen Safety Dashboard (Mobile & Desktop Responsive):**
  - **Real-Time Personalized Greeting** + green/red active status banner + interactive **Citizen Situation Map** (blue `You · Live GPS` pin; red epicenter circle + distance line during active alerts).
  - **Emergency SOS Siren Button:** Confirms and broadcasts an instant red SOS alert directly into the Authority queue.
  - **Check In as Safe:** Clears active emergency/no-answer/SOS states immediately, removes the citizen from the rescue queue, and turns their map pin green (`SAFE (VERIFIED)`).
  - **Live Local Conditions** (Open-Meteo AQI, Temperature, Rainfall/River, Wind & Sky), **Alert History** across recent campaigns, and **Settings** (street-level GPS/search, language, phone, optional priority tags).
- **Audio DSP Noise Filtering:** `scipy` 4th-order Butterworth bandpass filter (`220–3400 Hz`) + dynamic noise gate with real **before/after SNR (dB)** reporting (`/api/audio/denoise`).

---

## Architecture

```text
[Open-Meteo Weather / Flood / Air Quality APIs]       [Authority Operator]
                │ (advisory only)                              │
                └────────────────────┬─────────────────────────┘
                                     ▼
            [Firebase Auth + Firestore (Real-Time City Sync)]
            • Citizen & Authority accounts + live GPS pins
            • Active campaigns, auto-locked epicenter & call docs
            • Citizen SOS alerts & Alert History

            [FastAPI Backend — Render (Python 3.12.7)]
            • ai_agent.py    : Groq LLM (qwen/qwen3.8-27b) + fallback triage
            • tts_service.py : Hybrid ElevenLabs (Sarah) + Gnani (Shivani) TTS
            • escalation.py  : Server-side unanswered/stalled call sweeper
            • hazards.py     : Live Open-Meteo 0–100 multi-hazard scoring
            • audio_dsp.py   : Butterworth bandpass + noise gate + SNR (dB)
                                     │
            ┌────────────────────────┴────────────────────────┐
            ▼                                                 ▼
[Authority Command Center (Next.js)]         [Citizen Dashboard (Next.js)]
• Full-bleed OpenStreetMap + radar rings     • Live GPS pin + hazard circle
• Search area, hazard mode & radius slider   • Incoming AI call + ringtone
• Rescue Triage Queue (<1 km priority, SOS)  • Check In as Safe & Emergency SOS
• Dispatch Brief (GPS, Maps link, tel:)      • Local Conditions & Alert History
```

---

## Tech Stack

- **Frontend:** Next.js 16 (App Router, Turbopack), React, TypeScript, Tailwind CSS v4, Leaflet + OpenStreetMap (zero API key), Lucide Icons
- **Backend:** FastAPI, Uvicorn, Python `3.12.7`, `scipy` (Butterworth DSP), `httpx`, `google-cloud-firestore` / `firebase-admin`
- **AI & Voice:** Groq (`qwen/qwen3.8-27b`), ElevenLabs (`eleven_flash_v2_5`, Sarah), Gnani.ai (`timbre-v3.0`, Shivani), Web Speech API (STT)
- **Data & Auth:** Firebase Authentication + Cloud Firestore, Open-Meteo (Weather, Flood, Air Quality, Geocoding), Nominatim reverse-geocoding
- **Hosting:** Vercel (frontend) + Render (backend)

---

## Quickstart (Local Development)

### Prerequisites
- **Python 3.12** (recommended — matches Render deployment; required for prebuilt `scipy` wheels)
- **Node.js 20+** & npm

### 1. Backend Setup (FastAPI)

```bash
pip install -r requirements.txt
cp .env.example .env
```

Recommended `.env` keys:
- `GROQ_API_KEY` — live LLM reasoning & triage
- `ELEVENLABS_API_KEY` — natural English/Spanish voice (`Sarah`)
- `GNANI_API_KEY` — natural Hindi/Marathi/Tamil/Bengali voice (`Shivani`)
- `FIREBASE_SERVICE_ACCOUNT` — optional service-account JSON for server-side auto-escalation (`backend/escalation.py`)

Run the backend:

```bash
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Frontend Setup (Next.js)

```bash
npm install
npm run dev
```

Configure `.env.local` with your `NEXT_PUBLIC_FIREBASE_*` keys and open `http://localhost:3000`.

### 3. Run Unit Tests

```bash
python -m unittest backend.test_triage backend.test_escalation -v
```

*(Covers structured triage fallback classification and server-side unanswered/stalled escalation logic — 7/7 tests passing.)*

---

## How to Demo in 90 Seconds

1. Open [lifeline-x-nine.vercel.app](https://lifeline-x-nine.vercel.app/) on a laptop as **Authority** and on a phone (or second browser tab) as **Citizen** in the same city.
2. In the **Authority Command Center**, search a neighborhood or click the map, select a hazard (**Flood**, **Heatwave**, **Storm**, or **Custom**), set radius (e.g., `3 km`), and click **Initiate AI Voice Calls**. *(Epicenter auto-locks immediately.)*
3. On the **Citizen Dashboard**, watch the loud ringtone and phone-style incoming call modal appear — tap **Answer**, listen to Sarah/Shivani greet you **by name** with the **hazard area & exact distance**, and speak or type your situation.
4. Watch the **Rescue Triage Queue** on the Authority screen rank `<1 km` urgent callers at the top with a clean AI summary inside the card — click **Dispatch / Locate** for exact GPS, Google Maps link, `tel:`, and Copy Brief.
5. Tap **Check In as Safe** on the Citizen banner to watch the card clear immediately and the pin turn green (`SAFE (VERIFIED)`), or test the **Emergency SOS** siren button and the **Redial `Call`** button on a `NO ANSWER` card.

---

## API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service status, active LLM provider, TTS readiness (`elevenlabs`/`gnani`), and escalation flag. |
| `GET` | `/api/hazards/live` | Live Open-Meteo Weather, Flood, and Air Quality risk scores (`0–100`) for `lat, lon`. |
| `GET` | `/api/geocode` | Area / city geocoding search. |
| `GET` | `/api/reverse-geocode` | Resolves hazard epicenter coordinates to a human-readable neighborhood/area name. |
| `GET` | `/api/ai/opening` | Generates personalized, location- & distance-aware opening greeting across 6 languages. |
| `POST` | `/api/ai/voice-turn` | Fused low-latency turn: transcript → Groq LLM reply + triage JSON + neural TTS audio. |
| `POST` | `/api/ai/turn` | Text-only multi-turn AI reasoning + structured triage response. |
| `POST` | `/api/tts` | Synthesizes natural neural speech via ElevenLabs (`Sarah`) or Gnani (`Shivani`). |
| `POST` | `/api/audio/denoise` | Butterworth bandpass + noise gate DSP with before/after **SNR (dB)** metrics. |
| `GET` | `/api/state` | Legacy/local campaign state & prioritized queue snapshot. |
| `POST` | `/api/campaign/launch` | Launches a zone-wide check-in campaign (REST mode). |
| `POST` | `/api/campaign/reset` | Ends active campaign back to standby. |
| `POST` | `/api/call/turn` | Legacy REST call turn endpoint. |
| `POST` | `/api/call/outcome` | Marks a call `safe`, `help`, or `no_answer`. |
| `WS` | `/ws` | Real-time WebSocket event stream for local backend mode. |

---

## Prior Baseline & ForgeHacks December 2026 Work

This repository was created fresh for **ForgeHacks December 2026** (built December 23–27, 2026). The general concept of a 30-second auto-escalating emergency call was inspired by our earlier river-safety prototype ([CoastGuard-AI](https://github.com/Parth-kulkarni300/CoastGuard-AI)), and the Butterworth DSP filter design (`scipy.signal.butter` + noise gate) adapts the same mathematical approach — now upgraded with real **before/after SNR (dB) measurement**. Everything else — the multi-hazard **LifelineX** platform, Open-Meteo Weather/Flood/Air-Quality risk engine, Groq LLM multi-turn triage agent, hybrid ElevenLabs/Gnani neural voice pipeline, server-side Firestore escalation sweeper, Citizen SOS & Check In as Safe flows, Command Center with Dispatch Brief & `<1 km` priority ranking, mobile-responsive UI, and live Vercel + Render deployment — was engineered fresh for ForgeHacks December 2026.

---

## License

MIT License — see [LICENSE](./LICENSE).
