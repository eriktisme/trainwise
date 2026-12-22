import type {
  ActivitiesCheck,
  AthleteChecks,
  CoachCheck,
  ConsoleDelivery,
  DeliveryCheck,
  PlanCheck,
} from '@repo/contracts'

import { formatDate, formatDay, formatTime } from '../../../../audit/time'

/** A check as the page shows it: a question, its answer, and what the answer rests on. */
export interface ShownCheck {
  readonly name: string
  readonly question: string
  readonly outcome: AthleteChecks[keyof AthleteChecks]['outcome']
  readonly evidence: readonly string[]
  /** The one thing to do about a failing check, with what exists today. */
  readonly fix: string | null
}

type Said = Pick<ShownCheck, 'evidence' | 'fix'>

const PROVIDER_NAMES = { 'intervals.icu': 'Intervals.icu', hevy: 'Hevy' }

const CONNECT_AGAIN =
  'Ask them to open Intervals.icu in the app and tap Connect again.'

// Rounded down, so nobody reads $10.00 of $10.00 while the Coach still answers.
const dollars = (micros: number): string =>
  `$${(Math.floor(micros / 10_000) / 100).toFixed(2)}`

const coach = (check: CoachCheck): Said => {
  const reached = check.spentMicros >= check.capMicros
  const resets = formatDate(check.resetsOn)
  const evidence = [
    `${dollars(check.spentMicros)} of ${dollars(check.capMicros)} this month, resets ${resets} at 00:00 UTC.`,
  ]
  if (!check.on)
    evidence.push('They have the Coach off, so nothing is sent to Anthropic.')
  if (reached)
    return {
      evidence,
      fix: `Tell them the Coach answers again from ${resets}. Nothing in TrainWise raises the Spend Cap.`,
    }
  return {
    evidence,
    fix: check.on
      ? null
      : 'If they want it, ask them to turn on The Coach under Privacy in the app.',
  }
}

const activities = (check: ActivitiesCheck): Said => {
  const lost = check.connections.filter(({ lostAt }) => lostAt !== null)
  const connected = check.connections.some(
    ({ provider }) => provider === 'intervals.icu'
  )
  const evidence = check.connections.map(({ provider, connectedAt, lostAt }) =>
    lostAt === null
      ? `${PROVIDER_NAMES[provider]}: connected since ${formatDay(connectedAt)}.`
      : `${PROVIDER_NAMES[provider]}: Connection lost ${formatTime(lostAt)} UTC. Nothing has come in from it since.`
  )
  if (!connected)
    evidence.unshift(
      'Intervals.icu: not connected, so no runs or rides come in.'
    )
  if (check.importFailed)
    evidence.push(
      'The first Import of their history stopped part way, so older Activities may be missing.'
    )
  if (lost.length > 0)
    return {
      evidence,
      fix: `Ask them to open ${lost.map(({ provider }) => PROVIDER_NAMES[provider]).join(' and ')} in the app and tap Connect again.`,
    }
  if (!connected)
    return { evidence, fix: 'Ask them to connect Intervals.icu in the app.' }
  return {
    evidence,
    fix: check.importFailed
      ? 'Ask them to disconnect Intervals.icu in the app and connect it again, which starts a new Import.'
      : null,
  }
}

const FAILURES: Readonly<
  Record<NonNullable<ConsoleDelivery['failure']>, string>
> = {
  unreachable: 'Intervals.icu did not answer',
  'no calendar access': 'TrainWise may not write to their calendar',
  'not connected': 'Intervals.icu was not connected',
  'routine limit': 'their Hevy account is full',
}

const deliveryLine = ({ date, status, failure, at }: ConsoleDelivery) => {
  const day = `For ${formatDate(date)}`
  const time = `${formatTime(at)} UTC`
  switch (status) {
    case 'sent':
      return `${day}: sent ${time}.`
    case 'sending':
      return `${day}: being sent since ${time}.`
    case 'stopped':
      return `${day}: started ${time} and never finished.`
    case 'failed':
      return `${day}: failed ${time}${failure === null ? '' : `, ${FAILURES[failure]}`}.`
  }
}

const delivery = (check: DeliveryCheck): Said => {
  const evidence = check.deliveries.map(deliveryLine)
  if (check.connection !== 'working')
    return {
      evidence: [
        check.connection === 'lost'
          ? 'The Connection to Intervals.icu is lost, so nothing is sent.'
          : 'Intervals.icu is not connected, so nothing is sent.',
        ...evidence,
      ],
      fix:
        check.connection === 'lost'
          ? CONNECT_AGAIN
          : 'Ask them to connect Intervals.icu in the app.',
    }
  if (check.outcome === 'pass') return { evidence, fix: null }
  // Only these wait for the Athlete; the rest are tried again without anyone.
  return {
    evidence,
    fix: check.deliveries.some(
      ({ failure }) =>
        failure === 'no calendar access' || failure === 'not connected'
    )
      ? 'Ask them to disconnect Intervals.icu in the app, connect it again, and allow the calendar.'
      : 'Wait: TrainWise sends them again by itself, tonight at the latest.',
  }
}

const plan = ({ acceptedAt, draftWaitingSince }: PlanCheck): Said => {
  const evidence = [
    acceptedAt === null
      ? 'They have never accepted a Season Plan.'
      : `Current Version accepted ${formatTime(acceptedAt)} UTC.`,
    draftWaitingSince === null
      ? 'No Draft is waiting.'
      : `A Draft has waited for them since ${formatTime(draftWaitingSince)} UTC.`,
  ]
  if (draftWaitingSince !== null)
    return {
      evidence,
      fix: "Ask them to accept or decline the Draft on the app's Plan tab.",
    }
  return {
    evidence,
    fix:
      acceptedAt === null
        ? "Ask them to tap Draft my plan on the app's Plan tab, then accept it."
        : null,
  }
}

const UNCHECKED = {
  'timed out':
    'Reading it took too long, so it was stopped. Open the Athlete again to try once more.',
  failed: 'Reading it failed. The fault is in the logs.',
  importing:
    'The first Import of their history is still running, so some Activities are yet to come.',
  'no import':
    'Intervals.icu is connected but their history was never imported, so nothing says whether any is missing.',
  'nothing sent':
    'No Workout is on record as sent to Intervals.icu, and the plan is not read here to see whether one should be.',
} as const

const shown = <Check extends { readonly outcome: 'pass' | 'fail' }>(
  name: string,
  question: string,
  check:
    | Check
    | {
        readonly outcome: 'could not check'
        readonly why: keyof typeof UNCHECKED
      },
  say: (check: Check) => Said
): ShownCheck => ({
  name,
  question,
  outcome: check.outcome,
  ...(check.outcome === 'could not check'
    ? { evidence: [UNCHECKED[check.why]], fix: null }
    : say(check)),
})

/** Every check in words, those that need attention first. */
export const shownChecks = (checks: AthleteChecks): readonly ShownCheck[] => {
  const all = [
    shown('Coach', 'Can the Coach answer?', checks.coach, coach),
    shown(
      'Activities',
      'Are all their Activities arriving?',
      checks.activities,
      activities
    ),
    shown('Delivery', 'Is Delivery working?', checks.delivery, delivery),
    shown('Season Plan', 'Is the plan in order?', checks.plan, plan),
  ]
  return (['fail', 'could not check', 'pass'] as const).flatMap((outcome) =>
    all.filter((check) => check.outcome === outcome)
  )
}
