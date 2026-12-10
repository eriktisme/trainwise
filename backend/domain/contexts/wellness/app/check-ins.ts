import type {
  CheckInAnswer,
  CheckInAnswered,
  CheckInQuestion,
  DoubtfulPart,
} from '@/domain/engine'
import { dayIn } from '@/domain/platform/time-zone'

/** An answer with when the Athlete made it, so an older one arriving from another phone never replaces it. */
export interface StoredAnswer extends CheckInAnswered {
  readonly answeredAt: string
}

/** One day's Check-in as kept; no questions means the day was decided and nothing asked. */
export interface StoredCheckIn {
  readonly day: string
  readonly questions: readonly CheckInQuestion[]
  readonly doubts: readonly DoubtfulPart[]
  readonly answers: readonly StoredAnswer[]
}

export interface CheckInStore {
  readonly on: (day: string) => Promise<StoredCheckIn | undefined>
  /** Keeps the day's decision, unless one is kept already, and answers the one kept. */
  readonly decide: (
    decided: StoredCheckIn & { readonly engineVersion: string }
  ) => Promise<StoredCheckIn>
  /** Replaces the answers; a Pain Report's ID replaces the one kept, and null keeps it. */
  readonly answer: (
    day: string,
    answers: readonly StoredAnswer[],
    painId: string | null
  ) => Promise<void>
}

const REFUSALS = {
  'check-in not found': 'There is no check-in for that day to answer.',
  'check-in expired':
    'That check-in was for a day that has ended, so the answer was not kept.',
  'question not asked': 'That question was not asked that day.',
} as const

export type CheckInRefusal = keyof typeof REFUSALS

export type CheckInRecorded =
  | { readonly status: 'accepted' }
  | {
      readonly status: 'refused'
      readonly reason: CheckInRefusal
      readonly message: string
    }

export interface RecordCheckInPorts<Pain extends { readonly id: string }> {
  readonly checkIns: CheckInStore
  /** The pain rule, which keeps the Pain Report and offers the Proposal easing the coming days. */
  readonly reportPain: (pain: Pain) => Promise<void>
  /** The Athlete's IANA time zone; null when their phone has sent none. */
  readonly timeZone: string | null
}

export interface CheckInGiven<Pain> {
  readonly day: string
  readonly answers: readonly {
    readonly question: CheckInQuestion
    readonly answer: CheckInAnswer
  }[]
  readonly pain?: Pain
}

// Twelve hours behind UTC is the last place a day ends.
const BEHIND_MS = 12 * 60 * 60 * 1000

// With no time zone, the earliest day anywhere, so a Check-in never closes before the Athlete's day ends.
const dayWhere = (at: Date, timeZone: string | null): string =>
  timeZone === null
    ? new Date(at.getTime() - BEHIND_MS).toISOString().slice(0, 10)
    : dayIn(at, timeZone)

const refused = (reason: CheckInRefusal): CheckInRecorded => ({
  status: 'refused',
  reason,
  message: REFUSALS[reason],
})

/*
 * Keeps the Athlete's answers to a Check-in as their own account, merged
 * with those given before, while it waits: until the end of its day where
 * they are, judged by when they answered, so an answer made offline counts
 * when it arrives. Pain always reaches the pain rule, even when the
 * Check-in no longer waits, since everything that hears pain passes it on.
 */
export const recordCheckIn = async <Pain extends { readonly id: string }>(
  ports: RecordCheckInPorts<Pain>,
  given: CheckInGiven<Pain>,
  madeAt: Date
): Promise<CheckInRecorded> => {
  if (given.pain !== undefined) await ports.reportPain(given.pain)
  const stored = await ports.checkIns.on(given.day)
  const why =
    stored === undefined || stored.questions.length === 0
      ? 'check-in not found'
      : dayWhere(madeAt, ports.timeZone) > given.day
        ? 'check-in expired'
        : given.answers.some(
              ({ question }) => !stored.questions.includes(question)
            )
          ? 'question not asked'
          : undefined
  if (why !== undefined || stored === undefined)
    return given.pain === undefined
      ? refused(why ?? 'check-in not found')
      : { status: 'accepted' }
  const answeredAt = madeAt.toISOString()
  // In the order asked, each the answer made last, wherever it was made.
  const answers = stored.questions.flatMap((question): StoredAnswer[] => {
    const kept = stored.answers.find((each) => each.question === question)
    const fresh = given.answers.find((each) => each.question === question)
    return fresh !== undefined &&
      (kept === undefined || kept.answeredAt <= answeredAt)
      ? [{ question, answer: fresh.answer, answeredAt }]
      : kept === undefined
        ? []
        : [kept]
  })
  // The same answers again change nothing.
  const said = (kept: readonly StoredAnswer[]) =>
    JSON.stringify(kept.map(({ question, answer }) => [question, answer]))
  if (given.pain !== undefined || said(answers) !== said(stored.answers))
    await ports.checkIns.answer(given.day, answers, given.pain?.id ?? null)
  return { status: 'accepted' }
}
