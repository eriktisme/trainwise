import { describe, expect, it } from 'vitest'

import { plannedDaysOf } from '@/domain/contexts/planning'
import { planSeason } from '@/domain/engine'
import { SCENARIOS } from '@/domain/engine/golden/scenarios'

import { isAnswered, type Match } from '../domain/match'
import type { ActivityInterval } from '../domain/activity'
import type { ActivityQuestion, QuestionReason } from '../domain/question'
import type {
  Band,
  PlannedDay,
  PlannedStep,
  PlannedWorkout,
} from '../domain/workout'
import { answerQuestion, type QuestionAnswered } from './answer-question'
import { explainActivity } from './explain-activity'
import { matchActivities } from './match-activities'
import { rateEffort } from './rate-effort'
import type {
  AthletesMatches,
  AthletesQuestions,
  StoredActivityToMatch,
  WorkoutReviews,
} from './ports'

// A Wednesday morning in UTC, so Monday has ended everywhere and Tuesday has not.
const NOW = new Date('2027-01-06T09:00:00Z')

const easyRun = (
  id: string,
  date: string,
  minutes = 45,
  movedFrom: string | null = null,
  swappedWith: string | null = null
): PlannedWorkout => ({
  id,
  date,
  movedFrom,
  swappedWith,
  sport: 'running',
  seconds: minutes * 60,
  trainingLoad: 40,
  effort: 3,
  steps: [
    {
      kind: 'steady',
      seconds: minutes * 60,
      pace: { low: 330, high: 370 },
      power: null,
      heartRate: { low: 130, high: 150 },
      trainingLoad: 40,
    },
  ],
})

const run = (
  id: string,
  day: string,
  minutes = 45,
  sport: StoredActivityToMatch['sport'] = 'running'
): StoredActivityToMatch => ({
  id,
  sport,
  day,
  seconds: minutes * 60,
  distanceMeters: minutes * 170,
  averageHeartRate: 140,
  averagePower: null,
  trainingLoad: 42,
  intervals: null,
  match: null,
  effort: null,
})

