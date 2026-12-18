import type {
  CourseType,
  GoalEvent,
  GoalEventSport,
  Priority,
  TimeTarget,
} from '@repo/contracts'

/*
 * The goal event form's words as the Athlete typed them, turned into a Goal
 * Event, or into what to fix. It refuses what TrainWise would, so a change
 * the phone saves is one TrainWise accepts.
 */

/** What the Athlete entered, as text where they typed it. */
export interface GoalEventInput {
  readonly name: string
  /** YYYY-MM-DD, or null before they choose one. */
  readonly date: string | null
  readonly sport: GoalEventSport
  /** Kilometres, such as "21.1". */
  readonly distance: string
  /** How hilly the course is, or null while not given. */
  readonly courseType: CourseType | null
  /** The course's total climbing in metres, such as "1200", or blank while not given; it outweighs the type. */
  readonly climbing: string
  readonly priority: Priority
  /** The time they would be happy with, such as "1:45", or blank to simply finish. */
  readonly minimum: string
  /** A faster time to aim for, or blank for none. */
  readonly stretch: string
}

export type GoalEventField =
  | 'limit'
  | 'name'
  | 'date'
  | 'distance'
  | 'climbing'
  | 'minimum'
  | 'stretch'

export type GoalEventProblems = Partial<Record<GoalEventField, string>>

export type CheckedGoalEvent =
  | { readonly ok: true; readonly event: Omit<GoalEvent, 'id'> }
  | { readonly ok: false; readonly problems: GoalEventProblems }

// The contract's bounds, so nothing the form lets through is refused as invalid.
const LONGEST_NAME = 120
const LONGEST_KILOMETRES = 2000
const MOST_CLIMBING_METERS = 100_000
const LONGEST_SECONDS = 14 * 24 * 60 * 60
// The planning context's cap.
const MOST_GOAL_EVENTS = 100

const CONTROL_CHARACTER = /\p{Cc}/u

/** The course types, each standing for a band of climbing per kilometre the Forecast takes whole. */
export const COURSE_TYPES = [
  { label: 'Flat', value: 'flat' },
  { label: 'Rolling', value: 'rolling' },
  { label: 'Hilly', value: 'hilly' },
  { label: 'Mountainous', value: 'mountainous' },
] as const

/** Each Priority as the Athlete chooses it, on the goal event form and in a what-if. */
export const PRIORITIES = [
  {
    value: 'A',
    title: 'A · the main goal',
    detail: 'The season is built to peak here. You can have one or two.',
  },
  {
    value: 'B',
    title: 'B · a race that counts',
    detail:
      'A chance to test your pacing and fuelling. Training eases off for a few days before, then carries on.',
  },
  {
    value: 'C',
    title: 'C · for fun or practice',
    detail: 'Trained through, used as a hard workout.',
  },
] as const

/** The run distances most races are, at their exact length, so a marathon is never typed as 42.2. */
export const RUN_DISTANCES = [
  { label: '5K', distance: '5' },
  { label: '10K', distance: '10' },
  { label: 'Half marathon', distance: '21.0975' },
  { label: 'Marathon', distance: '42.195' },
] as const

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * The last day a Goal Event may be held, two years after `today`, as
 * TrainWise allows, so no Season Plan grows too large to sync. 29 February
 * gives 28 February, since a year two on is never a leap year.
 */
export const furthestDate = (today: string): string => {
  const later = `${Number(today.slice(0, 4)) + 2}${today.slice(4)}`
  return later.endsWith('-02-29') ? later.replace(/29$/, '28') : later
}

/** "1:45" as hours and minutes, or "1:45:30" with seconds, in whole seconds; null when it is neither. */
export const parseTime = (text: string): number | null => {
  const parts = text.trim().split(':')
  if (parts.length < 2 || parts.length > 3) return null
  if (!parts.every((part) => /^\d+$/.test(part))) return null
  const [hours = 0, minutes = 0, seconds = 0] = parts.map(Number)
  if (parts.slice(1).some((part) => part.length !== 2)) return null
  if (minutes > 59 || seconds > 59) return null
  return hours * 3600 + minutes * 60 + seconds
}

