import type {
  ForecastReason,
  PlannedExercise,
  PlannedReason,
} from '@repo/contracts'
import { StatusBar } from 'expo-status-bar'
import { type ReactNode, startTransition, useActionState } from 'react'
import { useColorScheme, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { ScopedTheme } from 'uniwind'

import { hoursChartLabel, rangeStart, weeklyHours } from '@/analytics/hours'
import { bestPower } from '@/analytics/performance'
import { PerformanceTile } from '@/analytics/performance-tile'
import { cardShare } from '@/progress/easy-and-hard'
import { EasyShareCard, EasyWeeks } from '@/progress/easy-and-hard-view'
import { bestsOf, latestNew } from '@/progress/bests'
import { BestRows, NewBestCard, PowerCurveChart } from '@/progress/bests-view'
import {
  easyPaceSign,
  forecastSign,
  thresholdSign,
} from '@/progress/getting-fitter'
import { HeadlineCard } from '@/progress/progress-index'
import { SignSection } from '@/progress/sign-section'
import { ChartSection } from '@/charts/chart-section'
import { ChartTable } from '@/charts/chart-table'
import { HoursChart } from '@/charts/hours-chart'
import { Legend } from '@/charts/legend'
import { TrendChart } from '@/charts/trend-chart'
import { WeekBar } from '@/charts/week-bar'
import { addDays, conditionByDay } from '@/condition/condition'
import {
  conditionRows,
  daysSince,
  describeTrend,
  trendChartLabel,
} from '@/condition/describe'
import { describeForecast, reasonRows } from '@/forecast/describe'
import { goalEventLine } from '@/forecast/goal-event-line'
import { GoalEventLineView } from '@/forecast/goal-event-line-view'
import { raceRecapView } from '@/race-recap/recap'
import { NextCard, RaceResult, RecoveryCard } from '@/race-recap/recap-view'
import {
  SAMPLE_RACE_DAY,
  SAMPLE_RACE_INSIDE,
  SAMPLE_RACE_SLOWER,
} from '@/race-recap/samples'
import { shareCardOf } from '@/race-recap/share'
import { limiterFirst, workOnOf } from '@/progress/what-to-work-on'
import { GoalEventWorkView } from '@/progress/what-to-work-on-view'
import { ShareCard } from '@/race-recap/share-card'
import {
  CLOSE_HALF,
  FAR_MARATHON,
  FAST_FIVE_K,
  HALF_MARATHON,
  NOTHING_TO_GO_ON,
  RIDE_NO_POWER,
  THIN_TEN_K,
} from '@/forecast/fixtures'
import {
  ForecastHistory,
  ForecastReasons,
  ForecastSummary,
  ForecastTargets,
  RaceForecastCard,
} from '@/forecast/forecast-view'
import { NextDays, WeekLine } from '@/home/sections'
import { nextDaysOf, todayOf, weekGlance } from '@/home/today'
import { painAdvice } from '@/pain/advice'
import { phase, week, workout } from '@/plan/fixtures'
import type { Offer, PricedPlan } from '@/subscription/offer'
import type { Bought } from '@/subscription/outcome'
import {
  AccessSlow,
  PaywallContent,
  PaywallFooter,
  paywallTitle,
} from '@/subscription/paywall-view'
import type { EntitlementRow } from '@/subscription/entitlement'
import { SubscriptionView } from '@/subscription/subscription-view'
import { summaryOf } from '@/subscription/summary'
import type { OfferState } from '@/subscription/use-offer'
import type { WeeklyReviewRow } from '@/weekly-review/rows'
import { weeklyReviewView } from '@/weekly-review/view'
import {
  HomeWeeklyReviewRow,
  WeeklyReviewContent,
  type WeeklyReviewShown,
} from '@/weekly-review/weekly-review'
import { weeksOf } from '@/plan/week'
import { stepsOf, whyLaidOut } from '@/plan/workout-detail'
import { WorkoutView } from '@/plan/workout-view'
import { dateOf, dayOf } from '@/plan/days'
import {
  sampleReadiness,
  sampleRow,
  type SampleName,
  sampleWellness,
} from '@/readiness/fixtures'
import { CheckInAnswered, CheckInQuestions } from '@/readiness/check-in-card'
import { DateLine } from '@/readiness/readiness-word'
import { ReadinessDetail } from '@/readiness/readiness-view'
import { formatDate } from '@/format/format'
import { weekOf } from '@/readiness/week'
import { Avatar } from '@/ui/avatar'
import { RangeBar } from '@/ui/range-bar'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { CheckList } from '@/ui/check-list'
import { ChoiceList } from '@/ui/choice-list'
import { Choice, ChoiceGrid } from '@/ui/choice'
import { DateField } from '@/ui/date-field'
import { ListRow } from '@/ui/list-row'
import { SwipeRow } from '@/ui/swipe-row'
import { NumberedSteps } from '@/ui/numbered-steps'
import { Screen } from '@/ui/screen'
import { SegmentedControl } from '@/ui/segmented-control'
import { SPORT_FILLS, sportLabel } from '@/ui/sport'
import { SportDot } from '@/ui/sport-dot'
import { Stat, StatGrid } from '@/ui/stat'
import * as haptics from '@/ui/haptics'
import { InsightDetail } from '@/insights/insight-sheet'
import { WinCard, WinRow } from '@/insights/win-banner'
import { LikeSwapCard, MarkBadge } from '@/strength/mark-toggles'
import type { WorkoutReviewView } from '@/workout-reviews/view'
import {
  WorkoutReviewCard,
  WorkoutReviewDetail,
} from '@/workout-reviews/workout-reviews'
import type { InsightRow } from '@/insights/rows'
import { type InsightView, insightView } from '@/insights/view'
import type { CoachStatus } from '@/coach/status'
import { insightItem, WaitingList } from '@/waiting/waiting'
import { CoachCardView } from '@/coach/cards/coach-card'
import {
  SAMPLE_FORECAST_CARD,
  SAMPLE_FORECAST_NO_RANGE,
  SAMPLE_READINESS_CARD,
  SAMPLE_TODAY as CARD_TODAY,
  SAMPLE_WEEK_AHEAD,
  SAMPLE_WEEK_CARD,
  SAMPLE_WORKOUT_CARD,
} from '@/coach/cards/samples'
import { AccessEndedLine } from '@/subscription/ended'
import { Unasked } from '@/coach/turn-view'
import { ProposalAnswered, ProposalCard } from '@/plan/proposal-card'
import { WeekBars } from '@/plan/week-bars'
import { DeclinedDraft, DraftCard, StaleDraft } from '@/coach/pain-draft-card'
import { DraftedTimeOff } from '@/coach/time-off-draft-card'
import { DraftCard as PlanDraftCard } from '@/plan/draft-card'
import { NotPlannedNote } from '@/plan/not-planned-note'
import {
  proposalReasonLines,
  type ProposalView,
  WAITS_FOR_CHANGE,
  WAITS_FOR_PLAN,
} from '@/plan/proposal-view'
import { DRAFT_MOVED_ON, DRAFT_WAITS, type PlanRow } from '@/plan/rows'
import {
  missedLines,
  weekReasonLines,
  workoutReasonLines,
} from '@/plan/workout-reasons'
import { fadeIn, settleIn, useReduceMotion } from '@/ui/motion'
import { answerView } from '@/what-if/answer'
import { ChangedWeeks, EventCompare, NotProposal } from '@/what-if/answer-parts'
import {
  Placeholder,
  PlaceholderBlock,
  PlaceholderRows,
} from '@/ui/placeholder'
import { useSavedConfirmation } from '@/ui/saved'
import { EmptyState, ErrorState, LoadingState } from '@/ui/states'
import { Icon } from '@/ui/icon'
import { Mark } from '@/ui/mark'
import { StepProgress } from '@/ui/step-progress'
import { BulletList } from '@/ui/bullet-list'
import { ButtonPair } from '@/ui/button-pair'
import { AiLabel } from '@/coach/ai-label'
import { SETUP_STEPS } from '@/setup/steps'
import { Stepper } from '@/ui/stepper'
import { SwitchRow } from '@/ui/switch-row'
import { TimeRow } from '@/ui/time-row'
import { Chip } from '@/ui/chip'
import { type Tab, TabBar } from '@/ui/tab-bar'
import { WidgetSamples } from '@/widgets/widget-samples'
import { Text } from '@/ui/text'
import { ToastNote } from '@/ui/toast'
import { TextField } from '@/ui/text-field'
import { ZoneChip } from '@/ui/zone-chip'
import { Waiting } from '@/ui/waiting'
import { ZoneRow } from '@/ui/zone-row'
import { describeLastUpdated } from '@/update/last-updated'
import { zoneBandsOf } from '@/thresholds/describe'
import { ThresholdProposalCard } from '@/thresholds/proposal-card'
import { thresholdProposalView } from '@/thresholds/proposal-view'

const THEMES = ['Light', 'Dark'] as const

const GALLERY_BANDS = zoneBandsOf({
  sport: 'cycling',
  thresholdPace: null,
  thresholdPower: 248,
  thresholdHeartRate: null,
  maxHeartRate: null,
  paceZones: [],
  powerZones: [
    { name: 'Recovery', upTo: 55 },
    { name: 'Endurance', upTo: 75 },
    { name: 'Zone 5a', upTo: 120 },
    { name: null, upTo: null },
  ],
  heartRateZones: [],
  setAt: null,
})

// Six weeks of made-up training, so the charts show with sample content.
const SAMPLE_TODAY = new Date(2026, 11, 9)

const sampleRun = (
  id: string,
  startedAt: Date,
  efforts: readonly (readonly [number, number])[]
) => ({
  id,
  sport: 'running' as const,
  startedAt,
  bestEfforts: efforts.map(([meters, seconds]) => ({ meters, seconds })),
  powerCurve: null,
  bestsHidden: false,
  hiddenEfforts: [],
})

// An October 10 km beaten inside a half marathon last week; no marathon yet.
const SAMPLE_RUN_BESTS = bestsOf(
  [
    sampleRun('sample-october', new Date(2026, 9, 11, 9), [
      [400, 82],
      [1000, 228],
      [5000, 1330],
      [10000, 2810],
    ]),
    sampleRun('sample-half', new Date(2026, 11, 3, 9), [
      [400, 88],
      [1000, 240],
      [5000, 1372],
      [10000, 2772],
      [21097.5, 6090],
    ]),
  ],
  'run',
  SAMPLE_TODAY
)
const SAMPLE_NEW_BEST = latestNew(SAMPLE_RUN_BESTS)
const SAMPLE_ACTIVITIES = Array.from({ length: 42 }, (_, day) => ({
  sport: (['running', 'cycling', 'strength'] as const)[day % 3] ?? 'running',
  startedAt: new Date(2026, 9, 29 + day, 7),
  durationSeconds: 1800 + (day % 5) * 900,
  trainingLoad: day % 7 === 6 ? 0 : 40 + (day % 4) * 25,
}))
const SAMPLE_DAYS = daysSince(
  conditionByDay(SAMPLE_ACTIVITIES, SAMPLE_TODAY) ?? [],
  rangeStart(6, SAMPLE_TODAY)
)
const SAMPLE_WEEKS = weeklyHours(SAMPLE_ACTIVITIES, 6, SAMPLE_TODAY)
const SAMPLE_WEEK = SAMPLE_WEEKS.at(-1)
const SAMPLE_POWER = bestPower(
  SAMPLE_ACTIVITIES.map((activity, day) => ({
    ...activity,
    best20MinutePower: activity.sport === 'cycling' ? 220 + day / 2 : null,
    paceByHeartRate: null,
  })),
  6,
  SAMPLE_TODAY
)
// Hours easy, steady and hard: a week before the plan, one with no zones, and one well under the plan's easy share.
const SAMPLE_EASY_WEEKS = [
  [2.4, 0.3, 0.4],
  [0, 0, 0],
  [4.1, 0.5, 0.6],
  [3.6, 0.9, 1.1],
  [1, 0.3, 0.4],
  [5.2, 0.6, 0.7],
].map(([easy = 0, steady = 0, hard = 0], at) => ({
  start: addDays(rangeStart(6, SAMPLE_TODAY), 7 * at),
  done: { easy: easy * 3600, steady: steady * 3600, hard: hard * 3600 },
  planned:
    at === 0
      ? { easy: 0, steady: 0, hard: 0 }
      : { easy: 4 * 3600, steady: 0.5 * 3600, hard: 0.5 * 3600 },
}))
const SAMPLE_EASY_SHARE = cardShare(SAMPLE_EASY_WEEKS)
const RANGES = ['6 weeks', '3 months', '1 year'] as const
const PRIORITIES = [
  {
    value: 'A',
    title: 'A · the main goal',
    detail: 'The season is built to peak here.',
  },
  {
    value: 'B',
    title: 'B · a race that counts',
    detail:
      'A chance to test your pacing and fuelling. Training eases off for a few days before, then carries on.',
  },
] as const
const KINDS = [
  'Holiday',
  'Travel',
  'Busy',
  'Illness',
  'Injury',
  'Surgery',
] as const
const LIMITS = [
  'No training at all',
  'No running',
  'Easy cycling only',
] as const

// A plan and a Draft that moves its build a week later, for the Draft card.
const samplePlan = (id: string, buildFrom: string): PlanRow => ({
  id,
  basedOnId: null,
  draftedAt: new Date(2026, 11, 14),
  approved: true,
  approvedAt: new Date(2026, 11, 14),
  startsOn: '2026-11-30',
  phases: [phase('base', '2026-11-30', 4), phase('build', buildFrom, 4)],
  exerciseLists: [],
  steps: [],
  targets: [],
  reasons: [],
  tradeOffs: [],
  changes: [],
  format: null,
})
const SAMPLE_CURRENT = samplePlan('sample-current', '2026-12-28')
const SAMPLE_INPUT_CHANGES = [
  { kind: 'goal-event-added', name: 'Spring Marathon', date: '2027-04-11' },
  { kind: 'time-off-added', date: '2027-03-03', endsOn: '2027-03-09' },
]
const SAMPLE_DRAFT = {
  ...samplePlan('sample-draft', '2027-01-04'),
  approved: false,
  approvedAt: null,
  changes: SAMPLE_INPUT_CHANGES,
}
// The next Draft after a decline, which brings the declined changes back.
const SAMPLE_DRAFT_AGAIN = {
  ...SAMPLE_DRAFT,
  draftedAt: new Date(2026, 11, 20),
  changes: [
    { kind: 'availability' },
    ...SAMPLE_INPUT_CHANGES.map((change) => ({
      ...change,
      declinedBefore: true,
    })),
  ],
}

// A ride set in watts and a strength Workout, as the Training Engine plans them, for the Workout screen's two shapes.
const SAMPLE_PLAN_WEEK = weeksOf([phase('build', '2026-12-07', 4)])[2]
// Reasons as the Training Engine records them for a Synthetic Athlete's Week.
const SAMPLE_REASONS: PlannedReason[] = [
  {
    code: 'purpose',
    params: { phase: 'build', weekKind: 'loading', week: 3, weeks: 4 },
  },
  { code: 'hard-session', params: { number: 1, of: 1 } },
  { code: 'double-day', params: { weekday: 'tuesday' } },
  { code: 'hard-days-apart', params: { days: 3 } },
  {
    code: 'intensity',
    params: { intensity: 'sweet-spot', zone: 3, by: 'power' },
  },
  { code: 'intervals-grow', params: { repeats: 3, workMinutes: 15 } },
  { code: 'strength-on-hard-day', params: {} },
  { code: 'double-day', params: { weekday: 'wednesday' } },
  { code: 'long-session-trimmed', params: { least: 90 } },
]
const SAMPLE_FACTS = { goalEvents: [], timeOff: [], today: '2026-12-22' }
// A tempo run in a Week of five Workouts, for a Goal Event, so its Why shows the Phase, the Week and its facts.
const SAMPLE_TEMPO = workout('2026-12-15', 'running', 45, {
  kind: 'hard',
  template: 'tempo-run',
  zone: 3,
  reasons: [0, 1, 2, 3, 4],
})
const SAMPLE_TEMPO_WEEK = weeksOf([
  {
    ...phase('base', '2026-12-14', 4),
    weeks: [
      week('2026-12-14', [
        SAMPLE_TEMPO,
        workout('2026-12-16', 'running', 40),
        workout('2026-12-17', 'cycling', 90),
        workout('2026-12-19', 'running', 100, { kind: 'long' }),
        workout('2026-12-20', 'cycling', 60),
      ]),
    ],
  },
])[0]
const SAMPLE_TEMPO_REASONS: PlannedReason[] = [
  {
    code: 'purpose',
    params: {
      phase: 'base',
      weekKind: 'loading',
      week: 1,
      weeks: 4,
      goalEvent: 'sample-marathon',
    },
  },
  { code: 'preferred-day', params: { weekday: 'tuesday' } },
  { code: 'hard-days-apart', params: { days: 2 } },
  { code: 'week-load', params: { share: 0.85 } },
  { code: 'work-capped', params: { share: 0.15 } },
]
const SAMPLE_TEMPO_FACTS = {
  goalEvents: [
    {
      id: 'sample-marathon',
      name: 'Rotterdam Marathon',
      date: '2027-04-11',
      priority: 'A',
    },
  ],
  timeOff: [],
  today: '2026-12-15',
}
// Why a Week holds what it does: each line the Week screen can show under its totals.
const SAMPLE_WEEK_NOTES = [
  ...weekReasonLines({ reasons: [0], workouts: [] }, [
    {
      code: 'long-too-short',
      params: { sport: 'cycling', minutes: 0, least: 90 },
    },
  ]),
  ...weekReasonLines(
    { reasons: [0], workouts: [{ sport: 'cycling', kind: 'easy' }] },
    [
      {
        code: 'long-too-short',
        params: { sport: 'cycling', minutes: 70, least: 90 },
      },
    ]
  ),
  ...weekReasonLines({ reasons: [0, 1, 2, 3, 4, 5, 6, 7], workouts: [] }, [
    { code: 'strength-no-room', params: {} },
    { code: 'strength-no-room', params: { from: 'friday' } },
    { code: 'strength-trimmed', params: { limit: 'load' } },
    { code: 'strength-trimmed', params: { limit: 'hours' } },
    { code: 'strength-time-off', params: { kind: 'injury' } },
    { code: 'strength-time-off', params: { kind: 'holiday' } },
    { code: 'strength-around-goal-event', params: { goalEvent: 'race' } },
    { code: 'strength-turned-back', params: {} },
  ]),
  ...weekReasonLines({ reasons: [0, 1], workouts: [] }, [
    { code: 'mobility-no-room', params: { limit: 'days' } },
    { code: 'mobility-no-room', params: { limit: 'hours' } },
  ]),
  ...weekReasonLines(
    { reasons: [0], workouts: [{ sport: 'running', kind: 'easy' }] },
    [{ code: 'strength-made-way', params: {} }]
  ),
  ...weekReasonLines({ reasons: [0, 1, 2], workouts: [] }, [
    { code: 'no-session-fits', params: { limit: 'load' } },
    { code: 'no-session-fits', params: { limit: 'hours' } },
    { code: 'no-session-fits', params: { limit: 'days' } },
  ]),
]
const SAMPLE_RIDE = workout('2026-12-22', 'cycling', 85, {
  kind: 'hard',
  template: 'sweet-spot-ride',
  trainingLoad: 92,
  intervals: { repeats: 3, minutes: 15 },
  zone: 3,
  steps: [0, 1, 2, 3],
  reasons: [0, 1, 2, 3, 4, 5],
})
// A 3-hour ride, fuelled as the engine fuels one.
const SAMPLE_LONG_RIDE = workout('2026-12-26', 'cycling', 180, {
  kind: 'long',
  template: 'long-ride',
  trainingLoad: 165,
  zone: 2,
  reasons: [0, 1, 2, 3, 4, 5],
  fuelling: [
    {
      code: 'meal-before',
      when: 'before',
      params: { hoursLow: 2, hoursHigh: 3 },
    },
    {
      code: 'carbohydrate-during',
      when: 'during',
      params: {
        gramsLow: 60,
        gramsHigh: 90,
        everyMinutes: 20,
        practisedOnly: 1,
        perTake: 1,
        takes: 8,
        items: 8,
      },
    },
    {
      code: 'drink-during',
      when: 'during',
      params: { millilitresLow: 400, millilitresHigh: 800, toThirst: 1 },
    },
    { code: 'electrolytes', when: 'during', params: {} },
    { code: 'recover-after', when: 'after', params: {} },
  ],
})
const SAMPLE_RIDE_STEPS = stepsOf(SAMPLE_RIDE, {
  steps: [
    { kind: 'warm-up', minutes: 15, intensity: 'endurance' },
    { kind: 'work', minutes: 15, intensity: 'sweet-spot' },
    { kind: 'recovery', minutes: 5, intensity: 'recovery' },
    { kind: 'cool-down', minutes: 10, intensity: 'endurance' },
  ],
  targets: [
    {
      sport: 'cycling',
      intensity: 'endurance',
      zone: 2,
      power: { low: 139, high: 186 },
    },
    {
      sport: 'cycling',
      intensity: 'sweet-spot',
      zone: 3,
      power: { low: 218, high: 233 },
      heartRate: { low: 150, high: 157 },
    },
    {
      sport: 'cycling',
      intensity: 'recovery',
      zone: 1,
      power: { low: 112, high: 136 },
    },
  ],
})
const lift = (
  exercise: string,
  sets: number,
  reps: number,
  restSeconds: number,
  more: Partial<PlannedExercise> = {}
): PlannedExercise => ({
  exercise,
  sets,
  reps,
  seconds: null,
  eachSide: false,
  restSeconds,
  kilograms: null,
  repsInReserve: 2,
  ...more,
})
const SAMPLE_STRENGTH = {
  ...workout('2026-12-23', 'strength', 45, {
    template: 'strength-endurance',
    trainingLoad: 30,
    reasons: [0, 6, 7],
  }),
  exercises: [
    lift('back-squat', 3, 6, 180, { kilograms: 80, repsInReserve: null }),
    lift('romanian-deadlift', 3, 6, 180),
    lift('split-squat', 3, 8, 90, { eachSide: true }),
    lift('calf-raise', 3, 12, 60),
    lift('plank', 3, 1, 60, { reps: null, seconds: 40, repsInReserve: null }),
  ],
}

const lifted = (
  hevyTemplateId: string,
  ...sets: (readonly [kilograms: number, reps: number])[]
) => ({
  hevyTemplateId,
  sets: sets.map(([kilograms, reps]) => ({ kind: 'working', kilograms, reps })),
})
const SAMPLE_LIFTED = [
  {
    on: '2026-12-16',
    exercises: [
      lifted('2B4B7310', [80, 6], [80, 6], [80, 5]),
      // Lifted in pounds, with the weight changed on the way.
      lifted('20C1A3CB', [22.6796, 8], [24.9476, 8], [24.9476, 7]),
    ],
  },
]
const bodyweight = (
  exercise: string,
  sets: number,
  reps: number,
  more: Partial<PlannedExercise> = {}
) => lift(exercise, sets, reps, 90, { repsInReserve: null, ...more })
const SAMPLE_BODYWEIGHT = {
  ...SAMPLE_STRENGTH,
  template: 'bodyweight-power',
  exercises: [
    bodyweight('bulgarian-split-squat', 3, 12, { eachSide: true }),
    bodyweight('jump-squat', 3, 8),
    bodyweight('single-leg-hip-thrust', 3, 15, { eachSide: true }),
    bodyweight('Bodyweight-Single-Arm', 3, 10, {
      name: 'Inverted Row, Feet Elevated on a Bench (Suspension Trainer)',
      hevyTemplateId: 'sample',
      sizedFrom: 'inverted-row',
    }),
    bodyweight('side-plank', 2, 1, { reps: null, seconds: 40, eachSide: true }),
  ],
}

const nothing = () => undefined

// Stands in for sending something that takes a couple of seconds.
const sendSlowly = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 2000)
  })

