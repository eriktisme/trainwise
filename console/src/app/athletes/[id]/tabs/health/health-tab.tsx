'use client'

import type {
  Bounded,
  ConsoleReason,
  ConsoleReasoned,
  HealthData,
} from '@repo/contracts'
import { Button } from '@repo/ui/components/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@repo/ui/components/table'
import {
  type ReactNode,
  startTransition,
  useActionState,
  useEffect,
  useSyncExternalStore,
} from 'react'

import { ReasonPicker } from '../../../../../audit/reason-picker'
import { formatDate, formatDay, formatTime } from '../../../../../audit/time'
import { More } from '../more'
import { Section } from '../section'
import type { AthleteTab } from '../tab'
import { openHealthData, readHealthData } from './actions'
import { countdown, reasonWords, wordsOf } from './words'

const None = () => <span className="text-muted">None</span>

const Listed = <Row,>({
  list,
  empty,
  heads,
  cells,
}: {
  readonly list: Bounded<Row>
  readonly empty: string
  readonly heads: readonly string[]
  readonly cells: (row: Row) => readonly ReactNode[]
}) =>
  list.rows.length === 0 ? (
    <p className="text-sm text-muted">{empty}</p>
  ) : (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            {heads.map((head) => (
              <TableHead key={head}>{head}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.rows.map((row, at) => (
            <TableRow key={at}>
              {cells(row).map((cell, column) => (
                <TableCell
                  key={heads[column]}
                  className="align-top last:w-full last:whitespace-normal"
                >
                  {cell}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="mt-3 empty:hidden">
        <More list={list} />
      </div>
    </>
  )

const Reasons = ({ reasons }: { readonly reasons: readonly ConsoleReason[] }) =>
  reasons.length === 0 ? (
    <None />
  ) : (
    <ul className="flex flex-col gap-1">
      {reasons.map((reason, at) => (
        <li key={at}>{reasonWords(reason)}</li>
      ))}
    </ul>
  )

const reasonedCells = ({ draftedAt, reasons }: ConsoleReasoned) => [
  <time key="at" dateTime={draftedAt}>
    {formatTime(draftedAt)}
  </time>,
  <Reasons key="why" reasons={reasons} />,
]

const Week = ({ week }: { readonly week: HealthData['week'] }) => {
  if (week === null)
    return (
      <p className="text-sm text-muted">
        No accepted Season Plan covers this Week.
      </p>
    )
  const { daysCovered, plannedLoad, doneLoad } = week
  return (
    <>
      <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-8 gap-y-2 text-sm tabular-nums">
        <dt className="text-muted">Training Load planned</dt>
        <dd>{Math.round(plannedLoad)}</dd>
        <dt className="text-muted">Training Load done</dt>
        <dd>{Math.round(doneLoad)}</dd>
        <dt className="text-muted">Share done</dt>
        <dd>
          {plannedLoad > 0
            ? `${Math.round((100 * doneLoad) / plannedLoad)}%`
            : 'None, since nothing was planned'}
        </dd>
      </dl>
      {daysCovered < 7 && (
        <p className="mt-3 text-sm text-muted">
          Counted over the {daysCovered} days of this Week the Season Plan
          covers.
        </p>
      )}
    </>
  )
}

const Shown = ({ data }: { readonly data: HealthData }) => (
  <div className="flex flex-col gap-10">
    <Section id="health-readiness" title="Readiness">
      <Listed
        list={data.readiness}
        empty="No Readiness was ever judged."
        heads={['Day', 'Judgement', 'Reasons']}
        cells={({ day, judgement, reasons }) => [
          formatDay(day),
          judgement === null ? <None key="none" /> : wordsOf(judgement),
          <Reasons key="why" reasons={reasons} />,
        ]}
      />
    </Section>
    <Section id="health-check-ins" title="Check-ins">
      <Listed
        list={data.checkIns}
        empty="No Check-in ever asked them anything."
        heads={['Day', 'Answers']}
        cells={({ day, answers }) => [
          formatDay(day),
          answers
            .map(
              ({ question, answer }) =>
                `${wordsOf(question)}: ${answer === null ? 'not answered' : wordsOf(answer).toLowerCase()}`
            )
            .join(', '),
        ]}
      />
    </Section>
    <Section id="health-time-off" title="Illness, injury and surgery">
      <Listed
        list={data.timeOff}
        empty="They never gave any."
        heads={['Kind', 'From', 'Until', 'Restriction']}
        cells={({ type, startsOn, endsOn, restriction }) => [
          wordsOf(type),
          formatDay(startsOn),
          endsOn === null ? 'Until cleared' : formatDay(endsOn),
          restriction === null ? <None key="none" /> : wordsOf(restriction),
        ]}
      />
    </Section>
    <Section
      id="health-week"
      title={
        data.week === null
          ? 'This Week'
          : `This Week, ${formatDate(data.week.startsOn)} to ${formatDate(data.week.endsOn)}`
      }
    >
      <Week week={data.week} />
    </Section>
    <Section id="health-proposals" title="Why each Proposal was made">
      <Listed
        list={data.proposals}
        empty="No Proposal was ever made."
        heads={['Drafted (UTC)', 'Reasons']}
        cells={reasonedCells}
      />
    </Section>
    <Section id="health-versions" title="What each Version gives up">
      <Listed
        list={data.versions}
        empty="They have never drafted a Season Plan."
        heads={['Drafted (UTC)', 'Trade-offs']}
        cells={reasonedCells}
      />
    </Section>
  </div>
)

const secondNow = () => Math.floor(Date.now() / 1000)

const everySecond = (tick: () => void) => {
  const timer = setInterval(tick, 1000)
  return () => clearInterval(timer)
}

/** Shows its children until `until`, then calls `onEnd`, which must let go of them. */
const Open = ({
  until,
  onEnd,
  onAgain,
  busy,
  children,
}: {
  /** In seconds, by the browser's clock. */
  readonly until: number
  readonly onEnd: () => void
  readonly onAgain: () => void
  readonly busy: boolean
  readonly children: ReactNode
}) => {
  const left = until - useSyncExternalStore(everySecond, secondNow, () => until)
  const over = left <= 0
  useEffect(() => {
    if (over) onEnd()
  }, [over, onEnd])
  if (over) return null
  return (
    <>
      <div className="sticky top-0 z-10 mb-8 flex items-center gap-4 border-b border-border bg-background py-3 text-sm">
        <p role="timer">
          Closes in{' '}
          <span className="font-medium tabular-nums">{countdown(left)}</span>
        </p>
        <Button variant="outline" size="sm" disabled={busy} onClick={onAgain}>
          {busy ? 'Reading' : 'Read again'}
        </Button>
      </div>
      {children}
    </>
  )
}

type Gate =
  | { readonly data: HealthData; readonly until: number }
  | { readonly said: string | null }

const SAID = {
  'no reason': 'Choose a reason and give the ticket number first.',
  'not found': 'This Athlete no longer exists.',
  closed:
    'Closed, and taken off this page. Open it again, with a reason, to see it.',
}

/** What the operator did: sent the form, pressed Read again, or let the time run out. */
type Step = FormData | 'again' | 'end'

const HealthGate = ({ athleteId }: { readonly athleteId: string }) => {
  const [gate, step, busy] = useActionState(
    async (_before: Gate, next: Step): Promise<Gate> => {
      if (next === 'end') return { said: SAID.closed }
      // From before the request, so the page closes no later than the database does.
      const asked = secondNow()
      const answer =
        next === 'again'
          ? await readHealthData(athleteId)
          : await openHealthData(athleteId, next)
      return typeof answer === 'string'
        ? { said: SAID[answer] }
        : { data: answer, until: asked + Math.floor(answer.secondsLeft) }
    },
    { said: null }
  )
  if ('data' in gate)
    return (
      <Open
        until={gate.until}
        busy={busy}
        onAgain={() => startTransition(() => step('again'))}
        onEnd={() => startTransition(() => step('end'))}
      >
        <Shown data={gate.data} />
      </Open>
    )
  return (
    <form action={step} className="flex flex-col items-start gap-6">
      <p role="status" className="text-sm empty:hidden">
        {gate.said}
      </p>
      <div className="max-w-2xl text-sm">
        <h2 className="mb-2 text-base font-semibold">
          Open their health data for 15 minutes
        </h2>
        <p>It shows, and the audit log records that you read it:</p>
        <ul className="mt-2 list-disc pl-5 text-pretty">
          <li>How ready they were to train each day, and why</li>
          <li>What they answered in Check-ins</li>
          <li>Illness, injury and surgery, with any Restriction</li>
          <li>This Week’s planned Training Load, and the share done</li>
          <li>Why each Proposal was made, and what each Version gives up</li>
        </ul>
        <p className="mt-2 text-pretty text-muted">
          It never shows what was measured, such as a heart rate or hours of
          sleep, or anything they wrote.
        </p>
      </div>
      <ReasonPicker ticketRequired />
      <Button type="submit" disabled={busy}>
        {busy ? 'Opening' : 'Open for 15 minutes'}
      </Button>
    </form>
  )
}

/** The health data gate: a form until the operator says why, then what it opened, until its time is over. */
export const healthTab: AthleteTab = {
  label: 'Health data',
  open: ({ athleteId }) => <HealthGate athleteId={athleteId} />,
}
