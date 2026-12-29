'use client'

import type { ConsoleAthlete } from '@repo/contracts'
import { Badge } from '@repo/ui/components/badge'
import { useRef, useState, useTransition } from 'react'

import { openAthlete } from '../app/athletes/[id]/actions'
import { useFromSearch } from '../app/athletes/[id]/opened-athletes'
import { formatDay } from '../audit/time'

/** The Athlete a search found. Pressing it opens them for the reason in `asked`, the form that search sent. */
export const FoundAthlete = ({
  athlete,
  asked,
}: {
  readonly athlete: ConsoleAthlete
  readonly asked: FormData
}) => {
  const { show } = useFromSearch()
  const link = useRef<HTMLAnchorElement>(null)
  // A ref, since a second press can come before React renders the first.
  const pressed = useRef(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [opening, start] = useTransition()
  const open = () => {
    if (pressed.current) return
    pressed.current = true
    setFailed(null)
    start(async () => {
      const opened = await openAthlete(athlete.id, null, asked).catch(
        () => null
      )
      pressed.current = false
      // The operator has moved on to another search or page.
      if (link.current === null) return
      if (opened?.status === 'opened')
        show({ ...opened, at: performance.now() })
      else
        setFailed(
          opened?.status === 'not found'
            ? 'This Athlete no longer exists.'
            : 'The Athlete could not be opened. Try again; the fault is in the logs.'
        )
    })
  }
  return (
    <>
      <a
        ref={link}
        href={`/athletes/${athlete.id}`}
        aria-disabled={opening}
        onClick={(event) => {
          // A new tab or window loads the page, which asks why.
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
            return
          event.preventDefault()
          open()
        }}
        className="-m-2 block rounded-lg p-2 outline-none hover:bg-surface focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="flex items-center gap-2">
          <span className="font-medium text-primary">
            {opening ? 'Opening the Athlete' : 'Open the Athlete'}
          </span>
          {athlete.synthetic && <Badge variant="secondary">Synthetic</Badge>}
        </span>
        <span className="mt-1 block text-muted">
          Signed up {formatDay(athlete.signedUpAt)}
        </span>
        <span className="mt-1 block font-mono text-xs text-muted">
          {athlete.id}
        </span>
      </a>
      {failed !== null && <p className="mt-4 text-pretty">{failed}</p>}
    </>
  )
}
