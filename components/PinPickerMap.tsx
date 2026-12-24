'use client'

import { useEffect, useRef } from 'react'
import type { Map as LeafletMap, LayerGroup } from 'leaflet'

export function PinPickerMap({
  lat,
  lon,
  onPick,
  heightClass = 'h-[190px]',
}: {
  lat: number
  lon: number
  onPick: (lat: number, lon: number) => void
  heightClass?: string
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const layerRef = useRef<LayerGroup | null>(null)
  const onPickRef = useRef(onPick)
  onPickRef.current = onPick

  useEffect(() => {
    let active = true
    const init = async () => {
      if (!containerRef.current || mapRef.current) return
      const L = (await import('leaflet')).default
      if (!active || !containerRef.current) return

      const map = L.map(containerRef.current, {
        center: [lat, lon],
        zoom: 14,
        zoomControl: true,
        attributionControl: false,
      })

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map)

      map.on('click', (ev) => {
        onPickRef.current(Number(ev.latlng.lat.toFixed(6)), Number(ev.latlng.lng.toFixed(6)))
      })

      layerRef.current = L.layerGroup().addTo(map)
      mapRef.current = map
      // Ensure tiles render cleanly inside modals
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
      map.setView([lat, lon], Math.max(map.getZoom(), 13), { animate: true })
      L.circleMarker([lat, lon], {
        radius: 9,
        color: '#ffffff',
        weight: 3,
        fillColor: '#dc2626',
        fillOpacity: 1,
      }).addTo(layer)
    }
    sync()
  }, [lat, lon])

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
      <div ref={containerRef} className={`${heightClass} w-full cursor-crosshair`} />
    </div>
  )
}
