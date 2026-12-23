import type { PlannedPhase, PlannedReason, SeasonPlanVersion } from './index'

/*
 * What approving a Draft makes of the Season Plan, as examples the backend's
 * and the app's specs both assert, since each applies the rule in its own
 * code: `approveSeasonPlan` there, and `approving` for the Draft card and an
 * approval made offline. Only specs import this file, so neither ships it.
 */

export interface ExampleWorkout {
  /** Its day and place, which its ID comes from, so it opens with its date. */
  readonly key: string
  readonly kind: string
  readonly sport: 'running' | 'cycling' | 'strength' | 'mobility'
  readonly minutes: number | null
  readonly trainingLoad: number | null
  /** The fastest pace of a run's one step, in seconds per kilometre, by its Threshold. */
  readonly pace?: number
  /** The one Exercise of a strength or mobility session. */
  readonly exercise?: string
  /** What it trains, the first reason it carries. */
  readonly aim?: string
  /** Whether it says its Week's load set its length, the other reason it may carry. */
  readonly byLoad?: true
  /** The time off its day falls in, a reason it carries on such a day. */
  readonly limit?: PlannedReason
  /** The minutes of its one step, when they are not the Workout's own, which no true Workout has. */
  readonly stepMinutes?: number
}

export interface ExampleWeek {
  readonly startsOn: string
  readonly trainingLoad: number
  readonly minutes: number
  /** Its reasons' codes, of those the phone is sent. */
  readonly reasons: readonly string[]
  readonly workouts: readonly ExampleWorkout[]
}

export interface ExamplePlan {
  readonly startsOn: string
  readonly phases: readonly (Pick<
    PlannedPhase,
    'kind' | 'startsOn' | 'endsOn'
  > & { readonly weeks: readonly ExampleWeek[] })[]
}

export interface DraftApprovalExample {
  readonly name: string
  readonly today: string
  /** Whether the Athlete trained today, whether or not it was matched to a Workout. */
  readonly trainedToday: boolean
  /** The keys of the Workouts an Activity carried out. */
  readonly done: readonly string[]
  readonly current: ExamplePlan
  readonly draft: ExamplePlan
  /** The current Season Plan once the Draft is approved, as the phone shows it. */
  readonly approved: ExamplePlan
}

export const dateOfExample = ({ key }: ExampleWorkout) => key.slice(0, 10)

/** A Version, as TrainWise sends it or the phone keeps it, in an example's words: each Workout with the step, exercise and reason it names. */
export const exampleOf = (
  version: Pick<
    SeasonPlanVersion,
    'startsOn' | 'phases' | 'steps' | 'targets' | 'exerciseLists'
  > & { readonly reasons?: readonly PlannedReason[] | null },
  keyOfId: (id: string) => string
): ExamplePlan => ({
  startsOn: version.startsOn,
  phases: version.phases.map(({ kind, startsOn, endsOn, weeks }) => ({
    kind,
    startsOn,
    endsOn,
    weeks: weeks.map((week) => ({
      startsOn: week.startsOn,
      trainingLoad: week.trainingLoad,
      minutes: week.minutes,
      reasons: (week.reasons ?? []).map(
        (at) => version.reasons?.[at]?.code ?? `no reason at ${at}`
      ),
      workouts: week.workouts.map((workout) => {
        const step = version.steps?.[workout.steps?.[0] ?? -1]
        const bands =
          step?.targets === undefined
            ? version.targets?.find(
                (each) =>
                  each.sport === workout.sport &&
                  each.intensity === step?.intensity
              )
            : version.targets?.[step.targets]
        const [exercise] =
          version.exerciseLists?.[workout.exerciseList ?? -1] ?? []
        const reasons = (workout.reasons ?? []).map(
          (at) => version.reasons?.[at]
        )
        const aim = reasons[0]?.params.aim
        const byLoad = reasons.some((reason) => reason?.code === 'week-load')
        const limit = reasons.find(
          (reason) =>
            reason?.code === 'restriction' ||
            reason?.code === 'sports-still-possible'
        )
        return {
          key: keyOfId(workout.id ?? ''),
          kind: workout.kind,
          sport: workout.sport,
          minutes: workout.minutes,
          trainingLoad: workout.trainingLoad,
          ...(bands?.pace === undefined ? {} : { pace: bands.pace.low }),
          ...(exercise === undefined ? {} : { exercise: exercise.exercise }),
          ...(aim === undefined ? {} : { aim: `${aim}` }),
          ...(byLoad ? { byLoad } : {}),
          ...(limit === undefined ? {} : { limit }),
          ...(step?.minutes === undefined ? {} : { stepMinutes: step.minutes }),
        }
      }),
    })),
  })),
})

