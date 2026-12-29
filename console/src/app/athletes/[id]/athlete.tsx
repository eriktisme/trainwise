'use client'

import type { AthletePage, AuditWhy } from '@repo/contracts'
import { Badge } from '@repo/ui/components/badge'
import { Button } from '@repo/ui/components/button'
import { useActionState } from 'react'

import { ReasonPicker } from '../../../audit/reason-picker'
import { formatDay } from '../../../audit/time'
import { whyWords } from '../../../audit/words'
import { openAthlete } from './actions'
import { ChecksAndActions } from './do-again/do-again'
import { AthleteTabs } from './tabs/athlete-tabs'

/** One Athlete, shown only once the operator says why. */
export const Athlete = ({
  id,
  answering,
}: {
  readonly id: string
  /** The ticket this Athlete is shown beside, filled in as the reason. */
  readonly answering?: number
}) => {
  const Heading = answering === undefined ? 'h1' : 'h2'
  const [opened, open, opening] = useActionState(
    openAthlete.bind(null, id),
    null
  )
  if (opened?.status === 'opened')
    return <Opened page={opened.page} why={opened.why} Heading={Heading} />
  return (
    <>
      <Heading className="text-xl font-semibold">Open an Athlete</Heading>
      <p className="mt-2 font-mono text-sm text-muted">{id}</p>
      <form action={open} className="mt-6 flex flex-col items-start gap-6">
        <ReasonPicker answering={answering} />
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

const Opened = ({
  page: { athlete, checks },
  why,
  Heading,
}: {
  readonly page: AthletePage
  readonly why: AuditWhy
  readonly Heading: 'h1' | 'h2'
}) => (
  <>
    <div className="flex items-center gap-2">
      <Heading className="mr-1 text-xl font-semibold">Athlete</Heading>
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