const inMemory = (
  days: readonly PlannedDay[],
  stored: readonly StoredActivityToMatch[]
) => {
  const activities = new Map(stored.map((each) => [each.id, each]))
  const missed = new Map<string, string>()
  const rematched: string[] = []
  const store = (id: string, match: Match) => {
    const activity = activities.get(id)
    if (activity !== undefined) activities.set(id, { ...activity, match })
  }
  const matches: AthletesMatches = {
    lock: async () => {},
    answer: async (id, match) => store(id, match),
    rematch: async (from, until) => {
      rematched.push(`${from}..${until}`)
    },
    activitiesOn: async (from, until) =>
      [...activities.values()].filter(
        (each) => each.day >= from && each.day <= until
      ),
    activity: async (id) => activities.get(id) ?? null,
    answeredWorkouts: async (from, until) =>
      new Set(
        [...activities.values()].flatMap(({ match }) =>
          match?.status === 'replaced' &&
          match.workoutDate >= from &&
          match.workoutDate <= until
            ? [match.workoutId]
            : []
        )
      ),
    doneAs: async (workoutId) =>
      [...activities.values()].find(
        ({ match }) =>
          match !== null &&
          'workoutId' in match &&
          match.workoutId === workoutId
      )?.id ?? null,
    save: async (next) => {
      let changed = 0
      for (const [id, match] of next) {
        if (isAnswered(activities.get(id)?.match ?? null)) continue
        changed += 1
        store(id, match)
      }
      return changed
    },
    markMissed: async (from, until, workouts) => {
      for (const [id, date] of missed)
        if (date >= from && date <= until) missed.delete(id)
      for (const workout of workouts)
        missed.set(workout.workoutId, workout.date)
    },
    unmarkMissed: async (workoutId) => {
      missed.delete(workoutId)
    },
  }
  const asked = new Map<
    string,
    ActivityQuestion & { withdrawn: boolean; painId: string | null }
  >()
  const reported: string[] = []
  const questions: AthletesQuestions = {
    ask: async (each) => {
      const fresh = each.filter(({ activityId }) => !asked.has(activityId))
      for (const { activityId, reasons, expiresOn } of fresh)
        asked.set(activityId, {
          reasons,
          expiresOn,
          answer: null,
          withdrawn: false,
          painId: null,
        })
      return fresh.length
    },
    withdraw: async (ids) => {
      for (const id of ids) {
        const question = asked.get(id)
        if (question !== undefined && question.answer === null)
          asked.set(id, { ...question, withdrawn: true })
      }
    },
    find: async (id) => asked.get(id) ?? null,
    hasActivity: async (id) => activities.has(id),
    answer: async (id, answer, painId) => {
      const question = asked.get(id)
      if (question === undefined || question.withdrawn) return false
      asked.set(id, { ...question, answer, painId })
      return true
    },
  }
  const workoutsPlanned = async (from: string, until: string) =>
    days.filter((day) => day.date >= from && day.date <= until)
  // Each ask as the outbox keeps it, by its Activity, once.
  const reviewsAsked = new Set<string>()
  const reviews: WorkoutReviews = {
    ask: async (id) => {
      reviewsAsked.add(id)
    },
    askAgain: async (id) => {
      reviewsAsked.add(`${id} again`)
    },
  }
  const reviewing = {
    matches,
    workoutsPlanned,
    reviews,
    today: () => NOW.toISOString().slice(0, 10),
    asks: async () => true,
  }
  return {
    match: (at = NOW, timeZone: string | null = null, asks = true) =>
      matchActivities({
        matches,
        questions,
        workoutsPlanned,
        now: () => at,
        timeZone,
        asks: async () => asks,
        reviews,
      }),
    rate: (activityId: string, effort: number | null) =>
      rateEffort(
        {
          ...reviewing,
          questions,
          efforts: {
            rate: async (id, rated) => {
              const activity = activities.get(id)
              if (activity !== undefined)
                activities.set(id, { ...activity, effort: rated })
            },
          },
        },
        { activityId, effort }
      ),
    reviewsAsked,
    explain: (explanation: Parameters<typeof explainActivity>[1]) =>
      explainActivity({ matches, workoutsPlanned }, explanation),
    answer: (
      answered: QuestionAnswered<{ readonly id: string }>,
      madeAt = NOW,
      timeZone: string | null = null
    ) =>
      answerQuestion(
        {
          ...reviewing,
          questions,
          reportPain: async ({ id }) => {
            reported.push(id)
          },
          timeZone,
        },
        answered,
        madeAt
      ),
    matchOf: (id: string): Match | null => activities.get(id)?.match ?? null,
    questionOf: (id: string) => asked.get(id) ?? null,
    add: (activity: StoredActivityToMatch) => {
      activities.set(activity.id, activity)
    },
    missed,
    rematched,
    reported,
  }
}

const MONDAY = '2027-01-04'
const TUESDAY = '2027-01-05'

