'use client'

import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useRouter } from 'vinext/shims/navigation'

import type { Opened } from './actions'

export type OpenedAthlete = Extract<Opened, { status: 'opened' }> & {
  /** Tells one opening from the next, so opening the same Athlete again starts their page over. */
  readonly at: number
}

type ById = Readonly<Record<string, OpenedAthlete>>

/** What the search opened, by Athlete id. */
export const FromSearch = createContext<{
  readonly byId: ById
  readonly show: (opened: OpenedAthlete) => void
}>({ byId: {}, show: () => undefined })

export const useFromSearch = () => use(FromSearch)

/** Carries an Athlete the search opened to their page, in memory alone, so their address loaded any other way asks why. */
export const OpenedAthletes = ({
  children,
}: {
  readonly children: ReactNode
}) => {
  const router = useRouter()
  const [byId, setById] = useState<ById>({})
  // Going back or forward must ask again, like loading the page.
  useEffect(() => {
    const forget = () => setById({})
    window.addEventListener('popstate', forget)
    return () => window.removeEventListener('popstate', forget)
  }, [])
  const show = useCallback(
    (opened: OpenedAthlete) => {
      const { id } = opened.page.athlete
      setById((before) => ({ ...before, [id]: opened }))
      const path = `/athletes/${id}`
      if (window.location.pathname !== path) router.push(path)
    },
    [router]
  )
  const value = useMemo(() => ({ byId, show }), [byId, show])
  return <FromSearch value={value}>{children}</FromSearch>
}