/** Whole seconds as the form shows them: "1:45", or "1:45:30" when there are seconds. */
export const timeText = (seconds: number): string => {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  return rest === 0
    ? `${hours}:${pad(minutes)}`
    : `${hours}:${pad(minutes)}:${pad(rest)}`
}

/** Metres as the form shows them in kilometres, such as "21.1" or "42.195". */
export const kilometresText = (meters: number): string => String(meters / 1000)

// A comma with one or two digits after it is a decimal mark, as in "21,1"; "1,200" is not read as 1.2.
const parseKilometres = (text: string): number | null => {
  const trimmed = text.trim()
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed)
  if (/^\d+,\d{1,2}$/.test(trimmed)) return Number(trimmed.replace(',', '.'))
  return null
}

// Whole metres, with or without commas for thousands, as in "1,200".
const parseMetres = (text: string): number | null => {
  const trimmed = text.trim()
  return /^\d+$/.test(trimmed) || /^\d{1,3}(,\d{3})+$/.test(trimmed)
    ? Number(trimmed.replaceAll(',', ''))
    : null
}

/** Metres as the climbing field shows them, such as "1200". */
export const metresText = (meters: number | null | undefined): string =>
  meters == null ? '' : String(meters)

const checkClimbing = (
  input: GoalEventInput,
  problems: GoalEventProblems
): number | null => {
  if (input.climbing.trim() === '') return null
  const meters = parseMetres(input.climbing)
  if (meters === null)
    problems.climbing = 'Write the climbing in whole metres, such as 1200.'
  else if (meters > MOST_CLIMBING_METERS)
    problems.climbing = 'Keep the climbing to 100,000 m or less.'
  return meters
}

const checkTime = (
  text: string,
  problems: GoalEventProblems,
  field: 'minimum' | 'stretch'
): TimeTarget | null => {
  if (text.trim() === '') return null
  const seconds = parseTime(text)
  if (seconds === null) {
    problems[field] = 'Write a time in hours and minutes, such as 1:45.'
    return null
  }
  if (seconds === 0) {
    problems[field] = 'Make the time longer than zero.'
    return null
  }
  if (seconds > LONGEST_SECONDS) {
    problems[field] = 'Keep the time to 14 days or less.'
    return null
  }
  return { kind: 'time', seconds }
}

/**
 * The Goal Event the Athlete entered, or what to fix in each field. `today`
 * is the phone's own date, YYYY-MM-DD; a Goal Event that already had a date
 * keeps it even once it has passed, as TrainWise allows.
 */
