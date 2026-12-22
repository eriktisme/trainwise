import { Badge } from '@repo/ui/components/badge'
import { Button } from '@repo/ui/components/button'
import { Input } from '@repo/ui/components/input'

import { PAGES } from './pages'

/** The bar over every page; `current` is the path of the page it sits on, passed in because `pnpm boundaries` refuses `next/*`, which vinext provides without the `next` package. */
export const TopBar = ({ current }: { readonly current?: string }) => {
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
                <a href={path} aria-current={here ? 'page' : undefined}>
                  {label}
                </a>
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
