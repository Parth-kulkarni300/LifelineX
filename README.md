# LifelineX — Proactive Multi-Hazard AI Emergency Check-In Agent

> **"911 waits for you to call. We call you first."**  
> Built from scratch for **ForgeHacks December 2026** — *AI for Social Good* Track

[![Live Demo](https://img.shields.io/badge/Live%20Demo-lifeline--x--nine.vercel.app-dc2626?style=for-the-badge)](https://lifeline-x-nine.vercel.app/)
[![Backend API](https://img.shields.io/badge/API%20Health-Render%20Live-059669?style=for-the-badge)](https://lifelinex-fnan.onrender.com/api/health)
[![GitHub](https://img.shields.io/badge/GitHub-Parth--kulkarni300%2FLifelineX-0f172a?style=for-the-badge&logo=github)](https://github.com/Parth-kulkarni300/LifelineX)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate?style=for-the-badge)](./LICENSE)

---

## Links

| Resource | URL |
| :--- | :--- |
| **Live Web App (Vercel)** | [https://lifeline-x-nine.vercel.app/](https://lifeline-x-nine.vercel.app/) |
| **Backend API Health (Render)** | [https://lifelinex-fnan.onrender.com/api/health](https://lifelinex-fnan.onrender.com/api/health) *(free tier — ~50s cold start if idle)* |
| **GitHub Repository** | [https://github.com/Parth-kulkarni300/LifelineX](https://github.com/Parth-kulkarni300/LifelineX) |

---

## The Problem

During flash floods, heatwaves, severe storms, gas leaks, and wildfire smoke events, emergency response fails in **two critical ways**:

1. **911 / 112 / 100 are reactive** — they wait for victims to dial. If someone is trapped, unconscious, elderly, dizzy from heatstroke, or panicked, they may never place a call. During mass disasters, hotlines jam within minutes.
2. **SMS / WEA alerts are one-way** — authorities send a broadcast and have **zero visibility** into who heard it, who is trapped, who needs mobility/medical help, or who failed to respond.

---

## The Solution: LifelineX

**LifelineX** is a **proactive, multilingual, real-time AI voice check-in platform** that closes the emergency feedback loop.

When an authority marks a hazard zone on **OpenStreetMap**, LifelineX automatically rings every registered citizen inside that radius in their preferred language using **expressive neural voices** (**ElevenLabs `Sarah`** for English/Spanish; **Gnani `Shivani`** for Hindi/Marathi/Tamil/Bengali). The AI greets each citizen **by name**, states the **exact hazard neighborhood and their distance in km**, listens to their spoken reply, runs live **Groq LLM triage**, delivers **hazard-specific safety instructions**, and ranks urgent or unanswered callers at the top of the **Authority Rescue Triage Queue**.

### Authority-Only Trigger + Advisory Open-Meteo Telemetry

- **Open-Meteo Is Advisory-Only:** Live rainfall, river discharge, temperature/heat index, wind gusts, and air quality (AQI / PM2.5) power early-warning context (`>= 70` risk threshold) without ever launching automated false-alarm calls.
- **Explicit Human Control:** Operators search any street/neighborhood, set the target radius (`1 / 3 / 5 km` or slider `0.5–25 km`), and click **Initiate AI Voice Calls**.
- **Auto-Locked Epicenter:** Launching a campaign automatically locks the hazard circle so accidental clicks cannot move an active zone, and unlocks when the campaign ends.

---

## System Architecture

![LifelineX System Architecture](./docs/lifelinex-architecture.jpg)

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

- **Natural Neural Voice Calls Across 6 Languages:**
  - **Hybrid TTS (`backend/tts_service.py`):** **ElevenLabs `Sarah`** (`eleven_flash_v2_5`) for English & Spanish + **Gnani `Shivani`** (`timbre-v3.0`) for Hindi, Marathi, Tamil, and Bengali.
  - **Fused Low-Latency Voice Turn (`/api/ai/voice-turn`):** Combines LLM triage reasoning, conversational reply, and neural TTS in one request — cutting warm turn latency from ~7–9s down to **under 2 seconds**, with `AbortController` guards so zero ghost audio plays after hang-up.
  - **Personalized & Location-Aware:** Greets callers by name, names the **exact epicenter area** (`/api/reverse-geocode`), and tells them their **exact distance in km**.
  - **Phone-Style Call UX:** Loud ringtone (`public/emergency-ring.mp3`), compact incoming call screen, microphone speech-to-text + text fallback, OS pop-up notifications (`Enable Alerts` / `Alerts`), and blinking tab titles.
- **Exception-Only Rescue Triage Queue:**
  - **Clean AI Triage Summary:** Displays a concise AI reasoning summary inside each emergency card and dispatch modal (falls back to raw note only when no triage summary exists yet, such as SOS or unanswered calls).
  - **`< 1 km` Proximity-First Priority:** Callers inside `1 km` jump straight to the top (`<1 km` badge), ordered next by AI urgency score and optional vulnerability tags (*Older adult 65+*, *Living alone*, *Wheelchair / mobility help*).
  - **Server-Side Auto-Escalation (`backend/escalation.py`):** Background Firestore sweeper monitors unanswered (`45s`) and stalled (`120s`) calls independently of the citizen's browser.
  - **One-Tap Redial:** Every `NO ANSWER` card has a green **`Call`** button to immediately re-ring that citizen without restarting the campaign.
  - **Dispatch / Locate Brief Modal:** Exact GPS coordinates (copyable), **Open in Google Maps** link, clickable `tel:` phone link, optional priority tags, AI summary, and **Copy Brief**.
- **Citizen Safety Dashboard (Mobile & Desktop Responsive):**
  - Personalized time-of-day greeting, live status banner, and interactive **Citizen Situation Map** (blue `You · Live GPS` pin; red epicenter circle + distance line during active alerts).
  - **Emergency SOS** siren button to broadcast straight into the authority queue.
  - **Check In as Safe** button to immediately clear emergency/no-answer/SOS states and turn the citizen's map pin green (`SAFE (VERIFIED)`).
  - **Local Conditions** (Open-Meteo AQI, Temperature, Rainfall/River, Wind & Sky), **Alert History**, and **Settings** (street-level GPS/search, language, phone, optional priority tags).
- **Audio DSP Noise Filtering:** `scipy` 4th-order Butterworth bandpass filter (`220–3400 Hz`) + dynamic noise gate with real **before/after SNR (dB)** reporting (`/api/audio/denoise`).

---

## Tech Stack

- **Frontend:** Next.js 16 (App Router, Turbopack), React, TypeScript, Tailwind CSS v4, Leaflet + OpenStreetMap (zero map API key), Lucide Icons
- **Backend:** FastAPI, Uvicorn, Python `3.12.7`, `scipy` (Butterworth DSP), `httpx`, `google-cloud-firestore` / `firebase-admin`
- **AI & Voice:** Groq (`qwen/qwen3.8-27b`), ElevenLabs (`eleven_flash_v2_5`, Sarah), Gnani.ai (`timbre-v3.0`, Shivani), Web Speech API (STT)
- **Data & Auth:** Firebase Authentication + Cloud Firestore, Open-Meteo (Weather, Flood, Air Quality, Geocoding), Nominatim reverse-geocoding
- **Hosting:** Vercel (frontend) + Render (backend)

---

## Judge Setup & Evaluation Guide

### Option A — Test the Live Deployment (Recommended, ~60 Seconds)

1. Wake the backend once by visiting **[https://lifelinex-fnan.onrender.com/api/health](https://lifelinex-fnan.onrender.com/api/health)** *(wait until you see `"status": "ok"`).*
2. Open **[https://lifeline-x-nine.vercel.app/](https://lifeline-x-nine.vercel.app/)** in **two browser tabs or devices** (e.g., laptop + phone):
   - **Tab 1 — Authority Portal:** Sign up / sign in as **Authority** in any city (e.g., *Nagpur* or *San Francisco*).
   - **Tab 2 — Citizen Portal:** Sign up / sign in as **Citizen** in the **same city** (use **Take My GPS** or search the exact street).
3. In the **Authority Command Center**, search a neighborhood (or click the map), choose a hazard (**Flood**, **Heatwave**, **Storm**, or **Custom**), pick a radius (e.g., `3 km`), and click **Initiate AI Voice Calls**. *(Epicenter auto-locks immediately.)*
4. On the **Citizen tab/phone**, answer the ringing AI call, listen to **Sarah** (EN/ES) or **Shivani** (HI/MR/TA/BN) greet you **by name** with the **hazard area & exact distance**, and speak or type your reply.
5. Watch the **Rescue Triage Queue** rank `< 1 km` emergency callers at the top with a clean AI summary → click **Dispatch / Locate** for exact GPS, Google Maps link, `tel:`, and Copy Brief.
6. Tap **Check In as Safe** on the Citizen screen to clear the alert immediately and turn the map pin green (`SAFE (VERIFIED)`), or test the **Emergency SOS** siren button and the **Redial `Call`** button on a `NO ANSWER` card.

> *Note on mobile browsers:* Keep the Citizen tab open in Chrome during live testing — mobile browsers pause background JavaScript tabs and block starting new `<audio>` until reopened.

---

### Option B — Run Locally from Scratch

#### Prerequisites
- **Python 3.12** *(matches Render deployment; required for prebuilt `scipy` wheels)*
- **Node.js 20+** & **npm**
- A **Firebase** project with **Email/Password Auth** (and optional Google Sign-In) + **Cloud Firestore** enabled

#### 1. Clone the Repository
```bash
git clone https://github.com/Parth-kulkarni300/LifelineX.git
cd LifelineX
```

#### 2. Configure Environment Variables

Copy `.env.example` into `.env` (for the FastAPI backend) and `.env.local` (for Next.js):

```bash
cp .env.example .env
cp .env.example .env.local
```

**Backend (`.env`):**
- `GROQ_API_KEY` — live LLM reasoning & triage *(free tier at console.groq.com)*
- `ELEVENLABS_API_KEY` — natural English/Spanish voice (`Sarah`) *(optional — falls back to browser voice)*
- `GNANI_API_KEY` — natural Hindi/Marathi/Tamil/Bengali voice (`Shivani`) *(optional — falls back to browser voice)*
- `FIREBASE_SERVICE_ACCOUNT` — optional service-account JSON string for server-side auto-escalation (`backend/escalation.py`)

**Frontend (`.env.local`):**
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `BACKEND_URL=http://127.0.0.1:8000` *(proxies `/api/*` requests to local FastAPI)*

*(Deploy Firestore security rules from [`firestore.rules`](./firestore.rules) in your Firebase Console → Firestore Database → Rules.)*

#### 3. Start the Backend (FastAPI)
```bash
python -m pip install -r requirements.txt
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000 --reload
```
Verify at [http://127.0.0.1:8000/api/health](http://127.0.0.1:8000/api/health).

#### 4. Start the Frontend (Next.js)
In a second terminal:
```bash
npm install
npm run dev
```
Open **[http://localhost:3000](http://localhost:3000)**.

#### 5. Run Unit Tests
```bash
python -m unittest backend.test_triage backend.test_escalation -v
```
Verifies structured triage fallback classification and server-side unanswered/stalled escalation logic (`7/7` tests passing).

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
| `GET` | `/api/state` | Local campaign state & prioritized queue snapshot. |
| `POST` | `/api/campaign/launch` | Launches a zone-wide check-in campaign (REST mode). |
| `POST` | `/api/campaign/reset` | Ends active campaign back to standby. |
| `POST` | `/api/call/turn` | Legacy REST call turn endpoint. |
| `POST` | `/api/call/outcome` | Marks a call `safe`, `help`, or `no_answer`. |
| `WS` | `/ws` | Real-time WebSocket event stream for local backend mode. |

---

## Built for ForgeHacks December 2026

**LifelineX** was created completely from scratch in a new repository for **ForgeHacks December 2026** (*AI for Social Good* track).

---

## License

MIT License — see [LICENSE](./LICENSE).
