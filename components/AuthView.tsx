'use client'

import { useState } from 'react'
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  User as FirebaseUser,
} from 'firebase/auth'
import { ArrowLeft, Loader2, ShieldAlert, ShieldCheck, User } from 'lucide-react'
import { AUTHORITY_ACCESS_CODE, getFirebaseAuth, googleProvider } from '@/lib/firebase'
import { getUserProfile, normalizeCityKey, saveUserProfile } from '@/lib/db'
import { SupportedLang, UserProfile, UserRole } from '@/lib/types'
import { LANGUAGES } from '@/lib/i18n'
import { CityPicker, SelectedCity } from './CityPicker'

const TAG_OPTIONS = [
  { id: 'elderly', label: 'Elderly (65+)' },
  { id: 'living_alone', label: 'Living Alone' },
  { id: 'wheelchair', label: 'Mobility / Wheelchair' },
  { id: 'medical_oxygen', label: 'Medical Device' },
]

export function AuthView({
  initialRole,
  pendingGoogleUser,
  onBack,
  onAuthenticated,
}: {
  initialRole: UserRole
  pendingGoogleUser?: FirebaseUser | null
  onBack: () => void
  onAuthenticated: (profile: UserProfile) => void
}) {
  const [role, setRole] = useState<UserRole>(initialRole)
  const [mode, setMode] = useState<'login' | 'signup'>('signup')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState(pendingGoogleUser?.displayName || '')
  const [phone, setPhone] = useState('')
  const [agencyName, setAgencyName] = useState('')
  const [accessCode, setAccessCode] = useState('')
  const [language, setLanguage] = useState<SupportedLang>('en')
  const [tags, setTags] = useState<string[]>([])
  const [emergencyContact, setEmergencyContact] = useState('')
  const [selectedCity, setSelectedCity] = useState<SelectedCity | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [onboardingUser, setOnboardingUser] = useState<FirebaseUser | null>(pendingGoogleUser || null)

  const toggleTag = (id: string) => {
    setTags((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]))
  }

  const createProfile = async (fbUser: FirebaseUser) => {
    if (!selectedCity) {
      setError('Please search and select your city first.')
      return null
    }
    if (role === 'authority' && accessCode.trim() !== AUTHORITY_ACCESS_CODE) {
      setError(`Invalid Authority Verification Code. (Hackathon demo code: ${AUTHORITY_ACCESS_CODE})`)
      return null
    }

    const now = new Date().toISOString()
    const profile: UserProfile = {
      uid: fbUser.uid,
      role,
      name: name.trim() || fbUser.displayName || (role === 'authority' ? 'City Dispatcher' : 'Citizen'),
      email: fbUser.email || email.trim(),
      phone: phone.trim(),
      city: normalizeCityKey(selectedCity.cityDisplay),
      cityDisplay: selectedCity.cityDisplay,
      lat: selectedCity.lat,
      lon: selectedCity.lon,
      radiusKm: 3.0,
      emergencyNumber: selectedCity.emergencyNumber,
      language,
      tags: role === 'citizen' ? tags : [],
      emergencyContact: role === 'citizen' ? emergencyContact.trim() : '',
      dailyCheckInTime: role === 'citizen' && tags.includes('elderly') ? '09:00' : '',
      agencyName: role === 'authority' ? agencyName.trim() || `${selectedCity.shortName} Emergency Dispatch` : '',
      createdAt: now,
      updatedAt: now,
    }
    await saveUserProfile(profile)
    return profile
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const auth = getFirebaseAuth()

      if (onboardingUser) {
        const profile = await createProfile(onboardingUser)
        if (profile) onAuthenticated(profile)
        return
      }

      if (mode === 'login') {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
        const existing = await getUserProfile(cred.user.uid)
        if (!existing) {
          setOnboardingUser(cred.user)
          setName(cred.user.displayName || '')
          setError('Account found, but profile setup is incomplete. Select your city below to finish.')
          return
        }
        onAuthenticated(existing)
      } else {
        if (!selectedCity) {
          setError('Please search and select your city before creating your account.')
          return
        }
        if (role === 'authority' && accessCode.trim() !== AUTHORITY_ACCESS_CODE) {
          setError(`Invalid Authority Verification Code. (Hackathon demo code: ${AUTHORITY_ACCESS_CODE})`)
          return
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
        const profile = await createProfile(cred.user)
        if (profile) onAuthenticated(profile)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.'
      setError(msg.replace('Firebase: ', '').replace(/\(auth\/.+\)\.?/, '').trim() || msg)
    } finally {
      setBusy(false)
    }
  }

  const handleGoogle = async () => {
    setError(null)
    setBusy(true)
    try {
      const auth = getFirebaseAuth()
      const cred = await signInWithPopup(auth, googleProvider)
      const existing = await getUserProfile(cred.user.uid)
      if (existing) {
        onAuthenticated(existing)
      } else {
        setOnboardingUser(cred.user)
        setName(cred.user.displayName || '')
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.'
      setError(msg.replace('Firebase: ', '').trim())
    } finally {
      setBusy(false)
    }
  }

  const showProfileFields = mode === 'signup' || Boolean(onboardingUser)

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-8">
      <button
        type="button"
        onClick={onBack}
        className="mb-4 inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-sky-400"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
      </button>

      <section className="glass-card rounded-3xl p-6 shadow-2xl">
        <div className="mb-5 text-center">
          <h1 className="text-2xl font-black text-white">
            Lifeline<span className="text-sky-400">X</span> {onboardingUser ? 'Complete Profile' : 'Sign In'}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Authenticated by Firebase · Scoped strictly to your assigned city
          </p>
        </div>

        {/* Role Selector */}
        <div className="mb-4 grid grid-cols-2 gap-2 rounded-2xl border border-slate-800 bg-slate-950/70 p-1.5">
          <button
            type="button"
            onClick={() => {
              setRole('citizen')
              setError(null)
            }}
            className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
              role === 'citizen'
                ? 'bg-sky-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <User className="h-4 w-4" /> Citizen / Senior
          </button>
          <button
            type="button"
            onClick={() => {
              setRole('authority')
              setError(null)
            }}
            className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
              role === 'authority'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ShieldCheck className="h-4 w-4" /> Authority / Govt
          </button>
        </div>

        {!onboardingUser && (
          <div className="mb-4 flex justify-center gap-4 border-b border-slate-800 pb-2 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setMode('login')
                setError(null)
              }}
              className={`cursor-pointer pb-1 ${mode === 'login' ? 'border-b-2 border-sky-400 text-white' : 'text-slate-500'}`}
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup')
                setError(null)
              }}
              className={`cursor-pointer pb-1 ${mode === 'signup' ? 'border-b-2 border-sky-400 text-white' : 'text-slate-500'}`}
            >
              Create Account
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {!onboardingUser && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={role === 'authority' ? 'dispatch@city.gov' : 'you@example.com'}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                />
              </div>
            </>
          )}

          {showProfileFields && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                  {role === 'authority' ? 'Officer / Dispatcher Name' : 'Full Name'}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={role === 'authority' ? 'Inspector Alex Morgan' : 'Jordan Rivera'}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                />
              </div>

              {role === 'authority' && (
                <>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-400">Agency / Department Name</label>
                    <input
                      type="text"
                      value={agencyName}
                      onChange={(e) => setAgencyName(e.target.value)}
                      placeholder="e.g., Austin Emergency Management / NDRF Unit 4"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-emerald-300">
                      Authority Verification Code
                    </label>
                    <input
                      type="text"
                      required
                      value={accessCode}
                      onChange={(e) => setAccessCode(e.target.value)}
                      placeholder="Enter verified agency code"
                      className="w-full rounded-xl border border-emerald-500/40 bg-emerald-950/20 px-3 py-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                    />
                    <p className="mt-1 text-[10px] text-slate-400">
                      Prevents random sign-ups from triggering city alerts. Hackathon demo code:{' '}
                      <code className="rounded bg-slate-800 px-1 text-emerald-300">{AUTHORITY_ACCESS_CODE}</code>
                    </p>
                  </div>
                </>
              )}

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                  {role === 'authority' ? 'Assigned Jurisdiction City (Locked to Dashboard)' : 'Your Home City'}
                </label>
                <CityPicker
                  value={selectedCity?.cityDisplay || ''}
                  onSelect={(c) => setSelectedCity(c)}
                />
                {selectedCity && (
                  <p className="mt-1 text-[11px] text-emerald-300">
                    Selected: {selectedCity.cityDisplay} ({selectedCity.lat.toFixed(3)}, {selectedCity.lon.toFixed(3)})
                  </p>
                )}
              </div>

              {role === 'citizen' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-400">Phone (optional)</label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+1-555-0199"
                        className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-400">Call Language</label>
                      <select
                        value={language}
                        onChange={(e) => setLanguage(e.target.value as SupportedLang)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                      >
                        {LANGUAGES.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.native}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                      Emergency Contact / Caregiver (optional)
                    </label>
                    <input
                      type="text"
                      value={emergencyContact}
                      onChange={(e) => setEmergencyContact(e.target.value)}
                      placeholder="e.g., Sarah Rivera (+1-555-0188)"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-semibold text-slate-400">
                      Optional Vulnerability Tags
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {TAG_OPTIONS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => toggleTag(t.id)}
                          className={`cursor-pointer rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
                            tags.includes(t.id)
                              ? 'border-purple-400/50 bg-purple-500/20 text-purple-200'
                              : 'border-slate-700 bg-slate-900 text-slate-400'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-2.5 text-xs text-red-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl py-3 text-xs font-extrabold text-white shadow-lg transition hover:brightness-110 disabled:opacity-50 ${
              role === 'authority'
                ? 'bg-gradient-to-r from-emerald-500 to-teal-600'
                : 'bg-gradient-to-r from-sky-500 to-blue-600'
            }`}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {onboardingUser
              ? `Finish ${role === 'authority' ? 'Authority' : 'Citizen'} Setup`
              : mode === 'login'
              ? `Log In as ${role === 'authority' ? 'Authority' : 'Citizen'}`
              : `Create ${role === 'authority' ? 'Authority' : 'Citizen'} Account`}
          </button>
        </form>

        {!onboardingUser && (
          <div className="mt-4">
            <div className="my-3 flex items-center gap-2 text-[10px] uppercase text-slate-500">
              <span className="h-px flex-1 bg-slate-800" /> or <span className="h-px flex-1 bg-slate-800" />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogle}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
            >
              Continue with Google
            </button>
          </div>
        )}
      </section>
    </main>
  )
}
