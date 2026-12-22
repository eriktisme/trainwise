'use client'

import {
  type ConsoleGoalEvent,
  type ConsoleProposal,
  type ConsoleVersion,
  type ConsoleWeek,
  formatDistance,
  type SeasonPlanTab,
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

import { formatDate, formatDay, formatTime } from '../../../../../audit/time'
import type { AthleteTab } from '../tab'
import { readPlanTab } from './actions'

const Gated = () => (
  <span className="text-muted">Behind the health data gate</span>
)

const Section = ({
  id,
  title,
  children,
}: {
  readonly id: string
  readonly title: string
  readonly children: ReactNode
}) => (
  <section aria-labelledby={id}>
    <h2 id={id} className="mb-3 text-base font-semibold">
      {title}
    </h2>
    {children}
  </section>
)

const Week = ({
  week,
  planned,
}: {
  readonly week: ConsoleWeek
  readonly planned: boolean
}) => (
  <Section
    id="plan-week"
    title={`This Week, ${formatDate(week.startsOn)} to ${formatDate(week.endsOn)}`}
  >
    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-8 gap-y-2 text-sm">
      <dt className="text-muted">Training Load done</dt>
      <dd className="tabular-nums">{week.doneLoad}</dd>
      <dt className="text-muted">Training Load planned</dt>
      <dd>
        {planned ? <Gated /> : 'None, since they never accepted a Season Plan'}
      </dd>
      {planned && (
        <>
          <dt className="text-muted">Share done</dt>
          <dd>
            <Gated />
          </dd>
        </>
      )}
      <dt className="text-muted">Time zone</dt>
      <dd>{week.timeZone ?? 'UTC, since their phone has sent none'}</dd>
    </dl>
  </Section>
)

const SPORT_WORDS: Readonly<Record<ConsoleGoalEvent['sport'], string>> = {
  running: 'Running',
  cycling: 'Cycling',
}

const GoalEvents = ({
  goalEvents,
}: {
  readonly goalEvents: readonly ConsoleGoalEvent[]
}) => (
  <Section id="plan-goal-events" title="Goal Events ahead">
    {goalEvents.length === 0 ? (
      <p className="text-sm text-muted">No Goal Event ahead.</p>
    ) : (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead>Sport</TableHead>
            <TableHead className="text-right">Distance</TableHead>
            <TableHead className="text-right">Priority</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {goalEvents.map(({ id, date, sport, distanceMeters, priority }) => (
            <TableRow key={id}>
              <TableCell>{formatDay(date)}</TableCell>
              <TableCell>{SPORT_WORDS[sport]}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatDistance(distanceMeters)}
              </TableCell>
              <TableCell className="text-right">{priority}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    )}
  </Section>
)

const MADE_BY_WORDS: Readonly<Record<ConsoleVersion['madeBy'], string>> = {
  'first plan': 'First plan',
  draft: 'Draft',
  'kept draft': 'The Draft below, with days already planned kept',
  proposal: 'Accepted Proposal',
}

const STANDING_WORDS: Readonly<
  Record<ConsoleVersion['standing'] | ConsoleProposal['standing'], string>
> = {
  current: 'Current',
  accepted: 'Accepted',
  kept: 'Accepted, as the Version above',
  waiting: 'Waiting',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  replaced: 'Replaced, never answered',
}

const Standing = ({
  standing,
}: {
  readonly standing: ConsoleVersion['standing'] | ConsoleProposal['standing']
}) =>
  standing === 'current' || standing === 'waiting' ? (
    <Badge variant={standing === 'current' ? 'secondary' : 'outline'}>
      {STANDING_WORDS[standing]}
    </Badge>
  ) : (
    STANDING_WORDS[standing]
  )

const Time = ({ at }: { readonly at: string | null }) =>
  at === null ? (
    <span className="text-muted">None</span>
  ) : (
    <time dateTime={at}>{formatTime(at)}</time>
  )

const Versions = ({
  versions,
}: {
  readonly versions: readonly ConsoleVersion[]
}) => {
  const draft = versions.find(({ standing }) => standing === 'waiting')
  return (
    <Section id="plan-versions" title="Versions">
      <p className="text-sm">
        {versions.length === 0
          ? 'They have never drafted a Season Plan.'
          : draft === undefined
            ? 'No Draft is waiting.'
            : `A Draft has waited for them since ${formatTime(draft.draftedAt)} UTC.`}
      </p>
      {versions.length > 0 && (
        <Table className="mt-3">
          <TableHeader>
            <TableRow>
              <TableHead>Drafted (UTC)</TableHead>
              <TableHead>Made by</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>Standing</TableHead>
              <TableHead>Answered (UTC)</TableHead>
              <TableHead className="text-right">Engine</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {versions.map((version) => (
              <TableRow key={version.id}>
                <TableCell>
                  <Time at={version.draftedAt} />
                </TableCell>
                <TableCell>{MADE_BY_WORDS[version.madeBy]}</TableCell>
                <TableCell>
                  {version.madeBy === 'first plan' ? (
                    <span className="text-muted">None</span>
                  ) : (
                    <Gated />
                  )}
                </TableCell>
                <TableCell>
                  <Standing standing={version.standing} />
                </TableCell>
                <TableCell>
                  <Time at={version.answeredAt} />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {version.engineVersion}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Section>
  )
}

const Proposals = ({
  proposals,
}: {
  readonly proposals: readonly ConsoleProposal[]
}) => (
  <Section id="plan-proposals" title="Proposals">
    {proposals.length === 0 ? (
      <p className="text-sm text-muted">No Proposal was ever made.</p>
    ) : (
      <>
        {proposals.some(({ standing }) => standing === 'waiting') && (
          <p className="mb-3 max-w-2xl text-sm text-pretty">
            The app stops offering a waiting Proposal once its day begins or it
            no longer fits the plan, which the console cannot see.
          </p>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Drafted (UTC)</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>Standing</TableHead>
              <TableHead>Answered (UTC)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {proposals.map(({ id, draftedAt, standing, answeredAt }) => (
              <TableRow key={id}>
                <TableCell>
                  <Time at={draftedAt} />
                </TableCell>
                <TableCell>
                  <Gated />
                </TableCell>
                <TableCell>
                  <Standing standing={standing} />
                </TableCell>
                <TableCell>
                  <Time at={answeredAt} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </>
    )}
  </Section>
)

const PlanPanel = ({
  read,
}: {
  readonly read: Promise<SeasonPlanTab | null>
}) => {
  const plan = use(read)
  if (plan === null)
    return <p className="text-muted">This Athlete no longer exists.</p>
  return (
    <div className="flex flex-col gap-10">
      <Week
        week={plan.week}
        planned={plan.versions.some(({ standing }) => standing === 'current')}
      />
      <GoalEvents goalEvents={plan.goalEvents} />
      <Versions versions={plan.versions} />
      <Proposals proposals={plan.proposals} />
    </div>
  )
}

/** The Athlete's Week, Goal Events, and every Version and Proposal, without what can hold health data. */
export const planTab: AthleteTab = {
  label: 'Season Plan',
  open: (look) => <PlanPanel read={readPlanTab(look)} />,
}