const again = (times: number) => times + 1

// A card's shape while its content is on its way.
function CardPlaceholder() {
  return (
    <Placeholder label="Loading your last activity">
      <View className="gap-3 rounded-2xl bg-surface p-4">
        <PlaceholderBlock className="h-3 w-28" />
        <PlaceholderBlock className="h-5 w-44" />
        <View className="flex-row gap-3">
          <PlaceholderBlock className="h-10 flex-1" />
          <PlaceholderBlock className="h-10 flex-1" />
          <PlaceholderBlock className="h-10 flex-1" />
        </View>
      </View>
    </Placeholder>
  )
}

// Each piece of motion, played again on a tap, and the saved check.
function MotionSamples() {
  const still = useReduceMotion()
  const [plays, play] = useActionState(again, 0)
  const { confirm, mark } = useSavedConfirmation()
  return (
    <>
      <Text variant="caption">
        {still
          ? 'Reduce Motion is on, so nothing below moves.'
          : 'A row fades into place, and a done mark settles in.'}
      </Text>
      <Animated.View key={`row-${plays}`} style={fadeIn(still)}>
        <ListRow title="Threshold intervals" value="1 h 05" last />
      </Animated.View>
      <View className="flex-row items-center gap-2">
        <Animated.View key={`done-${plays}`} style={settleIn(still)}>
          <Icon name="check" size={20} colorClassName="accent-positive" />
        </Animated.View>
        <Text>Done</Text>
      </View>
      <Button
        label="Play again"
        onPress={() => startTransition(play)}
        variant="outline"
      />
      <Button label="Save" onPress={confirm} />
      {mark}
    </>
  )
}

