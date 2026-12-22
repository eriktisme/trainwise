'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { PAGES } from './pages'

export const TopBar = () => {
  const current = usePathname()
  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-6">
        <span className="text-sm font-semibold">TrainWise console</span>
        <nav className="flex gap-1" aria-label="Pages">
          {PAGES.map(({ path, label }) => (
            <Link
              key={path}
              href={path}
              aria-current={path === current ? 'page' : undefined}
              className="rounded-md px-3 py-1.5 text-sm text-muted hover:bg-surface hover:text-foreground aria-[current=page]:bg-surface aria-[current=page]:font-medium aria-[current=page]:text-foreground"
            >
              {label}
            </Link>
          ))}
        </nav>
        <input
          type="search"
          disabled
          placeholder="Email, Athlete id or ticket"
          aria-label="Find an Athlete (not built yet)"
          className="ml-auto w-72 rounded-md border border-border bg-surface px-3 py-1.5 text-sm placeholder:text-muted disabled:cursor-not-allowed"
        />
        <span className="rounded-full border border-border px-3 py-1 text-xs text-muted">
          Owner
        </span>
      </div>
    </header>
  )
}
