import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { getFirebaseDb } from './firebase'
import { compassBearing, haversineKm, offsetCoords } from './geo'
import { CallDoc, CallMessage, CampaignDoc, DspMetrics, HazardMode, SupportedLang, TriageResult, UserProfile } from './types'

export function normalizeCityKey(city: string): string {
  const raw = (city || '').trim()
  if (!raw) return ''
  // If user selected a street/neighborhood like "Dharampeth, Nagpur City, Maharashtra, India",
  // extract the city token ("Nagpur") and strip administrative suffixes like "City"/"District".
  const parts = raw.split(',').map((p) => p.trim()).filter(Boolean)
  const core = (parts.length >= 4 ? parts[1] : parts[0])
    .toLowerCase()
    .replace(/\b(city|urban|district|metropolitan|municipal corporation|taluka|tehsil)\b/g, '')
    .trim()
  return core.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

export function computePriorityScore(
  status: string,
  triage: TriageResult | null,
  tags: string[],
  hazardScore = 50
): number {
  if (status === 'safe') return 0
  let base = 20
  if (triage?.severity === 'CRITICAL') base = 75
  else if (status === 'no_answer') base = 65
  else if (triage?.severity === 'WARNING') base = 50
  else if (status === 'calling') base = 35

  let vuln = 0
  if (tags.includes('elderly')) vuln += 8
  if (tags.includes('wheelchair') || tags.includes('medical_oxygen')) vuln += 10
  if (tags.includes('living_alone')) vuln += 6
  if (triage?.mobility_issue) vuln += 6

  const peopleBonus = Math.min(10, Math.max(0, (triage?.people_at_risk || 1) - 1) * 3)
  const envBonus = Math.floor(hazardScore * 0.08)
  return Math.min(100, base + vuln + peopleBonus + envBonus)
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(getFirebaseDb(), 'users', uid))
  return snap.exists() ? (snap.data() as UserProfile) : null
}

export async function saveUserProfile(profile: UserProfile): Promise<void> {
  await setDoc(doc(getFirebaseDb(), 'users', profile.uid), profile, { merge: true })
}

export async function updateUserProfile(uid: string, partial: Partial<UserProfile>): Promise<void> {
  await updateDoc(doc(getFirebaseDb(), 'users', uid), {
    ...partial,
    updatedAt: new Date().toISOString(),
  })
}

export function subscribeCityCitizens(
  cityKey: string,
  cb: (citizens: UserProfile[]) => void,
  center?: { lat: number; lon: number; maxKm?: number }
): () => void {
  const q = query(collection(getFirebaseDb(), 'users'), where('role', '==', 'citizen'))
  return onSnapshot(
    q,
    (snap) => {
      const maxKm = center?.maxKm ?? 60
      const items = snap.docs
        .map((d) => d.data() as UserProfile)
        .filter((c) => {
          if (cityKey && c.city === cityKey) return true
          if (center && typeof c.lat === 'number' && typeof c.lon === 'number') {
            return haversineKm(center.lat, center.lon, c.lat, c.lon) <= maxKm
          }
          return false
        })
      cb(items)
    },
    (err) => {
      console.error('[LifelineX] subscribeCityCitizens error:', err)
    }
  )
}

export function subscribeActiveCampaignForCity(
  cityKey: string,
  cb: (campaign: CampaignDoc | null) => void,
  location?: { lat: number; lon: number }
): () => void {
  const q = query(collection(getFirebaseDb(), 'campaigns'), where('status', '==', 'active'))
  return onSnapshot(
    q,
    (snap) => {
      const matched = snap.docs
        .map((d) => d.data() as CampaignDoc)
        .filter((c) => {
          if (cityKey && c.city === cityKey) return true
          if (location && typeof c.lat === 'number' && typeof c.lon === 'number') {
            return haversineKm(location.lat, location.lon, c.lat, c.lon) <= Math.max((c.radiusKm || 3) + 20, 45)
          }
          return false
        })
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      cb(matched[0] || null)
    },
    (err) => {
      console.error('[LifelineX] subscribeActiveCampaignForCity error:', err)
    }
  )
}

export function subscribeCampaignCalls(campaignId: string, cb: (calls: CallDoc[]) => void): () => void {
  const q = query(collection(getFirebaseDb(), 'campaigns', campaignId, 'calls'))
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as CallDoc)
        .sort((a, b) => {
          const aNear = (a.distanceKm ?? 999) < 1 ? 1 : 0
          const bNear = (b.distanceKm ?? 999) < 1 ? 1 : 0
          if (bNear !== aNear) return bNear - aNear
          return (b.priorityScore || 0) - (a.priorityScore || 0) || (b.updatedAt || '').localeCompare(a.updatedAt || '')
        })
      cb(list)
    },
    (err) => {
      console.error('[LifelineX] subscribeCampaignCalls error:', err)
    }
  )
}

