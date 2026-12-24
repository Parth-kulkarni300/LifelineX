'use client'

import { useEffect, useRef } from 'react'
import type { Map as LeafletMap, LayerGroup } from 'leaflet'
import { CallDoc, UserProfile } from '@/lib/types'

function statusColor(status?: string): string {
  if (status === 'help') return '#e11d48'
  if (status === 'no_answer') return '#d97706'
  if (status === 'safe') return '#059669'
  if (status === 'calling') return '#0284c7'
  return '#475569'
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
  heightClass = 'h-[400px]',
}: {
  centerLat: number
  centerLon: number
  cityDisplay: string
  radiusKm: number
  citizens: UserProfile[]
  calls: CallDoc[]
  onCenterChange?: (lat: number, lon: number) => void
  interactiveHint?: string
  heightClass?: string
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const layerRef = useRef<LayerGroup | null>(null)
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
        zoom: radiusKm <= 1.5 ? 14 : radiusKm >= 8 ? 11 : 13,
        zoomControl: true,
        attributionControl: true,
      })

      // 100% free standard OpenStreetMap tiles — zero API key required
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map)

      map.on('click', (ev) => {
        if (onCenterRef.current) {
          onCenterRef.current(Number(ev.latlng.lat.toFixed(6)), Number(ev.latlng.lng.toFixed(6)))
        }
      })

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

  useEffect(() => {
    const sync = async () => {
      const map = mapRef.current
      const layer = layerRef.current
      if (!map || !layer) return
      const L = (await import('leaflet')).default

      layer.clearLayers()
      const zoom = radiusKm <= 1.5 ? 14 : radiusKm >= 8 ? 11 : 13
      map.setView([centerLat, centerLon], zoom, { animate: true })

      // Target hazard circle
      L.circle([centerLat, centerLon], {
        radius: radiusKm * 1000,
        color: '#e11d48',
        weight: 2,
        opacity: 0.85,
        fillColor: '#e11d48',
        fillOpacity: 0.1,
        dashArray: '8 6',
      }).addTo(layer)

      // Center pin (hazard center)
      L.circleMarker([centerLat, centerLon], {
        radius: 8,
        color: '#ffffff',
        weight: 3,
        fillColor: '#e11d48',
        fillOpacity: 1,
      })
        .bindPopup(`<div style="font-size:13px;"><strong>Target Zone Center</strong><br/>${cityDisplay}<br/>Radius: ${radiusKm} km</div>`)
        .addTo(layer)

      const callsByUid = new Map<string, CallDoc>()
      calls.forEach((c) => callsByUid.set(c.citizenUid, c))

      for (const citizen of citizens) {
        const call = callsByUid.get(citizen.uid)
        const color = statusColor(call?.status)
        const radius = call?.status === 'help' ? 11 : call ? 9 : 7

        const marker = L.circleMarker([citizen.lat, citizen.lon], {
          radius,
          color: '#ffffff',
          weight: 2.5,
          fillColor: color,
          fillOpacity: 0.95,
        })

        const statusLabel = call ? call.status.replace(/_/g, ' ').toUpperCase() : 'REGISTERED'
        const optTags = citizen.tags?.length ? `<br/><b>Priority info:</b> ${citizen.tags.join(', ').replace(/_/g, ' ')}` : ''
        const popupHtml = `
          <div style="font-size:13px; min-width:200px; color:#0f172a; line-height:1.45;">
            <strong style="font-size:14px;">${citizen.name}</strong><br/>
            <span style="display:inline-block;margin:4px 0;padding:2px 8px;border-radius:999px;background:${color};color:#fff;font-size:11px;font-weight:700;">
              ${statusLabel}
            </span><br/>
            <b>Language:</b> ${citizen.language.toUpperCase()}${optTags}
            ${call?.priorityScore ? `<br/><b>AI Priority:</b> ${call.priorityScore}/100` : ''}
            ${call?.englishTranslation ? `<br/><i style="color:#334155;">"${call.englishTranslation}"</i>` : ''}
          </div>
        `
        marker.bindPopup(popupHtml)
        marker.addTo(layer)
      }
    }
    sync()
  }, [centerLat, centerLon, cityDisplay, radiusKm, citizens, calls])

  return (
    <div className="soft-card overflow-hidden rounded-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">{cityDisplay}</h3>
          <p className="text-xs text-slate-500">
            {interactiveHint || `OpenStreetMap · ${radiusKm} km target area`}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-rose-600" />Needs Help</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" />No Answer</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-sky-600" />Calling</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />Safe</span>
        </div>
      </div>
      <div ref={containerRef} className={`${heightClass} w-full`} />
    </div>
  )
}
