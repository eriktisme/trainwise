'use client'

import {
  TIMELINE_KINDS,
  type TimelineEvent,
  type TimelineTab,
} from '@repo/contracts'
import { Badge } from '@repo/ui/components/badge'
import { Button } from '@repo/ui/components/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@repo/ui/components/table'
import { use, useState } from 'react'

import {
  formatClock,
  formatTime,
  formatWeekday,
} from '../../../../../audit/time'
import { Gated } from '../gated'
import { More } from '../more'
import type { AthleteTab } from '../tab'
import { readTimelineTab } from './actions'
import {
  byDay,
  FILTER_WORDS,
  NONE_WORDS,
  said,
  type TimelineFilter,
} from './words'

const FILTERS: readonly TimelineFilter[] = ['all', ...TIMELINE_KINDS]

const What = ({ event }: { readonly event: TimelineEvent }) => {
  const { what, detail, flag, gated } = said(event)
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span>{what}</span>
      {detail !== null &&
        (flag === null ? (
          <span className="text-muted">{detail}</span>
        ) : (
          <Badge variant={flag === 'wrong' ? 'destructive' : 'outline'}>
            <span className="first-letter:uppercase">{detail}</span>
          </Badge>
        ))}
      {gated && (
        <span className="text-muted">
          Reason: <Gated />
        </span>
      )}
    </div>
  )
}

const Events = ({
  events,
  timeZone,
}: {
  readonly events: readonly TimelineEvent[]
  readonly timeZone: string | null
}) => (
  <Table>
    <TableHeader>
      <TableRow>
        <TableHead className="w-24">
          {timeZone === null ? 'Time' : 'Their time'}
        </TableHead>
        <TableHead className="w-52 max-sm:hidden">UTC</TableHead>
        <TableHead>What happened</TableHead>
      </TableRow>
    </TableHeader>
    {[...byDay(events)].map(([day, happened]) => (
      <TableBody key={day}>
        <TableRow>
          <th
            scope="rowgroup"
            colSpan={3}
            className="pt-6 pb-2 text-left font-semibold"
          >
            {formatWeekday(day)}
          </th>
        </TableRow>
        {happened.map((event, row) => (
          <TableRow key={row}>
            <TableCell className="tabular-nums">
              {formatClock(event.at, timeZone ?? 'UTC')}
            </TableCell>
            <TableCell className="text-muted tabular-nums max-sm:hidden">
              <time dateTime={event.at}>{formatTime(event.at)}</time>
            </TableCell>
            <TableCell className="whitespace-normal">
              <What event={event} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    ))}
  </Table>
)

const TimelinePanel = ({
  read,
}: {
  readonly read: Promise<TimelineTab | null>
}) => {
  const tab = use(read)
  const [filter, setFilter] = useState<TimelineFilter>('all')
  if (tab === null)
    return <p className="text-muted">This Athlete no longer exists.</p>
  const list = tab.events[filter]
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div role="group" aria-label="Show only" className="flex flex-wrap gap-2">
        {FILTERS.map((each) => (
          <Button
            key={each}
            size="sm"
            variant={each === filter ? 'default' : 'outline'}
            aria-pressed={each === filter}
            onClick={() => setFilter(each)}
          >
            {FILTER_WORDS[each]}
          </Button>
        ))}
      </div>
      <p>
        {tab.timeZone === null
          ? 'Days are in UTC, since their phone has sent no time zone.'
          : `Days are in their time zone, ${tab.timeZone}.`}
      </p>
      {list.rows.length === 0 ? (
        <p>{NONE_WORDS[filter]}</p>
      ) : (
        <Events events={list.rows} timeZone={tab.timeZone} />
      )}
      <More list={list} />
      <p className="max-w-2xl text-pretty text-muted">
        TrainWise keeps no time for sign-ins, an earlier Connection, or a
        subscription starting or renewing. A Delivery shows only its last
        change, and nothing once its Workout leaves the plan or its day has
        passed. Answers to Threshold Proposals are not listed.
      </p>
    </div>
  )
}

/** What TrainWise did for the Athlete and what they answered, in order. */
export const timelineTab: AthleteTab = {
  label: 'Timeline',
  open: (look) => <TimelinePanel read={readTimelineTab(look)} />,
}
