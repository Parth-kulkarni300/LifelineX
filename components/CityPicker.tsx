'use client'

import { useState } from 'react'
import { Loader2, MapPin, Search } from 'lucide-react'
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
  placeholder = 'Search your city (e.g., Austin, Miami, Pune, London)…',
}: {
  value: string
  onSelect: (city: SelectedCity) => void
  placeholder?: string
}) {
  const [query, setQuery] = useState(value)
  const [results, setResults] = useState<Array<{ name: string; short_name: string; lat: number; lon: number }>>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const search = async () => {
    const q = query.trim()
    if (q.length < 2) {
      setError('Enter at least 2 characters to search.')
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
      if (items.length === 0) setError('No matching city found. Try a broader city name.')
    } catch {
      setError('Could not reach geocoding service. Make sure backend is running on port 8000.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative">
      <div className="flex gap-1.5">
        <div className="relative flex-1">
          <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-400" />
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
            className="w-full rounded-xl border border-slate-700 bg-slate-950/90 py-2.5 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={search}
          disabled={loading}
          className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
          Find
        </button>
      </div>

      {error && <p className="mt-1 text-[11px] text-amber-300">{error}</p>}

      {results.length > 0 && (
        <div className="absolute left-0 right-0 top-12 z-30 max-h-52 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-1.5 shadow-2xl">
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
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-sky-400" />
              <span>{r.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
