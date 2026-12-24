'use client'

import { useState } from 'react'
import { Loader2, MapPin, Navigation, Search } from 'lucide-react'
import { inferEmergencyNumber } from '@/lib/geo'

export interface SelectedCity {
  cityDisplay: string
  shortName: string
  lat: number
  lon: number
  emergencyNumber: string
}

export function CityPicker({
  value,
  onSelect,
  showGpsButton = false,
  placeholder = 'Search city or neighborhood (e.g., Sitabuldi, Nagpur)…',
}: {
  value: string
  onSelect: (city: SelectedCity) => void
  showGpsButton?: boolean
  placeholder?: string
}) {
  const [query, setQuery] = useState(value)
  const [results, setResults] = useState<Array<{ name: string; short_name: string; lat: number; lon: number }>>([])
  const [loading, setLoading] = useState(false)
  const [gpsBusy, setGpsBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const search = async () => {
    const q = query.trim()
    if (q.length < 2) {
      setError('Type at least 2 characters.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`)
      if (!res.ok) throw new Error('Geocoding failed')
      const json = await res.json()
      const items = json.results || []
      setResults(items)
      if (items.length === 0) setError('No matching place found. Try a broader city or area name.')
    } catch {
      setError('Could not reach search service. Make sure backend is running.')
    } finally {
      setLoading(false)
    }
  }

  const useGps = () => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setError('GPS is not supported in this browser. Search your city instead.')
      return
    }
    setGpsBusy(true)
    setError(null)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude
        const lon = pos.coords.longitude
        let display = `${lat.toFixed(4)}, ${lon.toFixed(4)}`
        let shortName = 'My Location'
        try {
          const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=14`)
          if (r.ok) {
            const j = await r.json()
            const a = j.address || {}
            const area = a.suburb || a.neighbourhood || a.city_district || a.town || a.city || ''
            const city = a.city || a.town || a.county || ''
            const country = a.country || ''
            display = [area, city !== area ? city : '', a.state || '', country].filter(Boolean).join(', ') || display
            shortName = area || city || shortName
          }
        } catch {
          // keep coordinate label
        }
        setQuery(display)
        onSelect({
          cityDisplay: display,
          shortName,
          lat,
          lon,
          emergencyNumber: inferEmergencyNumber(display),
        })
        setGpsBusy(false)
      },
      () => {
        setError('Location permission denied. Search your city or area instead.')
        setGpsBusy(false)
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  return (
    <div className="relative space-y-2">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              if (error) setError(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                search()
              }
            }}
            placeholder={placeholder}
            className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 shadow-xs transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
        </div>
        <button
          type="button"
          onClick={search}
          disabled={loading}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Find
        </button>
      </div>

      {showGpsButton && (
        <button
          type="button"
          onClick={useGps}
          disabled={gpsBusy}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
        >
          {gpsBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Navigation className="h-3.5 w-3.5 text-sky-600" />}
          Use my exact GPS location
        </button>
      )}

      {error && <p className="text-xs font-medium text-amber-700">{error}</p>}

      {results.length > 0 && (
        <div className="absolute left-0 right-0 top-14 z-30 max-h-60 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
          {results.map((r, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setQuery(r.name)
                setResults([])
                onSelect({
                  cityDisplay: r.name,
                  shortName: r.short_name,
                  lat: r.lat,
                  lon: r.lon,
                  emergencyNumber: inferEmergencyNumber(r.name),
                })
              }}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-100"
            >
              <MapPin className="h-4 w-4 shrink-0 text-rose-500" />
              <span>{r.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
