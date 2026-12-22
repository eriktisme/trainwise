'use client'

import {
  type Bounded,
  type ConsoleActivity,
  type ConsoleDelivery,
  type ConsoleProvider,
  type DeliveryTab,
  formatDuration,
} from '@repo/contracts'
import { Badge } from '@repo/ui/components/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@repo/ui/components/table'
import { type ReactNode, use } from 'react'

import { formatDate, formatTime } from '../../../../../audit/time'
import {
  failureWords,
  IMPORT_FAILED,
  notSending,
  PROVIDER_NAMES,
  UNCHECKED,
} from '../../checks/words'
import type { AthleteTab } from '../tab'
import { readDeliveryTab } from './actions'

const Section = ({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}) => (
  <section className="flex flex-col gap-3">
    <h3 className="text-base font-semibold">{title}</h3>
    {children}
  </section>
)

const Note = ({ children }: { readonly children: ReactNode }) => (
  <p className="max-w-2xl text-pretty text-muted">{children}</p>
)

const More = ({ list }: { readonly list: Bounded<unknown> }) =>
  list.more && <Note>Only these {list.rows.length} are shown; more exist.</Note>

const Time = ({ at }: { readonly at: string | null }) =>
  at === null ? (
    <span className="text-muted">None</span>
  ) : (
    <time dateTime={at}>{formatTime(at)}</time>
  )

const State = ({
  connection,
}: {
  readonly connection: ConsoleProvider['connection']
}) => {
  if (connection === null)
    return <span className="text-muted">Not connected</span>
  if (connection.lostAt === null) return 'Working'
  return <Badge variant="destructive">Lost</Badge>
}

const importNote = ({ providers, imported }: DeliveryTab): string | null => {
  const connection = providers.find(
    ({ provider }) => provider === 'intervals.icu'
  )?.connection
  if (imported === 'failed') return IMPORT_FAILED
  if (!connection || connection.lostAt !== null) return null
  if (imported === 'running') return UNCHECKED.importing
  return imported === null ? UNCHECKED['no import'] : null
}

