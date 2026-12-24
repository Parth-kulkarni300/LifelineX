'use client'

import { useState } from 'react'
import { Loader2, MapPin, Navigation, Search } from 'lucide-react'
import { inferEmergencyNumber } from '@/lib/geo'
import { PinPickerMap } from './PinPickerMap'

export interface SelectedCity {
  cityDisplay: string
  shortName: string
  cityName?: string
  lat: number
  lon: number
  emergencyNumber: string
}

async function reverseGeocode(lat: number, lon: number): Promise<{ display: string; shortName: string; cityName: string }> {
  let display = `${lat.toFixed(5)}, ${lon.toFixed(5)}`
  let shortName = 'Pinned location'
  let cityName = ''
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=17&addressdetails=1`
    )
    if (r.ok) {
      const j = await r.json()
      const a = j.address || {}
      const street = a.road || a.neighbourhood || a.suburb || a.quarter || a.city_district || ''
      const city = a.city || a.town || a.municipality || a.state_district || a.county || ''
      const state = a.state || ''
      const country = a.country || ''
      const parts: string[] = []
      for (const p of [street, city, state, country]) {
        if (p && !parts.includes(p)) parts.push(p)
      }
      display = parts.join(', ') || display
      shortName = street || city || shortName
      cityName = city || shortName
    }
  } catch {
    // fallback to coordinates
  }
  return { display, shortName, cityName }
}

export function CityPicker({
  value,
  onSelect,
  showGpsButton = false,
  showMapPicker = false,
  initialLat,
  initialLon,
  placeholder = 'Search street, area, or city (e.g., Dharampeth, Nagpur)…',
}: {
  value: string
  onSelect: (city: SelectedCity) => void
  showGpsButton?: boolean
  showMapPicker?: boolean
  initialLat?: number
  initialLon?: number
  placeholder?: string
}) {
  const [query, setQuery] = useState(value)
  const [results, setResults] = useState<Array<{ name: string; short_name: string; city?: string; lat: number; lon: number }>>([])
  const [loading, setLoading] = useState(false)
  const [gpsBusy, setGpsBusy] = useState(false)
  const [pinCoords, setPinCoords] = useState<{ lat: number; lon: number } | null>(
    initialLat && initialLon ? { lat: initialLat, lon: initialLon } : null
  )
  const [error, setError] = useState<string | null>(null)

  const search = async () => {
    const q = query.trim()
    if (q.length < 2) {
      setError('Enter at least 2 characters (street, area, or city).')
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
      if (items.length === 0) setError('No matching street or city found. Try adding the city name (e.g., "Sitabuldi, Nagpur").')
    } catch {
      setError('Location search service unavailable. Please retry.')
    } finally {
      setLoading(false)
    }
  }

  const handleMapPick = async (lat: number, lon: number) => {
    setPinCoords({ lat, lon })
    setGpsBusy(true)
    setError(null)
    const rev = await reverseGeocode(lat, lon)
    setQuery(rev.display)
    onSelect({
      cityDisplay: rev.display,
      shortName: rev.shortName,
      cityName: rev.cityName,
      lat,
      lon,
      emergencyNumber: inferEmergencyNumber(rev.display),
    })
    setGpsBusy(false)
  }

  const useGps = () => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setError('GPS unavailable in this browser. Search your street or click the map.')
      return
    }
    setGpsBusy(true)
    setError(null)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude
        const lon = pos.coords.longitude
        setPinCoords({ lat, lon })
        const rev = await reverseGeocode(lat, lon)
        setQuery(rev.display)
        onSelect({
          cityDisplay: rev.display,
          shortName: rev.shortName,
          cityName: rev.cityName,
          lat,
          lon,
          emergencyNumber: inferEmergencyNumber(rev.display),
        })
        setGpsBusy(false)
      },
      () => {
        setError('Location permission denied. Search your street name or click directly on the map.')
        setGpsBusy(false)
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  return (
    <div className="relative space-y-2.5">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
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
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
        </div>
        <button
          type="button"
          onClick={search}
          disabled={loading}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Search
        </button>
      </div>

      {showGpsButton && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={useGps}
            disabled={gpsBusy}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            {gpsBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Navigation className="h-3.5 w-3.5 text-slate-600" />}
            Use GPS location
          </button>
          {showMapPicker && (
            <span className="text-[11px] text-slate-500">Or click your exact street on the map below</span>
          )}
        </div>
      )}

      {error && <p className="text-xs font-medium text-amber-700">{error}</p>}

      {results.length > 0 && (
        <div className="absolute left-0 right-0 top-12 z-40 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
          {results.map((r, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setQuery(r.name)
                setResults([])
                setPinCoords({ lat: r.lat, lon: r.lon })
                onSelect({
                  cityDisplay: r.name,
                  shortName: r.short_name,
                  cityName: r.city,
                  lat: r.lat,
                  lon: r.lon,
                  emergencyNumber: inferEmergencyNumber(r.name),
                })
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-slate-100"
            >
              <span className="font-medium text-slate-900">{r.name}</span>
              <span className="ml-2 shrink-0 text-[11px] text-slate-400 tabular-nums">
                {r.lat.toFixed(4)}, {r.lon.toFixed(4)}
              </span>
            </button>
          ))}
        </div>
      )}

      {showMapPicker && pinCoords && (
        <div className="pt-1">
          <PinPickerMap lat={pinCoords.lat} lon={pinCoords.lon} onPick={handleMapPick} />
          <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
            Pin: {pinCoords.lat.toFixed(5)}, {pinCoords.lon.toFixed(5)} — click anywhere to move to your street
          </p>
        </div>
      )}
    </div>
  )
}
