'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import { PAGES } from './pages'

export const TopBar = () => {
  const current = usePathname()
  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-6">
        <span className="text-sm font-semibold">TrainWise console</span>
        <nav className="flex gap-1" aria-label="Pages">
          {PAGES.map(({ path, label }) => {
            const here = path === current
            return (
              <Button
                key={path}
                asChild
                variant={here ? 'secondary' : 'ghost'}
                size="sm"
                className={here ? undefined : 'text-muted'}
              >
                <Link href={path} aria-current={here ? 'page' : undefined}>
                  {label}
                </Link>
              </Button>
            )
          })}
        </nav>
        <Input
          type="search"
          disabled
          placeholder="Email, Athlete id or ticket"
          aria-label="Find an Athlete (not built yet)"
          className="ml-auto w-72"
        />
        <Badge variant="outline" className="text-muted">
          Owner
        </Badge>
      </div>
    </header>
  )
}
