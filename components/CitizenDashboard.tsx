'use client'

import { useEffect, useMemo, useState } from 'react'
import { signOut } from 'firebase/auth'
import {
  Activity,
  ArrowRight,
  BellRing,
  CheckCircle2,
  CloudRain,
  Gauge,
  History,
  Home,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Save,
  Settings,
  ShieldCheck,
  Siren,
  Sun,
  Thermometer,
  Wind,
  X,
} from 'lucide-react'
import { CallDoc, CampaignDoc, LiveHazards, SupportedLang, UserProfile } from '@/lib/types'
import { HAZARD_META, LANGUAGES } from '@/lib/i18n'
import { getFirebaseAuth } from '@/lib/firebase'
import { haversineKm } from '@/lib/geo'
import {
  markCallOutcome,
  normalizeCityKey,
  subscribeActiveCampaignForCity,
  subscribeCitizenCall,
  subscribeCitizenCallHistory,
  updateUserProfile,
} from '@/lib/db'
import { CityPicker, SelectedCity } from './CityPicker'
import { CitizenSituationMap } from './CitizenSituationMap'
import { VoiceCallModal } from './VoiceCallModal'

const OPTIONAL_TAGS = [
  { id: 'elderly', label: 'Older adult (65+)' },
  { id: 'living_alone', label: 'Living alone' },
  { id: 'wheelchair', label: 'Wheelchair / mobility help' },
]

