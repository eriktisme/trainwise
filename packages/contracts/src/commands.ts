import { z } from 'zod'

import { HideBests, RateEffort } from './activities'
import { SetTrackingChoice } from './athletes'
import { RecordCheckIn } from './check-ins'
import { AnswerConsent } from './consents'

import { AddGoalEvent, ChangeGoalEvent, RemoveGoalEvent } from './goal-events'
import { SetAvailability } from './availability'
import { ChooseSports } from './chosen-sports'
import { ChangeWorkoutExercises, MarkExercise } from './exercise-changes'
import { ConversationCommand } from './conversations'
import { SetCoachSettings } from './coach-settings'
import {
  AddInterruption,
  ChangeInterruption,
  EndInterruption,
  RemoveInterruption,
} from './interruptions'
import { DismissInsight } from './insights'
import { ExplainActivity } from './matches'
import { ReportPain } from './pain'
import { ProposeScenario } from './scenarios'
import { RecordWellness } from './readiness'
import { AnswerActivityQuestion } from './questions'
import { ApproveProposal, DeclineProposal } from './proposals'
import {
  ApproveSeasonPlan,
  DeclineSeasonPlan,
  DraftSeasonPlan,
} from './season-plans'
import {
  ApproveThresholdProposal,
  DeclineThresholdProposal,
} from './thresholds'
import {
  ApplyWorkoutOption,
  ChooseWorkoutOption,
  UndoWorkoutChange,
} from './workout-options'
import { WorkoutReviewCommand } from './workout-reviews'

/**
 * Every Command the app may send, by name, with the shape of its payload.
 * A context adds its own here, and the API refuses a name it does not list.
 */
export const COMMAND_PAYLOADS = {
  /** Changes nothing: it exists so the protocol can be tried, and only the local API accepts it. */
  noop: z.object({
    /** What the local API does with it, so a test can ask for each answer. */
    outcome: z.enum(['accept', 'refuse', 'fail']),
  }),
  addGoalEvent: AddGoalEvent,
  changeGoalEvent: ChangeGoalEvent,
  removeGoalEvent: RemoveGoalEvent,
  setAvailability: SetAvailability,
  chooseSports: ChooseSports,
  addInterruption: AddInterruption,
  changeInterruption: ChangeInterruption,
  endInterruption: EndInterruption,
  removeInterruption: RemoveInterruption,
  draftSeasonPlan: DraftSeasonPlan,
  approveSeasonPlan: ApproveSeasonPlan,
  declineSeasonPlan: DeclineSeasonPlan,
  explainActivity: ExplainActivity,
  rateEffort: RateEffort,
  hideBests: HideBests,
  answerActivityQuestion: AnswerActivityQuestion,
  approveProposal: ApproveProposal,
  declineProposal: DeclineProposal,
  /** Drafts a Proposal as a drafter will, for the app's end-to-end flows; only the local API accepts it. */
  draftTestProposal: z.object({
    id: z.uuid(),
    /** Swaps an exercise in the next strength Workout rather than shortening an easy one. */
    exercises: z.boolean().optional(),
    /** Adds travel on the day a Workout may move to, and moves it there out of the time off, as the Coach drafts once the Athlete says they can train then. */
    timeOff: z.boolean().optional(),
    /** Offers a Threshold Test in place of the next hard run or ride, whether or not its Threshold is stale. */
    thresholdTest: z.boolean().optional(),
  }),
  /** Moves the next run or ride to today, or the next hard or long one, for the app's end-to-end flows; only the local API accepts it. */
  planTestWorkoutToday: z.object({
    id: z.uuid(),
    hardOrLong: z.boolean().optional(),
  }),
  /** Judges the Week before this one as kept or not, so the app's end-to-end flows have a Weekly Review on any day; only the local API accepts it. */
  judgeTestWeek: z.object({ kept: z.boolean() }),
  /** Adds an A Goal Event today and records the Athlete racing it, inside its Forecast or slower, for the app's end-to-end flows; only the local API accepts it. */
  raceTestGoalEvent: z.object({
    id: z.uuid(),
    slower: z.boolean().optional(),
  }),
  /** Gives an Athlete without a plan a Synthetic Athlete's season, with Weeks of a plan behind it followed and judged, for the app's end-to-end flows; only the local API accepts it. */
  seedTestSeason: z.object({}),
  chooseWorkoutOption: ChooseWorkoutOption,
  applyWorkoutOption: ApplyWorkoutOption,
  undoWorkoutChange: UndoWorkoutChange,
  changeWorkoutExercises: ChangeWorkoutExercises,
  markExercise: MarkExercise,
  proposeScenario: ProposeScenario,
  reportPain: ReportPain,
  recordCheckIn: RecordCheckIn,
  approveThresholdProposal: ApproveThresholdProposal,
  declineThresholdProposal: DeclineThresholdProposal,
  setCoachSettings: SetCoachSettings,
  recordWellness: RecordWellness,
  setTrackingChoice: SetTrackingChoice,
  answerConsent: AnswerConsent,
  dismissInsight: DismissInsight,
  pinConversation: ConversationCommand,
  unpinConversation: ConversationCommand,
  archiveConversation: ConversationCommand,
  unarchiveConversation: ConversationCommand,
  deleteConversation: ConversationCommand,
  readWorkoutReview: WorkoutReviewCommand,
  dismissWorkoutReview: WorkoutReviewCommand,
} as const