describe('matching Activities to Workouts', () => {
  it('files a run on the day of a planned run as that Workout, and compares them', async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] }],
      [run('a-monday', MONDAY, 50)]
    )

    await athlete.match()

    expect(athlete.matchOf('a-monday')).toMatchObject({
      status: 'matched',
      workoutId: 'w-monday',
      comparison: {
        completion: 'completed',
        time: { planned: 2700, done: 3000, verdict: 'over' },
      },
    })
  })

  it('leaves a ride on a run day waiting for the Athlete, and the run missed once the day ends', async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] }],
      [run('a-ride', MONDAY, 60, 'cycling')]
    )

    await athlete.match()

    expect(athlete.matchOf('a-ride')).toEqual({ status: 'unmatched' })
    expect([...athlete.missed.keys()]).toEqual(['w-monday'])
  })

  it('does not call a Workout missed while its day has not ended everywhere', async () => {
    const athlete = inMemory(
      [{ date: TUESDAY, workouts: [easyRun('w-tuesday', TUESDAY)] }],
      []
    )

    await athlete.match()

    expect(athlete.missed.size).toBe(0)
  })

  it('marks a Workout missed once its day has ended where the Athlete is, not everywhere', async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] }],
      []
    )
    // Tuesday 00:30 in Amsterdam, when Monday has not yet ended in Hawaii.
    const afterMidnight = new Date('2027-01-04T23:30:00Z')

    await athlete.match(afterMidnight)
    expect(athlete.missed.size).toBe(0)

    await athlete.match(afterMidnight, 'Europe/Amsterdam')
    expect([...athlete.missed.keys()]).toEqual(['w-monday'])
  })

  it('takes a Workout back from the missed ones when its Activity arrives late', async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] }],
      []
    )
    await athlete.match()

    athlete.add(run('a-late', MONDAY))
    await athlete.match()

    expect(athlete.missed.size).toBe(0)
    expect(athlete.matchOf('a-late')).toMatchObject({ workoutId: 'w-monday' })
  })

  it('files a run done on the day its Workout was moved off as that Workout, so the later day does not plan it again', async () => {
    const THURSDAY = '2027-01-07'
    const athlete = inMemory(
      [
        { date: MONDAY, workouts: [] },
        {
          date: THURSDAY,
          workouts: [easyRun('w-moved', THURSDAY, 45, MONDAY)],
        },
      ],
      [run('a-before-the-move', MONDAY)]
    )

    await athlete.match()

    expect(athlete.matchOf('a-before-the-move')).toMatchObject({
      status: 'matched',
      workoutId: 'w-moved',
    })
  })

  describe('after a swap for Readiness, today’s long run moved to Thursday and Thursday’s easy run brought to today', () => {
    const THURSDAY = '2027-01-07'
    const LATER = new Date('2027-01-08T12:00:00Z')
    const swapped = (activities: StoredActivityToMatch[]) =>
      inMemory(
        [
          { date: MONDAY, workouts: [easyRun('w-easy-in', MONDAY, 45)] },
          {
            date: THURSDAY,
            workouts: [
              easyRun('w-long-out', THURSDAY, 90, MONDAY, 'w-easy-in'),
            ],
          },
        ],
        activities
      )

    it('files the long run done before the swap synced as the long run, and the easy run brought in its place is not missed', async () => {
      const athlete = swapped([run('a-long', MONDAY, 90)])

      await athlete.match(LATER, 'UTC')

      expect(athlete.matchOf('a-long')).toMatchObject({
        workoutId: 'w-long-out',
      })
      expect([...athlete.missed.keys()]).toEqual([])
    })

    it('calls the long run missed when only the easy run was done today', async () => {
      const athlete = swapped([run('a-easy', MONDAY, 45)])

      await athlete.match(LATER, 'UTC')

      expect(athlete.matchOf('a-easy')).toMatchObject({
        workoutId: 'w-easy-in',
      })
      expect([...athlete.missed.keys()]).toEqual(['w-long-out'])
    })

    it('files an easy run on Thursday as nothing it was swapped with, and keeps the easy run done today', async () => {
      const athlete = swapped([
        run('a-easy', MONDAY, 45),
        run('a-thursday', THURSDAY, 45),
      ])

      await athlete.match(LATER, 'UTC')

      expect(athlete.matchOf('a-easy')).toMatchObject({
        workoutId: 'w-easy-in',
      })
      expect(athlete.matchOf('a-thursday')).not.toMatchObject({
        workoutId: 'w-easy-in',
      })
      expect([...athlete.missed.keys()]).not.toContain('w-easy-in')
    })
  })

  it('never overwrites what the Athlete answered', async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] }],
      [{ ...run('a-monday', MONDAY), match: { status: 'not-training' } }]
    )

    await athlete.match()

    expect(athlete.matchOf('a-monday')).toEqual({ status: 'not-training' })
  })

  it('matches mobility to a mobility Workout, and files any other mobility as extra without asking', async () => {
    const mobility: PlannedWorkout = {
      ...easyRun('w-mobility', MONDAY, 20),
      sport: 'mobility',
      effort: null,
      steps: [],
    }
    const athlete = inMemory(
      [
        { date: MONDAY, workouts: [mobility] },
        { date: TUESDAY, workouts: [] },
      ],
      [
        run('a-stretch', MONDAY, 20, 'mobility'),
        run('a-yoga', TUESDAY, 30, 'mobility'),
      ]
    )

    await athlete.match()

    expect(athlete.matchOf('a-stretch')).toMatchObject({
      status: 'matched',
      workoutId: 'w-mobility',
    })
    expect(athlete.matchOf('a-yoga')).toEqual({ status: 'extra' })
  })

  it('leaves an Activity on a day no Season Plan covers alone', async () => {
    const athlete = inMemory(
      [{ date: TUESDAY, workouts: [] }],
      [run('a-history', MONDAY)]
    )

    await athlete.match()

    expect(athlete.matchOf('a-history')).toBeNull()
  })
})

