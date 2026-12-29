import { CANNOT_REACH } from '@/api/no-answer'
import { gotNoAnswer, type NoAnswer } from '@/api/status'
import type {
  PainArea,
  PainReport,
  PainSeverity,
  PlannedTradeOff,
} from '@repo/contracts'

import type { PainReported } from './advice'

/** The form as the Athlete fills it in; `sent` is the Pain Report once it is told. */
export interface PainDraft {
  readonly area: PainArea | undefined
  readonly severity: PainSeverity | undefined
  readonly changesMovement: boolean | undefined
  /** True once Tell TrainWise was pressed, so a missing answer says so only then. */
  readonly tried: boolean
  /** Dated by the phone, as the API dates it from when the Command was made. */
  readonly sent: PainReport | undefined
}

export const NEW_DRAFT: PainDraft = {
  area: undefined,
  severity: undefined,
  changesMovement: undefined,
  tried: false,
  sent: undefined,
}

export type PainQuestion = 'area' | 'severity' | 'changesMovement'

const MISSING: Readonly<Record<PainQuestion, string>> = {
  area: 'Choose where it hurts',
  severity: 'Choose how much it hurts',
  changesMovement: 'Choose whether it changes how you move',
}

/** What each unanswered question says, once Tell TrainWise was pressed. */
export const problemsOf = (
  draft: PainDraft
): Partial<Record<PainQuestion, string>> =>
  draft.tried
    ? Object.fromEntries(
        (Object.keys(MISSING) as PainQuestion[])
          .filter((question) => draft[question] === undefined)
          .map((question) => [question, MISSING[question]])
      )
    : {}

/** The Pain Report the answers make, or undefined while one is missing. */
export const reportedOf = (draft: PainDraft): PainReported | undefined => {
  const { area, severity, changesMovement } = draft
  if (
    area === undefined ||
    severity === undefined ||
    changesMovement === undefined
  )
    return undefined
  return { area, severity, changesMovement }
}

/** Where the Proposal easing the coming days stands, for the line under the advice. */
export type ComingDays =
  | { readonly state: 'waiting' }
  | { readonly state: NoAnswer }
  | { readonly state: 'failed' }
  | { readonly state: 'refused' }
  | { readonly state: 'arrived'; readonly proposalId: string }
  | { readonly state: 'nothing to change' }
  | { readonly state: 'no plan' }

export interface ComingDaysFacts {
  readonly painId: string
  readonly proposals: readonly {
    readonly id: string
    readonly reasons: readonly PlannedTradeOff[]
  }[]
  /** The outbox: the report is in it until the Update that brings what TrainWise made of it. */
  readonly outbox: readonly {
    readonly name: string
    readonly payload: unknown
    readonly status: 'waiting' | 'accepted' | 'refused'
  }[]
  /** Why the last Update failed, or null. */
  readonly failure: string | null
  readonly hasPlan: boolean
  /** Whether the plan stays as it is without access, so no Proposal comes. */
  readonly planStays: boolean
}

const namesPain = (payload: unknown, painId: string) =>
  typeof payload === 'object' &&
  payload !== null &&
  'id' in payload &&
  payload.id === painId

// "It hurt" after an Activity, and soreness that hurts in a Check-in, carry their Pain Report inside their answer.
const carriesPain = (name: string, payload: unknown, painId: string) =>
  name === 'reportPain'
    ? namesPain(payload, painId)
    : (name === 'answerActivityQuestion' || name === 'recordCheckIn') &&
      typeof payload === 'object' &&
      payload !== null &&
      'pain' in payload &&
      namesPain(payload.pain, painId)

/**
 * The Proposal names the Pain Report in its `pain-eased` reason. Once the
 * report has left the outbox, an Update has brought TrainWise's answer, so
 * no Proposal by then means none is coming: nothing needed easing, or the
 * plan could not be changed, which the phone cannot tell apart.
 */
export const comingDaysOf = ({
  painId,
  proposals,
  outbox,
  failure,
  hasPlan,
  planStays,
}: ComingDaysFacts): ComingDays => {
  const proposal = proposals.find(({ reasons }) =>
    reasons.some(
      ({ code, params }) => code === 'pain-eased' && params.pain === painId
    )
  )
  if (proposal !== undefined)
    return { state: 'arrived', proposalId: proposal.id }
  const sending = outbox.find(({ name, payload }) =>
    carriesPain(name, payload, painId)
  )
  if (sending === undefined)
    return { state: hasPlan ? 'nothing to change' : 'no plan' }
  if (sending.status === 'refused') return { state: 'refused' }
  if (planStays) return { state: 'nothing to change' }
  // Rate limited is a short wait the next Update ends, as Last updated treats it.
  if (failure === null || failure === 'rate limited')
    return { state: 'waiting' }
  return { state: gotNoAnswer(failure) ? failure : 'failed' }
}

export const COMING_DAYS_WORDS: Readonly<
  Record<Exclude<ComingDays['state'], 'waiting'>, string>
> = {
  arrived:
    'A change to your plan is ready. Nothing changes until you accept it.',
  offline:
    'No connection. Your report is saved on this phone, and TrainWise eases your coming days once you are back online.',
  unreachable: `${CANNOT_REACH} Your report is saved on this phone, and TrainWise eases your coming days once it can.`,
  refused:
    'TrainWise could not take this report. Home says why, under A change was not saved.',
  failed:
    'TrainWise could not ease your coming days just now. Your report is saved on this phone, and TrainWise tries again later.',
  'nothing to change':
    'No change to your plan came with this report. Keep to the advice above, whatever your plan shows. TrainWise keeps to it in every plan it makes.',
  'no plan':
    'You have no season plan yet. When TrainWise makes one, it keeps to this.',
}
