'use client'

import { useEffect, useRef, useState } from 'react'
import type { Map as LeafletMap, LayerGroup } from 'leaflet'
import { Map as MapIcon } from 'lucide-react'
import { CampaignDoc } from '@/lib/types'
import { haversineKm } from '@/lib/geo'
import { HAZARD_META } from '@/lib/i18n'

export function CitizenSituationMap({
  userLat,
  userLon,
  userAreaLabel,
  campaign,
  sosActive = false,
}: {
  userLat: number
  userLon: number
  userAreaLabel: string
  cityLabel?: string
  campaign: CampaignDoc | null
  nearbyPlaces?: unknown[]
  sosActive?: boolean
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const layerRef = useRef<LayerGroup | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const coordsRef = useRef({ lat: userLat, lon: userLon })
  const hasCampaignRef = useRef(Boolean(campaign))
  coordsRef.current = { lat: userLat, lon: userLon }
  hasCampaignRef.current = Boolean(campaign)

  useEffect(() => {
    let active = true
    const init = async () => {
      if (!containerRef.current || mapRef.current) return
      const L = (await import('leaflet')).default
      if (!active || !containerRef.current) return

      const map = L.map(containerRef.current, {
        center: [userLat, userLon],
        zoom: 14,
        zoomControl: false,
        attributionControl: false,
      })

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map)

      // Dedicated high-z pane so the citizen blue pin & epicenter are ALWAYS visible above tiles/circles
      const pinPane = map.createPane('lifelinexPins')
      pinPane.style.zIndex = '650'

      L.control.zoom({ position: 'bottomright' }).addTo(map)
      layerRef.current = L.layerGroup().addTo(map)
      mapRef.current = map
      setMapReady(true)

      setTimeout(() => {
        if (!mapRef.current) return
        mapRef.current.invalidateSize()
        mapRef.current.setView([userLat, userLon], 14, { animate: false })
      }, 150)

      // Keep blue pin properly centered when mobile viewport/address bar resizes
      let lastW = containerRef.current.clientWidth
      let lastH = containerRef.current.clientHeight
      const ro = new ResizeObserver(() => {
        if (!mapRef.current || !containerRef.current) return
        const w = containerRef.current.clientWidth
        const h = containerRef.current.clientHeight
        mapRef.current.invalidateSize({ animate: false })
        if (!hasCampaignRef.current && (Math.abs(w - lastW) > 40 || Math.abs(h - lastH) > 40)) {
          const { lat, lon } = coordsRef.current
          if (Number.isFinite(lat) && Number.isFinite(lon)) {
            mapRef.current.setView([lat, lon], 14, { animate: false })
          }
        }
        lastW = w
        lastH = h
      })
      ro.observe(containerRef.current)
      ;(map as unknown as { _lxRo?: ResizeObserver })._lxRo = ro
    }
    init()

    return () => {
      active = false
      if (mapRef.current) {
        ;(mapRef.current as unknown as { _lxRo?: ResizeObserver })._lxRo?.disconnect()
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

      const hasCoords = Number.isFinite(userLat) && Number.isFinite(userLon)
      if (!hasCoords) return

      // When authority launches an active alert: show ONLY the blue citizen pin + red epicenter + authority radius
      if (campaign && Number.isFinite(campaign.lat) && Number.isFinite(campaign.lon)) {
        const radiusM = (campaign.radiusKm || 3) * 1000
        L.circle([campaign.lat, campaign.lon], {
          radius: radiusM,
          color: '#dc2626',
          weight: 2.25,
          opacity: 0.9,
          fillColor: '#dc2626',
          fillOpacity: 0.1,
        }).addTo(layer)

        const distKm = haversineKm(userLat, userLon, campaign.lat, campaign.lon)
        L.polyline(
          [
            [userLat, userLon],
            [campaign.lat, campaign.lon],
          ],
          { color: '#475569', weight: 2, dashArray: '6 5', opacity: 0.85 }
        ).addTo(layer)

        const midLat = (userLat + campaign.lat) / 2
        const midLon = (userLon + campaign.lon) / 2
        L.marker([midLat, midLon], {
          interactive: false,
          pane: 'lifelinexPins',
          icon: L.divIcon({
            className: 'tactical-tooltip',
            html: `<div style="background:#fff;border:1px solid #cbd5e1;color:#0f172a;font-family:ui-monospace,monospace;font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:999px;white-space:nowrap;box-shadow:0 2px 6px rgba(15,23,42,0.12);transform:translate(-50%,-50%);">${distKm.toFixed(1)} km</div>`,
            iconSize: [0, 0],
          }),
        }).addTo(layer)

        // Red epicenter marker
        const hazardTitle = campaign.customReason
          ? campaign.customReason.slice(0, 26)
          : `${HAZARD_META[campaign.hazard]?.short || 'Hazard'} Epicenter`
        L.marker([campaign.lat, campaign.lon], {
          pane: 'lifelinexPins',
          icon: L.divIcon({
            className: 'tactical-tooltip',
            html: `
              <div style="position:relative;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;">
                <div style="position:relative;width:30px;height:30px;display:flex;align-items:center;justify-content:center;">
                  <span style="position:absolute;inset:0;border-radius:999px;background:rgba(220,38,38,0.22);"></span>
                  <span style="width:16px;height:16px;border-radius:999px;background:#dc2626;border:3px solid #fff;box-shadow:0 3px 10px rgba(220,38,38,0.45);"></span>
                </div>
                <div style="margin-top:4px;background:#dc2626;color:#fff;font-size:10px;font-weight:700;padding:2px 8px;border-radius:6px;white-space:nowrap;box-shadow:0 3px 10px rgba(220,38,38,0.3);">${hazardTitle}</div>
              </div>
            `,
            iconSize: [0, 0],
          }),
        }).addTo(layer)

        const bounds = L.latLngBounds([
          [userLat, userLon],
          [campaign.lat, campaign.lon],
        ]).pad(0.45)
        map.invalidateSize()
        map.fitBounds(bounds, { maxZoom: 14, animate: true })
      } else {
        map.invalidateSize()
        map.setView([userLat, userLon], 14, { animate: true })
      }

      // Glowing blue citizen "You · Live GPS" pin (turns crimson only if citizen triggered SOS)
      const dotColor = sosActive ? '#dc2626' : '#2563eb'
      const outerRgba = sosActive ? 'rgba(220,38,38,0.16)' : 'rgba(59,130,246,0.18)'
      const midRgba = sosActive ? 'rgba(220,38,38,0.30)' : 'rgba(59,130,246,0.32)'
      const labelText = sosActive ? 'SOS Active' : 'You · Live GPS'
      const shortArea = (userAreaLabel || '').split(',')[0]

      L.marker([userLat, userLon], {
        pane: 'lifelinexPins',
        icon: L.divIcon({
          className: 'tactical-tooltip',
          html: `
            <div style="position:relative;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;">
              <div style="position:relative;width:72px;height:72px;display:flex;align-items:center;justify-content:center;">
                <span style="position:absolute;inset:0;border-radius:999px;background:${outerRgba};"></span>
                <span style="position:absolute;inset:15px;border-radius:999px;background:${midRgba};"></span>
                <span style="position:relative;width:18px;height:18px;border-radius:999px;background:${dotColor};border:3px solid #fff;box-shadow:0 4px 12px rgba(37,99,235,0.45);"></span>
              </div>
              <div style="margin-top:-12px;background:#fff;border:1px solid #e2e8f0;color:#0f172a;font-size:10.5px;font-weight:700;padding:2px 9px;border-radius:999px;white-space:nowrap;box-shadow:0 4px 12px rgba(15,23,42,0.12);">${labelText}</div>
            </div>
          `,
          iconSize: [0, 0],
        }),
      })
        .bindPopup(`<div style="font-size:12px;color:#0f172a;"><strong>${labelText}</strong><br/>${shortArea}<br/><span style="font-family:monospace;color:#64748b;">${userLat.toFixed(5)}, ${userLon.toFixed(5)}</span></div>`)
        .addTo(layer)
    }
    if (mapReady) sync()
  }, [mapReady, userLat, userLon, userAreaLabel, campaign, sosActive])

  return (
    <div className="relative isolate z-0 h-full w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
      <div ref={containerRef} className="h-full min-h-[320px] w-full sm:min-h-[420px]" />
      <div className="pointer-events-none absolute bottom-3.5 left-3.5 z-[700] inline-flex items-center gap-2 rounded-lg border border-slate-200/90 bg-white/95 px-3 py-1.5 shadow-sm backdrop-blur-xs">
        <MapIcon className="h-3.5 w-3.5 text-slate-600" />
        <span className="text-[11px] font-semibold text-slate-800">
          {campaign ? `Active Alert · ${campaign.radiusKm} km Radius` : 'Map View: Local Area'}
        </span>
      </div>
    </div>
  )
}
