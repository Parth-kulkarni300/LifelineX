export type HazardMode = 'flood' | 'heatwave' | 'storm' | 'custom' | 'elderly'
export type SupportedLang = 'en' | 'es' | 'hi' | 'mr' | 'ta' | 'bn'
export type CallStatus = 'calling' | 'safe' | 'help' | 'no_answer' | 'skipped_out_of_zone'
export type UserRole = 'citizen' | 'authority'

export interface UserProfile {
  uid: string
  role: UserRole
  name: string
  email: string
  phone?: string
  city: string
  cityDisplay: string
  lat: number
  lon: number
  radiusKm: number
  emergencyNumber: string
  language: SupportedLang
  tags: string[]
  emergencyContact?: string
  dailyCheckInTime?: string
  agencyName?: string
  isDemo?: boolean
  sosActive?: boolean
  sosNote?: string
  sosAt?: string
  createdAt: string
  updatedAt: string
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
  severity: 'CRITICAL' | 'WARNING' | 'SAFE' | 'PENDING'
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

export interface CampaignDoc {
  id: string
  hazard: HazardMode
  customReason?: string
  triggerSource: 'authority' | 'auto_sensor' | 'caregiver_schedule'
  triggeredBy: string
  authorityUid: string
  city: string
  cityDisplay: string
  lat: number
  lon: number
  radiusKm: number
  hazardScore: number
  hazardArea?: string
  status: 'active' | 'ended'
  createdAt: string
}

export interface CallDoc {
  id: string
  campaignId: string
  citizenUid: string
  name: string
  phone?: string
  language: SupportedLang
  tags: string[]
  addressNote?: string
  hazardArea?: string
  city: string
  lat: number
  lon: number
  distanceKm: number
  bearing: string
  isDemo: boolean
  hazard: HazardMode
  customReason?: string
  status: CallStatus
  openingPrompt: string
  history: CallMessage[]
  englishTranslation: string | null
  priorityQuote?: string
  triage: TriageResult | null
  aiProvider: string | null
  aiModel: string | null
  dspMetrics: DspMetrics | null
  priorityScore: number
  answeredAt?: string
  redialedAt?: string
  updatedAt: string
}