const run = (
  day: string,
  minutes: number,
  { pace = 330, kind = 'easy', aim = 'aerobic', trainingLoad = minutes } = {}
): ExampleWorkout => ({
  key: `${day}/0`,
  kind,
  sport: 'running',
  minutes,
  trainingLoad,
  pace,
  aim,
})

const ride = (day: string, minutes: number): ExampleWorkout => ({
  key: `${day}/0`,
  kind: 'long',
  sport: 'cycling',
  minutes,
  trainingLoad: minutes,
  aim: 'aerobic',
})

const lift = (day: string, exercise = 'back-squat'): ExampleWorkout => ({
  key: `${day}/strength-0`,
  kind: 'strength',
  sport: 'strength',
  minutes: 40,
  trainingLoad: 30,
  exercise,
  aim: 'strength',
})

// Its own load, which its Week's leaves out.
const mobility = (day: string): ExampleWorkout => ({
  key: `${day}/mobility-0`,
  kind: 'mobility',
  sport: 'mobility',
  minutes: 20,
  trainingLoad: 5,
  exercise: 'hip-opener',
  aim: 'mobility',
})

const race = (day: string): ExampleWorkout => ({
  key: `${day}/race-0193a1b2-0000-7000-8000-0000000000e1`,
  kind: 'goal-event',
  sport: 'running',
  minutes: null,
  trainingLoad: null,
  aim: 'race',
})

const week = (
  startsOn: string,
  trainingLoad: number,
  minutes: number,
  workouts: readonly ExampleWorkout[],
  reasons: readonly string[] = []
): ExampleWeek => ({ startsOn, trainingLoad, minutes, reasons, workouts })

// The Sunday of the Week from `monday`.
const sundayOf = (monday: string) =>
  new Date(Date.parse(monday) + 6 * 86_400_000).toISOString().slice(0, 10)

const phase = (kind: string, ...weeks: readonly ExampleWeek[]) => ({
  kind,
  startsOn: weeks[0]?.startsOn ?? '',
  endsOn: sundayOf(weeks.at(-1)?.startsOn ?? ''),
  weeks,
})

const plan = (
  startsOn: string,
  ...phases: ExamplePlan['phases']
): ExamplePlan => ({ startsOn, phases })

// Wednesday of the Week from Monday 7 December.
const TODAY = '2026-12-09'
const TODAYS_RUN = `${TODAY}/0`

const longRun = run('2026-12-12', 70, { kind: 'long', aim: 'endurance' })
// A hard session today, and an easy one at another place of the day.
const hardRunOf = (minutes: number, trainingLoad: number) =>
  run(TODAY, minutes, { kind: 'hard', aim: 'threshold', trainingLoad })
const hardRun = hardRunOf(60, 60)
const easyRun = (place: number, minutes: number): ExampleWorkout => ({
  ...run(TODAY, minutes, { pace: 345 }),
  key: `${TODAY}/${place}`,
})
const easyRide = (place: number, minutes: number): ExampleWorkout => ({
  ...ride(TODAY, minutes),
  key: `${TODAY}/${place}`,
  kind: 'easy',
})
const noRunning: PlannedReason = {
  code: 'restriction',
  params: { interruption: 'knee', restriction: 'no-running' },
}
const noBike: PlannedReason = {
  code: 'sports-still-possible',
  params: { interruption: 'holiday', kind: 'holiday', sports: 'running' },
}
const build = phase(
  'build',
  week('2026-12-21', 60, 60, [run('2026-12-22', 60)])
)
const pastWeek = week(
  '2026-11-30',
  100,
  100,
  [run('2026-12-01', 40), run('2026-12-05', 60)],
  ['strength-no-room']
)

