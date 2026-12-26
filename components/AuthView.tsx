'use client'

import { useState } from 'react'
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  User as FirebaseUser,
} from 'firebase/auth'
import { ArrowLeft, Check, Loader2, ShieldAlert, ShieldCheck, User } from 'lucide-react'
import { getFirebaseAuth, googleProvider } from '@/lib/firebase'
import { getUserProfile, normalizeCityKey, saveUserProfile } from '@/lib/db'
import { SupportedLang, UserProfile, UserRole } from '@/lib/types'
import { LANGUAGES } from '@/lib/i18n'
import { CityPicker, SelectedCity } from './CityPicker'

const OPTIONAL_TAGS = [
  { id: 'elderly', label: 'Older adult (65+)' },
  { id: 'living_alone', label: 'Living alone' },
  { id: 'wheelchair', label: 'Wheelchair / mobility help' },
]

function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || ''
  const map: Record<string, string> = {
    'auth/email-already-in-use': 'This email already has an account. Switch to "Log In" above instead.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/weak-password': 'Password must be at least 6 characters long.',
    'auth/invalid-credential': 'Incorrect email or password. Please try again.',
    'auth/user-not-found': 'No account found with this email. Switch to "Sign Up" to create one.',
    'auth/wrong-password': 'Incorrect password. Please try again.',
    'auth/operation-not-allowed': 'This sign-in method is disabled in Firebase Console.',
    'auth/configuration-not-found': 'Firebase Authentication is not enabled yet in Firebase Console.',
    'auth/popup-closed-by-user': 'Google sign-in popup was closed before completing.',
    'permission-denied': 'Firestore permission denied. Publish firestore.rules in Firebase Console.',
  }
  if (code && map[code]) return map[code]
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.'
}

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
  const [language, setLanguage] = useState<SupportedLang>('en')
  const [tags, setTags] = useState<string[]>([])
  const [emergencyContact, setEmergencyContact] = useState('')
  const [selectedCity, setSelectedCity] = useState<SelectedCity | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [onboardingUser, setOnboardingUser] = useState<FirebaseUser | null>(pendingGoogleUser || null)

  const isAuthority = role === 'authority'
  const inputCls = isAuthority
    ? 'w-full rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition focus:border-[#dc2626] focus:outline-none focus:ring-3 focus:ring-red-500/15'
    : 'w-full rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15'

  const toggleTag = (id: string) => {
    setTags((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]))
  }

  const createProfile = async (fbUser: FirebaseUser) => {
    if (!selectedCity) {
      setError('Please select your location or click "Use my exact GPS location".')
      return null
    }

    const now = new Date().toISOString()
    const profile: UserProfile = {
      uid: fbUser.uid,
      role,
      name: name.trim() || fbUser.displayName || (role === 'authority' ? 'City Dispatcher' : 'Citizen'),
      email: fbUser.email || email.trim(),
      phone: phone.trim(),
      city: normalizeCityKey(selectedCity.cityName || selectedCity.cityDisplay),
      cityDisplay: selectedCity.cityDisplay,
      lat: selectedCity.lat,
      lon: selectedCity.lon,
      radiusKm: 3.0,
      emergencyNumber: selectedCity.emergencyNumber,
      language,
      tags: role === 'citizen' ? tags : [],
      emergencyContact: role === 'citizen' ? emergencyContact.trim() : '',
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
          setError('Almost done — select your location below to finish your profile.')
          return
        }
        onAuthenticated(existing)
      } else {
        if (!selectedCity) {
          setError('Please select your location before creating your account.')
          return
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
        const profile = await createProfile(cred.user)
        if (profile) onAuthenticated(profile)
      }
    } catch (err: unknown) {
      setError(formatAuthError(err))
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
      setError(formatAuthError(err))
    } finally {
      setBusy(false)
    }
  }

  const showProfileFields = mode === 'signup' || Boolean(onboardingUser)

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-x-hidden bg-[#eef3f7] px-4 py-8">
      {/* Subtle matching pastel tint */}
      <div
        aria-hidden
        className={`pointer-events-none fixed inset-0 transition-colors duration-500 ${
          isAuthority
            ? 'bg-[radial-gradient(circle_at_50%_0%,rgba(220,38,38,0.09),transparent_55%)]'
            : 'bg-[radial-gradient(circle_at_50%_0%,rgba(5,150,105,0.09),transparent_55%)]'
        }`}
      />

      <main className="relative z-10 w-full max-w-[490px]">
        <button
          type="button"
          onClick={onBack}
          className="mb-4 inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300/80 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:-translate-x-0.5 hover:border-slate-400 hover:text-slate-950"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
        </button>

        {/* Elevated Crisp Card matching Landing Page Quality */}
        <section
          className={`anim-rise overflow-hidden rounded-[26px] border border-slate-300/80 border-t-[4px] bg-white p-7 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.18),0_4px_12px_-4px_rgba(15,23,42,0.06)] transition-colors duration-300 sm:p-8 ${
            isAuthority ? 'border-t-[#dc2626]' : 'border-t-[#059669]'
          }`}
        >
          <div className="mb-6 flex items-center gap-3.5">
            <span
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl border shadow-xs transition-colors ${
                isAuthority
                  ? 'border-rose-200 bg-rose-50 text-[#dc2626]'
                  : 'border-emerald-200 bg-emerald-50 text-[#059669]'
              }`}
            >
              {isAuthority ? <ShieldCheck className="h-5.5 w-5.5" /> : <User className="h-5.5 w-5.5" />}
            </span>
            <div>
              <h1 className="text-[21px] font-extrabold tracking-tight text-slate-900">
                {onboardingUser
                  ? 'Finish your profile'
                  : isAuthority
                  ? 'Authority Command Access'
                  : 'Citizen Safety Portal'}
              </h1>
              <p className="text-xs font-medium text-slate-500">Secured with Firebase Authentication</p>
            </div>
          </div>

          {/* Role Toggle */}
          <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100/90 p-1">
            <button
              type="button"
              onClick={() => {
                setRole('citizen')
                setError(null)
              }}
              className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
                !isAuthority
                  ? 'bg-white text-[#059669] shadow-sm ring-1 ring-emerald-200/80'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <User className="h-3.5 w-3.5" /> Citizen
            </button>
            <button
              type="button"
              onClick={() => {
                setRole('authority')
                setError(null)
              }}
              className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
                isAuthority
                  ? 'bg-white text-[#dc2626] shadow-sm ring-1 ring-rose-200/80'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Authority
            </button>
          </div>

          {!onboardingUser && (
            <div className="mb-5 flex justify-center gap-8 border-b border-slate-200/90 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setMode('login')
                  setError(null)
                }}
                className={`-mb-px cursor-pointer pb-2.5 transition ${
                  mode === 'login'
                    ? isAuthority
                      ? 'border-b-2 border-[#dc2626] text-slate-900'
                      : 'border-b-2 border-[#059669] text-slate-900'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup')
                  setError(null)
                }}
                className={`-mb-px cursor-pointer pb-2.5 transition ${
                  mode === 'signup'
                    ? isAuthority
                      ? 'border-b-2 border-[#dc2626] text-slate-900'
                      : 'border-b-2 border-[#059669] text-slate-900'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!onboardingUser && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={isAuthority ? 'dispatch@city.gov' : 'you@example.com'}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className={inputCls}
                  />
                </div>
              </>
            )}

            {showProfileFields && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    {isAuthority ? 'Officer name' : 'Full name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isAuthority ? 'Inspector Alex Morgan' : 'Parth Kulkarni'}
                    className={inputCls}
                  />
                </div>

                {isAuthority && (
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-700">Agency / department</label>
                    <input
                      type="text"
                      value={agencyName}
                      onChange={(e) => setAgencyName(e.target.value)}
                      placeholder="e.g., Nagpur Emergency Management"
                      className={inputCls}
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    {isAuthority ? 'Assigned city jurisdiction' : 'Your city or exact neighborhood'}
                  </label>
                  <CityPicker
                    value={selectedCity?.cityDisplay || ''}
                    onSelect={setSelectedCity}
                    showGpsButton={!isAuthority}
                    showMapPicker={!isAuthority}
                    initialLat={selectedCity?.lat}
                    initialLon={selectedCity?.lon}
                    placeholder={
                      isAuthority
                        ? 'Search city (e.g., Nagpur, Maharashtra)'
                        : 'Search exact street or area (e.g., Dharampeth, Nagpur)'
                    }
                  />
                  {selectedCity && (
                    <p className="mt-1.5 text-xs font-semibold text-emerald-700">
                      Selected: {selectedCity.cityDisplay}
                    </p>
                  )}
                </div>

                {!isAuthority && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1.5 block text-xs font-bold text-slate-700">Phone</label>
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+91 / +1"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-bold text-slate-700">Call language</label>
                        <select
                          value={language}
                          onChange={(e) => setLanguage(e.target.value as SupportedLang)}
                          className={inputCls}
                        >
                          {LANGUAGES.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.native}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Directly Visible Optional Priority Assistance Box */}
                    <div className="rounded-2xl border border-slate-300/80 bg-slate-50/90 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
                      <div className="mb-2.5 flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">
                          Priority assistance
                        </span>
                        <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                          Optional
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {OPTIONAL_TAGS.map((t) => {
                          const checked = tags.includes(t.id)
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => toggleTag(t.id)}
                              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                                checked
                                  ? 'border-emerald-400 bg-emerald-50 text-emerald-800 shadow-2xs ring-1 ring-emerald-400/30'
                                  : 'border-slate-300/80 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50'
                              }`}
                            >
                              <span
                                className={`grid h-3.5 w-3.5 place-items-center rounded border transition ${
                                  checked
                                    ? 'border-[#059669] bg-[#059669] text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {checked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                              </span>
                              {t.label}
                            </button>
                          )
                        })}
                      </div>

                      <input
                        type="text"
                        value={emergencyContact}
                        onChange={(e) => setEmergencyContact(e.target.value)}
                        placeholder="Emergency contact name & phone (optional)"
                        className="mt-3 w-full rounded-xl border border-slate-300/90 bg-white px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 shadow-[0_1px_2px_rgba(15,23,42,0.03)] focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
                      />
                    </div>
                  </>
                )}
              </>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className={`cta-sheen flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold text-white shadow-lg transition active:scale-[0.99] disabled:opacity-50 ${
                isAuthority
                  ? 'bg-gradient-to-r from-[#dc2626] to-[#e11d48] shadow-red-600/25 hover:from-[#b91c1c] hover:to-[#dc2626]'
                  : 'bg-gradient-to-r from-[#059669] to-[#10b981] shadow-emerald-600/25 hover:from-[#047857] hover:to-[#059669]'
              }`}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {onboardingUser
                ? 'Save & Continue'
                : mode === 'login'
                ? `Log In as ${isAuthority ? 'Authority' : 'Citizen'}`
                : `Create ${isAuthority ? 'Authority' : 'Citizen'} Account`}
            </button>
          </form>

          {!onboardingUser && (
            <div className="mt-5">
              <div className="my-4 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <span className="h-px flex-1 bg-slate-200" /> or <span className="h-px flex-1 bg-slate-200" />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogle}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300/90 bg-white py-3 text-sm font-bold text-slate-800 shadow-2xs transition hover:border-slate-400 hover:bg-slate-50 disabled:opacity-50"
              >
                Continue with Google
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
