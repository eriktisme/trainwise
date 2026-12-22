import { useEffect, useState, type MouseEvent } from 'react'

import { pageAt, PAGES } from './pages'

const usePath = () => {
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const go = (to: string) => (event: MouseEvent) => {
    event.preventDefault()
    window.history.pushState(null, '', to)
    setPath(to)
  }
  return { path, go }
}

export const App = () => {
  const { path, go } = usePath()
  const page = pageAt(path)
  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-6">
          <span className="text-sm font-semibold">TrainWise console</span>
          <nav className="flex gap-1" aria-label="Pages">
            {PAGES.map(({ path: to, label }) => (
              <a
                key={to}
                href={to}
                onClick={go(to)}
                aria-current={to === path ? 'page' : undefined}
                className="rounded-md px-3 py-1.5 text-sm text-muted hover:bg-surface hover:text-foreground aria-[current=page]:bg-surface aria-[current=page]:font-medium aria-[current=page]:text-foreground"
              >
                {label}
              </a>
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
      <main className="mx-auto max-w-6xl px-6 py-10">
        <h1 className="text-xl font-semibold">
          {page?.label ?? 'No such page'}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {page === undefined
            ? 'The console has no page at this address.'
            : 'Not built yet.'}
        </p>
      </main>
    </div>
  )
}