// A wait that never ends, to show each stage: nothing, the placeholder, then taking longer.
function WaitingSample() {
  const [waits, wait] = useActionState(again, 0)
  return (
    <>
      <Waiting
        key={waits}
        waiting
        placeholder={<CardPlaceholder />}
        longer="This is taking longer than usual. It fills in here by itself once it arrives."
        onCarryOn={nothing}
      >
        {null}
      </Waiting>
      <Button
        label="Wait again"
        onPress={() => startTransition(wait)}
        variant="outline"
      />
    </>
  )
}

// The day the gallery's date opens on.
const EVENT_DAY = new Date(2027, 9, 3)

// A choice the person makes replaces the last one.
const choose = <T,>(_: T, next: T): T => next

// Runs an action from a control's change handler, as React expects of actions.
const act =
  <T,>(action: (value: T) => void) =>
  (value: T) =>
    startTransition(() => action(value))

// The made-up Athletes' Readiness on the phone's today, and one from yesterday as Home shows it offline.
const READINESS_TODAY = dayOf(new Date())
const READINESS_YESTERDAY = weekOf(READINESS_TODAY)[5] ?? READINESS_TODAY
const READINESS_SAMPLES = sampleReadiness(
  READINESS_TODAY,
  weekOf(READINESS_TODAY)[4] ?? READINESS_TODAY
)
const READINESS_ATHLETES: readonly { name: SampleName; label: string }[] = [
  { name: 'ready', label: 'Ready' },
  { name: 'go-easier', label: 'Go easier' },
  { name: 'easy-only', label: 'Easy only' },
  { name: 'novice', label: 'Novice' },
  { name: 'first-weeks', label: 'First weeks' },
  { name: 'no-wellness', label: 'No wellness' },
  { name: 'checked-in', label: 'Checked in' },
]
const READINESS_WELLNESS = sampleWellness(weekOf(READINESS_TODAY))

const SAMPLE_CHECK_IN = {
  id: 1,
  day: READINESS_TODAY,
  questions: ['energy', 'soreness', 'motivation'],
  doubts: [
    { part: 'sleep', why: 'off' },
    { part: 'form', why: 'off' },
  ],
  answers: [],
}
const ANSWERED_CHECK_IN = {
  ...SAMPLE_CHECK_IN,
  answers: [
    { question: 'energy', answer: 'worse' },
    { question: 'soreness', answer: 'usual' },
    { question: 'motivation', answer: 'better' },
  ],
}
const CHECK_INS = [
  { label: 'Go easier, with a Check-in', checkIn: SAMPLE_CHECK_IN },
  {
    label: 'One answered',
    checkIn: {
      ...SAMPLE_CHECK_IN,
      answers: ANSWERED_CHECK_IN.answers.slice(0, 1),
    },
  },
] as const

function ReadinessSamples() {
  const [shown, pick] = useActionState(
    choose<SampleName>,
    'go-easier' as SampleName
  )
  const detail = READINESS_SAMPLES[shown]
  return (
    <>
      {READINESS_ATHLETES.map(({ name, label }) => (
        <View key={name} className="gap-1">
          <Text variant="caption">{label}</Text>
          <DateLine
            readiness={sampleRow(READINESS_SAMPLES[name])}
            today={dateOf(READINESS_TODAY)}
            planned="training"
          />
        </View>
      ))}
      <View className="gap-1">
        <Text variant="caption">Yesterday’s, offline</Text>
        <DateLine
          readiness={sampleRow(
            sampleReadiness(READINESS_YESTERDAY, READINESS_YESTERDAY)[
              'go-easier'
            ]
          )}
          today={dateOf(READINESS_TODAY)}
          planned="training"
        />
      </View>
      {CHECK_INS.map(({ label, checkIn }) => (
        <View key={label} className="gap-1">
          <Text variant="caption">{label}</Text>
          <Card>
            <CheckInQuestions checkIn={checkIn} onAnswer={nothing} />
          </Card>
        </View>
      ))}
      {[true, false].map((sending) => (
        <View key={String(sending)} className="gap-1">
          <Text variant="caption">
            {sending ? 'Checked in, offline' : 'Checked in'}
          </Text>
          <Card>
            <CheckInAnswered
              checkIn={ANSWERED_CHECK_IN}
              sending={sending}
              onChange={() => undefined}
            />
          </Card>
        </View>
      ))}
      <Text variant="label">The Readiness screen</Text>
      <View className="flex-row flex-wrap gap-2">
        {READINESS_ATHLETES.map(({ name, label }) => (
          <Chip
            key={name}
            testID={`gallery-readiness-${name}`}
            label={label}
            onPress={() => act(pick)(name)}
          />
        ))}
      </View>
      <ReadinessDetail
        readiness={sampleRow(detail)}
        wellness={READINESS_WELLNESS}
        conditions={SAMPLE_DAYS}
        today={READINESS_TODAY}
        planned="training"
      />
    </>
  )
}

const GALLERY_DAY = '2026-12-10'

// Home's week line where it is easy to misread: nothing planned for time off, and a plan that starts mid-week after training.
const glanceSample = (
  startsOn: string,
  workouts: ReturnType<typeof workout>[],
  timeOff: Parameters<typeof weekGlance>[3]
) =>
  weekGlance(
    {
      startsOn,
      phases: [
        {
          kind: 'base',
          startsOn,
          endsOn: '2026-12-13',
          weeks: [week('2026-12-07', workouts)],
        },
      ],
    },
    GALLERY_DAY,
    [
      {
        startedAt: new Date(2026, 11, 7, 7),
        durationSeconds: 3 * 3600,
        match: startsOn === '2026-12-07' ? { status: 'extra' } : null,
      },
      {
        startedAt: new Date(2026, 11, 9, 7),
        durationSeconds: 2400,
        match: { status: 'extra' },
      },
    ],
    timeOff
  )
// Tomorrow a run, then a day of time off, then a long ride and a double day's strength.
const NEXT_PLAN = {
  startsOn: '2026-12-07',
  phases: [
    {
      kind: 'base' as const,
      startsOn: '2026-12-07',
      endsOn: '2026-12-13',
      weeks: [
        week('2026-12-07', [
          workout('2026-12-11', 'running', 45, { id: 'next-run' }),
          workout('2026-12-13', 'cycling', 150, { id: 'next-ride' }),
          workout('2026-12-13', 'strength', 30, { id: 'next-gym' }),
        ]),
      ],
    },
  ],
}
const NEXT_SAMPLE = nextDaysOf(
  NEXT_PLAN,
  [],
  todayOf(NEXT_PLAN, [], GALLERY_DAY, { done: new Set(), missed: new Map() }),
  GALLERY_DAY,
  [{ type: 'travel', startsOn: '2026-12-12', endsOn: '2026-12-12' }]
)
const GLANCE_SAMPLES = [
  {
    title: 'Nothing planned, for time off',
    glance: glanceSample(
      '2026-12-07',
      [],
      [{ type: 'injury', startsOn: '2026-12-09', endsOn: null }]
    ),
  },
  {
    title: 'Starts on Wednesday, after a ride on Monday',
    glance: glanceSample(
      '2026-12-09',
      [
        workout('2026-12-12', 'running', 60),
        workout('2026-12-13', 'cycling', 90),
      ],
      []
    ),
  },
]

const WHAT_IF_HALF = '0193a5d0-0000-7000-8000-0000000000a1'
const WHAT_IF_FONDO = '0193a5d0-0000-7000-8000-0000000000a2'
const whatIfOutlook = (likely: number, fitness: number) => ({
  condition: { fitness, fatigue: 41, form: 23 },
  confidence: 'medium' as const,
  onTheDay: {
    fastestSeconds: likely - 360,
    likelySeconds: likely,
    slowestSeconds: likely + 360,
  },
  targets: [
    {
      which: 'minimum' as const,
      target: { kind: 'time' as const, seconds: 6900 },
      outlook: 'likely' as const,
    },
  ],
  gaps: [],
})
const whatIfWeek = (startsOn: string, before: number, after: number) => ({
  startsOn,
  changed: before !== after,
  before: {
    trainingLoad: before,
    minutes: before + 90,
    running: before + 90,
    cycling: 0,
    strength: 0,
  },
  after: {
    trainingLoad: after,
    minutes: after === 0 ? 0 : after + 90,
    running: after === 0 ? 0 : after + 90,
    cycling: 0,
    strength: 0,
  },
  reasons: [],
})
// A missed week, as the What if screen answers it, for both of its Goal Events and the Weeks it changes.
const WHAT_IF_ANSWER = answerView(
  {
    status: 'explored',
    weeks: [
      whatIfWeek('2027-01-18', 351, 0),
      whatIfWeek('2027-01-25', 226, 302),
      whatIfWeek('2027-02-01', 351, 322),
    ],
    goalEvents: [
      {
        goalEventId: WHAT_IF_HALF,
        before: whatIfOutlook(6720, 64),
        after: whatIfOutlook(6780, 63),
      },
      {
        goalEventId: WHAT_IF_FONDO,
        before: whatIfOutlook(15420, 64),
        after: whatIfOutlook(15420, 64),
      },
    ],
    tradeOffs: [],
    proposal: { status: 'not possible', reason: 'too-large', breaks: [] },
  },
  { kind: 'miss-week', weekOf: '2027-01-18' },
  {
    goalEvents: [
      {
        id: WHAT_IF_HALF,
        name: 'Rotterdam Half',
        date: '2027-04-11',
        sport: 'running',
        priority: 'A',
      },
      {
        id: WHAT_IF_FONDO,
        name: 'Limburg Gran Fondo',
        date: '2027-06-26',
        sport: 'cycling',
        priority: 'B',
      },
    ],
    timeOff: [],
    today: GALLERY_DAY,
  }
)

// A Workout's Goal Event line, once for each way the Build Phase moved the range today.
const GOAL_EVENT_LINES = (['improved', 'held', 'slipped'] as const).flatMap(
  (moved) =>
    goalEventLine(
      {
        date: GALLERY_DAY,
        reasons: [{ code: 'purpose', params: { goalEvent: 'gallery-half' } }],
      },
      {
        goalEvents: [
          {
            id: 'gallery-half',
            name: 'City Half Marathon',
            date: '2027-03-14',
          },
        ],
        forecasts: new Map([
          [
            'gallery-half',
            {
              ...HALF_MARATHON,
              phase: {
                kind: 'build',
                startsOn: '2026-11-02',
                anchor: true,
                since: null,
                today: moved,
                onTheDay: moved,
              },
            },
          ],
        ]),
        phases: [{ startsOn: '2026-11-02', endsOn: '2027-01-24' }],
        today: GALLERY_DAY,
      }
    ) ?? []
)