function historyStatusMeta(call: CallDoc, activeCampaignId?: string | null): { label: string; cls: string } {
  const isCurrentActive = Boolean(activeCampaignId && call.campaignId === activeCampaignId)
  if (call.status === 'safe') return { label: 'Safe', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
  if (call.status === 'help') return { label: 'Emergency', cls: 'bg-red-50 text-red-700 border-red-200' }
  if (call.status === 'no_answer') return { label: 'Unanswered', cls: 'bg-amber-50 text-amber-800 border-amber-200' }
  if (call.status === 'skipped_out_of_zone') return { label: 'Outside Zone', cls: 'bg-slate-100 text-slate-600 border-slate-200' }
  if (isCurrentActive) return { label: 'In Progress', cls: 'bg-blue-50 text-blue-700 border-blue-200' }
  return { label: 'Ended / Missed', cls: 'bg-slate-100 text-slate-600 border-slate-200' }
}

export function CitizenDashboard({
  profile,
  onProfileUpdated,
}: {
  profile: UserProfile
  onProfileUpdated: (next: UserProfile) => void
}) {
  const [nav, setNav] = useState<'home' | 'history' | 'settings'>('home')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [hazards, setHazards] = useState<LiveHazards | null>(null)
  const [activeCampaign, setActiveCampaign] = useState<CampaignDoc | null>(null)
  const [activeCall, setActiveCall] = useState<CallDoc | null>(null)
  const [history, setHistory] = useState<CallDoc[]>([])
  const [dismissedCallKey, setDismissedCallKey] = useState<string | null>(null)
  const [heldCallKey, setHeldCallKey] = useState<string | null>(null)
  const [safeToast, setSafeToast] = useState(false)
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>('unsupported')

  // Emergency SOS confirmation modal
  const [showSosModal, setShowSosModal] = useState(false)
  const [sosNote, setSosNote] = useState('')
  const [sendingSos, setSendingSos] = useState(false)
  const [sosActive, setSosActive] = useState(Boolean(profile.sosActive))

  // Settings form state
  const [name, setName] = useState(profile.name)
  const [phone, setPhone] = useState(profile.phone || '')
  const [language, setLanguage] = useState<SupportedLang>(profile.language || 'en')
  const [tags, setTags] = useState<string[]>(profile.tags || [])
  const [emergencyContact, setEmergencyContact] = useState(profile.emergencyContact || '')
  const [selectedCity, setSelectedCity] = useState<SelectedCity>({
    cityDisplay: profile.cityDisplay,
    shortName: profile.cityDisplay.split(',')[0],
    cityName: profile.city,
    lat: profile.lat,
    lon: profile.lon,
    emergencyNumber: profile.emergencyNumber,
  })
  const [saving, setSaving] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)

  const cityShort = (profile.city || profile.cityDisplay.split(',')[0]).replace(/-/g, ' ')
  const cityTitle = cityShort.replace(/\b\w/g, (ch) => ch.toUpperCase())
  const hourNow = new Date().getHours()
  const greeting = hourNow < 12 ? 'Good morning' : hourNow < 17 ? 'Good afternoon' : 'Good evening'
  const citizenName = (profile.name || 'Citizen').trim()

  useEffect(() => {
    setSosActive(Boolean(profile.sosActive))
  }, [profile.sosActive])

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotifPerm(Notification.permission)
    }
  }, [])

  const enableCallNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return
    try {
      const res = await Notification.requestPermission()
      setNotifPerm(res)
    } catch {
      // noop
    }
  }

  useEffect(() => {
    fetch(`/api/hazards/live?lat=${profile.lat}&lon=${profile.lon}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setHazards(d))
      .catch(() => {})
  }, [profile.lat, profile.lon])

  useEffect(() => {
    return subscribeActiveCampaignForCity(profile.city, setActiveCampaign, {
      lat: profile.lat,
      lon: profile.lon,
    })
  }, [profile.city, profile.lat, profile.lon])

  useEffect(() => {
    if (!activeCampaign) {
      setActiveCall(null)
      return
    }
    return subscribeCitizenCall(activeCampaign.id, profile.uid, setActiveCall)
  }, [activeCampaign, profile.uid])

  useEffect(() => {
    return subscribeCitizenCallHistory(profile.uid, profile.city, setHistory)
  }, [profile.uid, profile.city])

  const callKey = useMemo(
    () => (activeCall ? `${activeCall.campaignId}_${activeCall.citizenUid}_${activeCall.redialedAt || ''}` : null),
    [activeCall]
  )
  // An answered (or timed-out) call stays on screen after its status changes, until the citizen closes it
  const showRealCallModal = Boolean(
    activeCall && (activeCall.status === 'calling' || callKey === heldCallKey) && callKey !== dismissedCallKey
  )
  const visibleHistory = useMemo(() => {
    const byCampaign = new Map<string, CallDoc>()
    for (const h of history) {
      if (h.status !== 'skipped_out_of_zone') byCampaign.set(h.campaignId, h)
    }
    if (activeCall && activeCall.status !== 'skipped_out_of_zone') {
      byCampaign.set(activeCall.campaignId, activeCall)
    }
    return Array.from(byCampaign.values()).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
  }, [history, activeCall])
  // Fire persistent OS-level notification + blinking tab title when an incoming call arrives
  useEffect(() => {
    if (!activeCall || activeCall.status !== 'calling' || !showRealCallModal) return
    const prevTitle = document.title
    let toggle = false
    const titleIv = setInterval(() => {
      toggle = !toggle
      document.title = toggle ? '🚨 INCOMING CALL · LifelineX' : '⚠️ ANSWER NOW · LifelineX'
    }, 900)
    document.title = '🚨 INCOMING CALL · LifelineX'

    let notif: Notification | null = null
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        const hzLabel = HAZARD_META[activeCall.hazard]?.short || 'Emergency'
        const wherePart = activeCall.hazardArea ? ` near ${activeCall.hazardArea}` : ''
        notif = new Notification('🚨 LifelineX Emergency Call', {
          body: `Active ${hzLabel} alert${wherePart} — tap to answer immediately.`,
          requireInteraction: true,
          tag: callKey || 'lifelinex-call',
        })
        notif.onclick = () => {
          window.focus()
          notif?.close()
        }
      } catch {
        // noop
      }
    }

    return () => {
      clearInterval(titleIv)
      document.title = prevTitle
      notif?.close()
    }
  }, [activeCall, showRealCallModal, callKey])

  const distToHazard = activeCampaign
    ? haversineKm(profile.lat, profile.lon, activeCampaign.lat, activeCampaign.lon)
    : null

  const toggleTag = (id: string) => {
    setTags((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]))
  }

  const handleConfirmSos = async () => {
    setSendingSos(true)
    try {
      const now = new Date().toISOString()
      const note = sosNote.trim() || 'Emergency SOS triggered by citizen.'
      await updateUserProfile(profile.uid, { sosActive: true, sosNote: note, sosAt: now })
      setSosActive(true)
      onProfileUpdated({ ...profile, sosActive: true, sosNote: note, sosAt: now, updatedAt: now })
      setShowSosModal(false)
      setSosNote('')
    } finally {
      setSendingSos(false)
    }
  }

  const handleClearSos = async () => {
    setSendingSos(true)
    try {
      const now = new Date().toISOString()
      await updateUserProfile(profile.uid, { sosActive: false, sosNote: '', sosAt: '' })
      setSosActive(false)
      onProfileUpdated({ ...profile, sosActive: false, sosNote: '', sosAt: '', updatedAt: now })
    } finally {
      setSendingSos(false)
    }
  }

  const handleQuickSafe = async () => {
    if (sosActive) {
      await handleClearSos()
    }
    if (activeCampaign && activeCall && activeCall.status !== 'safe') {
      await markCallOutcome(
        activeCampaign.id,
        activeCall,
        'safe',
        'Citizen confirmed they are safe now.',
        activeCampaign.hazardScore
      )
    }
    setSafeToast(true)
    setTimeout(() => setSafeToast(false), 2600)
  }

  const handleSave = async () => {
    setSaving(true)
    setSavedNotice(false)
    try {
      const nextCityKey = normalizeCityKey(selectedCity.cityName || selectedCity.cityDisplay)
      const patch: Partial<UserProfile> = {
        name: name.trim() || profile.name,
        phone: phone.trim(),
        language,
        tags,
        emergencyContact: emergencyContact.trim(),
        city: nextCityKey || profile.city,
        cityDisplay: selectedCity.cityDisplay,
        lat: selectedCity.lat,
        lon: selectedCity.lon,
        emergencyNumber: selectedCity.emergencyNumber,
      }
      await updateUserProfile(profile.uid, patch)
      onProfileUpdated({ ...profile, ...patch, updatedAt: new Date().toISOString() })
      setSavedNotice(true)
      setTimeout(() => setSavedNotice(false), 2500)
    } finally {
      setSaving(false)
    }
  }

  const aqi = hazards?.air_quality.us_aqi ?? 0
  const aqiTextCls = aqi <= 50 ? 'text-emerald-600' : aqi <= 100 ? 'text-amber-600' : 'text-[#d97706]'
  const aqiBarCls = aqi <= 50 ? 'from-emerald-400 to-emerald-500' : aqi <= 100 ? 'from-amber-400 to-amber-500' : 'from-amber-400 to-orange-500'
  const aqiPct = Math.min(100, Math.max(12, Math.round((aqi / 250) * 100)))
  const aqiLabel = aqi <= 50 ? 'Good' : aqi <= 100 ? 'Moderate' : aqi <= 150 ? 'Sensitive' : 'Poor'

  const tempVal = hazards?.weather.temperature_c ?? 0
  const tempPct = Math.min(100, Math.max(14, Math.round((tempVal / 46) * 100)))
  const rainVal = hazards?.weather.precipitation_mm ?? 0
  const rainPct = Math.min(100, Math.max(10, Math.round((rainVal / 15) * 100)))
  const windVal = hazards?.weather.wind_gusts_kmh ?? 0
  const windPct = Math.min(100, Math.max(14, Math.round((windVal / 65) * 100)))

  const dynamicTip = !hazards
    ? `Syncing live weather telemetry for ${cityTitle}…`
    : hazards.weather.precipitation_mm >= 2
    ? `Active rainfall detected nearby. Avoid low-lying roads and keep your phone charged.`
    : hazards.weather.apparent_temperature_c >= 38
    ? `High heat conditions right now. Drink plenty of water and limit midday sun exposure.`
    : hazards.air_quality.us_aqi >= 150
    ? `Air quality is currently poor (${hazards.air_quality.us_aqi} AQI). Consider wearing a mask outdoors and keeping windows closed.`
    : hazards.air_quality.us_aqi >= 100
    ? `Air is moderately dusty (${hazards.air_quality.us_aqi} AQI). Sensitive residents should take extra care outdoors.`
    : `Conditions look steady around ${cityTitle}. If an emergency occurs, LifelineX will ring you automatically.`

  const navItems = [
    { id: 'home' as const, label: 'Home', icon: <Home className="h-4 w-4" /> },
    { id: 'history' as const, label: 'Alert History', icon: <History className="h-4 w-4" /> },
    { id: 'settings' as const, label: 'Settings', icon: <Settings className="h-4 w-4" /> },
  ]

  const renderSidebar = () => (
    <div className="flex h-full flex-col bg-white">
      {/* Brand matching solid red LifelineX pulse logo */}
      <div className="px-5 pb-4 pt-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#dc2626] text-white shadow-sm shadow-red-600/25">
              <Activity className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <div className="text-[17px] font-extrabold tracking-tight text-slate-950">
                Lifeline<span className="text-[#dc2626]">X</span>
              </div>
              <div className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-slate-500">
                Citizen Safety · {cityTitle}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              sosActive || activeCampaign
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-emerald-200/80 bg-emerald-50 text-emerald-700'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${sosActive || activeCampaign ? 'animate-ping bg-red-600' : 'bg-emerald-500'}`} />
            {sosActive ? 'SOS Alert Active' : activeCampaign ? 'Alert Active' : 'Monitoring Active'}
          </span>
        </div>
      </div>

      {/* Nav items with crisp emerald left accent bar on active */}
      <nav className="mt-1 flex-1 space-y-1 px-3">
        {navItems.map((it) => {
          const active = nav === it.id
          return (
            <button
              key={it.id}
              type="button"
              onClick={() => {
                setNav(it.id)
                setMobileOpen(false)
              }}
              className={`relative flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-left text-[13.5px] transition ${
                active
                  ? 'border border-slate-200/80 bg-slate-100/80 font-bold text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
                  : 'border border-transparent font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {active && <span className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-r bg-emerald-600" />}
              <span className={active ? 'text-slate-900' : 'text-slate-400'}>{it.icon}</span>
              <span>{it.label}</span>
            </button>
          )
        })}
      </nav>

      {/* Bottom Emergency SOS Siren Button */}
      <div className="border-t border-slate-100 p-4">
        <button
          type="button"
          onClick={() => (sosActive ? handleClearSos() : setShowSosModal(true))}
          className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl py-3 text-xs font-extrabold uppercase tracking-wider text-white shadow-md transition ${
            sosActive
              ? 'bg-slate-900 hover:bg-slate-800'
              : 'bg-gradient-to-r from-[#dc2626] to-[#e11d48] shadow-rose-500/25 hover:from-[#b91c1c] hover:to-[#be123c]'
          }`}
        >
          <Siren className={`h-4 w-4 ${sosActive ? '' : 'animate-pulse'}`} />
          {sosActive ? 'Cancel SOS' : 'Emergency SOS'}
        </button>
        <p className="mt-2.5 text-center text-[10.5px] leading-snug text-slate-400">
          Emergency Helpline: {profile.emergencyNumber || '112'} · Instant<br />Location Broadcast
        </p>
      </div>
    </div>
  )

  return (
    <div className="flex h-[100dvh] w-screen overflow-hidden bg-[#f7f9fc]">
      {/* Left Sidebar */}
      <aside className="hidden h-full w-[228px] shrink-0 border-r border-slate-200/80 bg-white lg:block">
        {renderSidebar()}
      </aside>

      {/* Mobile Drawer — high z-index so Leaflet map NEVER bleeds over it */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[900] flex h-[100dvh] lg:hidden">
          <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 h-full w-[240px] max-w-[82vw] overflow-y-auto border-r border-slate-200 bg-white shadow-2xl">
            {renderSidebar()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Clean Slim Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3.5 sm:gap-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg border border-slate-200 text-slate-600 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0 truncate leading-tight">
              <div className="truncate text-[13.5px] font-bold text-slate-900 sm:text-[14px]">
                {greeting}, {citizenName}
              </div>
              <div className="truncate text-[10.5px] font-semibold text-emerald-600">
                Live GPS active · {cityTitle}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {notifPerm === 'default' && (
              <button
                type="button"
                onClick={() => void enableCallNotifications()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 transition hover:bg-amber-100 sm:gap-1.5 sm:px-3"
                title="Receive OS pop-up alerts even when using another tab or app"
              >
                <BellRing className="h-3 w-3 shrink-0" />
                <span className="hidden sm:inline">Enable Alerts</span>
                <span className="sm:hidden">Alerts</span>
              </button>
            )}
            <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-600 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> GPS Active
            </span>
            <button
              type="button"
              onClick={() => signOut(getFirebaseAuth())}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-red-600 sm:px-3"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="custom-scroll flex-1 p-3.5 sm:p-5">
          {nav === 'home' && (
            <div className="flex w-full flex-col gap-3.5 lg:h-full lg:gap-4">
              {/* Top Green / Red Status Banner with thick colored top accent bar! */}
              {sosActive ? (
                <section className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 border-t-[3.5px] border-t-red-600 bg-gradient-to-r from-red-50 via-white to-white px-5 py-4 shadow-[0_6px_20px_rgba(220,38,38,0.08)]">
                  <div className="flex items-center gap-3.5">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-red-100 text-red-600">
                      <Siren className="h-5 w-5 animate-pulse" />
                    </span>
                    <div>
                      <h2 className="text-[15px] font-bold text-slate-900">
                        Emergency SOS Broadcasted to {cityTitle} Dispatch
                      </h2>
                      <p className="text-xs text-slate-600">
                        {profile.sosNote || 'Your live GPS coordinates are highlighted in red on the authority rescue queue.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearSos}
                    disabled={sendingSos}
                    className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    I&apos;m Safe (Cancel SOS)
                  </button>
                </section>
              ) : activeCampaign ? (
                <section className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 border-t-[3.5px] border-t-red-600 bg-gradient-to-r from-red-50 via-white to-white px-5 py-4 shadow-[0_6px_20px_rgba(220,38,38,0.08)]">
                  <div className="flex items-center gap-3.5">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-red-100 text-red-600">
                      <BellRing className="h-5 w-5 animate-pulse" />
                    </span>
                    <div>
                      <h2 className="text-[15px] font-bold text-slate-900">
                        Active {HAZARD_META[activeCampaign.hazard]?.short || 'Emergency'} Alert
                        {distToHazard !== null ? ` — ${distToHazard.toFixed(1)} km from you` : ''}
                      </h2>
                      <p className="text-xs text-slate-600">
                        {activeCampaign.customReason || `Issued by ${activeCampaign.triggeredBy}.`}
                      </p>
                    </div>
                  </div>
                  {activeCall && activeCall.status === 'calling' ? (
                    <button
                      type="button"
                      onClick={() => setDismissedCallKey(null)}
                      className="cursor-pointer rounded-lg bg-[#dc2626] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#b91c1c]"
                    >
                      Answer AI Call
                    </button>
                  ) : activeCall?.status === 'safe' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Safe (Verified)
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleQuickSafe}
                      className="cursor-pointer rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="mr-1.5 inline h-3.5 w-3.5" />
                      {safeToast ? 'Marked Safe' : 'Check In as Safe'}
                    </button>
                  )}
                </section>
              ) : (
                <section className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/80 border-t-[3.5px] border-t-emerald-500 bg-gradient-to-r from-[#effcf5] via-white to-white px-5 py-4 shadow-[0_6px_20px_rgba(16,185,129,0.08)]">
                  <div className="flex items-center gap-3.5">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-100/90 text-emerald-700">
                      <ShieldCheck className="h-5 w-5" />
                    </span>
                    <div>
                      <h2 className="text-[15px] font-bold text-slate-900">
                        Current Area Status: Safe — No Active Emergencies in Your Zone
                      </h2>
                      <p className="text-xs text-slate-600">
                        {cityTitle} &amp; surrounding sectors clear · Live GPS synced · Last checked just now
                      </p>
                    </div>
                  </div>
                </section>
              )}

              {/* 2-Column Split: FULL-WIDTH MAP + COMPACT RIGHT LOCAL CONDITIONS CARD */}
              <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-1 lg:flex-row">
                <div className="h-[340px] w-full shrink-0 sm:h-[420px] lg:h-auto lg:min-h-[430px] lg:min-w-0 lg:flex-1">
                  <CitizenSituationMap
                    userLat={profile.lat}
                    userLon={profile.lon}
                    userAreaLabel={profile.cityDisplay}
                    campaign={activeCampaign}
                    sosActive={sosActive}
                  />
                </div>

                {/* Right: LOCAL CONDITIONS card matching exact typography, colors, mini bars & warm guidance box */}
                <aside className="flex w-full shrink-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] lg:w-[320px]">
                  <div>
                    {/* Header */}
                    <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3.5">
                      <div className="flex items-center gap-2.5">
                        <Sun className="h-5 w-5 text-slate-700" />
                        <div className="leading-tight">
                          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-slate-900">
                            Local Conditions
                          </h3>
                          <p className="text-[11px] text-slate-500">Live Open-Meteo</p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                        <MapPin className="h-3 w-3 text-slate-400" /> {cityTitle}
                      </span>
                    </div>

                    {/* 4 Compact Colored Rows with Mini Bars Right Under Values */}
                    <div className="divide-y divide-slate-100">
                      {/* Air Quality */}
                      <div className="flex items-center justify-between gap-3 py-3 first:pt-0">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
                            <Gauge className="h-4.5 w-4.5" />
                          </span>
                          <div className="min-w-0 leading-tight">
                            <div className="text-[13px] font-bold text-slate-900">Air Quality</div>
                            <div className="truncate text-[11px] text-slate-500">
                              {hazards ? `${aqiLabel} · PM2.5 ${hazards.air_quality.pm2_5}` : 'Syncing…'}
                            </div>
                          </div>
                        </div>
                        <div className="flex w-[74px] shrink-0 flex-col items-end gap-1">
                          <span className={`text-[13.5px] font-extrabold tabular-nums ${hazards ? aqiTextCls : 'text-slate-400'}`}>
                            {hazards ? `${aqi} AQI` : '—'}
                          </span>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div className={`h-full rounded-full bg-gradient-to-r ${aqiBarCls}`} style={{ width: `${aqiPct}%` }} />
                          </div>
                        </div>
                      </div>

                      {/* Temperature */}
                      <div className="flex items-center justify-between gap-3 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-500">
                            <Thermometer className="h-4.5 w-4.5" />
                          </span>
                          <div className="min-w-0 leading-tight">
                            <div className="text-[13px] font-bold text-slate-900">Temperature</div>
                            <div className="truncate text-[11px] text-slate-500">
                              {hazards ? `Feels ${hazards.weather.apparent_temperature_c}°C · ${hazards.weather.humidity_pct}% RH` : 'Syncing…'}
                            </div>
                          </div>
                        </div>
                        <div className="flex w-[74px] shrink-0 flex-col items-end gap-1">
                          <span className="text-[13.5px] font-extrabold text-orange-600 tabular-nums">
                            {hazards ? `${hazards.weather.temperature_c}°C` : '—'}
                          </span>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-gradient-to-r from-orange-400 to-rose-500" style={{ width: `${tempPct}%` }} />
                          </div>
                        </div>
                      </div>

                      {/* Rainfall & River */}
                      <div className="flex items-center justify-between gap-3 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600">
                            <CloudRain className="h-4.5 w-4.5" />
                          </span>
                          <div className="min-w-0 leading-tight">
                            <div className="text-[13px] font-bold text-slate-900">Rainfall &amp; River</div>
                            <div className="truncate text-[11px] text-slate-500">
                              {hazards ? `24h: ${hazards.weather.next_24h_rain_mm}mm · ${hazards.flood.river_discharge_m3s} m³/s` : 'Syncing…'}
                            </div>
                          </div>
                        </div>
                        <div className="flex w-[74px] shrink-0 flex-col items-end gap-1">
                          <span className="text-[13.5px] font-extrabold text-sky-600 tabular-nums">
                            {hazards ? `${rainVal} mm` : '—'}
                          </span>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-sky-400" style={{ width: `${rainPct}%` }} />
                          </div>
                        </div>
                      </div>

                      {/* Wind & Sky */}
                      <div className="flex items-center justify-between gap-3 py-3 last:pb-0">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600">
                            <Wind className="h-4.5 w-4.5" />
                          </span>
                          <div className="min-w-0 leading-tight">
                            <div className="text-[13px] font-bold text-slate-900">Wind &amp; Sky</div>
                            <div className="truncate text-[11px] text-slate-500">
                              {hazards ? hazards.weather.condition : 'Syncing…'}
                            </div>
                          </div>
                        </div>
                        <div className="flex w-[74px] shrink-0 flex-col items-end gap-1">
                          <span className="text-[13.5px] font-extrabold text-slate-900 tabular-nums">
                            {hazards ? `${windVal} km/h` : '—'}
                          </span>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-slate-500" style={{ width: `${windPct}%` }} />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Warm Cream Local Guidance Box + Crisp Outlined Button */}
                  <div className="mt-5 space-y-3">
                    <div className="rounded-xl border border-amber-200/80 bg-[#fffbeb] p-3.5 text-[11.5px] leading-relaxed text-amber-950/90">
                      <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-amber-700">
                        Local Guidance
                      </span>
                      {dynamicTip}
                    </div>
                    <button
                      type="button"
                      onClick={() => setNav('settings')}
                      className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
                    >
                      Update Location &amp; Settings <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </aside>
              </div>
            </div>
          )}

          {/* TAB 2: ALERT HISTORY */}
          {nav === 'history' && (
            <div className="mx-auto max-w-4xl">
              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Alert History</h2>
                    <p className="text-xs text-slate-500">Verification calls received during alerts in {cityTitle}.</p>
                  </div>
                  <span className="font-mono text-xs text-slate-500">{visibleHistory.length} total</span>
                </div>
                {visibleHistory.length === 0 ? (
                  <div className="px-6 py-14 text-center text-sm text-slate-500">
                    No alert check-in calls have been sent to your account yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500">
                        <tr>
                          <th className="px-6 py-3">Date &amp; Time</th>
                          <th className="px-4 py-3">Alert</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-6 py-3">Summary</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleHistory.map((h) => {
                          const st = historyStatusMeta(h, activeCampaign?.id)
                          return (
                            <tr key={`${h.campaignId}_${h.citizenUid}`} className="hover:bg-slate-50/70">
                              <td className="whitespace-nowrap px-6 py-3.5 font-mono text-xs text-slate-500">
                                {new Date(h.updatedAt).toLocaleString()}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3.5 font-semibold text-slate-900">
                                {HAZARD_META[h.hazard]?.short || h.hazard}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3.5">
                                <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${st.cls}`}>
                                  {st.label}
                                </span>
                              </td>
                              <td className="px-6 py-3.5 text-xs text-slate-600">
                                {h.priorityQuote || h.englishTranslation
                                  ? `"${h.priorityQuote || h.englishTranslation}"`
                                  : h.triage?.reasoning || 'No response recorded'}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 3: SETTINGS */}
          {nav === 'settings' && (
            <div className="mx-auto max-w-3xl space-y-4">
              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="mb-4 border-b border-slate-100 pb-3">
                  <h2 className="text-sm font-bold text-slate-900">Exact Location &amp; GPS Pin</h2>
                  <p className="text-xs text-slate-500">
                    Use GPS, search your street, or click the map. Updates your live dot on the authority dashboard instantly.
                  </p>
                </div>
                <CityPicker
                  value={selectedCity.cityDisplay}
                  onSelect={setSelectedCity}
                  showGpsButton
                  showMapPicker
                  initialLat={selectedCity.lat}
                  initialLon={selectedCity.lon}
                />
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="mb-4 text-sm font-bold text-slate-900">Profile &amp; Call Preferences</h2>
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Full name</label>
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Phone</label>
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">AI call language</label>
                      <select
                        value={language}
                        onChange={(e) => setLanguage(e.target.value as SupportedLang)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      >
                        {LANGUAGES.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.native}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Emergency contact (optional)</label>
                      <input
                        value={emergencyContact}
                        onChange={(e) => setEmergencyContact(e.target.value)}
                        placeholder="Name & phone number"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-slate-700">Optional priority assistance</label>
                    <div className="flex flex-wrap gap-2">
                      {OPTIONAL_TAGS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => toggleTag(t.id)}
                          className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                            tags.includes(t.id)
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-600'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSave}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save changes'}
                    </button>
                    {savedNotice && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" /> Saved &amp; synced live to authority map
                      </span>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}
        </main>

        {/* Bottom Status Bar */}
        <footer className="flex h-9 shrink-0 items-center justify-center gap-3 border-t border-slate-200/80 bg-white px-4 text-[11px] text-slate-500">
          <span>GPS: <span className="font-mono">{profile.lat.toFixed(4)}, {profile.lon.toFixed(4)}</span></span>
          <span className="text-slate-300">•</span>
          <span>Status: Connected to {cityTitle} Dispatch</span>
          <span className="hidden text-slate-300 sm:inline">•</span>
          <span className="hidden sm:inline">Last Updated: Just now</span>
        </footer>
      </div>

      {/* Emergency SOS Confirmation Modal */}
      {showSosModal && (
        <div className="fixed inset-0 z-[1000] grid place-items-center bg-slate-950/55 p-4 backdrop-blur-xs">
          <div className="anim-rise w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-red-100 text-red-600">
                <Siren className="h-6 w-6" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">Send Emergency SOS Alert?</h2>
                <p className="text-xs text-slate-500">Alerts {cityTitle} Authority immediately with your live GPS.</p>
              </div>
            </div>

            <textarea
              rows={2}
              value={sosNote}
              onChange={(e) => setSosNote(e.target.value)}
              placeholder="Optional: what is happening? (e.g., Injured, trapped, medical emergency)"
              className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-500 focus:outline-none"
            />

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setShowSosModal(false)}
                className="flex-1 cursor-pointer rounded-lg border border-slate-200 bg-white py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingSos}
                onClick={handleConfirmSos}
                className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#dc2626] py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#b91c1c] disabled:opacity-50"
              >
                {sendingSos ? <Loader2 className="h-4 w-4 animate-spin" /> : <Siren className="h-4 w-4" />}
                Yes, Send SOS
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Real Incoming Emergency Call Modal */}
      {showRealCallModal && activeCall && activeCampaign && (
        <VoiceCallModal
          key={callKey}
          call={activeCall}
          onHold={() => setHeldCallKey(callKey)}
          hazardScore={activeCampaign.hazardScore}
          lang={language}
          onClose={() => setDismissedCallKey(callKey)}
        />
      )}
    </div>
  )
}