export function subscribeCitizenCall(
  campaignId: string,
  citizenUid: string,
  cb: (call: CallDoc | null) => void
): () => void {
  const ref = doc(getFirebaseDb(), 'campaigns', campaignId, 'calls', citizenUid)
  return onSnapshot(
    ref,
    (snap) => {
      cb(snap.exists() ? (snap.data() as CallDoc) : null)
    },
    (err) => {
      console.error('[LifelineX] subscribeCitizenCall error:', err)
      cb(null)
    }
  )
}

export function subscribeCitizenCallHistory(citizenUid: string, _cityKey: string, cb: (calls: CallDoc[]) => void): () => void {
  // Watch ALL campaigns (avoids missing history when city name differs like "nagpur" vs "nagpur rural")
  const q = query(collection(getFirebaseDb(), 'campaigns'))
  return onSnapshot(
    q,
    async (campSnap) => {
      const sortedDocs = [...campSnap.docs]
        .sort((a, b) => {
          const ca = String((a.data() as CampaignDoc).createdAt || '')
          const cbTime = String((b.data() as CampaignDoc).createdAt || '')
          return cbTime.localeCompare(ca)
        })
        .slice(0, 40)

      const fetched = await Promise.all(
        sortedDocs.map(async (cDoc) => {
          try {
            const callSnap = await getDoc(doc(getFirebaseDb(), 'campaigns', cDoc.id, 'calls', citizenUid))
            return callSnap.exists() ? (callSnap.data() as CallDoc) : null
          } catch {
            return null
          }
        })
      )
      const results = fetched.filter((x): x is CallDoc => x !== null)
      results.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
      cb(results)
    },
    (err) => {
      console.error('[LifelineX] subscribeCitizenCallHistory error:', err)
    }
  )
}

export async function seedDemoResidentsInCity(authority: UserProfile): Promise<number> {
  const db = getFirebaseDb()
  const templates: Array<{
    suffix: string
    name: string
    phone: string
    language: SupportedLang
    tags: string[]
    distKm: number
    bearing: number
    note: string
  }> = [
    {
      suffix: 'maya',
      name: 'Maya Patel (Demo)',
      phone: '+1-555-0102',
      language: 'en',
      tags: ['elderly', 'living_alone'],
      distKm: 0.55,
      bearing: 38,
      note: `Ground-floor apartment, ${authority.cityDisplay}`,
    },
    {
      suffix: 'carlos',
      name: 'Carlos Mendez (Demo)',
      phone: '+1-555-0148',
      language: 'es',
      tags: ['wheelchair'],
      distKm: 1.05,
      bearing: 145,
      note: `Riverbank duplex, ${authority.cityDisplay}`,
    },
    {
      suffix: 'sunita',
      name: 'Sunita Deshmukh (Demo)',
      phone: '+91-98765-00112',
      language: 'hi',
      tags: ['elderly', 'medical_oxygen'],
      distKm: 1.5,
      bearing: 245,
      note: `Low-lying block B, ${authority.cityDisplay}`,
    },
    {
      suffix: 'david',
      name: 'David Chen (Demo)',
      phone: '+1-555-0194',
      language: 'en',
      tags: [],
      distKm: 2.2,
      bearing: 312,
      note: `High-rise 5th floor, ${authority.cityDisplay}`,
    },
  ]

  const now = new Date().toISOString()
  const batch = writeBatch(db)
  for (const t of templates) {
    const uid = `demo_${authority.city}_${t.suffix}`
    const pos = offsetCoords(authority.lat, authority.lon, t.distKm, t.bearing)
    const profile: UserProfile = {
      uid,
      role: 'citizen',
      name: t.name,
      email: `${t.suffix}@demo.lifelinex.local`,
      phone: t.phone,
      city: authority.city,
      cityDisplay: authority.cityDisplay,
      lat: pos.lat,
      lon: pos.lon,
      radiusKm: authority.radiusKm || 3,
      emergencyNumber: authority.emergencyNumber,
      language: t.language,
      tags: t.tags,
      emergencyContact: 'Demo Caregiver (+1-555-0199)',
      dailyCheckInTime: t.tags.includes('elderly') ? '09:00' : '',
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    }
    batch.set(doc(db, 'users', uid), profile, { merge: true })
  }
  await batch.commit()
  return templates.length
}

export async function clearDemoResidentsInCity(cityKey: string): Promise<number> {
  const db = getFirebaseDb()
  const q = query(
    collection(db, 'users'),
    where('city', '==', cityKey),
    where('isDemo', '==', true)
  )
  const snap = await getDocs(q)
  const batch = writeBatch(db)
  snap.docs.forEach((d) => batch.delete(d.ref))
  await batch.commit()
  return snap.size
}