const GALLERY_FORECASTS = [
  { title: 'A 5 km, near 20 minutes', forecast: FAST_FIVE_K, sport: 'running' },
  { title: 'A run, fairly sure', forecast: HALF_MARATHON, sport: 'running' },
  { title: 'A ride with no power', forecast: RIDE_NO_POWER, sport: 'cycling' },
  { title: 'Far away', forecast: FAR_MARATHON, sport: 'running' },
  {
    title: 'Close to another goal event',
    forecast: CLOSE_HALF,
    sport: 'running',
  },
  { title: 'Thin data', forecast: THIN_TEN_K, sport: 'running' },
  { title: 'Nothing to go on', forecast: NOTHING_TO_GO_ON, sport: 'running' },
] as const

// A marathon's reasons with a number in each, two of them shares, for the Forecast's rows.
const BASIS_GAPS: ForecastReason[] = [
  {
    code: 'long-session-short',
    params: { sport: 'running', longestMinutes: 110, neededMinutes: 180 },
  },
]
const BASIS_FACTORS: ForecastReason[] = [
  { code: 'fitness', params: { today: 48, onTheDay: 62 } },
  { code: 'plan-followed', params: { done: 11, due: 12 } },
  { code: 'recent-efforts', params: { sport: 'running', days: 9 } },
  { code: 'threshold', params: { sport: 'running', days: 17 } },
  { code: 'weeks-to-go', params: { weeks: 16 } },
]

// A race inside its Forecast with recovery waiting, one slower with what is next, and the image to share each.
function RaceSamples() {
  return [SAMPLE_RACE_INSIDE, SAMPLE_RACE_SLOWER].map((inputs) => {
    const view = raceRecapView(inputs, 'g-half', SAMPLE_RACE_DAY)
    const race = inputs.races[0]
    const event = inputs.goalEvents[0]
    if (view === undefined || race === undefined || event === undefined)
      return null
    return (
      <View key={race.resultSeconds} className="gap-4">
        <RaceResult view={view} />
        {view.next !== undefined ? (
          <NextCard />
        ) : view.recovery === undefined ? null : (
          <RecoveryCard recovery={view.recovery} />
        )}
        <View className="self-center overflow-hidden rounded-2xl border border-border">
          <ShareCard fields={shareCardOf(race, event)} />
        </View>
      </View>
    )
  })
}

const GALLERY_WORK = [
  {
    id: 'half',
    name: 'Utrecht Half',
    when: 'Sun 31 Jan · A race · 6 weeks',
    work: workOnOf(HALF_MARATHON.judgement),
  },
  {
    id: 'ride',
    name: 'Ronde van Drenthe',
    when: 'Sat 22 May · B race · 22 weeks',
    work: workOnOf(RIDE_NO_POWER.judgement),
  },
  {
    id: 'ten',
    name: 'Zevenheuvelenloop',
    when: 'Sun 21 Nov · B race · 11 months',
    work: workOnOf(THIN_TEN_K.judgement),
  },
] as const

function Section({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}) {
  return (
    <View className="gap-3 pt-4">
      <Text variant="heading">{title}</Text>
      {children}
    </View>
  )
}

const SAMPLE_PAIN_DRAFT = {
  id: '0193a1b2-0000-7000-8000-0000000000c1',
  area: 'knee',
  severity: 'moderate',
  changesMovement: false,
} as const

const SAMPLE_TIME_OFF_DRAFT = {
  id: '0193a1b2-0000-7000-8000-0000000000c2',
  type: 'gear',
  startsOn: '2026-12-21',
  endsOn: '2026-12-27',
  restriction: null,
  easeBack: false,
  stillPossible: ['running'],
} as const

const SAMPLE_CHANGES: ProposalView['changes'] = [
  {
    key: 'thu',
    date: '2026-12-10',
    day: 'Thu 10 Dec',
    longDay: 'Thursday 10 December',
    before: {
      sport: 'running',
      title: 'Easy run',
      detail: 'Run · 40 min · Z2',
    },
    after: {
      sport: 'running',
      title: 'Tempo run',
      detail: 'Run · 45 min · Z3',
    },
    why: [],
  },
  {
    key: 'sat',
    date: '2026-12-12',
    day: 'Sat 12 Dec',
    longDay: 'Saturday 12 December',
    before: {
      sport: 'cycling',
      title: 'Long ride',
      detail: 'Ride · 2 h 30 · Z2',
    },
    after: {
      sport: 'cycling',
      title: 'Long ride',
      detail: 'Ride · 2 h 00 · Z2',
    },
    why: [],
  },
]

const SAMPLE_PROPOSAL_FACTS = {
  goalEvents: [],
  timeOff: [],
  today: '2026-12-09',
}

// The words a changed Workout carries for its day and effort, as `proposalView` gives them.
const changeWhy = (reasons: PlannedReason[], sport: string) => {
  const { day, effort } = workoutReasonLines(
    reasons,
    SAMPLE_PROPOSAL_FACTS,
    sport
  )
  return [...day, ...effort]
}

const sampleProposal = (
  id: string,
  reasons: PlannedReason[],
  changes: ProposalView['changes']
): ProposalView => {
  const why = proposalReasonLines(reasons, SAMPLE_PROPOSAL_FACTS)
  return {
    id,
    answer: null,
    drafted: 'Proposed today',
    draftedLong: 'Proposed Wednesday 9 December',
    cannotAccept: undefined,
    why,
    gist: why[0],
    care: reasons.some(({ code }) => code === 'see-a-professional')
      ? why.at(-1)
      : undefined,
    count: changes.length === 1 ? '1 change' : `${changes.length} changes`,
    changes,
    weeks: [
      {
        label: 'Week of 7 December',
        changes,
        load: { before: 412, after: 398 },
        time: { before: '7 h 50', after: '7 h 25' },
      },
    ],
  }
}

const easyRun = {
  sport: 'running' as const,
  title: 'Easy run',
  detail: 'Run · 40 min · Z2',
}

// Each sample Insight as of 9 December, with sample-waiting the one Proposal still waiting.
const sampleInsight = (
  id: string,
  reason: InsightRow['reason'],
  suggests: InsightRow['suggests'] = null,
  win = false
): InsightView[] => {
  const view = insightView(
    {
      id,
      kind: 'any',
      reason,
      suggests,
      raisedOn: '2026-12-08',
      win,
      notifies: true,
    },
    {
      proposals: new Set(['sample-waiting']),
      thresholdProposals: new Set(),
      goalEventName: () => 'Rotterdam Marathon',
      today: new Date(2026, 11, 9),
      bestsShown: true,
      bestsActivities: [],
    }
  )
  return view === undefined ? [] : [view]
}

const FATIGUE_RISING = {
  code: 'fatigue-rose-weekly',
  params: { weeks: 4, from: 41, to: 58, through: '2026-12-06' },
}

const [SAMPLE_INSIGHT] = sampleInsight('gallery-insight', FATIGUE_RISING, {
  kind: 'proposal',
  id: 'sample-waiting',
})

// Insights with no waiting Proposal to ride on, as Home and the Coach tab list them.
const STANDING_INSIGHTS = [
  ...sampleInsight('gallery-mornings', {
    code: 'low-mornings-in-a-row',
    params: { days: 3, since: '2026-12-07', easyOnly: 1 },
  }),
  ...sampleInsight('gallery-weekday', {
    code: 'weekday-missed',
    params: { weekday: 'tuesday', missed: 3, allMissed: 4, days: 28 },
  }),
  ...sampleInsight(
    'gallery-forecast',
    {
      code: 'forecast-slower',
      params: {
        goalEvent: 'g-1',
        which: 'minimum',
        targetSeconds: 12_600,
        likelySeconds: 12_840,
        wasSeconds: 12_430,
      },
    },
    { kind: 'proposal', id: 'sample-answered' }
  ),
]

// Wins, newest first, as the banner on Home and the Coach tab shows them.
const SAMPLE_WINS = [
  ...sampleInsight(
    'gallery-win-threshold',
    {
      code: 'threshold-raised',
      params: {
        sport: 'cycling',
        measure: 'power',
        from: 250,
        to: 262,
        on: '2026-12-08',
      },
    },
    null,
    true
  ),
  ...sampleInsight(
    'gallery-win-longest',
    {
      code: 'longest-session-done',
      params: { sport: 'running', minutes: 150, on: '2026-12-07' },
    },
    null,
    true
  ),
  ...sampleInsight(
    'gallery-win-best',
    {
      code: 'best-set',
      params: {
        activity: 'sample-run',
        sport: 'running',
        measure: 10_000,
        value: 2772,
        was: 2810,
        wasOn: '2026-10-18',
        on: '2026-12-06',
        bests: 2,
      },
    },
    null,
    true
  ),
]

const SAMPLE_REVIEW: WeeklyReviewRow = {
  id: 'sample-review',
  weekOf: '2026-12-07',
  kept: true,
  plannedLoad: 455,
  doneLoad: 412,
  phase: { kind: 'build', kept: 3, judged: 4 },
  wins: [],
  forecasts: [{ goalEventId: 'sample-half', today: 'improved' }],
  ahead: {
    weekOf: '2026-12-14',
    workoutIds: [],
    hardestDay: '2026-12-15',
    proposalIds: [],
  },
  openedAt: null,
}

// The Weekly Review as each kind of Week reads it, kept with a change waiting, not kept, and kept inside time off.
const sampleReview = (
  review: Partial<WeeklyReviewRow>,
  more: {
    readonly timeOff?: readonly {
      readonly startsOn: string
      readonly endsOn: string
    }[]
    readonly proposals?: readonly ProposalView[]
    readonly changed?: readonly string[]
    readonly wins?: boolean
  } = {}
): WeeklyReviewShown => ({
  view: weeklyReviewView({
    review: { ...SAMPLE_REVIEW, ...review },
    today: '2026-12-14',
    timeOff: more.timeOff ?? [],
    goalEventName: (id) =>
      id === 'sample-half' ? 'City Half Marathon' : undefined,
    plan: { startsOn: '2026-12-07', phases: [phase('build', '2026-12-07', 4)] },
    changedDays: new Set(more.changed ?? []),
  }),
  wins:
    more.wins === true ? SAMPLE_WINS.map((win) => ({ win, held: true })) : [],
  proposals: more.proposals ?? [],
  id: SAMPLE_REVIEW.id,
  onHome: true,
})

// The sheet as the Coach can and cannot answer, and once what it suggested no longer waits.
const INSIGHT_SHEETS: readonly {
  readonly title: string
  readonly status: CoachStatus
  readonly insight: InsightView | undefined
}[] = [
  {
    title: 'Opens a change',
    status: { kind: 'ready' },
    insight: SAMPLE_INSIGHT,
  },
  {
    title: 'Offline',
    status: { kind: 'offline', why: 'offline' },
    insight: STANDING_INSIGHTS[0],
  },
  {
    title: 'Coach paused',
    status: { kind: 'paused', until: '2027-01-01' },
    insight: STANDING_INSIGHTS[1],
  },
  {
    title: 'Coach off',
    status: { kind: 'off' },
    insight: STANDING_INSIGHTS[1],
  },
  {
    title: 'Subscription ended',
    status: { kind: 'ended', what: 'subscription ended' },
    insight: STANDING_INSIGHTS[1],
  },
  {
    title: 'No longer waits',
    status: { kind: 'ready' },
    insight: STANDING_INSIGHTS[2],
  },
  {
    title: 'A Win',
    status: { kind: 'ready' },
    insight: SAMPLE_WINS[0],
  },
  {
    title: 'A new best',
    status: { kind: 'ready' },
    insight: SAMPLE_WINS[2],
  },
]