describe("the Athlete's answer to an unmatched Activity", () => {
  const waiting = () =>
    inMemory(
      [
        { date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] },
        { date: TUESDAY, workouts: [] },
      ],
      [
        {
          ...run('a-ride', TUESDAY, 60, 'cycling'),
          match: { status: 'unmatched' },
        },
      ]
    )

  it('files it as done in place of a Workout, which is then not missed', async () => {
    const athlete = waiting()
    athlete.missed.set('w-monday', MONDAY)

    const answer = await athlete.explain({
      activityId: 'a-ride',
      answer: 'replaced',
      workoutId: 'w-monday',
    })

    expect(answer).toEqual({ status: 'accepted' })
    expect(athlete.matchOf('a-ride')).toMatchObject({
      status: 'replaced',
      workoutId: 'w-monday',
    })
    expect(athlete.missed.size).toBe(0)
  })

  it('files it as extra, or as not training, and may be changed', async () => {
    const athlete = waiting()

    await athlete.explain({ activityId: 'a-ride', answer: 'extra' })
    const changed = await athlete.explain({
      activityId: 'a-ride',
      answer: 'not-training',
    })

    expect(changed).toEqual({ status: 'accepted' })
    expect(athlete.matchOf('a-ride')).toEqual({ status: 'not-training' })
  })

  it('asks for the day of a Workout it no longer stands in for to be matched again', async () => {
    const athlete = waiting()
    await athlete.explain({
      activityId: 'a-ride',
      answer: 'replaced',
      workoutId: 'w-monday',
    })

    await athlete.explain({ activityId: 'a-ride', answer: 'extra' })

    expect(athlete.rematched).toEqual([`${MONDAY}..${MONDAY}`])
  })

  it('is refused for an Activity matched without asking', async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] }],
      [run('a-monday', MONDAY)]
    )
    await athlete.match()

    const answer = await athlete.explain({
      activityId: 'a-monday',
      answer: 'extra',
    })

    expect(answer).toMatchObject({ reason: 'activity not waiting' })
  })

  it('is refused for an Activity the Athlete does not have', async () => {
    const answer = await waiting().explain({
      activityId: 'a-unknown',
      answer: 'extra',
    })

    expect(answer).toMatchObject({ reason: 'activity not found' })
  })

  it('is refused for a Workout more than a week away', async () => {
    const far = '2027-01-20'
    const athlete = inMemory(
      [
        { date: TUESDAY, workouts: [] },
        { date: far, workouts: [easyRun('w-far', far)] },
      ],
      [
        {
          ...run('a-ride', TUESDAY, 60, 'cycling'),
          match: { status: 'unmatched' },
        },
      ]
    )

    const answer = await athlete.explain({
      activityId: 'a-ride',
      answer: 'replaced',
      workoutId: 'w-far',
    })

    expect(answer).toMatchObject({ reason: 'workout not found' })
  })

  it('is refused for a Workout another Activity already counts as', async () => {
    const athlete = waiting()
    athlete.add(run('a-monday', MONDAY))
    await athlete.match()

    const answer = await athlete.explain({
      activityId: 'a-ride',
      answer: 'replaced',
      workoutId: 'w-monday',
    })

    expect(answer).toMatchObject({ reason: 'workout already done' })
  })
})

