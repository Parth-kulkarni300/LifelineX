export type HazardMode = 'flood' | 'heatwave' | 'storm' | 'elderly'
export type SupportedLang = 'en' | 'es' | 'hi' | 'mr' | 'ta' | 'bn'
export type CallStatus = 'calling' | 'safe' | 'help' | 'no_answer' | 'skipped_out_of_zone'
export type ViewMode = 'landing' | 'command' | 'resident'

export interface CityPreset {
  id: string
  name: string
  short_name: string
  lat: number
  lon: number
  emergency_number: string
  default_lang: SupportedLang
}

export interface HazardScore {
  score: number
  level: 'LOW' | 'ELEVATED' | 'WARNING' | 'CRITICAL' | 'SCHEDULED'
}

export interface LiveHazards {
  source: string
  errors: string[]
  lat: number
  lon: number
  fetched_at: string
  overall_score: number
  overall_level: 'LOW' | 'ELEVATED' | 'WARNING' | 'CRITICAL'
  dominant_hazard: HazardMode
  auto_trigger_recommended: boolean
  auto_trigger_threshold: number
  weather: {
    condition: string
    weather_code: number
    temperature_c: number
    apparent_temperature_c: number
    humidity_pct: number
    precipitation_mm: number
    next_24h_rain_mm: number
    wind_kmh: number
    wind_gusts_kmh: number
  }
  flood: {
    river_discharge_m3s: number
    peak_3day_discharge_m3s: number
    surge_ratio: number
  }
  air_quality: {
    us_aqi: number
    pm2_5: number
    pm10: number
    carbon_monoxide: number
  }
  scores: Record<HazardMode, HazardScore>
}

export interface TriageResult {
  severity: 'CRITICAL' | 'WARNING' | 'SAFE'
  people_at_risk: number
  injuries: string | null
  mobility_issue: boolean
  location_hint: string | null
  needs_tags: string[]
  recommended_action: string
  confidence: number
  reasoning: string
}

export interface CallMessage {
  role: 'ai' | 'user'
  text: string
  timestamp: string
}

export interface DspMetrics {
  processed: boolean
  snr_before_db: number
  snr_after_db: number
  snr_gain_db: number
  noise_reduction_pct: number
  filter: string
}

export interface CallRecord {
  resident_id: string
  name: string
  phone?: string
  language: SupportedLang
  tags: string[]
  address_note?: string
  is_simulated: boolean
  lat: number
  lon: number
  distance_km: number
  bearing: string
  status: CallStatus
  hazard: HazardMode
  opening_prompt: string
  history: CallMessage[]
  english_translation: string | null
  triage: TriageResult | null
  ai_provider: string | null
  ai_model: string | null
  dsp_metrics: DspMetrics | null
  priority_score: number
  updated_at: string
}

export interface ResidentRecord {
  id: string
  name: string
  phone?: string
  language: SupportedLang
  tags: string[]
  address_note?: string
  lat: number
  lon: number
  is_simulated?: boolean
}

export interface CampaignState {
  id: string
  hazard: HazardMode
  trigger_source: 'authority' | 'auto_sensor' | 'caregiver_schedule'
  triggered_by: string
  zone_name: string
  radius_km: number
  hazard_score: number
  started_at: string
}

export interface AppStateSnapshot {
  zone: {
    name: string
    lat: number
    lon: number
    radius_km: number
    emergency_number: string
  }
  presets: CityPreset[]
  ai_provider: string
  ai_model: string
  last_hazards: LiveHazards | null
  campaign: CampaignState | null
  counts: {
    total: number
    calling: number
    safe: number
    help: number
    no_answer: number
    skipped_out_of_zone: number
  }
  residents: ResidentRecord[]
  calls: CallRecord[]
}
