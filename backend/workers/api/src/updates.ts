import { routePath } from 'hono/route'
import {
  COACH_TURNS_PER_PAGE,
  FOREGROUND_PARAMETER,
  TEST_DAYS_AHEAD_HEADER,
  TIME_ZONE_HEADER,
  showsWithoutAccess,
} from '@repo/contracts'
import type { Context } from 'hono'

import {
  availabilityOf,
  chosenSportsOf,
  consentsOf,
  entitlementOf,
  noAccessBy,
  interruptionsOf,
  keepTimeZone,
  storedCoachSettingsOf,
  thresholdHistoryOf,
  thresholdsOf,
} from '@/domain/contexts/athletes'
import {
  coachTurnsSettledAfter,
  conversationsOf,
  insightsOf,
  noticeInsights,
  raceRecapsOf,
  smallerWinsOfWeek,
  workoutReviewsOf,
  spendCapRaisedAt,
} from '@/domain/contexts/coaching'
import {
  askForHevyWorkouts,
  askForMorningWellness,
  exerciseListOf,
  intervalsImportOf,
  workoutDeliveriesOf,
} from '@/domain/contexts/providers'
import {
  exerciseChangesOf,
  exerciseMarksOf,
  forecastsOf,
  goalEventsOf,
  lastPageOf,
  notPlannedOf,
  offerEasierDay,
  offerThresholdTests,
  proposalsOf,
  raceWeekNear,
  recentPainReportsOf,
  seasonPlansOf,
  thresholdProposalsOf,
  todayOf,
  weeklyReviewOf,
} from '@/domain/contexts/planning'
import {
  activityChangesAfter,
  missedWorkoutsOf,
} from '@/domain/contexts/training'
import { readinessToday } from '@/domain/contexts/wellness'
import type { AthleteScope } from '@/domain/db/connection'
import { type LaunchSettings, launchSettingsOf } from '@/domain/platform/launch'
import { log } from '@/domain/platform/log'
import { knownTimeZone } from '@/domain/platform/time-zone'

import { asSignedInAthlete, SERVICE, type V1 } from './requests'
import { type UpdatePlace, decodeCursor } from './update-cursor'
import { updatePageForPhone } from './update-page'
import { weeklyReviewForPhone } from './weekly-review'

// About 200 KB of Activities: a 10,000-Activity history reaches a phone in 10 pages, well inside the 60 a minute.
const UPDATE_PAGE_SIZE = 1000

// An older app sends no zone, and a refused one keeps the last good zone, so neither stops the Update.
const keepSentTimeZone = async (
  scope: AthleteScope,
  sent: string | undefined
) => (sent === undefined ? 'not sent' : keepTimeZone(scope, sent))

const DAY_MS = 86_400_000

/*
 * When an Update notices Insights: the request's now, or locally, for the
 * app's end-to-end flows, as many days after it as the phone's
 * TEST_DAYS_AHEAD_HEADER asks, so a flow can reach what only time brings,
 * such as the end of a race's recovery.
 */
const noticedAt = (
  now: Date,
  environment: string | undefined,
  daysAhead: string | undefined
): Date | undefined => {
  const days = Number(daysAhead)
  return environment === 'local' && Number.isInteger(days) && days > 0
    ? new Date(now.getTime() + days * DAY_MS)
    : undefined
}

/** What the phone asked of one page of an Update, read from its request once. */
export interface UpdateAsked {
  readonly after: UpdatePlace
  // Only a phone that keeps Coach turns asks for them; any other keeps its place among them, so it gets them all once it does.
  readonly wantsCoachTurns: boolean
  readonly sentZone: string | undefined
  readonly foreground: boolean
  // Read once for the whole page, so every part of it answers the same moment.
  readonly now: Date
  readonly noticeAt: Date | undefined
  readonly launch: LaunchSettings
}