// A Proposal of each kind the Training Engine drafts: a Missed Workout, pain, a Workout Option, and an easier day for Readiness.
const SAMPLE_PROPOSALS: readonly ProposalView[] = [
  sampleProposal(
    'sample-missed',
    [
      {
        code: 'missed-workout',
        params: {
          date: '2026-12-08',
          sport: 'running',
          kind: 'long',
          resolution: 'reschedule',
          to: '2026-12-10',
        },
      },
    ],
    [
      {
        ...SAMPLE_CHANGES[0]!,
        after: {
          sport: 'running',
          title: 'Long run',
          detail: 'Run · 1 h 30 · Z2',
        },
        why: changeWhy(
          [{ code: 'rescheduled', params: { from: '2026-12-08' } }],
          'running'
        ),
      },
      {
        key: 'sat-run',
        date: '2026-12-12',
        day: 'Sat 12 Dec',
        longDay: 'Saturday 12 December',
        before: { ...easyRun, detail: 'Run · 45 min · Z2' },
        after: easyRun,
        why: changeWhy(
          [{ code: 'makes-room', params: { from: 45 } }],
          'running'
        ),
      },
    ]
  ),
  sampleProposal(
    'sample-pain',
    [
      {
        code: 'pain-eased',
        params: {
          area: 'knee',
          severity: 'severe',
          movement: 'changed',
          restriction: 'no-training',
          from: '2026-12-09',
          until: '2026-12-15',
        },
      },
      { code: 'pain-lengthened', params: {} },
      { code: 'see-a-professional', params: {} },
    ],
    [
      { ...SAMPLE_CHANGES[0]!, after: undefined, why: [] },
      {
        key: 'sun-race',
        date: '2026-12-13',
        day: 'Sun 13 Dec',
        longDay: 'Sunday 13 December',
        before: {
          sport: 'running',
          title: 'Winter 10K',
          detail: 'Run · B race',
        },
        after: {
          sport: 'running',
          title: 'Winter 10K',
          detail: 'Run · B race',
        },
        why: changeWhy(
          [{ code: 'confirm-race', params: { reportedOn: '2026-12-09' } }],
          'running'
        ),
      },
    ]
  ),
  sampleProposal(
    'sample-option',
    [{ code: 'moved', params: { from: '2026-12-10' } }],
    [
      {
        key: 'fri',
        date: '2026-12-11',
        day: 'Fri 11 Dec',
        longDay: 'Friday 11 December',
        before: undefined,
        after: {
          sport: 'running',
          title: 'Tempo run',
          detail: 'Run · 45 min · Z3',
        },
        why: changeWhy(
          [
            { code: 'moved', params: { from: '2026-12-10' } },
            { code: 'shortened', params: { from: 60 } },
          ],
          'running'
        ),
      },
    ]
  ),
  sampleProposal(
    'sample-readiness',
    [
      { code: 'readiness', params: { judgement: 'go-easier' } },
      {
        code: 'far-off',
        params: { part: 'resting-heart-rate', position: 'above' },
      },
      { code: 'off', params: { part: 'hrv', position: 'below' } },
      {
        code: 'easier-day',
        params: {
          change: 'eased',
          sport: 'running',
          kind: 'hard',
          minutes: 45,
        },
      },
    ],
    [
      {
        key: 'wed',
        date: '2026-12-09',
        day: 'Today',
        longDay: 'Today',
        before: {
          sport: 'running',
          title: 'Tempo run',
          detail: 'Run · 45 min · Z3',
        },
        after: easyRun,
        why: changeWhy(
          [
            {
              code: 'eased-for-readiness',
              params: { from: 'tempo-run', judgement: 'go-easier' },
            },
          ],
          'running'
        ),
      },
    ]
  ),
]

const SAMPLE_WORKOUT_REVIEW: WorkoutReviewView = {
  activityId: 'sample-review',
  conversationId: 'sample-review-conversation',
  writtenAt: new Date(2026, 11, 15, 19),
  workout: 'Threshold intervals · Tue\u00a015\u00a0Dec',
  headline:
    'You stopped after 3 of 5 threshold blocks, at 4:12 /km against a band of 4:05–4:15 /km.',
  rest: 'You said you were too tired, and that matches a week with two hard days back to back. Keep Thursday easy and see how Saturday’s long run feels.',
  added:
    'Rated 9 of 10, it felt far harder than a threshold session should, so the easier Thursday matters.',
  stats: [
    { value: '38 min', label: 'of 1 h 05 planned' },
    { value: '52', label: 'load, of 78 planned' },
    { value: '9 of 10', label: 'how hard it felt' },
  ],
  title: 'Tempo run',
  card: SAMPLE_WORKOUT_CARD,
  proposalIds: [],
  waiting: true,
}

const SAMPLE_REVIEWS = [
  {
    title: 'Kept, a change waiting',
    noAnswer: undefined,
    shown: sampleReview(
      {},
      {
        proposals: SAMPLE_PROPOSALS.slice(0, 1),
        changed: ['2026-12-19'],
        wins: true,
      }
    ),
  },
  {
    title: 'Not kept, nothing waiting',
    noAnswer: undefined,
    shown: sampleReview({
      kept: false,
      doneLoad: 264,
      phase: { kind: 'build', kept: 2, judged: 4 },
      forecasts: [{ goalEventId: 'sample-half', today: 'held' }],
    }),
  },
  {
    title: 'Kept inside time off, offline',
    noAnswer: 'offline',
    shown: sampleReview(
      {
        plannedLoad: 230,
        doneLoad: 198,
        forecasts: [{ goalEventId: 'sample-half', today: 'slipped' }],
      },
      { timeOff: [{ startsOn: '2026-12-07', endsOn: '2026-12-09' }] }
    ),
  },
] as const

const SAMPLE_MISSED = missedLines(
  [{ code: 'skipped', params: { why: 'no-room' } }],
  'cycling'
)

/*
 * Every building block in src/ui, in either theme, with sample content in
 * GLOSSARY.md's words. The largest text size comes from the phone's own
 * setting; `pnpm --filter mobile e2e:gallery` photographs both.
 *
 * Development builds only: the root layout guards this route with
 * `__DEV__`, which is false in a release build, so there a link to
 * /gallery lands on the first screen instead.
 */
