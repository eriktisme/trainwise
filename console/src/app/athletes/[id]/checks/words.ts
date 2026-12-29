import type {
  AccessCheck,
  ActivitiesCheck,
  AthleteChecks,
  CoachCheck,
  ConsoleConnection,
  ConsoleDelivery,
  DeliveryCheck,
  PlanCheck,
} from '@repo/contracts'

import { formatDate, formatDay, formatTime } from '../../../../audit/time'

/** A check as the page shows it: a question, its answer, and what the answer rests on. */
export interface ShownCheck {
  readonly check: keyof AthleteChecks
  readonly name: string
  readonly question: string
  readonly outcome: AthleteChecks[keyof AthleteChecks]['outcome']
  readonly evidence: readonly string[]
  /** The one thing to do about a failing check, with what exists today. */
  readonly fix: string | null
}

type Said = Pick<ShownCheck, 'evidence' | 'fix'>

export const PROVIDER_NAMES = { 'intervals.icu': 'Intervals.icu', hevy: 'Hevy' }

// Rounded down, so nobody reads $10.00 of $10.00 while the Coach still answers.
export const dollars = (micros: number): string =>
  `$${(Math.floor(micros / 10_000) / 100).toFixed(2)}`

/** This month's spend against the Spend Cap, as the check and the Subscription tab both say it. */
export const spendWords = ({
  spentMicros,
  capMicros,
  resetsOn,
}: Pick<CoachCheck, 'spentMicros' | 'capMicros' | 'resetsOn'>): string =>
  `${dollars(spentMicros)} of ${dollars(capMicros)} this month, resets ${formatDate(resetsOn)} at 00:00 UTC.`

const coach = (check: CoachCheck): Said => {
  const reached = check.spentMicros >= check.capMicros
  const resets = formatDate(check.resetsOn)
  const evidence = [spendWords(check)]
  if (!check.on)
    evidence.push('They have the Coach off, so nothing is sent to Anthropic.')
  if (check.withoutAccess) {
    evidence.push('They have no access, so the Coach does not answer.')
    return { evidence, fix: 'Start with the check on Access.' }
  }
  if (reached)
    return {
      evidence,
      fix:
        check.capMicros < check.highestCapMicros
          ? `Tell them the Coach answers again from ${resets}, or raise the Spend Cap below.`
          : `Tell them the Coach answers again from ${resets}. Their Spend Cap cannot go higher.`,
    }
  return {
    evidence,
    fix: check.on
      ? null
      : 'If they want it, ask them to turn on The Coach under Privacy in the app.',
  }
}

