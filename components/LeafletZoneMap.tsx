'use client'

import { useEffect, useRef } from 'react'
import type { Map as LeafletMap, LayerGroup } from 'leaflet'
import { CallDoc, UserProfile } from '@/lib/types'

function statusColor(status?: string): string {
  if (status === 'help') return '#b91c1c'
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
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const layerRef = useRef<LayerGroup | null>(null)
  const lastViewRef = useRef<string>('')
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
        zoomControl: true,
        attributionControl: false,
      })

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map)

      map.on('click', (ev) => {
        if (onCenterRef.current) {
          onCenterRef.current(Number(ev.latlng.lat.toFixed(6)), Number(ev.latlng.lng.toFixed(6)))
        }
      })

      layerRef.current = L.layerGroup().addTo(map)
      mapRef.current = map
      setTimeout(() => map.invalidateSize(), 120)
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
      const zoom = radiusKm <= 1.5 ? 14 : radiusKm >= 10 ? 11 : 13
      const viewKey = `${centerLat.toFixed(5)}_${centerLon.toFixed(5)}_${zoom}`
      if (lastViewRef.current !== viewKey) {
        map.setView([centerLat, centerLon], zoom, { animate: true })
        lastViewRef.current = viewKey
      }

      // Subtle dashed circle
      if (radiusKm > 0) {
        L.circle([centerLat, centerLon], {
          radius: radiusKm * 1000,
          color: '#b91c1c',
          weight: 1.5,
          opacity: 0.75,
          fillColor: '#b91c1c',
          fillOpacity: 0.06,
          dashArray: '6 5',
        }).addTo(layer)
      }

      if (onCenterRef.current) {
        L.circleMarker([centerLat, centerLon], {
          radius: 5,
          color: '#b91c1c',
          weight: 2,
          fillColor: '#b91c1c',
          fillOpacity: 0.35,
        }).addTo(layer)
      }

      const callsByUid = new Map<string, CallDoc>()
      calls.forEach((c) => callsByUid.set(c.citizenUid, c))

      for (const citizen of citizens) {
        const call = callsByUid.get(citizen.uid)
        const color = statusColor(call?.status)
        const haloColor = call?.status === 'help' ? '#b91c1c' : call?.status === 'safe' ? '#059669' : '#0f172a'
        // Subtle outer halo like reference map
        L.circleMarker([citizen.lat, citizen.lon], {
          radius: 13,
          color: haloColor,
          weight: 0,
          fillColor: haloColor,
          fillOpacity: 0.14,
        }).addTo(layer)

        const marker = L.circleMarker([citizen.lat, citizen.lon], {
          radius: call?.status === 'help' ? 7 : 6,
          color: '#ffffff',
          weight: 2.5,
          fillColor: color,
          fillOpacity: 1,
        })

        const statusLabel = call ? call.status.replace(/_/g, ' ').toUpperCase() : 'LIVE LOCATION'
        marker.bindTooltip(`${citizen.name} · ${citizen.cityDisplay.split(',')[0]}`, {
          direction: 'top',
          offset: [0, -10],
        })
        marker.bindPopup(`
          <div style="font-size:12px;min-width:190px;color:#0f172a;line-height:1.45;">
            <strong>${citizen.name}</strong><br/>
            <span style="color:#475569;">${citizen.cityDisplay}</span><br/>
            <span style="color:#94a3b8;font-family:monospace;font-size:11px;">${citizen.lat.toFixed(5)}, ${citizen.lon.toFixed(5)}</span><br/>
            <span style="display:inline-block;margin:4px 0;padding:1px 7px;border-radius:4px;background:${color};color:#fff;font-size:10px;font-weight:700;">${statusLabel}</span>
            ${call?.englishTranslation ? `<br/><i style="color:#334155;">"${call.englishTranslation}"</i>` : ''}
          </div>
        `)
        marker.addTo(layer)
      }
    }
    sync()
  }, [centerLat, centerLon, cityDisplay, radiusKm, citizens, calls])

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      {/* Header matching reference */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
        <h3 className="text-[14px] font-semibold text-slate-900">
          {headerTitle || cityDisplay}
        </h3>
        <span className="font-mono text-xs text-slate-500 tabular-nums">
          {centerLat.toFixed(4)}, {centerLon.toFixed(4)}
        </span>
      </div>

      {/* Map canvas */}
      <div className="relative flex-1">
        <div ref={containerRef} className={`${heightClass} w-full`} />
        {areaBadge && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-[400] inline-flex items-center gap-1.5 rounded-md border border-slate-200/90 bg-white/95 px-2.5 py-1 text-xs font-medium text-slate-800 shadow-xs backdrop-blur-xs">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            {areaBadge}
          </div>
        )}
      </div>

      {/* Clean subtle footer */}
      {showFooter && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-2.5 text-[11.5px] text-slate-500">
          <span>{interactiveHint || 'Live GPS pin synced with city dispatch'}</span>
          <span className="font-mono text-[11px] text-slate-400">&copy; OpenStreetMap contributors</span>
        </div>
      )}
    </div>
  )
}
