import type { AthleteChecks, DidAgain, DoneAgain } from '@repo/contracts'

import { PROVIDER_NAMES, type ShownCheck, shownChecks } from '../checks/words'

/** Each action, in the order they stand. */
export const ACTIONS: readonly {
  readonly what: DoneAgain
  readonly title: string
  readonly does: string
  readonly button: string
  readonly doing: string
}[] = [
  {
    what: 'activities',
    title: 'Sync Activities',
    does: 'Reads their last 14 days at Intervals.icu.',
    button: 'Sync again',
    doing: 'Syncing',
  },
  {
    what: 'delivery',
    title: 'Deliver the Week',
    does: 'Sends the next seven days to Intervals.icu, and the next two strength Workouts to Hevy.',
    button: 'Deliver again',
    doing: 'Delivering',
  },
  {
    what: 'access',
    title: 'Fetch the subscription',
    does: 'Asks RevenueCat what they have now.',
    button: 'Fetch again',
    doing: 'Fetching',
  },
]

export const GONE = 'This Athlete no longer exists.'

export const FAULT =
  'The console got no answer, so this may or may not have been asked for. The Audit tab says which, and the fault is in the logs.'

/** The names of the Connections the checks say are lost, or null when none is. */
export const lostNames = ({ activities }: AthleteChecks): string | null => {
  if (!('connections' in activities)) return null
  const lost = activities.connections.flatMap(({ provider, lostAt }) =>
    lostAt === null ? [] : [PROVIDER_NAMES[provider]]
  )
  return lost.length === 0 ? null : lost.join(' and ')
}

export const SYNTHETIC =
  'A Synthetic Athlete has no account at Intervals.icu, Hevy or RevenueCat, so there is nothing to do again.'

/** What became of an ask, never more than is known: that the job ran, still may, or was given up. */
export const outcomeWords = (
  did: Exclude<DidAgain, { readonly outcome: 'synthetic' }>
): string => {
  if (did.outcome === 'gave up')
    return 'The job failed on its last try, so TrainWise stopped. The fault is in Sentry.'
  if (did.outcome === 'running')
    return 'Asked for, and not finished yet. TrainWise goes on with it by itself, so run the checks again later.'
  // A job that ran may have sent nothing, as when a later one takes over.
  return `${did.alreadyAsked ? 'Already asked for within the last minute, and that job ran.' : 'The job ran.'} Only the check says whether that changed anything.`
}

const NOW: Readonly<Record<ShownCheck['outcome'], string>> = {
  pass: 'passes',
  fail: 'fails',
  'could not check': 'has no answer',
}

const BEFORE: Readonly<Record<ShownCheck['outcome'], string>> = {
  pass: 'passed',
  fail: 'failed',
  'could not check': 'had no answer',
}

const checkOf = (checks: AthleteChecks, what: DoneAgain) =>
  shownChecks(checks).find(({ check }) => check === what)

/** What the check behind an action says now against before it, with each line of evidence that is new. */
export const changeOf = (
  what: DoneAgain,
  before: AthleteChecks,
  now: AthleteChecks
): { readonly check: string; readonly fresh: readonly string[] } | null => {
  const [was, is] = [checkOf(before, what), checkOf(now, what)]
  if (was === undefined || is === undefined) return null
  return {
    check:
      was.outcome === is.outcome
        ? `The check on ${is.name} still ${NOW[is.outcome]}.`
        : `The check on ${is.name} ${NOW[is.outcome]} now, and ${BEFORE[was.outcome]} before.`,
    fresh: is.evidence.filter((line) => !was.evidence.includes(line)),
  }
}