export async function launchFirestoreCampaign(
  authority: UserProfile,
  citizens: UserProfile[],
  hazard: HazardMode,
  hazardScore: number,
  options?: { centerLat?: number; centerLon?: number; radiusKm?: number; customReason?: string; hazardArea?: string }
): Promise<CampaignDoc> {
  const db = getFirebaseDb()
  const now = new Date().toISOString()
  const centerLat = options?.centerLat ?? authority.lat
  const centerLon = options?.centerLon ?? authority.lon
  const radiusKm = options?.radiusKm ?? (authority.radiusKm || 3.0)
  const customReason = (options?.customReason || '').trim()

  // Resolve a clean human-readable epicenter area name (e.g. "Sitabuldi" / "Dharampeth")
  let hazardArea = (options?.hazardArea || '').trim()
  if (!hazardArea || /^pinned\s*\(/i.test(hazardArea)) {
    try {
      const rg = await fetch(`/api/reverse-geocode?lat=${centerLat}&lon=${centerLon}`)
      if (rg.ok) {
        const rgJson = await rg.json()
        if (rgJson.area) hazardArea = String(rgJson.area).trim()
      }
    } catch {
      // fall back below
    }
  }
  hazardArea = (hazardArea.split(',')[0] || authority.cityDisplay.split(',')[0] || '').trim()
  if (/^pinned\s*\(/i.test(hazardArea)) {
    hazardArea = (authority.cityDisplay.split(',')[0] || '').trim()
  }

  // End any previously active campaigns for this city first
  const prevQ = query(
    collection(db, 'campaigns'),
    where('city', '==', authority.city),
    where('status', '==', 'active')
  )
  const prevSnap = await getDocs(prevQ)
  const endBatch = writeBatch(db)
  prevSnap.docs.forEach((d) => endBatch.update(d.ref, { status: 'ended' }))
  await endBatch.commit()

  const campaignId = `camp_${Date.now()}`
  const campaign: CampaignDoc = {
    id: campaignId,
    hazard,
    ...(customReason ? { customReason } : {}),
    ...(hazardArea ? { hazardArea } : {}),
    triggerSource: 'authority',
    triggeredBy: authority.agencyName || authority.name,
    authorityUid: authority.uid,
    city: authority.city,
    cityDisplay: authority.cityDisplay,
    lat: centerLat,
    lon: centerLon,
    radiusKm,
    hazardScore,
    status: 'active',
    createdAt: now,
  }
  await setDoc(doc(db, 'campaigns', campaignId), campaign)

  // Fetch personalized opening prompt per citizen including exact epicenter area & distance!
  const callBatch = writeBatch(db)
  const citizenMeta = citizens.map((citizen) => {
    const distKm = haversineKm(centerLat, centerLon, citizen.lat, citizen.lon)
    return {
      citizen,
      distKm,
      inZone: distKm <= radiusKm,
      bearing: compassBearing(centerLat, centerLon, citizen.lat, citizen.lon),
    }
  })

  const openingsByCitizen = await Promise.all(
    citizenMeta.map(async ({ citizen, distKm }) => {
      const lang = citizen.language || 'en'
      const firstName = (citizen.name || '').trim().split(/\s+/)[0] || 'there'
      try {
        const qs = new URLSearchParams({
          hazard,
          language: lang,
          name: firstName,
          distance_km: distKm.toFixed(1),
        })
        if (hazardArea) qs.set('area', hazardArea)
        if (customReason) qs.set('reason', customReason)
        const res = await fetch(`/api/ai/opening?${qs.toString()}`)
        if (res.ok) {
          const j = await res.json()
          if (j.opening_prompt) return String(j.opening_prompt).replace(/\{name\}/gi, firstName)
        }
      } catch {
        // fallback below
      }
      const whereTxt = hazardArea
        ? distKm < 0.2
          ? `near ${hazardArea}, right in your immediate area`
          : `near ${hazardArea}, about ${distKm.toFixed(1)} km from you`
        : `about ${distKm.toFixed(1)} km from you`
      return customReason
        ? `Hello ${firstName}, I am speaking from LifelineX Emergency. Local authorities have reported: ${customReason} ${whereTxt}. Please tell me right away, are you safe?`
        : `Hello ${firstName}, I am speaking from LifelineX Emergency. We have an active ${hazard} alert ${whereTxt}. Please tell me, are you safe right now?`
    })
  )

  for (let i = 0; i < citizenMeta.length; i++) {
    const { citizen, distKm, inZone, bearing } = citizenMeta[i]
    const opening = openingsByCitizen[i]

    const callDoc: CallDoc = {
      id: citizen.uid,
      campaignId,
      citizenUid: citizen.uid,
      name: citizen.name,
      phone: citizen.phone || '',
      language: citizen.language || 'en',
      tags: citizen.tags || [],
      addressNote: citizen.cityDisplay,
      ...(hazardArea ? { hazardArea } : {}),
      city: citizen.city,
      lat: citizen.lat,
      lon: citizen.lon,
      distanceKm: Number(distKm.toFixed(2)),
      bearing,
      isDemo: Boolean(citizen.isDemo),
      hazard,
      ...(customReason ? { customReason } : {}),
      status: inZone ? 'calling' : 'skipped_out_of_zone',
      openingPrompt: opening,
      history: inZone ? [{ role: 'ai', text: opening, timestamp: now }] : [],
      englishTranslation: null,
      triage: null,
      aiProvider: null,
      aiModel: null,
      dspMetrics: null,
      priorityScore: inZone ? computePriorityScore('calling', null, citizen.tags || [], hazardScore) : 0,
      updatedAt: now,
    }
    callBatch.set(doc(db, 'campaigns', campaignId, 'calls', citizen.uid), callDoc)
  }
  await callBatch.commit()
  return campaign
}

export async function endCampaign(campaignId: string): Promise<void> {
  await updateDoc(doc(getFirebaseDb(), 'campaigns', campaignId), { status: 'ended' })
}

export async function updateCallAfterTurn(
  campaignId: string,
  citizenUid: string,
  payload: {
    history: CallMessage[]
    englishTranslation: string
    priorityQuote?: string
    triage: TriageResult
    status: 'calling' | 'safe' | 'help'
    aiProvider: string
    aiModel: string
    dspMetrics?: DspMetrics | null
    priorityScore: number
  }
): Promise<void> {
  await updateDoc(doc(getFirebaseDb(), 'campaigns', campaignId, 'calls', citizenUid), {
    history: payload.history,
    englishTranslation: payload.englishTranslation,
    ...(payload.priorityQuote ? { priorityQuote: payload.priorityQuote } : {}),
    triage: payload.triage,
    status: payload.status,
    aiProvider: payload.aiProvider,
    aiModel: payload.aiModel,
    dspMetrics: payload.dspMetrics || null,
    priorityScore: payload.priorityScore,
    updatedAt: new Date().toISOString(),
  })
}

export async function redialSingleCall(
  campaignId: string,
  call: CallDoc,
  hazardScore = 50
): Promise<void> {
  const now = new Date().toISOString()
  await updateDoc(doc(getFirebaseDb(), 'campaigns', campaignId, 'calls', call.citizenUid), {
    status: 'calling',
    answeredAt: '',
    redialedAt: now,
    priorityScore: computePriorityScore('calling', call.triage, call.tags || [], hazardScore),
    updatedAt: now,
  })
}

export async function markCallAnswered(campaignId: string, citizenUid: string): Promise<void> {
  const now = new Date().toISOString()
  await updateDoc(doc(getFirebaseDb(), 'campaigns', campaignId, 'calls', citizenUid), {
    answeredAt: now,
    updatedAt: now,
  })
}

export async function markCallOutcome(
  campaignId: string,
  call: CallDoc,
  outcome: 'safe' | 'no_answer',
  note: string,
  hazardScore = 50
): Promise<void> {
  const triage: TriageResult =
    outcome === 'no_answer'
      ? {
          severity: 'WARNING',
          people_at_risk: 1,
          injuries: null,
          mobility_issue: call.tags.includes('elderly') || call.tags.includes('wheelchair'),
          location_hint: call.addressNote || null,
          needs_tags: ['welfare_check', 'no_answer_30s'],
          recommended_action: 'Auto-escalated after 30s with no answer. Dispatch physical welfare check & notify emergency contact.',
          confidence: 1.0,
          reasoning: note,
        }
      : {
          severity: 'SAFE',
          people_at_risk: 0,
          injuries: null,
          mobility_issue: false,
          location_hint: call.addressNote || null,
          needs_tags: [],
          recommended_action: 'Confirmed safe. No dispatch required.',
          confidence: 0.99,
          reasoning: note,
        }

  await updateDoc(doc(getFirebaseDb(), 'campaigns', campaignId, 'calls', call.citizenUid), {
    status: outcome,
    ...(outcome === 'safe' ? { priorityQuote: note } : {}),
    triage,
    priorityScore: computePriorityScore(outcome, triage, call.tags || [], hazardScore),
    updatedAt: new Date().toISOString(),
  })
}

export async function deleteSingleCall(campaignId: string, citizenUid: string): Promise<void> {
  await deleteDoc(doc(getFirebaseDb(), 'campaigns', campaignId, 'calls', citizenUid))
}
