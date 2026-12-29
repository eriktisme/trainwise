'use client'

import type { ConsoleAthlete } from '@repo/contracts'
import { Badge } from '@repo/ui/components/badge'

import { openAthlete } from '../app/athletes/[id]/actions'
import { useOpenedByPress } from '../app/opened'
import { usePress } from '../app/press'
import { formatDay } from '../audit/time'

/** The Athlete a search found. Pressing it opens them for the reason in `asked`, the form that search sent. */
export const FoundAthlete = ({
  athlete,
  asked,
}: {
  readonly athlete: ConsoleAthlete
  readonly asked: FormData
}) => {
  const { show } = useOpenedByPress()
  const { opening, failed, link } = usePress(async (stillHere) => {
    const opened = await openAthlete(athlete.id, null, asked).catch(() => null)
    if (opened?.status === 'opened') {
      if (stillHere()) show({ ...opened, at: performance.now() })
      return null
    }
    return opened?.status === 'not found'
      ? 'This Athlete no longer exists.'
      : 'The Athlete could not be opened. Try again; the fault is in the logs.'
  })
  return (
    <>
      <a
        {...link}
        href={`/athletes/${athlete.id}`}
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