describe('asking about an Activity', () => {
  const SUNDAY = '2027-01-03'
  const plannedOn = (...dates: string[]) =>
    dates.map((date) => ({ date, workouts: [easyRun(`w-${date}`, date)] }))
  // A 45-minute run held at this pace, in seconds per kilometre.
  const atPace = (id: string, day: string, pace: number) => ({
    ...run(id, day),
    distanceMeters: Math.round((2700 / pace) * 1000),
  })

  it('asks once about a run cut short, however often matching runs', async () => {
    const athlete = inMemory(plannedOn(MONDAY), [run('a-short', MONDAY, 30)])

    const first = await athlete.match()
    const again = await athlete.match()

    expect([first.asked, again.asked]).toEqual([1, 0])
    expect(athlete.questionOf('a-short')).toMatchObject({
      reasons: ['cut-short'],
      expiresOn: '2027-01-07',
      answer: null,
    })
  })

  it('asks nothing while the Athlete turned off looking at their Activities, and asks once they turn it back on', async () => {
    const athlete = inMemory(plannedOn(MONDAY), [run('a-short', MONDAY, 30)])

    const off = await athlete.match(NOW, null, false)
    const on = await athlete.match()

    expect([off.asked, on.asked]).toEqual([0, 1])
  })

  it('asks about a run well under its pace, or with a heart rate well above its band for the pace held', async () => {
    const athlete = inMemory(plannedOn(MONDAY, TUESDAY), [
      atPace('a-slow', MONDAY, 400),
      { ...run('a-hard', TUESDAY), averageHeartRate: 158 },
    ])

    await athlete.match()

    expect(athlete.questionOf('a-slow')?.reasons).toEqual(['off-target'])
    expect(athlete.questionOf('a-hard')?.reasons).toEqual(['hard-heart-rate'])
  })

  it('asks nothing about a run done as planned, a little slow, or faster than planned', async () => {
    const athlete = inMemory(plannedOn(SUNDAY, MONDAY, TUESDAY), [
      run('a-planned', SUNDAY),
      atPace('a-little-slow', MONDAY, 380),
      atPace('a-fast', TUESDAY, 300),
    ])

    const { asked } = await athlete.match()

    expect(asked).toBe(0)
  })

  it('asks nothing about an Activity older than the days a question waits', async () => {
    const FRIDAY = '2027-01-01'
    const athlete = inMemory(plannedOn(FRIDAY), [run('a-old', FRIDAY, 30)])

    await athlete.match()

    expect(athlete.matchOf('a-old')).toMatchObject({ status: 'matched' })
    expect(athlete.questionOf('a-old')).toBeNull()
  })

  it('withdraws a question once its Activity no longer departs, and never asks about it again', async () => {
    const athlete = inMemory(plannedOn(MONDAY), [run('a-run', MONDAY, 30)])
    await athlete.match()

    // As when the Provider sends the Activity again, corrected.
    athlete.add(run('a-run', MONDAY, 45))
    await athlete.match()
    const withdrawn = athlete.questionOf('a-run')
    athlete.add(run('a-run', MONDAY, 30))
    const again = await athlete.match()

    expect(withdrawn?.withdrawn).toBe(true)
    expect(again.asked).toBe(0)
    expect(
      await athlete.answer({ activityId: 'a-run', answer: 'on-purpose' })
    ).toMatchObject({ reason: 'question not waiting' })
  })
})

describe('asking the Coach for a Workout Review', () => {
  const plannedOn = (...dates: string[]) =>
    dates.map((date) => ({ date, workouts: [easyRun(`w-${date}`, date)] }))
  // At the fast end of the easy run's pace, at a heart rate within its band.
  const ahead = (id: string, day: string) => ({
    ...run(id, day),
    distanceMeters: Math.round((2700 / 332) * 1000),
  })

  it('waits for the answer to the question about a run cut short, then asks', async () => {
    const athlete = inMemory(plannedOn(MONDAY), [run('a-short', MONDAY, 30)])

    await athlete.match()
    const whileWaiting = [...athlete.reviewsAsked]
    await athlete.answer({ activityId: 'a-short', answer: 'on-purpose' })

    expect(whileWaiting).toEqual([])
    expect([...athlete.reviewsAsked]).toEqual(['a-short'])
  })

  it('asks once the question about it expired unanswered', async () => {
    const athlete = inMemory(plannedOn(MONDAY), [run('a-short', MONDAY, 30)])

    await athlete.match()
    await athlete.match(new Date('2027-01-09T09:00:00Z'))

    expect([...athlete.reviewsAsked]).toEqual(['a-short'])
  })

  it('asks at once for a run clearly ahead, and for none of an ordinary run or with looking at Activities off', async () => {
    const off = inMemory(plannedOn(MONDAY), [ahead('a-ahead', MONDAY)])
    const on = inMemory(plannedOn(MONDAY, TUESDAY), [
      ahead('a-ahead', MONDAY),
      run('a-ordinary', TUESDAY),
    ])

    await off.match(NOW, null, false)
    await on.match()

    expect([...off.reviewsAsked]).toEqual([])
    expect([...on.reviewsAsked]).toEqual(['a-ahead'])
  })

  it('asks when a rating puts an easy run far from what it intends, and to add to the review once a rating changes that', async () => {
    const athlete = inMemory(plannedOn(MONDAY), [run('a-easy', MONDAY)])
    await athlete.match()

    await athlete.rate('a-easy', 5)
    const near = [...athlete.reviewsAsked]
    await athlete.rate('a-easy', 7)
    await athlete.rate('a-easy', 4)

    expect(near).toEqual([])
    expect([...athlete.reviewsAsked]).toEqual(['a-easy', 'a-easy again'])
  })
})

