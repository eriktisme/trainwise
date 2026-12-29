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

import type { Opened } from './athletes/[id]/actions'
import type { OpenedTicket as TicketAnswer } from './tickets/[number]/actions'
import { mayLeave } from './unsaved'

export type OpenedAthlete = Extract<Opened, { status: 'opened' }> & {
  /** Tells one opening from the next, so opening the same Athlete again starts their page over. */
  readonly at: number
}

export type OpenedTicket = Extract<TicketAnswer, { status: 'opened' }> & {
  readonly at: number
}

/** What was opened by the press that led to its page, by the page's path. */
type ByPath = Readonly<Record<string, OpenedAthlete | OpenedTicket>>

export const OpenedByPress = createContext<{
  readonly byPath: ByPath
  readonly show: (opened: OpenedAthlete | OpenedTicket) => void
}>({ byPath: {}, show: () => undefined })

export const useOpenedByPress = () => use(OpenedByPress)

/** Carries what a press opened to its page, in memory alone, so its address loaded any other way reads nothing by itself. */
export const OpenedPages = ({ children }: { readonly children: ReactNode }) => {
  const router = useRouter()
  const [byPath, setByPath] = useState<ByPath>({})
  // Going back or forward must ask again, like loading the page.
  useEffect(() => {
    const forget = () => setByPath({})
    window.addEventListener('popstate', forget)
    return () => window.removeEventListener('popstate', forget)
  }, [])
  const show = useCallback(
    (opened: OpenedAthlete | OpenedTicket) => {
      if (!mayLeave()) return
      const path =
        'ticket' in opened
          ? `/tickets/${opened.ticket.number}`
          : `/athletes/${opened.page.athlete.id}`
      setByPath((before) => ({ ...before, [path]: opened }))
      if (window.location.pathname !== path) router.push(path)
    },
    [router]
  )
  const value = useMemo(() => ({ byPath, show }), [byPath, show])
  return <OpenedByPress value={value}>{children}</OpenedByPress>
}
