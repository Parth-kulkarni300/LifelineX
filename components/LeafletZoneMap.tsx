'use client'

import { useEffect, useRef, useState } from 'react'
import type { Map as LeafletMap, LayerGroup } from 'leaflet'
import { CallDoc, UserProfile } from '@/lib/types'

function statusColor(status?: string): string {
  if (status === 'help') return '#dc2626'
  if (status === 'no_answer') return '#d97706'
  if (status === 'safe') return '#059669'
  if (status === 'calling') return '#2563eb'
  return '#0f172a'
}

export function LeafletZoneMap({
  centerLat,
  centerLon,
  cityDisplay,
  radiusKm,
  citizens,
  calls,
  onCenterChange,
  interactiveHint,
  headerTitle,
  heightClass = 'h-[360px]',
  showFooter = true,
  areaBadge,
  fullBleed = false,
  radarRings = false,
  safeMode = false,
  focusPoint = null,
}: {
  centerLat: number
  centerLon: number
  cityDisplay: string
  radiusKm: number
  citizens: UserProfile[]
  calls: CallDoc[]
  onCenterChange?: (lat: number, lon: number) => void
  interactiveHint?: string
  headerTitle?: string
  heightClass?: string
  showFooter?: boolean
  areaBadge?: string
  fullBleed?: boolean
  radarRings?: boolean
  safeMode?: boolean
  focusPoint?: { lat: number; lon: number; key: number } | null
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const layerRef = useRef<LayerGroup | null>(null)
  const lastViewRef = useRef<string>('')
  const [mapReady, setMapReady] = useState(false)
  const onCenterRef = useRef(onCenterChange)
  onCenterRef.current = onCenterChange

  useEffect(() => {
    let active = true
    const init = async () => {
      if (!containerRef.current || mapRef.current) return
      const L = (await import('leaflet')).default
      if (!active || !containerRef.current) return

      const map = L.map(containerRef.current, {
        center: [centerLat, centerLon],
        zoom: radiusKm <= 1.5 ? 14 : radiusKm >= 10 ? 11 : 13,
        zoomControl: !fullBleed,
        attributionControl: false,
      })

      // 100% free standard light OpenStreetMap tiles (zero API key)
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map)

      if (fullBleed) {
        L.control.zoom({ position: 'bottomright' }).addTo(map)
      }

      map.on('click', (ev) => {
        if (onCenterRef.current) {
          onCenterRef.current(Number(ev.latlng.lat.toFixed(6)), Number(ev.latlng.lng.toFixed(6)))
        }
      })

      layerRef.current = L.layerGroup().addTo(map)
      mapRef.current = map
      setMapReady(true)
      setTimeout(() => map.invalidateSize(), 150)
    }
    init()

    return () => {
      active = false
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
        layerRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const sync = async () => {
      const map = mapRef.current
      const layer = layerRef.current
      if (!map || !layer) return
      const L = (await import('leaflet')).default

      layer.clearLayers()
      const zoom = radiusKm <= 1.5 ? 14 : radiusKm <= 3.5 ? 13 : radiusKm <= 8 ? 12 : 11
      const viewKey = `${centerLat.toFixed(5)}_${centerLon.toFixed(5)}_${zoom}`
      if (lastViewRef.current !== viewKey) {
        map.setView([centerLat, centerLon], zoom, { animate: true })
        lastViewRef.current = viewKey
      }

      const ringColor = safeMode ? '#059669' : '#dc2626'

      if (radiusKm > 0) {
        // Outer active hazard circle
        L.circle([centerLat, centerLon], {
          radius: radiusKm * 1000,
          color: ringColor,
          weight: radarRings ? 2.5 : 1.75,
          opacity: 0.9,
          fillColor: ringColor,
          fillOpacity: radarRings ? 0.08 : 0.06,
          dashArray: radarRings ? undefined : '6 5',
        }).addTo(layer)

        // Concentric tactical radar rings (clean circumference — no overlapping red dot/label)
        if (radarRings) {
          for (const frac of [0.72, 0.46, 0.22]) {
            L.circle([centerLat, centerLon], {
              radius: radiusKm * 1000 * frac,
              color: ringColor,
              weight: 1.2,
              opacity: 0.42,
              fillColor: ringColor,
              fillOpacity: 0.04,
            }).addTo(layer)
          }
        }
      }

      if (onCenterRef.current) {
        L.circleMarker([centerLat, centerLon], {
          radius: 6,
          color: ringColor,
          weight: 2.5,
          fillColor: '#ffffff',
          fillOpacity: 1,
        }).addTo(layer)
      }

      const callsByUid = new Map<string, CallDoc>()
      calls.forEach((c) => callsByUid.set(c.citizenUid, c))

      for (const citizen of citizens) {
        const call = callsByUid.get(citizen.uid)
        const isCitizenSos = Boolean(citizen.sosActive)
        const color = isCitizenSos ? '#dc2626' : statusColor(call?.status)
        const isUrgent = isCitizenSos || call?.status === 'help' || call?.status === 'no_answer'
        const isSafe = !isCitizenSos && call?.status === 'safe'

        // Soft halo under pin
        L.circleMarker([citizen.lat, citizen.lon], {
          radius: isUrgent ? 15 : 12,
          color,
          weight: 0,
          fillColor: color,
          fillOpacity: isUrgent ? 0.22 : 0.14,
        }).addTo(layer)

        const marker = L.circleMarker([citizen.lat, citizen.lon], {
          radius: isUrgent ? 8 : 6.5,
          color: '#ffffff',
          weight: 2.5,
          fillColor: color,
          fillOpacity: 1,
        })

        // Permanent crisp tactical badges for safe / urgent during active dispatch
        if (radarRings && (isUrgent || isSafe)) {
          const tagBg = isSafe ? '#059669' : '#dc2626'
          const tagText = isCitizenSos
            ? 'CITIZEN SOS'
            : isSafe
            ? 'SAFE (VERIFIED)'
            : call?.status === 'no_answer'
            ? 'UNANSWERED // RESCUE'
            : 'EMERGENCY // SOS'
          marker.bindTooltip(
            `<span style="background:${tagBg};color:#fff;font-size:9.5px;font-weight:800;letter-spacing:0.04em;padding:2px 7px;border-radius:4px;white-space:nowrap;box-shadow:0 3px 10px rgba(15,23,42,0.18);">${tagText}</span>`,
            {
              permanent: true,
              direction: 'right',
              offset: [10, 0],
              className: 'tactical-tooltip',
            }
          )
        } else {
          marker.bindTooltip(citizen.name, {
            direction: 'top',
            offset: [0, -10],
          })
        }

        const statusLabel = call ? call.status.replace(/_/g, ' ').toUpperCase() : 'LIVE GPS'
        marker.bindPopup(`
          <div style="font-size:12px;min-width:195px;color:#0f172a;line-height:1.45;">
            <strong style="font-size:13px;">${citizen.name}</strong><br/>
            <span style="color:#475569;">${citizen.cityDisplay}</span><br/>
            <span style="color:#94a3b8;font-family:monospace;font-size:11px;">${citizen.lat.toFixed(5)}, ${citizen.lon.toFixed(5)}</span><br/>
            <span style="display:inline-block;margin:4px 0;padding:1px 7px;border-radius:4px;background:${color};color:#fff;font-size:10px;font-weight:700;">${statusLabel}</span>
            ${call?.englishTranslation ? `<br/><i style="color:#334155;">"${call.englishTranslation}"</i>` : ''}
          </div>
        `)
        marker.addTo(layer)
      }
    }
    if (mapReady) sync()
  }, [mapReady, centerLat, centerLon, cityDisplay, radiusKm, citizens, calls, radarRings, safeMode])

  // Pan/zoom strictly to a focused citizen pin WITHOUT moving the locked epicenter!
  useEffect(() => {
    if (!mapReady || !focusPoint || !mapRef.current) return
    mapRef.current.flyTo([focusPoint.lat, focusPoint.lon], 16, { duration: 0.75 })
  }, [mapReady, focusPoint])

  if (fullBleed) {
    return <div ref={containerRef} className="h-full w-full" />
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
        <h3 className="text-[14px] font-semibold text-slate-900">{headerTitle || cityDisplay}</h3>
        <span className="font-mono text-xs text-slate-500 tabular-nums">
          {centerLat.toFixed(4)}, {centerLon.toFixed(4)}
        </span>
      </div>
      <div className="relative isolate z-0 flex-1">
        <div ref={containerRef} className={`${heightClass} w-full`} />
        {areaBadge && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-[400] inline-flex items-center gap-1.5 rounded-md border border-slate-200/90 bg-white/95 px-2.5 py-1 text-xs font-medium text-slate-800 shadow-xs backdrop-blur-xs">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            {areaBadge}
          </div>
        )}
      </div>
      {showFooter && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-2.5 text-[11.5px] text-slate-500">
          <span>{interactiveHint || 'Live GPS pin synced with city dispatch'}</span>
          <span className="font-mono text-[11px] text-slate-400">&copy; OpenStreetMap contributors</span>
        </div>
      )}
    </div>
  )
}
