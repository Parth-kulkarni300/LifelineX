'use client'

import { useEffect, useState } from 'react'
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth'
import { Loader2 } from 'lucide-react'
import { getFirebaseAuth, isFirebaseConfigured } from '@/lib/firebase'
import { getUserProfile } from '@/lib/db'
import { UserProfile, UserRole } from '@/lib/types'
import { LandingView } from '@/components/LandingView'
import { AuthView } from '@/components/AuthView'
import { CitizenDashboard } from '@/components/CitizenDashboard'
import { CommandCenter } from '@/components/CommandCenter'

export default function HomePage() {
  const [authReady, setAuthReady] = useState(false)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [pendingGoogleUser, setPendingGoogleUser] = useState<FirebaseUser | null>(null)
  const [authRole, setAuthRole] = useState<UserRole | null>(null)

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true)
      return
    }
    const auth = getFirebaseAuth()
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setProfile(null)
        setPendingGoogleUser(null)
        setAuthReady(true)
        return
      }
      try {
        const existing = await getUserProfile(fbUser.uid)
        if (existing) {
          setProfile(existing)
          setPendingGoogleUser(null)
          setAuthRole(null)
        } else {
          setPendingGoogleUser(fbUser)
          setAuthRole('citizen')
        }
      } catch {
        setProfile(null)
      } finally {
        setAuthReady(true)
      }
    })
    return () => unsub()
  }, [])

  if (!isFirebaseConfigured) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f6f8fb] p-6 text-center">
        <div className="soft-card max-w-md rounded-3xl p-8">
          <h1 className="text-xl font-bold text-slate-900">Firebase Not Configured</h1>
          <p className="mt-2 text-sm text-slate-600">
            Add your <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-800">NEXT_PUBLIC_FIREBASE_*</code> keys to <code>.env.local</code> and restart the server.
          </p>
        </div>
      </div>
    )
  }

  if (!authReady) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f6f8fb] text-slate-600">
        <div className="flex items-center gap-2.5 text-sm font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" /> Loading LifelineX…
        </div>
      </div>
    )
  }

  if (profile) {
    if (profile.role === 'authority') {
      return <CommandCenter profile={profile} />
    }
    return <CitizenDashboard profile={profile} onProfileUpdated={setProfile} />
  }

  if (authRole || pendingGoogleUser) {
    return (
      <AuthView
        initialRole={authRole || 'citizen'}
        pendingGoogleUser={pendingGoogleUser}
        onBack={() => {
          setAuthRole(null)
          setPendingGoogleUser(null)
        }}
        onAuthenticated={(p) => {
          setProfile(p)
          setPendingGoogleUser(null)
          setAuthRole(null)
        }}
      />
    )
  }

  return <LandingView onSelectRole={(role) => setAuthRole(role)} />
}
