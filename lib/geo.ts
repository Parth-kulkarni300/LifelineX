export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function compassBearing(lat1: number, lon1: number, lat2: number, lon2: number): string {
  const toRad = (d: number) => (d * Math.PI) / 180
  const p1 = toRad(lat1)
  const p2 = toRad(lat2)
  const dl = toRad(lon2 - lon1)
  const x = Math.sin(dl) * Math.cos(p2)
  const y = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)
  const deg = ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  return dirs[Math.floor((deg + 22.5) / 45) % 8]
}

export function offsetCoords(lat: number, lon: number, distKm: number, bearingDeg: number): { lat: number; lon: number } {
  const R = 6371
  const brng = (bearingDeg * Math.PI) / 180
  const p1 = (lat * Math.PI) / 180
  const l1 = (lon * Math.PI) / 180
  const d = distKm / R
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(brng))
  const l2 = l1 + Math.atan2(Math.sin(brng) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2))
  return {
    lat: Number(((p2 * 180) / Math.PI).toFixed(6)),
    lon: Number(((l2 * 180) / Math.PI).toFixed(6)),
  }
}

export function inferEmergencyNumber(countryOrCity: string): string {
  const s = (countryOrCity || '').toLowerCase()
  if (s.includes('india') || s.includes('pune') || s.includes('mumbai') || s.includes('delhi') || s.includes('bengaluru')) return '112'
  if (s.includes('united kingdom') || s.includes('uk') || s.includes('london')) return '999'
  if (s.includes('australia') || s.includes('sydney')) return '000'
  if (s.includes('united states') || s.includes('usa') || s.includes('canada')) return '911'
  return '112'
}
