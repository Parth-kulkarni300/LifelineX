'use client'

import { useEffect, useRef } from 'react'
import type { Map as LeafletMap, LayerGroup } from 'leaflet'
import { CallDoc, UserProfile } from '@/lib/types'

function statusColor(status?: string): string {
  if (status === 'help') return '#ef4444'
  if (status === 'no_answer') return '#f59e0b'
  if (status === 'safe') return '#10b981'
  if (status === 'calling') return '#38bdf8'
  return '#94a3b8'
}

export function LeafletZoneMap({
  centerLat,
  centerLon,
  cityDisplay,
  radiusKm,
  citizens,
  calls,
}: {
  centerLat: number
  centerLon: number
  cityDisplay: string
  radiusKm: number
  citizens: UserProfile[]
  calls: CallDoc[]
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const layerRef = useRef<LayerGroup | null>(null)

  useEffect(() => {
    let active = true
    const init = async () => {
      if (!containerRef.current || mapRef.current) return
      const L = (await import('leaflet')).default
      if (!active || !containerRef.current) return

      const map = L.map(containerRef.current, {
        center: [centerLat, centerLon],
        zoom: 13,
        zoomControl: true,
        attributionControl: true,
      })

      L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; OpenStreetMap &copy; CARTO',
        subdomains: 'abcd',
        maxZoom: 19,
      }).addTo(map)

      layerRef.current = L.layerGroup().addTo(map)
      mapRef.current = map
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

  // Re-center and draw geofence + live citizen/call pins
  useEffect(() => {
    const sync = async () => {
      const map = mapRef.current
      const layer = layerRef.current
      if (!map || !layer) return
      const L = (await import('leaflet')).default

      layer.clearLayers()
      map.setView([centerLat, centerLon], 13, { animate: true })

      // 3 km authority geofence circle
      L.circle([centerLat, centerLon], {
        radius: radiusKm * 1000,
        color: '#38bdf8',
        weight: 2,
        opacity: 0.7,
        fillColor: '#0ea5e9',
        fillOpacity: 0.08,
        dashArray: '6 6',
      }).addTo(layer)

      // Authority HQ pin
      L.circleMarker([centerLat, centerLon], {
        radius: 8,
        color: '#ffffff',
        weight: 2,
        fillColor: '#0284c7',
        fillOpacity: 1,
      })
        .bindPopup(`<div style="font-size:12px;"><strong>Command HQ</strong><br/>${cityDisplay}<br/>Radius: ${radiusKm} km</div>`)
        .addTo(layer)

      const callsByUid = new Map<string, CallDoc>()
      calls.forEach((c) => callsByUid.set(c.citizenUid, c))

      for (const citizen of citizens) {
        const call = callsByUid.get(citizen.uid)
        const color = statusColor(call?.status)
        const radius = call?.status === 'help' ? 11 : call ? 9 : 7

        const marker = L.circleMarker([citizen.lat, citizen.lon], {
          radius,
          color: '#0f172a',
          weight: 2,
          fillColor: color,
          fillOpacity: 0.95,
        })

        const statusLabel = call ? call.status.replace(/_/g, ' ').toUpperCase() : 'REGISTERED (STANDBY)'
        const tagsStr = citizen.tags.length ? citizen.tags.join(', ').replace(/_/g, ' ') : 'None'
        const popupHtml = `
          <div style="font-size:12px; min-width:190px; color:#0f172a;">
            <strong style="font-size:13px;">${citizen.name}</strong><br/>
            <span style="display:inline-block;margin:4px 0;padding:2px 6px;border-radius:6px;background:${color};color:#fff;font-size:10px;font-weight:700;">
              ${statusLabel}
            </span><br/>
            <b>Language:</b> ${citizen.language.toUpperCase()}<br/>
            <b>Tags:</b> ${tagsStr}
            ${call?.priorityScore ? `<br/><b>AI Priority:</b> ${call.priorityScore}/100` : ''}
            ${call?.englishTranslation ? `<br/><i>"${call.englishTranslation}"</i>` : ''}
            ${call?.triage?.reasoning ? `<br/><span style="color:#475569;font-size:11px;">${call.triage.reasoning}</span>` : ''}
          </div>
        `
        marker.bindPopup(popupHtml)
        marker.addTo(layer)
      }
    }
    sync()
  }, [centerLat, centerLon, cityDisplay, radiusKm, citizens, calls])

  return (
    <div className="glass-card overflow-hidden rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-sky-400">Live OpenStreetMap · City-Scoped</p>
          <p className="text-sm font-bold text-white">{cityDisplay} ({radiusKm.toFixed(1)} km Geofence)</p>
        </div>
        <div className="flex flex-wrap gap-3 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-red-500" />Help</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-amber-400" />No Answer</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-sky-400" />Calling</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />Safe</span>
        </div>
      </div>
      <div ref={containerRef} className="h-[340px] w-full bg-slate-950" />
    </div>
  )
}