describe("the Athlete's answer to a question about an Activity", () => {
  const asked = async () => {
    const athlete = inMemory(
      [{ date: MONDAY, workouts: [easyRun('w-monday', MONDAY)] }],
      [run('a-short', MONDAY, 30), run('a-unasked', TUESDAY)]
    )
    await athlete.match()
    return athlete
  }

  it('is kept, and may be changed', async () => {
    const athlete = await asked()

    await athlete.answer({ activityId: 'a-short', answer: 'on-purpose' })
    const changed = await athlete.answer({
      activityId: 'a-short',
      answer: 'too-tired',
    })

    expect(changed).toEqual({ status: 'accepted' })
    expect(athlete.questionOf('a-short')?.answer).toBe('too-tired')
  })

  it('hands "it hurt" to the pain rule, with the Pain Report it carries', async () => {
    const athlete = await asked()

    await athlete.answer({
      activityId: 'a-short',
      answer: 'it-hurt',
      pain: { id: 'pain-1' },
    })

    expect(athlete.reported).toEqual(['pain-1'])
    expect(athlete.questionOf('a-short')).toMatchObject({
      answer: 'it-hurt',
      painId: 'pain-1',
    })
  })

  it("counts when made before the question expired on the Athlete's own calendar, however late it arrives, and is refused once made after", async () => {
    const athlete = await asked()

    // 20:00 on the last day in New York is already the next day in UTC.
    const inTime = await athlete.answer(
      { activityId: 'a-short', answer: 'on-purpose' },
      new Date('2027-01-08T01:00:00Z'),
      'America/New_York'
    )
    const late = await athlete.answer(
      { activityId: 'a-short', answer: 'too-tired' },
      new Date('2027-01-08T08:00:00Z'),
      'America/New_York'
    )

    expect(inTime).toEqual({ status: 'accepted' })
    expect(late).toMatchObject({ reason: 'question not waiting' })
  })

  it('still hands "it hurt" to the pain rule once the question no longer waits, keeping no answer', async () => {
    const athlete = await asked()

    const expired = await athlete.answer(
      { activityId: 'a-short', answer: 'it-hurt', pain: { id: 'pain-late' } },
      new Date('2027-01-09T08:00:00Z')
    )
    const unasked = await athlete.answer({
      activityId: 'a-unasked',
      answer: 'it-hurt',
      pain: { id: 'pain-unasked' },
    })

    expect([expired, unasked]).toEqual([
      { status: 'accepted' },
      { status: 'accepted' },
    ])
    expect(athlete.reported).toEqual(['pain-late', 'pain-unasked'])
    expect(athlete.questionOf('a-short')?.answer).toBeNull()
  })

  it('is refused for an Activity never asked about, or one the Athlete does not have', async () => {
    const athlete = await asked()

    const unasked = await athlete.answer({
      activityId: 'a-unasked',
      answer: 'on-purpose',
    })
    const unknown = await athlete.answer({
      activityId: 'a-unknown',
      answer: 'on-purpose',
    })

    expect(unasked).toMatchObject({ reason: 'question not waiting' })
    expect(unknown).toMatchObject({ reason: 'activity not found' })
  })
})