export default function Gallery() {
  const system = useColorScheme()
  const [theme, chooseTheme] = useActionState(
    choose<(typeof THEMES)[number]>,
    system === 'dark' ? 'Dark' : 'Light'
  )
  const [range, chooseRange] = useActionState(
    choose<(typeof RANGES)[number]>,
    '3 months'
  )
  const [tab, chooseTab] = useActionState(choose<Tab>, 'home')
  const [priority, choosePriority] = useActionState(choose<'A' | 'B'>, 'B')
  const [day, chooseDay] = useActionState(choose<Date | null>, null)
  const [picking, togglePicking] = useActionState(
    (open: boolean) => !open,
    false
  )
  const [kind, chooseKind] = useActionState(
    choose<(typeof KINDS)[number]>,
    'Injury'
  )
  const [limit, chooseLimit] = useActionState(
    choose<(typeof LIMITS)[number]>,
    'No running'
  )
  const [hours, chooseHours] = useActionState(choose<number>, 6.5)
  const [gym, chooseGym] = useActionState(choose<boolean>, true)
  const [sports, chooseSports] = useActionState(
    choose<readonly ('running' | 'cycling')[]>,
    ['running']
  )
  const dark = theme === 'Dark'

  return (
    <ScopedTheme theme={dark ? 'dark' : 'light'}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View testID="gallery" className="flex-1 bg-background">
        <Screen title="Gallery" eyebrow="Development builds only">
          <SegmentedControl
            options={THEMES}
            value={theme}
            onChange={act(chooseTheme)}
          />

          <Section title="Text">
            <Text variant="title">Today</Text>
            <Text variant="heading">Fitness and fatigue</Text>
            <Text>
              Threshold work raises the pace you can hold for about an hour, and
              marathon pace sits just below it.
            </Text>
            <Text variant="caption">Tuesday · synced 6 min ago</Text>
          </Section>

          <Section title="Buttons">
            <Button label="Draft my plan" onPress={nothing} />
            <Button
              testID="gallery-pending"
              label="Send, then wait"
              onPress={sendSlowly}
            />
            <Button
              label="Ask the Coach about it"
              onPress={nothing}
              variant="outline"
            />
            <Button label="Show as a table" onPress={nothing} variant="plain" />
            <Button
              label="Delete everything"
              onPress={nothing}
              variant="destructive"
            />
          </Section>

          <Section title="Undo note">
            <ToastNote
              message="Swapped: tempo run Saturday, long run Tuesday."
              onUndo={nothing}
            />
            <ToastNote
              message="Moved: tempo run to Tuesday."
              onUndo={undefined}
            />
          </Section>

          <Section title="Chips">
            <View className="flex-row flex-wrap gap-2">
              <Chip label="Why today’s workout?" onPress={nothing} />
              <Chip label="How was my week?" onPress={nothing} />
              <Chip label="Change a workout" onPress={nothing} disabled />
            </View>
          </Section>

          <Section title="Liked and avoided exercises">
            <View className="flex-row flex-wrap gap-2">
              <Chip label="Like" onPress={nothing} selected />
              <Chip label="Avoid" onPress={nothing} selected={false} />
            </View>
            <View className="flex-row gap-4">
              <MarkBadge mark="like" />
              <MarkBadge mark="avoid" />
            </View>
            <LikeSwapCard
              title="Goblet Squat"
              onLike={nothing}
              onJustToday={nothing}
            />
          </Section>

          <Section title="Card">
            <Card>
              <View className="gap-1">
                <Text variant="caption">Last activity · Sunday</Text>
                <Text variant="heading">Endurance ride</Text>
              </View>
              <StatGrid columns={3}>
                <Stat label="Distance" value="64.8 km" />
                <Stat label="Time" value="2:31:40" />
                <Stat label="Climbing" value="410 m" />
              </StatGrid>
              <Button label="See the activity" onPress={nothing} />
            </Card>
          </Section>

          <Section title="Stat tiles">
            <StatGrid columns={3}>
              <Stat label="Fitness" value="48" detail="+2 in 4 weeks" />
              <Stat label="Fatigue" value="52" detail="last 7 days" />
              <Stat label="Form" value="−4" detail="slightly tired" />
            </StatGrid>
            <StatGrid columns={2}>
              <Stat
                label="Threshold power"
                value="248 W"
                hint="Opens Intervals.icu, where you can change it"
                onPress={nothing}
              />
              <Stat
                label="Threshold heart rate"
                value="163 bpm"
                hint="Opens Intervals.icu, where you can change it"
                onPress={nothing}
              />
            </StatGrid>
          </Section>

          <Section title="Pace and power tiles">
            <StatGrid columns={2}>
              <PerformanceTile
                testID="gallery-best-power"
                label="Best 20 min power"
                performance={SAMPLE_POWER}
                empty="No rides with power in this range"
                rangeStart={rangeStart(6, SAMPLE_TODAY)}
                weeks={6}
                sport="cycling"
              />
              <PerformanceTile
                testID="gallery-pace-empty"
                label="Run pace at heart rate"
                performance={undefined}
                empty="No runs with heart rate in this range"
                rangeStart={rangeStart(6, SAMPLE_TODAY)}
                weeks={6}
                sport="running"
              />
            </StatGrid>
          </Section>

          <Section title="Progress headline">
            <View testID="gallery-progress-headline">
              <HeadlineCard
                headline={{
                  when: 'December so far',
                  facts: [
                    'Forecast down to about 1 h 52',
                    '14 of 15 Workouts done',
                  ],
                }}
              />
            </View>
          </Section>

          <Section title="Bests">
            <View testID="gallery-bests" className="gap-5">
              <NewBestCard
                bests={SAMPLE_NEW_BEST === undefined ? [] : [SAMPLE_NEW_BEST]}
                now={SAMPLE_TODAY}
              />
              <BestRows bests={SAMPLE_RUN_BESTS} now={SAMPLE_TODAY} />
              <PowerCurveChart
                thisYear={[
                  { seconds: 5, watts: 812 },
                  { seconds: 60, watts: 402 },
                  { seconds: 300, watts: 318 },
                  { seconds: 1200, watts: 285 },
                  { seconds: 3600, watts: 262 },
                ]}
                lastYear={[
                  { seconds: 5, watts: 840 },
                  { seconds: 60, watts: 388 },
                  { seconds: 300, watts: 301 },
                  { seconds: 1200, watts: 270 },
                ]}
              />
            </View>
          </Section>

          <Section title="Getting fitter">
            <View testID="gallery-first-threshold">
              {GALLERY_FIRST_THRESHOLD === undefined ? null : (
                <ThresholdProposalCard
                  proposal={GALLERY_FIRST_THRESHOLD}
                  atIntervals
                  onOpen={nothing}
                  onApprove={nothing}
                  onDecline={nothing}
                />
              )}
            </View>
            <View testID="gallery-getting-fitter" className="gap-8">
              {GALLERY_SIGNS.map((sign) => (
                <SignSection key={sign.key} sign={sign} sport="running" />
              ))}
            </View>
          </Section>

          <Section title="Easy and hard">
            <View testID="gallery-easy-and-hard" className="gap-5">
              {SAMPLE_EASY_SHARE === undefined ? null : (
                <EasyShareCard share={SAMPLE_EASY_SHARE} />
              )}
              <EasyWeeks weeks={SAMPLE_EASY_WEEKS} today={SAMPLE_TODAY} />
            </View>
          </Section>

          <Section title="List rows">
            <View>
              <ListRow
                title="Half marathon"
                detail="Priority A"
                value="in 10 weeks"
              />
              <ListRow
                title="Autumn sportive, 160 km"
                detail="Priority B"
                value="in 20 weeks"
              />
              <ListRow
                title="Threshold intervals"
                detail={`${sportLabel.running} · 50 min · zone 4`}
                value="Today"
              />
              <ListRow
                title="City half marathon"
                detail="14 March 2027 · Run 21.1 km · Fairly sure"
                value="1:46 to 1:58"
                onPress={nothing}
              />
              <ListRow
                title="Run threshold pace"
                detail="Set 12 October 2026"
                value="4:38 /km"
                strong
                onPress={nothing}
              />
              <ListRow
                title="Delete my account"
                detail="Erases your account and your sign-in"
                danger
                onPress={nothing}
                last
              />
            </View>
          </Section>

          <Section title="Swipe rows">
            <Text variant="caption">
              Swipe right to pin, left to archive or delete, or long-press for
              the same.
            </Text>
            <View>
              <SwipeRow
                leading={[{ label: 'Pin', icon: 'pin', onPress: nothing }]}
                trailing={[
                  {
                    label: 'Archive',
                    icon: 'archive',
                    tone: 'muted',
                    onPress: nothing,
                  },
                  {
                    label: 'Delete',
                    icon: 'trash',
                    destructive: true,
                    onPress: nothing,
                  },
                ]}
              >
                <ListRow
                  testID="gallery-swipe-row"
                  title="How was my week?"
                  detail="Pinned · Tue 15 Dec · 3 messages"
                  onPress={nothing}
                  actions={[
                    { label: 'Pin', onPress: nothing },
                    { label: 'Archive', onPress: nothing },
                    { label: 'Delete', onPress: nothing, destructive: true },
                  ]}
                  last
                />
              </SwipeRow>
            </View>
          </Section>

          <Section title="Avatar">
            <View className="flex-row gap-3">
              <Avatar initials="EV" />
              <Avatar initials="M" />
            </View>
          </Section>

          <Section title="Sports and zones">
            <View className="flex-row flex-wrap gap-x-4 gap-y-2">
              <SportDot sport="running" />
              <SportDot sport="cycling" />
              <SportDot sport="strength" />
              <SportDot sport="mobility" />
            </View>
            <View className="flex-row flex-wrap gap-2">
              <ZoneChip shade={1} badge="Z1" />
              <ZoneChip shade={2} badge="Z2" />
              <ZoneChip shade={3} badge="Z3" />
              <ZoneChip shade={4} badge="Z4" />
              <ZoneChip shade={5} badge="Z5" />
              <ZoneChip shade={6} badge="Z6" />
              <ZoneChip shade={7} badge="Z7" />
            </View>
            <View>
              {GALLERY_BANDS.map((band, index) => (
                <ZoneRow
                  key={band.badge}
                  band={band}
                  last={index === GALLERY_BANDS.length - 1}
                />
              ))}
            </View>
          </Section>

          <Section title="Segmented control">
            <SegmentedControl
              options={RANGES}
              value={range}
              onChange={act(chooseRange)}
            />
          </Section>

          <Section title="Form fields">
            <TextField
              label="Event"
              defaultValue="Autumn half marathon"
              onChangeText={nothing}
            />
            <View className="gap-4">
              <TextField
                label="Happy with"
                defaultValue=""
                placeholder="e.g. 1:45"
                onChangeText={nothing}
              />
              <TextField
                label="Stretch"
                defaultValue="1:50"
                problem="Your stretch time needs to be faster than the time you would be happy with."
                onChangeText={nothing}
              />
            </View>
            <DateField
              label="Date"
              value={day}
              valueText={day === null ? null : formatDate(day)}
              initial={EVENT_DAY}
              open={picking}
              // As the Goal Event form does: opening it with no day chooses the day it opens on.
              onToggle={() =>
                startTransition(() => {
                  if (day === null) chooseDay(EVENT_DAY)
                  togglePicking()
                })
              }
              onChange={act(chooseDay)}
            />
            <ChoiceList
              label="How much does it matter?"
              choices={PRIORITIES}
              value={priority}
              onChange={act(choosePriority)}
            />
          </Section>

          <Section title="Choices">
            <ChoiceGrid
              items={KINDS}
              columns={3}
              keyOf={(each) => each}
              render={(each) => (
                <Choice
                  kind="radio"
                  label={each}
                  selected={kind === each}
                  onPress={() => act(chooseKind)(each)}
                />
              )}
            />
            <ChoiceList
              label="What your doctor allows"
              choices={LIMITS.map((each) => ({ value: each, title: each }))}
              value={limit}
              onChange={act(chooseLimit)}
            />
            <CheckList
              label="Endurance"
              choices={(['running', 'cycling'] as const).map((sport) => ({
                value: sport,
                title: sportLabel[sport],
                dot: SPORT_FILLS[sport],
              }))}
              values={sports}
              onToggle={(sport) =>
                act(chooseSports)(
                  sports.includes(sport)
                    ? sports.filter((each) => each !== sport)
                    : [...sports, sport]
                )
              }
            />
          </Section>

          <Section title="Stepper and switch">
            <Stepper
              label="Hours a week"
              value={`${hours} h`}
              canDecrease={hours > 0.5}
              canIncrease={hours < 40}
              onDecrease={() => act(chooseHours)(hours - 0.5)}
              onIncrease={() => act(chooseHours)(hours + 0.5)}
            />
            <SwitchRow
              label="I can get to a gym"
              detail="So strength sessions can use weights and machines."
              value={gym}
              onChange={act(chooseGym)}
            />
            <SwitchRow
              label="Proposals"
              detail="Off while the Coach prepares no Proposals"
              value={false}
              disabled
              onChange={nothing}
            />
            <SwitchRow
              label="Check-ins"
              detail="When TrainWise asks how you feel today, which waits on Home either way"
              value
              onChange={nothing}
            />
            <TimeRow
              label="Remind me at"
              value="07:30"
              open={false}
              onToggle={nothing}
              onChange={nothing}
              last
            />
          </Section>

          <Section title="Setup steps">
            <StepProgress step={2} of={6} />
            <NumberedSteps
              title="Six steps, about five minutes"
              steps={SETUP_STEPS}
              current={1}
            />
            <BulletList
              title="What it learns, if you allow it"
              items={['Which screens you open', 'A few things you do']}
            />
            <ButtonPair>
              <Button variant="outline" label="Don’t allow" onPress={nothing} />
              <Button variant="outline" label="Allow" onPress={nothing} />
            </ButtonPair>
            <View className="flex-row items-center gap-2">
              <Text variant="title">Coach</Text>
              <AiLabel />
            </View>
          </Section>

          <Section title="Access ended">
            <AccessEndedLine ended="subscription ended" />
            <AccessEndedLine ended="free time ended" />
          </Section>
          <Section title="Coach turns">
            {/* A turn reads the phone's database, which the gallery has none of, so only what heads an unasked one. */}
            <Unasked />
          </Section>
          <Section title="Coach cards">
            {[
              { title: 'Week', card: SAMPLE_WEEK_CARD },
              {
                title: 'Week, changed since the answer',
                card: SAMPLE_WEEK_CARD,
                changed:
                  'An activity arrived after it. Opens your week as it is now.',
              },
              {
                title: 'Week, nothing done yet',
                card: SAMPLE_WEEK_AHEAD,
                // On its Monday, since a Week with nothing done has no days gone by.
                today: '2026-12-14',
              },
              {
                title: 'Workout',
                card: SAMPLE_WORKOUT_CARD,
                workoutTitle: 'Tempo run',
              },
              { title: 'Readiness', card: SAMPLE_READINESS_CARD },
              { title: 'Forecast', card: SAMPLE_FORECAST_CARD },
              {
                title: 'Forecast, no range yet',
                card: SAMPLE_FORECAST_NO_RANGE,
              },
            ].map(({ title, card, changed, workoutTitle, today }) => (
              <View
                key={title}
                testID={`gallery-coach-card-${title}`}
                className="gap-2"
              >
                <Text variant="caption">{title}</Text>
                <CoachCardView
                  card={card}
                  today={today ?? CARD_TODAY}
                  changed={changed}
                  workoutTitle={workoutTitle}
                  onOpen={nothing}
                />
              </View>
            ))}
          </Section>
          <Section title="Today widget">
            <WidgetSamples />
          </Section>

          <Section title="Empty, loading and error">
            <EmptyState
              title="No plan yet"
              message="Today's workout will appear here once your season plan is ready."
            />
            <EmptyState
              title="No goal events yet"
              message="Add the event you are training for, and the Coach builds your season plan around it."
              action={{ label: 'Add a goal event', onPress: nothing }}
            />
            <LoadingState label="Loading your week" />
            <ErrorState
              title="Intervals.icu did not answer"
              message="Your training on this phone is safe. Try again in a minute."
              onRetry={nothing}
            />
          </Section>

          <Section title="Placeholders and waiting">
            <CardPlaceholder />
            <Placeholder label="Loading your Activities">
              <PlaceholderRows rows={2} />
            </Placeholder>
            <WaitingSample />
          </Section>

          <Section title="Saving">
            <Text variant="caption">
              {describeLastUpdated(undefined, SAMPLE_TODAY, 1)}
            </Text>
          </Section>

          <Section title="Mark">
            <View className="flex-row items-center gap-6">
              <Mark size={28} />
              <Mark size={28} updating />
              <Mark size={48} />
            </View>
          </Section>

          <Section title="Motion">
            <MotionSamples />
          </Section>

          <Section title="Haptics">
            <Text variant="caption">
              Only these four moments tap the hand. Feel them on a phone; a
              simulator has none.
            </Text>
            <Button
              label="Plan accepted"
              onPress={haptics.planApproved}
              variant="plain"
            />
            <Button
              label="A change refused"
              onPress={haptics.refused}
              variant="plain"
            />
            <Button
              label="Workout landed"
              onPress={haptics.workoutLanded}
              variant="plain"
            />
            <Button label="Saved" onPress={haptics.saved} variant="plain" />
          </Section>

          <Section title="Hours each week">
            <WeekBars
              label="A phase of five weeks, the third this week."
              bars={[60, 75, 90, 45, 105].map((minutes, at) => ({
                key: `week-${at}`,
                label: String(at + 1),
                minutes: { run: minutes, ride: minutes * 1.5, other: 20 },
                mark: at === 2 ? 'now' : at < 2 ? 'past' : 'plain',
              }))}
            />
            <WeekBars
              label="The same weeks in a draft, the fourth dropped for time off."
              bars={[60, 75, 90, 0, 90].map((minutes, at) => ({
                key: `draft-${at}`,
                label: String(at + 1),
                minutes: { run: minutes, ride: 0, other: 0 },
                was: { run: [60, 75, 90, 45, 105][at] ?? 0, ride: 0, other: 0 },
                mark: at >= 3 ? 'changed' : 'plain',
              }))}
            />
          </Section>
          <Section title="Next and this week on Home">
            <NextDays days={NEXT_SAMPLE} today={GALLERY_DAY} />
            {GLANCE_SAMPLES.map(({ title, glance }) =>
              glance === undefined ? null : (
                <View key={title} className="gap-2 pb-4">
                  <Text variant="label">{title}</Text>
                  <WeekLine glance={glance} />
                </View>
              )
            )}
          </Section>
          <Section title="A change to your plan">
            {SAMPLE_PROPOSALS.map((proposal, index) => (
              <ProposalCard
                key={proposal.id}
                proposal={proposal}
                noticed={index === 0 ? SAMPLE_INSIGHT : undefined}
                onOpen={nothing}
                onApprove={nothing}
                onDecline={nothing}
              />
            ))}
            {/* While a Draft accepted offline waits to be sent, as no flow can reach. */}
            <ProposalCard
              proposal={{
                ...SAMPLE_PROPOSALS.at(-1)!,
                id: 'sample-waits-for-plan',
                cannotAccept: WAITS_FOR_PLAN,
              }}
              onOpen={nothing}
              onApprove={nothing}
              onDecline={nothing}
            />
            {/* While another Proposal accepted offline waits to be sent, as no flow can reach. */}
            <ProposalCard
              proposal={{
                ...SAMPLE_PROPOSALS.at(-1)!,
                id: 'sample-waits-for-change',
                cannotAccept: WAITS_FOR_CHANGE,
              }}
              onOpen={nothing}
              onApprove={nothing}
              onDecline={nothing}
            />
            <ProposalAnswered answer="approved" />
            <ProposalAnswered answer="declined" />
          </Section>

          <Section title="A new draft of your plan">
            <PlanDraftCard
              current={SAMPLE_CURRENT}
              draft={SAMPLE_DRAFT}
              onApprove={nothing}
              onDecline={nothing}
              today="2026-12-16"
              tradeOffs={[]}
            />
            {/* While a Proposal accepted offline waits to be sent, as no flow can reach. */}
            <PlanDraftCard
              cannotAccept={DRAFT_WAITS}
              current={SAMPLE_CURRENT}
              draft={SAMPLE_DRAFT}
              onApprove={nothing}
              onDecline={nothing}
              today="2026-12-16"
              tradeOffs={[]}
            />
            {/* Once a Proposal accepted since has reached TrainWise, so Decline is the one next step. */}
            <PlanDraftCard
              cannotAccept={DRAFT_MOVED_ON}
              current={SAMPLE_CURRENT}
              draft={SAMPLE_DRAFT}
              onApprove={nothing}
              onDecline={nothing}
              today="2026-12-16"
              tradeOffs={[]}
            />
            <PlanDraftCard
              current={SAMPLE_CURRENT}
              draft={SAMPLE_DRAFT_AGAIN}
              onApprove={nothing}
              onDecline={nothing}
              today="2026-12-20"
              tradeOffs={[]}
            />
            <NotPlannedNote
              drafting={false}
              notPlanned={{
                draftId: 'sample-draft',
                declinedAt: new Date(2026, 11, 18),
                changes: SAMPLE_INPUT_CHANGES,
              }}
              onDraft={nothing}
              today="2026-12-18"
            />
          </Section>

          <Section title="What TrainWise noticed">
            <WinCard
              wins={SAMPLE_WINS.slice(0, 1)}
              onOpen={nothing}
              onDismiss={nothing}
            />
            <WinCard wins={SAMPLE_WINS} onOpen={nothing} onDismiss={nothing} />
            <WaitingList
              items={STANDING_INSIGHTS.map((insight) =>
                insightItem(insight, nothing)
              )}
            />
            {INSIGHT_SHEETS.map(({ title, status, insight }) =>
              insight === undefined ? null : (
                <View key={title} className="gap-2">
                  <Text variant="caption">{title}</Text>
                  <View className="gap-4 overflow-hidden rounded-2xl bg-sheet px-4 pt-6 pb-4">
                    <InsightDetail
                      insight={insight}
                      status={status}
                      onOpen={nothing}
                      onAsk={nothing}
                      onDismiss={nothing}
                    />
                  </View>
                </View>
              )
            )}
          </Section>

          <Section title="Workout Review">
            <WorkoutReviewCard
              review={SAMPLE_WORKOUT_REVIEW}
              onRead={nothing}
              onDismiss={nothing}
            />
            {[
              { title: 'With a drafted change', proposal: SAMPLE_PROPOSALS[0] },
              {
                title: 'With nothing drafted',
                proposal: undefined,
                review: { ...SAMPLE_WORKOUT_REVIEW, added: undefined },
              },
            ].map(({ title, proposal, review }) => (
              <View key={title} className="gap-2">
                <Text variant="caption">{title}</Text>
                <View className="gap-4 overflow-hidden rounded-2xl bg-sheet px-4 pt-6 pb-4">
                  <WorkoutReviewDetail
                    review={review ?? SAMPLE_WORKOUT_REVIEW}
                    proposal={proposal}
                    onReview={nothing}
                    onAsk={nothing}
                    onOpen={nothing}
                  />
                </View>
              </View>
            ))}
          </Section>

          <Section title="Weekly Review">
            <HomeWeeklyReviewRow
              shown={SAMPLE_REVIEWS[0].shown}
              onOpen={nothing}
            />
            {SAMPLE_WINS.slice(0, 1).map((win) => (
              <WinRow key={win.id} win={win} onOpen={undefined} />
            ))}
            {SAMPLE_REVIEWS.map(({ title, shown, noAnswer }) => (
              <View key={title} className="gap-2">
                <Text variant="caption">{title}</Text>
                <View className="rounded-2xl border border-border p-4">
                  <WeeklyReviewContent shown={shown} noAnswer={noAnswer} />
                </View>
              </View>
            ))}
          </Section>

          <Section title="A pain report the Coach drafted">
            <DraftCard
              draft={SAMPLE_PAIN_DRAFT}
              onReport={nothing}
              onChange={nothing}
              onDecline={nothing}
            />
            <DeclinedDraft onReport={nothing} />
            <DeclinedDraft
              stop={painAdvice(
                {
                  ...SAMPLE_PAIN_DRAFT,
                  area: 'chest',
                  reportedOn: '2026-12-14',
                },
                []
              )}
              onReport={nothing}
            />
            <StaleDraft
              draftedAt={new Date(2026, 11, 14)}
              onTellAgain={nothing}
            />
          </Section>

          <Section title="Time off the Coach drafted">
            <DraftedTimeOff
              draft={{ ...SAMPLE_TIME_OFF_DRAFT, stillPossible: ['running'] }}
              today="2026-12-21"
              chosen={['running', 'cycling']}
              onAdd={nothing}
              onChange={nothing}
              onDecline={nothing}
            />
          </Section>

          {SAMPLE_PLAN_WEEK === undefined ? null : (
            <>
              <Section title="A ride">
                <WorkoutView
                  workout={{ ...SAMPLE_RIDE, exercises: [] }}
                  steps={SAMPLE_RIDE_STEPS}
                  why={whyLaidOut(
                    SAMPLE_RIDE,
                    SAMPLE_PLAN_WEEK,
                    SAMPLE_REASONS,
                    SAMPLE_FACTS
                  )}
                  watch={{ text: 'On your watch', tone: 'positive' }}
                />
              </Section>
              {SAMPLE_TEMPO_WEEK === undefined ? null : (
                <Section title="Why a tempo run, for a goal event">
                  <WorkoutView
                    workout={{ ...SAMPLE_TEMPO, exercises: [] }}
                    steps={undefined}
                    why={whyLaidOut(
                      SAMPLE_TEMPO,
                      SAMPLE_TEMPO_WEEK,
                      SAMPLE_TEMPO_REASONS,
                      SAMPLE_TEMPO_FACTS
                    )}
                    watch={undefined}
                  />
                </Section>
              )}
              <Section title="A long ride, with its fuelling">
                <WorkoutView
                  workout={{ ...SAMPLE_LONG_RIDE, exercises: [] }}
                  steps={undefined}
                  why={whyLaidOut(
                    SAMPLE_LONG_RIDE,
                    SAMPLE_PLAN_WEEK,
                    SAMPLE_REASONS,
                    SAMPLE_FACTS
                  )}
                  watch={undefined}
                />
              </Section>
              <Section title="A missed ride">
                <WorkoutView
                  workout={{ ...SAMPLE_RIDE, exercises: [] }}
                  steps={SAMPLE_RIDE_STEPS}
                  why={whyLaidOut(
                    SAMPLE_RIDE,
                    SAMPLE_PLAN_WEEK,
                    SAMPLE_REASONS,
                    SAMPLE_FACTS
                  )}
                  watch={undefined}
                  missed={SAMPLE_MISSED}
                />
              </Section>
              <Section title="A strength workout">
                <WorkoutView
                  workout={SAMPLE_STRENGTH}
                  steps={undefined}
                  why={whyLaidOut(
                    SAMPLE_STRENGTH,
                    SAMPLE_PLAN_WEEK,
                    SAMPLE_REASONS,
                    SAMPLE_FACTS
                  )}
                  lifted={SAMPLE_LIFTED}
                  watch={{ text: 'Stays in the app for now', tone: 'muted' }}
                />
              </Section>
              <Section title="A strength workout without a gym">
                <WorkoutView
                  workout={SAMPLE_BODYWEIGHT}
                  steps={undefined}
                  why={whyLaidOut(
                    SAMPLE_BODYWEIGHT,
                    SAMPLE_PLAN_WEEK,
                    SAMPLE_REASONS,
                    SAMPLE_FACTS
                  )}
                  watch={undefined}
                />
              </Section>
            </>
          )}

          <Section title="Week notes">
            {SAMPLE_WEEK_NOTES.map((note) => (
              <Text key={note} variant="caption">
                {note}
              </Text>
            ))}
          </Section>

          <Section title="Range bar">
            <RangeBar
              low={44}
              high={49}
              value={46}
              label="Resting heart rate 46 bpm, within your usual range of 44 to 49 bpm"
            />
            <RangeBar
              low={63}
              high={77}
              value={59}
              label="HRV 59 ms, lower than usual. Usual 63 to 77 ms"
            />
            <RangeBar
              low={6.2}
              high={8.2}
              value={6.8}
              hollow
              label="Sleep 6 h 48, from Tuesday, not counted today. Usual 6 h 12 to 8 h 12"
            />
          </Section>

          <Section title="Your race">
            <RaceSamples />
          </Section>

          <Section title="Readiness">
            <ReadinessSamples />
          </Section>

          <Section title="Charts">
            <ChartSection
              title="Fitness and fatigue"
              summary={describeTrend(SAMPLE_DAYS, 'over 6 weeks') ?? ''}
              legend={
                <Legend
                  items={[
                    { label: 'Fitness', color: 'bg-fitness', mark: 'line' },
                    { label: 'Fatigue', color: 'bg-fatigue', mark: 'dashed' },
                  ]}
                />
              }
              chart={
                <TrendChart
                  days={SAMPLE_DAYS}
                  label={trendChartLabel(SAMPLE_DAYS, 'over 6 weeks')}
                  today={SAMPLE_TODAY}
                />
              }
              table={
                <ChartTable
                  columns={['Day', 'Fitness', 'Fatigue', 'Form']}
                  rows={conditionRows(SAMPLE_DAYS).map((row) => ({
                    label: row.day,
                    values: [row.fitness, row.fatigue, row.form],
                  }))}
                />
              }
            />
            <HoursChart
              weeks={SAMPLE_WEEKS}
              label={hoursChartLabel(SAMPLE_WEEKS)}
              today={SAMPLE_TODAY}
              sports={['running', 'cycling', 'strength']}
            />
            {SAMPLE_WEEK === undefined ? null : <WeekBar week={SAMPLE_WEEK} />}
          </Section>

          <Section title="Forecast">
            {GALLERY_FORECASTS.map(({ title, forecast, sport }) => {
              const described = describeForecast(forecast, {
                today: GALLERY_DAY,
              })
              return (
                <View key={title} className="gap-4 pb-4">
                  <Text variant="label">{title}</Text>
                  <ForecastSummary described={described} sport={sport} />
                  <ForecastTargets targets={described.targets} />
                  <ForecastReasons
                    title="Holding it back"
                    items={limiterFirst(forecast.gaps, forecast.judgement)}
                    sport={sport}
                  />
                </View>
              )
            })}
            <View className="gap-4 pb-4">
              <Text variant="label">A marathon's basis, as rows</Text>
              <ForecastReasons
                title="Holding it back"
                items={reasonRows(BASIS_GAPS)}
                sport="running"
              />
              <ForecastReasons
                title="What it rests on"
                items={reasonRows(BASIS_FACTORS)}
                sport="running"
              />
            </View>
            <ForecastHistory
              forecast={HALF_MARATHON}
              described={describeForecast(HALF_MARATHON, {
                today: GALLERY_DAY,
              })}
              sport="running"
              today={GALLERY_DAY}
            />
            <Text variant="label">Race week, still racing under pain</Text>
            <RaceForecastCard
              forecast={describeForecast(HALF_MARATHON, {
                today: GALLERY_DAY,
                underPain: true,
              })}
              onOpen={nothing}
            />
            <RaceForecastCard forecast="changed" onOpen={nothing} />
          </Section>

          <Section title="What to work on">
            {GALLERY_WORK.map((event) => (
              <GoalEventWorkView
                key={event.id}
                event={event}
                askLater={undefined}
                onAsk={
                  event.work?.kind === 'judged' &&
                  event.work.limiter !== undefined
                    ? nothing
                    : undefined
                }
              />
            ))}
            <GoalEventWorkView
              event={GALLERY_WORK[0]}
              askLater="Turn the Coach on in Privacy to ask it."
              onAsk={nothing}
            />
          </Section>

          <Section title="A Workout's goal event">
            {GOAL_EVENT_LINES.map((line) => (
              <GoalEventLineView
                key={line.tone}
                line={line}
                variant="body"
                from="Gallery"
              />
            ))}
          </Section>

          <Section title="What if">
            {WHAT_IF_ANSWER.notProposal === undefined ? null : (
              <NotProposal said={WHAT_IF_ANSWER.notProposal} />
            )}
            {WHAT_IF_ANSWER.events.map((event) => (
              <EventCompare key={event.id} event={event} />
            ))}
            <ChangedWeeks answer={WHAT_IF_ANSWER} />
          </Section>

          <Section title="Paywall">
            {GALLERY_PAYWALLS.map(({ title, ...state }) => (
              <PaywallSample key={title} title={title} {...state} />
            ))}
            <Text variant="label">Access slow to arrive</Text>
            <AccessSlow
              accepting
              back="Plan"
              onBack={nothing}
              onCheck={nothing}
            />
          </Section>

          <Section title="Subscription">
            {GALLERY_SUBSCRIPTIONS.map(
              ({ title, offline, outcome, ...held }) => (
                <View key={title} className="gap-3 pb-6">
                  <Text variant="label">{title}</Text>
                  <SubscriptionView
                    summary={summaryOf(
                      { ...GALLERY_SUBSCRIPTION, ...held },
                      new Date(2026, 11, 28)
                    )}
                    store={held.store ?? GALLERY_SUBSCRIPTION.store}
                    offline={offline ?? false}
                    outcome={outcome}
                    waits
                    onManage={nothing}
                    onRefund={nothing}
                    onSubscribe={nothing}
                    onRestore={nothing}
                    onCheck={nothing}
                  />
                </View>
              )
            )}
          </Section>

          <Text testID="gallery-end" variant="caption" className="pt-4">
            The tab bar sits below.
          </Text>
        </Screen>
        <TabBar current={tab} onSelect={act(chooseTab)} />
      </View>
    </ScopedTheme>
  )
}

