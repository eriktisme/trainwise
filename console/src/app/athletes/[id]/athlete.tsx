'use client'

import type { AthletePage, AuditWhy } from '@repo/contracts'
import { Badge } from '@repo/ui/components/badge'
import { Button } from '@repo/ui/components/button'
import { useActionState } from 'react'

import { ReasonPicker } from '../../../audit/reason-picker'
import { formatDay } from '../../../audit/time'
import { whyWords } from '../../../audit/words'
import { useOpenedByPress } from '../../opened'
import { openAthlete } from './actions'
import { ChecksAndActions } from './do-again/do-again'
import { AthleteTabs } from './tabs/athlete-tabs'

/** One Athlete, shown only once the operator says why, here or in the search that found them. */
export const Athlete = ({ id }: { readonly id: string }) => {
  const pressed = useOpenedByPress().byPath[`/athletes/${id}`]
  const [opened, open, opening] = useActionState(
    openAthlete.bind(null, id),
    null
  )
  if (pressed !== undefined && 'page' in pressed)
    return <Opened key={pressed.at} page={pressed.page} why={pressed.why} />
  if (opened?.status === 'opened')
    return <Opened page={opened.page} why={opened.why} />
  return (
    <>
      <h1 className="text-xl font-semibold">Open an Athlete</h1>
      <p className="mt-2 font-mono text-sm text-muted">{id}</p>
      <form action={open} className="mt-6 flex flex-col items-start gap-6">
        <ReasonPicker />
        <Button type="submit" disabled={opening}>
          {opening ? 'Opening' : 'Open'}
        </Button>
        <p role="status" className="text-sm empty:hidden">
          {opened?.status === 'not found' && 'No Athlete has this id.'}
          {opened?.status === 'no reason' && 'Choose a reason first.'}
        </p>
      </form>
    </>
  )
}

const focus = (heading: HTMLElement | null) => heading?.focus()

/** An Athlete's page, on its own or beside a ticket, where the ticket has the first heading. */
export const Opened = ({
  page: { athlete, checks },
  why,
  Heading = 'h1',
}: {
  readonly page: AthletePage
  readonly why: AuditWhy
  readonly Heading?: 'h1' | 'h2'
}) => (
  <>
    <div className="flex items-center gap-2">
      {/* What was pressed is gone, so the keyboard and a screen reader go on from here. */}
      <Heading
        ref={focus}
        tabIndex={-1}
        className="mr-1 text-xl font-semibold outline-none"
      >
        Athlete
      </Heading>
      {athlete.synthetic && <Badge variant="secondary">Synthetic</Badge>}
      {'on' in checks.coach && (
        <Badge variant="secondary">
          {checks.coach.on ? 'Coach on' : 'Coach off'}
        </Badge>
      )}
    </div>
    <dl className="mt-4 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-8 gap-y-2 text-sm">
      <dt className="text-muted">Athlete id</dt>
      <dd className="font-mono">{athlete.id}</dd>
      <dt className="text-muted">Signed up</dt>
      <dd>{formatDay(athlete.signedUpAt)}</dd>
      <dt className="text-muted">Opened for</dt>
      <dd>{whyWords(why)}</dd>
    </dl>
    <div className="mt-10">
      <ChecksAndActions
        look={{ athleteId: athlete.id, why }}
        opened={checks}
        synthetic={athlete.synthetic}
      />
    </div>
    <div className="mt-12">
      <AthleteTabs look={{ athleteId: athlete.id, why }} />
    </div>
  </>
)