export const checkGoalEvent = (
  input: GoalEventInput,
  today: string,
  {
    keptDate = null,
    others = 0,
  }: {
    /** The day the Goal Event already had, when changing one. */
    readonly keptDate?: string | null
    /** How many other Goal Events the Athlete has, when adding one. */
    readonly others?: number
  } = {}
): CheckedGoalEvent => {
  const problems: GoalEventProblems = {}
  if (others >= MOST_GOAL_EVENTS)
    problems.limit = `You can have up to ${MOST_GOAL_EVENTS} goal events. Remove one you no longer need first.`

  const name = input.name.trim()
  if (name === '') problems.name = 'Give the event a name.'
  else if (name.length > LONGEST_NAME)
    problems.name = `Keep the name to ${LONGEST_NAME} characters.`
  else if (CONTROL_CHARACTER.test(name))
    problems.name = 'Keep the name to one line, without tabs.'

  // ISO calendar dates order as text.
  const { date } = input
  if (date === null) problems.date = 'Choose the day it is held.'
  else if (date !== keptDate && date < today)
    problems.date = 'That date has already passed.'
  else if (date > furthestDate(today))
    problems.date = 'Pick a date within two years.'

  const kilometres = parseKilometres(input.distance)
  const distanceMeters =
    kilometres === null ? null : Math.round(kilometres * 1000)
  if (input.distance.trim() === '')
    problems.distance = 'Say how far it is, in kilometres.'
  else if (distanceMeters === null && input.distance.includes(','))
    problems.distance =
      'Use a point for decimals, such as 42.195, and no comma for thousands.'
  else if (distanceMeters === null)
    problems.distance = 'Write the distance in kilometres, such as 21.1.'
  else if (distanceMeters < 1)
    problems.distance = 'Make the distance more than 0 km.'
  else if (distanceMeters > LONGEST_KILOMETRES * 1000)
    problems.distance = 'Keep the distance to 2,000 km or less.'

  const climbingMeters = checkClimbing(input, problems)

  const minimum = checkTime(input.minimum, problems, 'minimum')
  const stretch = checkTime(input.stretch, problems, 'stretch')
  if (
    minimum !== null &&
    stretch !== null &&
    stretch.seconds >= minimum.seconds
  )
    problems.stretch =
      'Your stretch time needs to be faster than the time you would be happy with.'

  if (
    Object.keys(problems).length > 0 ||
    date === null ||
    distanceMeters === null
  )
    return { ok: false, problems }
  return {
    ok: true,
    event: {
      name,
      date,
      sport: input.sport,
      distanceMeters,
      climbingMeters,
      courseType: input.courseType,
      priority: input.priority,
      minimumTarget: minimum ?? { kind: 'finish' },
      stretchTarget: stretch,
    },
  }
}

/** A Goal Event as the form starts with it, to change it. */
export const inputOf = (event: GoalEvent): GoalEventInput => ({
  name: event.name,
  date: event.date,
  sport: event.sport,
  distance: kilometresText(event.distanceMeters),
  courseType: event.courseType ?? null,
  climbing: metresText(event.climbingMeters),
  priority: event.priority,
  minimum:
    event.minimumTarget.kind === 'time'
      ? timeText(event.minimumTarget.seconds)
      : '',
  stretch:
    event.stretchTarget === null ? '' : timeText(event.stretchTarget.seconds),
})

/** The form for a new Goal Event: a run, Priority B, simply finishing. */
export const EMPTY_INPUT: GoalEventInput = {
  name: '',
  date: null,
  sport: 'running',
  distance: '',
  courseType: null,
  climbing: '',
  priority: 'B',
  minimum: '',
  stretch: '',
}

/** A day as YYYY-MM-DD, in the phone's own time zone. */
export const calendarDate = (at: Date): string =>
  `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`

/** The day a YYYY-MM-DD names, at midnight in the phone's own time zone. */
export const dayOf = (date: string): Date => {
  const [year = 2000, month = 1, day = 1] = date.split('-').map(Number)
  return new Date(year, month - 1, day)
}

/** A typed time read back in words, such as "45 h 00 min" for "45:00", or null when it is blank or not a time. */
export const timeReading = (text: string): string | null => {
  const seconds = parseTime(text)
  if (seconds === null || seconds === 0) return null
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  const clock =
    hours === 0 ? `${minutes} min` : `${hours} h ${pad(minutes)} min`
  return rest === 0 ? clock : `${clock} ${pad(rest)} s`
}

// Slower than any real finish: a walk for running, and a crawl for cycling.
const SLOWEST_SECONDS_PER_KM = { running: 20 * 60, cycling: 3600 / 5 } as const

/**
 * A warning, not a refusal, when the time the Athlete would be happy with is
 * slower than anyone races, such as "45:00" for a 10 km run read as 45 hours.
 */
export const slowTargetWarning = (input: GoalEventInput): string | null => {
  const seconds = parseTime(input.minimum)
  const kilometres = parseKilometres(input.distance)
  if (seconds === null || kilometres === null || kilometres <= 0) return null
  if (seconds / kilometres <= SLOWEST_SECONDS_PER_KM[input.sport]) return null
  return input.sport === 'running'
    ? 'That is slower than 20 min per km. Check it is hours and minutes.'
    : 'That is slower than 5 km/h. Check it is hours and minutes.'
}
