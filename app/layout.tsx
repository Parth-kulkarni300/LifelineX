import type { Metadata } from 'next'
import 'leaflet/dist/leaflet.css'
import './globals.css'

export const metadata: Metadata = {
  title: 'LifelineX — Proactive AI Emergency Check-In Agent',
  description: '911 waits for you to call. We call you first. Multi-hazard AI safety check-in calls for floods, heatwaves, storms, wildfire smoke, and elderly wellness.',
  manifest: '/manifest.json',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  )
}