// Without access nothing passes an Insight any more, so each goes a week after it was raised.
const insightsShownTo = async (
  scope: AthleteScope,
  asked: UpdateAsked,
  heldBack: boolean
) => {
  const open = await insightsOf(scope)
  if (!heldBack) return open
  const today = await todayOf(scope, asked.noticeAt ?? asked.now)
  return open.filter((insight) => showsWithoutAccess(insight, today))
}

/** Everything one page of an Update holds for the Athlete, read and worked out in their transaction. */
export const gatherUpdatePage = async (
  scope: AthleteScope,
  asked: UpdateAsked
) => {
  const entitlement = await entitlementOf(scope, asked.launch, asked.now)
  // Without access, the page brings what TrainWise holds, and offers no change.
  const heldBack =
    noAccessBy(entitlement, asked.launch, asked.now) !== undefined
  const plans = await seasonPlansOf(scope)
  // Hevy's webhook says only when a workout is saved, so the phone asking is when a changed or deleted one is looked for.
  await askForHevyWorkouts(scope, asked.now)
  const keptZone = await keepSentTimeZone(scope, asked.sentZone)
  // Intervals.icu sends no webhook when a watch syncs a night, so the phone asking is when this morning's is looked for.
  await askForMorningWellness(
    scope,
    asked.now,
    keptZone === 'not sent' || keptZone === 'refused'
      ? undefined
      : asked.sentZone
  )
  const page = await activityChangesAfter(
    scope,
    asked.after.position,
    UPDATE_PAGE_SIZE
  )
  const held = await thresholdsOf(scope)
  const turns = asked.wantsCoachTurns
    ? await coachTurnsSettledAfter(
        scope,
        asked.after.coach,
        COACH_TURNS_PER_PAGE
      )
    : null
  const goals = await goalEventsOf(scope)
  // Coach turns page too, so the last page is the one with nothing more of either.
  const last = !page.hasMore && !(turns?.hasMore ?? false)
  // Checking every option costs CPU, so only an Update's last page carries them, and Race Weeks only when one may be near.
  const worked = last
    ? await lastPageOf(scope, {
        raceWeeks: raceWeekNear(goals, asked.now),
      })
    : null
  // Worked out again on the last page, after the zone is kept, so an Activity or night that arrived since counts.
  const ready = last
    ? await readinessToday(scope, {
        now: asked.now,
        // The zone just kept, which saves reading it again.
        timeZone:
          keptZone === 'not sent' || keptZone === 'refused'
            ? undefined
            : knownTimeZone(asked.sentZone ?? ''),
        // Opening the app in front decides today's Check-in when the night has not; a background Update waits for the night.
        deciding: asked.foreground ? 'app-opened' : 'night-arrived',
      })
    : null
  // Before the Proposals are read, so an easier day or a Threshold Test offered or withdrawn now goes in this Update.
  if (ready !== null && !heldBack)
    await offerEasierDay(scope, ready.stored.readiness)
  if (last && !heldBack)
    await offerThresholdTests(scope, ready?.stored.readiness.judgement ?? null)
  const waiting = heldBack ? [] : await proposalsOf(scope)
  // Only the last page, as for Race Weeks, so an Update of many pages reads them once.
  const forecastsNow = last ? await forecastsOf(scope) : null
  // Evidence still arrives while an Import runs, so only a page after which no more Activities wait carries them.
  const likelyThresholds = page.hasMore
    ? null
    : // Setting up a first plan needs no access, and its zones come from these.
      heldBack && plans.current !== null
      ? []
      : await thresholdProposalsOf(scope, {
          thresholds: held,
          currentPlan: plans.current?.plan ?? null,
        })
  // After the easier day, so an Insight can point at it, and from what this Update read.
  if (last && !heldBack)
    await noticeInsights(
      scope,
      {
        forecasts: forecastsNow ?? [],
        proposals: waiting.map(({ proposal }) => proposal),
        thresholdProposals: likelyThresholds ?? [],
        plan: plans.current?.plan ?? null,
      },
      asked.noticeAt
    )
  const review =
    last && !heldBack
      ? await weeklyReviewOf(scope, {
          forecasts: forecastsNow ?? [],
          waiting,
          plan: plans.current?.plan ?? null,
        })
      : null
  return {
    readiness: ready,
    timeZone: keptZone,
    athleteId: scope.athleteId,
    stored: page,
    imported: await intervalsImportOf(scope),
    thresholds: held,
    coachTurns: turns,
    goalEvents: goals,
    availability: await availabilityOf(scope),
    chosenSports: await chosenSportsOf(scope),
    coachSettings: await storedCoachSettingsOf(scope),
    consents: await consentsOf(scope),
    entitlement,
    interruptions: await interruptionsOf(scope),
    seasonPlans: plans,
    notPlanned: await notPlannedOf(scope),
    deliveries: await workoutDeliveriesOf(scope),
    // Only the current plan's, the days the phone shows, so the list never outgrows one season.
    missedWorkouts:
      plans.current === null
        ? []
        : await missedWorkoutsOf(scope, plans.current.plan.startsOn),
    proposals: waiting,
    painReports: await recentPainReportsOf(scope),
    workoutOptions:
      worked === null ? null : heldBack ? [] : worked.workoutOptions,
    raceWeeks: worked?.raceWeeks ?? null,
    forecasts: forecastsNow,
    // Only the last page, as for Forecasts, so an Update of many pages reads it once.
    thresholdHistory: last ? await thresholdHistoryOf(scope) : null,
    thresholdProposals: likelyThresholds,
    insights: last ? await insightsShownTo(scope, asked, heldBack) : null,
    // Only the last page, as for Insights, from the race recaps of the last six weeks, passed ones too.
    races: last ? await raceRecapsOf(scope) : null,
    // Only the last page, as for Insights, with the smaller Wins of the Week it looks back on; without access the phone keeps the last one it got.
    weeklyReview:
      last && !heldBack
        ? weeklyReviewForPhone(
            review,
            review === null
              ? []
              : await smallerWinsOfWeek(scope, review.week.weekOf)
          )
        : undefined,
    // A whole list, so only the last page carries it, and only to a phone that keeps the turns it is about.
    conversations:
      last && asked.wantsCoachTurns ? await conversationsOf(scope) : null,
    // As for Conversations, since a turn says that the limit was reached.
    coachLimitRaisedAt:
      last && asked.wantsCoachTurns
        ? await spendCapRaisedAt(scope, asked.now)
        : undefined,
    // As for Conversations, since the turns carry the Workout Reviews themselves.
    workoutReviews:
      last && asked.wantsCoachTurns ? await workoutReviewsOf(scope) : null,
    exerciseChanges: await exerciseChangesOf(scope),
    exerciseMarks: await exerciseMarksOf(scope),
    // Large, so only on the last page, and only when the phone's copy is older.
    exerciseList: last ? await exerciseListOf(scope) : undefined,
  }
}

export type GatheredUpdatePage = Awaited<ReturnType<typeof gatherUpdatePage>>

// One page of an Update: what changed for the signed-in Athlete after the cursor, and the Import as it stands.
export const answerUpdate = async (c: Context<V1>) => {
  const after = decodeCursor(c.req.query('cursor'))
  if (!after.ok) return c.json({ error: 'invalid cursor' }, 400)
  const now = new Date()
  const gathered = await asSignedInAthlete(c, (scope) =>
    gatherUpdatePage(scope, {
      after,
      wantsCoachTurns: c.req.query('coachTurns') === '1',
      sentZone: c.req.header(TIME_ZONE_HEADER),
      foreground: c.req.query(FOREGROUND_PARAMETER) === '1',
      now,
      noticeAt: noticedAt(
        now,
        c.env.ENVIRONMENT,
        c.req.header(TEST_DAYS_AHEAD_HEADER)
      ),
      launch: launchSettingsOf(c.env),
    })
  )
  // Never the zone itself, which says roughly where the Athlete is.
  if (gathered.timeZone === 'refused')
    log({
      service: SERVICE,
      event: 'time zone refused',
      route: routePath(c),
    })
  return c.json(updatePageForPhone(gathered, after, c.req.query()))
}