const GALLERY_OFFER: Offer = {
  plans: [
    { id: 'yearly', price: '€129.99', perMonth: '€10.83' },
    { id: 'monthly', price: '€12.99' },
  ],
  trial: true,
}

const GALLERY_WAITLIST: Offer = {
  plans: GALLERY_OFFER.plans.slice(0, 1),
  trial: true,
  waitlist: { firstYear: '€99.99', redeemUrl: '' },
}

const GALLERY_SUBSCRIPTION: EntitlementRow = {
  id: 1,
  active: true,
  endsAt: new Date(2027, 11, 12),
  kind: 'paid',
  store: 'app store',
  billing: 'yearly',
  renews: true,
  hadTrial: true,
}

interface SubscriptionSample extends Partial<EntitlementRow> {
  readonly title: string
  readonly offline?: boolean
  readonly outcome?: 'refund asked' | 'failed' | 'bought'
}

const GALLERY_SUBSCRIPTIONS: readonly SubscriptionSample[] = [
  { title: 'Renewing' },
  { title: 'Trial', kind: 'trial', endsAt: new Date(2027, 0, 9) },
  { title: 'Cancelled', renews: false },
  { title: 'Payment failed', kind: 'grace period' },
  { title: 'Given by TrainWise', kind: 'granted', store: null, billing: null },
  { title: 'Bought in Google Play', store: 'play store' },
  { title: 'Offline', offline: true },
  { title: 'Refund asked', outcome: 'refund asked' },
  { title: 'Store did not open', outcome: 'failed' },
  {
    title: 'Ended',
    active: false,
    renews: false,
    endsAt: new Date(2026, 11, 3),
  },
  {
    title: 'Restored, not open yet',
    active: false,
    renews: false,
    endsAt: new Date(2026, 11, 3),
    outcome: 'bought',
  },
  {
    title: 'Free time ended',
    active: false,
    store: null,
    renews: false,
    hadTrial: false,
    endsAt: new Date(2026, 11, 3),
  },
  { title: 'Never subscribed', active: false, endsAt: null, hadTrial: false },
]