export type CommandName = keyof typeof COMMAND_PAYLOADS

export type CommandPayload<N extends CommandName> = z.infer<
  (typeof COMMAND_PAYLOADS)[N]
>

/** A Command as the app keeps it in its outbox and sends it. */
export const Command = z.object({
  /** A UUIDv7 made on the phone, so a Command sent twice is recognised and handled once. */
  id: z.uuid(),
  /** One of `COMMAND_PAYLOADS`' names; any word here, since an older or newer app may send another. */
  name: z.string().regex(/^[A-Za-z]{1,64}$/),
  /** Checked against the named Command's own shape by the API, which refuses one that does not fit. */
  payload: z.unknown(),
  /** When the Athlete made the change on the phone, as an ISO 8601 time in UTC. */
  createdAt: z.iso.datetime(),
})

export type Command = z.infer<typeof Command>

/** The most Commands one request may carry. */
export const COMMAND_BATCH_LIMIT = 50

/** What `POST /v1/commands` takes: Commands in the order the Athlete made them. */
export const CommandBatch = z.object({
  commands: z.array(Command).min(1).max(COMMAND_BATCH_LIMIT),
  /** The phone's clock as it sent them, so TrainWise can put right one that is off; an older app leaves it out. */
  sentAt: z.iso.datetime().optional(),
})

export type CommandBatch = z.infer<typeof CommandBatch>

/** How TrainWise answered one Command; the same Command sent again gets the same answer. */
export const CommandAnswer = z.discriminatedUnion('status', [
  z.object({ id: z.uuid(), status: z.literal('accepted') }),
  z.object({
    id: z.uuid(),
    status: z.literal('refused'),
    /** For code, such as `invalid payload`; never changes once a Command uses it. */
    reason: z.string().min(1),
    /** For the Athlete, in a sentence the app shows as it is. */
    message: z.string().min(1),
  }),
])

export type CommandAnswer = z.infer<typeof CommandAnswer>

/**
 * What `POST /v1/commands` answers: one answer per Command, in order. It
 * stops at the first Command that failed with an error rather than a
 * refusal, so fewer answers than Commands means the rest wait to be sent
 * again, in the same order.
 */
export const CommandAnswers = z.object({
  answers: z.array(CommandAnswer),
})

export type CommandAnswers = z.infer<typeof CommandAnswers>

/** The refusals any Command may get, whatever its context. */
export const COMMAND_REFUSALS = {
  unknownCommand: 'unknown command',
  invalidPayload: 'invalid payload',
  alreadyExists: 'already exists',
  cannotBeSaved: 'cannot be saved',
} as const

/**
 * Whether each Command needs access to TrainWise: `always`, or only `once
 * planned`, for what setting up a first Season Plan takes, which goes on
 * without it until the Athlete approves one. The API refuses by it, and the
 * app opens the way to subscribe instead. A new one fails type-check until
 * it says.
 */
export const COMMAND_ACCESS = {
  addGoalEvent: 'once planned',
  changeGoalEvent: 'once planned',
  removeGoalEvent: 'once planned',
  setAvailability: 'once planned',
  chooseSports: 'once planned',
  addInterruption: 'once planned',
  changeInterruption: 'once planned',
  endInterruption: 'once planned',
  // Deletes what may be health data, so it always works.
  removeInterruption: 'never',
  draftSeasonPlan: 'once planned',
  approveSeasonPlan: 'always',
  declineSeasonPlan: 'never',
  approveProposal: 'always',
  declineProposal: 'never',
  approveThresholdProposal: 'once planned',
  declineThresholdProposal: 'never',
  chooseWorkoutOption: 'always',
  applyWorkoutOption: 'always',
  undoWorkoutChange: 'always',
  changeWorkoutExercises: 'always',
  markExercise: 'once planned',
  proposeScenario: 'always',
  // Pain is always kept, whoever reports it.
  reportPain: 'never',
  recordCheckIn: 'never',
  recordWellness: 'never',
  answerActivityQuestion: 'never',
  explainActivity: 'never',
  rateEffort: 'never',
  hideBests: 'never',
  setCoachSettings: 'never',
  setTrackingChoice: 'never',
  answerConsent: 'never',
  dismissInsight: 'never',
  pinConversation: 'never',
  unpinConversation: 'never',
  archiveConversation: 'never',
  unarchiveConversation: 'never',
  deleteConversation: 'never',
  readWorkoutReview: 'never',
  dismissWorkoutReview: 'never',
  noop: 'never',
  draftTestProposal: 'never',
  planTestWorkoutToday: 'never',
  judgeTestWeek: 'never',
  raceTestGoalEvent: 'never',
  seedTestSeason: 'never',
} as const satisfies Readonly<
  Record<CommandName, 'once planned' | 'always' | 'never'>
>
