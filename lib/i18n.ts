import { HazardMode, SupportedLang } from './types'

export const LANGUAGES: { code: SupportedLang; label: string; native: string; locale: string }[] = [
  { code: 'en', label: 'English', native: 'English', locale: 'en-US' },
  { code: 'es', label: 'Spanish', native: 'Español', locale: 'es-ES' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी', locale: 'hi-IN' },
  { code: 'mr', label: 'Marathi', native: 'मराठी', locale: 'mr-IN' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்', locale: 'ta-IN' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা', locale: 'bn-IN' },
]

export const HAZARD_META: Record<
  HazardMode,
  { label: string; short: string; color: string; bg: string; border: string; description: string; samplePrompt: string }
> = {
  flood: {
    label: 'Flash Flood & Water Surge',
    short: 'Flood',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.12)',
    border: 'rgba(56, 189, 248, 0.35)',
    description: 'Live river discharge & rainfall trigger proactive checks for rising water, entrapment, and evacuation needs.',
    samplePrompt: 'Water is entering our ground floor, 3 of us are trapped and my mom uses a wheelchair!',
  },
  heatwave: {
    label: 'Extreme Heatwave',
    short: 'Heatwave',
    color: '#fb923c',
    bg: 'rgba(251, 146, 60, 0.12)',
    border: 'rgba(251, 146, 60, 0.35)',
    description: 'Checks cooling/AC access, hydration, and heatstroke symptoms during dangerous temperature spikes.',
    samplePrompt: 'My AC stopped working, I feel dizzy, and I do not have enough drinking water.',
  },
  storm: {
    label: 'Severe Storm & Wildfire Smoke',
    short: 'Storm / Smoke',
    color: '#facc15',
    bg: 'rgba(250, 204, 21, 0.12)',
    border: 'rgba(250, 204, 21, 0.35)',
    description: 'Monitors wind gusts and AQI/PM2.5 smoke to verify indoor safety, power outages, and breathing issues.',
    samplePrompt: 'Power is out and smoke is coming inside — my dad uses an oxygen machine and is coughing.',
  },
  elderly: {
    label: 'Elderly Live-Alone Check-In',
    short: 'Elderly Check',
    color: '#c084fc',
    bg: 'rgba(192, 132, 252, 0.12)',
    border: 'rgba(192, 132, 252, 0.35)',
    description: 'Scheduled daily voice wellness checks for seniors covering falls, confusion, hydration, and medication.',
    samplePrompt: 'I slipped in the kitchen this morning and missed my blood pressure medication.',
  },
}

export function getSpeechLocale(lang: SupportedLang): string {
  return LANGUAGES.find((l) => l.code === lang)?.locale || 'en-US'
}