const Connections = ({ tab }: { readonly tab: DeliveryTab }) => {
  const note = importNote(tab)
  return (
    <Section title="Connections">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Provider</TableHead>
            <TableHead>State</TableHead>
            <TableHead>Connected (UTC)</TableHead>
            <TableHead>Lost (UTC)</TableHead>
            <TableHead>Last new Activity stored (UTC)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tab.providers.map(({ provider, connection, newActivityAt }) => (
            <TableRow key={provider}>
              <TableCell>{PROVIDER_NAMES[provider]}</TableCell>
              <TableCell>
                <State connection={connection} />
              </TableCell>
              <TableCell>
                <Time at={connection?.connectedAt ?? null} />
              </TableCell>
              <TableCell>
                <Time at={connection?.lostAt ?? null} />
              </TableCell>
              <TableCell>
                <Time at={newActivityAt} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {note !== null && <Note>{note}</Note>}
      <Note>
        TrainWise does not record when it last heard from a Provider. An Athlete
        who has not trained has no new Activity, so an old time alone is no
        fault.
      </Note>
    </Section>
  )
}

const SPORT_WORDS: Readonly<Record<ConsoleActivity['sport'], string>> = {
  running: 'Run',
  cycling: 'Ride',
  strength: 'Strength',
  mobility: 'Mobility',
}

const ANSWER_WORDS = {
  extra: 'Extra training, by their own answer',
  'not-training': 'Not training, by their own answer',
}

const Matched = ({ match }: { readonly match: ConsoleActivity['match'] }) => {
  if (match === null)
    return (
      <span className="text-muted">No plan that day, or not matched yet</span>
    )
  if ('workoutDate' in match) {
    const workout = `Workout of ${formatDate(match.workoutDate)}`
    return match.status === 'matched' ? workout : `In place of the ${workout}`
  }
  return match.status === 'unmatched' ? (
    <Badge variant="outline">Unmatched Activity</Badge>
  ) : (
    ANSWER_WORDS[match.status]
  )
}

const Activities = ({ list }: { readonly list: Bounded<ConsoleActivity> }) => (
  <Section title="Recent Activities">
    {list.rows.length === 0 ? (
      <Note>No Activity is stored for them.</Note>
    ) : (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Day</TableHead>
            <TableHead>Sport</TableHead>
            <TableHead className="text-right">Duration</TableHead>
            <TableHead className="pl-8">Matched</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.rows.map(({ id, date, sport, durationSeconds, match }) => (
            <TableRow key={id}>
              <TableCell>{formatDate(date)}</TableCell>
              <TableCell>{SPORT_WORDS[sport]}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatDuration(durationSeconds)}
              </TableCell>
              <TableCell className="pl-8">
                <Matched match={match} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    )}
    <More list={list} />
  </Section>
)

const STATUS_WORDS: Readonly<Record<ConsoleDelivery['status'], string>> = {
  sending: 'Being sent',
  sent: 'Sent',
  failed: 'Failed',
  stopped: 'Never finished',
}

const Deliveries = ({
  provider,
  list,
}: {
  readonly provider: ConsoleProvider['provider']
  readonly list: Bounded<ConsoleDelivery>
}) => (
  <>
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Planned for</TableHead>
          <TableHead>What</TableHead>
          <TableHead>Answer</TableHead>
          <TableHead>Last changed (UTC)</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {list.rows.map(
          ({ date, goalEvent, status, failure, wrong, at }, row) => (
            <TableRow key={row}>
              <TableCell>{formatDate(date)}</TableCell>
              <TableCell>{goalEvent ? 'Goal Event' : 'Workout'}</TableCell>
              <TableCell>
                {wrong ? (
                  <Badge variant="destructive">{STATUS_WORDS[status]}</Badge>
                ) : (
                  STATUS_WORDS[status]
                )}
                {failure !== null && (
                  <span className="ml-2">
                    {failureWords(provider, failure)}
                  </span>
                )}
              </TableCell>
              <TableCell>
                <Time at={at} />
              </TableCell>
            </TableRow>
          )
        )}
      </TableBody>
    </Table>
    <More list={list} />
  </>
)

const Sent = ({
  tab,
  provider,
  list,
  title,
  none,
  children,
}: {
  readonly tab: DeliveryTab
  readonly provider: ConsoleProvider['provider']
  readonly list: Bounded<ConsoleDelivery>
  readonly title: string
  readonly none: string
  readonly children: ReactNode
}) => {
  const connection = tab.providers.find(
    (each) => each.provider === provider
  )?.connection
  const stopped = !connection
    ? notSending(provider, 'none')
    : connection.lostAt !== null
      ? notSending(provider, 'lost')
      : null
  return (
    <Section title={title}>
      <Note>{children}</Note>
      {stopped !== null && <p>{stopped}</p>}
      {list.rows.length > 0 ? (
        <Deliveries provider={provider} list={list} />
      ) : (
        stopped === null && <p>{none}</p>
      )}
    </Section>
  )
}

const DeliveryPanel = ({
  read,
}: {
  readonly read: Promise<DeliveryTab | null>
}) => {
  const tab = use(read)
  if (tab === null)
    return <p className="text-muted">This Athlete no longer exists.</p>
  return (
    <div className="flex flex-col gap-10 text-sm">
      <Connections tab={tab} />
      <Activities list={tab.activities} />
      <Sent
        tab={tab}
        provider="intervals.icu"
        list={tab.toIntervals}
        title="Delivery to Intervals.icu"
        none={UNCHECKED['nothing sent']}
      >
        Runs, rides and Goal Events of the next seven days. Delivery ends at
        Intervals.icu: TrainWise cannot see the watch. Intervals.icu passes them
        on only while Upload planned workouts is on in its Garmin settings.
      </Sent>
      <Sent
        tab={tab}
        provider="hevy"
        list={tab.toHevy}
        title="Strength to Hevy"
        none="No strength Workout is on record as sent to Hevy."
      >
        The next two strength Workouts, as routines in Hevy. The check on
        Delivery above does not cover these.
      </Sent>
    </div>
  )
}

/** Where the Athlete's Activities and Workouts stopped, on their way in and out. */
export const deliveryTab: AthleteTab = {
  label: 'Activities and Delivery',
  open: (look) => <DeliveryPanel read={readDeliveryTab(look)} />,
}