/** What the check on Activities and the tab both say of an Import that gave up. */
export const IMPORT_FAILED =
  'The first Import of their history stopped part way, so older Activities may be missing.'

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
  if (check.importFailed) evidence.push(IMPORT_FAILED)
  if (connected)
    evidence.push(
      check.newActivityAt === null
        ? 'No Activity from Intervals.icu is stored.'
        : `Newest Activity from Intervals.icu stored ${formatTime(check.newActivityAt)} UTC.`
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

/** Why a Delivery to this Provider failed. */
export const failureWords = (
  provider: ConsoleConnection['provider'],
  failure: NonNullable<ConsoleDelivery['failure']>
): string => {
  const name = PROVIDER_NAMES[provider]
  const words: Readonly<Record<typeof failure, string>> = {
    // A request Hevy refuses is kept as this one too.
    unreachable:
      provider === 'hevy'
        ? 'Hevy did not answer, or refused it'
        : `${name} did not answer`,
    'no calendar access': 'TrainWise may not write to their calendar',
    'not connected': `${name} was not connected`,
    'routine limit': 'their Hevy account is full',
  }
  return words[failure]
}

/** Why nothing is sent to a Provider without a working Connection. */
export const notSending = (
  provider: ConsoleConnection['provider'],
  connection: 'lost' | 'none'
): string =>
  connection === 'lost'
    ? `The Connection to ${PROVIDER_NAMES[provider]} is lost, so nothing is sent.`
    : `${PROVIDER_NAMES[provider]} is not connected, so nothing is sent.`

const deliveryLine = (
  provider: ConsoleConnection['provider'],
  { date, status, failure, at }: ConsoleDelivery
): string => {
  const time = `${formatTime(at)} UTC`
  const words: Readonly<Record<typeof status, string>> = {
    sent: `sent ${time}`,
    sending: `being sent since ${time}`,
    stopped: `started ${time} and never finished`,
    failed: `failed ${time}${failure === null ? '' : `, ${failureWords(provider, failure)}`}`,
  }
  return `${PROVIDER_NAMES[provider]}, for ${formatDate(date)}: ${words[status]}.`
}

// The first of these that applies, since a lost Connection stops everything and what TrainWise tries again needs nobody.
const deliveryFix = (providers: DeliveryCheck['providers']): string | null => {
  for (const { provider, connection } of providers)
    if (connection !== 'working')
      return `Ask them to open ${PROVIDER_NAMES[provider]} in the app and ${connection === 'lost' ? 'tap Connect again' : 'connect it'}.`
  const failed = (failure: ConsoleDelivery['failure']) =>
    providers.find(({ deliveries }) =>
      deliveries.some((each) => each.failure === failure)
    )
  const refused = failed('not connected')
  if (refused !== undefined)
    return `Ask them to disconnect ${PROVIDER_NAMES[refused.provider]} in the app and connect it again.`
  if (failed('no calendar access') !== undefined)
    return 'Ask them to disconnect Intervals.icu in the app, connect it again, and allow the calendar.'
  if (failed('routine limit') !== undefined)
    return 'Ask them to delete a routine of their own in Hevy, whose free account holds 4, then press Deliver again below.'
  return providers.some(({ deliveries }) =>
    deliveries.some((each) => each.wrong)
  )
    ? 'Press Deliver again below. TrainWise also sends them again by itself, tonight at the latest.'
    : null
}

// What went wrong stands above what was sent, so it is not looked for among a week of Workouts.
const delivery = ({ providers }: DeliveryCheck): Said => {
  const lines = providers.flatMap(({ provider, deliveries }) =>
    deliveries.map((each) => ({
      wrong: each.wrong,
      line: deliveryLine(provider, each),
    }))
  )
  return {
    evidence: [
      ...providers.flatMap(({ provider, connection }) =>
        connection === 'working' ? [] : [notSending(provider, connection)]
      ),
      ...lines.filter(({ wrong }) => wrong).map(({ line }) => line),
      ...lines.filter(({ wrong }) => !wrong).map(({ line }) => line),
    ],
    fix: deliveryFix(providers),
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

const STORE_NAMES: Readonly<Record<NonNullable<AccessCheck['store']>, string>> =
  {
    'app store': 'the App Store',
    'play store': 'Google Play',
    other: 'another store',
  }

const accessEvidence = ({
  outcome,
  kind,
  store,
  endsAt,
  renews,
  renewalDue,
}: AccessCheck): string => {
  const end = endsAt === null ? null : `${formatTime(endsAt)} UTC`
  if (outcome === 'fail')
    return end === null
      ? 'They never subscribed, and TrainWise has launched.'
      : `Their ${store === null ? 'free time' : 'subscription'} ended ${end}.`
  if (kind === null)
    return 'They have no subscription, and need none before launch.'
  if (kind === 'granted')
    return `Free access from TrainWise${end === null ? ', with no end' : ` until ${end}`}.`
  const from = store === null ? '' : ` in ${STORE_NAMES[store]}`
  if (renewalDue)
    return `Their ${kind === 'trial' ? 'free trial' : 'subscription'}${from} was to renew or end ${end}. Access goes on for up to an hour after that, while the store may still renew it.`
  if (kind === 'grace period')
    return `Their last payment${from} failed. ${end === null ? 'Access goes on for now' : `Access goes on until ${end}`}.`
  const what = `${kind === 'trial' ? 'On a free trial' : 'Subscribed'}${from}`
  if (end === null) return `${what}, with no end.`
  return renews
    ? `${what}, which renews ${end}.`
    : `${what} until ${end}, and it does not renew.`
}

const access = (check: AccessCheck): Said => ({
  evidence: [accessEvidence(check)],
  fix:
    check.outcome === 'pass'
      ? null
      : 'If they say they paid, press Fetch again below. If this still fails, ask them to tap Restore purchases under Subscription in the app.',
})

export const UNCHECKED = {
  'timed out':
    'Reading it took too long, so it was stopped. Run the checks again to try once more.',
  failed: 'Reading it failed. The fault is in the logs.',
  importing:
    'The first Import of their history is still running, so some Activities are yet to come.',
  'no import':
    'Intervals.icu is connected but their history was never imported, so nothing says whether any is missing.',
  'nothing sent':
    'No Workout is on record as sent to Intervals.icu, and the plan is not read here to see whether one should be.',
  'nothing sent to hevy':
    'Hevy is connected but no strength Workout is on record as sent there, and the plan is not read here to see whether one should be.',
} as const

const shown = <Check extends { readonly outcome: 'pass' | 'fail' }>(
  key: keyof AthleteChecks,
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
  check: key,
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
    shown('coach', 'Coach', 'Can the Coach answer?', checks.coach, coach),
    shown(
      'activities',
      'Activities',
      'Are all their Activities arriving?',
      checks.activities,
      activities
    ),
    shown(
      'delivery',
      'Delivery',
      'Is Delivery working?',
      checks.delivery,
      delivery
    ),
    shown('plan', 'Season Plan', 'Is the plan in order?', checks.plan, plan),
    shown('access', 'Access', 'Do they have access?', checks.access, access),
  ]
  return (['fail', 'could not check', 'pass'] as const).flatMap((outcome) =>
    all.filter((check) => check.outcome === outcome)
  )
}
