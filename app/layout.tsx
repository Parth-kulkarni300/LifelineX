import type { Metadata } from 'next'
import { Plus_Jakarta_Sans } from 'next/font/google'
import 'leaflet/dist/leaflet.css'
import './globals.css'

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  weight: ['400', '500', '600', '700', '800'],
})

export const metadata: Metadata = {
  title: 'LifelineX — Proactive AI Emergency Check-In Platform',
  description:
    'When authorities send an alert, nobody knows who is safe. LifelineX calls every citizen inside the affected area in their own language and shows responders who needs help.',
  manifest: '/manifest.json',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={jakarta.variable}>
      <body className="antialiased selection:bg-rose-100 selection:text-rose-900">{children}</body>
    </html>
  )
}