describe("a Synthetic Athlete's season", () => {
  const DEPARTURES = [
    'cut-short',
    'off-target',
    'hard-heart-rate',
  ] as const satisfies readonly QuestionReason[]
  type Departure = (typeof DEPARTURES)[number]

  const middle = (band: Band | null) =>
    band === null ? null : (band.low + band.high) / 2
  const isMain = (step: PlannedStep) =>
    step.kind === 'work' || step.kind === 'steady'

  // Each step done in the middle of its bands, apart from how it departs.
  const partOf = (
    step: PlannedStep,
    departure: Departure | null
  ): ActivityInterval => {
    const seconds = step.seconds * (departure === 'cut-short' ? 0.6 : 1)
    const slow = departure === 'off-target' && isMain(step)
    // Slow is well past the slower edge of the band: a higher pace, a lower power.
    const pace =
      slow && step.pace !== null ? step.pace.high * 1.15 : middle(step.pace)
    const power =
      slow && step.power !== null ? step.power.low * 0.85 : middle(step.power)
    return {
      kind: isMain(step) ? 'work' : 'recovery',
      seconds,
      distanceMeters: pace === null ? null : (seconds / pace) * 1000,
      averageHeartRate:
        departure === 'hard-heart-rate' &&
        isMain(step) &&
        step.heartRate !== null
          ? step.heartRate.high * 1.08
          : middle(step.heartRate),
      averagePower: power,
      trainingLoad: step.trainingLoad,
    }
  }

  const doneAs = (
    workout: PlannedWorkout,
    departure: Departure | null
  ): StoredActivityToMatch => {
    const parts = workout.steps.map((step) => partOf(step, departure))
    const seconds =
      parts.reduce((sum, part) => sum + part.seconds, 0) ||
      (workout.seconds ?? 3600)
    const total = (measure: (part: ActivityInterval) => number | null) =>
      parts.some((part) => measure(part) === null)
        ? null
        : parts.reduce((sum, part) => sum + (measure(part) ?? 0), 0)
    const weighted = (measure: (part: ActivityInterval) => number | null) => {
      const sum = total((part) => {
        const value = measure(part)
        return value === null ? null : value * part.seconds
      })
      return sum === null || parts.length === 0 ? null : sum / seconds
    }
    return {
      id: `${workout.id}-done`,
      sport: workout.sport,
      day: workout.date,
      seconds,
      distanceMeters: total((part) => part.distanceMeters),
      averageHeartRate: weighted((part) => part.averageHeartRate),
      averagePower: weighted((part) => part.averagePower),
      trainingLoad: workout.trainingLoad ?? 100,
      intervals: parts.length > 1 ? parts : null,
      match: null,
      effort: null,
    }
  }

  const nextMorning = (day: string) =>
    new Date(Date.parse(`${day}T06:00:00Z`) + 24 * 60 * 60 * 1000)

  it.each(Object.keys(SCENARIOS))(
    'asks about %s only on the Activities that depart from their Workout, and never twice',
    async (key) => {
      const plan = planSeason(SCENARIOS[key] ?? fail(key))
      const days = plannedDaysOf('athlete', plan, plan.startsOn, '9999-12-31')
      const athlete = inMemory(days, [])
      const departed = new Map<string, Departure>()
      let endurance = 0
      let asked = 0
      // Every Workout done the day it is planned, every fifth run or ride departing, and matched the morning after.
      for (const { date, workouts } of days) {
        for (const workout of workouts) {
          const departs =
            (workout.sport === 'running' || workout.sport === 'cycling') &&
            workout.seconds !== null &&
            ++endurance % 5 === 0
          const departure = departs
            ? (DEPARTURES[(endurance / 5) % DEPARTURES.length] ?? null)
            : null
          const activity = doneAs(workout, departure)
          if (departure !== null) departed.set(activity.id, departure)
          athlete.add(activity)
        }
        asked += (await athlete.match(nextMorning(date))).asked
      }

      const questions = [...departed.keys()].map((id) => [
        id,
        athlete.questionOf(id)?.reasons,
      ])
      expect(departed.size).toBeGreaterThan(5)
      expect(questions).toEqual(
        [...departed].map(([id, departure]) => [id, [departure]])
      )
      expect(asked).toBe(departed.size)
    }
  )
})

const fail = (key: string): never => {
  throw new Error(`No scenario ${key}.`)
}
