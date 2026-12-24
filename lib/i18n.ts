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
    color: '#0284c7',
    bg: 'rgba(14, 165, 233, 0.1)',
    border: 'rgba(14, 165, 233, 0.3)',
    description: 'Live river discharge & rainfall alert authorities to check for rising water, entrapment, and evacuation needs.',
    samplePrompt: 'Water is entering our ground floor, 3 of us are trapped and my mom uses a wheelchair!',
  },
  heatwave: {
    label: 'Extreme Heatwave',
    short: 'Heatwave',
    color: '#ea580c',
    bg: 'rgba(249, 115, 22, 0.1)',
    border: 'rgba(249, 115, 22, 0.3)',
    description: 'Checks cooling/AC access, hydration, and heatstroke symptoms during dangerous temperature spikes.',
    samplePrompt: 'My AC stopped working, I feel dizzy, and I do not have enough drinking water.',
  },
  storm: {
    label: 'Severe Storm & Wildfire Smoke',
    short: 'Storm / Smoke',
    color: '#ca8a04',
    bg: 'rgba(234, 179, 8, 0.12)',
    border: 'rgba(234, 179, 8, 0.35)',
    description: 'Monitors wind gusts and AQI/PM2.5 smoke so authorities can verify indoor safety, power outages, and breathing issues.',
    samplePrompt: 'Power is out and smoke is coming inside — my dad uses an oxygen machine and is coughing.',
  },
  custom: {
    label: 'Custom Emergency Alert',
    short: 'Custom',
    color: '#e11d48',
    bg: 'rgba(225, 29, 72, 0.1)',
    border: 'rgba(225, 29, 72, 0.3)',
    description: 'Authority-defined emergency reason (e.g., building fire, gas leak, road collapse, evacuation order).',
    samplePrompt: 'There is heavy smoke in our street and we need help evacuating our building.',
  },
  elderly: {
    label: 'Priority Wellness Check-In',
    short: 'Wellness Check',
    color: '#7c3aed',
    bg: 'rgba(139, 92, 246, 0.1)',
    border: 'rgba(139, 92, 246, 0.3)',
    description: 'Optional voice wellness check-ins for residents needing extra assistance (falls, medication, hydration, mobility).',
    samplePrompt: 'I slipped in the kitchen this morning and missed my blood pressure medication.',
  },
}

export function getSpeechLocale(lang: SupportedLang): string {
  return LANGUAGES.find((l) => l.code === lang)?.locale || 'en-US'
}