export const DRAFT_APPROVAL_EXAMPLES: readonly DraftApprovalExample[] = [
  {
    // #251, and #366: the Week's load, minutes and reasons stay true to the Workouts it holds.
    name: 'keeps today and a later day done early, and drops a Week reason judged on what the Draft planned there',
    today: TODAY,
    trainedToday: true,
    done: [TODAYS_RUN, '2026-12-11/0'],
    current: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 190, 190, [
          run(TODAY, 50),
          ride('2026-12-11', 90),
          run('2026-12-12', 50),
        ])
      )
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week(
          '2026-12-07',
          130,
          140,
          [lift(TODAY), run('2026-12-11', 30), longRun],
          ['long-too-short']
        )
      )
    ),
    approved: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 210, 210, [
          run(TODAY, 50),
          ride('2026-12-11', 90),
          longRun,
        ])
      )
    ),
  },
  {
    // #366.
    name: 'keeps the reasons of a Week whose kept day the Draft planned the same',
    today: TODAY,
    trainedToday: true,
    done: [TODAYS_RUN],
    current: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 90, 100, [run(TODAY, 60), lift('2026-12-12')])
      )
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 60, 60, [run(TODAY, 60)], ['strength-no-room'])
      )
    ),
    approved: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 60, 60, [run(TODAY, 60)], ['strength-no-room'])
      )
    ),
  },
  {
    // #266.
    name: "keeps today's paces on today's run, and the new Threshold's on the Draft's own",
    today: TODAY,
    trainedToday: true,
    done: [TODAYS_RUN],
    current: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 100, 100, [
          run(TODAY, 50, { pace: 330 }),
          run('2026-12-12', 50, { pace: 330 }),
        ])
      )
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 100, 100, [
          run(TODAY, 50, { pace: 315 }),
          run('2026-12-12', 50, { pace: 315 }),
        ])
      )
    ),
    approved: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 100, 100, [
          run(TODAY, 50, { pace: 330 }),
          run('2026-12-12', 50, { pace: 315 }),
        ])
      )
    ),
  },
  {
    // #474.
    name: "keeps every day before the Draft's first, its Phase counting on",
    today: TODAY,
    trainedToday: true,
    done: [TODAYS_RUN],
    current: plan(
      '2026-11-30',
      phase(
        'base',
        pastWeek,
        week('2026-12-07', 145, 145, [
          run('2026-12-08', 40),
          run(TODAY, 45),
          run('2026-12-12', 60),
        ]),
        week('2026-12-14', 40, 40, [run('2026-12-15', 40)])
      )
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 90, 90, [run('2026-12-12', 90)]),
        week('2026-12-14', 50, 50, [run('2026-12-15', 50)])
      ),
      build
    ),
    approved: plan(
      '2026-11-30',
      phase(
        'base',
        pastWeek,
        week('2026-12-07', 175, 175, [
          run('2026-12-08', 40),
          run(TODAY, 45),
          run('2026-12-12', 90),
        ]),
        week('2026-12-14', 50, 50, [run('2026-12-15', 50)])
      ),
      build
    ),
  },
  {
    // #474.
    name: 'ends the earlier Phase where a Draft that starts another begins',
    today: TODAY,
    trainedToday: true,
    done: [TODAYS_RUN],
    current: plan(
      '2026-11-30',
      phase(
        'base',
        pastWeek,
        week('2026-12-07', 45, 45, [run(TODAY, 45)]),
        week('2026-12-14', 40, 40, [run('2026-12-15', 40)])
      )
    ),
    draft: plan(TODAY, phase('build', week('2026-12-07', 70, 70, [longRun]))),
    approved: plan(
      '2026-11-30',
      phase('base', pastWeek),
      phase('build', week('2026-12-07', 115, 115, [run(TODAY, 45), longRun]))
    ),
  },
  {
    name: 'keeps a race today and a rest day before it, whatever the Draft plans there',
    today: TODAY,
    trainedToday: true,
    done: [race(TODAY).key],
    current: plan(
      '2026-12-08',
      phase('taper', week('2026-12-07', 0, 0, [race(TODAY)]))
    ),
    draft: plan(
      '2026-12-08',
      phase(
        'base',
        week('2026-12-07', 130, 130, [
          run('2026-12-08', 30),
          run(TODAY, 30),
          longRun,
        ])
      )
    ),
    approved: plan(
      '2026-12-08',
      phase('base', week('2026-12-07', 70, 70, [race(TODAY), longRun]))
    ),
  },
  {
    name: 'keeps a Workout done up to a week early, and leaves one done earlier still to the Draft',
    today: TODAY,
    trainedToday: true,
    done: ['2026-12-16/0', '2026-12-17/0'],
    current: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 0, 0, []),
        week('2026-12-14', 90, 90, [
          run('2026-12-16', 45),
          run('2026-12-17', 45),
        ])
      )
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 0, 0, []),
        week('2026-12-14', 60, 60, [
          run('2026-12-16', 30),
          run('2026-12-17', 30),
        ])
      )
    ),
    approved: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 0, 0, []),
        week('2026-12-14', 75, 75, [
          run('2026-12-16', 45),
          run('2026-12-17', 30),
        ])
      )
    ),
  },
  {
    // #566.
    name: "takes today's Workout out with time off from its Sport, and lets no strength in, while nothing today is done",
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase('base', week('2026-12-07', 120, 120, [run(TODAY, 50), longRun]))
    ),
    draft: plan(
      TODAY,
      phase('base', week('2026-12-07', 100, 110, [lift(TODAY), longRun]))
    ),
    approved: plan(TODAY, phase('base', week('2026-12-07', 70, 70, [longRun]))),
  },
  {
    // #566.
    name: 'keeps today with time off from today once the Athlete trained, matched to no Workout',
    today: TODAY,
    trainedToday: true,
    done: [],
    current: plan(
      TODAY,
      phase('base', week('2026-12-07', 120, 120, [run(TODAY, 50), longRun]))
    ),
    draft: plan(TODAY, phase('base', week('2026-12-07', 70, 70, [longRun]))),
    approved: plan(
      TODAY,
      phase('base', week('2026-12-07', 120, 120, [run(TODAY, 50), longRun]))
    ),
  },
  {
    // #566.
    name: 'eases today in place and lets an easy Workout in, within what today held',
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase('base', week('2026-12-07', 90, 100, [hardRun, lift(TODAY)]))
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week(
          '2026-12-07',
          125,
          125,
          [run(TODAY, 40, { pace: 345 }), easyRun(1, 20), easyRun(2, 65)],
          ['strength-no-room']
        )
      )
    ),
    approved: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 60, 60, [
          run(TODAY, 40, { pace: 345 }),
          easyRun(1, 20),
        ])
      )
    ),
  },
  {
    name: "cuts a longer easy Workout to the minutes of today's hard one, and drops why it was longer",
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase('base', week('2026-12-07', 140, 124, [hardRunOf(54, 70), longRun]))
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 116, 130, [
          { ...easyRun(0, 60), trainingLoad: 46, byLoad: true },
          longRun,
        ])
      )
    ),
    approved: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 111, 124, [
          { ...easyRun(0, 54), trainingLoad: 41 },
          longRun,
        ])
      )
    ),
  },
  {
    name: "eases today's hard Workout with the easy one of its own Sport first, at another place of the day",
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase('base', week('2026-12-07', 70, 54, [hardRunOf(54, 70)]))
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 90, 90, [easyRide(0, 30), easyRun(1, 60)])
      )
    ),
    approved: plan(
      TODAY,
      phase('base', week('2026-12-07', 54, 54, [easyRun(0, 54)]))
    ),
  },
  {
    name: "replaces today's hard run with an easy ride, cut to its minutes, when an injury rules out running",
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase('base', week('2026-12-07', 70, 54, [hardRunOf(54, 70)]))
    ),
    draft: plan(
      TODAY,
      phase('base', week('2026-12-07', 60, 60, [easyRide(0, 60)]))
    ),
    approved: plan(
      TODAY,
      phase('base', week('2026-12-07', 54, 54, [easyRide(0, 54)]))
    ),
  },
  {
    name: "eases the hard Workout of the easy one's Sport, and takes out another the Draft leaves no Sport for",
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 130, 99, [
          { ...easyRide(0, 54), kind: 'hard', trainingLoad: 70 },
          { ...hardRunOf(45, 60), key: `${TODAY}/1` },
        ])
      )
    ),
    draft: plan(
      TODAY,
      phase('base', week('2026-12-07', 60, 60, [easyRun(0, 60)]))
    ),
    approved: plan(
      TODAY,
      phase('base', week('2026-12-07', 45, 45, [easyRun(1, 45)]))
    ),
  },
  {
    name: "keeps today's hard run beside a new easy ride when the Draft still plans a hard run",
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase('base', week('2026-12-07', 70, 54, [hardRunOf(54, 70)]))
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 110, 90, [hardRunOf(60, 80), easyRide(1, 30)])
      )
    ),
    approved: plan(
      TODAY,
      phase('base', week('2026-12-07', 70, 54, [hardRunOf(54, 70)]))
    ),
  },
  {
    name: "keeps today's hard Workout when the easy one cut to its minutes would still be heavier",
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase('base', week('2026-12-07', 40, 54, [hardRunOf(54, 40)]))
    ),
    draft: plan(
      TODAY,
      phase('base', week('2026-12-07', 60, 60, [easyRun(0, 60)]))
    ),
    approved: plan(
      TODAY,
      phase('base', week('2026-12-07', 40, 54, [hardRunOf(54, 40)]))
    ),
  },
  {
    name: "replaces today's easy run with an easy ride, cut to its minutes, when time off rules out running",
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase('base', week('2026-12-07', 45, 45, [easyRun(0, 45)]))
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 60, 60, [{ ...easyRide(0, 60), limit: noRunning }])
      )
    ),
    approved: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 45, 45, [{ ...easyRide(0, 45), limit: noRunning }])
      )
    ),
  },
  {
    name: "takes today's long run out when time off rules out running and the easy ride would be heavier",
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 40, 60, [
          run(TODAY, 60, { kind: 'long', trainingLoad: 40 }),
        ])
      )
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 60, 60, [{ ...easyRide(0, 60), limit: noRunning }])
      )
    ),
    approved: plan(TODAY, phase('base', week('2026-12-07', 0, 0, []))),
  },
  {
    name: "takes today's ride out on a holiday without a bike, and lets no hard run in",
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase('base', week('2026-12-07', 90, 90, [ride(TODAY, 90)]))
    ),
    draft: plan(
      TODAY,
      phase('base', week('2026-12-07', 60, 60, [{ ...hardRun, limit: noBike }]))
    ),
    approved: plan(TODAY, phase('base', week('2026-12-07', 0, 0, []))),
  },
  {
    name: "keeps today's easy run when the Draft plans a ride in its place and time off still allows running",
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase('base', week('2026-12-07', 45, 45, [easyRun(0, 45)]))
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 45, 45, [
          {
            ...easyRide(0, 45),
            limit: {
              ...noRunning,
              params: { ...noRunning.params, restriction: 'easy-only' },
            },
          },
        ])
      )
    ),
    approved: plan(
      TODAY,
      phase('base', week('2026-12-07', 45, 45, [easyRun(0, 45)]))
    ),
  },
  {
    // #566.
    name: 'never makes today harder',
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase('base', week('2026-12-07', 50, 50, [run(TODAY, 50)]))
    ),
    draft: plan(
      TODAY,
      phase('base', week('2026-12-07', 100, 110, [run(TODAY, 70), lift(TODAY)]))
    ),
    approved: plan(
      TODAY,
      phase('base', week('2026-12-07', 50, 50, [run(TODAY, 50)]))
    ),
  },
  {
    // #566.
    name: 'keeps a race today that the Draft leaves out',
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      TODAY,
      phase('taper', week('2026-12-07', 0, 0, [race(TODAY)]))
    ),
    draft: plan(
      TODAY,
      phase('base', week('2026-12-07', 100, 100, [run(TODAY, 30), longRun]))
    ),
    approved: plan(
      TODAY,
      phase('base', week('2026-12-07', 70, 70, [race(TODAY), longRun]))
    ),
  },
  {
    name: 'keeps today as it is when the Draft starts tomorrow',
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      '2026-11-30',
      phase(
        'base',
        pastWeek,
        week('2026-12-07', 120, 120, [run(TODAY, 50), longRun])
      )
    ),
    draft: plan(
      '2026-12-10',
      phase('base', week('2026-12-07', 60, 60, [run('2026-12-10', 60)]))
    ),
    approved: plan(
      '2026-11-30',
      phase(
        'base',
        pastWeek,
        week('2026-12-07', 110, 110, [run(TODAY, 50), run('2026-12-10', 60)])
      )
    ),
  },
  {
    name: "keeps the plan's first day when a Draft is approved in its first Week",
    today: TODAY,
    trainedToday: true,
    done: [TODAYS_RUN],
    current: plan(
      '2026-12-07',
      phase(
        'base',
        week('2026-12-07', 90, 90, [run('2026-12-07', 40), run(TODAY, 50)])
      )
    ),
    draft: plan(TODAY, phase('base', week('2026-12-07', 70, 70, [longRun]))),
    approved: plan(
      '2026-12-07',
      phase(
        'base',
        week('2026-12-07', 160, 160, [
          run('2026-12-07', 40),
          run(TODAY, 50),
          longRun,
        ])
      )
    ),
  },
  {
    name: "counts a kept mobility session in its Week's minutes, never in its load",
    today: TODAY,
    trainedToday: true,
    done: ['2026-12-11/mobility-0'],
    current: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 50, 70, [run(TODAY, 50), mobility('2026-12-11')]),
        week('2026-12-14', 0, 0, [])
      )
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 70, 70, [longRun]),
        week('2026-12-14', 0, 0, [])
      )
    ),
    approved: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 120, 140, [
          run(TODAY, 50),
          mobility('2026-12-11'),
          longRun,
        ]),
        week('2026-12-14', 0, 0, [])
      )
    ),
  },
  {
    name: "keeps a Week's reasons when a kept day is planned the same beside new paces",
    today: TODAY,
    trainedToday: true,
    done: [TODAYS_RUN],
    current: plan(
      TODAY,
      phase(
        'base',
        week('2026-12-07', 100, 100, [run(TODAY, 50), run('2026-12-12', 50)])
      )
    ),
    draft: plan(
      TODAY,
      phase(
        'base',
        week(
          '2026-12-07',
          100,
          100,
          [run(TODAY, 50), run('2026-12-12', 50, { pace: 315 })],
          ['strength-no-room']
        )
      )
    ),
    approved: plan(
      TODAY,
      phase(
        'base',
        week(
          '2026-12-07',
          100,
          100,
          [run(TODAY, 50), run('2026-12-12', 50, { pace: 315 })],
          ['strength-no-room']
        )
      )
    ),
  },
  {
    name: 'leaves out a season that ended before the day before the Draft starts',
    today: TODAY,
    trainedToday: false,
    done: [],
    current: plan(
      '2026-11-23',
      phase('taper', week('2026-11-23', 40, 40, [run('2026-11-24', 40)]))
    ),
    draft: plan(TODAY, phase('base', week('2026-12-07', 70, 70, [longRun]))),
    approved: plan(TODAY, phase('base', week('2026-12-07', 70, 70, [longRun]))),
  },
]
