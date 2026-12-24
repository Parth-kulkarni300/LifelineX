'use client'

import { useState } from 'react'
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  User as FirebaseUser,
} from 'firebase/auth'
import { ArrowLeft, ChevronDown, ChevronUp, Loader2, PhoneCall, ShieldAlert, ShieldCheck, User } from 'lucide-react'
import { AUTHORITY_ACCESS_CODE, getFirebaseAuth, googleProvider } from '@/lib/firebase'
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
  const [accessCode, setAccessCode] = useState('')
  const [language, setLanguage] = useState<SupportedLang>('en')
  const [tags, setTags] = useState<string[]>([])
  const [showOptionalPriority, setShowOptionalPriority] = useState(false)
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
      setError('Please select your location or click "Use my exact GPS location".')
      return null
    }
    if (role === 'authority' && accessCode.trim() !== AUTHORITY_ACCESS_CODE) {
      setError(`Invalid verification code. Demo code: ${AUTHORITY_ACCESS_CODE}`)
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
        if (role === 'authority' && accessCode.trim() !== AUTHORITY_ACCESS_CODE) {
          setError(`Invalid verification code. Demo code: ${AUTHORITY_ACCESS_CODE}`)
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
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-10">
      <button
        type="button"
        onClick={onBack}
        className="mb-5 inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-600 shadow-xs ring-1 ring-slate-200 transition hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      <section className="soft-card anim-rise rounded-3xl p-7 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-rose-600 text-white shadow-sm">
            <PhoneCall className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">
              {onboardingUser ? 'Finish your profile' : 'Welcome to LifelineX'}
            </h1>
            <p className="text-xs text-slate-500">Secured with Firebase Authentication</p>
          </div>
        </div>

        {/* Role toggle */}
        <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1.5">
          <button
            type="button"
            onClick={() => {
              setRole('citizen')
              setError(null)
            }}
            className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition ${
              role === 'citizen' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <User className="h-4 w-4" /> Citizen
          </button>
          <button
            type="button"
            onClick={() => {
              setRole('authority')
              setError(null)
            }}
            className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition ${
              role === 'authority' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <ShieldCheck className="h-4 w-4" /> Authority
          </button>
        </div>

        {!onboardingUser && (
          <div className="mb-5 flex justify-center gap-8 border-b border-slate-100 pb-2 text-sm font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode('login')
                setError(null)
              }}
              className={`cursor-pointer pb-2 transition ${mode === 'login' ? 'border-b-2 border-slate-900 text-slate-900' : 'text-slate-400'}`}
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup')
                setError(null)
              }}
              className={`cursor-pointer pb-2 transition ${mode === 'signup' ? 'border-b-2 border-slate-900 text-slate-900' : 'text-slate-400'}`}
            >
              Create Account
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!onboardingUser && (
            <>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={role === 'authority' ? 'dispatch@city.gov' : 'you@example.com'}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </>
          )}

          {showProfileFields && (
            <>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                  {role === 'authority' ? 'Officer name' : 'Full name'}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={role === 'authority' ? 'Inspector Alex Morgan' : 'Parth Kulkarni'}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              {role === 'authority' && (
                <>
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700">Agency / department</label>
                    <input
                      type="text"
                      value={agencyName}
                      onChange={(e) => setAgencyName(e.target.value)}
                      placeholder="e.g., Austin Emergency Management"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-emerald-700">Authority verification code</label>
                    <input
                      type="text"
                      required
                      value={accessCode}
                      onChange={(e) => setAccessCode(e.target.value)}
                      placeholder="Enter verified agency code"
                      className="w-full rounded-xl border border-emerald-300 bg-emerald-50/40 px-3.5 py-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                    />
                    <p className="mt-1.5 text-xs text-slate-500">
                      Only verified authorities can launch calls. Demo code:{' '}
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-800">{AUTHORITY_ACCESS_CODE}</code>
                    </p>
                  </div>
                </>
              )}

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                  {role === 'authority' ? 'Assigned city jurisdiction' : 'Your city or exact neighborhood'}
                </label>
                <CityPicker
                  value={selectedCity?.cityDisplay || ''}
                  onSelect={setSelectedCity}
                  showGpsButton={role === 'citizen'}
                  showMapPicker={role === 'citizen'}
                  initialLat={selectedCity?.lat}
                  initialLon={selectedCity?.lon}
                  placeholder={
                    role === 'authority'
                      ? 'Search city (e.g., Nagpur, Maharashtra)'
                      : 'Search exact street or area (e.g., Dharampeth, Nagpur)'
                  }
                />
                {selectedCity && (
                  <p className="mt-1.5 text-xs font-medium text-emerald-700">
                    Selected: {selectedCity.cityDisplay}
                  </p>
                )}
              </div>

              {role === 'citizen' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1.5 block text-sm font-semibold text-slate-700">Phone</label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 / +1"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-semibold text-slate-700">Call language</label>
                      <select
                        value={language}
                        onChange={(e) => setLanguage(e.target.value as SupportedLang)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      >
                        {LANGUAGES.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.native}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Clean collapsed optional priority assistance */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70">
                    <button
                      type="button"
                      onClick={() => setShowOptionalPriority((v) => !v)}
                      className="flex w-full cursor-pointer items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-600"
                    >
                      <span>Optional: Need priority assistance? (skip if not applicable)</span>
                      {showOptionalPriority ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                    {showOptionalPriority && (
                      <div className="space-y-3 border-t border-slate-200 px-4 py-3">
                        <div className="flex flex-wrap gap-2">
                          {OPTIONAL_TAGS.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => toggleTag(t.id)}
                              className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                                tags.includes(t.id)
                                  ? 'border-violet-300 bg-violet-100 text-violet-800'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {t.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={emergencyContact}
                          onChange={(e) => setEmergencyContact(e.target.value)}
                          placeholder="Emergency contact (optional)"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold text-white shadow-md transition active:scale-[0.99] disabled:opacity-50 ${
              role === 'authority'
                ? 'bg-emerald-600 shadow-emerald-600/20 hover:bg-emerald-700'
                : 'bg-slate-900 shadow-slate-900/15 hover:bg-slate-800'
            }`}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {onboardingUser
              ? 'Save & Continue'
              : mode === 'login'
              ? `Log In as ${role === 'authority' ? 'Authority' : 'Citizen'}`
              : `Create ${role === 'authority' ? 'Authority' : 'Citizen'} Account`}
          </button>
        </form>

        {!onboardingUser && (
          <div className="mt-5">
            <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
              <span className="h-px flex-1 bg-slate-200" /> or <span className="h-px flex-1 bg-slate-200" />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogle}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Continue with Google
            </button>
          </div>
        )}
      </section>
    </main>
  )
}