interface PaywallState {
  readonly title: string
  readonly offer?: OfferState
  readonly outcome?: Bought
  readonly reminds?: boolean
  readonly accepting?: boolean
}

const GALLERY_PAYWALLS: readonly PaywallState[] = [
  { title: 'A trial' },
  { title: 'Prices loading', offer: 'loading' },
  { title: 'Failed', outcome: 'failed' },
  { title: 'Not seen yet', outcome: 'unclear' },
  { title: 'Offline', offer: 'offline' },
  { title: 'TrainWise not reached', offer: 'unreachable' },
  { title: 'Had a trial before', offer: { ...GALLERY_OFFER, trial: false } },
  {
    title: 'Subscribing again',
    offer: { ...GALLERY_OFFER, trial: false },
    accepting: false,
  },
  { title: 'No reminders allowed', reminds: false },
  { title: "Another account's subscription", outcome: 'other account' },
  { title: 'From the waitlist', offer: GALLERY_WAITLIST },
  {
    title: 'From the waitlist, not seen yet',
    offer: GALLERY_WAITLIST,
    outcome: 'unclear',
  },
  {
    title: 'From the waitlist, had a trial before',
    offer: { ...GALLERY_OFFER, trial: false, missedWaitlistOffer: true },
  },
]

function PaywallSample({
  title,
  offer = GALLERY_OFFER,
  outcome,
  reminds = true,
  accepting = true,
}: PaywallState) {
  const [chosen, choosePlan] = useActionState(
    (_: PricedPlan['id'], next: PricedPlan['id']) => next,
    'yearly'
  )
  const answered = typeof offer === 'string' ? undefined : offer
  const trial = answered?.trial ?? true
  const plan = answered?.plans.find(({ id }) => id === chosen)
  const now = new Date(2026, 11, 28)
  return (
    <View className="gap-4 pb-6">
      <Text variant="label">{title}</Text>
      <Text variant="title">{paywallTitle(trial, accepting)}</Text>
      <PaywallContent
        offer={offer}
        trial={trial}
        accepting={accepting}
        plan={plan}
        onChoose={(id) => startTransition(() => choosePlan(id))}
        outcome={outcome}
        reminds={reminds}
        now={now}
        onReload={nothing}
        onRestore={nothing}
        onTerms={nothing}
        onPrivacy={nothing}
      />
      {offer === 'offline' || offer === 'unreachable' ? null : (
        <PaywallFooter
          plan={plan}
          trial={trial}
          waitlist={answered?.waitlist}
          outcome={outcome}
          now={now}
          onBuy={nothing}
          onCheck={nothing}
        />
      )}
    </View>
  )
}

// A season of signs, as an athlete with a marathon in April would see them on 17 December.
const SIGNS_DAY = '2026-12-17'
const galleryPace = (seconds: number, setAt: string) => ({
  sport: 'running' as const,
  measure: 'pace',
  value: 1000 / seconds,
  setAt: new Date(setAt),
})
const galleryWeek = (monday: string, likely: number) => ({
  weekOf: monday,
  day: monday,
  confidence: 'medium',
  today: null,
  onTheDay: {
    fastestSeconds: likely - 240,
    likelySeconds: likely,
    slowestSeconds: likely + 240,
  },
})
const galleryRun = (startedAt: string, secondsPerKm: number) => ({
  sport: 'running',
  startedAt: new Date(startedAt),
  averageHeartRate: 138,
  workoutId: null,
  paceByHeartRate: [
    { bpm: 145, seconds: 1800, metersPerSecond: 1000 / secondsPerKm },
  ],
})
const GALLERY_FIRST_THRESHOLD = thresholdProposalView(
  {
    id: 'gallery-first-threshold',
    sport: 'cycling',
    measure: 'power',
    current: null,
    proposed: 240,
    confidence: 'high',
    evidence: [{ activityId: 'gallery-test', estimate: 240, test: true }],
    zones: [],
    workoutIds: ['a', 'b', 'c'],
    provider: 'intervals.icu',
    answer: null,
  },
  [],
  new Date('2026-12-09T08:00:00Z')
)
const GALLERY_SIGNS = [
  thresholdSign({
    sport: 'running',
    history: [
      galleryPace(278, '2026-06-10T08:00:00Z'),
      galleryPace(275, '2026-10-12T08:00:00Z'),
      galleryPace(272, '2026-11-20T08:00:00Z'),
    ],
    approvals: [
      {
        sport: 'running',
        measure: 'pace',
        proposed: 1000 / 275,
        approvedAt: new Date('2026-10-10T08:00:00Z'),
      },
      {
        sport: 'running',
        measure: 'pace',
        proposed: 1000 / 272,
        approvedAt: new Date('2026-11-18T08:00:00Z'),
      },
    ],
    today: SIGNS_DAY,
  }),
  forecastSign({
    event: {
      name: 'Rotterdam Marathon',
      minimumTargetSeconds: 12_900,
      stretchTargetSeconds: 12_600,
    },
    history: [
      galleryWeek('2026-07-27', 13_560),
      galleryWeek('2026-08-31', 13_440),
      galleryWeek('2026-09-28', 13_380),
      galleryWeek('2026-10-26', 13_260),
      galleryWeek('2026-11-30', 12_840),
      galleryWeek('2026-12-14', 12_660),
    ],
    today: SIGNS_DAY,
  }),
  easyPaceSign({
    runs: [
      galleryRun('2026-08-09T08:00:00Z', 384),
      galleryRun('2026-09-13T08:00:00Z', 380),
      galleryRun('2026-10-11T08:00:00Z', 373),
      galleryRun('2026-11-08T08:00:00Z', 368),
      galleryRun('2026-12-06T08:00:00Z', 362),
    ],
    kinds: new Map(),
    zones: [
      { name: 'Z1', upTo: 130 },
      { name: 'Z2', upTo: 145 },
      { name: null, upTo: null },
    ],
    today: SIGNS_DAY,
  }),
].filter((sign) => sign !== undefined)
