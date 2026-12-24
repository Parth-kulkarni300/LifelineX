'use client'

import { ReactNode, useState } from 'react'
import { LogOut, Menu, Radio, X } from 'lucide-react'

export interface SidebarItem {
  id: string
  label: string
  icon: ReactNode
  badge?: number
  badgeTone?: 'danger' | 'neutral'
}

export function AppShell({
  roleLabel,
  userName,
  userSubtitle,
  cityLabel,
  items,
  activeId,
  onSelect,
  onSignOut,
  headerTitle,
  headerSubtitle,
  headerActions,
  sidebarFooter,
  accentTone = 'emerald',
  children,
}: {
  roleLabel: string
  userName: string
  userSubtitle: string
  cityLabel: string
  items: SidebarItem[]
  activeId: string
  onSelect: (id: string) => void
  onSignOut: () => void
  headerTitle: string
  headerSubtitle?: string
  headerActions?: ReactNode
  sidebarFooter?: ReactNode
  accentTone?: 'emerald' | 'crimson'
  children: ReactNode
}) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const initials = (userName || 'LX')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('')

  const renderSidebar = () => (
    <div className="flex h-full flex-col bg-white">
      {/* Clean brand header matching reference */}
      <div className="flex items-center justify-between px-5 pb-5 pt-5">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#b91c1c] text-white shadow-xs">
            <Radio className="h-4.5 w-4.5" />
          </span>
          <div className="leading-tight">
            <div className="text-[15px] font-semibold tracking-tight text-slate-900">LifelineX</div>
            <div className="text-[10px] font-medium uppercase tracking-[0.1em] text-slate-500">
              {roleLabel}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="grid h-8 w-8 cursor-pointer place-items-center rounded-md text-slate-500 hover:bg-slate-100 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Minimal clean navigation */}
      <nav className="mt-1 flex-1 space-y-1 px-3">
        {items.map((item) => {
          const active = item.id === activeId
          const iconActiveCls = accentTone === 'crimson' ? 'text-[#b91c1c]' : 'text-emerald-700'
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id)
                setMobileOpen(false)
              }}
              className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 text-left text-[13.5px] transition ${
                active
                  ? 'bg-slate-100/90 font-semibold text-slate-900'
                  : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span className={active ? iconActiveCls : 'text-slate-400'}>{item.icon}</span>
                <span>{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                    item.badgeTone === 'danger'
                      ? 'bg-red-100 text-red-700'
                      : 'bg-slate-200/75 text-slate-700'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      {/* Optional contextual footer */}
      {sidebarFooter && <div className="px-4 pb-3">{sidebarFooter}</div>}

      {/* Minimal account footer */}
      <div className="border-t border-slate-100 px-4 py-3.5">
        <div className="mb-2 truncate text-[11px] font-medium text-slate-400">{cityLabel}</div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
              {initials}
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-900">{userName}</div>
              <div className="truncate text-[11px] text-slate-500">{userSubtitle}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen">
      {/* Desktop white rail */}
      <aside className="sticky top-0 hidden h-screen w-[236px] shrink-0 border-r border-slate-200/80 bg-white lg:block">
        {renderSidebar()}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 h-full w-[236px] border-r border-slate-200 bg-white shadow-xl">
            {renderSidebar()}
          </aside>
        </div>
      )}

      {/* Content */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        <div className="mx-auto w-full max-w-[1260px] flex-1 px-5 py-6 sm:px-8">
          {/* Open editorial page header (no heavy boxed navbar!) */}
          <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="mt-0.5 grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div>
                <h1 className="text-[26px] font-bold leading-tight tracking-tight text-slate-900">
                  {headerTitle}
                </h1>
                {headerSubtitle && <p className="mt-0.5 text-[13.5px] text-slate-500">{headerSubtitle}</p>}
              </div>
            </div>
            {headerActions && <div className="flex flex-wrap items-center gap-2 pt-1">{headerActions}</div>}
          </header>

          <main>{children}</main>
        </div>
      </div>
    </div>
  )
}
